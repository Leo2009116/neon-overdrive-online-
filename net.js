// ============================================================
// NEON OVERDRIVE ONLINE // net.js
// Primary transport: MQTT-over-WSS relay via public brokers.
// Why: PeerJS/WebRTC P2P kept failing ICE (symmetric NAT / CGNAT,
// public TURN creds dead) even cloud-to-cloud. A WebSocket relay
// has no NAT traversal at all — both sides dial OUT to a broker.
// Host stays authoritative; only the pipe changed.
// Both sides connect to several brokers in parallel and publish
// to all of them (envelope-id dedupe on receive), so host/client
// meet as long as ANY one broker is reachable from both sides.
// PeerJS implementation kept dormant below (USE_PEERJS=false).
// ============================================================

const Net = {
  USE_PEERJS: false,
  BROKERS: [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://test.mosquitto.org:8081/mqtt",
    "wss://mqtt.eclipseprojects.io:443/mqtt"
  ],
  MQTT_CDNS: [
    "https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js",
    "https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js"
  ],
  peer: null,          // legacy field (PeerJS object when USE_PEERJS)
  conns: [],           // host side: virtual conn per client
  hostConn: null,      // client side: virtual conn to host
  isHost: false,
  roomCode: "",
  myPeerId: "",
  handlers: {},
  PEER_PREFIX: "neonovd-online-",
  loaded: false,
  _clients: [],        // mqtt clients (one per broker)
  _seq: 0,
  _seen: new Set(),
  _claimed: false,
  _presenceSeen: false,
  _closed: true,

  _topic(suffix) { return "neonovd-online/" + this.roomCode + "/" + suffix; },

  async loadMQTT() {
    if (window.mqtt) return;
    for (const url of this.MQTT_CDNS) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = url; s.crossOrigin = "anonymous";
          s.onload = resolve; s.onerror = reject;
          document.head.appendChild(s);
        });
        if (window.mqtt) return;
      } catch (e) { console.warn("[Net] MQTT CDN fail", url); }
    }
    throw new Error(typeof t === "function" ? t("net_cdn_fail") : "MQTT CDN load failed");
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

  // Connect to all brokers in parallel; resolve once >=1 is up
  // (plus a short grace window for the rest), reject if none.
  _connectBrokers(topics, willTopic) {
    return new Promise((resolve, reject) => {
      let settled = false, upCount = 0;
      const clients = [];
      this._clients = clients;
      const finish = () => {
        if (settled) return; settled = true;
        clearTimeout(hardTimeout);
        if (upCount > 0) resolve(upCount);
        else reject(new Error(typeof t === "function" ? t("net_join_timeout") : "Relay unreachable"));
      };
      const hardTimeout = setTimeout(finish, 12000);
      this.BROKERS.forEach(url => {
        let client;
        try {
          client = window.mqtt.connect(url, {
            clientId: this.myPeerId + "-" + Math.random().toString(36).slice(2, 7),
            clean: true, keepalive: 30, connectTimeout: 7000,
            reconnectPeriod: 3000,
            will: willTopic ? { topic: willTopic, payload: "", qos: 0, retain: true } : undefined
          });
        } catch (e) { return; }
        clients.push(client);
        client.on("connect", () => {
          upCount++;
          topics.forEach(tp => client.subscribe(tp, { qos: 0 }));
          if (this.isHost && this._claimed) this._publishPresence(client);
          if (upCount === 1) setTimeout(finish, 900); // grace for other brokers
        });
        client.on("message", (topic, payload) => this._onMqttMessage(topic, payload));
        client.on("error", () => {});
      });
      if (!clients.length) finish();
    });
  },

  _publish(topic, obj, opts) {
    const payload = typeof obj === "string" ? obj : JSON.stringify(obj);
    this._clients.forEach(c => {
      if (c.connected) { try { c.publish(topic, payload, opts || { qos: 0 }); } catch (e) {} }
    });
  },

  _envelope(data) {
    return { mid: this.myPeerId + ":" + (++this._seq), from: this.myPeerId, data };
  },

  _publishPresence(client) {
    const payload = JSON.stringify({ hostId: this.myPeerId, ts: Date.now() });
    if (client) { if (client.connected) client.publish(this._topic("presence"), payload, { qos: 0, retain: true }); }
    else this._publish(this._topic("presence"), payload, { qos: 0, retain: true });
  },

  _dedupe(mid) {
    if (!mid) return false;
    if (this._seen.has(mid)) return true;
    this._seen.add(mid);
    if (this._seen.size > 800) this._seen = new Set([...this._seen].slice(-400));
    return false;
  },

  _onMqttMessage(topic, payload) {
    if (this._closed) return;
    const text = payload.toString();
    if (topic.endsWith("/presence")) {
      if (this.isHost) {
        // Another host already claimed this code?
        try {
          const p = JSON.parse(text);
          if (p && p.hostId && p.hostId !== this.myPeerId && Date.now() - (p.ts || 0) < 600000) {
            this._presenceConflict = true;
          }
        } catch (e) {}
      } else {
        if (text) { this._presenceSeen = true; }
        else if (this._presenceSeen && this.hostConn) {
          // Host cleared presence = host left.
          this._presenceSeen = false;
          if (this.handlers.onClose) this.handlers.onClose(this.hostConn);
        }
      }
      return;
    }
    let env;
    try { env = JSON.parse(text); } catch (e) { return; }
    if (!env || env.from === this.myPeerId || this._dedupe(env.mid)) return;
    if (this.isHost) {
      if (!this._claimed) return;
      let conn = this.conns.find(c => c.peer === env.from);
      if (!conn) {
        conn = this._makeConn(env.from);
        this.conns.push(conn);
        if (this.handlers.onPeerConnected) this.handlers.onPeerConnected(conn);
      }
      if (this.handlers.onMessage) this.handlers.onMessage(env.data, conn);
      if (env.data && env.data.type === "leave") conn.close();
    } else {
      if (this.handlers.onMessage) this.handlers.onMessage(env.data, this.hostConn);
    }
  },

  _makeConn(peerId) {
    const self = this;
    const conn = {
      peer: peerId, open: true, _closed: false,
      send(msg) { self._publish(self._topic("to/" + peerId), self._envelope(msg)); },
      close() {
        if (conn._closed) return;
        conn._closed = true; conn.open = false;
        const i = self.conns.indexOf(conn);
        if (i >= 0) self.conns.splice(i, 1);
        if (self.handlers.onClose) self.handlers.onClose(conn);
      }
    };
    return conn;
  },

  async host() {
    if (this.USE_PEERJS) return NetPeerJS.host.call(Object.assign(NetPeerJS, { handlers: this.handlers }));
    await this.loadMQTT();
    this.isHost = true;
    this._closed = false;
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = this.genCode();
      this.roomCode = code;
      this.myPeerId = this._randId("host-");
      this._claimed = false;
      this._presenceConflict = false;
      try {
        this._stage("connecting");
        await this._connectBrokers(
          [this._topic("presence"), this._topic("to-host")],
          this._topic("presence")
        );
        // Wait briefly for a retained presence from another host.
        await new Promise(r => setTimeout(r, 800));
        if (this._presenceConflict) {
          this._endClients();
          continue; // code taken, try another
        }
        this._claimed = true;
        this._publishPresence();
        if (this.handlers.onOpen) this.handlers.onOpen(code);
        return code;
      } catch (e) {
        lastError = e;
        this._endClients();
      }
    }
    throw lastError || new Error(typeof t === "function" ? t("net_host_fail") : "Could not create room");
  },

  async join(code) {
    if (this.USE_PEERJS) return NetPeerJS.join.call(Object.assign(NetPeerJS, { handlers: this.handlers }), code);
    await this.loadMQTT();
    this.isHost = false;
    this._closed = false;
    this.roomCode = String(code || "").toUpperCase().trim();
    this.myPeerId = this._randId("c-");
    this._presenceSeen = false;
    this._stage("connecting");
    await this._connectBrokers([
      this._topic("presence"),
      this._topic("to-all"),
      this._topic("to/" + this.myPeerId)
    ], null);
    this._stage("finding");
    // Retained host presence tells us the room really exists.
    const deadline = Date.now() + 5000;
    while (!this._presenceSeen && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 150));
    }
    if (!this._presenceSeen) {
      this._endClients();
      const err = new Error(typeof t === "function" ? t("net_room_not_found") : "Room not found");
      err.type = "peer-unavailable"; err.noRetry = true;
      throw err;
    }
    this._stage("channel");
    const self = this;
    this.hostConn = {
      peer: "host", open: true, _closed: false,
      send(msg) { self.send(msg); },
      close() { this._closed = true; this.open = false; }
    };
    if (this.handlers.onConnected) this.handlers.onConnected(this.hostConn);
    if (this.handlers.onOpen) this.handlers.onOpen(this.roomCode);
  },

  broadcast(msg) {
    if (this.USE_PEERJS) return NetPeerJS.broadcast(msg);
    this._publish(this._topic("to-all"), this._envelope(msg));
    return this.conns.length;
  },

  send(msg) {
    if (this.USE_PEERJS) return NetPeerJS.send(msg);
    this._publish(this._topic("to-host"), this._envelope(msg));
  },

  sendTo(conn, msg) {
    if (this.USE_PEERJS) return NetPeerJS.sendTo(conn, msg);
    if (conn && conn.open) conn.send(msg);
  },

  _endClients() {
    this._clients.forEach(c => { try { c.end(true); } catch (e) {} });
    this._clients = [];
  },

  disconnect() {
    this.handlers = {}; // 唔好畀 async close event 影響下一個 session
    this._closed = true;
    if (this.isHost && this._claimed && this.roomCode) {
      this._publish(this._topic("presence"), "", { qos: 0, retain: true });
    }
    this._endClients();
    try { if (this.peer) this.peer.destroy(); } catch (e) {}
    this.peer = null;
    this.conns = [];
    this.hostConn = null;
    this.isHost = false;
    this._claimed = false;
    this.roomCode = "";
    this.myPeerId = "";
    this._seen = new Set();
  }
};

