// Server-authoritative sim + Room tests. Run: node server/test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Sim, CONFIG, SKILL, constellationEffects, SKIN_BULLET,
  bulletIdentity, initBullet, stepBullet, cancelBullets, bulletPower } from "./sim.js";
import { Room } from "./src/index.js";

// Deterministic rng (LCG) so crits/obstacles/bots are stable.
function seeded(seed = 42) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const noCrit = () => 0.99; // rng high: never crits (crit roll < 0.05+)

function makeSim(opts = {}) {
  return new Sim({ rng: seeded(opts.seed ?? 7), durationMs: opts.durationMs ?? 300000 });
}
// Two humans, no bots, started at t=1000. Returns {sim, a, b, now}
function duel(opts = {}) {
  const sim = makeSim(opts);
  const a = sim.addHuman({ id: "a", name: "Alice", skin: opts.skinA || "vanguard", cons: opts.consA || 0 });
  const b = sim.addHuman({ id: "b", name: "Bob", skin: opts.skinB || "vanguard", cons: opts.consB || 0 });
  sim.setSettings("a", { aiCount: 0, mode: opts.mode || "pvp",
    afkDisabled: !!opts.afkDisabled, allowGod: !!opts.allowGod });
  sim.setReady("a", true); sim.setReady("b", true);
  const now = 1000;
  assert.ok(sim.startMatch("a", now), "match starts");
  return { sim, a, b, now };
}
function ticks(sim, now, n, stepMs = 1000 / CONFIG.TICK_RATE) {
  for (let i = 0; i < n; i++) { now += stepMs; sim.tick(now); }
  return now;
}
function place(p, x, y, angle = 0) { p.x = x; p.y = y; p.angle = angle; }

test("movement clamp: input magnitude and speed capped", () => {
  const { sim, a, now } = duel();
  sim.obstacles = [];
  place(a, 1800, 1800);
  // Forged magnitude 10,10 must clamp to unit speed 258px/s.
  sim.applyInput("a", { seq: 1, mx: 10, my: 10, angle: 0, shoot: false, x: 0, y: 0, hp: 9999 }, now);
  sim.tick(now + 1000 / CONFIG.TICK_RATE);
  const moved = Math.hypot(a.x - 1800, a.y - 1800);
  const maxStep = CONFIG.PLAYER_SPEED * 60 / CONFIG.TICK_RATE + 0.01;
  assert.ok(moved <= maxStep, `moved ${moved} <= ${maxStep}`);
  assert.ok(moved > maxStep * 0.9, "still moves at full speed");
  assert.equal(a.hp, a.maxHp, "forged hp ignored");
  // Stale seq dropped.
  assert.equal(sim.applyInput("a", { seq: 1, mx: -1, my: 0, angle: 0 }, now + 60), false);
  // Held input expires.
  const x0 = a.x;
  sim.tick(now + 5000);
  assert.equal(a.x, x0, "expired input does not keep moving");
});

test("analog stick magnitude is linear like SP (half tilt = half speed)", () => {
  const { sim, a, now } = duel();
  sim.obstacles = [];
  place(a, 1800, 1800);
  sim.applyInput("a", { seq: 1, mx: 0.5, my: 0, angle: 0, shoot: false }, now);
  sim.tick(now + 1000 / CONFIG.TICK_RATE);
  const moved = a.x - 1800;
  const halfStep = CONFIG.PLAYER_SPEED * 60 / CONFIG.TICK_RATE * 0.5;
  assert.ok(Math.abs(moved - halfStep) < 0.05,
    `half tilt moved ${moved}, expected ~${halfStep} (not quarter)`);
});

test("fire / collision / damage / kill / score / respawn", () => {
  const { sim, a, b } = duel();
  sim.rng = noCrit;
  sim.obstacles = [];
  place(a, 1000, 1800, 0); place(b, 1250, 1800, Math.PI);
  b.hp = 10; // one 15-dmg bullet kills
  let now = 1000;
  sim.applyInput("a", { seq: 1, mx: 0, my: 0, angle: 0, shoot: true }, now);
  now = ticks(sim, now, 30);
  assert.equal(b.alive, false, "bullet killed target");
  assert.equal(a.kills, 1);
  assert.equal(b.deaths, 1);
  assert.equal(sim.scores.red, 1);
  assert.equal(sim.scores.blue, 0);
  // Respawn after 3s at full hp.
  now = ticks(sim, now, 210);
  assert.equal(b.alive, true, "respawned");
  assert.equal(b.hp, b.maxHp);
  // Obstacle blocks bullets.
  place(a, 1000, 1800, 0); place(b, 1400, 1800, Math.PI);
  b.hp = b.maxHp;
  sim.obstacles = [{ x: 1200, y: 1800, r: 60 }];
  sim.applyInput("a", { seq: 2, mx: 0, my: 0, angle: 0, shoot: true }, now);
  ticks(sim, now, 36);
  assert.equal(b.hp, b.maxHp, "obstacle absorbed the bullet");
});

test("skills: parry window+cd, nova damage+cd, warp distance+cd", () => {
  const { sim, a, b } = duel();
  sim.obstacles = [];
  place(a, 1000, 1800, 0); place(b, 1200, 1800, Math.PI);
  let now = 1000;
  assert.equal(sim.applySkill("b", "parry", 0, now), true);
  assert.equal(sim.applySkill("b", "parry", 0, now + 10), false, "parry on cd");
  sim.now = now + 20;
  assert.equal(sim.damagePlayer("b", 50, "a"), "parried");
  assert.equal(b.hp, b.maxHp);
  assert.equal(b.parryCdUntil, 0, "perfect parry refreshes parry cd");
  assert.equal(b.warpCdUntil, 0, "perfect parry refreshes warp cd");
  // Nova: 200px away, inside R=330.
  assert.equal(sim.applySkill("a", "nova", 0, now + 100), true);
  assert.ok(b.hp <= b.maxHp - SKILL.NOVA_DMG + 1, `nova dmg applied hp=${b.hp}`);
  assert.equal(sim.applySkill("a", "nova", 0, now + 200), false, "nova on cd");
  // Warp: 300px toward angle, dash invuln, cd enforced.
  const x0 = a.x;
  assert.equal(sim.applySkill("a", "warp", 0, now + 300), true);
  assert.ok(Math.abs(a.x - (x0 + SKILL.WARP_DIST)) < 1, "warped 300px");
  assert.equal(sim.applySkill("a", "warp", 0, now + 400), false, "warp on cd");
  sim.now = now + 350;
  assert.equal(sim.damagePlayer("a", 50, "b"), "blocked", "dash invuln");
});

