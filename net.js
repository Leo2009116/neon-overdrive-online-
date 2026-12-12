const Net = {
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