// ---- Dormant PeerJS transport (USE_PEERJS=false) ----
const NetPeerJS = {
  peer: null,
  conns: [],
  hostConn: null,
  isHost: false,
  roomCode: "",
  myPeerId: "",
  handlers: {},
  PEER_PREFIX: "neonovd-online-",
  loaded: false,

  async loadPeerJS() {
    if (this.loaded || window.Peer) { this.loaded = true; return; }
    const cdns = [
      "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
      "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"
    ];
    for (let url of cdns) {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = url;
          s.crossOrigin = "anonymous";
          s.onload = () => { this.loaded = true; resolve(); };
          s.onerror = () => reject(new Error("CDN load fail: " + url));
          document.head.appendChild(s);
        });
        if (window.Peer) return;
      } catch (e) {
        console.warn("[Net] CDN 載入失敗，嘗試下一個...", e);
      }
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
          // TURN relay fallback: STUN alone cannot traverse symmetric
          // NAT / carrier CGNAT (the common "join timeout" cause).
          // OpenRelay public/free tier with sample credentials; for
          // production reliability use your own Metered/Cloudflare
          // TURN account and swap these credentials.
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

  init(callbacks) {
    this.handlers = callbacks || {};
  },

  async host() {
    await this.loadPeerJS();
    this.isHost = true;

    // 房間碼撞名時自動換碼重試，唔好直接失敗。
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = this.genCode();
      this.roomCode = code;
      try {
        return await this._hostOnce(code);
      } catch (e) {
        lastError = e;
        if (e?.type !== "unavailable-id") throw e;
      }
    }
    throw lastError || new Error(typeof t === "function" ? t("net_host_fail") : "Could not create room");
  },

  _hostOnce(code) {
    const fullId = this.PEER_PREFIX + code;
    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(fullId, this.getPeerOptions());
      this.peer = peer;

      const timeout = setTimeout(() => {
        if (!peer.open && !settled) {
          settled = true;
          try { peer.destroy(); } catch (e) {}
          reject(new Error(typeof t === "function" ? t("net_host_timeout") : "Connection timed out"));
        }
      }, 10000);

      peer.on("open", id => {
        clearTimeout(timeout);
        this.myPeerId = id;
        if (this.handlers.onOpen) this.handlers.onOpen(code);
        if (!settled) { settled = true; resolve(code); }
      });

      peer.on("connection", conn => {
        this.conns.push(conn);
        this.wireConn(conn);
      });

      // Signaling socket drop != match over: reconnect so the room
      // code stays joinable instead of silently dying in the lobby.
      peer.on("disconnected", () => {
        if (!peer.destroyed) { try { peer.reconnect(); } catch (e) {} }
      });

      peer.on("error", e => {
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          try { peer.destroy(); } catch (err) {}
          reject(e);
        } else if (this.handlers.onError) {
          this.handlers.onError(e);
        }
      });
    });
  },

  async join(code) {
    await this.loadPeerJS();
    this.isHost = false;
    this.roomCode = String(code || "").toUpperCase().trim();

    // TURN allocation + ICE through CGNAT is slow: 12s was too short.
    // Two attempts (~25s budget each stage flow); room-not-found is
    // definitive and does not retry.
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0 && this.handlers.onStage) this.handlers.onStage("retry");
      try {
        return await this._joinOnce(attempt === 0 ? 20000 : 25000);
      } catch (e) {
        lastError = e;
        if (e?.type === "peer-unavailable" || e?.noRetry) throw e;
        // Clean the failed peer before retrying with a fresh one.
        try { if (this.peer) this.peer.destroy(); } catch (err) {}
        this.peer = null; this.hostConn = null;
      }
    }
    throw lastError || new Error(typeof t === "function" ? t("net_join_timeout") : "Connection timed out");
  },

  _joinOnce(timeoutMs) {
    const stage = (name) => { if (this.handlers.onStage) this.handlers.onStage(name); };
    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(undefined, this.getPeerOptions());
      this.peer = peer;
      stage("connecting");

      const fail = e => {
        if (settled) {
          if (this.handlers.onError) this.handlers.onError(e);
          return;
        }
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
        if (!peer.destroyed && !settled) { try { peer.reconnect(); } catch (e) {} }
      });

      peer.on("open", id => {
        this.myPeerId = id;
        stage("finding");
        const conn = peer.connect(this.PEER_PREFIX + this.roomCode, { reliable: true });
        this.hostConn = conn;
        this.wireConn(conn, true);
        stage("channel");

        // ICE failure (NAT blocked even via TURN) should fail fast so
        // the automatic retry can start instead of waiting full timeout.
        const pc = conn.peerConnection;
        if (pc && pc.addEventListener) {
          pc.addEventListener("iceconnectionstatechange", () => {
            if (pc.iceConnectionState === "failed") {
              fail(new Error(typeof t === "function" ? t("net_join_timeout") : "ICE failed"));
            }
          });
        }

        conn.on("open", () => {
          clearTimeout(timeout);
          if (this.handlers.onOpen) this.handlers.onOpen(this.roomCode);
          if (!settled) { settled = true; resolve(); }
        });

        conn.on("error", fail);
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

  wireConn(conn, isClientSide = false) {
    conn.on("open", () => {
      if (isClientSide && this.handlers.onConnected) this.handlers.onConnected(conn);
      if (!isClientSide && this.handlers.onPeerConnected) this.handlers.onPeerConnected(conn);
    });
    conn.on("data", data => {
      if (this.handlers.onMessage) this.handlers.onMessage(data, conn);
    });
    conn.on("close", () => {
      conn._closed = true;
      const i = this.conns.indexOf(conn);
      if (i >= 0) this.conns.splice(i, 1);
      if (this.handlers.onClose) this.handlers.onClose(conn);
    });
    conn.on("error", e => {
      if (this.handlers.onError) this.handlers.onError(e);
    });
  },

  broadcast(msg) {
    // Keep still-connecting conns: dropping them here meant a client
    // whose data channel was not open yet never received "start"
    // and sat in the lobby while the host played ("入到房開唔到局").
    this.conns = this.conns.filter(c => c.open || !c._closed);
    let sent = 0;
    this.conns.forEach(c => {
      if (c.open) {
        try { c.send(msg); sent++; } catch (e) {}
      } else if (msg && msg.type === "start") {
        // Queue the start packet until the channel opens.
        c.once ? c.once("open", () => { try { c.send(msg); } catch (e) {} })
               : c.on("open", () => { try { c.send(msg); } catch (e) {} });
      }
    });
    return sent;
  },

  send(msg) {
    try { if (this.hostConn && this.hostConn.open) this.hostConn.send(msg); } catch (e) {}
  },

  sendTo(conn, msg) {
    try { if (conn && conn.open) conn.send(msg); } catch (e) {}
  },

  disconnect() {
    this.handlers = {}; // 唔好畀 async close event 影響下一個 session
    try { if (this.hostConn) this.hostConn.close(); } catch (e) {}
    this.conns.forEach(c => { try { c.close(); } catch (e) {} });
    try { if (this.peer) this.peer.destroy(); } catch (e) {}
    this.peer = null;
    this.conns = [];
    this.hostConn = null;
    this.isHost = false;
    this.roomCode = "";
    this.myPeerId = "";
  }

};
