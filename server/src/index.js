// ============================================================
// NEON OVERDRIVE ONLINE // room server (SERVER-AUTHORITATIVE)
// Cloudflare Worker + Durable Object (one DO per room code).
// The DO runs the whole match simulation (server/sim.js) at
// 60Hz; clients only send input intent. Host leaving no longer
// ends the match — ownership transfers to the earliest connected
// human. Disconnects get a 60s reconnect grace (resume token).
//
// Protocol (RAW JSON text frames, no envelope):
//   Connect: /room/<CODE>?role=host|client[&resume=TOKEN]
//     host   = create room / claim ownership (code-taken if the
//              room already has an owner, unless resume matches
//              the owner). client = join existing room
//              (room-not-found if none).
//   Server -> you on connect:
//     {type:"__welcome", yourId, role, ownerId, hostId, auth:2,
//      resumeToken}   (token becomes yours once you join)
//     {type:"__error", code:"code-taken"|"room-not-found"|"room-full"}
//   Client -> server:
//     {type:"join", name, skin, cons, team?, resume?} (legacy diy ignored)
//     {type:"settings", mode, aiCount, afkDisabled, allowGod,
//      mapId} owner, lobby (mapId allowlisted server-side)
//     {type:"ready", on} lobby   {type:"start"} owner+lobby+all ready
//     {type:"rematch"} owner, finished -> reopen lobby (ready again)
//     {type:"input", seq, mx, my, angle, shoot, afk?, god?{inv,ohk,cd}}
//     {type:"skill", skill:"parry"|"nova"|"warp", angle, tx?, ty?} // warp target (radar)
//     {type:"afk", on}  {type:"god", inv, ohk, cd}  {type:"leave"}
//   Server -> client:
//     {type:"welcome", yourId, yourTeam, proto:3, auth:2, ownerId,
//      resumeToken, mode, mapId, aiCount, afkDisabled, allowGod, phase}
//     {type:"lobby", players, scores, aiCount, mode, mapId,
//      afkDisabled, allowGod, ownerId, phase, auth:2}
//     {type:"start", seq, obstacles, players, teams, scores,
//      matchStart, matchEnd, remainMs, mode, mapId, mech, ev,
//      afkDisabled, allowGod, ownerId, auth:2}
//     {type:"state", tick, serverNow, players, bullets, enemies,
//      scores, finished, winner, result, remainMs, fx, mapId,
//      mech (barrel tiers base-4), ev (event compact), auth:2, ...}
//     {type:"error", msgKey, msg, code}  (join rejected etc.)
//   Root / -> "Neon Overdrive room server OK auth2-60hz-screenshotfix1"
//   CLIENT_TYPES is an allowlist: unknown/build types are protocol
//   violations, never dispatched.
//
// Hibernation: no timers run while the room is idle in lobby, so
// the DO hibernates. Roster/settings/scores are persisted to DO
// storage on join/settings/start/finish/leave and every 5s during
// a match; socket attachments carry id/role/token/loadout. On
// wake the room is rebuilt; a mid-match eviction loses bullets/
// enemies/cooldowns and restores hp/pos as of the last persist
// (<=5s stale), then the tick loop resumes. Acceptable, not exact.
// ============================================================

import { Sim, CONFIG, sanitizeName, sanitizeSkin, clampCons, newResumeToken, newPlayerId } from "../sim.js";

const MAX_MSG_BYTES = 4096;
const MAX_SOCKETS = 12;               // pending + joined, anti-flood
const JOIN_TIMEOUT_MS = 15000;
const GRACE_MS = 60000;               // reconnect grace
const TICK_MS = 1000 / CONFIG.TICK_RATE;
const RATE = {
  input: { perSec: 90, burst: 240 },  // legit 60Hz + network batching jitter
  other: { perSec: 10, burst: 20 }
};
const CLIENT_TYPES = new Set([
  "join", "settings", "start", "rematch", "ready", "input", "skill", "afk", "god", "leave", "loadout"
]);

