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
          { urls: 'stun:stun3.l.google.com:19302' }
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

    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(undefined, this.getPeerOptions());
      this.peer = peer;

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

      // 以前只等 peer.open；房間唔存在／NAT 連唔通時 conn 永遠唔 open，
      // 個 promise 就會無限 hang。成個 join 流程一齊計時。
      const timeout = setTimeout(() => {
        fail(new Error(typeof t === "function" ? t("net_join_timeout") : "Connection timed out"));
      }, 12000);

      peer.on("open", id => {
        this.myPeerId = id;
        const conn = peer.connect(this.PEER_PREFIX + this.roomCode, { reliable: true });
        this.hostConn = conn;
        this.wireConn(conn, true);

        conn.on("open", () => {
          clearTimeout(timeout);
          if (this.handlers.onOpen) this.handlers.onOpen(this.roomCode);
          if (!settled) { settled = true; resolve(); }
        });

        conn.on("error", fail);
      });

      peer.on("error", e => {
        if (e?.type === "peer-unavailable") {
          fail(new Error(typeof t === "function" ? t("net_room_not_found") : "Room not found"));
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
      const i = this.conns.indexOf(conn);
      if (i >= 0) this.conns.splice(i, 1);
      if (this.handlers.onClose) this.handlers.onClose(conn);
    });
    conn.on("error", e => {
      if (this.handlers.onError) this.handlers.onError(e);
    });
  },

  broadcast(msg) {
    this.conns = this.conns.filter(c => c.open);
    this.conns.forEach(c => {
      try { c.send(msg); } catch (e) {}
    });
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