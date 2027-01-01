;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
// ============================================================
// NEON OVERDRIVE ONLINE // multiplayer.js
// PVE + PVP 混合大亂鬥版 (終極完美修復)
// Server-authoritative (auth:2, 60Hz): DO simulates movement/bullets/
// HP/skills/AI/score/timer; every client (owner included) sends
// input intent only and renders interpolated snapshots + own
// prediction. PeerJS fallback keeps host simulation (_simulates).
// isHost == room owner (UI authority: start/settings/rematch);
// in server mode isHost/isOwner must NEVER run hostTick.
// ============================================================

const MP = {
  active: false,
  isHost: false, // room owner (UI authority); sim only via _simulates()
  isOwner: false,
  serverAuth: false, // true: DO simulates, we send intent only
  ownerId: "",
  _resumeToken: "",
  _inputSeq: 0,
  _serverTick: null,
  _snapshots: [], // interpolation buffer (remote players/bullets/enemies)
  _reconnecting: false,
  _reconnectTimer: null,
  _needsResync: false,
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
  phase: "lobby", // lobby | active | finished (mirrors server)
  input: { mx: 0, my: 0, angle: 0, shoot: false },

  _tickTimer: null,
  _inputTimer: null,
  _inputDeadline: 0,
  _lastInputSentAt: 0,
  _lastReconcileAt: 0,
  _hostTick: 0,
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
  mode: "classic", // classic=PvE+PvP, pvp=no mobs, kills only
  afkDisabled: false, // host: whole match no AFK
  allowGod: false, // host: may clients use GOD? default NO (self-reported flags)
  mapId: "neon-city", // host-picked map (UI/sync only; gameplay elsewhere)
  _lastStateAt: 0,
  _welcomed: false,
  aiCount: "auto", // "auto" = fill to 3v3, or 0-5 chosen by host
  _fx: [],
  _fxRender: [],
  _botSeq: 0,
  SKILL: { PARRY_CD: 1600, PARRY_WINDOW: 480, NOVA_CD: 7000, NOVA_R: 330, NOVA_DMG: 45, WARP_CD: 5000, WARP_DIST: 300 },
  BOT_NAMES: ["VEX","JUNO","ORION","NOVA-7","KAIRO","LYRA","ZEPHYR","ONYX","RUNE","SABLE","ECHO","VOLT"],

  // Bullet identity is fixed per hull (planeBulletIdentity);
  // legacy diy payload fields are ignored, never synced.
  _toast(msg, tone) {
    if (typeof NeonUI !== "undefined" && NeonUI.toast) NeonUI.toast(msg, tone || "cyan");
    else this.setStatus(msg);
  },
  // Plane palette helpers (bulletid1 deleted these with the DIY
  // block but left 6 call sites; enterLobby threw before unhide,
  // so the MP button looked dead). Keep next to _toast.
  _skinColor(skin) { return planePalette(skin || "vanguard").primary; },
  _palette(skin) { return planePalette(skin || "vanguard"); },
  // Plane palette helpers (bulletid1 deleted these with the DIY
  // block but left 6 call sites; enterLobby threw before unhide,
  // so the MP button looked dead). Keep next to _toast.
  _skinColor(skin) { return planePalette(skin || "vanguard").primary; },
  _palette(skin) { return planePalette(skin || "vanguard"); },

  ownLoadout() {
    const unlocked = (typeof SaveSys !== "undefined" &&
      Array.isArray(SaveSys.data?.unlockedSkins))
      ? SaveSys.data.unlockedSkins : ["vanguard"];
    let skin = (typeof SaveSys !== "undefined" && SaveSys.data?.selectedSkin) || "vanguard";
    if (!unlocked.includes(skin) ||
        (typeof HULL_SKINS !== "undefined" && !HULL_SKINS.some(h => h.id === skin))) {
      skin = unlocked.find(id => typeof HULL_SKINS === "undefined" ||
        HULL_SKINS.some(h => h.id === id)) || "vanguard";
    }
    const cons = typeof ConstellationSys !== "undefined" ? ConstellationSys.levelOf(skin) : 0;
    return { skin, cons };
  },

  // uifix19/uifix21: no plane picker and no plane line in MP
  // lobby — the main-lobby carousel selection (selectedSkin)
  // is silently the choice (ownLoadout on join/loadout).

  // Lobby sections (AI / match) collapse like armory +
  // constellation: persisted in settings.uiCollapsed, header keeps
  // a live summary so collapsed never hides the current choice.
  _lobbySections: [["mpAi", "mp-ai-collapse-btn", "mp-ai-collapse-body"],
                   ["mpMatch", "mp-match-collapse-btn", "mp-match-collapse-body"]],
  _syncLobbyCollapse() {
    this._lobbySections.forEach(([key, btnId, bodyId]) => {
      const collapsed = typeof uiCollapsed === "function"
        ? uiCollapsed(key)
        : !!(typeof SaveSys !== "undefined" &&
             SaveSys.data?.settings?.uiCollapsed?.[key]);
      const btn = document.getElementById(btnId);
      const body = document.getElementById(bodyId);
      if (btn) {
        btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
        btn.title = typeof t === "function"
          ? t(collapsed ? "section_expand" : "section_collapse") : "";
      }
      if (body) body.classList.toggle("collapsed", collapsed);
    });
  },
  _toggleLobbySection(key) {
    const cur = typeof uiCollapsed === "function" ? uiCollapsed(key)
      : !!(typeof SaveSys !== "undefined" &&
           SaveSys.data?.settings?.uiCollapsed?.[key]);
    if (typeof setUiCollapsed === "function") setUiCollapsed(key, !cur);
    else if (typeof SaveSys !== "undefined") {
      if (!SaveSys.data.settings.uiCollapsed)
        SaveSys.data.settings.uiCollapsed = {};
      SaveSys.data.settings.uiCollapsed[key] = !cur;
      SaveSys.save();
    }
    this._syncLobbyCollapse();
  },
  _syncLobbySummaries() {
    if (typeof document === "undefined") return;
    const aiEl = document.getElementById("mp-ai-summary");
    if (aiEl) aiEl.textContent = this.aiCount === "auto"
      ? (typeof t === "function" ? t("mp_ai_auto_short") : "AUTO") + " 3v3"
      : this.aiCount + " AI";
    const matchEl = document.getElementById("mp-match-summary");
    if (matchEl && typeof t === "function") {
      const mode = t(this.mode === "pvp" ? "mp_mode_pvp" : this.mode === "coopboss" ? "mp_mode_coopboss" : "mp_mode_classic")
        .split(/[（(]/)[0].trim();
      matchEl.textContent = mode + " · " +
        (typeof NeonMaps !== "undefined" ? NeonMaps.name(this.mapId) : this.mapId) +
        (this.afkDisabled ? " · " + t("mp_afk_disable").replace(/^\S+\s*/, "") : "") +
        (this.allowGod ? " · GOD" : "");
    }
  },
  // Sticky bottom actions: create/join before a room exists; room
  // code + copy + start (host) / leave (everyone) once in a room.
  _syncLobbyActions() {
    if (typeof document === "undefined") return;
    const inRoom = typeof Net !== "undefined" && !!Net.roomCode;
    const codeBox = document.getElementById("mp-room-code-box");
    if (codeBox) {
      codeBox.classList.toggle("hidden", !inRoom);
      const codeEl = document.getElementById("mp-room-code-display");
      if (codeEl && inRoom) codeEl.textContent = Net.roomCode;
    }
    const hc = document.getElementById("mp-host-controls");
    if (hc) hc.classList.toggle("hidden", !inRoom);
    const startBtn = document.getElementById("mp-start-btn");
    if (startBtn) startBtn.classList.toggle("hidden", !this.isHost);
    const readyBtn = document.getElementById("mp-ready-btn");
    if (readyBtn) readyBtn.classList.toggle("hidden", !inRoom);
    const lobbyDiyBtn = document.getElementById("mp-lobby-diy-btn");
    if (lobbyDiyBtn) lobbyDiyBtn.classList.toggle("hidden", !inRoom);
    if (inRoom) {
      document.getElementById("mp-mode-select")?.classList.add("hidden");
      document.getElementById("mp-join-form")?.classList.add("hidden");
    }
  },

  // Syncs equipped plane (lobby carousel choice) to the room. Wire is
  // {skin, cons} only; an effective change resets my ready.
  // Button-layout edits never call this (no ready reset).
  syncLoadout() {
    if (this.active) return false;
    const inRoom = !!(typeof Net !== "undefined" && Net.roomCode) ||
      !!(this.myId && this.players[this.myId]);
    if (!inRoom) return false;
    const loadout = this.ownLoadout();
    const me = this.myId ? this.players[this.myId] : null;
    if (me) {
      if (me.skin !== loadout.skin || (me.cons || 0) !== loadout.cons) me.ready = false;
      this._applyLoadout(me, loadout.skin, loadout.cons);
      me.hp = me.maxHp; me.shield = me.maxShield;
    }
    if (this._simulates()) this.broadcastLobbyState();
    else if (typeof Net !== "undefined" && Net.roomCode)
      Net.send({ type: "loadout", ...loadout });
    this.renderLobbyPlayers();
    return true;
  },

  // Local host simulation runs ONLY on the PeerJS fallback (or a
  // legacy relay server). Server-auth owner is lobby UI only.
  _simulates() { return this.isHost && !this.serverAuth; },

  _settingsPayload() {
    return { type: "settings", mode: this.mode, aiCount: this.aiCount,
             afkDisabled: !!this.afkDisabled, allowGod: !!this.allowGod,
             mapId: this.mapId };
  },
  _sendSettings() {
    if (this.serverAuth && this.isOwner) Net.send(this._settingsPayload());
  },
  // Settings arrive nested (settings:{...}) or flat (legacy) in
  // welcome/lobby/start; accept both.
  _applySettings(src) {
    if (!src || typeof src !== "object") return;
    const s = (src.settings && typeof src.settings === "object") ? src.settings : src;
    if (s.aiCount !== undefined) this._setAiCount(s.aiCount, false);
    if (s.mode !== undefined || s.afkDisabled !== undefined) this._setMatchOpts(s.mode, s.afkDisabled, false);
    else if (typeof s.botsEnabled === "boolean") this.botsEnabled = s.botsEnabled;
    if (s.allowGod !== undefined) this._setAllowGod(!!s.allowGod, false);
    if (s.mapId !== undefined) this._setMapId(s.mapId, false);
  },
  _normalizeMapId(v) {
    return ["neon-city", "void-rift", "solar-forge"].includes(v) ? v : "neon-city";
  },
  _loadMapId() {
    const stored = (typeof NeonMaps !== "undefined")
      ? NeonMaps.stored()
      : this._normalizeMapId(typeof SaveSys !== "undefined"
          ? SaveSys.data?.settings?.mapId : null);
    this.mapId = stored;
    if (typeof window !== "undefined") window.__selectedMapId = stored;
    return this.mapId;
  },
  // persist=true: host picking -> store + broadcast + settings
  // (ready reset mirrors other host settings). persist=false:
  // applying host pick as guest -> global only, own pref kept.
  _setMapId(id, persist) {
    const next = this._normalizeMapId(id);
    const changed = next !== this.mapId;
    if (persist && !this.isHost) { this._syncHostControls(); return this.mapId; }
    if (persist && changed && this._simulates()) this._resetReadyAll();
    this.mapId = next;
    if (typeof NeonMaps !== "undefined") {
      NeonMaps.set(next, { persist: !!persist, source: persist ? "lobby-host" : "lobby-guest" });
    } else if (typeof window !== "undefined") {
      window.__selectedMapId = next;
    }
    if (persist && changed) {
      this.broadcastLobbyState();
      this._sendSettings();
      this.renderLobbyPlayers();
    } else {
      this._syncHostControls();
      this._syncLobbySummaries();
    }
    return this.mapId;
  },
  _resumeKey(code) { return "neon_mp_resume_" + String(code || "").toUpperCase(); },
  _storedResume(code) {
    try { return sessionStorage.getItem(this._resumeKey(code)) || ""; } catch (e) { return ""; }
  },
  _storeResume(code, token) {
    this._resumeToken = token || "";
    try {
      if (token) sessionStorage.setItem(this._resumeKey(code), token);
      else sessionStorage.removeItem(this._resumeKey(code));
    } catch (e) {}
  },
  _joinPayload(includeResume) {
    const p = { type: "join", name: this.myName, ...this.ownLoadout() };
    const tok = includeResume ? (this._resumeToken || this._storedResume(Net.roomCode)) : "";
    if (tok) p.resume = tok;
    return p;
  },
  // Owner transfer (incl. mid-match): new owner gains start/
  // settings/rematch controls, ex-owner loses them. UI only.
  _applyOwner(ownerId) {
    if (this._safeId(ownerId)) this.ownerId = ownerId;
    if (!this.serverAuth) return;
    this.isOwner = !!this.ownerId && this.ownerId === this.myId;
    this.isHost = this.isOwner;
    this._syncLobbyActions();
    const rb = document.getElementById("mp-result-rematch-btn");
    if (rb) rb.classList.toggle("hidden", !this.isOwner);
    this.renderLobbyPlayers();
  },

  // ---- Client-side schema sanitisation (host data is untrusted:
  // version skew or a malicious host must not NaN/crash/freeze us) ----
  _safeId(id) {
    return typeof id === "string" && id.length > 0 && id.length <= 64 &&
      id !== "__proto__" && id !== "constructor" && id !== "prototype";
  },
  _num(v, d, lo, hi) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
  },
  _sanitizeScores(sc) {
    return { red: Math.round(this._num(sc?.red, 0, 0, 9999)),
             blue: Math.round(this._num(sc?.blue, 0, 0, 9999)) };
  },
  _sanitizePlayerEntry(p) {
    if (!p || typeof p !== "object" || !this._safeId(p.id)) return null;
    return {
      id: p.id,
      x: this._num(p.x, MAP_SIZE / 2, 0, MAP_SIZE),
      y: this._num(p.y, MAP_SIZE / 2, 0, MAP_SIZE),
      hp: this._num(p.hp, MP_CONFIG.PLAYER_HP, 0, 9999),
      maxHp: this._num(p.maxHp, MP_CONFIG.PLAYER_HP, 1, 9999),
      shield: this._num(p.shield, 0, 0, 9999),
      angle: this._num(p.angle, 0, -Math.PI * 4, Math.PI * 4),
      team: p.team === "red" ? "red" : "blue",
      name: String(p.name || "Player").slice(0, 12),
      skin: typeof p.skin === "string" ? p.skin.slice(0, 32) : "vanguard",
      cons: Math.round(this._num(p.cons, 0, 0, 6)),
      ready: p.bot ? true : !!p.ready,
      bot: !!p.bot, afk: !!p.afk, god: !!p.god, alive: p.alive !== false,
      owner: !!p.owner, connected: p.connected !== false,
      kills: Math.round(this._num(p.kills, 0, 0, 9999)),
      deaths: Math.round(this._num(p.deaths, 0, 0, 9999)),
      parry: !!p.parry,
      slowMs: this._num(p.slowMs, 0, 0, 10000),
      cd: (p.cd && typeof p.cd === "object") ? {
        parry: this._num(p.cd.parry, 0, 0, 60000),
        nova: this._num(p.cd.nova, 0, 0, 60000),
        warp: this._num(p.cd.warp, 0, 0, 60000)
      } : null
    };
  },
  _sanitizePlayerList(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, MP_CONFIG.MAX_PLAYERS)
      .map(p => this._sanitizePlayerEntry(p)).filter(Boolean);
  },
  // 60Hz compact state arrays (see server/sim.js stateMessage).
  // Static roster fields come from the existing player record
  // (populated by lobby/start); legacy object entries still work.
  _decodeStatePlayers(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, MP_CONFIG.MAX_PLAYERS).map(entry => {
      if (!Array.isArray(entry)) return this._sanitizePlayerEntry(entry);
      const [id, x, y, hp, shield, angle, flags, kills, deaths,
        slowMs, parryCd, novaCd, warpCd, skinIdx, cons, teamFlag, maxHp,
        synergyMask, chaosHeat, infectedMs] = entry;
      if (!this._safeId(id)) return null;
      const old = this.players[id] || {};
      const f = Math.round(this._num(flags, 0, 0, 127));
      const skinId = (typeof HULL_SKINS !== "undefined" &&
        HULL_SKINS[Math.round(this._num(skinIdx, -1, -1, 99))]?.id) ||
        old.skin || "vanguard";
      return {
        id,
        x: this._num(x, MAP_SIZE / 2, 0, MAP_SIZE),
        y: this._num(y, MAP_SIZE / 2, 0, MAP_SIZE),
        hp: this._num(hp, MP_CONFIG.PLAYER_HP, 0, 9999),
        maxHp: this._num(maxHp, old.maxHp || MP_CONFIG.PLAYER_HP, 1, 9999),
        shield: this._num(shield, 0, 0, 9999),
        angle: this._num(angle, 0, -Math.PI * 4, Math.PI * 4),
        team: teamFlag === 0 ? "red" : teamFlag === 1 ? "blue"
          : (old.team === "red" ? "red" : "blue"),
        name: old.name || "Player",
        skin: skinId,
        cons: Math.round(this._num(cons, old.cons || 0, 0, 6)),
        ready: old.bot ? true : !!old.ready, // ready rides lobby roster, preserve
        bot: !!(f & 64) || !!old.bot,
        afk: !!(f & 1), god: !!(f & 2), alive: !!(f & 4),
        owner: !!(f & 8), connected: !!(f & 16),
        kills: Math.round(this._num(kills, 0, 0, 9999)),
        deaths: Math.round(this._num(deaths, 0, 0, 9999)),
        parry: !!(f & 32), slowMs: this._num(slowMs, 0, 0, 10000),
        synergyMask: Math.round(this._num(synergyMask, 0, 0, 255)),
        chaosHeat: this._num(chaosHeat, 0, 0, 100),
        infectedMs: this._num(infectedMs, 0, 0, 20000),
        cd: { parry: this._num(parryCd, 0, 0, 60000),
              nova: this._num(novaCd, 0, 0, 60000),
              warp: this._num(warpCd, 0, 0, 60000) }
      };
    }).filter(Boolean);
  },
  // roster = this message's decoded players, in wire order, so
  // b[6] ownerIdx resolves to ownerId. Old hosts omit b[6]/b[7].
  _decodeStateBullets(list, roster) {
    if (!Array.isArray(list)) return [];
    const kinds = ["main", "drone", "periodic", "split", "reflect", "missile"];
    const ids = Array.isArray(roster) ? roster.map(p => p && p.id)
      : Object.keys(this.players);
    return list.slice(0, 300).map(b => {
      if (Array.isArray(b)) {
        const ownerIdx = Math.round(this._num(b[6], -1, -1, 99));
        const kindCode = Math.round(this._num(b[7], 0, 0, 5));
        return { x: this._num(b[0], 0, -200, MAP_SIZE + 200),
          y: this._num(b[1], 0, -200, MAP_SIZE + 200),
          vx: this._num(b[2], 0, -60, 60), vy: this._num(b[3], 0, -60, 60),
          team: b[4] === 0 ? "red" : "blue", r: this._num(b[5], 5, 1, 40),
          ownerIdx, kindCode,
          ownerId: (ownerIdx >= 0 && this._safeId(ids[ownerIdx])) ? ids[ownerIdx] : "",
          powerFrac: b[8] === undefined ? 1 : this._num(b[8], 100, 0, 100) / 100,
          kind: kinds[kindCode] || "main" };
      }
      if (!b || typeof b !== "object") return null;
      const kind = kinds.includes(b.kind) ? b.kind : "main";
      return { x: this._num(b.x, 0, -200, MAP_SIZE + 200),
        y: this._num(b.y, 0, -200, MAP_SIZE + 200),
        vx: this._num(b.vx, 0, -60, 60), vy: this._num(b.vy, 0, -60, 60),
        team: b.team === "red" ? "red" : "blue", r: this._num(b.r, 5, 1, 40),
        ownerIdx: Math.round(this._num(b.ownerIdx, -1, -1, 99)),
        kindCode: kinds.indexOf(kind),
        powerFrac: this._num(b.powerFrac, 1, 0, 1),
        ownerId: this._safeId(b.ownerId) ? b.ownerId : "", kind };
    }).filter(Boolean);
  },
  _decodeStateEnemies(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 64).map(e => {
      if (Array.isArray(e)) {
        return { x: this._num(e[0], 0, 0, MAP_SIZE),
          y: this._num(e[1], 0, 0, MAP_SIZE),
          hp: this._num(e[2], 50, 0, 99999),
          maxHp: this._num(e[3], 50, 1, 99999),
          r: this._num(e[4], 18, 4, 80),
          angle: this._num(e[5], 0, -Math.PI * 4, Math.PI * 4),
          elite: !!(Number(e[6]) & 1), boss: !!(Number(e[6]) & 2),
          type: (Number(e[6]) & 2) ? "BOSS" : undefined };
      }
      if (!e || typeof e !== "object") return null;
      return { x: this._num(e.x, 0, 0, MAP_SIZE),
        y: this._num(e.y, 0, 0, MAP_SIZE),
        hp: this._num(e.hp, 50, 0, 99999),
        maxHp: this._num(e.maxHp, 50, 1, 99999),
        r: this._num(e.r, 18, 4, 80),
        angle: this._num(e.angle, 0, -Math.PI * 4, Math.PI * 4) };
    }).filter(Boolean);
  },

  // Host derives effects from skin+constellation only (clamped 0-6,
  // unknown skin -> vanguard). Client-reported stats are never trusted.
  _applyLoadout(p, skin, cons) {
    const valid = typeof HULL_SKINS !== "undefined" && HULL_SKINS.some(h => h.id === skin);
    p.skin = valid ? skin : "vanguard";
    p.cons = typeof ConstellationSys !== "undefined" ? ConstellationSys.clampLevel(cons) : 0;
    p.fx = typeof ConstellationSys !== "undefined"
      ? ConstellationSys.effects(p.skin, p.cons) : {};
    const hull = typeof HULL_SKINS !== "undefined"
      ? HULL_SKINS.find(h => h.id === p.skin) : null;
    if (hull) {
      p.fx.speedMult = (p.fx.speedMult || 1) * (1 + (hull.spdBonus || 0));
      p.fx.dmgMult = (p.fx.dmgMult || 1) * (1 + (hull.dmgBonus || 0));
    }
    const skinObj = typeof HULL_SKINS !== "undefined" ? HULL_SKINS.find(h => h.id === p.skin) : null;
    p.skinColor = this._skinColor(p.skin);
    p.maxHp = MP_CONFIG.PLAYER_HP + (p.fx.hpBonus || 0);
    p.maxShield = p.fx.shieldBonus || 0;
    if (p.shield === undefined || p.shield > p.maxShield) p.shield = p.maxShield;
    return p;
  },

  _initCombat(p) {
    p.afk = !!p.afk; p.bot = !!p.bot;
    p.ready = p.bot ? true : !!p.ready;
    p.god = false; p.godInv = false; p.godOhk = false; p.godCd = false;
    p.parryUntil = 0; p.parryCdUntil = 0; p.novaCdUntil = 0; p.warpCdUntil = 0;
    p.stunUntil = 0; p.dashUntil = 0; p._fireReadyAt = p._fireReadyAt || 0;
    p._aimErr = 0; p._aimErrAt = 0; p._strafeSeed = Math.random() * 10;
    p.aegisUsed = false; p.afterWarpUntil = 0; p.slowUntil = 0; p.constTick = 0; p.shotCount = 0;
    p.chaosHeat = 0; p.infectedUntil = 0; p.infectHops = 0; p.swapInvulnUntil = 0;
    p.kills = Number.isFinite(p.kills) ? p.kills : 0;
    p.deaths = Number.isFinite(p.deaths) ? p.deaths : 0;
    this._applyLoadout(p, p.skin, p.cons);
    if (!Number.isFinite(p.hp) || p.hp > p.maxHp) p.hp = p.maxHp;
    p.shield = p.maxShield;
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

  // uifix22: is my GOD actually honoured in this room? Mirrors
  // the server/host gate: owner, host allowGod opt-in, or a
  // solo human vs AI room. Used to warn instead of silently
  // eating the toggles (user: god on, couldn't fight in MP).
  _godAllowedHere() {
    if (this.isHost || (this.ownerId && this.ownerId === this.myId)) return true;
    if (this.allowGod) return true;
    const humans = Object.values(this.players).filter(p => p && !p.bot && p.connected !== false);
    return humans.length <= 1;
  },
  syncGod() {
    if (!this.active && !Net.roomCode) return;
    const me = this.players[this.myId];
    if (this._simulates()) { if (me) this._syncOwnGod(me); return; }
    if (this.serverAuth && !this._welcomed) return; // join first
    const on = typeof GodMode !== "undefined" && GodMode.promoActive;
    const want = !!(on && (GodMode.invincible || GodMode.oneHitKill || GodMode.zeroCooldown));
    if (want && !this._godAllowedHere()) {
      // Restricted real-player PvP: say so once, combat stays
      // normal — never silently break fighting.
      if (!this._godRestrictedToasted) {
        this._godRestrictedToasted = true;
        try { NeonUI.toast(t("mp_god_restricted"), "danger"); } catch (e) {}
      }
    } else if (!want || this._godAllowedHere()) {
      this._godRestrictedToasted = false;
    }
    Net.send({ type: "god", inv: !!(on && GodMode.invincible), ohk: !!(on && GodMode.oneHitKill), cd: !!(on && GodMode.zeroCooldown) });
  },

  // Team kill credit: nothing counts once time is up, so in-flight
  // bullets/skills can never change the result after 0:00.
  _creditKill(team, ownerId) {
    if (this.finished) return false;
    if (this.active && this.matchEnd && Date.now() >= this.matchEnd) return false;
    if (this.scores[team] === undefined) return false;
    this.scores[team]++;
    const owner = ownerId && this.players[ownerId];
    if (owner) { owner.kills = (owner.kills || 0) + 1; owner.chaosHeat = Math.min(100, (owner.chaosHeat || 0) + 25); }
    return true;
  },

  _buildResult() {
    const winner = this.scores.red > this.scores.blue ? "red"
      : this.scores.blue > this.scores.red ? "blue" : "draw";
    const players = Object.entries(this.players).map(([id, pl]) => ({
      id, name: pl.name || "Player", team: pl.team, bot: !!pl.bot,
      skin: pl.skin, cons: pl.cons || 0, ready: !!pl.ready,
      kills: pl.kills || 0, deaths: pl.deaths || 0
    })).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    return { winner, scores: { ...this.scores }, players,
             mvpId: players.length ? players[0].id : null };
  },

  // ---------- ready gate ----------
  _readySummary() {
    const humans = Object.values(this.players).filter(p => !p.bot);
    const ready = humans.filter(p => p.connected !== false && p.ready).length;
    return { ready, total: humans.length,
             allReady: humans.length > 0 &&
               humans.every(p => p.connected !== false && p.ready) };
  },
  _resetReadyAll() {
    Object.values(this.players).forEach(p => { p.ready = !!p.bot; });
  },
  _notReadyNames() {
    return Object.values(this.players)
      .filter(p => !p.bot && !(p.connected !== false && p.ready))
      .map(p => String(p.name || "Player").slice(0, 12));
  },
  toggleReady() {
    if (this.active || this.phase !== "lobby") {
      this._toast(t("mp_rematch_first"), "gold");
      return false;
    }
    const me = this.players[this.myId];
    if (!me) return false;
    const _now = performance.now();
    if (this._readySentAt != null && _now - this._readySentAt < 300) return false;
    this._readySentAt = _now;
    me.ready = !me.ready; // optimistic; lobby broadcast confirms
    if (this._simulates()) {
      this.broadcastLobbyState();
    } else if (typeof Net !== "undefined" && Net.roomCode) {
      Net.send({ type: "ready", on: !!me.ready });
    }
    this.renderLobbyPlayers();
    return true;
  },

  // Start button: owner sends intent to DO; PeerJS host simulates.
  // Finished phase: the button reopens the lobby instead.
  requestStart() {
    if (this.active) return;
    if (this.phase === "finished") { this.rematch(); return; }
    if (!this.isHost) { this.setStatus(t("mp_not_owner")); return; }
    if (!this._readySummary().allReady) {
      const names = this._notReadyNames();
      this._toast(t("mp_not_ready_error") +
        (names.length ? " · " + t("mp_waiting_names") + names.join(", ") : ""), "gold");
      this.renderLobbyPlayers();
      return;
    }
    if (this.serverAuth) {
      this.setStatus(t("mp_starting"));
      const b = document.getElementById("mp-start-btn");
      if (b) { b.disabled = true; b.textContent = t("mp_starting"); }
      Net.send({ type: "start" });
      return;
    }
    this.hostStartMatch();
  },

  // Two-stage rematch: finished -> lobby, clear bots/scores/ready,
  // everyone readies up again before start.
  rematch() {
    if (!this.isHost || this.active) return;
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    ["settings-overlay","account-overlay","pause-overlay","diy-overlay","god-panel"].forEach(id=>document.getElementById(id)?.classList.add("hidden"));
    document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
    if (this.serverAuth) {
      this.setStatus(t("mp_press_ready"));
      Net.send({ type: "rematch" }); // DO reopens + broadcasts lobby
      return;
    }
    this._reopenLobbyLocal();
  },
  _reopenLobbyLocal() {
    this._removeBots();
    this.phase = "lobby";
    this.finished = false;
    this.active = false;
    this.bullets = []; this.enemies = [];
    this.scores = { red: 0, blue: 0 };
    this.matchStart = 0; this.matchEnd = 0;
    Object.values(this.players).forEach(p => {
      p.kills = 0; p.deaths = 0; p.alive = true;
      p.hp = p.maxHp; p.shield = p.maxShield;
    });
    this._resetReadyAll();
    document.body.classList.remove("mp-active");
    document.getElementById("mp-hud")?.classList.add("hidden");
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
    if (typeof DiySys !== "undefined") DiySys.closeForBattle();
    this.broadcastLobbyState();
    this.setStatus(t("mp_press_ready"));
    this.renderLobbyPlayers();
    state = "MENU"; syncBodyStateAttr();
  },

  _normalizeAiCount(v) {
    if (v === "auto" || v === undefined || v === null) return "auto";
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : "auto";
  },

  _loadAiCount() {
    try {
      const saved = localStorage.getItem("neon_mp_ai_count");
      if (saved !== null) { this.aiCount = this._normalizeAiCount(saved === "auto" ? "auto" : Number(saved)); }
      else if (localStorage.getItem("neon_mp_bots") === "0") this.aiCount = 0; // migrate old toggle
    } catch (e) {}
    this.botsEnabled = this.aiCount !== 0;
    return this.aiCount;
  },

  _setAiCount(v, persist) {
    const nextAi = this._normalizeAiCount(v);
    if (persist && nextAi !== this.aiCount && this._simulates()) this._resetReadyAll();
    this.aiCount = nextAi;
    this.botsEnabled = this.aiCount !== 0;
    if (persist) {
      try { localStorage.setItem("neon_mp_ai_count", String(this.aiCount)); } catch (e) {}
    }
    this._syncHostControls();
  },

  // How many bots to add given current humans (cap: 6 total, 3v3).
  _aiTargetCount(humanCount) {
    const room = Math.max(0, MP_CONFIG.MAX_PLAYERS - humanCount);
    if (this.aiCount === "auto") return room;
    return Math.min(this._normalizeAiCount(this.aiCount), room);
  },

  _loadAllowGod(){ try{ this.allowGod = localStorage.getItem("neon_mp_allow_god")==="1"; }catch(e){} },
  _setAllowGod(on, persist){
    if (persist && !!on !== this.allowGod && this._simulates()) this._resetReadyAll();
    this.allowGod = !!on;
    if (!this.allowGod && this.isHost) {
      Object.entries(this.players).forEach(([id, p]) => {
        if (id !== this.myId) { p.godInv = p.godOhk = p.godCd = p.god = false; }
      });
    }
    if (persist) { try{ localStorage.setItem("neon_mp_allow_god", this.allowGod ? "1" : "0"); }catch(e){} }
    this._syncHostControls();
  },
  _lobbySyncTimer: null,
  _scheduleLobbySync(){ // coalesce afk/god spam: max ~5 lobby broadcasts/s
    if (this._lobbySyncTimer) return;
    this._lobbySyncTimer = setTimeout(() => {
      this._lobbySyncTimer = null;
      this.broadcastLobbyState(); this.renderLobbyPlayers();
    }, 200);
  },
  _normalizeMode(v){ return v==="pvp" ? "pvp" : v==="coopboss" ? "coopboss" : "classic"; },
  _loadMatchOpts(){ try{ this.mode=this._normalizeMode(localStorage.getItem("neon_mp_mode")); this.afkDisabled=localStorage.getItem("neon_mp_afk_disabled")==="1"; }catch(e){} },
  _setMatchOpts(mode,afkDisabled,persist){
    const nextMode=this._normalizeMode(mode), nextAfk=!!afkDisabled;
    if(persist && (nextMode!==this.mode || nextAfk!==this.afkDisabled) && this._simulates()) this._resetReadyAll();
    this.mode=nextMode; this.afkDisabled=nextAfk;
    if(this.afkDisabled){ Object.values(this.players).forEach(p=>p.afk=false);
      if(typeof AfkSys!=="undefined"&&AfkSys.autoBattle) AfkSys.setAutoBattle(false); }
    if(persist){ try{ localStorage.setItem("neon_mp_mode",this.mode); localStorage.setItem("neon_mp_afk_disabled",this.afkDisabled?"1":"0"); }catch(e){} }
    this._syncHostControls();
    this.updateMPHud(); },

  // NeonUI host controls (div containers, ids kept): AI count +
  // mode are segmented (dataset.value), AFK-disable / allow-GOD are
  // toggles (dataset.checked "1"/""). Host-only: non-host sees the
  // synced values disabled. Builds once per language; later calls
  // only sync value/disabled so clicks are never interrupted.
  _syncHostControls() {
    if (typeof document === "undefined" ||
        typeof NeonUI === "undefined" || !NeonUI.segmented || !NeonUI.toggle) return;
    const lang = (typeof SaveSys !== "undefined" && SaveSys.data?.lang) || "zh";
    const aiBox = document.getElementById("mp-ai-count");
    const modeBox = document.getElementById("mp-game-mode");
    const afkBox = document.getElementById("mp-afk-disable");
    const godBox = document.getElementById("mp-allow-god");
    const hostOnly = !this.isHost;
    const seg = (box, options, value, onChange) => {
      if (!box) return;
      const sig = lang + "|" + options.map(o => o.value).join(",");
      if (box.dataset.neonSig !== sig || !box.querySelector(".neon-chip")) {
        box.dataset.neonSig = sig;
        NeonUI.segmented(box, options, value, onChange);
      } else if (NeonUI.setSegmented) NeonUI.setSegmented(box, value);
      else box.dataset.value = String(value);
      if (NeonUI.setSegmentedDisabled) NeonUI.setSegmentedDisabled(box, hostOnly);
      box.style.opacity = "1"; // disabled chips stay readable via CSS
    };
    const tog = (box, checked, onChange) => {
      if (!box) return;
      if (!box.dataset.neonBound || !box.querySelector(".neon-toggle-knob")) {
        box.dataset.neonBound = "1";
        NeonUI.toggle(box, checked, onChange);
      } else if (NeonUI.setToggle) NeonUI.setToggle(box, checked);
      else box.dataset.checked = checked ? "1" : "";
      box.dataset.value = checked ? "1" : "0";
      box.classList.toggle("neon-disabled", hostOnly);
      box.setAttribute("aria-disabled", hostOnly ? "true" : "false");
      box.style.opacity = hostOnly ? "0.85" : "1";
    };
    seg(aiBox,
      [{ value: "auto", label: typeof t === "function" ? t("mp_ai_auto_short") : "AUTO" },
       ...[0, 1, 2, 3, 4, 5].map(n => ({ value: String(n), label: String(n) }))],
      String(this.aiCount), v => {
        if (!this.isHost) { this._syncHostControls(); return; }
        this._setAiCount(v === "auto" ? "auto" : Number(v), true);
        this.broadcastLobbyState(); this._sendSettings();
        this.renderLobbyPlayers();
      });
    seg(modeBox,
      [{ value: "classic", label: typeof t === "function" ? t("mp_mode_classic") : "CLASSIC" },
       { value: "pvp", label: typeof t === "function" ? t("mp_mode_pvp") : "PVP" },
       { value: "coopboss", label: typeof t === "function" ? t("mp_mode_coopboss") : "Co-op Boss" }],
      this.mode, v => {
        if (!this.isHost) { this._syncHostControls(); return; }
        this._setMatchOpts(v, this.afkDisabled, true);
        this.broadcastLobbyState(); this._sendSettings();
        this.renderLobbyPlayers();
      });
    tog(afkBox, !!this.afkDisabled, on => {
      if (!this.isHost) { this._syncHostControls(); return; }
      this._setMatchOpts(this.mode, on, true);
      this.broadcastLobbyState(); this._sendSettings();
      this.renderLobbyPlayers();
    });
    tog(godBox, !!this.allowGod, on => {
      if (!this.isHost) { this._syncHostControls(); return; }
      this._setAllowGod(on, true);
      this.broadcastLobbyState(); this._sendSettings();
      this.renderLobbyPlayers();
    });
    const mapBox = document.getElementById("mp-map-select");
    if (mapBox && mapBox.dataset.mapDisabled !== (hostOnly ? "1" : "")) {
      mapBox.dataset.mapDisabled = hostOnly ? "1" : "";
      delete mapBox.dataset.mapSig;
    }
    if (typeof NeonMaps !== "undefined") NeonMaps.syncPickers();
    this._syncLobbySummaries();
  },
  setAfk(on) { if(this.afkDisabled) on=false;
    const me = this.players[this.myId];
    if (me) me.afk = !!on;
    if ((this.active || Net.roomCode) && !this._simulates() && !(this.serverAuth && !this._welcomed))
      Net.send({ type: "afk", on: !!on });
    this.updateMPHud();
  },

  useSkill(skill, target) {
    if (!this.active || this.finished) return false;
    const me = this.players[this.myId];
    if (!me || !me.alive) return false;
    const _now = performance.now();
    const _cdUntil = skill==="parry"?(me.parryCdUntil||0):skill==="nova"?(me.novaCdUntil||0):skill==="warp"?(me.warpCdUntil||0):0;
    if (!me.godCd && _now < _cdUntil) return false; // don't spam server other-bucket during CD
    this._skillSentAt = this._skillSentAt || {};
    if (this._skillSentAt[skill] != null && _now - this._skillSentAt[skill] < 150) return false;
    // uifix23: GLOBAL skill throttle too. Per-skill 150ms x3 skills
    // = 20 msg/s under GOD zero-cooldown, bursting the server
    // other-bucket (10/s) and getting the socket closed — every
    // plane froze. 130ms global keeps us under the bucket.
    if (this._skillSentAt._any != null && _now - this._skillSentAt._any < 130) return false;
    this._skillSentAt[skill] = _now;
    this._skillSentAt._any = _now;
    const angle = Number.isFinite(InputSys.angle) ? InputSys.angle : me.angle;
    if (this._simulates()) return this.hostApplySkill(this.myId, skill, angle, target);
    // Intent only; server/host validates cooldown/effects.
    Net.send({ type: "skill", skill, angle,
      tx: Number.isFinite(target?.x) ? target.x : undefined,
      ty: Number.isFinite(target?.y) ? target.y : undefined });
    const now = performance.now();
    if (skill === "parry" && now >= (me.parryCdUntil || 0)) { me.parryUntil = now + this.SKILL.PARRY_WINDOW; me.parryCdUntil = now + this.SKILL.PARRY_CD; }
    if (skill === "nova" && now >= (me.novaCdUntil || 0)) me.novaCdUntil = now + this.SKILL.NOVA_CD;
    if (skill === "warp" && now >= (me.warpCdUntil || 0)) me.warpCdUntil = now + this.SKILL.WARP_CD;
    return true;
  },

  hostApplySkill(id, skill, angle, target) {
    const p = this.players[id];
    if (!p || !p.alive || !this.active || this.finished) return false;
    const now = performance.now();
    const zeroCd = !!p.godCd;
    const fx = p.fx || {};
    if (skill === "parry") {
      if (!zeroCd && now < (p.parryCdUntil || 0)) return false;
      p.parryUntil = now + this.SKILL.PARRY_WINDOW * (fx.parryWindowMult || 1);
      p.parryCdUntil = zeroCd ? 0 : now + this.SKILL.PARRY_CD;
      this._addFx("parry", p.x, p.y, p.team, id);
      return true;
    }
    if (skill === "nova") {
      if (!zeroCd && now < (p.novaCdUntil || 0)) return false;
      p.novaCdUntil = zeroCd ? 0 : now + this.SKILL.NOVA_CD * (fx.novaCdMult || 1);
      this._addFx("nova", p.x, p.y, p.team, id);
      const R = this.SKILL.NOVA_R * (fx.novaRadiusMult || 1);
      const novaDmg = this.SKILL.NOVA_DMG * (fx.novaDmgMult || 1) * (fx.dmgMult || 1);
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= R + e.r) {
          e.hp -= p.godOhk ? 9999 : novaDmg;
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          e.x += Math.cos(a) * 90; e.y += Math.sin(a) * 90;
          this.resolveCollision(e, e.r);
          if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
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
          this.damagePlayer(oid, p.godOhk ? 100 : novaDmg, id);
        }
      });
      if (fx.novaPull || fx.novaSlow || fx.novaBurn) {
        Object.values(this.players).forEach(o => {
          if (!o.alive || o.team === p.team) return;
          const d = Math.hypot(o.x - p.x, o.y - p.y);
          if (d > R * 1.2 || d < 1) return;
          if (fx.novaPull) {
            o.x = Math.max(0, Math.min(MAP_SIZE, o.x + ((p.x - o.x) / d) * 90));
            o.y = Math.max(0, Math.min(MAP_SIZE, o.y + ((p.y - o.y) / d) * 90));
            this.resolveCollision(o, MP_CONFIG.PLAYER_RADIUS);
          }
          if (fx.novaSlow) o.slowUntil = now + 2500;
        });
        this.enemies.forEach(e => {
          if (Math.hypot(e.x - p.x, e.y - p.y) <= R * 1.2) {
            if (fx.novaSlow) e.slowUntil = now + 2500;
            if (fx.novaBurn) { e.burnTick = Math.round(1.8 * MP_CONFIG.TICK_RATE); e.burnDmg = novaDmg * 0.02 * 20 / MP_CONFIG.TICK_RATE; e._burnTeam = p.team; e._burnOwner = id; }
          }
        });
      }
      if (fx.novaEcho > 0) {
        const echoDmg = novaDmg * fx.novaEcho;
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= R * 0.85 + e.r) {
            e.hp -= p.godOhk ? 9999 : echoDmg;
            if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
          }
        }
        Object.entries(this.players).forEach(([oid, o]) => {
          if (oid === id || !o.alive || o.team === p.team) return;
          if (Math.hypot(o.x - p.x, o.y - p.y) <= R * 0.85) {
            this.damagePlayer(oid, p.godOhk ? 100 : echoDmg, id);
          }
        });
        this._addFx("nova", p.x, p.y, p.team, id);
      }
      if (fx.novaChain) {
        // Nearest 4 enemies within 420px only (was: whole map).
        Object.entries(this.players)
          .filter(([oid, o]) => oid !== id && o.alive && o.team !== p.team)
          .map(([oid, o]) => ({ oid, o, d: Math.hypot(o.x - p.x, o.y - p.y) }))
          .filter(e => e.d <= 420)
          .sort((a, b) => a.d - b.d)
          .slice(0, 4)
          .forEach(({ oid, o }) => {
            this._addFx("perfect", o.x, o.y, p.team, id);
            this.damagePlayer(oid, p.godOhk ? 100 : novaDmg * 0.35, id);
          });
      }
      if (fx.novaHeal > 0) p.hp = Math.min(p.maxHp, p.hp + fx.novaHeal);
      if (fx.novaShield > 0) p.shield = Math.min(p.maxShield, (p.shield || 0) + fx.novaShield);
      return true;
    }
    if (skill === "warp") {
      if (!zeroCd && now < (p.warpCdUntil || 0)) return false;
      p.warpCdUntil = zeroCd ? 0 : now + this.SKILL.WARP_CD * (fx.warpCdMult || 1);
      const a = Number.isFinite(angle) ? angle : (p.angle || 0);
      p._warpFromX = p.x; p._warpFromY = p.y;
      this._addFx("warp", p.x, p.y, p.team, id);
      if (fx.warpBomb > 0) {
        const bombDmg = MP_CONFIG.BULLET_DMG * (fx.warpBomb / 30) * (fx.dmgMult || 1);
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d <= 190 + e.r) {
            if (fx.warpPull && d > 10) {
              e.x += ((p.x - e.x) / d) * 70; e.y += ((p.y - e.y) / d) * 70;
            }
            e.hp -= p.godOhk ? 9999 : bombDmg;
            if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
          }
        }
        Object.entries(this.players).forEach(([oid, o]) => {
          if (oid === id || !o.alive || o.team === p.team) return;
          if (Math.hypot(o.x - p.x, o.y - p.y) <= 190) {
            this.damagePlayer(oid, p.godOhk ? 100 : bombDmg, id);
          }
        });
        this._addFx("nova", p.x, p.y, p.team, id);
      }
      if (fx.warpHeal > 0) p.hp = Math.min(p.maxHp, p.hp + fx.warpHeal);
      if (fx.warpResetParry) p.parryCdUntil = 0;
      p.afterWarpUntil = now + 2000;
      // uifix11 radar warp: client-chosen target, host validates
      // (finite + arena clamp). No target = legacy directional
      // warp (bots/AFK). Never trust raw client position.
      if (target && Number.isFinite(target.x) && Number.isFinite(target.y)) {
        const m = 40;
        p.x = Math.max(m, Math.min(MAP_SIZE - m, target.x));
        p.y = Math.max(m, Math.min(MAP_SIZE - m, target.y));
        p.angle = Math.atan2(p.y - (p._warpFromY ?? p.y), p.x - (p._warpFromX ?? p.x)) || a;
      } else {
        p.x = Math.max(0, Math.min(MAP_SIZE, p.x + Math.cos(a) * this.SKILL.WARP_DIST));
        p.y = Math.max(0, Math.min(MAP_SIZE, p.y + Math.sin(a) * this.SKILL.WARP_DIST));
      }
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

  // Soul Swap (chaos2, PeerJS host mirror of server/sim.js).
  _soulSwap(atkId, atk, victimId, victim, now) {
    const swap = (a, b, k) => { const tmp = a[k]; a[k] = b[k]; b[k] = tmp; };
    swap(atk, victim, "skin"); swap(atk, victim, "cons");
    swap(atk, victim, "chaosHeat");
    swap(atk, victim, "parryCdUntil"); swap(atk, victim, "novaCdUntil");
    swap(atk, victim, "warpCdUntil");
    for (const b of this.bullets) {
      if (b.ownerId === atkId) { b.ownerId = victimId; b.team = victim.team; }
      else if (b.ownerId === victimId) { b.ownerId = atkId; b.team = atk.team; }
    }
    this._applyLoadout(atk, atk.skin, atk.cons);
    this._applyLoadout(victim, victim.skin, victim.cons);
    atk.hp = Math.min(atk.hp, atk.maxHp);
    atk.swapInvulnUntil = now + 3000;
    this._addFx("soulswap", atk.x, atk.y, atk.team, atkId);
  },

  // Returns "parried" | "blocked" | "hit" | "dead" | "none".
  damagePlayer(id, dmg, attackerId) {
    const p = this.players[id];
    if (!p || !p.alive || this.finished || !Number.isFinite(dmg)) return "none";
    if (this.active && this.matchEnd && Date.now() >= this.matchEnd) return "none";
    const now = performance.now();
    if (now < (p.parryUntil || 0)) {
      p.parryUntil = 0; p.parryCdUntil = 0; p.warpCdUntil = 0; // perfect parry refresh
      this._addFx("perfect", p.x, p.y, p.team, id);
      if (p.fx?.parryHeal > 0) p.hp = Math.min(p.maxHp, p.hp + p.fx.parryHeal);
      if (p.fx?.parryChain > 0) {
        const chainDmg = MP_CONFIG.BULLET_DMG * (p.fx.parryChain / 30);
        Object.entries(this.players).forEach(([oid, o]) => {
          if (oid === id || !o.alive || o.team === p.team) return;
          if (Math.hypot(o.x - p.x, o.y - p.y) <= 420) this.damagePlayer(oid, chainDmg, id);
        });
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= 420) {
            e.hp -= chainDmg;
            if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
          }
        }
      }
      return "parried";
    }
    if (now < (p.dashUntil || 0) || now < (p.swapInvulnUntil || 0)) return "blocked";
    if (p.godInv) { this._addFx("godblock", p.x, p.y, p.team, id); return "blocked"; }
    let remaining = Math.max(0, Math.min(100, dmg));
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, remaining);
      p.shield -= absorbed; remaining -= absorbed;
    }
    p.hp -= remaining;
    if (p.hp <= 0 && p.fx?.aegis && !p.aegisUsed) {
      p.aegisUsed = true;
      p.hp = Math.round(p.maxHp * 0.3);
      p.dashUntil = now + 900;
      this._addFx("godblock", p.x, p.y, p.team, id);
      return "blocked";
    }
    if (p.hp <= 0) {
      p.hp = 0; p.alive = false;
      p.deaths = (p.deaths || 0) + 1;
      const atk = attackerId && this.players[attackerId];
      if (atk && atk.team !== p.team) {
        this._creditKill(atk.team, attackerId);
        this._soulSwap(attackerId, atk, id, p, now);
        if ((p.infectedUntil || 0) > now && atk.alive) {
          atk.infectedUntil = now + 15000;
          atk.infectHops = Math.min(3, (p.infectHops || 0) + 1);
          p.infectedUntil = 0;
          this._addFx("virus", atk.x, atk.y, atk.team, attackerId);
        } else if ((atk.infectedUntil || 0) > now) {
          atk.infectedUntil = 0; atk.infectHops = 0;
          atk.hp = Math.min(atk.maxHp, atk.hp + 25);
          p.infectedUntil = now + 15000;
          this._addFx("virus", p.x, p.y, p.team, id);
        } else if (!this._virusSeeded) {
          this._virusSeeded = true;
          atk.infectedUntil = now + 15000; atk.infectHops = 0;
          this._addFx("virus", atk.x, atk.y, atk.team, attackerId);
        }
      }
      this.scheduleRespawn(id);
      return "dead";
    }
    return "hit";
  },

  clearMatchTimers() {
    if (this._tickTimer) { clearTimeout(this._tickTimer); this._tickTimer = null; }
    if (this._inputTimer) { clearTimeout(this._inputTimer); this._inputTimer = null; }
    Object.values(this._respawnTimers || {}).forEach(t => clearTimeout(t));
    this._respawnTimers = {};
  },

  resetInput() {
    this.input = { mx: 0, my: 0, angle: this.input?.angle || 0, shoot: false };
    // uifix65: guard like engine-core handleViewportChange — a
    // mixed-version hot-update load can run multiplayer.js without
    // engine-core's InputSys; lobby entry/exit must not throw.
    if (typeof InputSys !== "undefined") InputSys.reset();
  },

  resolveCollision(entity, radius) {
    for (const o of this.obstacles) {
      const d = Math.hypot(entity.x - o.x, entity.y - o.y);
      const minD = radius + o.r;
      if (d < minD) {
        const a = d > 0.01 ? Math.atan2(entity.y - o.y, entity.x - o.x) : 0;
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
        this.players[id].hp = this.players[id].maxHp || MP_CONFIG.PLAYER_HP;
        this.players[id].shield = this.players[id].maxShield || 0;
        this.players[id].aegisUsed = false;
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
    this._lobbySections.forEach(([key, btnId]) =>
      bind(btnId, () => this._toggleLobbySection(key)));
    this._syncLobbyCollapse();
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
      if (!/^[A-Z0-9]{6}$/.test(code)) { this._toast(t("mp_need_code"), "red"); return; }
      document.getElementById("mp-join-form").classList.add("hidden");
      this.joinRoom(code);
    });

    bind("mp-copy-code-btn", () => {
      const el = document.getElementById("mp-room-code-display");
      if (el) {
        const done = () => { AudioSys.playCoin(); this._toast(t("mp_code_copied") + el.textContent); };
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(el.textContent).then(done)
            .catch(() => this._toast(t("mp_copy_manual") + el.textContent, "gold"));
        } else this._toast(t("mp_copy_manual") + el.textContent, "gold");
      }
    });

    // Start must respond to touch immediately (click can be cancelled
    // on mobile); bindPress is defined in ui.js, loaded after this
    // file but before enterLobby() ever runs. Guard against stacking
    // listeners because bindDynamicUI runs on every lobby entry.
    const startBtn = document.getElementById("mp-start-btn");
    if (startBtn && !startBtn.dataset.pressBound) {
      startBtn.dataset.pressBound = "1";
      if (typeof bindPress === "function") bindPress("mp-start-btn", () => this.requestStart());
      else startBtn.onclick = () => this.requestStart();
    }
    bind("mp-result-return-btn", () => this.returnToLobby());
    bind("mp-result-rematch-btn", () => this.rematch());
    bind("mp-afk-btn", () => { if (typeof AfkSys !== "undefined") AfkSys.toggleAutoBattle(); });
    bind("mp-god-btn", () => {
      if (!(typeof GodMode !== "undefined" && GodMode.promoActive)) return;
      document.getElementById("god-panel")?.classList.toggle("hidden");
    });
    bind("mp-lobby-diy-btn", () => { if (typeof DiySys !== "undefined") DiySys.open(); });
    bind("mp-ready-btn", () => this.toggleReady());
    bind("mp-settings-btn", () => { if (typeof openSettingsModal === "function") openSettingsModal(); });
    bind("mp-leave-match-btn", () => this.exitLobby());
    if (!this._hostPrefsLoaded) {
      this._hostPrefsLoaded = true;
      this._loadAiCount(); this._loadMatchOpts(); this._loadAllowGod(); this._loadMapId();
    }
    this._syncHostControls();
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
        btn.textContent = "+";
      } else {
        left.style.display = "flex";
        scoreBox.style.transform = "none";
        scoreBox.style.opacity = "1";
        timer.style.opacity = "1";
        right.style.background = "rgba(6,10,20,.92)";
        right.style.border = "1.5px solid var(--border-subtle)";
        right.style.boxShadow = "none";
        btn.textContent = "−";
      }
    });
  },

  _resetSessionFlags() {
    this.serverAuth = false;
    this.isOwner = false;
    this.ownerId = "";
    this._resumeToken = "";
    this._inputSeq = 0;
    this._serverTick = null;
    this._snapshots = [];
    if (window.NeonQualityPack) NeonQualityPack.resetNet();
    this._reconnecting = false;
    this._needsResync = false;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this._reconnectAckTimer) { clearTimeout(this._reconnectAckTimer); this._reconnectAckTimer = null; }
    this._suppressDropOnce = false;
  },

  enterLobby() {
    // Unhide FIRST: a render/bind throw must never look like a dead
    // MP button again (bulletid1 _skinColor regression). Errors
    // surface as toast + console, lobby stays visible.
    document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
    document.getElementById("menu-overlay")?.classList.add("hidden");
    try {
      this.injectLobbyUI();
      this.bindDynamicUI();
      this.clearMatchTimers();
      this.resetInput();
      this.active = false;
      this.finished = false;
      this.phase = "lobby";
      this.isHost = false;
      this._resetSessionFlags();
      this.renderLobbyPlayers();
      this.setStatus("—");
      document.getElementById("mp-mode-select")?.classList.remove("hidden");
      document.getElementById("mp-join-form")?.classList.add("hidden");
      document.getElementById("mp-room-code-box")?.classList.add("hidden");
      document.getElementById("mp-host-controls")?.classList.add("hidden");
      const scroller = document.getElementById("mp-lobby-scroll");
      if (scroller) scroller.scrollTop = 0;
      this._syncLobbyCollapse();
      this._syncLobbySummaries();
      this._syncLobbyActions();
    } catch (e) {
      console.error("[MP] enterLobby failed", e);
      this._toast(t("mp_error_generic") + ": " + (e && e.message ? e.message : e), "danger");
    }
  },

  returnToLobby() {
    if (typeof DiySys !== "undefined") DiySys.closeForBattle();
    if (this._simulates() && this.phase === "finished") {
      this._reopenLobbyLocal(); // PeerJS: return = reopen + ready again
      return;
    }
    if (this._simulates()) this._removeBots(); // server bots are DO-owned
    document.body.classList.remove("mp-active");
    document.getElementById("active-skills-hud")?.classList.add("hidden");
    this.clearMatchTimers();
    this.resetInput();
    this.active = false;
    this.finished = false;
    this.bullets = []; this.enemies = []; this._snapshots = [];
    this.scores = { red: 0, blue: 0 };
    this.matchStart = 0; this.matchEnd = 0;
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    document.getElementById("mp-hud")?.classList.add("hidden");
    document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
    document.getElementById("mp-mode-select")?.classList.add("hidden");
    document.getElementById("mp-join-form")?.classList.add("hidden");
    if (Net.roomCode) this.showRoomCode(Net.roomCode);
    if (this.isHost) {
      this.broadcastLobbyState(); // no-op in server mode (DO syncs)
      this.setStatus(t("mp_waiting"));
    } else {
      this.setStatus(t("mp_wait_next"));
    }
    this._syncLobbyActions();
    this.renderLobbyPlayers();
    state = "MENU"; syncBodyStateAttr();
  },

  exitLobby() {
    if (typeof NeonUI !== "undefined") NeonUI.clearToasts();
    this._clearDeployGate();
    if (typeof DiySys !== "undefined") DiySys.closeForBattle();
    document.body.classList.remove("mp-active");
    document.getElementById("active-skills-hud")?.classList.add("hidden");
    this._sessionSeq++;
    this.clearMatchTimers();
    this.resetInput();
    // Explicit leave: server frees seat + invalidates resume token.
    // (PeerJS host: Net.send is a no-op, clients see channel close.)
    if (this.serverAuth || !this.isHost) Net.send({ type: "leave" });
    if (Net.roomCode) this._storeResume(Net.roomCode, "");
    Net.disconnect();
    this.isHost = false;
    this._joinRejected = false;
    this._resetSessionFlags();
    this.players = {}; this.bullets = []; this.obstacles = []; this.enemies = [];
    this.active = false;
    this.finished = false;
    this.phase = "lobby";
    this.scores = { red: 0, blue: 0 };
    this.matchStart = 0; this.matchEnd = 0;
    this.myId = "";
    document.getElementById("mp-lobby-overlay")?.classList.add("hidden");
    document.getElementById("mp-hud")?.classList.add("hidden");
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    document.getElementById("menu-overlay")?.classList.remove("hidden");
    state = "MENU"; syncBodyStateAttr();
  },

  // Server socket dropped: match/lobby continue in the DO (owner
  // leaving never ends it). Reconnect with resume token, backoff
  // up to ~50s, before giving up visibly.
  _onServerDrop(session, info) {
    if (session !== this._sessionSeq) return;
    if (this._suppressDropOnce) { this._suppressDropOnce = false; return; }
    if (this._reconnecting || !this.serverAuth) return;
    this._welcomed = false; // uifix41: re-join must re-welcome
    // Definitive closes must not auto-reconnect: 4006 replaced
    // (duplicate socket would ping-pong takeover), 4008 rate
    // limit, 4009 too large.
    if (info && [4006, 4008, 4009].includes(info.code)) {
      this.setStatus(t("mp_reconnect_fail"));
      setTimeout(() => { if (session === this._sessionSeq) this.exitLobby(); }, 1200);
      return;
    }
    this._reconnecting = true;
    this._needsResync = true;
    this.setStatus(t("mp_reconnecting"));
    this.updateMPHud();
    const deadline = Date.now() + 50000;
    let attempt = 0;
    const tryOnce = async () => {
      this._suppressDropOnce = false;
      if (session !== this._sessionSeq) return;
      try {
        await Net.reconnectServer("client", 6000);
        if (session !== this._sessionSeq) return;
        this.serverAuth = Net._transport === "server" && Net.auth === 2;
        Net.send(this._joinPayload(true)); // resume token restores seat/team/owner
        // uifix41: not reconnected until app-level welcome ack.
        // No ack in 6s = rejected/silent re-join: close and retry
        // inside the same 50s deadline (drop handler suppressed).
        if (this._reconnectAckTimer) clearTimeout(this._reconnectAckTimer);
        this._reconnectAckTimer = setTimeout(() => {
          if (session !== this._sessionSeq || !this._reconnecting || this._welcomed) return;
          attempt++;
          this._suppressDropOnce = true;
          try { if (typeof Net !== "undefined" && Net._ws) Net._ws.close(); } catch (e) {}
          if (Date.now() >= deadline) {
            this._reconnecting = false;
            this.clearMatchTimers();
            this.active = false;
            document.getElementById("mp-hud")?.classList.add("hidden");
            document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
            this.setStatus(t("mp_reconnect_fail"));
            setTimeout(() => { if (session === this._sessionSeq && !this._welcomed) this.exitLobby(); }, 2500);
            return;
          }
          this._reconnectTimer = setTimeout(tryOnce, Math.min(8000, 1000 * Math.pow(2, attempt - 1)));
        }, 6000);
      } catch (e) {
        if (session !== this._sessionSeq) { this._reconnecting = false; return; }
        // Definitive failures (room gone / slot gone / full):
        // retrying for 50s only strands the player.
        if (["room-not-found", "in-match", "room-full"].includes(e?.type)) {
          this._reconnecting = false;
          this.active = false;
          document.getElementById("mp-hud")?.classList.add("hidden");
          document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
          this.setStatus(t("mp_reconnect_fail"));
          setTimeout(() => { if (session === this._sessionSeq) this.exitLobby(); }, 1500);
          return;
        }
        attempt++;
        if (Date.now() >= deadline) {
          this._reconnecting = false;
          this.clearMatchTimers();
          this.active = false;
          document.getElementById("mp-hud")?.classList.add("hidden");
          document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
          this.setStatus(t("mp_reconnect_fail"));
          setTimeout(() => { if (session === this._sessionSeq) this.exitLobby(); }, 2500);
          return;
        }
        this._reconnectTimer = setTimeout(tryOnce, Math.min(8000, 1000 * Math.pow(2, attempt - 1)));
      }
    };
    this._reconnectTimer = setTimeout(tryOnce, 800);
  },

  async hostRoom() {
    const name = (SaveSys.data.commanderName || "Commander").slice(0, 12);
    this.myName = name;
    this.isHost = true;
    this._joinRejected = false;
    this._welcomed = false;
    this._resetSessionFlags();
    this.players = {};
    // Reload MY prefs (a previous host's synced settings must not leak).
    this._loadAiCount(); this._loadMatchOpts(); this._loadAllowGod(); this._loadMapId();
    this._sessionSeq++;
    this.myTeam = "red"; // 房主固定紅隊 (server confirms via welcome)
    const session = this._sessionSeq;
    Net.disconnect();

    Net.init({
      onOpen: (code) => {
        this.myId = Net.myPeerId;
        this.serverAuth = Net._transport === "server" && Net.auth === 2;
        this.showRoomCode(code);
        if (this.serverAuth) {
          // Owner = lobby UI only. Join like everyone else; DO
          // replies welcome+lobby and simulates the match.
          this._applyOwner(Net.ownerId || this.myId);
          Net.send(this._joinPayload(false));
          this._sendSettings(); // initial settings from my prefs
          this.setStatus(t("mp_waiting"));
        } else {
          // PeerJS / legacy relay fallback: local host simulation.
          this.isOwner = true;
          this.ownerId = this.myId;
          this.players[this.myId] = this._initCombat({
            x: MAP_SIZE / 2, y: MAP_SIZE / 2,
            hp: MP_CONFIG.PLAYER_HP, team: this.myTeam, ...this.ownLoadout(),
            angle: 0, alive: true, name, lastUpdate: performance.now()
          });
          this.setStatus(t("mp_waiting"));
        }
        this.renderLobbyPlayers();
      },
      onMessage: (data, conn) => this.serverAuth
        ? this.clientHandleMessage(data)
        : this.hostHandleMessage(data, conn),
      onServerDrop: (info) => this._onServerDrop(session, info),
      onClose: (conn) => {
        if (this.serverAuth) return; // drop path handles it
        const id = conn?.peer;
        if (id && this.players[id]) {
          delete this.players[id];
          if (this._respawnTimers[id]) { clearTimeout(this._respawnTimers[id]); delete this._respawnTimers[id]; }
          this.broadcastLobbyState();
          this.renderLobbyPlayers();
          if (!this.active) this.setStatus(t("mp_player_left"));
        }
      },
      onError: (e) => {
        if (session !== this._sessionSeq || this.serverAuth) return;
        if (this.active && !this.finished) {
          // Host socket died mid-match: clients are gone. Settle
          // visibly instead of simulating into a dead socket.
          const result = this._buildResult();
          this.finished = true;
          this.endMatch(result.winner, result);
          this.setStatus(t("mp_conn_fail") + (e?.message || e));
        } else if (!this.active) this.setStatus(t("mp_conn_fail") + (e?.message || e));
      }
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
    this._resetSessionFlags();
    this.players = {};
    const session = ++this._sessionSeq;

    this.setStatus(t("mp_connecting"));
    this._welcomed = false;
    Net.disconnect();
    Net.init({
      onOpen: () => {
        this.myId = Net.myPeerId;
        this.serverAuth = Net._transport === "server" && Net.auth === 2;
        // Stored resume token (same tab/room) restores our seat.
        Net.send(this._joinPayload(true));
        if (Net.roomCode) this.showRoomCode(Net.roomCode);
        // Join ack watchdog: retry once, then fail visibly (was: wait forever).
        setTimeout(() => {
          if (session === this._sessionSeq && !this._welcomed && !this.active && !this._reconnecting)
            Net.send(this._joinPayload(true));
        }, 3000);
        setTimeout(() => {
          if (session === this._sessionSeq && !this._welcomed && !this.active && !this._joinRejected && !this._reconnecting) {
            this.setStatus(t("mp_conn_fail") + t("net_join_timeout"));
            document.getElementById("mp-mode-select")?.classList.remove("hidden");
            Net.disconnect();
          }
        }, 8000);
      },
      onStage: (stage) => {
        if (session !== this._sessionSeq) return;
        const key = { connecting: "mp_stage_connecting", finding: "mp_stage_finding", channel: "mp_stage_channel", retry: "mp_stage_retry" }[stage];
        if (key) this.setStatus(t(key));
      },
      onMessage: (data) => this.clientHandleMessage(data),
      onServerDrop: (info) => this._onServerDrop(session, info),
      onClose: () => {
        if (session !== this._sessionSeq || this.serverAuth) return;
        this.clearMatchTimers();
        this.active = false;
        document.getElementById("mp-hud")?.classList.add("hidden");
        document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
        if (this._joinRejected) return; // 保留「對戰進行中／房間已滿」訊息畀用戶睇
        this.setStatus(t("mp_host_left"));
        setTimeout(() => { if (session === this._sessionSeq) this.exitLobby(); }, 2000);
      },
      onError: (e) => { if (!this.active && !this.serverAuth) this.setStatus(t("mp_conn_fail") + (e?.message || e)); }
    });

    try { await Net.join(code); } catch (e) {
      if (session !== this._sessionSeq) return;
      Net.disconnect(); this.setStatus(t("mp_conn_fail") + (e?.message || e));
    }
  },

  showRoomCode(code) {
    const el = document.getElementById("mp-room-code-display"); if (el) el.textContent = code;
    const box = document.getElementById("mp-room-code-box"); if (box) box.classList.remove("hidden");
    this._syncLobbyActions(); // start = host only, leave = everyone
  },

  setStatus(msg) { const el = document.getElementById("mp-status"); if (el) el.textContent = msg; },

  hostHandleMessage(data, conn) {
    if (!data || typeof data !== "object") return;

    if (data.type === "join") {
      const id = conn.peer;
      if (this.players[id] && !this.players[id].bot) {
        // Duplicate join (retry/ack watchdog): resend snapshot only.
        // Never reset HP/K-D/team/position (was a full heal exploit).
        const existing = this.players[id];
        Net.sendTo(conn, { type: "welcome", yourId: id, yourTeam: existing.team, proto: 2, botsEnabled: this.botsEnabled, aiCount: this.aiCount, mode: this.mode, afkDisabled: this.afkDisabled, allowGod: this.allowGod, mapId: this.mapId });
        if (this.active) {
          const teams = {}; const playerList = [];
          Object.entries(this.players).forEach(([pid, pl]) => {
            teams[pid] = pl.team;
            playerList.push({ id: pid, x: pl.x, y: pl.y, hp: pl.hp, maxHp: pl.maxHp, shield: pl.shield, skin: pl.skin, cons: pl.cons, ready: !!pl.ready, team: pl.team, name: pl.name, bot: !!pl.bot, afk: !!pl.afk, god: !!pl.god, kills: pl.kills || 0, deaths: pl.deaths || 0 });
          });
          Net.sendTo(conn, { type: "start", seq: this._startSeq, obstacles: this.obstacles, players: playerList, teams, scores: this.scores, matchStart: this.matchStart, matchEnd: this.matchEnd, remainMs: Math.max(0, this.matchEnd - Date.now()), mode: this.mode, afkDisabled: this.afkDisabled, allowGod: this.allowGod, mapId: this.mapId });
        } else this.broadcastLobbyState();
        return;
      }
      if (this.active) {
        // Join directly if there is room; replace an AI bot only when
        // the match is full (cap), keeping team sizes balanced.
        const total = Object.keys(this.players).length;
        let team = null, spawnX = MAP_SIZE / 2, spawnY = MAP_SIZE / 2, spawnAngle = 0;
        if (total < MP_CONFIG.MAX_PLAYERS) {
          const redCount = Object.values(this.players).filter(p => p.team === "red").length;
          const blueCount = total - redCount;
          team = blueCount < redCount ? "blue" : "red";
          if (team === "red" && redCount >= MP_CONFIG.TEAM_MAX) team = "blue";
          if (team === "blue" && blueCount >= MP_CONFIG.TEAM_MAX) team = "red";
          spawnX = team === "red" ? 400 : MAP_SIZE - 400;
          spawnAngle = team === "red" ? 0 : Math.PI;
        } else {
          const botEntry = Object.entries(this.players).find(([, p]) => p.bot);
          if (!botEntry) {
            Net.sendTo(conn, { type: "error", msgKey: "mp_in_match", msg: t("mp_in_match") });
            setTimeout(() => { try { conn.close(); } catch (e) {} }, 300);
            return;
          }
          const [botId, bot] = botEntry;
          team = bot.team; spawnX = bot.x; spawnY = bot.y; spawnAngle = bot.angle || 0;
          delete this.players[botId];
          if (this._respawnTimers[botId]) { clearTimeout(this._respawnTimers[botId]); delete this._respawnTimers[botId]; }
        }
        this.players[id] = this._initCombat({
          x: spawnX, y: spawnY, hp: MP_CONFIG.PLAYER_HP, team, angle: spawnAngle,
          skin: data.skin, cons: data.cons, ready: false, kills: 0, deaths: 0,
          alive: true, name: String(data.name || "Player").slice(0, 12), lastUpdate: performance.now()
        });
        this.players[id].hp = this.players[id].maxHp;
        Net.sendTo(conn, { type: "welcome", yourId: id, yourTeam: team, proto: 2, botsEnabled: this.botsEnabled, aiCount: this.aiCount, mode: this.mode, afkDisabled: this.afkDisabled, allowGod: this.allowGod, mapId: this.mapId });
        const teams = {}; const playerList = [];
        Object.entries(this.players).forEach(([pid, p]) => {
          teams[pid] = p.team;
          playerList.push({ id: pid, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, shield: p.shield, skin: p.skin, cons: p.cons, ready: !!p.ready, team: p.team, name: p.name, bot: !!p.bot, afk: !!p.afk, god: !!p.god, kills: p.kills || 0, deaths: p.deaths || 0 });
        });
        Net.sendTo(conn, { type: "start", seq: this._startSeq, obstacles: this.obstacles, players: playerList, teams, scores: this.scores, matchStart: this.matchStart, matchEnd: this.matchEnd, remainMs: Math.max(0, this.matchEnd - Date.now()) });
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

      this.players[id] = this._initCombat({ x: MAP_SIZE / 2 + (Math.random() - 0.5) * 400, y: MAP_SIZE / 2 + (Math.random() - 0.5) * 400, hp: MP_CONFIG.PLAYER_HP, team, angle: 0, skin: data.skin, cons: data.cons, ready: false, alive: true, name: String(data.name || "Player").slice(0, 12), lastUpdate: performance.now() });
      this.players[id].hp = this.players[id].maxHp;
      Net.sendTo(conn, { type: "welcome", yourId: id, yourTeam: team, proto: 2, botsEnabled: this.botsEnabled, aiCount: this.aiCount, mode: this.mode, afkDisabled: this.afkDisabled, allowGod: this.allowGod, mapId: this.mapId });
      this.broadcastLobbyState(); this.renderLobbyPlayers();
    } else if (data.type === "loadout") {
      const p = this.players[conn.peer];
      if (p && !p.bot && !this.active) {
        const nextSkin = typeof HULL_SKINS !== "undefined" &&
          HULL_SKINS.some(h => h.id === data.skin) ? data.skin : "vanguard";
        const nextCons = typeof ConstellationSys !== "undefined"
          ? ConstellationSys.clampLevel(data.cons) : 0;
        if (nextSkin !== p.skin || nextCons !== (p.cons || 0)) p.ready = false;
        this._applyLoadout(p, data.skin, data.cons);
        p.hp = p.maxHp; p.shield = p.maxShield;
        this.broadcastLobbyState(); this.renderLobbyPlayers();
      }
    } else if (data.type === "ready") {
      const p = this.players[conn.peer];
      if (p && !p.bot && !this.active && this.phase === "lobby") {
        p.ready = !!data.on;
        this.broadcastLobbyState(); this.renderLobbyPlayers();
      }
    } else if (data.type === "skill") {
      if (this.active && ["parry", "nova", "warp"].includes(data.skill)) {
        this.hostApplySkill(conn.peer, data.skill, Number(data.angle), { x: Number(data.tx), y: Number(data.ty) });
      }
    } else if (data.type === "afk") {
      const p = this.players[conn.peer];
      if (p) {
        const next = this.afkDisabled ? false : !!data.on;
        if (p.afk !== next) { p.afk = next; this._scheduleLobbySync(); }
      }
    } else if (data.type === "god") {
      const p = this.players[conn.peer];
      if (p) {
        // Client GOD flags are self-reported: host opt-in, or a
        // solo human vs AI room (uifix22, mirrors server gate).
        const humans = Object.values(this.players).filter(p => p && !p.bot && p.connected !== false);
        const godOk = this.allowGod || humans.length <= 1;
        const inv = godOk && !!data.inv;
        const ohk = godOk && !!data.ohk;
        const cd = godOk && !!data.cd;
        if (p.godInv !== inv || p.godOhk !== ohk || p.godCd !== cd) {
          p.godInv = inv; p.godOhk = ohk; p.godCd = cd;
          p.god = inv || ohk || cd;
          this._scheduleLobbySync();
        }
      }
    } else if (data.type === "input") {
      // PeerJS fallback host only (server mode never reaches here).
      const p = this.players[conn.peer];
      if (p && this.active && p.alive && !p.afk) {
        const angle = Number(data.angle);
        if (!Number.isFinite(angle)) return;
        const now = performance.now();
        const speedPx = MP_CONFIG.PLAYER_SPEED * 60 * (p.fx?.speedMult || 1) *
          (now < (p.slowUntil || 0) ? 0.55 : 1);
        const mx = Number(data.mx), my = Number(data.my);
        if (Number.isFinite(mx) && Number.isFinite(my)) {
          // Input intent: integrate velocity over real elapsed
          // time (capped), vector clamped to unit magnitude.
          const elapsed = Math.min(0.1, Math.max(0, (now - (p.lastUpdate || now)) / 1000));
          const len = Math.hypot(mx, my), cl = len > 1 ? 1 / len : 1;
          p.x += mx * cl * speedPx * elapsed;
          p.y += my * cl * speedPx * elapsed;
        } else {
          // Legacy x/y clients: movement-budget reconciliation.
          const x = Number(data.x), y = Number(data.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          const elapsed = Math.min(0.25, Math.max(0, (now - (p.lastUpdate || now)) / 1000));
          p._moveBudget = Math.min(speedPx * 0.25,
            (p._moveBudget ?? speedPx * 0.1) + speedPx * elapsed * 1.15);
          const dx = x - p.x, dy = y - p.y;
          const dist = Math.hypot(dx, dy);
          const allowed = Math.min(dist, p._moveBudget);
          p._moveBudget -= allowed;
          const scale = dist > 0 ? allowed / dist : 1;
          p.x += dx * scale;
          p.y += dy * scale;
        }
        p.x = Math.max(0, Math.min(MAP_SIZE, p.x));
        p.y = Math.max(0, Math.min(MAP_SIZE, p.y));
        this.resolveCollision(p, MP_CONFIG.PLAYER_RADIUS);
        p.x = Math.max(0, Math.min(MAP_SIZE, p.x));
        p.y = Math.max(0, Math.min(MAP_SIZE, p.y));
        p.angle = angle; p.lastUpdate = now;
        const cooldownMs = MP_CONFIG.FIRE_DELAY * (1000 / 60) * (p.fx?.fireDelayMult || 1);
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
    if (this.serverAuth) return; // DO broadcasts lobby; owner never does
    const list = Object.entries(this.players).map(([id, p]) => ({ id, name: p.name, team: p.team, hp: p.hp, maxHp: p.maxHp, skin: p.skin, cons: p.cons, ready: !!p.ready, bot: !!p.bot, afk: !!p.afk, god: !!p.god }));
    const rs = this._readySummary();
    Net.broadcast({ type: "lobby", phase: this.phase, players: list, scores: this.scores,
      readyCount: rs.ready, readyTotal: rs.total, allReady: rs.allReady,
      botsEnabled: this.botsEnabled, aiCount: this.aiCount, mode: this.mode, afkDisabled: this.afkDisabled, allowGod: this.allowGod, mapId: this.mapId });
  },

  clientHandleMessage(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    try {
    if (data.type === "welcome") {
      this._joinRejected = false;
      this._welcomed = true;
      if (this._reconnectAckTimer) { clearTimeout(this._reconnectAckTimer); this._reconnectAckTimer = null; }
      this._suppressDropOnce = false; // welcome proves suppressed close moot
      if (this._reconnecting) {
        this._reconnecting = false;
        this.setStatus(t("mp_reconnected"));
        if (this.active) this.clientSendInput();
      }
      if (data.auth === 2) this.serverAuth = true;
      if (this._safeId(data.yourId)) this.myId = data.yourId;
      this.myTeam = data.yourTeam === "red" ? "red" : "blue";
      this._applySettings(data);
      if (["lobby", "active", "finished"].includes(data.phase)) this.phase = data.phase;
      if (typeof data.resumeToken === "string" && data.resumeToken)
        this._storeResume(Net.roomCode, data.resumeToken);
      if (data.ownerId) this._applyOwner(data.ownerId);
      else if (this.serverAuth && Net.ownerId) this._applyOwner(Net.ownerId);
      if (!this.serverAuth && data.proto !== 2) this.setStatus(t("mp_update_needed"));
      else if (!this.active) this.setStatus(t("mp_ready") + " · " + t(this.myTeam === "red" ? "mp_team_red" : "mp_team_blue"));
      this.syncGod(); // lobby GOD badge sync (owner/server gates by allowGod)
      this.renderLobbyPlayers();
    } else if (data.type === "lobby") {
      if (data.auth === 2) this.serverAuth = true;
      this._applySettings(data);
      if (["lobby", "active", "finished"].includes(data.phase)) {
        this.phase = data.phase;
        if (this.phase === "lobby") this.finished = false;
      } else if (!this.active) this.phase = "lobby";
      if (data.ownerId) this._applyOwner(data.ownerId);
      if (this.active) {
        // Mid-match lobby (owner transfer / disconnect grace):
        // sync flags only — state snapshots own positions/HP.
        (Array.isArray(data.players) ? data.players : []).forEach(sp => {
          const p = sp && this.players[sp.id];
          if (p) { p.connected = sp.connected !== false; p.owner = !!sp.owner || sp.id === this.ownerId;
            if (sp.ready !== undefined) p.ready = sp.bot ? true : !!sp.ready; }
        });
        return;
      }
      const map = {};
      this._sanitizePlayerList(data.players).forEach(sp => {
        const old = this.players[sp.id] || {};
        map[sp.id] = this._initCombat({ x: old.x ?? sp.x, y: old.y ?? sp.y, hp: sp.hp, team: sp.team, angle: old.angle || 0, skin: sp.skin, cons: sp.cons, ready: sp.ready, alive: true, name: sp.name, bot: sp.bot, afk: sp.afk, lastUpdate: performance.now() });
        map[sp.id].god = sp.god;
        map[sp.id].ready = sp.ready;
        map[sp.id].owner = sp.owner || sp.id === this.ownerId;
        map[sp.id].connected = sp.connected;
      });
      this.players = map;
      this.scores = this._sanitizeScores(data.scores);
      this.renderLobbyPlayers();
    } else if (data.type === "start") {
      if (data.auth === 2) this.serverAuth = true;
      // Resends ignored mid-match — except after a reconnect, where
      // the resent start is our resync snapshot.
      if (this.active && Number(data.matchStart) === this.matchStart && !this._needsResync) return;
      this._needsResync = false;
      this._applySettings(data);
      if (data.ownerId) this._applyOwner(data.ownerId);
      this.obstacles = (Array.isArray(data.obstacles) ? data.obstacles.slice(0, 80) : [])
        .filter(o => o && typeof o === "object")
        .map(o => ({ x: this._num(o.x, 0, 0, MAP_SIZE), y: this._num(o.y, 0, 0, MAP_SIZE),
                     r: this._num(o.r, 40, 5, 300) }));
      this.players = {};
      this._sanitizePlayerList(data.players).forEach(sp => {
        this.players[sp.id] = this._initCombat({ x: sp.x, y: sp.y, hp: sp.hp, team: sp.team, angle: 0, skin: sp.skin, cons: sp.cons, ready: sp.ready, alive: true, name: sp.name, bot: sp.bot, afk: sp.afk, kills: sp.kills, deaths: sp.deaths, lastUpdate: performance.now() });
        this.players[sp.id].shield = sp.shield;
        this.players[sp.id].god = sp.god;
        this.players[sp.id].ready = sp.ready;
        this.players[sp.id].owner = sp.owner || sp.id === this.ownerId;
        this.players[sp.id].connected = sp.connected;
      });
      const teamFromMsg = data.teams && typeof data.teams === "object" ? data.teams[this.myId] : null;
      this.myTeam = (teamFromMsg === "red" || teamFromMsg === "blue") ? teamFromMsg
        : (this.players[this.myId]?.team || "blue");
      this.scores = this._sanitizeScores(data.scores);
      this.finished = false;
      this.bullets = []; this.enemies = [];
      this.matchStart = Number.isFinite(Number(data.matchStart)) ? Number(data.matchStart) : Date.now();
      // Host clock is authoritative: remainMs beats wall-clock skew.
      this.matchEnd = Number.isFinite(data.remainMs)
        ? Date.now() + Math.max(0, Math.min(MP_CONFIG.MATCH_DURATION, data.remainMs))
        : (Number(data.matchEnd) || (this.matchStart + MP_CONFIG.MATCH_DURATION));
      this._decodeMechEv(data);
      this.beginMatch();
    } else if (data.type === "state") {
      // Late authoritative finished state may correct a local
      // fallback settlement; other stale packets are ignored.
      if (!this.active && !(data.finished && this.phase === "finished")) return;
      if (data.auth === 2) this.serverAuth = true;
      this._needsResync = false;
      const tickNum = Number(data.tick);
      if (Number.isFinite(tickNum)) {
        if (this._serverTick !== null && tickNum < this._serverTick && !data.finished) return; // stale
        this._serverTick = tickNum;
      }
      if (data.ownerId && data.ownerId !== this.ownerId) this._applyOwner(data.ownerId);
      this._lastStateAt = performance.now();
      if (window.NeonQualityPack) NeonQualityPack.recordSnapshot(this._lastStateAt);
      this._decodeMechEv(data);
      const seen = new Set();
      const sanitizedPlayers = this._decodeStatePlayers(data.players);
      sanitizedPlayers.forEach(upd => {
        seen.add(upd.id);
        let pl = this.players[upd.id];
        if (!pl) {
          pl = this._initCombat({ x: upd.x, y: upd.y, hp: upd.hp, team: upd.team, angle: upd.angle, skin: upd.skin, cons: upd.cons, ready: upd.ready, alive: upd.alive, name: upd.name, bot: upd.bot, afk: upd.afk, lastUpdate: performance.now() });
          pl.god = upd.god; pl.owner = upd.owner; pl.connected = upd.connected;
          this.players[upd.id] = pl;
          return;
        }
        const wasAlive = pl.alive;
        pl.team = upd.team;
        pl.name = upd.name;
        pl.bot = upd.bot; pl.afk = upd.afk; pl.god = upd.god;
        pl.owner = upd.owner || upd.id === this.ownerId; pl.connected = upd.connected;
        pl.kills = upd.kills; pl.deaths = upd.deaths;
        pl.ready = upd.ready;
        if (upd.skin !== pl.skin || upd.cons !== pl.cons)
          this._applyLoadout(pl, upd.skin, upd.cons);
        pl.maxHp = upd.maxHp;
        pl.shield = upd.shield;
        pl.parryUntil = upd.parry ? performance.now() + 220 : 0;
        if (upd.cd) {
          const nowMs = performance.now();
          pl.parryCdUntil = nowMs + upd.cd.parry;
          pl.novaCdUntil = nowMs + upd.cd.nova;
          pl.warpCdUntil = nowMs + upd.cd.warp;
        }
        if (upd.id === this.myId) {
          pl.hp = upd.hp;
          pl.alive = upd.alive;
          pl.slowUntil = performance.now() + upd.slowMs; // slow debuff sync
          // Own prediction (stepLocal) + reconciliation: soft-pull
          // toward server pos; snap only on respawn/death/AFK or
          // >180px error (warp/teleport must never rubber-band).
          const err = Math.hypot(pl.x - upd.x, pl.y - upd.y);
          if ((!wasAlive && upd.alive) || !pl.alive || pl.afk || err > 180) {
            pl.x = upd.x; pl.y = upd.y;
            if (!pl.alive || pl.afk) pl.angle = upd.angle;
          } else {
            // Time-constant reconciliation (~250ms), independent of
            // snapshot rate: alpha was 0.18/frame at 20Hz.
            const nowMs = performance.now();
            const dtMs = Math.min(100, Math.max(0, nowMs - (this._lastReconcileAt || nowMs)));
            this._lastReconcileAt = nowMs;
            const tau = err > 60 ? 110 : err > 24 ? 170 : 250;
            const alpha = 1 - Math.exp(-dtMs / tau);
            pl.x += (upd.x - pl.x) * alpha;
            pl.y += (upd.y - pl.y) * alpha;
          }
        } else {
          // Remote position/angle come from the interpolation
          // buffer (_applyInterpolation, ~60ms behind) in stepLocal.
          if (!wasAlive && upd.alive) { pl.x = upd.x; pl.y = upd.y; }
          pl.hp = upd.hp; pl.alive = upd.alive; pl.angle = upd.angle;
        }
        pl.lastUpdate = performance.now();
      });
      Object.keys(this.players).forEach(id => { if (!seen.has(id)) delete this.players[id]; });
      const snapBullets = this._decodeStateBullets(data.bullets, sanitizedPlayers);
      const snapEnemies = this._decodeStateEnemies(data.enemies);
      this._pushSnapshot(sanitizedPlayers, snapBullets, snapEnemies, this._serverTick);
      // Interpolation runs in stepLocal (render loop), not per
      // snapshot: at 60Hz that would double the array churn.
      (Array.isArray(data.fx) ? data.fx.slice(0, 40) : []).forEach(fx => {
        const f = Array.isArray(fx)
          ? { k: fx[0], x: fx[1], y: fx[2], team: fx[3], id: fx[4] }
          : fx;
        if (!f || typeof f !== "object") return;
        const fxOwnerId = this._safeId(f.id) ? f.id : "";
        this._fxRender.push({ k: String(f.k || "").slice(0, 16),
          x: this._num(f.x, 0, 0, MAP_SIZE), y: this._num(f.y, 0, 0, MAP_SIZE),
          team: f.team === "red" ? "red" : "blue", id: fxOwnerId,
          skin: this.players[fxOwnerId]?.skin || "", at: performance.now() });
      });
      if (this._fxRender.length > 40) this._fxRender.splice(0, this._fxRender.length - 40);
      this.scores = this._sanitizeScores(data.scores);
      if (Number.isFinite(data.remainMs) && !data.finished) {
        this.matchEnd = Date.now() + Math.max(0, Math.min(MP_CONFIG.MATCH_DURATION, data.remainMs));
      }
      if (data.finished && !this.finished) {
        const result = (data.result && typeof data.result === "object" && Array.isArray(data.result.players))
          ? { winner: ["red", "blue", "draw"].includes(data.result.winner) ? data.result.winner : "draw",
              scores: this._sanitizeScores(data.result.scores),
              mvpId: this._safeId(data.result.mvpId) ? data.result.mvpId : null,
              players: data.result.players.slice(0, MP_CONFIG.MAX_PLAYERS)
                .map(pl => this._sanitizePlayerEntry(pl)).filter(Boolean) }
          : null;
        this.endMatch(result?.winner, result);
      }
      this.updateMPHud();
    } else if (data.type === "error") {
      const codeKey = { "room-full": "mp_room_full", "in-match": "mp_in_match",
        "room-not-found": "net_room_not_found", "not-owner": "mp_not_owner",
        "not-ready": "mp_not_ready_error", "wrong-phase": "mp_rematch_first",
        "server-unavailable": "net_server_unavailable" }[data.code];
      this.setStatus(typeof data.msgKey === "string" ? t(data.msgKey)
        : codeKey ? t(codeKey) : t("mp_error_generic"));
      if (this._reconnecting && !this._welcomed) {
        // Re-join rejected: stop reconnect machinery, fail visibly.
        this._reconnecting = false;
        if (this._reconnectAckTimer) { clearTimeout(this._reconnectAckTimer); this._reconnectAckTimer = null; }
        this._suppressDropOnce = false;
        this.active = false;
        document.getElementById("mp-hud")?.classList.add("hidden");
        document.getElementById("mp-lobby-overlay")?.classList.remove("hidden");
        const rs = this._sessionSeq;
        setTimeout(() => { if (rs === this._sessionSeq && !this._welcomed) this.exitLobby(); }, 1500);
        return;
      }
      if (this._welcomed || this.active) {
        // In-room error (e.g. rejected start/settings): stay put.
        this.renderLobbyPlayers();
        return;
      }
      this._joinRejected = true;
      this._reconnecting = false;
      if (this._reconnectAckTimer) { clearTimeout(this._reconnectAckTimer); this._reconnectAckTimer = null; }
      const session = this._sessionSeq;
      document.getElementById("mp-mode-select")?.classList.remove("hidden");
      document.getElementById("mp-join-form")?.classList.add("hidden");
      // Rejected join: leave the room for real (frees server slot).
      // Session-bound: a stale timer must not kill a newer session.
      setTimeout(() => {
        if (session === this._sessionSeq && this._joinRejected && !this.active) Net.disconnect();
      }, 300);
    }
    } catch (e) { console.warn("[MP] client message dropped:", e); }
  },

  _decodeMechEv(data) {
    if (typeof data.mapId === "string") this._setMapId(data.mapId, false);
    if (Number.isFinite(data.mech)) {
      const tiers = []; let v = Math.floor(data.mech);
      const n = (typeof MAPS !== "undefined" && MAPS[this.mapId]?.barrels?.length) || 16;
      for (let i = 0; i < n; i++) { const t = v % 4; v = Math.floor(v / 4);
        tiers.push(t === 0 ? 3 : t === 3 ? 0 : t === 2 ? 1 : 2); }
      this.barrelTiers = tiers;
    }
    if (data.ev === null) this.event = null;
    else if (Array.isArray(data.ev)) {
      const types = ["meteor", "blackhole", "coin2x", "chest", "elite", "poison"];
      const [code, x, y, remainMs, aux] = data.ev;
      this.event = { type: types[code] || "meteor", code,
        x: this._num(x, 0, 0, MAP_SIZE), y: this._num(y, 0, 0, MAP_SIZE),
        remainMs: Math.max(0, Number(remainMs) || 0),
        remainingSec: Math.max(0, (Number(remainMs) || 0) / 1000),
        r: code === 1 ? (Number(aux) || 520) : code === 5 ? (Number(aux) || 1500) : 120,
        radius: code === 5 ? (Number(aux) || 1500) : undefined,
        pullRadius: code === 1 ? (Number(aux) || 520) : undefined,
        targets: (code === 0 && Array.isArray(aux)) ? aux.slice(0, 24).map(a =>
          Array.isArray(a) ? { x: this._num(a[0],0,0,MAP_SIZE), y: this._num(a[1],0,0,MAP_SIZE),
            etaSec: Math.max(0,(Number(a[2])||0)/1000), r: 90 } : null).filter(Boolean) : undefined };
    }
  },

  spawnBulletFor(ownerId, p) {
    const ang = p.angle || 0;
    const fx = p.fx || {};
    p.shotCount = (p.shotCount || 0) + 1;
    let dmgMult = fx.dmgMult || 1;
    if (fx.shieldDmg > 1 && p.shield > 0) dmgMult *= fx.shieldDmg;
    if (fx.afterWarpDmg > 1 && performance.now() < (p.afterWarpUntil || 0)) dmgMult *= fx.afterWarpDmg;
    const idn = planeBulletIdentity(p.skin);
    p.bulletSeq = (p.bulletSeq || 0) + 1;
    this.bullets.push(BulletSys.init({
      x: p.x + Math.cos(ang) * 20,
      y: p.y + Math.sin(ang) * 20,
      vx: Math.cos(ang) * MP_CONFIG.BULLET_SPEED * idn.speed,
      vy: Math.sin(ang) * MP_CONFIG.BULLET_SPEED * idn.speed,
      baseAngle: ang, speed: MP_CONFIG.BULLET_SPEED * idn.speed, skinId: p.skin,
      ownerId, kind: "main",
      team: p.team,
      r: MP_CONFIG.BULLET_RADIUS + 3, // unified MP hitbox r8; visual from identity
      alive: true,
      dmg: MP_CONFIG.BULLET_DMG * Math.min(1.6, dmgMult) * idn.dmg,
      dmgMult: dmgMult * idn.dmg,
      pierce: 1 + (fx.pierceAdd || 0), pierce0: 1 + (fx.pierceAdd || 0),
      ricochet: fx.ricochetAdd || 0,
      homing: fx.homing || 0, splitChance: fx.splitChance || 0,
      chainChance: fx.chainChance || 0, critAdd: fx.critAdd || 0,
      critMult: 2.2 + (fx.critMultAdd || 0), critBoom: fx.critBoom || 0,
      execute: !!fx.execute, lifestealHit: fx.lifestealHit || 0,
      slowOnHit: !!fx.slowOnHit,
      forceCrit: !!(fx.critEvery5 && p.shotCount % 5 === 0),
      _hitIds: []
    }, { identity: idn, seq: p.bulletSeq }));
    // Gold C2/C4 drone wingmen: extra synced shots from orbit points.
    if ((fx.droneAdd || 0) > 0 && p.shotCount % 3 === 0) {
      for (let d = 0; d < fx.droneAdd; d++) {
        const da = performance.now() / 500 + d * Math.PI;
        this.bullets.push(BulletSys.init({
          x: p.x + Math.cos(da) * 45, y: p.y + Math.sin(da) * 45,
          vx: Math.cos(ang) * MP_CONFIG.BULLET_SPEED, vy: Math.sin(ang) * MP_CONFIG.BULLET_SPEED,
          baseAngle: ang, speed: MP_CONFIG.BULLET_SPEED, skinId: p.skin, ttl: 100,
          ownerId, kind: "drone", team: p.team, r: MP_CONFIG.BULLET_RADIUS + 3, alive: true,
          dmg: MP_CONFIG.BULLET_DMG * 0.4 * Math.min(1.6, dmgMult),
          dmgMult: dmgMult * idn.dmg,
          pierce: 1, ricochet: 0, homing: 0, splitChance: 0, chainChance: 0,
          critAdd: 0, critMult: 2, critBoom: 0, execute: false, lifestealHit: 0,
          slowOnHit: false, forceCrit: false, _hitIds: []
        }, { identity: idn, straight: true }));
      }
    }
  },

  // Shared on-hit constellation effects for MP bullets (host only).
  _mpBulletHitFx(b, target, isPlayerTarget) {
    const owner = this.players[b.ownerId];
    const isCrit = b.forceCrit || Math.random() < (0.05 + (b.critAdd || 0));
    let dmg = (b.dmg || MP_CONFIG.BULLET_DMG) * (isCrit ? (b.critMult || 2.2) : 1);
    const tMax = isPlayerTarget ? (target.maxHp || MP_CONFIG.PLAYER_HP) : (target.maxHp || 50);
    if (b.execute && target.hp < tMax * 0.3) dmg *= 1.5;
    if (owner?.godOhk) dmg = isPlayerTarget ? 100 : 9999;
    if (b.slowOnHit) target.slowUntil = performance.now() + 1600;
    if (owner && b.lifestealHit > 0 && owner.alive) {
      owner.hp = Math.min(owner.maxHp, owner.hp + dmg * b.lifestealHit);
    }
    if (isCrit && b.critBoom > 0) {
      const boom = MP_CONFIG.BULLET_DMG * (b.critBoom / 40);
      Object.entries(this.players).forEach(([oid, o]) => {
        if (!o.alive || o.team === b.team || o === target) return;
        if (Math.hypot(o.x - target.x, o.y - target.y) <= 130) this.damagePlayer(oid, boom, b.ownerId);
      });
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (e === target) continue;
        if (Math.hypot(e.x - target.x, e.y - target.y) <= 130) {
          e.hp -= boom;
          if (e.hp <= 0) { this._creditKill(b.team, b.ownerId); this.enemies.splice(j, 1); }
        }
      }
      this._addFx("nova", target.x, target.y, b.team, b.ownerId);
    }
    if (b.chainChance > 0 && Math.random() < b.chainChance) {
      let best = null, bestD = 320;
      Object.entries(this.players).forEach(([oid, o]) => {
        if (!o.alive || o.team === b.team || o === target) return;
        const d = Math.hypot(o.x - target.x, o.y - target.y);
        if (d < bestD) { bestD = d; best = { id: oid, o }; }
      });
      if (best) {
        this._addFx("perfect", best.o.x, best.o.y, b.team, b.ownerId);
        this.damagePlayer(best.id, dmg * 0.55, b.ownerId);
      }
    }
    if (b.splitChance > 0 && !b._splitGen && Math.random() < b.splitChance) {
      const base = Math.atan2(b.vy, b.vx);
      [-0.45, 0.45].forEach(off => {
        const a = base + off;
        const ownerSkin = this.players[b.ownerId]?.skin || b.skinId;
        const sidn = planeBulletIdentity(ownerSkin);
        this.bullets.push(BulletSys.init({ ...b, kind: "split", x: target.x, y: target.y,
          vx: Math.cos(a) * MP_CONFIG.BULLET_SPEED, vy: Math.sin(a) * MP_CONFIG.BULLET_SPEED,
          baseAngle: a, speed: MP_CONFIG.BULLET_SPEED, skinId: ownerSkin,
          dmg: (b.dmg || MP_CONFIG.BULLET_DMG) * 0.55, pierce: 1, pierce0: 1, ricochet: 0,
          splitChance: 0, _splitGen: 1, _hitIds: [], _cancelDead: false },
          { identity: sidn, straight: true }));
      });
    }
    return dmg;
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
    const humans = Object.values(this.players).filter(p => !p.bot);
    const target = this._aiTargetCount(humans.length);
    if (target <= 0) { this.botsEnabled = this.aiCount !== 0; return; }
    const used = new Set(Object.values(this.players).map(p => p.name));
    for (let i = 0; i < target; i++) {
      const redCount = Object.values(this.players).filter(p => p.team === "red").length;
      const blueCount = Object.values(this.players).filter(p => p.team === "blue").length;
      let team = blueCount < redCount ? "blue" : "red";
      if (team === "red" && redCount >= MP_CONFIG.TEAM_MAX) team = "blue";
      if (team === "blue" && blueCount >= MP_CONFIG.TEAM_MAX) team = "red";
      if ((team === "red" ? redCount : blueCount) >= MP_CONFIG.TEAM_MAX) break;
      let name = this.BOT_NAMES[Math.floor(Math.random() * this.BOT_NAMES.length)];
      let guard = 0;
      while (used.has(name + " [AI]") && guard++ < 20) name = this.BOT_NAMES[Math.floor(Math.random() * this.BOT_NAMES.length)];
      const label = name + " [AI]";
      used.add(label);
      const id = "bot-" + (++this._botSeq) + "-" + Math.random().toString(36).slice(2, 7);
      const botSkin = typeof HULL_SKINS !== "undefined"
        ? HULL_SKINS[Math.floor(Math.random() * HULL_SKINS.length)].id : "vanguard";
      this.players[id] = this._initCombat({
        x: MAP_SIZE / 2, y: MAP_SIZE / 2, hp: MP_CONFIG.PLAYER_HP, team,
        skin: botSkin, cons: Math.floor(Math.random() * 3),
        ready: true,
        angle: team === "red" ? 0 : Math.PI, alive: true, name: label, bot: true,
        lastUpdate: performance.now()
      });
      this.players[id].hp = this.players[id].maxHp;
    }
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
      const spd = MP_CONFIG.PLAYER_SPEED * 60 * dt * (p.bot ? 0.92 : 1) * (p.fx?.speedMult || 1) * (now < (p.slowUntil || 0) ? 0.55 : 1);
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
      const fireCd = MP_CONFIG.FIRE_DELAY * (1000 / 60) * (p.bot ? 1.45 : 1.05) * (p.fx?.fireDelayMult || 1);
      if (dist < 680 && now >= (p._fireReadyAt || 0)) {
        this.spawnBulletFor(id, p);
        p._fireReadyAt = now + fireCd;
      }
      // Skills, used sensibly not spammed.
      const incoming = this.bullets.some(b => b.team !== p.team &&
        Math.hypot(b.x - p.x, b.y - p.y) < 150 &&
        (b.vx * (p.x - b.x) + b.vy * (p.y - b.y)) > 0);
      // uifix23: brain skill cadence independent of GOD zero
      // cooldown (mirrors server/sim.js): godCd brain nova/parry/
      // warp every tick pinned every plane + flooded fx.
      if (incoming && now >= (p._brainParryAt || 0) &&
          (!p.bot || Math.random() < 0.6)) {
        p._brainParryAt = now + 500;
        this.hostApplySkill(id, "parry", p.angle);
      }
      const foesNear = Object.values(this.players).filter(o => o.alive && o.team !== p.team && Math.hypot(o.x - p.x, o.y - p.y) < 300).length
        + this.enemies.filter(e => Math.hypot(e.x - p.x, e.y - p.y) < 300).length;
      if (foesNear >= 2 && now >= (p._brainNovaAt || 0)) {
        p._brainNovaAt = now + 700;
        this.hostApplySkill(id, "nova", p.angle);
      }
      if (p.hp <= 30 && targetIsPlayer && dist < 380 &&
          now >= (p._brainWarpAt || 0)) {
        p._brainWarpAt = now + 1000;
        this.hostApplySkill(id, "warp", Math.atan2(p.y - ty, p.x - tx));
      }
    }
    p.lastUpdate = now;
  },

  hostStartMatch() {
    if (!this._simulates() || this.active) return; // server owner: requestStart()
    if (this.phase !== "lobby") { this._toast(t("mp_rematch_first"), "gold"); return; }
    if (Object.keys(this.players).length < 1) { this._toast(t("mp_need_player"), "red"); return; }
    if (!this._readySummary().allReady) {
      this._toast(t("mp_not_ready_error"), "gold");
      this.renderLobbyPlayers();
      return;
    }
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
      p.x = sx; p.y = sy; p.alive = true;
      p.angle = p.team === "red" ? 0 : Math.PI;
      const keepAfk = !!p.afk;
      this._initCombat(p); p.afk = keepAfk; p.kills = 0; p.deaths = 0;
      p.hp = p.maxHp; p.shield = p.maxShield;
      if (id === this.myId) { this._syncOwnGod(p); p.afk = !this.afkDisabled && typeof AfkSys !== "undefined" && !!AfkSys.autoBattle; }
      p.lastUpdate = performance.now();
      this.resolveCollision(p, MP_CONFIG.PLAYER_RADIUS);
      teams[id] = p.team; playerList.push({ id, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, shield: p.shield, skin: p.skin, cons: p.cons, ready: !!p.ready, team: p.team, name: p.name, bot: !!p.bot, afk: !!p.afk, god: !!p.god, kills: 0, deaths: 0 });
    });

    this._resetReadyAll(); // humans false, bots true
    this.matchStart = Date.now(); this.matchEnd = this.matchStart + MP_CONFIG.MATCH_DURATION;
    this.scores = { red: 0, blue: 0 }; this.finished = false; this.bullets = [];
    this.enemies = [];
    this._enemySpawnTimer = 0;
    this._coopBossDown = false;
    if (this.mode === "coopboss") {
      const n = Math.max(1, Object.keys(this.players).length);
      const hp = 6000 + 4000 * (n - 1);
      this.enemies.push({ id: Math.random(), x: MAP_SIZE / 2, y: MAP_SIZE / 2,
        hp, maxHp: hp, speed: 1.6, r: 64, elite: true, boss: true,
        type: "BOSS", _hitCooldown: 0 });
    }

    const startMsg = { type: "start", seq: ++this._startSeq, obstacles: this.obstacles, players: playerList, teams, scores: { red: 0, blue: 0 }, matchStart: this.matchStart, matchEnd: this.matchEnd, remainMs: MP_CONFIG.MATCH_DURATION, mode: this.mode, afkDisabled: this.afkDisabled, allowGod: this.allowGod, mapId: this.mapId };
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
    if (typeof DiySys !== "undefined") DiySys.closeForBattle();
    this.clearMatchTimers();
    this.resetInput();
    this.active = true;
    this.finished = false;
    this.phase = "active";
    this._resetReadyAll();
    document.getElementById("mp-lobby-overlay")?.classList.add("hidden");
    document.getElementById("mp-result-overlay")?.classList.add("hidden");
    // Start = straight into battle (no DEPLOY step): menu/lobby
    // auto-hide, MP HUD + controls live immediately.
    this._awaitingDeploy = false;
    document.getElementById("menu-overlay")?.classList.add("hidden");
    document.getElementById("deploy-hint")?.classList.add("hidden");
    document.getElementById("start-btn")?.classList.remove("deploy-pulse");
    document.getElementById("mp-hud")?.classList.remove("hidden");
    document.getElementById("hud")?.classList.add("hidden");
    document.getElementById("active-skills-hud")?.classList.remove("hidden");
    // uifix43: SP chaos heat HUD must not carry into MP.
    const _ch = document.getElementById("chaos-hud");
    if (_ch) _ch.style.display = "none";
    if (typeof DiySys !== "undefined") DiySys.applyLayout();
    document.body.classList.add("mp-active");
    this._fx = []; this._fxRender = [];
    this.syncGod();
    if (typeof AfkSys !== "undefined") this.setAfk(!this.afkDisabled && !!AfkSys.autoBattle);
    state = "PLAY"; syncBodyStateAttr();
    if (typeof OrientationMgr !== "undefined") OrientationMgr.apply({ toast: false });

    this._snapshots = [];
    this._serverTick = null;
    // uifix41: fresh 3s grace for first state of THIS match;
    // stale _lastStateAt from last match closed healthy rematch WS.
    this._lastStateAt = performance.now();
    this._telCounted = false;
    if (window.NeonQualityPack) NeonQualityPack.resetNet();
    // Server-auth: EVERYONE (owner included) sends input intent;
    // only the PeerJS fallback host runs the simulation tick.
    this._hostTick = 0;
    if (this._simulates()) this._startHostTickLoop();
    else this._startInputLoop();

    if (!this._visBound) {
      this._visBound = true;
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden || !this.active || this.finished) return;
        // Phone locked/backgrounded mid-match: hand over to AFK
        // instead of standing still as a free kill (unless disabled).
        if (!this.afkDisabled && typeof AfkSys !== "undefined" && !AfkSys.autoBattle)
          AfkSys.setAutoBattle(true);
        this.resetInput();
      });
    }
    this.bindInput(); this.updateMPHud(); this.loopStart = performance.now();
    this._lastStepAt = performance.now();
    this._fireReadyAt = 0;
  },

  _clearDeployGate() {
    this._awaitingDeploy = false;
    document.getElementById("deploy-hint")?.classList.add("hidden");
    document.getElementById("start-btn")?.classList.remove("deploy-pulse");
  },

  // Deadline schedulers: setInterval(16.67) drifts/coalesces on
  // phones; anchoring to an absolute deadline keeps 60Hz honest.
  _startHostTickLoop() {
    const stepMs = 1000 / MP_CONFIG.TICK_RATE;
    let deadline = performance.now() + stepMs;
    const loop = () => {
      if (!this.active || !this._simulates()) { this._tickTimer = null; return; }
      // uifix23: exception must never kill the tick loop.
      try { this.hostTick(); } catch (e) { this._tickErrors = (this._tickErrors || 0) + 1; }
      deadline += stepMs;
      const now = performance.now();
      if (deadline < now - 100) deadline = now + stepMs;
      this._tickTimer = setTimeout(loop, Math.max(0, deadline - now));
    };
    this._tickTimer = setTimeout(loop, stepMs);
  },
  _startInputLoop() {
    const stepMs = 1000 / MP_CONFIG.INPUT_RATE;
    this._inputDeadline = performance.now() + stepMs;
    const loop = () => {
      if (!this.active || this._simulates()) { this._inputTimer = null; return; }
      try { this.clientSendInput(); } catch (e) { this._tickErrors = (this._tickErrors || 0) + 1; }
      this._inputDeadline += stepMs;
      const now = performance.now();
      if (this._inputDeadline < now - 100) this._inputDeadline = now + stepMs;
      this._inputTimer = setTimeout(loop, Math.max(0, this._inputDeadline - now));
    };
    this._inputTimer = setTimeout(loop, stepMs);
  },
  // Immediate-on-change within the 60Hz budget: an input edge goes
  // out now instead of waiting for the next slot; deadline re-anchors.
  _inputChanged() {
    if (!this.active || this._simulates() || !this._inputTimer) return;
    const now = performance.now();
    if (now - (this._lastInputSentAt || 0) < 1000 / MP_CONFIG.INPUT_RATE - 0.5) return;
    clearTimeout(this._inputTimer);
    try { this.clientSendInput(); } catch (e) { this._tickErrors = (this._tickErrors || 0) + 1; }
    const stepMs = 1000 / MP_CONFIG.INPUT_RATE;
    this._inputDeadline = performance.now() + stepMs;
    const loop = () => {
      if (!this.active || this._simulates()) { this._inputTimer = null; return; }
      try { this.clientSendInput(); } catch (e) { this._tickErrors = (this._tickErrors || 0) + 1; }
      this._inputDeadline += stepMs;
      const t = performance.now();
      if (this._inputDeadline < t - 100) this._inputDeadline = t + stepMs;
      this._inputTimer = setTimeout(loop, Math.max(0, this._inputDeadline - t));
    };
    this._inputTimer = setTimeout(loop, stepMs);
  },

  hostTick() {
    if (!this.active || !this._simulates()) return;
    const now = Date.now();
    if (this.matchEnd && now >= this.matchEnd && !this.finished) {
      // 5:00 — freeze combat first so nothing in flight can count.
      this.finished = true;
      this.bullets = [];
      const result = this._buildResult();
      const matchStart = this.matchStart;
      this.broadcastState(result.winner, result);
      // Resend finished state: one lost packet must not strand a
      // client at 0:00 forever (clients dedupe via finished flag).
      [700, 2000].forEach(delay => setTimeout(() => {
        if (this.isHost && this.finished && this.matchStart === matchStart)
          this.broadcastState(result.winner, result);
      }, delay));
      this.endMatch(result.winner, result);
      return;
    }

    // Host god/AFK flags follow the local toggles live.
    const hostMe = this.players[this.myId];
    if (hostMe) {
      this._syncOwnGod(hostMe);
      hostMe.afk = !this.afkDisabled && typeof AfkSys !== "undefined" && !!AfkSys.autoBattle;
    }
    const dt = 1 / MP_CONFIG.TICK_RATE;
    const nowMs = performance.now();
    Object.entries(this.players).forEach(([id, p]) => {
      // uifix23: NaN position must not freeze every plane.
      if (!Number.isFinite(p.x)) p.x = MAP_SIZE / 2;
      if (!Number.isFinite(p.y)) p.y = MAP_SIZE / 2;
      if (!Number.isFinite(p.hp)) p.hp = p.maxHp || MP_CONFIG.PLAYER_HP;
      try { if (p.bot || p.afk) this._brainStep(id, p, dt, nowMs); }
      catch (e) { this._tickErrors = (this._tickErrors || 0) + 1; }
      if (!p.alive) return;
      const fx = p.fx || {};
      if (fx.regen > 0) p.hp = Math.min(p.maxHp, p.hp + fx.regen * dt);
      if (p.maxShield > 0 && p.shield < p.maxShield) {
        p.shield = Math.min(p.maxShield, p.shield + dt * 2.5 * (fx.shieldRegenMult || 1));
      }
      if (fx.periodic) {
        p.constTick = (p.constTick || 0) + 1;
        const period = 6 * MP_CONFIG.TICK_RATE; // void event horizon, seconds
        if (p.constTick >= period) {
          p.constTick = 0;
          if (fx.periodic === "void") {

            this._addFx("nova", p.x, p.y, p.team, id);
            Object.entries(this.players).forEach(([oid, o]) => {
              if (!o.alive || o.team === p.team) return;
              const d = Math.hypot(o.x - p.x, o.y - p.y);
              if (d <= 320 && d > 10) {
                o.x += ((p.x - o.x) / d) * 60; o.y += ((p.y - o.y) / d) * 60;
                o.slowUntil = nowMs + 2000;
                this.damagePlayer(oid, MP_CONFIG.BULLET_DMG * 1.2, id);
              }
            });
            for (let j = this.enemies.length - 1; j >= 0; j--) {
              const e = this.enemies[j];
              const d = Math.hypot(e.x - p.x, e.y - p.y);
              if (d <= 320) {
                if (d > 10) { e.x += ((p.x - e.x) / d) * 60; e.y += ((p.y - e.y) / d) * 60; }
                e.slowUntil = nowMs + 2000;
                e.hp -= MP_CONFIG.BULLET_DMG * 1.6;
                if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
              }
            }
          }
        }
      }
    });

    // Bullet phase order: move -> obstacle -> cancel -> hit.
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (!Array.isArray(b._hitIds)) b._hitIds = [];
      if (b.homing > 0) {
        let tgt = null, bestD = 620;
        Object.values(this.players).forEach(o => {
          if (!o.alive || o.team === b.team) return;
          const d = Math.hypot(o.x - b.x, o.y - b.y);
          if (d < bestD) { bestD = d; tgt = o; }
        });
        this.enemies.forEach(e => {
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (d < bestD) { bestD = d; tgt = e; }
        });
        if (tgt) {
          const cur = b.baseAngle ?? Math.atan2(b.vy, b.vx);
          let diff = Math.atan2(tgt.y - b.y, tgt.x - b.x) - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = b.homing * 20 * dt;
          BulletSys.reanchor(b, cur + Math.max(-maxTurn, Math.min(maxTurn, diff)), false);
        }
      }
      BulletSys.step(b);
      let dead = b.age > (b.ttl || 360) ||
        b.x < 0 || b.x > MAP_SIZE || b.y < 0 || b.y > MAP_SIZE;
      if (!dead) {
        for (const o of this.obstacles) {
          const dx = b.x - o.x, dy = b.y - o.y, rr = o.r + b.r;
          if (dx * dx + dy * dy < rr * rr) { dead = true; break; }
        }
      }
      if (dead) this.bullets.splice(i, 1);
    }
    {
      let clashFx = 0;
      BulletSys.cancel(
        this.bullets.filter(b => b.team === "red"),
        this.bullets.filter(b => b.team === "blue"),
        (x, y, a) => {
          if (++clashFx > 8) return;
          this._addFx("clash", x, y, a.team, a.ownerId);
        });
      if (clashFx) this.bullets = this.bullets.filter(b => !b._cancelDead);
    }
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      let hit = false;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (b._hitIds.includes(e)) continue;
        const edx = b.x - e.x, edy = b.y - e.y, err = e.r + b.r + 10;
        if (edx * edx + edy * edy < err * err) {
          b._hitIds.push(e);
          e.hp -= this._mpBulletHitFx(b, e, false);
          if (e.hp <= 0) {
            this._creditKill(b.team, b.ownerId); this.enemies.splice(j, 1);
            const owner = this.players[b.ownerId];
            if (owner?.fx?.lifestealKill > 0 && owner.alive) {
              owner.hp = Math.min(owner.maxHp, owner.hp + owner.fx.lifestealKill);
            }
          }
          if (b.ricochet > 0) {
            b.ricochet--;
            let next = null, bestD = 360;
            this.enemies.forEach(o2 => {
              if (b._hitIds.includes(o2)) return;
              const d = Math.hypot(o2.x - b.x, o2.y - b.y);
              if (d < bestD) { bestD = d; next = o2; }
            });
            if (next) BulletSys.reanchor(b, Math.atan2(next.y - b.y, next.x - b.x), true);
            else hit = true;
          } else if ((b.pierce = (b.pierce || 1) - 1) <= 0) hit = true;
          break;
        }
      }
      if (!hit) {
        for (const [id, p] of Object.entries(this.players)) {
          if (!p.alive || p.team === b.team || b._hitIds.includes(id)) continue;
          const pdx = b.x - p.x, pdy = b.y - p.y, prr = MP_CONFIG.PLAYER_RADIUS + b.r + 35;
          if (pdx * pdx + pdy * pdy < prr * prr) {
            b._hitIds.push(id);
            const nowMs2 = performance.now();
            const defended = nowMs2 < (p.parryUntil || 0) || nowMs2 < (p.dashUntil || 0) || p.godInv;
            const dmg = defended ? (b.dmg || MP_CONFIG.BULLET_DMG) : this._mpBulletHitFx(b, p, true);
            const res = this.damagePlayer(id, dmg, b.ownerId);
            if (res === "parried") {
              const a = Math.atan2(b.y - p.y, b.x - p.x);
              const ridn = planeBulletIdentity(p.skin);
              b.x = p.x + Math.cos(a) * 24; b.y = p.y + Math.sin(a) * 24;
              b.px = b.x; b.py = b.y;
              b.kind = "reflect"; b.skinId = p.skin;
              b.team = p.team; b.ownerId = id; b._hitIds = [id];
              b.dmg = (b.dmg || MP_CONFIG.BULLET_DMG) * (p.fx?.parryReflectMult || 1);
              b.dmgMult = (p.fx?.dmgMult || 1) * ridn.dmg;
              b.speed = MP_CONFIG.BULLET_SPEED * 1.25;
              b.ttl = ridn.ttl; b.age = 0;
              b.shape = ridn.shape; b.traj = "STRAIGHT"; b.amp = 0; b.period = 0;
              b.phase = 0; b.phase0 = 0;
              b.power0 = BulletSys.powerFor(b);
              b.cancelHp = b.power0;
              BulletSys.reanchor(b, a, true);
              b.vx = Math.cos(a) * b.speed;
              b.vy = Math.sin(a) * b.speed;
            } else if (b.ricochet > 0) {
              b.ricochet--;
              let next = null, bestD = 360;
              Object.entries(this.players).forEach(([oid, o]) => {
                if (!o.alive || o.team === b.team || b._hitIds.includes(oid)) return;
                const d = Math.hypot(o.x - b.x, o.y - b.y);
                if (d < bestD) { bestD = d; next = o; }
              });
              if (next) BulletSys.reanchor(b, Math.atan2(next.y - b.y, next.x - b.x), true);
              else hit = true;
            } else if ((b.pierce = (b.pierce || 1) - 1) <= 0) hit = true;
            break;
          }
        }
      }
      if (hit) this.bullets.splice(i, 1);
    }

    if (this.mode === "coopboss" && !this._coopBossDown &&
        !this.enemies.some(e => e.boss)) {
      this._coopBossDown = true;
      this.scores.red += 10; this.scores.blue += 10;
      this.broadcastState("draw", null);
      this.endMatch("draw", null);
      return;
    }
    if (this.mode === "pvp") this.enemies = [];
    this._enemySpawnTimer++;
    if (this.mode === "coopboss" && this._enemySpawnTimer >= 492) {
      this._enemySpawnTimer = 0;
      if (this.enemies.length < 9) {
        const boss = this.enemies.find(e => e.boss);
        const ang = Math.random() * Math.PI * 2;
        this.enemies.push({ id: Math.random(),
          x: Math.max(50, Math.min(MAP_SIZE - 50, (boss ? boss.x : MAP_SIZE / 2) + Math.cos(ang) * 420)),
          y: Math.max(50, Math.min(MAP_SIZE - 50, (boss ? boss.y : MAP_SIZE / 2) + Math.sin(ang) * 420)),
          hp: 80, maxHp: 80, speed: 3.0, r: 18, _hitCooldown: 0 });
      }
    } else if (this.mode !== "pvp" && this.mode !== "coopboss" && this._enemySpawnTimer >= 123) { // 2.05s at 60Hz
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

      if (e.burnTick > 0) {
        e.burnTick--; e.hp -= e.burnDmg || 0.3;
        if (e.hp <= 0) {
          if (e._burnTeam) this._creditKill(e._burnTeam, e._burnOwner);
          this.enemies.splice(j, 1); continue;
        }
      }
      if (target) {
        let slowFactor = 1;
        if (nowMs < (e.slowUntil || 0)) slowFactor *= 0.55;
        Object.values(this.players).forEach(p => {
          if (p.alive && p.fx?.slowAura > 0 &&
              Math.hypot(p.x - e.x, p.y - e.y) < (p.fx.slowAuraR || 260)) {
            slowFactor *= (1 - p.fx.slowAura);
          }
        });
        const a = Math.atan2(target.y - e.y, target.x - e.x);
        e.x += Math.cos(a) * e.speed * 60 * dt * slowFactor;
        e.y += Math.sin(a) * e.speed * 60 * dt * slowFactor;
        this.resolveCollision(e, e.r);

        if (e._hitCooldown > 0) e._hitCooldown--;
        if (e._hitCooldown <= 0 && Math.hypot(e.x - target.x, e.y - target.y) < e.r + MP_CONFIG.PLAYER_RADIUS + 10) {
          // 以前係每個 host tick 都扣血，等於 400 DPS；改為每秒最多撞一次。
          e._hitCooldown = MP_CONFIG.TICK_RATE;
          const res = this.damagePlayer(targetId, 20, null);
          e.hp -= res === "parried" ? 60 : 30;
          if (e.hp <= 0) { this._creditKill(target.team, targetId); this.enemies.splice(j, 1); }
        }
      }
    }

    // No early win: match always runs the full 5:00, most kills wins.
    this.broadcastState();
  },

  broadcastState(winner, result) {
    if (!this._simulates()) return; // DO broadcasts state in server mode
    // Same compact positional format as server/sim.js stateMessage.
    const nowMs = performance.now();
    const cdMs = until => Math.max(0, Math.round(((until || 0) - nowMs) / 10) * 10);
    const playersUpd = Object.entries(this.players).map(([id, p]) => [
      id, Math.round(p.x), Math.round(p.y), Math.round(p.hp),
      Math.round(p.shield || 0), Math.round((p.angle || 0) * 1000) / 1000,
      (p.afk ? 1 : 0) | (p.god ? 2 : 0) | (p.alive ? 4 : 0) |
        (id === this.myId ? 8 : 0) | 16 |
        (nowMs < (p.parryUntil || 0) ? 32 : 0) | (p.bot ? 64 : 0),
      p.kills || 0, p.deaths || 0,
      Math.max(0, Math.round(((p.slowUntil || 0) - nowMs) / 10) * 10),
      cdMs(p.parryCdUntil), cdMs(p.novaCdUntil), cdMs(p.warpCdUntil),
      typeof HULL_SKINS !== "undefined"
        ? Math.max(0, HULL_SKINS.findIndex(h => h.id === p.skin)) : 0,
      p.cons || 0, p.team === "red" ? 0 : 1,
      Math.round(p.maxHp || MP_CONFIG.PLAYER_HP),
      p.synergyMask || 0, Math.round(p.chaosHeat || 0),
      Math.max(0, Math.round(((p.infectedUntil || 0) - nowMs) / 10) * 10)
    ]);
    const ownerIdx = new Map(playersUpd.map((e, i) => [e[0], i]));
    const kindCodes = { main: 0, drone: 1, periodic: 2, split: 3, reflect: 4, missile: 5 };
    const bulletsUpd = this.bullets.slice(0, 300).map(b => [
      Math.round(b.x), Math.round(b.y),
      Math.round(b.vx * 10) / 10, Math.round(b.vy * 10) / 10,
      b.team === "red" ? 0 : 1, b.r,
      ownerIdx.has(b.ownerId) ? ownerIdx.get(b.ownerId) : -1,
      kindCodes[b.kind] ?? 0,
      Math.round(Math.max(0, Math.min(1,
        b.power0 ? (b.cancelHp ?? b.power0) / b.power0 : 1)) * 100)]);
    const enemiesUpd = this.enemies.slice(0, 64).map(e => [
      Math.round(e.x), Math.round(e.y), Math.round(e.hp), e.maxHp, e.r,
      Math.round((e.angle || 0) * 1000) / 1000,
      (e.elite ? 1 : 0) | (e.boss ? 2 : 0)]);
    const fx = this._fx; this._fx = [];
    this._hostTick = (this._hostTick || 0) + 1;
    Net.broadcast({ type: "state", hz: MP_CONFIG.TICK_RATE, compact: 1,
      tick: this._hostTick, players: playersUpd, bullets: bulletsUpd,
      enemies: enemiesUpd, scores: this.scores, finished: this.finished,
      ...(this.finished ? { winner, result: result || null } : {}),
      remainMs: this.matchEnd ? Math.max(0, this.matchEnd - Date.now()) : null,
      fx: fx.slice(0, 40).map(f => [f.k, f.x, f.y, f.team, f.id]) });
    this.updateMPHud();
  },

  // ---- Snapshot interpolation (render ~60ms behind at 60Hz) ----
  _pushSnapshot(players, bullets, enemies, tick) {
    const snap = {
      at: performance.now(), tick: tick ?? null,
      players: new Map(players.map(p => [p.id, { x: p.x, y: p.y, angle: p.angle, alive: p.alive }])),
      bullets: bullets.map(b => ({ ...b })),
      enemies: enemies.map(e => ({ ...e }))
    };
    this._snapshots.push(snap);
    const cutoff = snap.at - 350;
    while (this._snapshots.length > 2 && this._snapshots[0].at < cutoff) this._snapshots.shift();
    if (this._snapshots.length > 24) this._snapshots.splice(0, this._snapshots.length - 24);
  },
  _interpPair(renderAt) {
    const s = this._snapshots;
    if (!s.length) return null;
    if (renderAt <= s[0].at) return { a: s[0], b: s[0], alpha: 0 };
    for (let i = 1; i < s.length; i++) {
      if (renderAt <= s[i].at) {
        const span = Math.max(1, s[i].at - s[i - 1].at);
        return { a: s[i - 1], b: s[i], alpha: Math.min(1, Math.max(0, (renderAt - s[i - 1].at) / span)) };
      }
    }
    const last = s[s.length - 1];
    return { a: last, b: last, alpha: 0 };
  },
  _lerpAngle(a, b, k) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * k;
  },
  // Writes interpolated positions into players/bullets/enemies so
  // the existing draw code renders them unchanged. Own player is
  // excluded: prediction + reconciliation own that position.
  _applyInterpolation(nowMs) {
    if (this._simulates() || !this._snapshots.length) return;
    // Adaptive delay: 45ms on a stable link, up to 130ms when
    // snapshot jitter is high (was fixed 60ms for everyone).
    const delayMs = window.NeonQualityPack ? NeonQualityPack.interpDelayMs() : 60;
    const renderAt = (nowMs || performance.now()) - delayMs;
    const pair = this._interpPair(renderAt);
    if (!pair) return;
    const { a, b, alpha } = pair;
    Object.entries(this.players).forEach(([id, p]) => {
      if (id === this.myId) return;
      const pb = b.players.get(id);
      if (!pb) return;
      const pa = a.players.get(id) || pb;
      if ((!pa.alive && pb.alive) || Math.hypot(pb.x - pa.x, pb.y - pa.y) > 240) {
        p.x = pb.x; p.y = pb.y; // respawn/warp: snap, never slide
      } else {
        p.x = pa.x + (pb.x - pa.x) * alpha;
        p.y = pa.y + (pb.y - pa.y) * alpha;
      }
      p.angle = this._lerpAngle(pa.angle, pb.angle, alpha);
    });
    // Bullets have no ids: extrapolate the latest snapshot by
    // velocity to render time (vx/vy are px per 60fps frame).
    // Spread preserves ownerId/kind/ownerIdx/kindCode for DIY draw.
    const latest = this._snapshots[this._snapshots.length - 1];
    const dtSec = Math.max(-0.1, Math.min(0.05, (renderAt - latest.at) / 1000));
    this.bullets = latest.bullets.map(bl => ({
      ...bl, x: bl.x + bl.vx * 60 * dtSec, y: bl.y + bl.vy * 60 * dtSec
    }));
    // Enemies: index-lerp when counts match, else latest snapshot.
    if (b.enemies.length && a.enemies.length === b.enemies.length) {
      this.enemies = b.enemies.map((e, i) => {
        const ea = a.enemies[i];
        const jump = Math.hypot(e.x - ea.x, e.y - ea.y) > 240;
        return { ...e,
          x: jump ? e.x : ea.x + (e.x - ea.x) * alpha,
          y: jump ? e.y : ea.y + (e.y - ea.y) * alpha };
      });
    } else {
      this.enemies = b.enemies.map(e => ({ ...e }));
    }
  },

  // Shared control intent (InputSys, engine-core.js): identical
  // twin-stick/mouse/keyboard feel to normal mode. MP only sends
  // the intent; the server remains authoritative.
  _intent() {
    const me = this.players[this.myId];
    let mouseAngle = null;
    if (me) {
      // Aim from the player's actual screen position (camera-clamped
      // at map edges), same math as SP screenToWorld aim — not from
      // screen centre.
      const camX = W >= MAP_SIZE ? (MAP_SIZE - W) / 2
        : Math.max(0, Math.min(MAP_SIZE - W, me.x - W / 2));
      const camY = H >= MAP_SIZE ? (MAP_SIZE - H) / 2
        : Math.max(0, Math.min(MAP_SIZE - H, me.y - H / 2));
      mouseAngle = Math.atan2(InputSys.mouse.y - (me.y - camY),
                              InputSys.mouse.x - (me.x - camX));
    }
    return InputSys.intent({ mouseAngle });
  },

  _moveVector() {
    const v = InputSys.moveVector();
    const len = Math.hypot(v.mx, v.my);
    if (len > 1) { v.mx /= len; v.my /= len; }
    return v;
  },

  // Input intent only (60Hz deadline loop + immediate-on-change):
  // movement vector + aim + shoot + seq. NEVER x/y/hp.
  clientSendInput() {
    if (!this.active || this._simulates()) return;
    this._lastInputSentAt = performance.now();
    // uifix22: re-send GOD flags every ~2s while any is on, so
    // a lost/rate-limited god message (or a startMatch re-gate)
    // self-heals instead of GOD silently doing nothing all match.
    if (typeof GodMode !== "undefined" && GodMode.promoActive &&
        (GodMode.invincible || GodMode.oneHitKill || GodMode.zeroCooldown) &&
        performance.now() - (this._godResyncAt || 0) > 2000) {
      this._godResyncAt = performance.now();
      this.syncGod();
    }
    const me = this.players[this.myId];
    if (!me) return;
    const it = this._intent();
    const alive = me.alive && !me.afk;
    Net.send({
      type: "input", seq: ++this._inputSeq,
      mx: alive ? Math.round(it.mx * 1000) / 1000 : 0,
      my: alive ? Math.round(it.my * 1000) / 1000 : 0,
      angle: Math.round(it.angle * 1000) / 1000,
      shoot: !!(it.firing && alive)
    });
  },

  bindInput() {
    // Events live in InputSys.bind() (shared with SP); MP only
    // hooks the immediate-on-change send.
    InputSys.onChange = () => this._inputChanged();
  },

  stepLocal() {
    if (!this.active) return;
    // Half-open watchdog: server-auth state silent >3s means the
    // socket is dead even if TCP has not noticed (NAT/lock-screen/
    // Wi-Fi handover). Force-close into the reconnect path.
    if (this.serverAuth && !this._simulates() && !this.finished && !this._reconnecting &&
        this._lastStateAt && performance.now() - this._lastStateAt > 3000) {
      this._lastStateAt = performance.now(); // one trigger per stall
      try { if (typeof Net !== "undefined" && Net._ws) Net._ws.close(); } catch (e) {}
      return;
    }
    // Settlement fallback if finished packet never arrives
    // (server owner included: DO normally sends finished state).
    if (!this._simulates() && !this.finished && this.matchEnd && Date.now() > this.matchEnd + 4000) {
      const result = this._buildResult();
      this.finished = true;
      this.endMatch(result.winner, result);
      return;
    }
    this._applyInterpolation(); // remote players/bullets/enemies
    const me = this.players[this.myId];
    if (!me || !me.alive) { this._lastStepAt = performance.now(); return; }
    if (me.afk) { this._lastStepAt = performance.now(); this.input.shoot = false; return; }

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - (this._lastStepAt || now)) / 1000));
    this._lastStepAt = now;

    // Own-player prediction: same shared intent + movement the
    // server integrates; state snapshots reconcile (soft/snap).
    const it = this._intent();
    const mx = it.mx, my = it.my;

    const len = Math.hypot(mx, my);
    let _dmx = mx, _dmy = my;
    if (len > 0) {
      // uifix76: damped heading, same helper/caps as SP + server
      const _mag = Math.min(1, len), _wantA = Math.atan2(my, mx);
      if (!Number.isFinite(me._headA)) me._headA = _wantA;
      me._headA = steerDampAngle(me._headA, _wantA, dt, steerCapFor(me.skin));
      _dmx = Math.cos(me._headA) * _mag; _dmy = Math.sin(me._headA) * _mag;
      const nx = _dmx, ny = _dmy;
      // PLAYER_SPEED 原本係「每 frame」，120Hz 手機會快一倍；改用 delta time。
      const spd = MP_CONFIG.PLAYER_SPEED * 60 * dt * (me.fx?.speedMult || 1) * (now < (me.slowUntil || 0) ? 0.55 : 1);
      me.x = Math.max(0, Math.min(MAP_SIZE, me.x + nx * spd));
      me.y = Math.max(0, Math.min(MAP_SIZE, me.y + ny * spd));
      this.resolveCollision(me, MP_CONFIG.PLAYER_RADIUS);
      me.x = Math.max(0, Math.min(MAP_SIZE, me.x));
      me.y = Math.max(0, Math.min(MAP_SIZE, me.y));
    }

    me.angle = steerDampAngle(me.angle, it.angle, dt, steerCapFor(me.skin) * 1.7);
    this.input.angle = me.angle;
    this.input.shoot = it.firing;
    const cooldownMs = MP_CONFIG.FIRE_DELAY * (1000 / 60) * (me.fx?.fireDelayMult || 1);
    if (this._simulates() && it.firing && now >= (this._fireReadyAt || 0)) {
      this.spawnBulletFor(this.myId, me);
      this._fireReadyAt = now + cooldownMs;
    }
    this.input.mx = _dmx; this.input.my = _dmy;
  },

  endMatch(winner, result) {
    if (window.NeonQualityPack && !this._telCounted) {
      this._telCounted = true;
      NeonQualityPack.telemetry.mpEnd(winner === this.myTeam);
    }
    this._clearDeployGate();
    if (typeof DiySys !== "undefined") DiySys.closeForBattle();
    this.clearMatchTimers();
    this.resetInput();
    this.finished = true;
    this.phase = "finished";
    this._resetReadyAll();
    this.bullets = [];
    const rawRes = result && Array.isArray(result.players) ? result : this._buildResult();
    const res = { ...rawRes,
      players: rawRes.players.map(pl => this._sanitizePlayerEntry(pl) || pl) };
    winner = res.winner || winner;
    // First MP win achievement: only a real win for my team, never
    // draw/no-winner. AchievementSys.unlock guards duplicates (and
    // god-reward blocking), so repeat endMatch calls pay once.
    if ((winner === "red" || winner === "blue") && winner === this.myTeam &&
        typeof AchievementSys !== "undefined" && AchievementSys.unlock &&
        !(typeof SaveSys !== "undefined" &&
          SaveSys.data?.achievements?.includes("mp_first_win"))) {
      AchievementSys.unlock("mp_first_win");
      if (typeof SaveSys !== "undefined" &&
          SaveSys.data?.achievements?.includes("mp_first_win") &&
          !SaveSys.data.mpFirstWin) {
        SaveSys.data.mpFirstWin = true;
        if (SaveSys.save) SaveSys.save();
      }
    }
    if (res.scores) this.scores = res.scores;
    const overlay = document.getElementById("mp-result-overlay");
    if (overlay) {
      overlay.classList.remove("hidden");
      const titleEl = document.getElementById("mp-result-title");
      if (titleEl) {
        titleEl.textContent = winner === "draw" ? t("mp_draw")
          : winner === this.myTeam ? t("mp_win") : t("mp_lose");
        titleEl.style.color = winner === "draw" ? "var(--warning)"
          : (winner === this.myTeam) ? "var(--success)" : "var(--danger)";
      }
      const subEl = document.getElementById("mp-result-sub");
      if (subEl) {
        subEl.textContent = t("mp_time_up") + " · " + (winner === "draw"
          ? t("mp_draw")
          : t(winner === "red" ? "mp_team_red" : "mp_team_blue") + "");
      }
      const scoreEl = document.getElementById("mp-result-score");
      if (scoreEl) scoreEl.textContent = `${this.scores.red} : ${this.scores.blue}`;
      const mvp = res.players.find(pl => pl.id === res.mvpId) || res.players[0];
      const mvpEl = document.getElementById("mp-result-mvp");
      if (mvpEl) mvpEl.textContent = mvp
        ? `${t("mp_mvp")}: ${mvp.name}${mvp.bot ? "" : ""} · ${mvp.kills} ${t("mp_kills")} / ${mvp.deaths} ${t("mp_deaths")}` : "";
      const kdEl = document.getElementById("mp-result-kd");
      if (kdEl) {
        kdEl.innerHTML = "";
        res.players.forEach(pl => {
          const row = document.createElement("div");
          row.className = "kd-row" + (mvp && pl.id === mvp.id ? " kd-mvp" : "");
          row.style.border = `1px solid ${pl.team === "red" ? "rgba(255,0,85,.55)" : "rgba(0,170,255,.55)"}`;
          const nameSpan = document.createElement("span");
      nameSpan.style.cssText = "flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
          // Remote names: text node only, never innerHTML (uifix8:
          // team colour dot + MVP medal are our own elements).
          const dot = document.createElement("span");
          dot.className = "team-dot " + (pl.team === "red" ? "red" : "blue");
          nameSpan.appendChild(dot);
          nameSpan.appendChild(document.createTextNode(
            `${pl.name}${pl.id === this.myId ? " " + t("mp_you") : ""}`));
          if (mvp && pl.id === mvp.id && typeof NeonIcon === "function") {
            const medal = document.createElement("span");
            medal.innerHTML = " " + NeonIcon("medal", "nicon-sm");
            medal.style.color = "#f5c518";
            nameSpan.appendChild(medal);
          }
          const kdSpan = document.createElement("span");
          kdSpan.textContent = `${pl.kills} ${t("mp_kills")} · ${pl.deaths} ${t("mp_deaths")}`;
          row.appendChild(nameSpan); row.appendChild(kdSpan);
          kdEl.appendChild(row);
        });
      }
      const rematchBtn = document.getElementById("mp-result-rematch-btn");
      if (rematchBtn) {
        rematchBtn.classList.toggle("hidden", !this.isHost);
        rematchBtn.textContent = t("mp_rematch");
      }
    }
    this.active = false;
    this.updateMPHud();
  },

  updateMPHud() {
    if (typeof NeonChaos !== "undefined") NeonChaos.mpStep();
    // Snapshots arrive at 60Hz; DOM writes throttle to 10Hz.
    const hudNow = performance.now();
    if (this.active && hudNow - (this._hudAt || 0) < 100) return;
    this._hudAt = hudNow;
    const redScore = document.getElementById("mp-red-score"); if (redScore) redScore.textContent = this.scores.red;
    const blueScore = document.getElementById("mp-blue-score"); if (blueScore) blueScore.textContent = this.scores.blue;
    const myHp = document.getElementById("mp-my-hp"); const me = this.players[this.myId];
    if (myHp && me) myHp.textContent = `${Math.ceil(me.hp)}/${me.maxHp || MP_CONFIG.PLAYER_HP}`;
    const myHpBar = document.getElementById("mp-my-hp-bar"); if (myHpBar && me) myHpBar.style.width = `${Math.max(0, (me.hp / (me.maxHp || MP_CONFIG.PLAYER_HP)) * 100)}%`;
    const myTeamEl = document.getElementById("mp-my-team");
    if (myTeamEl) { myTeamEl.textContent = t(this.myTeam === "red" ? "mp_team_red" : "mp_team_blue"); myTeamEl.style.color = this.myTeam === "red" ? "#ff0055" : "#00aaff"; }
    const afkBtn = document.getElementById("mp-afk-btn");
    if (afkBtn) {
      const on = typeof AfkSys !== "undefined" && !!AfkSys.autoBattle;
      afkBtn.textContent = this.afkDisabled ? "◈ AFK:" : on ? "◈ AFK: ON" : "◈ AFK: OFF";
      afkBtn.disabled = !!this.afkDisabled; afkBtn.style.opacity = this.afkDisabled ? ".45" : "";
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
      const tog = (id, until) => document.getElementById(id)
        ?.classList.toggle("on-cd", (until || 0) > nowMs);
      tog("parry-btn", me.parryCdUntil); tog("nova-btn", me.novaCdUntil);
      tog("radar-warp-btn", me.warpCdUntil);
    }
    const diagEl = document.getElementById("mp-diag");
    if (diagEl && performance.now() - (this._diagAt || 0) > 500) {
      this._diagAt = performance.now();
      const d = (typeof Net !== "undefined" && Net.diagnostics) ? Net.diagnostics() : {};
      const age = this._simulates() ? (d.lastMsgAgeMs ?? "—")
        : (this._lastStateAt ? Math.round(performance.now() - this._lastStateAt) : "—");
      // uifix42: compact one-line diag. The old raw telemetry
      // (SERVER-AUTH/tick/jit/interp/p95) wrapped to 4 lines,
      // inflating the left HUD box over the WARP radar + version
      // stamp. Normal play only needs latency + FPS (+ "…" while
      // reconnecting); no debug toggle exists to hide it behind.
      diagEl.textContent = `${t("mp_diag")} ${age}ms · ${window.__neonFps || "—"}FPS${this._reconnecting ? " · …" : ""}`;
    }
    const timerEl = document.getElementById("mp-timer");
    if (timerEl) {
      if (!this.matchEnd) { timerEl.textContent = "5:00"; timerEl.classList.remove("mp-timer-warn", "mp-timer-final"); }
      else {
        const remain = Math.max(0, Math.ceil((this.matchEnd - Date.now()) / 1000));
        timerEl.textContent = `${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, "0")}`;
        timerEl.classList.toggle("mp-timer-final", remain <= 10);
        timerEl.classList.toggle("mp-timer-warn", remain > 10 && remain <= 30);
      }
    }
  },

  renderLobbyPlayers() {
    this._syncLobbyActions();
    const rs = this._readySummary();
    const me = this.players[this.myId];
    const readyBtn = document.getElementById("mp-ready-btn");
    if (readyBtn) {
      const inRoom = typeof Net !== "undefined" && !!Net.roomCode;
      readyBtn.classList.toggle("hidden", !inRoom);
      readyBtn.disabled = !inRoom || this.active || this.phase !== "lobby" || !me;
      readyBtn.textContent = me?.ready ? t("mp_unready_btn") : t("mp_ready_btn");
      readyBtn.classList.toggle("mp-ready-on", !!me?.ready);
      readyBtn.classList.toggle("mp-ready-pulse",
        !!(inRoom && me && !me.ready && !this.active && this.phase === "lobby"));
    }
    // Owner start: disabled until everyone ready; finished phase
    // turns it into the rematch-reopen button.
    const startBtn = document.getElementById("mp-start-btn");
    if (startBtn && this.isHost && !this.active) {
      startBtn.classList.toggle("mp-start-pulse",
        !!(rs.allReady && this.phase === "lobby"));
      if (this.phase === "finished") {
        startBtn.disabled = false;
        startBtn.textContent = t("mp_rematch_first");
      } else if (rs.allReady) {
        startBtn.disabled = false;
        const n = Object.keys(this.players).length;
        startBtn.textContent = n <= 1 ? t("mp_start_solo") : t("mp_start");
      } else {
        startBtn.disabled = true;
        const names = this._notReadyNames();
        startBtn.textContent = `${t("mp_wait_ready")} ${rs.ready}/${rs.total}` +
          (names.length ? ` · ${t("mp_waiting_names")}${names.join(", ")}` : "");
      }
    }
    const box = document.getElementById("mp-player-list");
    if (!box) return;
    box.innerHTML = "";
    Object.entries(this.players).forEach(([id, p]) => {
      const div = document.createElement("div");
      div.style.cssText = `padding:8px;border-radius:8px;margin-bottom:6px;border:1.5px solid ${p.team === "red" ? "#ff0055" : "#00aaff"};background:rgba(12,18,34,.34);font-size:.82rem;display:flex;justify-content:space-between;align-items:center;gap:8px;`;
      // 玩家名係遠端輸入，唔可以用 innerHTML，否則可以注入 HTML。
      if (p.connected === false) div.style.opacity = "0.55";
      const nameSpan = document.createElement("span");
      const isOwner = !!(p.owner || id === this.ownerId);
      const offline = p.connected === false ? " · " + t("mp_disconnected") : "";
      const skinObj = typeof HULL_SKINS !== "undefined"
        ? HULL_SKINS.find(h => h.id === p.skin) : null;
      const planeName = skinObj
        ? (SaveSys.data.lang === "en" ? skinObj.nameEn : skinObj.nameZh) : (p.skin || "vanguard");
      // uifix8: team dot + owner crown are our elements; the
      // remote name itself stays a plain text node.
      const dot2 = document.createElement("span");
      dot2.className = "team-dot " + (p.team === "red" ? "red" : "blue");
      nameSpan.appendChild(dot2);
      if (isOwner && typeof NeonIcon === "function") {
        const cr = document.createElement("span");
        cr.innerHTML = NeonIcon("crown", "nicon-sm") + " ";
        cr.style.color = "#f5c518";
        nameSpan.appendChild(cr);
      }
      nameSpan.appendChild(document.createTextNode(
        `${p.name || "Player"}${id === this.myId ? " " + t("mp_you") : ""} · ${planeName} C${p.cons || 0}${p.god ? " GOD" : ""}${p.afk ? " AFK" : ""}${offline}`));
      if (skinObj) div.style.borderColor = skinObj.color;
      const teamSpan = document.createElement("span");
      teamSpan.style.color = p.team === "red" ? "#ff0055" : "#00aaff";
      teamSpan.style.fontWeight = "800";
      teamSpan.style.flex = "0 0 auto";
      teamSpan.textContent = p.team === "red" ? "RED" : "BLUE";
      const readySpan = document.createElement("span");
      readySpan.className = "mp-ready-badge" + (p.ready ? " on" : " off");
      readySpan.textContent = p.bot ? "READY"
        : p.ready ? "READY" : t("mp_not_ready");
      div.appendChild(nameSpan);
      div.appendChild(readySpan);
      div.appendChild(teamSpan);
      box.appendChild(div);
    });
    this._syncHostControls();
    if (!this.active) {
      const humans = Object.values(this.players).filter(p => !p.bot).length;
      const note = document.createElement("div");
      note.style.cssText = "padding:6px 8px;font-size:.72rem;color:var(--accent);text-align:center;";
      note.textContent = this.aiCount === "auto"
        ? t("mp_bots_note")
        : t("mp_ai_note") + this._aiTargetCount(humans) + " AI";
      box.appendChild(note);
      const readyNote = document.createElement("div");
      readyNote.className = "mp-ready-count";
      readyNote.style.cssText = "padding:6px 8px;font-size:.78rem;font-weight:800;color:var(--warning);text-align:center;";
      const rs2 = this._readySummary();
      const waitNames = this._notReadyNames();
      readyNote.textContent = rs2.allReady
        ? `${t("mp_all_ready")} ${rs2.ready}/${rs2.total}`
        : `${t("mp_wait_ready")} ${rs2.ready}/${rs2.total} · ` +
          (waitNames.length
            ? `${t("mp_waiting_names")}${waitNames.join(", ")}`
            : t("mp_press_ready"));
      box.appendChild(readyNote);
    }
  },

  draw() {
    clearCanvasFrame(); // reset leaked state + full opaque clear
    const me = this.players[this.myId];
    if (!me) return;
    let camX = Math.max(0, Math.min(MAP_SIZE - W, me.x - W / 2));
    let camY = Math.max(0, Math.min(MAP_SIZE - H, me.y - H / 2));
    if (W >= MAP_SIZE) camX = (MAP_SIZE - W) / 2;
    if (H >= MAP_SIZE) camY = (MAP_SIZE - H) / 2;

    ctx.save(); ctx.translate(-camX, -camY);

    const vfxTier = window.__neonVfxTier || 0;
    const glowOn = !!(SaveSys.data?.settings?.neonGlow) && vfxTier === 0;
    const view = { x0: camX - 90, y0: camY - 90, x1: camX + W + 90, y1: camY + H + 90 };
    const inView = (x, y) => x >= view.x0 && x <= view.x1 && y >= view.y0 && y <= view.y1;
    if (window.NeonRender?.beginWorld) window.NeonRender.beginWorld(ctx, view);
    else { ctx.strokeStyle = "#ff0055"; ctx.lineWidth = 4; ctx.strokeRect(0, 0, MAP_SIZE, MAP_SIZE); }

    this.obstacles.forEach(o => { if (inView(o.x, o.y) && window.NeonDecor?.renderObstacle) window.NeonDecor.renderObstacle(ctx, o, !glowOn); });
    if (window.NeonRender?.drawWorldProps) window.NeonRender.drawWorldProps(ctx, view);

    this.enemies.forEach(e => {
      if (!inView(e.x, e.y)) return;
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

    // uifix44: jet plume follows ACTUAL rendered movement.
    // Speed frac from position delta (interp for remote,
    // prediction for own) vs full speed 4.3px/frame*60.
    const _plumeSpeed = p => {
      const now = performance.now();
      if (Number.isFinite(p._plumePx) && now - p._plumePt <= 250) {
        const dt = Math.max(0.008, Math.min(0.1, (now - p._plumePt) / 1000));
        const d = Math.hypot(p.x - p._plumePx, p.y - p._plumePy);
        p._moveSpeedFrac = d > 90 ? 0 // respawn/warp snap, not motion
          : Math.min(1, (d / dt) / (MP_CONFIG.PLAYER_SPEED * 60));
      } else { p._moveSpeedFrac = 0; delete p._plumeVis; } // stale/first sight: snap, no flash
      p._plumePx = p.x; p._plumePy = p.y; p._plumePt = now;
    };

    Object.entries(this.players).forEach(([id, p]) => {
      if (id === this.myId || !inView(p.x, p.y)) return;
      _plumeSpeed(p);
      if (!p.alive) {
        ctx.save(); ctx.globalAlpha = 0.4; ctx.fillStyle = p.team === "red" ? "#ff0055" : "#00aaff"; ctx.font = "700 12px Orbitron, 'Noto Sans TC', sans-serif"; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = glowOn ? 8 : 0; ctx.textAlign = "center"; ctx.fillText("" + (p.name || "Player"), p.x, p.y); ctx.restore(); return;
      }
      if (window.NeonDecor?.renderRemotePlayer) window.NeonDecor.renderRemotePlayer(ctx, p, !glowOn);
      const badges = `${p.god ? "GOD " : ""}${p.afk ? "◈AFK" : ""}`.trim();
      if (badges) {
        ctx.save(); ctx.fillStyle = p.god ? "#ffee00" : "#00ff9d";
        ctx.font = "800 10px Orbitron, 'Noto Sans TC', sans-serif"; ctx.textAlign = "center";
        ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = glowOn ? 8 : 0;
        ctx.fillText(badges, p.x, p.y - 42); ctx.restore();
      }
      if (performance.now() < (p.parryUntil || 0) && window.NeonDecor?.drawShieldOutline) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle || 0); ctx.scale(1, 0.86);
        window.NeonDecor.drawShieldOutline(ctx, p.skin || "vanguard", 16,
          window.NeonDecor.shieldColorFor(p.skin || "vanguard"), 0.95, 0.18,
          p.team === "red" ? "#ff0055" : "#00aaff", !glowOn);
        ctx.restore();
      }
    });

    if (me.alive) {
      // Own plane uses the same skin model as everyone else.
      _plumeSpeed(me);
      // Pre-smooth on persistent me: render gets a spread copy,
      // so _plumeVis updates there would be lost each frame.
      if (window.NeonDecor?.smoothJetVis)
        window.NeonDecor.smoothJetVis(me, me._moveSpeedFrac);
      if (window.NeonDecor?.renderRemotePlayer) {
        window.NeonDecor.renderRemotePlayer(ctx, { ...me, name: this.myName + " " + t("mp_you") }, !glowOn);
      }
    } else {
      ctx.save(); ctx.fillStyle = "rgba(255,0,85,.7)"; ctx.font = "700 16px Orbitron, 'Noto Sans TC', sans-serif"; ctx.shadowColor = "#ff0055"; ctx.shadowBlur = glowOn ? 12 : 0; ctx.textAlign = "center"; ctx.fillText(t("mp_respawning"), me.x, me.y - 30); ctx.restore();
    }

    // Skill FX rings (nova/parry/perfect/warp/godblock), synced via state.
    const fxNow = performance.now();
    this._fxRender = this._fxRender.filter(fx => fxNow - fx.at < 550);
    this._fxRender.slice(-[24,18,12,8][vfxTier]).forEach(fx => {
      const k = (fxNow - fx.at) / 550;
      if (fx.k === "clash") {
        const owner = fx.id ? this.players[fx.id] : null;
        const pal = this._palette(owner?.skin || fx.skin || "vanguard");
        ctx.save();
        ctx.globalAlpha = (1 - k) * 0.95;
        ctx.strokeStyle = pal.light; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, 4 + 22 * k, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = pal.primary; ctx.lineWidth = 2;
        for (let sp = 0; sp < 8; sp++) {
          const a = (sp / 8) * Math.PI * 2 + k * 1.5;
          const r0 = 3 + 10 * k, r1 = r0 + 7 * (1 - k);
          ctx.beginPath();
          ctx.moveTo(fx.x + Math.cos(a) * r0, fx.y + Math.sin(a) * r0);
          ctx.lineTo(fx.x + Math.cos(a) * r1, fx.y + Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
      const maxR = fx.k === "nova" ? this.SKILL.NOVA_R : fx.k === "perfect" ? 150 : 70;
      const owner = fx.id ? this.players[fx.id] : null;
      const pal = this._palette(owner?.skin || fx.skin || "vanguard");
      const col = fx.k === "godblock" || fx.k === "perfect" ? pal.light : pal.primary;
      const radius = 12 + maxR * k;
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = col;
      ctx.lineWidth = fx.k === "nova" ? 3 : 2.2;
      ctx.beginPath(); ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2); ctx.stroke();
      if (glowOn) {
        ctx.globalAlpha = (1 - k) * 0.32;
        ctx.strokeStyle = fx.team === "red" ? "#ff0055" : "#00aaff";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, radius + 3, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    });
    if (me.alive && performance.now() < (me.parryUntil || 0) && window.NeonDecor?.drawShieldOutline) {
      ctx.save(); ctx.translate(me.x, me.y); ctx.rotate(me.angle || 0); ctx.scale(1, 0.86);
      window.NeonDecor.drawShieldOutline(ctx, me.skin || "vanguard", 16,
        window.NeonDecor.shieldColorFor(me.skin || "vanguard"), 0.95, 0.18,
        me.team === "red" ? "#ff0055" : "#00aaff", !glowOn);
      ctx.restore();
    }

    if (window.NeonRender?.drawWorldOverlays) window.NeonRender.drawWorldOverlays(ctx, view);
    // Player bullets: fixed identity from the owner's plane
    // (shape/scale/colour), sub-bullets straight with kind
    // silhouettes. Snapshot positions already carry the real
    // trajectory; no client-side wave/spiral faking. Power frac
    // (cancel damage) shrinks + fades the bullet.
    const bulletGlow = glowOn && this.bullets.length <= 70;
    this.bullets.forEach(b => {
      if (!inView(b.x, b.y)) return;
      const owner = b.ownerId ? this.players[b.ownerId] : null;
      const idn = planeBulletIdentity(owner?.skin || b.skinId || "vanguard");
      const kind = ["main", "drone", "periodic", "split", "reflect", "missile"].includes(b.kind)
        ? b.kind : "main";
      const pal = this._palette(owner?.skin || b.skinId || "vanguard");
      const shape = idn.shape;
      let color = owner ? pal.primary : (b.team === "red" ? "#ff3366" : "#33aaff");
      if (kind === "periodic" || kind === "split") color = pal.light;
      const frac = Number.isFinite(b.powerFrac) ? b.powerFrac
        : b.power0 ? Math.max(0, Math.min(1, (b.cancelHp ?? b.power0) / b.power0)) : 1;
      const vr = bulletVisualR(idn, kind) * (0.55 + 0.45 * frac);
      const vx = b.vx || 0, vy = b.vy || 0;
      const teamCol = b.team === "red" ? "#ff0055" : "#00aaff";
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.55 * frac;
      if (typeof renderBulletShape === "function") {
        renderBulletShape(ctx, { x: b.x, y: b.y, vx, vy, r: vr, shape, color, kind,
          pierce0: b.pierce0 || 1, ricochet0: b.ricochet0 || 0 },
          { lowGlow: !bulletGlow, glow: !!(SaveSys.data?.settings?.neonGlow), tier: vfxTier, density: this.bullets.length });
      } else {
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(b.x, b.y, vr, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(b.x, b.y, vr * 0.45, 0, Math.PI * 2); ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = teamCol; ctx.lineWidth = 1; ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.arc(b.x, b.y, vr + 2.5, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    });

    if (typeof NeonChaos !== "undefined") NeonChaos.mpDrawWorld(ctx);
    ctx.restore();
    if (window.NeonRender?.drawEventBanner) window.NeonRender.drawEventBanner(ctx);
    this.drawMPMinimap();
  },

  drawMPMinimap() {
    const size = Math.min(110, W * 0.26); const x0 = 8, y0 = (H > W ? 92 : 104); const k = size / MAP_SIZE;
    ctx.save(); ctx.globalAlpha = 0.92; ctx.fillStyle = "rgba(4,6,12,.85)"; ctx.fillRect(x0, y0, size, size);
    ctx.strokeStyle = "rgba(0,243,255,.6)"; ctx.lineWidth = 1.5; ctx.strokeRect(x0, y0, size, size);

    this.obstacles.forEach(o => { ctx.fillStyle = "rgba(255,128,255,.3)"; ctx.beginPath(); ctx.arc(x0 + o.x * k, y0 + o.y * k, Math.max(1, o.r * k), 0, Math.PI * 2); ctx.fill(); });
    if (window.NeonRender?.drawMinimapDots) window.NeonRender.drawMinimapDots(ctx, x0, y0, size);
    this.enemies.forEach(e => { ctx.fillStyle = e.elite ? "#ffd700" : "#ff00aa"; ctx.beginPath(); ctx.arc(x0 + e.x * k, y0 + e.y * k, 2, 0, Math.PI * 2); ctx.fill(); });

    Object.entries(this.players).forEach(([id, p]) => {
      if (!p.alive) return; ctx.fillStyle = id === this.myId ? "#ffee00" : (p.team === "red" ? "#ff0055" : "#00aaff");
      ctx.beginPath(); ctx.arc(x0 + p.x * k, y0 + p.y * k, id === this.myId ? 4 : 3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }
};