const unref = t => { try { t?.unref?.(); } catch (e) {} return t; };

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sim = new Sim();
    this._buckets = new Map();     // ws -> {input:{}, other:{}, violations}
    this._graceTimers = new Map(); // playerId -> timeout
    this._joinTimers = new Map();  // ws -> timeout
    this._tickTimer = null;
    this._tickDeadline = 0;
    this._lastPersistAt = 0;
    this._finalResend = null;
    this._everCreated = false;     // a host has claimed this room
    this.graceMs = GRACE_MS;       // injectable for tests
    this._persistSeq = 0;
    // Restore persisted room (hibernation wake / eviction). Guarded
    // so plain-Node tests with a fake ctx work too.
    if (ctx?.storage?.get && ctx?.blockConcurrencyWhile) {
      ctx.blockConcurrencyWhile(async () => {
        try {
          const data = await ctx.storage.get("room");
          if (data && this.sim.restore(data, Date.now())) {
            this._everCreated = this.sim.humans().length > 0 || !!this.sim.ownerId;
            this._reconcileSocketsAfterRestore();
          }
        } catch (e) { /* fresh room */ }
      });
    }
  }

  // After restore, sockets that survived hibernation are connected;
  // roster humans without a socket are in reconnect grace.
  _reconcileSocketsAfterRestore() {
    const now = Date.now();
    const liveIds = new Set();
    for (const ws of this.sockets()) {
      const m = this.meta(ws);
      if (m.joined && m.id && this.sim.players.has(m.id)) liveIds.add(m.id);
    }
    for (const p of this.sim.humans()) {
      p.connected = liveIds.has(p.id);
      if (!p.connected) {
        p.disconnectedAt = now;
        this._armGrace(p.id);
      }
    }
    if (this.sim.ownerId && !this.sim.players.get(this.sim.ownerId)?.connected) {
      const anyConnected = this.sim.humans().some(p => p.connected);
      if (anyConnected) this.sim._transferOwner();
    }
    if (this.sim.phase === "active") this._startTickLoop();
  }

  sockets() { return this.ctx.getWebSockets(); }
  meta(ws) { try { return ws.deserializeAttachment() || {}; } catch (e) { return {}; } }
  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (e) {} }
  broadcast(obj) {
    const s = JSON.stringify(obj);
    for (const ws of this.sockets()) {
      if (this.meta(ws).joined) { try { ws.send(s); } catch (e) {} }
    }
  }
  broadcastLobby() {
    // Keep attachments truthful (owner flag) for hibernation wake.
    for (const ws of this.sockets()) {
      const m = this.meta(ws);
      if (m.joined && m.id) {
        const p = this.sim.players.get(m.id);
        if (p) {
          try {
            ws.serializeAttachment({ ...m, name: p.name, skin: p.skin,
              cons: p.cons, team: p.team, owner: p.id === this.sim.ownerId });
          } catch (e) {}
        }
      }
    }
    this.broadcast(this.sim.lobbyMessage(Date.now()));
  }

  _persist() {
    if (!this.ctx?.storage?.put) return;
    const seq = ++this._persistSeq;
    const data = this.sim.serialize();
    Promise.resolve(this.ctx.storage.put("room", data)).catch(() => {});
    void seq;
  }
  _persistClear() {
    if (!this.ctx?.storage?.delete) return;
    Promise.resolve(this.ctx.storage.delete("room")).catch(() => {});
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("expected websocket", { status: 426 });
    }
    const url = new URL(request.url);
    const role = url.searchParams.get("role") === "host" ? "host" : "client";
    const resume = url.searchParams.get("resume") || null;
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.handleConnect(server, role, resume);
    return new Response(null, { status: 101, webSocket: client });
  }

  _playerByToken(token) {
    if (!token || typeof token !== "string" || token.length > 128) return null;
    for (const p of this.sim.humans()) {
      if (p.resumeToken && p.resumeToken === token) return p;
    }
    return null;
  }

  _fail(ws, code) {
    this.send(ws, { type: "__error", code, auth: 2 });
    try { ws.close(4000, code); } catch (e) {}
  }

  // Split out from fetch() so tests can drive it with fake sockets.
  handleConnect(ws, role, resume) {
    this.ctx.acceptWebSocket(ws); // accept first so __error can be sent
    if (this.sockets().length > MAX_SOCKETS) return this._fail(ws, "room-full");
    const resumePlayer = this._playerByToken(resume);
    if (role === "host") {
      const ownerTaken = this._everCreated &&
        (this.sim.ownerId || this.sim.humans().length > 0);
      const isOwnerResume = resumePlayer && resumePlayer.id === this.sim.ownerId;
      if (ownerTaken && !isOwnerResume) return this._fail(ws, "code-taken");
    } else {
      if (!this._everCreated && !resumePlayer) return this._fail(ws, "room-not-found");
    }
    const id = newPlayerId(role === "host" ? "host-" : "c-");
    const token = newResumeToken();
    // Host claim reserves ownership immediately (before join), so a
    // client who joins first does not steal the room.
    if (role === "host" && !resumePlayer) {
      this._everCreated = true;
      if (!this.sim.ownerId) this.sim.ownerId = id;
    }
    ws.serializeAttachment({ id, role, token, joined: false, resume: resume || null });
    this.send(ws, {
      type: "__welcome", yourId: id, role,
      ownerId: this.sim.ownerId, hostId: this.sim.ownerId,
      auth: 2, resumeToken: token
    });
    const timer = unref(setTimeout(() => {
      this._joinTimers.delete(ws);
      if (!this.meta(ws).joined) {
        try { ws.close(4003, "join-timeout"); } catch (e) {}
        this._onSocketGone(ws);
      }
    }, JOIN_TIMEOUT_MS));
    this._joinTimers.set(ws, timer);
  }

  _allowRate(ws, kind) {
    const cfg = RATE[kind];
    const now = Date.now();
    let b = this._buckets.get(ws);
    if (!b) {
      b = { input: { tokens: RATE.input.burst, at: now },
            other: { tokens: RATE.other.burst, at: now }, violations: 0 };
      this._buckets.set(ws, b);
    }
    const bucket = b[kind];
    bucket.tokens = Math.min(cfg.burst, bucket.tokens + ((now - bucket.at) / 1000) * cfg.perSec);
    bucket.at = now;
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  _violate(ws) {
    const b = this._buckets.get(ws);
    if (b && ++b.violations >= 20) {
      try { ws.close(4008, "protocol-violations"); } catch (e) {}
      this._onSocketGone(ws);
      return true;
    }
    return false;
  }

  webSocketMessage(ws, message) {
    const me = this.meta(ws);
    if (!me.id || me.closed) return;
    const size = typeof message === "string" ? message.length : (message?.byteLength || 0);
    if (size > MAX_MSG_BYTES) {
      try { ws.close(4009, "message-too-large"); } catch (e) {}
      this._onSocketGone(ws);
      return;
    }
    let msg;
    try { msg = JSON.parse(message); } catch (e) { this._violate(ws); return; }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) { this._violate(ws); return; }
    if (!CLIENT_TYPES.has(msg.type)) { this._violate(ws); return; }
    const kind = msg.type === "input" ? "input" : "other";
    if (!this._allowRate(ws, kind)) {
      // uifix23: DROP excess messages, never close the socket for
      // rate alone. GOD zero-cooldown skill spam legitimately
      // bursts past the other-bucket; closing with 4008 is a
      // definitive no-reconnect close, so every plane froze.
      // Only a sustained flood (hundreds of drops) disconnects.
      const b = this._buckets.get(ws);
      if (b && (b.drops = (b.drops || 0) + 1) >= 600) {
        try { ws.close(4008, "rate-limit"); } catch (e) {}
        this._onSocketGone(ws);
      }
      return;
    }
    const now = Date.now();
    try {
    switch (msg.type) {
      case "join": this._handleJoin(ws, me, msg, now); break;
      case "leave": this._handleLeave(ws, me); break;
      case "settings":
        if (me.joined && this.sim.setSettings(me.id, msg)) {
          this.broadcastLobby(); this._persist();
        }
        break;
      case "ready": {
        if (!me.joined) break;
        const p = this.sim.players.get(me.id);
        const before = p?.ready;
        if (this.sim.setReady(me.id, !!msg.on) && p.ready !== before) {
          this.broadcastLobby(); this._persist();
        }
        break;
      }
      case "start": {
        if (!me.joined) break;
        const gate = this.sim.canStart(me.id);
        if (!gate.ok) {
          this.send(ws, { type: "error", code: gate.error, auth: 2,
            msgKey: gate.error === "not-ready" ? "mp_not_ready_error"
              : gate.error === "not-owner" ? "mp_not_owner" : "mp_rematch_first" });
          break;
        }
        const startMsg = this.sim.startMatch(me.id, now);
        if (startMsg) {
          this.broadcast(startMsg);
          this.broadcast(this.sim.stateMessage(now));
          this._startTickLoop();
          this._persist();
        }
        break;
      }
      case "rematch": {
        if (!me.joined) break;
        const reopened = this.sim.reopenLobby(me.id);
        if (!reopened.ok) {
          this.send(ws, { type: "error", code: reopened.error, auth: 2,
            msgKey: reopened.error === "not-owner" ? "mp_not_owner" : "mp_rematch_first" });
          break;
        }
        this._stopTickLoop();
        this.broadcastLobby();
        this._persist();
        break;
      }
      case "loadout":
        if (me.joined && this.sim.setLoadout(me.id, msg.skin, msg.cons)) {
          const p = this.sim.players.get(me.id);
          if (p) this._bindSocket(ws, me, p);
          this.broadcastLobby(); this._persist();
        }
        break;
      case "input":
        if (me.joined) this.sim.applyInput(me.id, msg, now);
        break;
      case "skill":
        if (me.joined && (msg.skill === "parry" || msg.skill === "nova" || msg.skill === "warp")) {
          this.sim.applySkill(me.id, msg.skill,
            Number.isFinite(msg.angle) ? msg.angle : undefined, now,
            { x: Number(msg.tx), y: Number(msg.ty) });
        }
        break;
      case "afk": {
        if (!me.joined) break;
        const p = this.sim.players.get(me.id);
        const before = p?.afk;
        this.sim.setAfk(me.id, msg.on);
        if (p && p.afk !== before) this.broadcastLobby(); // no spam amplification
        break;
      }
      case "god": {
        if (!me.joined) break;
        const p = this.sim.players.get(me.id);
        const before = p ? `${p.godInv}/${p.godOhk}/${p.godCd}` : "";
        this.sim.setGod(me.id, msg);
        if (p && `${p.godInv}/${p.godOhk}/${p.godCd}` !== before) this.broadcastLobby();
        break;
      }
    }
    } catch (e) { /* uifix23: one bad message never kills the room */ }
  }

  _handleJoin(ws, me, msg, now) {
    // Duplicate join on the same socket: idempotent resync.
    if (me.joined && this.sim.players.has(me.id)) {
      const p = this.sim.players.get(me.id);
      this._sendWelcome(ws, p);
      this.send(ws, this.sim.lobbyMessage(now));
      if (this.sim.phase === "active") {
        this.send(ws, this.sim.startMessage(now));
        this.send(ws, this.sim.stateMessage(now));
      }
      return;
    }
    const resumeToken = (typeof msg.resume === "string" && msg.resume) || me.resume || null;
    const existing = this._playerByToken(resumeToken);
    if (existing) {
      // Rebind: same id/team/HP/K-D. Close any duplicate old socket.
      for (const other of this.sockets()) {
        if (other !== ws && this.meta(other).id === existing.id && this.meta(other).joined) {
          try { other.serializeAttachment({ ...this.meta(other), closed: true }); } catch (e) {}
          try { other.close(4006, "replaced"); } catch (e) {}
        }
      }
      this._clearGrace(existing.id);
      existing.connected = true;
      existing.disconnectedAt = 0;
      existing.ready = false; // resume must ready up again
      existing.afk = false; // present again; client may re-enable
      existing.name = sanitizeName(msg.name ?? existing.name);
      if (this.sim.phase !== "active") {
        // Loadout may change between matches, never mid-match.
        existing.skin = sanitizeSkin(msg.skin ?? existing.skin);
        existing.cons = clampCons(msg.cons ?? existing.cons);
        this.sim._applyLoadout(existing);
      }
      this.sim.clearInput(existing.id);
      this._bindSocket(ws, me, existing);
      this._sendWelcome(ws, existing);
      this.broadcastLobby();
      if (this.sim.phase === "active") {
        this.send(ws, this.sim.startMessage(now));
        this.send(ws, this.sim.stateMessage(now));
      }
      this._persist();
      return;
    }
    // Fresh join.
    const p = this.sim.addHuman({
      id: me.id, name: msg.name, skin: msg.skin, cons: msg.cons,
      teamPref: msg.team, resumeToken: me.token
    });
    if (p.error) {
      const code = p.error;
      this.send(ws, {
        type: "error", code, auth: 2,
        msgKey: code === "room-full" ? "mp_room_full" : code,
        msg: code === "mp_in_match" ? "Match in progress" : "Room is full"
      });
      try { ws.close(4002, code); } catch (e) {}
      this._onSocketGone(ws, { skipGrace: true });
      return;
    }
    this._bindSocket(ws, me, p);
    this._sendWelcome(ws, p);
    this.broadcastLobby();
    this._persist();
  }

  _bindSocket(ws, me, p) {
    const timer = this._joinTimers.get(ws);
    if (timer) { clearTimeout(timer); this._joinTimers.delete(ws); }
    ws.serializeAttachment({
      id: p.id, role: me.role, token: p.resumeToken, joined: true,
      name: p.name, skin: p.skin, cons: p.cons, team: p.team,
      owner: p.id === this.sim.ownerId
    });
  }

  _sendWelcome(ws, p) {
    this.send(ws, {
      type: "welcome", yourId: p.id, yourTeam: p.team,
      proto: 3, auth: 2, hz: CONFIG.TICK_RATE, ownerId: this.sim.ownerId,
      resumeToken: p.resumeToken,
      mode: this.sim.mode, mapId: this.sim.mapId, aiCount: this.sim.aiCount,
      botsEnabled: this.sim.aiCount !== 0,
      afkDisabled: this.sim.afkDisabled, allowGod: this.sim.allowGod,
      phase: this.sim.phase
    });
  }

  _handleLeave(ws, me) {
    if (me.joined) {
      this._clearGrace(me.id);
      this.sim.removePlayer(me.id); // transfers ownership if needed
      try { ws.serializeAttachment({ ...me, joined: false, closed: true }); } catch (e) {}
      this._afterRosterChange();
    }
    try { ws.close(1000, "leave"); } catch (e) {}
  }

  webSocketClose(ws) { this._onSocketGone(ws); }
  webSocketError(ws) { this._onSocketGone(ws); }

  // Socket disconnected (or was closed by us). Joined humans enter
  // 60s reconnect grace; the match keeps running without them.
  _onSocketGone(ws, opts = {}) {
    const me = this.meta(ws);
    this._buckets.delete(ws);
    const jt = this._joinTimers.get(ws);
    if (jt) { clearTimeout(jt); this._joinTimers.delete(ws); }
    if (!me.id || me.closed) return;
    try { ws.serializeAttachment({ ...me, closed: true }); } catch (e) {}
    if (!me.joined) {
      // Pending host claim abandoned before anyone joined: free room.
      if (me.role === "host" && this.sim.ownerId === me.id &&
          this.sim.humans().length === 0) {
        this.sim.ownerId = null;
        this._everCreated = false;
        this._persistClear();
      } else if (me.role === "host" && this.sim.ownerId === me.id) {
        this.sim._transferOwner();
        this.broadcastLobby();
      }
      return;
    }
    const p = this.sim.players.get(me.id);
    if (!p) return;
    // A replaced duplicate socket must not disconnect the new one.
    const stillLive = this.sockets().some(s =>
      s !== ws && this.meta(s).joined && this.meta(s).id === me.id && !this.meta(s).closed);
    if (stillLive) return;
    p.connected = false;
    p.ready = false; // disconnected grace blocks start
    p.disconnectedAt = Date.now();
    this.sim.clearInput(me.id);
    if (!this.sim.afkDisabled) p.afk = true; // AFK brain during grace
    // Owner disconnect: hand over at once if someone is connected;
    // otherwise ownership waits with the grace slot for resume.
    if (this.sim.ownerId === me.id &&
        this.sim.humans().some(h => h.connected)) {
      this.sim._transferOwner();
    }
    if (opts.skipGrace) {
      this.sim.removePlayer(me.id);
    } else {
      this._armGrace(me.id);
    }
    this._afterRosterChange();
  }

  _armGrace(playerId) {
    this._clearGrace(playerId);
    const timer = unref(setTimeout(() => {
      this._graceTimers.delete(playerId);
      const p = this.sim.players.get(playerId);
      if (p && !p.connected) {
        this.sim.removePlayer(playerId);
        this._afterRosterChange();
      }
    }, this.graceMs));
    this._graceTimers.set(playerId, timer);
  }
  _clearGrace(playerId) {
    const t = this._graceTimers.get(playerId);
    if (t) { clearTimeout(t); this._graceTimers.delete(playerId); }
  }

  // After any roster change: broadcast, and clean up an empty room.
  _afterRosterChange() {
    if (this.sim.humans().length === 0) {
      this._resetRoom();
      return;
    }
    this.broadcastLobby();
    this._persist();
  }

  _resetRoom() {
    this._stopTickLoop();
    for (const t of this._graceTimers.values()) clearTimeout(t);
    this._graceTimers.clear();
    if (this._finalResend) { clearTimeout(this._finalResend); this._finalResend = null; }
    const durationMs = this.sim.durationMs;
    this.sim = new Sim({ durationMs });
    this._everCreated = false;
    this._persistClear();
  }

  // Deadline scheduler with bounded catch-up: setInterval(16.67)
  // in a DO drifts/coalesces and sim time would silently slow
  // while wall-clock timers keep real time. Anchor to an absolute
  // deadline; on a stall run up to 4 catch-up steps (one snapshot),
  // then resync instead of spiralling.
  _startTickLoop() {
    if (this._tickTimer) return;
    this._tickDeadline = Date.now() + TICK_MS;
    const loop = () => {
      this._tickTimer = null;
      if (this.sim.phase !== "active") return;
      // uifix23: an exception in tick/broadcast must NEVER kill
      // the loop (that froze every plane for the whole match).
      try {
        const now = Date.now();
        let steps = 0;
        while (this._tickDeadline <= now && steps < 4 &&
               this.sim.phase === "active") {
          try { this.sim.tick(this._tickDeadline); }
          catch (e) { this._tickErrors = (this._tickErrors || 0) + 1; }
          this._tickDeadline += TICK_MS;
          steps++;
        }
        if (steps === 0) { // timer fired early; just reschedule
          this._tickTimer = unref(setTimeout(loop,
            Math.max(0, this._tickDeadline - Date.now())));
          return;
        }
        if (this._tickDeadline <= now) {
          // Still behind after catch-up cap: drop the debt.
          this._tickDeadline = now + TICK_MS;
        }
        this._afterTick(now);
      } catch (e) {
        this._tickErrors = (this._tickErrors || 0) + 1;
        this._tickDeadline = Date.now() + TICK_MS;
      }
      if (this.sim.phase === "active" && !this._tickTimer) {
        this._tickTimer = unref(setTimeout(loop,
          Math.max(0, this._tickDeadline - Date.now())));
      }
    };
    this._tickTimer = unref(setTimeout(loop, TICK_MS));
  }
  _stopTickLoop() {
    if (this._tickTimer) { clearTimeout(this._tickTimer); this._tickTimer = null; }
  }

  _tickOnce(now) {
    if (this.sim.phase !== "active") { this._stopTickLoop(); return; }
    try { this.sim.tick(now); this._afterTick(now); }
    catch (e) { this._tickErrors = (this._tickErrors || 0) + 1; }
  }

  _afterTick(now) {
    this.broadcast(this.sim.stateMessage(now));
    if (now - this._lastPersistAt >= 5000) {
      this._lastPersistAt = now;
      this._persist(); // wall-clock 5s, drift-proof at 60Hz
    }
    if (this.sim.phase === "finished") {
      this._stopTickLoop();
      this._persist();
      // One resend so a single lost frame cannot strand a client
      // at 0:00 (clients dedupe via finished flag).
      const startSeq = this.sim.startSeq;
      this._finalResend = unref(setTimeout(() => {
        this._finalResend = null;
        if (this.sim.phase === "finished" && this.sim.startSeq === startSeq) {
          this.broadcast(this.sim.stateMessage(Date.now()));
          this.broadcastLobby();
        }
      }, 1000));
    }
  }

  // Test/shutdown helper: clear every timer this room owns.
  dispose() {
    this._stopTickLoop();
    for (const t of this._graceTimers.values()) clearTimeout(t);
    this._graceTimers.clear();
    for (const t of this._joinTimers.values()) clearTimeout(t);
    this._joinTimers.clear();
    if (this._finalResend) clearTimeout(this._finalResend);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/health") {
      return new Response("Neon Overdrive room server OK auth2-60hz-screenshotfix1", { status: 200 });
    }
    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{4,10})$/);
    if (!match) return new Response("not found", { status: 404 });
    const code = match[1].toUpperCase();
    const id = env.ROOMS.idFromName(code);
    const stub = env.ROOMS.get(id);
    return stub.fetch(request);
  }
};
