;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix55-test");
// ============================================================
// NEON OVERDRIVE ONLINE // net.js
// PRIMARY transport: WebSocket to the Cloudflare Worker +
// Durable Object room server in /server (one DO per room
// code). Server-authoritative (auth:2): the DO simulates
// the match, clients send input intent only, raw JSON with
// no envelope. Legacy relay servers (no auth in __welcome)
// keep the old {to,data} envelope + host simulation path.
//
// TODO: after `wrangler deploy` (see server/README.md),
// replace <account> below with your workers.dev subdomain.
// While SERVER_URL is still the placeholder — or the server
// is unreachable — multiplayer falls back to PeerJS P2P
// (the pre-server behaviour). MQTT relay is retired/off:
// some networks block public brokers, which was a regression.
// ============================================================

const Net = {
  SERVER_URL: "wss://neon-overdrive-online.auyukyeung2025.workers.dev",
  ENABLE_PEERJS_FALLBACK: true,
  PEERJS_CDNS: [
    "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
    "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"
  ],
  peer: null,
  conns: [],           // host side: unified conn per client
  hostConn: null,      // client side: unified conn to host
  isHost: false,
  roomCode: "",
  myPeerId: "",
  handlers: {},
  PEER_PREFIX: "neonovd-online-",
  _ws: null,
  auth: 0,             // 2 = server-authoritative DO simulation
  ownerId: "",         // room owner (lobby UI authority only)
  mapId: "neon-city",  // host-chosen map, synced via welcome/lobby/start/state
  _role: "",           // last server role: "host" | "client"
  _transport: "",      // "server" | "peerjs"
  _closed: true,
  _gen: 0,
  _peerId: "",
  _pendingPeerConn: null,
  _lastMsgAt: 0,
  diagnostics() {
    return { transport: this._transport || "none", roomCode: this.roomCode,
      auth: this.auth, ownerId: this.ownerId,
      lastMsgAgeMs: this._lastMsgAt ? Math.round(performance.now() - this._lastMsgAt) : null,
      bufferedBytes: this._ws ? this._ws.bufferedAmount : 0,
      droppedInputs: this._droppedInputs || 0 };
  },

  _alive(gen) { return gen === this._gen && !this._closed; },
  _serverConfigured() { return !!this.SERVER_URL && !this.SERVER_URL.includes("<account>"); },
  _serverUnavailableError() {
    const err = new Error(typeof t === "function"
      ? t("net_server_unavailable")
      : "The multiplayer server is temporarily unavailable and may have reached its free daily limit. Try again later or switch Wi-Fi/data.");
    err.type = "server-unavailable";
    return err;
  },

  async loadPeerJS() {
    if (window.Peer) return;
    for (const url of this.PEERJS_CDNS) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = url; s.crossOrigin = "anonymous";
          const to = setTimeout(() => reject(new Error("CDN timeout")), 8000);
          s.onload = () => { clearTimeout(to); resolve(); };
          s.onerror = () => { clearTimeout(to); reject(new Error("CDN load fail")); };
          document.head.appendChild(s);
        });
        if (window.Peer) return;
      } catch (e) { console.warn("[Net] PeerJS CDN fail", url); }
    }
    throw new Error(typeof t === "function" ? t("net_cdn_fail") : "PeerJS CDN load failed");
  },

  getPeerOptions() {
    return {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          { urls: 'stun:stun3.l.google.com:19302' },
          { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
          { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
          { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
        ]
      }
    };
  },

  genCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  },

  _randId(prefix) {
    return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  },

  init(callbacks) { this.handlers = callbacks || {}; },
  _stage(name) { if (this.handlers.onStage) this.handlers.onStage(name); },

  // ================= Server (WebSocket) transport =================

  // Connect to room server; resolves on __welcome, rejects on
  // __error / socket error / timeout. Wires message routing.
  _connectServer(code, role, gen, timeoutMs) {
    this._role = role;
    return new Promise((resolve, reject) => {
      let settled = false;
      let welcomed = false; // per-socket: a failed socket must never
      let closeNotified = false; // poison the fallback session (C1)
      const url = this.SERVER_URL.replace(/\/$/, "") + "/room/" + code + "?role=" + role;
      let ws;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      this._ws = ws;
      const fail = e => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try { ws.close(); } catch (err) {}
        if (this._ws === ws) this._ws = null;
        reject(e);
      };
      const timeout = setTimeout(() => {
        fail(this._serverUnavailableError());
      }, timeoutMs);
      ws.onmessage = ev => {
        if (!this._alive(gen)) return;
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!settled) {
          if (msg.type === "__welcome") {
            settled = true;
            welcomed = true;
            this._lastMsgAt = performance.now();
            clearTimeout(timeout);
            this.myPeerId = msg.yourId;
            this.auth = msg.auth === 2 ? 2 : 0;
            if (typeof msg.ownerId === "string") this.ownerId = msg.ownerId;
            resolve(msg);
          } else if (msg.type === "__error") {
            const serverUnavailable = ["server-unavailable", "rate-limit", "daily-limit", "quota-exceeded"].includes(msg.code);
            const err = serverUnavailable ? this._serverUnavailableError() : new Error(msg.code === "room-not-found"
              ? (typeof t === "function" ? t("net_room_not_found") : "Room not found")
              : msg.code === "room-full"
              ? (typeof t === "function" ? t("mp_room_full") : "Room full")
              : msg.code === "in-match"
              ? (typeof t === "function" ? t("mp_in_match") : "Match in progress")
              : msg.code);
            if (!serverUnavailable) {
              err.type = msg.code === "room-not-found" ? "peer-unavailable"
                : msg.code === "code-taken" ? "unavailable-id" : msg.code;
            }
            fail(err);
          }
          return;
        }
        this._lastMsgAt = performance.now();
        this._onServerMessage(msg);
      };
      ws.onerror = () => {
        if (!settled) fail(this._serverUnavailableError());
      };
      ws.onclose = (ev) => {
        if (!welcomed) { // connect-phase failure: fail() already
          if (!settled) fail(this._serverUnavailableError());
          return; // rejected; NEVER notify as established drop
        }
        if (!this._alive(gen) || closeNotified || this._ws !== ws) return;
        closeNotified = true;
        this._closeNotified = true;
        // Server-auth drop: match/lobby live on in the DO. MP
        // reconnects with its resume token; never settle locally.
        if (this.auth === 2 && this.handlers.onServerDrop) {
          this.handlers.onServerDrop({ code: ev?.code || 0, reason: ev?.reason || "" });
          return;
        }
        // Established socket dropped. Host has no hostConn, so
        // notify via onError or the lobby UI never learns.
        if (this.isHost) {
          if (this.handlers.onError) this.handlers.onError(new Error(typeof t === "function" ? t("mp_host_left") : "Connection lost"));
        } else if (this.handlers.onClose) this.handlers.onClose(this.hostConn);
      };
    });
  },

  _onServerMessage(msg) {
    if (this.auth === 2) {
      // Raw JSON, no envelope: welcome/lobby/start/state/error.
      if (typeof msg.ownerId === "string") this.ownerId = msg.ownerId;
      if (typeof msg.mapId === "string" &&
          (typeof normalizeMapId !== "function" || normalizeMapId(msg.mapId) === msg.mapId)) {
        this.mapId = msg.mapId; // guest follows host's map
      }
      if (this.handlers.onMessage) this.handlers.onMessage(msg, this.hostConn);
      return;
    }
    if (this.isHost) {
      if (msg.type === "__peer_join") {
        if (!this.conns.find(c => c.peer === msg.from)) {
          const conn = this._makeServerConn(msg.from);
          this.conns.push(conn);
          if (this.handlers.onPeerConnected) this.handlers.onPeerConnected(conn);
        }
        return;
      }
      if (msg.type === "__peer_close") {
        const conn = this.conns.find(c => c.peer === msg.from);
        if (conn) conn.close();
        return;
      }
      if (msg.from && "data" in msg) {
        let conn = this.conns.find(c => c.peer === msg.from);
        if (!conn) {
          conn = this._makeServerConn(msg.from);
          this.conns.push(conn);
          if (this.handlers.onPeerConnected) this.handlers.onPeerConnected(conn);
        }
        if (this.handlers.onMessage) this.handlers.onMessage(msg.data, conn);
        if (msg.data && msg.data.type === "leave") conn.close();
      }
    } else {
      if (msg.type === "__host_left") {
        if (this._transport === "server" && !this._closeNotified) {
          this._closeNotified = true;
          if (this.handlers.onClose) this.handlers.onClose(this.hostConn);
        }
        return;
      }
      if ("data" in msg && this.handlers.onMessage) {
        this.handlers.onMessage(msg.data, this.hostConn);
      }
    }
  },

  _makeServerConn(peerId) {
    const self = this;
    const conn = {
      peer: peerId, open: true, _closed: false, _transport: "server",
      send(msg) { self._wsSend({ to: peerId, data: msg }); },
      close() {
        if (conn._closed) return;
        conn._closed = true; conn.open = false;
        if (!conn._silent) self._wsSend({ type: "__kick", to: peerId });
        const i = self.conns.indexOf(conn);
        if (i >= 0) self.conns.splice(i, 1);
        if (!conn._silent && self.handlers.onClose) self.handlers.onClose(conn);
      }
    };
    return conn;
  },

  _droppedInputs: 0,
  _wsSend(obj) {
    try {
      if (!this._ws || this._ws.readyState !== 1) return;
      // Stale-input guard: on a congested uplink, drop/coalesce
      // 60Hz input intent (latest wins, seq gaps tolerated)
      // instead of executing old intent late. Never drop
      // join/ready/start/skill/leave.
      if (obj && obj.type === "input" && this._ws.bufferedAmount > 16384) {
        this._droppedInputs++;
        return;
      }
      this._ws.send(JSON.stringify(obj));
    } catch (e) {}
  },

  // ================= PeerJS fallback transport =================

  _wirePeerConn(conn, gen) {
    conn._transport = "peerjs";
    conn.on("open", () => {
      if (this._alive(gen) && this.handlers.onPeerConnected) this.handlers.onPeerConnected(conn);
    });
    conn.on("data", data => {
      this._lastMsgAt = performance.now();
      if (this._alive(gen) && this.handlers.onMessage) this.handlers.onMessage(data, conn);
    });
    conn.on("close", () => {
      conn._closed = true;
      const i = this.conns.indexOf(conn);
      if (i < 0) return; // stale conn from a previous session
      this.conns.splice(i, 1);
      if (!this._alive(gen) || conn._silent) return;
      if (this.handlers.onClose) this.handlers.onClose(conn);
    });
    conn.on("error", e => {
      if (this._alive(gen) && !conn._silent && this.handlers.onError) this.handlers.onError(e);
    });
  },

  async _hostPeerJS(code, gen) {
    await this.loadPeerJS();
    if (!this._alive(gen)) throw new Error("cancelled");
    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(this.PEER_PREFIX + code, this.getPeerOptions());
      this.peer = peer;
      const timeout = setTimeout(() => {
        if (!peer.open && !settled) {
          settled = true;
          try { peer.destroy(); } catch (e) {}
          if (this.peer === peer) this.peer = null;
          reject(new Error(typeof t === "function" ? t("net_host_timeout") : "Connection timed out"));
        }
      }, 10000);
      peer.on("open", () => {
        clearTimeout(timeout);
        if (!settled) { settled = true; resolve(code); }
      });
      peer.on("connection", conn => {
        if (!this._alive(gen)) { try { conn.close(); } catch (e) {} return; }
        this.conns.push(conn);
        this._wirePeerConn(conn, gen);
      });
      peer.on("disconnected", () => {
        if (!peer.destroyed && this._alive(gen)) { try { peer.reconnect(); } catch (e) {} }
      });
      peer.on("error", e => {
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          try { peer.destroy(); } catch (err) {}
          if (this.peer === peer) this.peer = null;
          reject(e);
        } else if (this._alive(gen) && this.handlers.onError) {
          this.handlers.onError(e);
        }
      });
    });
  },

  async _joinPeerJS(gen, timeoutMs) {
    await this.loadPeerJS();
    if (!this._alive(gen)) throw new Error("cancelled");
    // One retry: ICE can fail fast; second attempt often lands.
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) this._stage("retry");
      try {
        return await this._joinPeerJSOnce(gen, attempt === 0 ? timeoutMs : 20000);
      } catch (e) {
        lastError = e;
        if (e?.type === "peer-unavailable" || !this._alive(gen)) throw e;
        try { if (this.peer) this.peer.destroy(); } catch (err) {}
        this.peer = null;
      }
    }
    throw lastError;
  },

  _joinPeerJSOnce(gen, timeoutMs) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(undefined, this.getPeerOptions());
      this.peer = peer;
      const fail = e => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try { peer.destroy(); } catch (err) {}
        if (this.peer === peer) this.peer = null;
        reject(e);
      };
      const timeout = setTimeout(() => {
        fail(new Error(typeof t === "function" ? t("net_join_timeout") : "Connection timed out"));
      }, timeoutMs);
      peer.on("disconnected", () => {
        if (!peer.destroyed && !settled && this._alive(gen)) { try { peer.reconnect(); } catch (e) {} }
      });
      peer.on("open", id => {
        if (!this._alive(gen)) { fail(new Error("cancelled")); return; }
        this._peerId = id;
        this._stage("finding");
        const conn = peer.connect(this.PEER_PREFIX + this.roomCode, { reliable: true });
        conn._transport = "peerjs";
        this._pendingPeerConn = conn;
        this._stage("channel");
        const pc = conn.peerConnection;
        if (pc && pc.addEventListener) {
          pc.addEventListener("iceconnectionstatechange", () => {
            if (pc.iceConnectionState === "failed") {
              fail(new Error(typeof t === "function" ? t("net_join_timeout") : "ICE failed"));
            }
          });
        }
        conn.on("open", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          resolve(conn);
        });
        conn.on("data", data => {
          this._lastMsgAt = performance.now();
          if (!this._alive(gen) || this._transport !== "peerjs") return;
          if (this.handlers.onMessage) this.handlers.onMessage(data, this.hostConn);
        });
        conn.on("close", () => {
          conn._closed = true;
          if (this._pendingPeerConn !== conn) return; // stale retry conn
          if (!this._alive(gen) || conn._silent) return;
          if (this._transport === "peerjs" && this.handlers.onClose) this.handlers.onClose(this.hostConn);
        });
        conn.on("error", e => {
          if (!settled) fail(e);
          else if (this._alive(gen) && !conn._silent && this.handlers.onError) this.handlers.onError(e);
        });
      });
      peer.on("error", e => {
        if (e?.type === "peer-unavailable") {
          const err = new Error(typeof t === "function" ? t("net_room_not_found") : "Room not found");
          err.type = "peer-unavailable"; err.noRetry = true;
          fail(err);
        } else {
          fail(e);
        }
      });
    });
  },

  // ================= Unified host / join =================

  async host() {
    const gen = ++this._gen;
    this._closeNotified = false;
    this.isHost = true;
    this._closed = false;
    this._transport = "";
    this.auth = 0;
    this.ownerId = "";
    this.hostConn = null;
    this.conns = [];
    this._stage("connecting");
    let lastError = null;
    let serverError = null;

    if (this._serverConfigured()) {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (!this._alive(gen)) throw new Error("cancelled");
        const code = this.genCode();
        this.roomCode = code;
        try {
          await this._connectServer(code, "host", gen, 6000);
          this._transport = "server";
          if (this.auth === 2) {
            const self = this;
            this.hostConn = {
              peer: "server", open: true, _closed: false, _transport: "server",
              send(msg) { self.send(msg); },
              close() { this._closed = true; this.open = false; try { self._ws && self._ws.close(); } catch (e) {} }
            };
          }
          if (this.handlers.onOpen) this.handlers.onOpen(code);
          return code;
        } catch (e) {
          lastError = e;
          if (e?.type === "server-unavailable") serverError = e;
          if (e?.type === "unavailable-id") continue; // code taken: new code
          console.warn("[Net] server host failed, falling back to PeerJS:", e?.message || e);
          break; // server unreachable: fallback below
        }
      }
    }

    if (!this.ENABLE_PEERJS_FALLBACK) {
      throw lastError || new Error(typeof t === "function" ? t("net_host_fail") : "Could not create room");
    }
    // PeerJS fallback (also the path while SERVER_URL is placeholder).
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!this._alive(gen)) throw new Error("cancelled");
      const code = this.genCode();
      this.roomCode = code;
      this.myPeerId = this._randId("host-");
      try {
        await this._hostPeerJS(code, gen);
        this._transport = "peerjs";
        if (this.handlers.onOpen) this.handlers.onOpen(code);
        return code;
      } catch (e) {
        lastError = e;
        if (e?.type !== "unavailable-id") break;
      }
    }
    // If both routes fail, name the likely free-server limit instead
    // of leaving only a generic PeerJS timeout in the lobby.
    throw serverError || lastError || new Error(typeof t === "function" ? t("net_host_fail") : "Could not create room");
  },

  async join(code) {
    const gen = ++this._gen;
    this._closeNotified = false;
    this.isHost = false;
    this._closed = false;
    this._transport = "";
    this.auth = 0;
    this.ownerId = "";
    this.roomCode = String(code || "").toUpperCase().trim();
    this.hostConn = null;
    this._stage("connecting");
    let lastError = null;
    let serverError = null;

    if (this._serverConfigured()) {
      try {
        this._stage("finding");
        await this._connectServer(this.roomCode, "client", gen, 6000);
        if (!this._alive(gen)) throw new Error("cancelled");
        this._transport = "server";
        this._stage("channel");
        const self = this;
        this.hostConn = {
          peer: "host", open: true, _closed: false, _transport: "server",
          send(msg) { self.send(msg); },
          close() { this._closed = true; this.open = false; try { self._ws && self._ws.close(); } catch (e) {} }
        };
        if (this.handlers.onConnected) this.handlers.onConnected(this.hostConn);
        if (this.handlers.onOpen) this.handlers.onOpen(this.roomCode);
        return;
      } catch (e) {
        lastError = e;
        if (e?.type === "server-unavailable") serverError = e;
        if (!this._alive(gen)) throw e;
        if (e?.type === "room-full" || e?.type === "in-match") throw e; // definitive: room is on server
        // Server unreachable OR room not on server (host may be
        // on PeerJS fallback): try PeerJS before giving up.
        console.warn("[Net] server join failed, falling back to PeerJS:", e?.message || e);
      }
    }

    if (!this.ENABLE_PEERJS_FALLBACK) {
      throw lastError || new Error(typeof t === "function" ? t("net_join_timeout") : "Connection timed out");
    }
    let raw;
    try {
      raw = await this._joinPeerJS(gen, 20000);
    } catch (e) {
      // Preserve a definitive room-not-found result; otherwise, if
      // the room server was unavailable, explain the possible free
      // daily limit instead of only showing a generic timeout.
      if (serverError && e?.type !== "peer-unavailable") throw serverError;
      throw e;
    }
    if (!this._alive(gen)) throw new Error("cancelled");
    this._transport = "peerjs";
    this.myPeerId = this._peerId;
    this.hostConn = {
      peer: raw.peer, open: true, _closed: false, _transport: "peerjs", _raw: raw,
      send(msg) { try { if (raw.open) raw.send(msg); } catch (e) {} },
      close() { this._closed = true; this.open = false; try { raw.close(); } catch (e) {} }
    };
    if (this.handlers.onConnected) this.handlers.onConnected(this.hostConn);
    if (this.handlers.onOpen) this.handlers.onOpen(this.roomCode);
  },

  // Reconnect to the same room after a server-auth socket drop.
  // Same generation/handlers; MP re-sends join with resume token.
  async reconnectServer(role, timeoutMs) {
    if (!this.roomCode) throw new Error("no room");
    const gen = this._gen;
    this._closeNotified = false;
    this._closed = false;
    await this._connectServer(this.roomCode, role || "client", gen, timeoutMs || 6000);
    if (!this._alive(gen)) throw new Error("cancelled");
    this._transport = "server";
    const self = this;
    this.hostConn = {
      peer: "server", open: true, _closed: false, _transport: "server",
      send(msg) { self.send(msg); },
      close() { this._closed = true; this.open = false; try { self._ws && self._ws.close(); } catch (e) {} }
    };
    return this.roomCode;
  },

  broadcast(msg) {
    this.conns = this.conns.filter(c => c.open || !c._closed);
    let sent = 0;
    if (this._transport === "server") {
      // Server-auth: DO owns state/lobby; client never broadcasts.
      if (this.auth === 2) return 0;
      this._wsSend({ to: null, data: msg });
      return this.conns.length;
    }
    this.conns.forEach(c => {
      if (c.open) {
        try { c.send(msg); sent++; } catch (e) {}
      } else if (msg && msg.type === "start") {
        // Queue start until channel opens (入到房開唔到局 fix).
        c.once ? c.once("open", () => { try { c.send(msg); } catch (e) {} })
               : c.on("open", () => { try { c.send(msg); } catch (e) {} });
      }
    });
    return sent;
  },

  send(msg) {
    // Settings carry the host's map choice; normalize client-side
    // too (server allowlists again, forged ids fall back).
    if (msg && msg.type === "settings" && msg.mapId !== undefined &&
        typeof normalizeMapId === "function") {
      msg = { ...msg, mapId: normalizeMapId(msg.mapId) };
      this.mapId = msg.mapId;
    }
    if (this._transport === "server") {
      if (this.auth === 2) this._wsSend(msg); // raw intent JSON
      else this._wsSend({ data: msg });      // legacy relay envelope
    }
    else if (this.hostConn) this.hostConn.send(msg);
  },

  sendTo(conn, msg) {
    if (conn && conn.open) conn.send(msg);
  },

  disconnect() {
    this.handlers = {}; // 唔好畀 async close event 影響下一個 session
    this._gen++;
    this._closed = true;
    try { if (this._ws) this._ws.close(); } catch (e) {}
    this._ws = null;
    this.conns.forEach(c => { c._silent = true; try { c.close(); } catch (e) {} });
    if (this._pendingPeerConn) this._pendingPeerConn._silent = true;
    try { if (this.peer) this.peer.destroy(); } catch (e) {}
    this.peer = null;
    this.conns = [];
    this.hostConn = null;
    this.isHost = false;
    this._transport = "";
    this.auth = 0;
    this.ownerId = "";
    this._role = "";
    this.roomCode = "";
    this.myPeerId = "";
  }
};