test("bots fill and team balance", () => {
  const sim = makeSim();
  sim.addHuman({ id: "a", name: "Alice", skin: "vanguard", cons: 0 });
  sim.setReady("a", true);
  sim.startMatch("a", 1000); // aiCount auto
  assert.equal(sim.players.size, 6, "auto fills to 6");
  assert.equal(sim.teamCount("red"), 3);
  assert.equal(sim.teamCount("blue"), 3);
  assert.equal([...sim.players.values()].filter(p => p.bot).length, 5);

  const sim2 = makeSim();
  sim2.addHuman({ id: "a", name: "A", skin: "vanguard", cons: 0 });
  sim2.addHuman({ id: "b", name: "B", skin: "vanguard", cons: 0 });
  sim2.addHuman({ id: "c", name: "C", skin: "vanguard", cons: 0 });
  sim2.setSettings("a", { aiCount: 2 });
  ["a", "b", "c"].forEach(id => sim2.setReady(id, true));
  sim2.startMatch("a", 1000);
  assert.equal(sim2.players.size, 5, "aiCount=2 adds exactly 2");
  assert.ok(Math.abs(sim2.teamCount("red") - sim2.teamCount("blue")) <= 1, "balanced");

  const sim3 = makeSim();
  sim3.addHuman({ id: "a", name: "A", skin: "vanguard", cons: 0 });
  sim3.setSettings("a", { aiCount: 0 });
  sim3.setReady("a", true);
  sim3.startMatch("a", 1000);
  assert.equal(sim3.players.size, 1, "aiCount=0 solo");
});

test("classic spawns enemies, pure pvp does not; enemy contact hurts", () => {
  const classic = duel({ mode: "classic" });
  classic.sim.obstacles = [];
  let now = ticks(classic.sim, classic.now, 135);
  assert.ok(classic.sim.enemies.length >= 1, "classic enemy spawned");
  // Contact: park an enemy on player a.
  const e = classic.sim.enemies[0];
  place(classic.a, 1800, 1800); e.x = 1800; e.y = 1800;
  const hp0 = classic.a.hp;
  ticks(classic.sim, now, 6);
  assert.ok(classic.a.hp < hp0, "contact damage applied");

  const pvp = duel({ mode: "pvp" });
  ticks(pvp.sim, pvp.now, 360);
  assert.equal(pvp.sim.enemies.length, 0, "pvp has no mobs");
});

test("afk brain drives player; afkDisabled blocks it", () => {
  const { sim, a, b, now } = duel();
  sim.obstacles = [];
  place(a, 1000, 1800); place(b, 1400, 1800, Math.PI);
  sim.setAfk("a", true);
  assert.equal(a.afk, true);
  const x0 = a.x;
  ticks(sim, now, 60);
  assert.ok(Math.abs(a.x - x0) > 5 || sim.bullets.length > 0, "afk brain moved/fired");

  const dis = duel({ afkDisabled: true });
  dis.sim.setAfk("a", true);
  assert.equal(dis.a.afk, false, "afk rejected when disabled");
  dis.sim.applyInput("a", { seq: 1, mx: 0, my: 0, angle: 0, afk: true }, dis.now);
  assert.equal(dis.a.afk, false, "input-embedded afk also gated");
});

test("god gate: owner always, non-owner only with allowGod", () => {
  const { sim, a, b } = duel({ allowGod: false });
  sim.setGod("b", { inv: true, ohk: true, cd: true });
  assert.equal(b.god, false, "non-owner god rejected");
  sim.setGod("a", { inv: true, ohk: false, cd: true });
  assert.equal(a.godInv, true, "owner god allowed");
  sim.now = 2000;
  assert.equal(sim.damagePlayer("a", 90, "b"), "blocked", "godInv blocks");
  // Zero cooldown: nova reusable immediately.
  sim.obstacles = []; place(a, 1000, 1800); place(b, 3000, 1800);
  assert.equal(sim.applySkill("a", "nova", 0, 2000), true);
  assert.equal(sim.applySkill("a", "nova", 0, 2100), true, "godCd zero cooldown");
  // allowGod on -> non-owner accepted; turning off re-gates.
  const g = duel({ allowGod: true });
  g.sim.setGod("b", { inv: true });
  assert.equal(g.b.godInv, true);
  g.sim.phase = "lobby"; // settings are lobby-only
  g.sim.setSettings("a", { allowGod: false });
  assert.equal(g.b.god, false, "allowGod off clears non-owner god");
  // OHK bullet kills full-hp player.
  const ohk = duel();
  ohk.sim.rng = noCrit; ohk.sim.obstacles = [];
  place(ohk.a, 1000, 1800, 0); place(ohk.b, 1250, 1800, Math.PI);
  ohk.sim.setGod("a", { ohk: true });
  ohk.sim.applyInput("a", { seq: 1, mx: 0, my: 0, angle: 0, shoot: true }, ohk.now);
  ticks(ohk.sim, ohk.now, 30);
  assert.equal(ohk.b.alive, false, "ohk one-shot");
});

test("timer finish, result/MVP, rematch reset", () => {
  const { sim, a, b } = duel({ durationMs: 2000 });
  sim.scores.red = 3; sim.scores.blue = 1; a.kills = 3; b.kills = 1; b.deaths = 3;
  let now = ticks(sim, 1000, 135); // past matchEnd=3000
  assert.equal(sim.phase, "finished");
  assert.equal(sim.winner, "red");
  assert.equal(sim.result.mvpId, "a");
  assert.equal(sim.result.players[0].kills, 3);
  const state = sim.stateMessage(now);
  assert.equal(state.finished, true);
  assert.equal(state.remainMs, 0);
  // No scoring after time.
  sim.now = now;
  assert.equal(sim.damagePlayer("b", 100, "a"), "none");
  // Two-stage rematch: start from finished rejected, owner reopens
  // lobby, everyone readies again, then start resets everything.
  assert.equal(sim.canStart("a").error, "wrong-phase");
  assert.equal(sim.startMatch("a", now), null);
  assert.equal(sim.reopenLobby("b").error, "not-owner", "non-owner reopen rejected");
  assert.ok(sim.reopenLobby("a").ok);
  assert.equal(sim.phase, "lobby");
  assert.equal(a.ready, false); assert.equal(b.ready, false);
  assert.equal(sim.canStart("a").error, "not-ready");
  sim.setReady("a", true); sim.setReady("b", true);
  const msg = sim.startMatch("a", now);
  assert.ok(msg && msg.type === "start");
  assert.equal(sim.phase, "active");
  assert.deepEqual(sim.scores, { red: 0, blue: 0 });
  assert.equal(a.kills, 0); assert.equal(b.deaths, 0);
  assert.equal(b.hp, b.maxHp);
});

