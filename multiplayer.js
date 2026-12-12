// ============================================================
// NEON OVERDRIVE ONLINE // multiplayer.js
// PVE + PVP 混合大亂鬥版 (終極完美修復)
// ============================================================

const MP = {
  active: false,
  isHost: false,
  myId: "",
  myName: "",
  myTeam: "red",
  players: {},
  bullets: [],
  obstacles: [],
  enemies: [],
  scores: { red: 0, blue: 0 },
  matchStart: 0,
  matchEnd: 0,
  finished: false,
  input: { mx: 0, my: 0, angle: 0, shoot: false },
  
  _tickTimer: null,
  _inputTimer: null,
  _respawnTimers: {},
  _lastStepAt: 0,
  _fireReadyAt: 0,
  _enemySpawnTimer: 0,
  _hudCollapsed: false,
  _sessionSeq: 0,
  _joinRejected: false,
  _startSeq: 0,
  _lastStartMatchStart: 0,
  botsEnabled: true,
  _fx: [],
  _fxRender: [],
  _botSeq: 0,
  SKILL: { PARRY_CD: 1600, PARRY_WINDOW: 480, NOVA_CD: 7000, NOVA_R: 330, NOVA_DMG: 45, WARP_CD: 5000, WARP_DIST: 300 },
  BOT_NAMES: ["VEX","JUNO","ORION","NOVA-7","KAIRO","LYRA","ZEPHYR","ONYX","RUNE","SABLE","ECHO","VOLT"],

  _initCombat(p) {
    p.afk = !!p.afk; p.bot = !!p.bot;
    p.god = false; p.godInv = false; p.godOhk = false; p.godCd = false;
    p.parryUntil = 0; p.parryCdUntil = 0; p.novaCdUntil = 0; p.warpCdUntil = 0;
    p.stunUntil = 0; p.dashUntil = 0; p._fireReadyAt = p._fireReadyAt || 0;
    p._aimErr = 0; p._aimErrAt = 0; p._strafeSeed = Math.random() * 10;
    return p;
  },

  _addFx(k, x, y, team, id) {
    const fx = { k, x: Math.round(x), y: Math.round(y), team: team || "", id: id || "" };
    this._fx.push(fx);
    this._fxRender.push({ ...fx, at: performance.now() });
    if (this._fxRender.length > 40) this._fxRender.splice(0, this._fxRender.length - 40);
  },

  _syncOwnGod(p) {
    const on = typeof GodMode !== "undefined" && GodMode.promoActive;
    p.godInv = !!(on && GodMode.invincible);
    p.godOhk = !!(on && GodMode.oneHitKill);
    p.godCd = !!(on && GodMode.zeroCooldown);
    p.god = p.godInv || p.godOhk || p.godCd;
  },

  syncGod() {
    if (!this.active) return;
    const me = this.players[this.myId];
    if (this.isHost) { if (me) this._syncOwnGod(me); return; }
    const on = typeof GodMode !== "undefined" && GodMode.promoActive;
    Net.send({ type: "god", inv: !!(on && GodMode.invincible), ohk: !!(on && GodMode.oneHitKill), cd: !!(on && GodMode.zeroCooldown) });
  },

  setAfk(on) {
    const me = this.players[this.myId];
    if (me) me.afk = !!on;
    if (this.active && !this.isHost) Net.send({ type: "afk", on: !!on });
    this.updateMPHud();
  },

  useSkill(skill) {
    if (!this.active || this.finished) return false;
    const me = this.players[this.myId];
    if (!me || !me.alive) return false;
    const angle = Number.isFinite(this._mouseAngle) ? this._mouseAngle : me.angle;
    if (this.isHost) return this.hostApplySkill(this.myId, skill, angle);
    // Client: send intent only; host validates cooldown/effects.
    Net.send({ type: "skill", skill, angle });
    const now = performance.now();
    if (skill === "parry" && now >= (me.parryCdUntil || 0)) { me.parryUntil = now + this.SKILL.PARRY_WINDOW; me.parryCdUntil = now + this.SKILL.PARRY_CD; }
    if (skill === "nova" && now >= (me.novaCdUntil || 0)) me.novaCdUntil = now + this.SKILL.NOVA_CD;
    if (skill === "warp" && now >= (me.warpCdUntil || 0)) me.warpCdUntil = now + this.SKILL.WARP_CD;
    return true;
  },

  hostApplySkill(id, skill, angle) {
    const p = this.players[id];
    if (!p || !p.alive || !this.active || this.finished) return false;
    const now = performance.now();
    const zeroCd = !!p.godCd;
    if (skill === "parry") {
      if (!zeroCd && now < (p.parryCdUntil || 0)) return false;
      p.parryUntil = now + this.SKILL.PARRY_WINDOW;
      p.parryCdUntil = zeroCd ? 0 : now + this.SKILL.PARRY_CD;
      this._addFx("parry", p.x, p.y, p.team, id);
      return true;
    }
    if (skill === "nova") {
      if (!zeroCd && now < (p.novaCdUntil || 0)) return false;
      p.novaCdUntil = zeroCd ? 0 : now + this.SKILL.NOVA_CD;
      this._addFx("nova", p.x, p.y, p.team, id);
      const R = this.SKILL.NOVA_R;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= R + e.r) {
          e.hp -= p.godOhk ? 9999 : this.SKILL.NOVA_DMG;
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          e.x += Math.cos(a) * 90; e.y += Math.sin(a) * 90;
          this.resolveCollision(e, e.r);
          if (e.hp <= 0) { this.scores[p.team]++; this.enemies.splice(j, 1); }
        }
      }
      Object.entries(this.players).forEach(([oid, o]) => {
        if (oid === id || !o.alive || o.team === p.team) return;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d <= R) {
          const a = Math.atan2(o.y - p.y, o.x - p.x);
          o.x = Math.max(0, Math.min(MAP_SIZE, o.x + Math.cos(a) * 110));
          o.y = Math.max(0, Math.min(MAP_SIZE, o.y + Math.sin(a) * 110));
          this.resolveCollision(o, MP_CONFIG.PLAYER_RADIUS);
          this.damagePlayer(oid, p.godOhk ? 100 : this.SKILL.NOVA_DMG, id);
        }
      });
      return true;
    }
    if (skill === "warp") {
      if (!zeroCd && now < (p.warpCdUntil || 0)) return false;
      p.warpCdUntil = zeroCd ? 0 : now + this.SKILL.WARP_CD;
      const a = Number.isFinite(angle) ? angle : (p.angle || 0);
      this._addFx("warp", p.x, p.y, p.team, id);
      p.x = Math.max(0, Math.min(MAP_SIZE, p.x + Math.cos(a) * this.SKILL.WARP_DIST));
      p.y = Math.max(0, Math.min(MAP_SIZE, p.y + Math.sin(a) * this.SKILL.WARP_DIST));
      this.resolveCollision(p, MP_CONFIG.PLAYER_RADIUS);
      p.x = Math.max(0, Math.min(MAP_SIZE, p.x));
      p.y = Math.max(0, Math.min(MAP_SIZE, p.y));
      p.dashUntil = now + 280;
      p.angle = a;
      this._addFx("warp", p.x, p.y, p.team, id);
      return true;
    }
    return false;
  },

  // Returns "parried" | "blocked" | "hit" | "dead" | "none".
  damagePlayer(id, dmg, attackerId) {
    const p = this.players[id];
    if (!p || !p.alive) return "none";
    const now = performance.now();
    if (now < (p.parryUntil || 0)) {
      p.parryUntil = 0; p.parryCdUntil = 0; p.warpCdUntil = 0; // perfect parry refresh
      this._addFx("perfect", p.x, p.y, p.team, id);
      return "parried";
    }
    if (now < (p.dashUntil || 0)) return "blocked";
    if (p.godInv) { this._addFx("godblock", p.x, p.y, p.team, id); return "blocked"; }
    p.hp -= Math.max(0, Math.min(100, dmg));
    if (p.hp <= 0) {
      p.hp = 0; p.alive = false;
      const atk = attackerId && this.players[attackerId];
      if (atk && atk.team !== p.team && this.scores[atk.team] !== undefined) this.scores[atk.team]++;
      this.scheduleRespawn(id);
      return "dead";
    }
    return "hit";
  },

  clearMatchTimers() {
    if (this._tickTimer) { clearInterval(this._tickTimer); this._tickTimer = null; }
    if (this._inputTimer) { clearInterval(this._inputTimer); this._inputTimer = null; }
    Object.values(this._respawnTimers || {}).forEach(t => clearTimeout(t));
    this._respawnTimers = {};
  },

  resetInput() {
    this.input = { mx: 0, my: 0, angle: this.input?.angle || 0, shoot: false };
    this._keys = {};
    this._hasMouseAim = false;
    if (this._touch) { this._touch.active = false; this._touch.id = null; this._touch.dx = 0; this._touch.dy = 0; }
    if (this._aimTouch) { this._aimTouch.active = false; this._aimTouch.id = null; }
  },

  resolveCollision(entity, radius) {
    for (const o of this.obstacles) {
      const d = Math.hypot(entity.x - o.x, entity.y - o.y);
      const minD = radius + o.r;
      if (d < minD && d > 0.01) {
        const a = Math.atan2(entity.y - o.y, entity.x - o.x);
        entity.x = o.x + Math.cos(a) * minD;
        entity.y = o.y + Math.sin(a) * minD;
      }
    }
  },

  scheduleRespawn(id) {
    if (this._respawnTimers[id]) clearTimeout(this._respawnTimers[id]);
    this._respawnTimers[id] = setTimeout(() => {
      delete this._respawnTimers[id];
      if (!this.active || this.finished) return;
      if (this.players[id] && !this.players[id].alive) {
        this.players[id].hp = MP_CONFIG.PLAYER_HP;
        this.players[id].alive = true;
        this.players[id].x = MAP_SIZE / 2 + (Math.random() - 0.5) * 400;
        this.players[id].y = MAP_SIZE / 2 + (Math.random() - 0.5) * 400;
        this.resolveCollision(this.players[id], MP_CONFIG.PLAYER_RADIUS);
        this.players[id].lastUpdate = performance.now();
      }
    }, 3000);
  },

  // 已經存在於 HTML，這個函數作為備用防呆
  injectLobbyUI() {
    if (document.getElementById("mp-lobby-overlay")) return;
    // ... (省略，因為我們已經在 HTML 寫好了，這裡不再重複貼長代碼)
  },

  bindDynamicUI() {
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    bind("mp-leave-btn", () => this.exitLobby());
    bind("mp-leave-btn-2", () => this.exitLobby());
    
    bind("mp-create-btn", () => {
      document.getElementById("mp-mode-select").classList.add("hidden");
      this.setStatus(t("mp_loading_module"));
      this.hostRoom();
    });
    
    bind("mp-join-btn", () => {
      document.getElementById("mp-mode-select").classList.add("hidden");
      document.getElementById("mp-join-form").classList.remove("hidden");
    });
    
    bind("mp-join-confirm-btn", () => {
      const codeEl = document.getElementById("mp-code-input");
      const code = (codeEl?.value || "").trim().toUpperCase();
      if (code.length !== 6) { alert(t("mp_need_code")); return; }
      document.getElementById("mp-join-form").classList.add("hidden");
      this.joinRoom(code);
    });
    
    bind("mp-copy-code-btn", () => {
      const el = document.getElementById("mp-room-code-display");
      if (el) {
        navigator.clipboard?.writeText(el.textContent).then(() => {
          AudioSys.playCoin();
          alert(t("mp_code_copied") + el.textContent);
        }).catch(() => alert(t("mp_copy_manual") + el.textContent));
      }
    });
    
    // Start must respond to touch immediately (click can be cancelled
    // on mobile); bindPress is defined in ui.js, loaded after this
    // file but before enterLobby() ever runs. Guard against stacking
    // listeners because bindDynamicUI runs on every lobby entry.
    const startBtn = document.getElementById("mp-start-btn");
    if (startBtn && !startBtn.dataset.pressBound) {
      startBtn.dataset.pressBound = "1";
      if (typeof bindPress === "function") bindPress("mp-start-btn", () => this.hostStartMatch());
      else startBtn.onclick = () => this.hostStartMatch();
    }
    bind("mp-result-return-btn", () => this.returnToLobby());
    bind("mp-afk-btn", () => { if (typeof AfkSys !== "undefined") AfkSys.toggleAutoBattle(); });
    bind("mp-god-btn", () => document.getElementById("god-panel")?.classList.toggle("hidden"));
    bind("mp-diy-btn", () => {
      document.getElementById("diy-overlay")?.classList.remove("hidden");
      if (typeof DiySys !== "undefined") DiySys.init();
    });
    bind("mp-settings-btn", () => { if (typeof openSettingsModal === "function") openSettingsModal(); });
    bind("mp-leave-match-btn", () => this.exitLobby());
    const botsToggle = document.getElementById("mp-bots-toggle");
    if (botsToggle && !botsToggle.dataset.bound) {
      botsToggle.dataset.bound = "1";
      try { this.botsEnabled = localStorage.getItem("neon_mp_bots") !== "0"; } catch (e) {}
      botsToggle.checked = this.botsEnabled;
      botsToggle.addEventListener("change", () => {
        this.botsEnabled = !!botsToggle.checked;
        try { localStorage.setItem("neon_mp_bots", this.botsEnabled ? "1" : "0"); } catch (e) {}
        if (this.isHost) this.broadcastLobbyState();
        this.renderLobbyPlayers();
      });
    }

    bind("mp-hud-collapse-btn", () => {
      const left = document.getElementById("mp-hud-left");
      const right = document.getElementById("mp-hud-right");
      const scoreBox = document.getElementById("mp-score-display");
      const timer = document.getElementById("mp-timer");
      const btn = document.getElementById("mp-hud-collapse-btn");
      
      this._hudCollapsed = !this._hudCollapsed;
      if (this._hudCollapsed) {
        left.style.display = "none";
        scoreBox.style.transform = "scale(0.6) translate(20px, -15px)";
        scoreBox.style.opacity = "0.3";
        timer.style.opacity = "0";
        right.style.background = "transparent";
        right.style.border = "none";
        right.style.boxShadow = "none";
        btn.textContent = "➕";
      } else {
        left.style.display = "flex";
        scoreBox.style.transform = "none";
        scoreBox.style.opacity = "1";
        timer.style.opacity = "1";
        right.style.background = "rgba(6,10,20,.92)";
        right.style.border = "1.5px solid var(--border-subtle)";
        right.style.boxShadow = "none";
        btn.textContent = "➖";
      }
    });
  },

  enterLobby() {
    this.injectLobbyUI();
    this.bindDynamicUI();
    this.clearMatchTimers();
    this.resetInput();
    this.active = false;
    this.finished = false;
    document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
    this.renderLobbyPlayers();
    this.setStatus("—");
    document.getElementById("mp-mode-select")?.classList.remove("hidden");
    document.getElementById("mp-join-form")?.classList.add("hidden");
    document.getElementById("mp-room-code-box")?.classList.add("hidden");
    document.getElementById("mp-host-controls")?.classList.add("hidden");
  },

  returnToLobby() {
    this._removeBots();
    document.body.classList.remove("mp-active");
    document.getElementById("active-skills-hud")?.classList.add("hidden");
    this.clearMatchTimers();
    this.resetInput();
    this.active = false;
    this.finished = false;
    this.bullets = []; this.enemies = [];
    this.scores = { red: 0, blue: 0 };
    this.matchStart = 0; this.matchEnd = 0;
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    document.getElementById("mp-hud")?.classList.add("hidden");
    document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
    document.getElementById("mp-mode-select")?.classList.add("hidden");
    document.getElementById("mp-join-form")?.classList.add("hidden");
    if (this.isHost) {
      document.getElementById("mp-room-code-box")?.classList.remove("hidden");
      document.getElementById("mp-host-controls")?.classList.remove("hidden");
      this.broadcastLobbyState();
      this.setStatus(t("mp_waiting"));
    } else {
      this.setStatus(t("mp_wait_next"));
    }
    this.renderLobbyPlayers();
    state = "MENU"; syncBodyStateAttr();
  },

  exitLobby() {
    document.body.classList.remove("mp-active");
    document.getElementById("active-skills-hud")?.classList.add("hidden");
    this._sessionSeq++;
    this.clearMatchTimers();
    this.resetInput();
    if (!this.isHost) Net.send({ type: "leave" });
    Net.disconnect();
    this.isHost = false;
    this._joinRejected = false;
    this.players = {}; this.bullets = []; this.obstacles = []; this.enemies = [];
    this.active = false;
    this.finished = false;
    this.scores = { red: 0, blue: 0 };
    this.matchStart = 0; this.matchEnd = 0;
    this.myId = "";
    document.getElementById("mp-lobby-overlay")?.classList.add("hidden");
    document.getElementById("mp-hud")?.classList.add("hidden");
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    document.getElementById("menu-overlay")?.classList.remove("hidden");
    state = "MENU"; syncBodyStateAttr();
  },

  async hostRoom() {
    const name = (SaveSys.data.commanderName || "Commander").slice(0, 12);
    this.myName = name;
    this.isHost = true;
    this._sessionSeq++;
    this.myTeam = "red"; // 房主固定紅隊
    const session = this._sessionSeq;
    Net.disconnect();

    Net.init({
      onOpen: (code) => {
        this.myId = Net.myPeerId;
        this.players[this.myId] = this._initCombat({
          x: MAP_SIZE / 2, y: MAP_SIZE / 2,
          hp: MP_CONFIG.PLAYER_HP, team: this.myTeam,
          angle: 0, alive: true, name, lastUpdate: performance.now()
        });
        this.showRoomCode(code);
        this.setStatus(t("mp_waiting"));
        this.renderLobbyPlayers();
      },
      onMessage: (data, conn) => this.hostHandleMessage(data, conn),
      onClose: (conn) => {
        const id = conn?.peer;
        if (id && this.players[id]) {
          delete this.players[id];
          if (this._respawnTimers[id]) { clearTimeout(this._respawnTimers[id]); delete this._respawnTimers[id]; }
          this.broadcastLobbyState();
          this.renderLobbyPlayers();
          if (!this.active) this.setStatus(t("mp_player_left"));
        }
      },
      onError: (e) => { if (!this.active) this.setStatus(t("mp_conn_fail") + (e?.message || e)); }
    });

    try { await Net.host(); } catch (e) {
      if (session !== this._sessionSeq) return; // stale: newer session owns Net
      Net.disconnect(); this.setStatus(t("mp_conn_fail") + (e?.message || e));
    }
  },

  async joinRoom(code) {
    const name = (SaveSys.data.commanderName || "Commander").slice(0, 12);
    this.myName = name;
    this.isHost = false;
    this._joinRejected = false;
    const session = ++this._sessionSeq;

    this.setStatus(t("mp_connecting"));
    Net.disconnect();
    Net.init({
      onOpen: () => { this.myId = Net.myPeerId; Net.send({ type: "join", name }); },
      onStage: (stage) => {
        if (session !== this._sessionSeq) return;
        const key = { connecting: "mp_stage_connecting", finding: "mp_stage_finding", channel: "mp_stage_channel", retry: "mp_stage_retry" }[stage];
        if (key) this.setStatus(t(key));
      },
      onMessage: (data) => this.clientHandleMessage(data),
      onClose: () => {
        if (session !== this._sessionSeq) return;
        this.clearMatchTimers();
        this.active = false;
        document.getElementById("mp-hud")?.classList.add("hidden");
        document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
        if (this._joinRejected) return; // 保留「對戰進行中／房間已滿」訊息畀用戶睇
        this.setStatus(t("mp_host_left"));
        setTimeout(() => { if (session === this._sessionSeq) this.exitLobby(); }, 2000);
      },
      onError: (e) => { if (!this.active) this.setStatus(t("mp_conn_fail") + (e?.message || e)); }
    });

    try { await Net.join(code); } catch (e) {
      if (session !== this._sessionSeq) return;
      Net.disconnect(); this.setStatus(t("mp_conn_fail") + (e?.message || e));
    }
  },

  showRoomCode(code) {
    const el = document.getElementById("mp-room-code-display"); if (el) el.textContent = code;
    const box = document.getElementById("mp-room-code-box"); if (box) box.classList.remove("hidden");
    const hostBtns = document.getElementById("mp-host-controls"); if (hostBtns) hostBtns.classList.remove("hidden");
  },

  setStatus(msg) { const el = document.getElementById("mp-status"); if (el) el.textContent = msg; },

  hostHandleMessage(data, conn) {
    if (!data || typeof data !== "object") return;

    if (data.type === "join") {
      const id = conn.peer;
      if (this.active) {
        // A real player can take over an AI bot slot mid-match.
        const botEntry = this.botsEnabled
          ? Object.entries(this.players).find(([, p]) => p.bot)
          : null;
        if (!botEntry) {
          Net.sendTo(conn, { type: "error", msgKey: "mp_in_match", msg: t("mp_in_match") });
          setTimeout(() => { try { conn.close(); } catch (e) {} }, 300);
          return;
        }
        const [botId, bot] = botEntry;
        const team = bot.team;
        this.players[id] = this._initCombat({
          x: bot.x, y: bot.y, hp: MP_CONFIG.PLAYER_HP, team, angle: bot.angle || 0,
          alive: true, name: String(data.name || "Player").slice(0, 12), lastUpdate: performance.now()
        });
        delete this.players[botId];
        if (this._respawnTimers[botId]) { clearTimeout(this._respawnTimers[botId]); delete this._respawnTimers[botId]; }
        Net.sendTo(conn, { type: "welcome", yourId: id, yourTeam: team, proto: 2, botsEnabled: this.botsEnabled });
        const teams = {}; const playerList = [];
        Object.entries(this.players).forEach(([pid, p]) => {
          teams[pid] = p.team;
          playerList.push({ id: pid, x: p.x, y: p.y, hp: p.hp, team: p.team, name: p.name, bot: !!p.bot, afk: !!p.afk, god: !!p.god });
        });
        Net.sendTo(conn, { type: "start", seq: this._startSeq, obstacles: this.obstacles, players: playerList, teams, matchStart: this.matchStart, matchEnd: this.matchEnd });
        this.renderLobbyPlayers();
        return;
      }
      if (!this.players[id] && Object.keys(this.players).length >= MP_CONFIG.MAX_PLAYERS) {
        Net.sendTo(conn, { type: "error", msgKey: "mp_room_full", msg: t("mp_room_full") });
        setTimeout(() => { try { conn.close(); } catch (e) {} }, 300);
        return;
      }
      // 自動平衡兩隊，避免所有客機都塞入藍隊變成 1 打 5。
      const redCount = Object.values(this.players).filter(p => p.team === "red").length;
      const blueCount = Object.values(this.players).filter(p => p.team === "blue").length;
      let team = blueCount < redCount ? "blue" : "red";
      if (team === "red" && redCount >= MP_CONFIG.TEAM_MAX) team = "blue";
      if (team === "blue" && blueCount >= MP_CONFIG.TEAM_MAX) team = "red";

      this.players[id] = this._initCombat({ x: MAP_SIZE / 2 + (Math.random() - 0.5) * 400, y: MAP_SIZE / 2 + (Math.random() - 0.5) * 400, hp: MP_CONFIG.PLAYER_HP, team, angle: 0, alive: true, name: String(data.name || "Player").slice(0, 12), lastUpdate: performance.now() });
      Net.sendTo(conn, { type: "welcome", yourId: id, yourTeam: team, proto: 2, botsEnabled: this.botsEnabled });
      this.broadcastLobbyState(); this.renderLobbyPlayers();
    } else if (data.type === "skill") {
      if (this.active && ["parry", "nova", "warp"].includes(data.skill)) {
        this.hostApplySkill(conn.peer, data.skill, Number(data.angle));
      }
    } else if (data.type === "afk") {
      const p = this.players[conn.peer];
      if (p) { p.afk = !!data.on; this.broadcastLobbyState(); this.renderLobbyPlayers(); }
    } else if (data.type === "god") {
      const p = this.players[conn.peer];
      if (p) {
        p.godInv = !!data.inv; p.godOhk = !!data.ohk; p.godCd = !!data.cd;
        p.god = p.godInv || p.godOhk || p.godCd;
        this.broadcastLobbyState(); this.renderLobbyPlayers();
      }
    } else if (data.type === "input") {
      const p = this.players[conn.peer];
      if (p && this.active && p.alive && !p.afk) {
        const x = Number(data.x), y = Number(data.y), angle = Number(data.angle);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(angle)) return;
        const now = performance.now();
        const elapsed = Math.min(0.5, Math.max(0.016, (now - (p.lastUpdate || now)) / 1000));
        // 客機回報位置，但房主限制單次移動距離，防止 NaN / 瞬移令狀態損壞。
        const maxStep = MP_CONFIG.PLAYER_SPEED * 60 * elapsed * 1.8 + 24;
        const dx = x - p.x, dy = y - p.y;
        const dist = Math.hypot(dx, dy);
        const scale = dist > maxStep && dist > 0 ? maxStep / dist : 1;
        p.x = Math.max(0, Math.min(MAP_SIZE, p.x + dx * scale));
        p.y = Math.max(0, Math.min(MAP_SIZE, p.y + dy * scale));
        this.resolveCollision(p, MP_CONFIG.PLAYER_RADIUS);
        p.x = Math.max(0, Math.min(MAP_SIZE, p.x));
        p.y = Math.max(0, Math.min(MAP_SIZE, p.y));
        p.angle = angle; p.lastUpdate = now;
        const cooldownMs = MP_CONFIG.FIRE_DELAY * (1000 / 60);
        if (data.shoot && now >= (p._fireReadyAt || 0)) {
          this.spawnBulletFor(conn.peer, p);
          p._fireReadyAt = now + cooldownMs;
        }
      }
    } else if (data.type === "leave") {
      delete this.players[conn.peer]; this.broadcastLobbyState(); this.renderLobbyPlayers();
    }
  },

  broadcastLobbyState() {
    const list = Object.entries(this.players).map(([id, p]) => ({ id, name: p.name, team: p.team, hp: p.hp, bot: !!p.bot, afk: !!p.afk, god: !!p.god }));
    Net.broadcast({ type: "lobby", players: list, scores: this.scores, botsEnabled: this.botsEnabled });
  },

  clientHandleMessage(data) {
    if (!data || typeof data !== "object") return;
    if (data.type === "welcome") {
      this._joinRejected = false;
      this.myId = data.yourId; this.myTeam = data.yourTeam;
      if (typeof data.botsEnabled === "boolean") this.botsEnabled = data.botsEnabled;
      if (data.proto !== 2) this.setStatus(t("mp_update_needed"));
      else this.setStatus(t("mp_ready") + " · " + t(this.myTeam === "red" ? "mp_team_red" : "mp_team_blue"));
    } else if (data.type === "lobby") {
      if (this.active) return;
      const map = {};
      (data.players || []).forEach(p => {
        const old = this.players[p.id] || {};
        map[p.id] = this._initCombat({ x: old.x ?? MAP_SIZE / 2, y: old.y ?? MAP_SIZE / 2, hp: p.hp, team: p.team, angle: old.angle || 0, alive: true, name: p.name, bot: !!p.bot, afk: !!p.afk, lastUpdate: performance.now() });
        map[p.id].god = !!p.god;
      });
      this.players = map; if (data.scores) this.scores = data.scores;
      if (typeof data.botsEnabled === "boolean") this.botsEnabled = data.botsEnabled;
      this.renderLobbyPlayers();
    } else if (data.type === "start") {
      // Host resends start for reliability; ignore duplicates of the
      // match already running instead of resetting it mid-game.
      if (this.active && Number(data.matchStart) === this.matchStart) return;
      this.obstacles = data.obstacles || [];
      this.players = {};
      (data.players || []).forEach(p => {
        this.players[p.id] = this._initCombat({ x: p.x, y: p.y, hp: p.hp, team: p.team, angle: 0, alive: true, name: p.name, bot: !!p.bot, afk: !!p.afk, lastUpdate: performance.now() });
        this.players[p.id].god = !!p.god;
      });
      this.myTeam = data.teams?.[this.myId] || this.players[this.myId]?.team || "blue";
      this.scores = { red: 0, blue: 0 };
      this.finished = false;
      this.bullets = []; this.enemies = [];
      this.matchStart = Number(data.matchStart) || Date.now();
      this.matchEnd = Number(data.matchEnd) || (this.matchStart + MP_CONFIG.MATCH_DURATION);
      this.beginMatch();
    } else if (data.type === "state") {
      if (!this.active) return; // 忽略上一場遲到嘅 state packet
      const seen = new Set();
      (data.players || []).forEach(upd => {
        seen.add(upd.id);
        let p = this.players[upd.id];
        if (!p) {
          p = this._initCombat({ x: upd.x, y: upd.y, hp: upd.hp, team: upd.team || "blue", angle: upd.angle || 0, alive: upd.alive, name: upd.name || "Player", bot: !!upd.bot, afk: !!upd.afk, lastUpdate: performance.now() });
          this.players[upd.id] = p;
          return;
        }
        const wasAlive = p.alive;
        if (upd.team) p.team = upd.team;
        if (upd.name) p.name = upd.name;
        p.bot = !!upd.bot; p.afk = !!upd.afk; p.god = !!upd.god;
        p.parryUntil = upd.parry ? performance.now() + 220 : 0;
        if (upd.cd) {
          const nowMs = performance.now();
          p.parryCdUntil = nowMs + (upd.cd.parry || 0);
          p.novaCdUntil = nowMs + (upd.cd.nova || 0);
          p.warpCdUntil = nowMs + (upd.cd.warp || 0);
        }
        if (upd.id === this.myId) {
          p.hp = upd.hp;
          p.alive = upd.alive;
          // 重生嗰下必須 snap 去房主位置，否則客機會用屍體位置覆蓋重生點。
          if (!wasAlive && upd.alive) { p.x = upd.x; p.y = upd.y; }
          else if (!p.alive || p.afk) { p.x = upd.x; p.y = upd.y; p.angle = upd.angle; }
          else if (Math.hypot(p.x - upd.x, p.y - upd.y) > 300) { p.x = upd.x; p.y = upd.y; }
        } else {
          if (!wasAlive && upd.alive) { p.x = upd.x; p.y = upd.y; }
          else {
            p.x += (upd.x - p.x) * 0.4;
            p.y += (upd.y - p.y) * 0.4;
          }
          p.hp = upd.hp; p.alive = upd.alive; p.angle = upd.angle;
        }
        p.lastUpdate = performance.now();
      });
      Object.keys(this.players).forEach(id => { if (!seen.has(id)) delete this.players[id]; });
      this.bullets = data.bullets || [];
      this.enemies = data.enemies || [];
      (data.fx || []).forEach(fx => this._fxRender.push({ ...fx, at: performance.now() }));
      if (data.scores) this.scores = data.scores;
      if (data.finished && !this.finished) this.endMatch(data.winner);
      this.updateMPHud();
    } else if (data.type === "error") {
      this._joinRejected = true;
      this.setStatus(data.msgKey ? t(data.msgKey) : (data.msg || t("mp_error_generic")));
      document.getElementById("mp-mode-select")?.classList.remove("hidden");
      document.getElementById("mp-join-form")?.classList.add("hidden");
      // Rejected by host: leave the room for real (frees server slot).
      setTimeout(() => { if (this._joinRejected && !this.active) Net.disconnect(); }, 300);
    }
  },

  spawnBulletFor(ownerId, p) {
    const ang = p.angle || 0;
    this.bullets.push({
      x: p.x + Math.cos(ang) * 20,
      y: p.y + Math.sin(ang) * 20,
      vx: Math.cos(ang) * MP_CONFIG.BULLET_SPEED,
      vy: Math.sin(ang) * MP_CONFIG.BULLET_SPEED,
      ownerId,
      team: p.team, 
      r: MP_CONFIG.BULLET_RADIUS + 3, // ★ 子彈體積加大
      alive: true 
    });
  },

  _removeBots() {
    Object.keys(this.players).forEach(id => {
      if (this.players[id].bot) {
        delete this.players[id];
        if (this._respawnTimers[id]) { clearTimeout(this._respawnTimers[id]); delete this._respawnTimers[id]; }
      }
    });
  },

  _fillBots() {
    this._removeBots();
    if (!this.botsEnabled) return;
    const used = new Set(Object.values(this.players).map(p => p.name));
    ["red", "blue"].forEach(team => {
      let count = Object.values(this.players).filter(p => p.team === team).length;
      while (count < MP_CONFIG.TEAM_MAX) {
        let name = this.BOT_NAMES[Math.floor(Math.random() * this.BOT_NAMES.length)];
        let guard = 0;
        while (used.has(name + " [AI]") && guard++ < 20) name = this.BOT_NAMES[Math.floor(Math.random() * this.BOT_NAMES.length)];
        const label = name + " [AI]";
        used.add(label);
        const id = "bot-" + (++this._botSeq) + "-" + Math.random().toString(36).slice(2, 7);
        this.players[id] = this._initCombat({
          x: MAP_SIZE / 2, y: MAP_SIZE / 2, hp: MP_CONFIG.PLAYER_HP, team,
          angle: team === "red" ? 0 : Math.PI, alive: true, name: label, bot: true,
          lastUpdate: performance.now()
        });
        count++;
      }
    });
  },

  // Shared brain for AI bots and AFK humans (host simulated).
  _brainStep(id, p, dt, now) {
    if (!p.alive || now < (p.stunUntil || 0)) return;
    let target = null, targetIsPlayer = false, bestD = 1e12;
    Object.entries(this.players).forEach(([oid, o]) => {
      if (oid === id || !o.alive || o.team === p.team) return;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < bestD) { bestD = d; target = o; targetIsPlayer = true; }
    });
    this.enemies.forEach(e => {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) { bestD = d; target = e; targetIsPlayer = false; }
    });
    const tx = target ? target.x : MAP_SIZE / 2;
    const ty = target ? target.y : MAP_SIZE / 2;
    const dist = Math.hypot(tx - p.x, ty - p.y);
    const want = targetIsPlayer ? 340 : 270;
    let mx = 0, my = 0;
    if (dist > 1) {
      const ux = (tx - p.x) / dist, uy = (ty - p.y) / dist;
      const radial = dist > want + 60 ? 1 : dist < want - 80 ? -0.8 : 0;
      const strafe = Math.sin(now / 950 + (p._strafeSeed || 0)) * 0.75;
      mx = ux * radial + -uy * strafe;
      my = uy * radial + ux * strafe;
    }
    // Obstacle avoidance: push tangentially when one is close ahead.
    for (const o of this.obstacles) {
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d < o.r + 90 && d > 0.01) {
        mx += ((p.x - o.x) / d) * 1.2;
        my += ((p.y - o.y) / d) * 1.2;
      }
    }
    const len = Math.hypot(mx, my);
    if (len > 0.05) {
      const spd = MP_CONFIG.PLAYER_SPEED * 60 * dt * (p.bot ? 0.92 : 1);
      p.x = Math.max(0, Math.min(MAP_SIZE, p.x + (mx / len) * spd));
      p.y = Math.max(0, Math.min(MAP_SIZE, p.y + (my / len) * spd));
      this.resolveCollision(p, MP_CONFIG.PLAYER_RADIUS);
      p.x = Math.max(0, Math.min(MAP_SIZE, p.x));
      p.y = Math.max(0, Math.min(MAP_SIZE, p.y));
    }
    if (target) {
      if (now - (p._aimErrAt || 0) > 420) {
        p._aimErrAt = now;
        const err = p.bot ? 0.15 : 0.06;
        p._aimErr = (Math.random() * 2 - 1) * err;
      }
      p.angle = Math.atan2(ty - p.y, tx - p.x) + (p._aimErr || 0);
      const fireCd = MP_CONFIG.FIRE_DELAY * (1000 / 60) * (p.bot ? 1.45 : 1.05);
      if (dist < 680 && now >= (p._fireReadyAt || 0)) {
        this.spawnBulletFor(id, p);
        p._fireReadyAt = now + fireCd;
      }
      // Skills, used sensibly not spammed.
      const incoming = this.bullets.some(b => b.team !== p.team &&
        Math.hypot(b.x - p.x, b.y - p.y) < 150 &&
        (b.vx * (p.x - b.x) + b.vy * (p.y - b.y)) > 0);
      if (incoming && (!p.bot || Math.random() < 0.6)) this.hostApplySkill(id, "parry", p.angle);
      const foesNear = Object.values(this.players).filter(o => o.alive && o.team !== p.team && Math.hypot(o.x - p.x, o.y - p.y) < 300).length
        + this.enemies.filter(e => Math.hypot(e.x - p.x, e.y - p.y) < 300).length;
      if (foesNear >= 2) this.hostApplySkill(id, "nova", p.angle);
      if (p.hp <= 30 && targetIsPlayer && dist < 380) {
        this.hostApplySkill(id, "warp", Math.atan2(p.y - ty, p.x - tx));
      }
    }
    p.lastUpdate = now;
  },

  hostStartMatch() {
    if (!this.isHost || this.active) return;
    // Solo start allowed (host alone = 1 player) for testing.
    if (Object.keys(this.players).length < 1) { alert(t("mp_need_player")); return; }
    this.setStatus(t("mp_starting"));
    const startBtn = document.getElementById("mp-start-btn");
    if (startBtn) { startBtn.disabled = true; startBtn.textContent = t("mp_starting"); }
    
    const obs = [];
    let attempts = 0;
    while (obs.length < 60 && attempts < 2000) {
      attempts++;
      const r = 40 + Math.random() * 80;
      const x = 300 + Math.random() * (MAP_SIZE - 600);
      const y = 300 + Math.random() * (MAP_SIZE - 600);
      if (Math.hypot(x - MAP_SIZE / 2, y - MAP_SIZE / 2) < 400) continue; 
      let overlap = false;
      for (const o of obs) {
        if (Math.hypot(x - o.x, y - o.y) < r + o.r + 30) { overlap = true; break; }
      }
      if (!overlap) obs.push({ x, y, r });
    }
    this.obstacles = obs;

    this._fillBots();
    const teams = {}; const playerList = []; let redIdx = 0, blueIdx = 0;
    Object.entries(this.players).forEach(([id, p]) => {
      let sx, sy;
      if (p.team === "red") { sx = 400; sy = MAP_SIZE / 2 + (redIdx - 1) * 160; redIdx++; }
      else { sx = MAP_SIZE - 400; sy = MAP_SIZE / 2 + (blueIdx - 1) * 160; blueIdx++; }
      p.x = sx; p.y = sy; p.hp = MP_CONFIG.PLAYER_HP; p.alive = true;
      p.angle = p.team === "red" ? 0 : Math.PI;
      const keepAfk = !!p.afk;
      this._initCombat(p); p.afk = keepAfk;
      if (id === this.myId) { this._syncOwnGod(p); p.afk = typeof AfkSys !== "undefined" && !!AfkSys.autoBattle; }
      p.lastUpdate = performance.now();
      this.resolveCollision(p, MP_CONFIG.PLAYER_RADIUS);
      teams[id] = p.team; playerList.push({ id, x: p.x, y: p.y, hp: p.hp, team: p.team, name: p.name, bot: !!p.bot, afk: !!p.afk, god: !!p.god });
    });

    this.matchStart = Date.now(); this.matchEnd = this.matchStart + MP_CONFIG.MATCH_DURATION;
    this.scores = { red: 0, blue: 0 }; this.finished = false; this.bullets = [];
    this.enemies = [];
    this._enemySpawnTimer = 0;

    const startMsg = { type: "start", seq: ++this._startSeq, obstacles: this.obstacles, players: playerList, teams, matchStart: this.matchStart, matchEnd: this.matchEnd };
    this._lastStartMatchStart = this.matchStart;
    Net.broadcast(startMsg);
    this.beginMatch();
    // Reliability resends: a client whose channel opened late (or a
    // dropped first packet) still enters the match. Clients dedupe
    // by matchStart, so duplicates are harmless.
    [700, 2000].forEach(delay => setTimeout(() => {
      if (this.active && this.isHost && this.matchStart === startMsg.matchStart) Net.broadcast(startMsg);
    }, delay));
  },

  beginMatch() {
    this.clearMatchTimers();
    this.resetInput();
    this.active = true;
    this.finished = false;
    document.getElementById("mp-lobby-overlay")?.classList.add("hidden");
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    document.getElementById("mp-hud")?.classList.remove("hidden");
    document.getElementById("hud")?.classList.add("hidden");
    document.getElementById("build-fab-wrap")?.classList.add("hidden");
    document.getElementById("active-skills-hud")?.classList.remove("hidden");
    document.body.classList.add("mp-active");
    this._fx = []; this._fxRender = [];
    this.syncGod();
    if (typeof AfkSys !== "undefined") this.setAfk(!!AfkSys.autoBattle);
    state = "PLAY"; syncBodyStateAttr();
    if (typeof OrientationMgr !== "undefined") OrientationMgr.apply({ toast: false });

    if (this.isHost) this._tickTimer = setInterval(() => this.hostTick(), 1000 / MP_CONFIG.TICK_RATE);
    if (!this.isHost) this._inputTimer = setInterval(() => this.clientSendInput(), 1000 / MP_CONFIG.INPUT_RATE);

    this.bindInput(); this.updateMPHud(); this.loopStart = performance.now();
    this._lastStepAt = performance.now();
    this._fireReadyAt = 0;
  },

  hostTick() {
    if (!this.active) return;
    const now = Date.now();
    if (now > this.matchEnd && !this.finished) {
      const winner = this.scores.red > this.scores.blue ? "red" : this.scores.blue > this.scores.red ? "blue" : "draw";
      this.finished = true; this.broadcastState(winner); this.endMatch(winner); return;
    }

    // Host god/AFK flags follow the local toggles live.
    const hostMe = this.players[this.myId];
    if (hostMe) {
      this._syncOwnGod(hostMe);
      hostMe.afk = typeof AfkSys !== "undefined" && !!AfkSys.autoBattle;
    }
    const dt = 1 / MP_CONFIG.TICK_RATE;
    const nowMs = performance.now();
    Object.entries(this.players).forEach(([id, p]) => {
      if (p.bot || p.afk) this._brainStep(id, p, dt, nowMs);
    });

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx; b.y += b.vy;
      
      let hit = false;
      for (const o of this.obstacles) {
        if (Math.hypot(b.x - o.x, b.y - o.y) < o.r + b.r) { hit = true; break; }
      }
      
      if (!hit) {
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r + 10) {
            e.hp -= (this.players[b.ownerId]?.godOhk ? 9999 : MP_CONFIG.BULLET_DMG); hit = true;
            if (e.hp <= 0) { this.scores[b.team] += 1; this.enemies.splice(j, 1); }
            break;
          }
        }
      }
      
      // ★ 修復：打中玩家的判定範圍大幅增加 (原本 +15，現在 +35)
      if (!hit) {
        for (const [id, p] of Object.entries(this.players)) {
          if (!p.alive || p.team === b.team) continue;
          if (Math.hypot(b.x - p.x, b.y - p.y) < MP_CONFIG.PLAYER_RADIUS + b.r + 35) {
            const dmg = this.players[b.ownerId]?.godOhk ? 100 : MP_CONFIG.BULLET_DMG;
            const res = this.damagePlayer(id, dmg, b.ownerId);
            if (res === "parried") {
              // Perfect parry: reflect the bullet back at the shooter team.
              const a = Math.atan2(b.y - p.y, b.x - p.x);
              b.x = p.x + Math.cos(a) * 24; b.y = p.y + Math.sin(a) * 24;
              b.vx = Math.cos(a) * MP_CONFIG.BULLET_SPEED * 1.25;
              b.vy = Math.sin(a) * MP_CONFIG.BULLET_SPEED * 1.25;
              b.team = p.team; b.ownerId = id;
            } else {
              hit = true;
            }
            break;
          }
        }
      }

      if (hit || b.x < 0 || b.x > MAP_SIZE || b.y < 0 || b.y > MAP_SIZE) {
        this.bullets.splice(i, 1);
      }
    }

    this._enemySpawnTimer++;
    if (this._enemySpawnTimer > 40) { 
      this._enemySpawnTimer = 0;
      if (this.enemies.length < 30) { 
        const ang = Math.random() * Math.PI * 2;
        const dist = 600 + Math.random() * 400;
        this.enemies.push({
          id: Math.random(),
          x: Math.max(50, Math.min(MAP_SIZE - 50, MAP_SIZE / 2 + Math.cos(ang) * dist)),
          y: Math.max(50, Math.min(MAP_SIZE - 50, MAP_SIZE / 2 + Math.sin(ang) * dist)),
          hp: 50, maxHp: 50, speed: 2.8, r: 18, _hitCooldown: 0
        });
      }
    }

    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j];
      let targetId = null; let target = null; let minD = 99999;
      for (const [id, p] of Object.entries(this.players)) {
        if (!p.alive) continue;
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < minD) { minD = d; target = p; targetId = id; }
      }
      
      if (target) {
        const a = Math.atan2(target.y - e.y, target.x - e.x);
        e.x += Math.cos(a) * e.speed;
        e.y += Math.sin(a) * e.speed;
        this.resolveCollision(e, e.r);

        if (e._hitCooldown > 0) e._hitCooldown--;
        if (e._hitCooldown <= 0 && Math.hypot(e.x - target.x, e.y - target.y) < e.r + MP_CONFIG.PLAYER_RADIUS + 10) {
          // 以前係每個 host tick 都扣血，等於 400 DPS；改為每秒最多撞一次。
          e._hitCooldown = MP_CONFIG.TICK_RATE;
          const res = this.damagePlayer(targetId, 20, null);
          e.hp -= res === "parried" ? 60 : 30;
          if (e.hp <= 0) this.enemies.splice(j, 1);
        }
      }
    }

    if (!this.finished && (this.scores.red >= MP_CONFIG.WIN_SCORE || this.scores.blue >= MP_CONFIG.WIN_SCORE)) {
      this.finished = true; const winner = this.scores.red >= MP_CONFIG.WIN_SCORE ? "red" : "blue";
      this.broadcastState(winner); this.endMatch(winner); return;
    }

    this.broadcastState();
  },

  broadcastState(winner) {
    const nowMs = performance.now();
    const playersUpd = Object.entries(this.players).map(([id, p]) => ({
      id, x: Math.round(p.x), y: Math.round(p.y), hp: p.hp, alive: p.alive, angle: p.angle,
      team: p.team, name: p.name, bot: !!p.bot, afk: !!p.afk, god: !!p.god,
      parry: nowMs < (p.parryUntil || 0),
      cd: {
        parry: Math.max(0, Math.round((p.parryCdUntil || 0) - nowMs)),
        nova: Math.max(0, Math.round((p.novaCdUntil || 0) - nowMs)),
        warp: Math.max(0, Math.round((p.warpCdUntil || 0) - nowMs))
      }
    }));
    const bulletsUpd = this.bullets.map(b => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, team: b.team, r: b.r }));
    const enemiesUpd = this.enemies.map(e => ({ x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp, r: e.r }));
    
    const fx = this._fx; this._fx = [];
    Net.broadcast({ type: "state", players: playersUpd, bullets: bulletsUpd, enemies: enemiesUpd, scores: this.scores, finished: this.finished, winner, fx });
    this.updateMPHud();
  },

  clientSendInput() {
    if (!this.active || this.isHost) return;
    const me = this.players[this.myId];
    if (!me || !me.alive) return;
    Net.send({ type: "input", x: me.x, y: me.y, angle: me.angle, shoot: this.input.shoot });
  },

  bindInput() {
    if (this._inputBound) return;
    this._inputBound = true;
    this._keys = {};
    this._mouseAngle = 0;
    this._hasMouseAim = false;
    this._touch = { active: false, id: null, sx: 0, sy: 0, dx: 0, dy: 0 };
    this._aimTouch = { active: false, id: null };

    window.addEventListener("keydown", e => {
      this._keys[e.code] = true;
      if (!this.active || e.repeat) return;
      if (e.code === "KeyJ") this.useSkill("parry");
      else if (e.code === "KeyE") this.useSkill("nova");
      else if (e.code === "Space") { e.preventDefault(); this.useSkill("warp"); }
      else if (e.code === "KeyF") this.input.shoot = true;
    });
    window.addEventListener("keyup", e => {
      this._keys[e.code] = false;
      if (e.code === "KeyF") this.input.shoot = false;
    });
    window.addEventListener("blur", () => this.resetInput());
    window.addEventListener("mouseup", () => { this.input.shoot = false; });

    const cvs = document.getElementById("gameCanvas");
    if (!cvs) return;

    const aimFromPoint = (clientX, clientY) => {
      const rect = cvs.getBoundingClientRect();
      this._mouseAngle = Math.atan2(clientY - rect.top - H / 2, clientX - rect.left - W / 2);
      this._hasMouseAim = true;
    };

    // 雙指 twin-stick：第一隻手指移動，第二隻手指瞄準＋開火。
    // 以前手機只有移動，完全冇方法開火。
    cvs.addEventListener("touchstart", e => {
      if (!this.active) return;
      for (const t of e.changedTouches) {
        if (!this._touch.active) {
          this._touch.active = true; this._touch.id = t.identifier;
          this._touch.sx = t.clientX; this._touch.sy = t.clientY;
          this._touch.dx = 0; this._touch.dy = 0;
        } else if (!this._aimTouch.active) {
          this._aimTouch.active = true; this._aimTouch.id = t.identifier;
          aimFromPoint(t.clientX, t.clientY);
          this.input.shoot = true;
        }
      }
    }, { passive: true });

    cvs.addEventListener("touchmove", e => {
      if (!this.active) return;
      for (const t of e.changedTouches) {
        if (this._touch.active && t.identifier === this._touch.id) {
          const dx = t.clientX - this._touch.sx, dy = t.clientY - this._touch.sy;
          const d = Math.hypot(dx, dy), maxR = 60;
          this._touch.dx = dx / Math.max(1, d) * Math.min(1, d / maxR);
          this._touch.dy = dy / Math.max(1, d) * Math.min(1, d / maxR);
        } else if (this._aimTouch.active && t.identifier === this._aimTouch.id) {
          aimFromPoint(t.clientX, t.clientY);
        }
      }
    }, { passive: true });

    const endT = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._touch.id) {
          this._touch.active = false; this._touch.id = null;
          this._touch.dx = 0; this._touch.dy = 0;
        }
        if (t.identifier === this._aimTouch.id) {
          this._aimTouch.active = false; this._aimTouch.id = null;
          this.input.shoot = false;
        }
      }
    };
    cvs.addEventListener("touchend", endT);
    cvs.addEventListener("touchcancel", endT);

    cvs.addEventListener("mousedown", e => {
      if (!this.active) return;
      this.input.shoot = true;
      aimFromPoint(e.clientX, e.clientY);
    });
    cvs.addEventListener("mousemove", e => {
      if (!this.active) return;
      aimFromPoint(e.clientX, e.clientY);
    });
  },

  stepLocal() {
    if (!this.active) return;
    const me = this.players[this.myId];
    if (!me || !me.alive) { this._lastStepAt = performance.now(); return; }
    if (me.afk) { this._lastStepAt = performance.now(); this.input.shoot = false; return; }

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - (this._lastStepAt || now)) / 1000));
    this._lastStepAt = now;

    let mx = 0, my = 0;
    if (this._keys?.["KeyW"] || this._keys?.["ArrowUp"]) my -= 1;
    if (this._keys?.["KeyS"] || this._keys?.["ArrowDown"]) my += 1;
    if (this._keys?.["KeyA"] || this._keys?.["ArrowLeft"]) mx -= 1;
    if (this._keys?.["KeyD"] || this._keys?.["ArrowRight"]) mx += 1;
    if (this._touch?.active) { mx = this._touch.dx; my = this._touch.dy; }

    const len = Math.hypot(mx, my);
    if (len > 0) {
      const nx = mx / Math.max(1, len), ny = my / Math.max(1, len);
      // PLAYER_SPEED 原本係「每 frame」，120Hz 手機會快一倍；改用 delta time。
      const spd = MP_CONFIG.PLAYER_SPEED * 60 * dt;
      me.x = Math.max(0, Math.min(MAP_SIZE, me.x + nx * spd));
      me.y = Math.max(0, Math.min(MAP_SIZE, me.y + ny * spd));
      this.resolveCollision(me, MP_CONFIG.PLAYER_RADIUS);
      me.x = Math.max(0, Math.min(MAP_SIZE, me.x));
      me.y = Math.max(0, Math.min(MAP_SIZE, me.y));
      if (!this._hasMouseAim) this._mouseAngle = Math.atan2(ny, nx);
    }

    me.angle = this._mouseAngle;
    this.input.angle = me.angle;
    const cooldownMs = MP_CONFIG.FIRE_DELAY * (1000 / 60);
    if (this.isHost && this.input.shoot && now >= (this._fireReadyAt || 0)) {
      this.spawnBulletFor(this.myId, me);
      this._fireReadyAt = now + cooldownMs;
    }
    this.input.mx = mx; this.input.my = my;
  },

  endMatch(winner) {
    this.clearMatchTimers();
    this.resetInput();
    this.finished = true;
    const overlay = document.getElementById("mp-result-overlay");
    if (overlay) {
      overlay.classList.remove("hidden");
      const titleEl = document.getElementById("mp-result-title");
      if (titleEl) {
        if (winner === "draw") titleEl.textContent = t("mp_draw");
        else if (winner === this.myTeam) titleEl.textContent = t("mp_win");
        else titleEl.textContent = t("mp_lose");
        titleEl.style.color = (winner === this.myTeam) ? "var(--success)" : "var(--danger)";
      }
      const scoreEl = document.getElementById("mp-result-score");
      if (scoreEl) scoreEl.textContent = `🔴 ${this.scores.red} : ${this.scores.blue} 🔵`;
    }
    this.active = false;
  },

  updateMPHud() {
    const redScore = document.getElementById("mp-red-score"); if (redScore) redScore.textContent = this.scores.red;
    const blueScore = document.getElementById("mp-blue-score"); if (blueScore) blueScore.textContent = this.scores.blue;
    const myHp = document.getElementById("mp-my-hp"); const me = this.players[this.myId];
    if (myHp && me) myHp.textContent = `${Math.ceil(me.hp)}/${MP_CONFIG.PLAYER_HP}`;
    const myHpBar = document.getElementById("mp-my-hp-bar"); if (myHpBar && me) myHpBar.style.width = `${Math.max(0, (me.hp / MP_CONFIG.PLAYER_HP) * 100)}%`;
    const myTeamEl = document.getElementById("mp-my-team");
    if (myTeamEl) { myTeamEl.textContent = t(this.myTeam === "red" ? "mp_team_red" : "mp_team_blue"); myTeamEl.style.color = this.myTeam === "red" ? "#ff0055" : "#00aaff"; }
    const afkBtn = document.getElementById("mp-afk-btn");
    if (afkBtn) {
      const on = typeof AfkSys !== "undefined" && !!AfkSys.autoBattle;
      afkBtn.textContent = on ? "◈ AFK: ON" : "◈ AFK: OFF";
      afkBtn.classList.toggle("afk-active-pill", on);
    }
    const godBtn = document.getElementById("mp-god-btn");
    if (godBtn) {
      const show = typeof GodMode !== "undefined" && GodMode.promoActive &&
        !!(typeof SaveSys !== "undefined" && SaveSys.data?.settings?.showGodBtn);
      godBtn.classList.toggle("hidden", !show);
    }
    // Skill cooldown overlays in MP.
    if (me) {
      const nowMs = performance.now();
      const setH = (id, pct) => { const e = document.getElementById(id); if (e) e.style.height = Math.max(0, Math.min(100, pct)) + "%"; };
      setH("parry-cd-fill", Math.max(0, (me.parryCdUntil || 0) - nowMs) / this.SKILL.PARRY_CD * 100);
      setH("nova-cd-fill", Math.max(0, (me.novaCdUntil || 0) - nowMs) / this.SKILL.NOVA_CD * 100);
      setH("dash-cd-fill", Math.max(0, (me.warpCdUntil || 0) - nowMs) / this.SKILL.WARP_CD * 100);
    }
    const timerEl = document.getElementById("mp-timer");
    if (timerEl) {
      if (!this.matchEnd) timerEl.textContent = "--:--";
      else {
        const remain = Math.max(0, Math.ceil((this.matchEnd - Date.now()) / 1000));
        timerEl.textContent = `${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, "0")}`;
      }
    }
  },

  renderLobbyPlayers() {
    // Host start button: always enabled in lobby, even solo.
    const startBtn = document.getElementById("mp-start-btn");
    if (startBtn && this.isHost && !this.active) {
      startBtn.disabled = false;
      const n = Object.keys(this.players).length;
      startBtn.textContent = n <= 1 ? t("mp_start_solo") : t("mp_start");
    }
    const box = document.getElementById("mp-player-list");
    if (!box) return;
    box.innerHTML = "";
    Object.entries(this.players).forEach(([id, p]) => {
      const div = document.createElement("div");
      div.style.cssText = `padding:8px;border-radius:8px;margin-bottom:6px;border:1.5px solid ${p.team === "red" ? "#ff0055" : "#00aaff"};background:rgba(12,18,34,.9);font-size:.82rem;display:flex;justify-content:space-between;`;
      // 玩家名係遠端輸入，唔可以用 innerHTML，否則可以注入 HTML。
      const nameSpan = document.createElement("span");
      nameSpan.textContent = `${p.team === "red" ? "🔴" : "🔵"} ${p.name || "Player"}${id === this.myId ? " " + t("mp_you") : ""}${p.god ? " ⚡GOD" : ""}${p.afk ? " ◈AFK" : ""}`;
      const teamSpan = document.createElement("span");
      teamSpan.style.color = p.team === "red" ? "#ff0055" : "#00aaff";
      teamSpan.style.fontWeight = "800";
      teamSpan.textContent = p.team === "red" ? "RED" : "BLUE";
      div.appendChild(nameSpan);
      div.appendChild(teamSpan);
      box.appendChild(div);
    });
    const botsRow = document.getElementById("mp-bots-row");
    if (botsRow) botsRow.classList.toggle("hidden", !this.isHost);
    const botsToggle = document.getElementById("mp-bots-toggle");
    if (botsToggle && document.activeElement !== botsToggle) botsToggle.checked = !!this.botsEnabled;
    if (this.botsEnabled && !this.active) {
      const note = document.createElement("div");
      note.style.cssText = "padding:6px 8px;font-size:.72rem;color:var(--accent);text-align:center;";
      note.textContent = t("mp_bots_note");
      box.appendChild(note);
    }
  },

  draw() {
    ctx.fillStyle = "#04060c"; ctx.fillRect(0, 0, W, H);
    const me = this.players[this.myId];
    if (!me) return;
    let camX = Math.max(0, Math.min(MAP_SIZE - W, me.x - W / 2));
    let camY = Math.max(0, Math.min(MAP_SIZE - H, me.y - H / 2));
    if (W >= MAP_SIZE) camX = (MAP_SIZE - W) / 2;
    if (H >= MAP_SIZE) camY = (MAP_SIZE - H) / 2;
    
    ctx.save(); ctx.translate(-camX, -camY);
    
    ctx.strokeStyle = "rgba(0,243,255,.05)"; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= MAP_SIZE; x += 100) { ctx.moveTo(x, 0); ctx.lineTo(x, MAP_SIZE); }
    for (let y = 0; y <= MAP_SIZE; y += 100) { ctx.moveTo(0, y); ctx.lineTo(MAP_SIZE, y); }
    ctx.stroke();
    ctx.strokeStyle = "#ff0055"; ctx.lineWidth = 4; ctx.strokeRect(0, 0, MAP_SIZE, MAP_SIZE);

    this.obstacles.forEach(o => { if (window.NeonDecor?.renderObstacle) window.NeonDecor.renderObstacle(ctx, o, !SaveSys.data.settings.neonGlow); });

    this.enemies.forEach(e => {
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2);
      ctx.fillStyle = "#1a0a2a"; ctx.fill();
      ctx.strokeStyle = "#ff00aa"; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = "#ff00aa"; ctx.beginPath(); ctx.arc(-5, -3, 4, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(5, -3, 4, 0, Math.PI*2); ctx.fill();
      if (e.hp < e.maxHp) {
        ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(-18, -e.r - 10, 36, 5);
        ctx.fillStyle = "#ff00aa"; ctx.fillRect(-18, -e.r - 10, 36 * (e.hp / e.maxHp), 5);
      }
      ctx.restore();
    });

    Object.entries(this.players).forEach(([id, p]) => {
      if (id === this.myId) return;
      if (!p.alive) {
        ctx.save(); ctx.globalAlpha = 0.4; ctx.fillStyle = p.team === "red" ? "#ff0055" : "#00aaff"; ctx.font = "700 12px Orbitron, 'Noto Sans TC', sans-serif"; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8; ctx.textAlign = "center"; ctx.fillText("☠️ " + (p.name || "Player"), p.x, p.y); ctx.restore(); return;
      }
      if (window.NeonDecor?.renderRemotePlayer) window.NeonDecor.renderRemotePlayer(ctx, p, !SaveSys.data.settings.neonGlow);
      const badges = `${p.god ? "⚡GOD " : ""}${p.afk ? "◈AFK" : ""}`.trim();
      if (badges) {
        ctx.save(); ctx.fillStyle = p.god ? "#ffee00" : "#00ff9d";
        ctx.font = "800 10px Orbitron, 'Noto Sans TC', sans-serif"; ctx.textAlign = "center";
        ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
        ctx.fillText(badges, p.x, p.y - 42); ctx.restore();
      }
      if (performance.now() < (p.parryUntil || 0)) {
        ctx.save(); ctx.strokeStyle = "#ffee00"; ctx.lineWidth = 3;
        ctx.shadowColor = "#ffee00"; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.arc(p.x, p.y, 30, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
    });

    if (me.alive) {
      if (window.NeonDecor?.renderRemotePlayer) {
        ctx.save(); ctx.translate(me.x, me.y); ctx.rotate(me.angle); ctx.scale(1, 0.86);
        const teamCol = this.myTeam === "red" ? "#ff0055" : "#00aaff";
        ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-12, -12); ctx.lineTo(-6, 0); ctx.lineTo(-12, 12); ctx.closePath();
        ctx.fillStyle = "#060a14"; ctx.fill();
        ctx.strokeStyle = teamCol; ctx.lineWidth = 2.5; ctx.shadowColor = teamCol; ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
        ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.restore();
        ctx.fillStyle = teamCol; ctx.font = "700 11px Orbitron, 'Noto Sans TC', sans-serif"; ctx.shadowColor = teamCol; ctx.shadowBlur = 8; ctx.textAlign = "center"; ctx.fillText(this.myName + " " + t("mp_you"), me.x, me.y - 28); ctx.shadowBlur = 0;
        const bw = 40; ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(me.x - bw / 2, me.y - 24, bw, 5);
        ctx.fillStyle = teamCol; ctx.fillRect(me.x - bw / 2, me.y - 24, bw * (me.hp / MP_CONFIG.PLAYER_HP), 5);
      }
    } else {
      ctx.save(); ctx.fillStyle = "rgba(255,0,85,.7)"; ctx.font = "700 16px Orbitron, 'Noto Sans TC', sans-serif"; ctx.shadowColor = "#ff0055"; ctx.shadowBlur = 12; ctx.textAlign = "center"; ctx.fillText(t("mp_respawning"), me.x, me.y - 30); ctx.restore();
    }

    // Skill FX rings (nova/parry/perfect/warp/godblock), synced via state.
    const fxNow = performance.now();
    this._fxRender = this._fxRender.filter(fx => fxNow - fx.at < 550);
    this._fxRender.forEach(fx => {
      const k = (fxNow - fx.at) / 550;
      const maxR = fx.k === "nova" ? this.SKILL.NOVA_R : fx.k === "perfect" ? 150 : 70;
      const col = fx.k === "nova" ? "#ff007f" : fx.k === "warp" ? "#b829ff" : fx.k === "godblock" ? "#ffee00" : "#00f3ff";
      ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = col; ctx.lineWidth = 3;
      ctx.shadowColor = col; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(fx.x, fx.y, 12 + maxR * k, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    });
    if (me.alive && performance.now() < (me.parryUntil || 0)) {
      ctx.save(); ctx.strokeStyle = "#ffee00"; ctx.lineWidth = 3;
      ctx.shadowColor = "#ffee00"; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(me.x, me.y, 30, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }

    this.bullets.forEach(b => {
      const col = b.team === "red" ? "#ff3366" : "#33aaff";
      ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });

    ctx.restore();
    this.drawMPMinimap();
  },

  drawMPMinimap() {
    const size = Math.min(110, W * 0.26); const x0 = 8, y0 = (H > W ? 92 : 104); const k = size / MAP_SIZE;
    ctx.save(); ctx.globalAlpha = 0.92; ctx.fillStyle = "rgba(4,6,12,.85)"; ctx.fillRect(x0, y0, size, size);
    ctx.strokeStyle = "rgba(0,243,255,.6)"; ctx.lineWidth = 1.5; ctx.strokeRect(x0, y0, size, size);
    
    this.obstacles.forEach(o => { ctx.fillStyle = "rgba(255,128,255,.3)"; ctx.beginPath(); ctx.arc(x0 + o.x * k, y0 + o.y * k, Math.max(1, o.r * k), 0, Math.PI * 2); ctx.fill(); });
    this.enemies.forEach(e => { ctx.fillStyle = "#ff00aa"; ctx.beginPath(); ctx.arc(x0 + e.x * k, y0 + e.y * k, 2, 0, Math.PI * 2); ctx.fill(); });
    
    Object.entries(this.players).forEach(([id, p]) => {
      if (!p.alive) return; ctx.fillStyle = id === this.myId ? "#ffee00" : (p.team === "red" ? "#ff0055" : "#00aaff");
      ctx.beginPath(); ctx.arc(x0 + p.x * k, y0 + p.y * k, id === this.myId ? 4 : 3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }
};