test("constellation effects derived server-side, cons clamped", () => {
  const fx = constellationEffects("vanguard", 99);
  assert.equal(fx.level, 6);
  assert.equal(fx.shieldBonus, 25);
  assert.equal(fx.aegis, true);
  const { sim, a } = duel({ skinA: "vanguard", consA: 6 });
  assert.equal(a.maxHp, 120, "C3 +20hp");
  assert.equal(a.maxShield, 25);
  assert.equal(a.shield, 25);
  // Unknown skin falls back, bogus cons clamps to 0.
  const sim2 = makeSim();
  const p = sim2.addHuman({ id: "x", name: "X", skin: "hacked", cons: "999" });
  assert.equal(p.skin, "vanguard");
  assert.equal(p.cons, 6, "cons clamped to 6 not trusted raw");
  const p2 = sim2.addHuman({ id: "y", name: "<script>", skin: "void", cons: -5 });
  assert.equal(p2.cons, 0);
  assert.ok(!p2.name.includes("<"), "name sanitized");
});

// ---------- Room level (fake sockets) ----------
class FakeSocket {
  constructor() { this.sent = []; this.closedWith = null; this._att = null; }
  send(s) { this.sent.push(JSON.parse(s)); }
  close(code, reason) { this.closedWith = { code, reason }; }
  serializeAttachment(o) { this._att = o; }
  deserializeAttachment() { return this._att; }
  last(type) { return [...this.sent].reverse().find(m => m.type === type); }
}
function makeRoom() {
  const sockets = [];
  const store = new Map();
  const ctx = {
    acceptWebSocket(ws) { sockets.push(ws); },
    getWebSockets() { return sockets.filter(s => !s.closedWith); },
    storage: {
      async get(k) { return store.get(k); },
      async put(k, v) { store.set(k, v); },
      async delete(k) { store.delete(k); }
    },
    blockConcurrencyWhile(fn) { return fn(); }
  };
  const room = new Room(ctx, {});
  return { room, ctx, sockets, store };
}
function connect(room, role, resume) {
  const ws = new FakeSocket();
  room.handleConnect(ws, role, resume);
  return ws;
}
function joinAs(room, ws, name, extra = {}) {
  room.webSocketMessage(ws, JSON.stringify(
    { type: "join", name, skin: "vanguard", cons: 0, ...extra }));
  return ws.last("welcome");
}

test("room: create/join/start flow, code-taken, room-not-found", () => {
  const { room } = makeRoom();
  const stray = connect(room, "client");
  assert.equal(stray.last("__error")?.code, "room-not-found");
  const host = connect(room, "host");
  const hw = host.last("__welcome");
  assert.equal(hw.auth, 2);
  assert.ok(hw.resumeToken, "token issued at connect");
  const rival = connect(room, "host");
  assert.equal(rival.last("__error")?.code, "code-taken");
  const welcome = joinAs(room, host, "Hosty");
  assert.equal(welcome.proto, 3);
  assert.equal(welcome.auth, 2);
  assert.equal(welcome.ownerId, welcome.yourId);
  assert.equal(welcome.resumeToken, hw.resumeToken);
  const guest = connect(room, "client");
  const gw = joinAs(room, guest, "Guesty");
  assert.notEqual(gw.yourTeam, welcome.yourTeam, "teams balanced");
  const lobby = guest.last("lobby");
  assert.equal(lobby.players.length, 2);
  assert.equal(lobby.phase, "lobby");
  // Non-owner cannot start or change settings.
  room.webSocketMessage(guest, JSON.stringify({ type: "settings", mode: "pvp" }));
  assert.equal(room.sim.mode, "classic");
  room.webSocketMessage(guest, JSON.stringify({ type: "start" }));
  assert.equal(room.sim.phase, "lobby");
  // Owner settings + start.
  room.webSocketMessage(host, JSON.stringify(
    { type: "settings", mode: "pvp", aiCount: 0, afkDisabled: false, allowGod: false }));
  room.webSocketMessage(host, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(guest, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  assert.equal(room.sim.phase, "active");
  const start = guest.last("start");
  assert.equal(start.auth, 2);
  assert.ok(Array.isArray(start.obstacles) && start.obstacles.length > 0);
  assert.equal(start.players.length, 2);
  const state = guest.last("state");
  assert.equal(state.auth, 2);
  assert.equal(state.players.length, 2);
  room.dispose();
});

test("room: owner leave transfers ownership, match continues", () => {
  const { room } = makeRoom();
  const host = connect(room, "host"); joinAs(room, host, "Hosty");
  const guest = connect(room, "client");
  const gw = joinAs(room, guest, "Guesty");
  room.webSocketMessage(host, JSON.stringify({ type: "settings", aiCount: 0, mode: "pvp" }));
  room.webSocketMessage(host, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(guest, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  assert.equal(room.sim.phase, "active");
  room.webSocketMessage(host, JSON.stringify({ type: "leave" }));
  assert.equal(room.sim.ownerId, gw.yourId, "ownership transferred");
  assert.equal(room.sim.phase, "active", "match continues without owner");
  const lobby = guest.last("lobby");
  assert.equal(lobby.ownerId, gw.yourId);
  room._tickOnce(Date.now());
  assert.ok(guest.last("state"), "state still flowing to guest");
  room.dispose();
});

test("room: reconnect grace preserves id/team/hp/kd; duplicate socket replaced", () => {
  const { room } = makeRoom();
  const host = connect(room, "host"); joinAs(room, host, "Hosty");
  const guest = connect(room, "client");
  const gw = joinAs(room, guest, "Guesty");
  room.webSocketMessage(host, JSON.stringify({ type: "settings", aiCount: 0, mode: "pvp" }));
  room.webSocketMessage(host, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(guest, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  const gp = room.sim.players.get(gw.yourId);
  gp.hp = 37; gp.kills = 2; gp.deaths = 1;
  // Disconnect -> grace, slot preserved, afk brain on.
  room.webSocketClose(guest);
  assert.equal(gp.connected, false);
  assert.equal(room.sim.players.has(gw.yourId), true, "slot preserved");
  // Fresh join mid-match without resume is rejected.
  const late = connect(room, "client");
  room.webSocketMessage(late, JSON.stringify({ type: "join", name: "Late", skin: "void", cons: 0 }));
  assert.equal(late.last("error")?.msgKey, "mp_in_match");
  // Resume rebinds same identity.
  const back = connect(room, "client", gw.resumeToken);
  const bw = joinAs(room, back, "Guesty", { resume: gw.resumeToken });
  assert.equal(bw.yourId, gw.yourId, "same id");
  assert.equal(bw.yourTeam, gw.yourTeam, "same team");
  assert.equal(gp.hp, 37, "hp preserved");
  assert.equal(gp.kills, 2, "kd preserved");
  assert.equal(gp.connected, true);
  assert.ok(back.last("start"), "resync start sent");
  // Second live socket with same token replaces the first.
  const dup = connect(room, "client", gw.resumeToken);
  joinAs(room, dup, "Guesty", { resume: gw.resumeToken });
  assert.equal(back.closedWith?.code, 4006, "old socket replaced");
  assert.equal(gp.connected, true);
  room.dispose();
});

test("room: duplicate join idempotent; malformed dropped; flood closes 4008", () => {
  const { room } = makeRoom();
  const host = connect(room, "host"); joinAs(room, host, "Hosty");
  joinAs(room, host, "Hosty");
  joinAs(room, host, "Hosty");
  assert.equal(room.sim.humans().length, 1, "duplicate join creates no extra player");
  // Malformed / unknown / forged envelope junk: dropped, no crash.
  room.webSocketMessage(host, "not json{{{");
  room.webSocketMessage(host, JSON.stringify({ type: "teleport", x: 0, y: 0 }));
  room.webSocketMessage(host, JSON.stringify({ data: { type: "state" } }));
  room.webSocketMessage(host, JSON.stringify([1, 2, 3]));
  assert.equal(room.sim.humans().length, 1);
  assert.equal(host.closedWith, null, "few violations do not close");
  // Oversize message closes 4009.
  const big = connect(room, "client");
  room.webSocketMessage(big, "x".repeat(5000));
  assert.equal(big.closedWith?.code, 4009);
  // Input flood closes 4008.
  const guest = connect(room, "client"); joinAs(room, guest, "Guesty");
  room.webSocketMessage(host, JSON.stringify({ type: "settings", aiCount: 0, mode: "pvp" }));
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  for (let i = 0; i < 400 && !guest.closedWith; i++) {
    room.webSocketMessage(guest, JSON.stringify(
      { type: "input", seq: i, mx: 1, my: 0, angle: 0, shoot: true }));
  }
  assert.equal(guest.closedWith?.code, 4008, "flood closed");
  room.dispose();
});

test("room: room full at 6 humans; empty room resets for reuse", () => {
  const { room } = makeRoom();
  const host = connect(room, "host"); joinAs(room, host, "H");
  const guests = [];
  for (let i = 0; i < 5; i++) {
    const g = connect(room, "client");
    joinAs(room, g, "G" + i);
    guests.push(g);
  }
  assert.equal(room.sim.humans().length, 6);
  const seventh = connect(room, "client");
  room.webSocketMessage(seventh, JSON.stringify({ type: "join", name: "Seven", skin: "void", cons: 0 }));
  assert.equal(seventh.last("error")?.code, "room-full");
  // Everyone leaves -> room reusable, client alone gets room-not-found.
  room.webSocketMessage(host, JSON.stringify({ type: "leave" }));
  for (const g of guests) room.webSocketMessage(g, JSON.stringify({ type: "leave" }));
  assert.equal(room.sim.humans().length, 0);
  const stray = connect(room, "client");
  assert.equal(stray.last("__error")?.code, "room-not-found");
  const host2 = connect(room, "host");
  assert.ok(host2.last("__welcome"), "room code reusable");
  room.dispose();
});

test("room: persisted snapshot restores lobby after eviction", async () => {
  const { room, store } = makeRoom();
  const host = connect(room, "host");
  const hw = joinAs(room, host, "Hosty");
  room.webSocketMessage(host, JSON.stringify(
    { type: "settings", mode: "pvp", aiCount: 2, allowGod: true }));
  await new Promise(r => setTimeout(r, 10)); // let persist flush
  assert.ok(store.get("room"), "snapshot persisted");
  room.dispose();
  // New DO instance over same storage (hibernation wake).
  const sockets = [];
  const ctx2 = {
    acceptWebSocket(ws) { sockets.push(ws); },
    getWebSockets() { return sockets.filter(s => !s.closedWith); },
    storage: {
      async get(k) { return store.get(k); },
      async put(k, v) { store.set(k, v); },
      async delete(k) { store.delete(k); }
    },
    blockConcurrencyWhile(fn) { return fn(); }
  };
  const room2 = new Room(ctx2, {});
  await new Promise(r => setTimeout(r, 10));
  assert.equal(room2.sim.humans().length, 1, "roster restored");
  assert.equal(room2.sim.mode, "pvp", "settings restored");
  assert.equal(room2.sim.aiCount, 2);
  assert.equal(room2.sim.ownerId, hw.yourId);
  // Owner can resume into restored room.
  const back = connect(room2, "client", hw.resumeToken);
  const bw = joinAs(room2, back, "Hosty", { resume: hw.resumeToken });
  assert.equal(bw.yourId, hw.yourId);
  room2.dispose();
});

test("room: grace expiry removes slot; owner disconnect transfers at once", async () => {
  const { room } = makeRoom();
  room.graceMs = 30;
  const host = connect(room, "host");
  const hw = joinAs(room, host, "Hosty");
  const guest = connect(room, "client");
  const gw = joinAs(room, guest, "Guesty");
  room.webSocketMessage(host, JSON.stringify({ type: "settings", aiCount: 0, mode: "pvp" }));
  room.webSocketMessage(host, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(guest, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  // Owner socket drops: guest becomes owner immediately, match runs.
  room.webSocketClose(host);
  assert.equal(room.sim.ownerId, gw.yourId);
  assert.equal(room.sim.phase, "active");
  assert.equal(room.sim.players.has(hw.yourId), true, "owner slot in grace");
  await new Promise(r => setTimeout(r, 70));
  assert.equal(room.sim.players.has(hw.yourId), false, "grace expiry removed slot");
  assert.equal(room.sim.phase, "active", "match still running for guest");
  // Stale resume token now treated as fresh join -> in-match error.
  const back = connect(room, "client", hw.resumeToken);
  room.webSocketMessage(back, JSON.stringify(
    { type: "join", name: "Hosty", skin: "vanguard", cons: 0, resume: hw.resumeToken }));
  assert.equal(back.last("error")?.msgKey, "mp_in_match");
  room.dispose();
});

test("room: finish -> rematch by new owner; join finished replaces bot", async () => {
  const { room } = makeRoom();
  room.sim.durationMs = 1000;
  const host = connect(room, "host"); joinAs(room, host, "Hosty");
  const guest = connect(room, "client"); joinAs(room, guest, "Guesty");
  room.webSocketMessage(host, JSON.stringify({ type: "settings", mode: "pvp" })); // ai auto -> bots
  room.webSocketMessage(host, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(guest, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  assert.equal(room.sim.players.size, 6);
  room._tickOnce(Date.now() + 2000); // past matchEnd
  assert.equal(room.sim.phase, "finished");
  const final = guest.last("state");
  assert.equal(final.finished, true);
  assert.ok(final.result && final.result.mvpId);
  // Fresh human can join the finished room, replacing a bot.
  const third = connect(room, "client");
  const tw = joinAs(room, third, "Thirdy");
  assert.ok(tw?.yourId, "joined finished room");
  assert.equal(room.sim.players.size, 6);
  assert.equal(room.sim.humans().length, 3);
  // Non-owner rematch rejected; owner rematch reopens lobby only.
  room.webSocketMessage(guest, JSON.stringify({ type: "rematch" }));
  assert.equal(room.sim.phase, "finished");
  assert.equal(guest.last("error")?.code, "not-owner");
  room.webSocketMessage(host, JSON.stringify({ type: "rematch" }));
  assert.equal(room.sim.phase, "lobby", "rematch reopens, does not start");
  assert.deepEqual(room.sim.scores, { red: 0, blue: 0 });
  assert.equal(room.sim.players.size, 3, "bots cleared on reopen");
  assert.equal(guest.last("lobby")?.phase, "lobby");
  // Start before ready -> error to requester only.
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  assert.equal(host.last("error")?.code, "not-ready");
  assert.equal(room.sim.phase, "lobby");
  for (const ws of [host, guest, third]) {
    room.webSocketMessage(ws, JSON.stringify({ type: "ready", on: true }));
  }
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  assert.equal(room.sim.phase, "active");
  assert.ok(guest.last("start"));
  room.dispose();
});

test("worker root health carries auth2-60hz marker", async () => {
  const worker = (await import("./src/index.js")).default;
  const res = await worker.fetch(new Request("https://x.example/"), {});
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes("auth2-60hz-screenshotfix1"));
  const nf = await worker.fetch(new Request("https://x.example/nope"), {});
  assert.equal(nf.status, 404);
});

test("60Hz: rates, speed equivalence, spawn/periodic/burn scaling", () => {
  assert.equal(CONFIG.TICK_RATE, 60);
  assert.equal(CONFIG.ENEMY_SPAWN_TICKS, 123);
  const { sim, a, now } = duel();
  sim.obstacles = []; place(a, 1000, 1800);
  sim.applyInput("a", { seq: 1, mx: 1, my: 0, angle: 0, shoot: false }, now);
  let t = now;
  for (let i = 0; i < 60; i++) {
    t += 1000 / 60;
    if (i % 20 === 0) sim.applyInput("a",
      { seq: 2 + i, mx: 1, my: 0, angle: 0, shoot: false }, t);
    sim.tick(t);
  }
  assert.ok(Math.abs(a.x - 1258) < 2, `1s moved to ${a.x}`);
  const state = sim.stateMessage(t);
  assert.equal(state.hz, 60);
  assert.equal(state.compact, 1);
  const entry = state.players.find(e => e[0] === "a");
  assert.equal(entry.length, 17);
  assert.equal(entry[13], 0, "vanguard skin index");
  assert.equal(entry[15], 0, "red team flag");
  assert.ok(JSON.stringify(state).length < 1200, "compact snapshot small");
  const classic = duel({ mode: "classic" });
  ticks(classic.sim, classic.now, 122);
  assert.equal(classic.sim.enemies.length, 0, "no spawn before 2.05s");
  ticks(classic.sim, classic.now + 122 * 1000 / 60, 2);
  assert.ok(classic.sim.enemies.length >= 1, "spawn at ~2.05s");
  const gold = duel({ skinA: "gold", consA: 6 });
  gold.sim.obstacles = []; place(gold.a, 1000, 1800); place(gold.b, 1200, 1800);
  gold.b.hp = gold.b.maxHp = 100000;
  ticks(gold.sim, gold.now, 299);
  assert.equal(gold.b.hp, 100000, "no gold proc before 5s");
  ticks(gold.sim, gold.now + 299 * 1000 / 60, 40); // proc + bullet travel
  assert.ok(gold.b.hp < 100000, "gold proc at 5s");
  const burn = duel({ skinA: "nova", consA: 6 });
  burn.sim.obstacles = []; place(burn.a, 1000, 1800); place(burn.b, 3000, 1800);
  const e = { x: 1500, y: 1800, hp: 100000, maxHp: 100000, r: 18,
    speed: 0, angle: 0, burnTick: 0, burnDmg: 0, slowUntil: 0,
    hitCooldown: 0 };
  burn.sim.enemies = [e];
  burn.sim.now = burn.now;
  assert.equal(burn.sim.applySkill("a", "nova", 0, burn.now), true);
  assert.ok(e.burnTick >= 107 && e.burnTick <= 109, `burnTick ${e.burnTick}`);
  assert.ok(Math.abs(e.burnDmg * e.burnTick - SKILL.NOVA_DMG * 1.755 * 1.25 * 0.72) < 0.5,
    "burn total preserved");
});

test("loadout: lobby change validated, mid-match rejected, rematch preserves", () => {
  const sim = makeSim();
  const a = sim.addHuman({ id: "a", name: "A", skin: "phantom", cons: 3 });
  const b = sim.addHuman({ id: "b", name: "B", skin: "nova", cons: 5 });
  assert.equal(a.skin, "phantom"); assert.equal(b.cons, 5);
  assert.equal(sim.setLoadout("a", "crimson", 99), true);
  assert.equal(a.skin, "crimson"); assert.equal(a.cons, 6, "cons clamped");
  assert.equal(sim.setLoadout("a", "hacked-plane", -2), true);
  assert.equal(a.skin, "vanguard", "invalid plane -> vanguard");
  assert.equal(a.cons, 0);
  sim.setLoadout("a", "emerald", 2);
  sim.setSettings("a", { aiCount: 0, mode: "pvp" });
  sim.setReady("a", true); sim.setReady("b", true);
  sim.startMatch("a", 1000);
  assert.equal(sim.setLoadout("a", "void", 6), false, "no mid-match swap");
  assert.equal(a.skin, "emerald");
  const start = sim.startMessage(1000);
  assert.equal(start.players.find(p => p.id === "a").skin, "emerald");
  assert.equal(start.players.find(p => p.id === "b").skin, "nova");
  sim.durationMs = 1000; sim.matchEnd = 2000;
  ticks(sim, 1000, 70);
  assert.equal(sim.phase, "finished");
  assert.ok(sim.reopenLobby("a").ok);
  sim.setReady("a", true); sim.setReady("b", true);
  sim.startMatch("a", 5000);
  assert.equal(a.skin, "emerald"); assert.equal(a.cons, 2);
  assert.equal(b.skin, "nova"); assert.equal(b.cons, 5);
});

test("room: loadout message + legit 60Hz input accepted", async () => {
  const { room } = makeRoom();
  const host = connect(room, "host");
  const hw = joinAs(room, host, "Hosty", { skin: "phantom", cons: 4 });
  const guest = connect(room, "client");
  joinAs(room, guest, "Guesty", { skin: "nova", cons: 5 });
  let lobby = guest.last("lobby");
  assert.equal(lobby.players.find(p => p.id === hw.yourId).skin, "phantom");
  room.webSocketMessage(host, JSON.stringify(
    { type: "loadout", skin: "crimson", cons: 2 }));
  lobby = guest.last("lobby");
  const hp = lobby.players.find(p => p.id === hw.yourId);
  assert.equal(hp.skin, "crimson"); assert.equal(hp.cons, 2);
  room.webSocketMessage(host, JSON.stringify(
    { type: "settings", aiCount: 0, mode: "pvp" }));
  room.webSocketMessage(host, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(guest, JSON.stringify({ type: "ready", on: true }));
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  assert.equal(room.sim.phase, "active");
  for (let i = 0; i < 120; i++) {
    room.webSocketMessage(guest, JSON.stringify(
      { type: "input", seq: i, mx: 1, my: 0, angle: 0, shoot: false }));
    await new Promise(r => setTimeout(r, 16));
  }
  assert.equal(guest.closedWith, null, "legit 60Hz input survives");
  const state = guest.last("state");
  assert.equal(state.hz, 60);
  room.dispose();
});


test("bullet identity: 9 fixed hulls, legacy diy ignored everywhere", () => {
  const table = {
    vanguard: ["CIRCLE", "STRAIGHT", 0, 0, 1.10, 1.00, 1.00, 150],
    phantom: ["STAR", "WAVE", 18, 36, 0.90, 1.12, 0.92, 120],
    crimson: ["LASER", "STRAIGHT", 0, 0, 1.20, 0.92, 1.08, 135],
    gold: ["DIAMOND", "WAVE", 36, 52, 1.05, 0.88, 0.95, 140],
    emerald: ["DIAMOND", "SPIRAL", 26, 24, 0.92, 1.02, 0.90, 115],
    starlight: ["STAR", "STRAIGHT", 0, 0, 0.95, 1.08, 0.96, 155],
    void: ["CIRCLE", "SPIRAL", 48, 34, 1.25, 0.80, 1.02, 125],
    tempest: ["LASER", "WAVE", 28, 38, 0.95, 1.10, 0.94, 125],
    nova: ["HEART", "SPIRAL", 38, 30, 1.15, 0.90, 1.05, 120]
  };
  for (const [skin, [shape, traj, amp, period, scale, speed, dmg, ttl]] of Object.entries(table)) {
    const idn = bulletIdentity(skin);
    assert.deepEqual([idn.shape, idn.traj, idn.amp, idn.period, idn.scale, idn.speed, idn.dmg, idn.ttl],
      [shape, traj, amp, period, scale, speed, dmg, ttl], skin);
    assert.equal(SKIN_BULLET[skin], idn);
  }
  const sim = makeSim();
  const a = sim.addHuman({ id: "a", name: "A", skin: "crimson", cons: 1,
    diy: { bulletShape: "HEART", bulletColor: "#123456", bulletTraj: "SPIRAL", bulletScale: 1.5 } });
  sim.addHuman({ id: "b", name: "B", skin: "gold", cons: 0 });
  assert.equal(a.diy, undefined, "legacy diy not stored");
  sim.setReady("a", true);
  // Legacy diy-only loadout (same skin/cons) is a no-op: ready kept.
  assert.equal(sim.setLoadout("a", "crimson", 1, { bulletShape: "STAR" }), true);
  assert.equal(a.ready, true, "diy-only change does not reset ready");
  const lobby = sim.lobbyMessage(1000);
  assert.ok(!JSON.stringify(lobby).includes("diy"), "no diy on lobby wire");
  assert.equal(lobby.players.find(p => p.id === "a").ready, true);
  sim.setSettings("a", { aiCount: "auto", mode: "pvp" });
  assert.equal(a.ready, false, "settings change resets ready");
  sim.setReady("a", true); sim.setReady("b", true);
  const start = sim.startMatch("a", 1000);
  assert.ok(!JSON.stringify(start).includes("diy"), "no diy on start wire");
  const bots = [...sim.players.values()].filter(p => p.bot);
  assert.ok(bots.length > 0 && bots.every(p => p.ready === true && p.diy === undefined));
  const result = sim._buildResult();
  assert.ok(!JSON.stringify(result).includes("diy"));
  const restored = makeSim();
  assert.equal(restored.restore(sim.serialize(), 2000), true);
  assert.ok(!JSON.stringify(sim.serialize()).includes("diy"));
  assert.equal(restored.players.get("a").ready, false, "restore non-lobby clears ready");
});

test("trajectory: anchor + perpendicular sine, vx/vy = actual displacement", () => {
  const mk = (skin, seq) => initBullet({
    x: 1000, y: 1000, vx: 10, vy: 0, baseAngle: 0, speed: 10,
    skinId: skin, kind: "main", team: "red", ownerId: "a", r: 8, dmg: 15, dmgMult: 1
  }, bulletIdentity(skin), { seq });
  // phantom WAVE A18 P36 alt-phase: even seq phase0, odd seq phase pi.
  const p1 = mk("phantom", 2), p2 = mk("phantom", 3);
  for (let i = 0; i < 9; i++) { stepBullet(p1); stepBullet(p2); }
  const off = 18 * Math.sin(2 * Math.PI * 9 / 36);
  assert.ok(Math.abs(p1.y - (1000 + off)) < 1e-9, `wave y ${p1.y}`);
  assert.ok(Math.abs(p2.y - (1000 - off)) < 1e-9, "alt phase mirrored");
  assert.equal(p1.x, 1090, "forward anchor advances at speed");
  const px = p1.x, py = p1.y;
  stepBullet(p1);
  assert.ok(Math.abs(p1.vx - (p1.x - px)) < 1e-9 && Math.abs(p1.vy - (p1.y - py)) < 1e-9,
    "velocity equals displacement");
  // tempest tri-phase: seq%3 phases 0, 120, 240 deg.
  const t1 = mk("tempest", 3), t2 = mk("tempest", 4);
  stepBullet(t1); stepBullet(t2);
  assert.ok(Math.abs(t2.y - 1000 - 28 * Math.sin(2 * Math.PI / 38 + 2 * Math.PI / 3)) < 1e-9);
  // Straight identity has zero perpendicular offset.
  const v = mk("vanguard", 1);
  for (let i = 0; i < 20; i++) stepBullet(v);
  assert.equal(v.y, 1000);
});

test("bullet TTL: identity ttl expires main bullets", () => {
  const { sim, a, b } = duel({ skinA: "emerald" }); // ttl 115
  sim.obstacles = []; place(a, 500, 1800, 0); place(b, 3300, 1800, Math.PI);
  sim.now = 1000;
  sim._spawnBullet("a", a);
  const bullet = sim.bullets.find(x => x.kind === "main");
  assert.equal(bullet.ttl, 115);
  assert.equal(bullet.r, 8, "unified MP hitbox");
  ticks(sim, 1000, 114);
  assert.ok(sim.bullets.includes(bullet), "alive before ttl");
  ticks(sim, 1000 + 114 * 1000 / 60, 3);
  assert.ok(!sim.bullets.includes(bullet), "expired after ttl");
});

function clashBullet(over = {}) {
  const b = initBullet({
    x: 1000, y: 1000, vx: 10, vy: 0, baseAngle: 0, speed: 10,
    skinId: "vanguard", kind: "main", team: "red", ownerId: "a",
    r: 8, dmg: 20, dmgMult: 1, pierce: 1, pierce0: 1, ...over
  }, bulletIdentity(over.skinId || "vanguard"), { straight: true });
  b.age = 10; b.px = b.x - b.vx; b.py = b.y - b.vy;
  return b;
}

test("cancel: 1-for-1, pierce survivor, drone power, same-team, swept, grace", () => {
  // Equal mains annihilate.
  let a = clashBullet(), b = clashBullet({ team: "blue", ownerId: "b", vx: -10, baseAngle: Math.PI });
  cancelBullets([a], [b]);
  assert.ok(a._cancelDead && b._cancelDead, "1-for-1 both die");
  // Pierce power: pierce0=3 -> power 2.0; survivor dmg scaled, pierce -1 extra.
  a = clashBullet({ pierce: 3, pierce0: 3 });
  b = clashBullet({ team: "blue", ownerId: "b", vx: -10, baseAngle: Math.PI });
  assert.equal(bulletPower(a), 2);
  cancelBullets([a], [b]);
  assert.ok(!a._cancelDead && b._cancelDead, "pierce bullet survives");
  assert.equal(a.pierce, 2, "extra pierce consumed");
  assert.ok(Math.abs(a.dmg - 20 * 0.5) < 1e-9, "dmg scaled by hp/power0");
  // Drone (0.45) vs main (1.0): drone dies, main weakened to 0.55 frac.
  a = clashBullet();
  b = clashBullet({ team: "blue", ownerId: "b", kind: "drone", vx: -10, baseAngle: Math.PI });
  cancelBullets([a], [b]);
  assert.ok(!a._cancelDead && b._cancelDead);
  assert.ok(Math.abs(a.cancelHp - 0.55) < 1e-9);
  assert.ok(Math.abs(a.dmg - 20 * 0.55) < 1e-9);
  // Same team / same owner never cancel.
  a = clashBullet(); b = clashBullet({ ownerId: "b" });
  cancelBullets([a], [b]);
  assert.ok(!a._cancelDead && !b._cancelDead, "same team safe");
  a = clashBullet(); b = clashBullet({ team: "blue" }); // same owner "a"
  cancelBullets([a], [b]);
  assert.ok(!a._cancelDead && !b._cancelDead, "same owner safe");
  // Swept: endpoints 30px apart but segments cross.
  a = clashBullet({ x: 1015 }); a.px = 985; a.py = 1000;
  b = clashBullet({ team: "blue", ownerId: "b", x: 985, vx: -10, baseAngle: Math.PI });
  b.px = 1015; b.py = 1000;
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 18, "endpoints apart");
  cancelBullets([a], [b]);
  assert.ok(a._cancelDead && b._cancelDead, "swept crossing cancels");
  // Grace age<3.
  a = clashBullet(); a.age = 2;
  b = clashBullet({ team: "blue", ownerId: "b", vx: -10, baseAngle: Math.PI });
  cancelBullets([a], [b]);
  assert.ok(!a._cancelDead && !b._cancelDead, "grace protects fresh bullets");
});

test("reflect: parry flips kind/team/owner/shape, straight, speed x1.25", () => {
  const { sim, a, b } = duel({ skinA: "nova", skinB: "vanguard" });
  sim.obstacles = []; place(a, 1000, 1800, 0); place(b, 1250, 1800, Math.PI);
  sim.now = 1000;
  b.parryUntil = 999999;
  sim._spawnBullet("a", a);
  const bullet = sim.bullets[0];
  assert.equal(bullet.shape, "HEART");
  ticks(sim, 1000, 26);
  const refl = sim.bullets.find(x => x.kind === "reflect");
  assert.ok(refl, "bullet reflected");
  assert.equal(refl.team, "blue");
  assert.equal(refl.ownerId, "b");
  assert.equal(refl.shape, "CIRCLE", "defender vanguard shape");
  assert.equal(refl.traj, "STRAIGHT");
  assert.ok(Math.abs(refl.speed - CONFIG.BULLET_SPEED * 1.25) < 1e-9);
  assert.equal(refl.ttl, 150, "defender identity ttl");
  assert.ok(Math.abs(refl.power0 - 1.5 * (b.fx.dmgMult || 1) * 1.0) < 1e-9);
});

test("ready gate: forged start, resets, disconnect block, owner transfer", () => {
  const sim = makeSim();
  const a = sim.addHuman({ id: "a", name: "A", skin: "vanguard", cons: 0 });
  const b = sim.addHuman({ id: "b", name: "B", skin: "vanguard", cons: 0 });
  assert.equal(a.ready, false, "fresh join not ready");
  assert.equal(sim.canStart("b").error, "not-owner", "forged guest start");
  assert.equal(sim.canStart("a").error, "not-ready");
  assert.equal(sim.startMatch("a", 1000), null);
  sim.setReady("a", true);
  assert.equal(sim.canStart("a").error, "not-ready", "b still not ready");
  // No-op loadout keeps ready; effective change resets only self.
  sim.setLoadout("a", "vanguard", 0);
  assert.equal(a.ready, true, "no-op loadout keeps ready");
  sim.setLoadout("a", "phantom", 0);
  assert.equal(a.ready, false, "effective loadout resets self");
  sim.setReady("a", true); sim.setReady("b", true);
  // No-op settings keep ready; effective settings reset everyone.
  sim.setSettings("a", { aiCount: sim.aiCount, mode: sim.mode, allowGod: sim.allowGod, afkDisabled: sim.afkDisabled });
  assert.ok(a.ready && b.ready, "no-op settings keep ready");
  sim.setSettings("a", { aiCount: 0 });
  assert.ok(!a.ready && !b.ready, "settings change resets all");
  sim.setReady("a", true); sim.setReady("b", true);
  // Owner transfer does not reset.
  sim.ownerId = "b"; // owner transfer (room layer) must not reset ready
  assert.ok(a.ready && b.ready, "owner transfer keeps ready");
  assert.equal(sim.canStart("b").ok, true);
  // Disconnected grace player blocks start.
  a.connected = false; a.ready = false;
  assert.equal(sim.canStart("b").error, "not-ready", "disconnected blocks");
  a.connected = true; sim.setReady("a", true);
  assert.ok(sim.startMatch("b", 1000));
  assert.equal(a.ready, false, "start resets ready");
  assert.equal(sim.setReady("a", true), false, "no ready mid-match");
  // Serialize/restore lobby keeps ready.
  const sim2 = makeSim();
  sim2.addHuman({ id: "a", name: "A", skin: "vanguard", cons: 0 });
  sim2.setReady("a", true);
  const restored = makeSim();
  restored.restore(sim2.serialize(), 2000);
  assert.equal(restored.players.get("a").ready, true, "lobby ready persisted");
});

test("state bullets: ownerIdx + kindCode appended, old fields unchanged", () => {
  const { sim, a, b, now } = duel({ skinA: "gold", consA: 6 });
  sim.obstacles = []; place(a, 1000, 1800, 0); place(b, 1400, 1800, Math.PI);
  sim.now = now;
  a.shotCount = 2; // next shot is #3 -> drone wingmen fire too
  sim._spawnBullet("a", a);
  assert.ok(sim.bullets.some(x => x.kind === "main"));
  assert.ok(sim.bullets.some(x => x.kind === "drone"));
  a.constTick = 5 * CONFIG.TICK_RATE - 1;
  sim._periodic("a", a, now);
  assert.ok(sim.bullets.some(x => x.kind === "periodic"));
  sim.rng = () => 0.5;
  sim._bulletHitFx({ x: 1200, y: 1800, vx: 12, vy: 0, ownerId: "b", team: "blue",
    dmg: 15, splitChance: 1, critAdd: 0, critMult: 2, _hitIds: [] }, a, true);
  assert.ok(sim.bullets.some(x => x.kind === "split" && x.ownerId === "b"));
  const state = sim.stateMessage(now);
  const rosterIds = state.players.map(e => e[0]);
  assert.deepEqual(rosterIds, ["a", "b"]);
  for (const entry of state.bullets) {
    assert.equal(entry.length, 9, "bullet entry has ownerIdx+kindCode+powerFrac");
    assert.ok(entry[6] === 0 || entry[6] === 1, "ownerIdx in roster range");
    assert.ok([0, 1, 2, 3, 4, 5].includes(entry[7]), "kindCode valid");
    assert.ok(entry[8] >= 0 && entry[8] <= 100, "powerFrac percent");
  }
  const byKind = k => state.bullets.filter(e => e[7] === k);
  assert.ok(byKind(0).length >= 1 && byKind(0).every(e => e[6] === 0), "main owner a");
  assert.ok(byKind(1).length >= 1, "drone kindCode 1");
  assert.ok(byKind(2).length >= 1, "periodic kindCode 2");
  assert.ok(byKind(3).length >= 1 && byKind(3).every(e => e[6] === 1), "split owner b");
  // Bullet identity never rides the 60Hz snapshot.
  assert.ok(!JSON.stringify(state).includes("bulletShape"));
});

test("room: legacy diy ignored, ready protocol, build types rejected", () => {
  const { room } = makeRoom();
  const host = connect(room, "host");
  const hw = joinAs(room, host, "Hosty", { skin: "crimson", cons: 1,
    diy: { bulletShape: "HEART", bulletColor: "#abcdef", bulletTraj: "WAVE", bulletScale: 2 } });
  const guest = connect(room, "client");
  joinAs(room, guest, "Guesty");
  let lobby = guest.last("lobby");
  assert.ok(!JSON.stringify(lobby).includes("diy"), "legacy diy not on wire");
  assert.equal(lobby.players.find(p => p.id === hw.yourId).ready, false);
  assert.equal(host.deserializeAttachment().diy, undefined);
  // Forged guest start -> not-owner error to guest only.
  room.webSocketMessage(guest, JSON.stringify({ type: "start" }));
  assert.equal(guest.last("error")?.code, "not-owner");
  // Host start before ready -> not-ready.
  room.webSocketMessage(host, JSON.stringify({ type: "start" }));
  assert.equal(host.last("error")?.code, "not-ready");
  assert.equal(room.sim.phase, "lobby");
  // Ready broadcast + duplicate join on same socket keeps ready.
  room.webSocketMessage(host, JSON.stringify({ type: "ready", on: true }));
  lobby = guest.last("lobby");
  assert.equal(lobby.players.find(p => p.id === hw.yourId).ready, true);
  assert.equal(lobby.readyCount, 1);
  room.webSocketMessage(host, JSON.stringify(
    { type: "join", name: "Hosty", skin: "crimson", cons: 1 }));
  assert.equal(room.sim.players.get(hw.yourId).ready, true, "duplicate join keeps ready");
  // Loadout effective change resets; legacy diy field ignored.
  room.webSocketMessage(host, JSON.stringify({ type: "loadout", skin: "nova", cons: 3,
    diy: { bulletShape: "DIAMOND" } }));
  lobby = guest.last("lobby");
  const hp = lobby.players.find(p => p.id === hw.yourId);
  assert.equal(hp.skin, "nova");
  assert.equal(hp.ready, false, "loadout change resets ready");
  assert.ok(!JSON.stringify(lobby).includes("diy"));
  // Build-mode messages dropped by allowlist.
  const before = JSON.stringify(room.sim.serialize());
  for (const type of ["build", "place-building", "build-place", "turret"]) {
    room.webSocketMessage(host, JSON.stringify({ type, x: 1, y: 2, building: "TURRET" }));
  }
  assert.equal(JSON.stringify(room.sim.serialize()), before, "build types change nothing");
  assert.equal(host.closedWith, null);
  assert.equal(room.sim.phase, "lobby");
  room.dispose();
});
