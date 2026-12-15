;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261216-uifix32");
// ============================================================
// NEON OVERDRIVE ONLINE // ui-teleport.js
// uifix11: WARP 融入雷達 map — 長按雷達小地圖 (~400ms) 放大
// 地圖，拖曳選擇位置，鬆手傳送。短撳無效；拖到取消區 /
// Esc / 右鍵取消（唔扣冷卻）。Space 開圖，方向鍵揀位，
// Enter 確認。SP 開圖時暫停模擬；MP 不能暫停伺服器，
// 地圖即時更新，目標交 server/host 驗證 clamp。
// ============================================================

const RADAR_LONG_PRESS_MS = 400;
const RadarWarp = {
  open: false, mode: "sp", pointerId: null, longTimer: 0,
  pressX: 0, pressY: 0, lastX: 0, lastY: 0, pressAt: 0, _ringTimer: 0,
  target: { x: 0, y: 0 }, paused: false, redrawTimer: 0,
  _hintAt: 0,

  isMp() { return typeof MP !== "undefined" && MP.active; },
  me() {
    if (this.isMp()) return MP.players?.[MP.myId] || null;
    return (typeof player !== "undefined") ? player : null;
  },
  inBattle() {
    const me = this.me();
    if (!me || me.alive === false || (me.hp != null && me.hp <= 0)) return false;
    // uifix21 ROOT CAUSE: openMap pauses SP (state=PAUSE), so a
    // plain state==="PLAY" check made the 200ms poll cancel the
    // map within 200ms of opening (and confirm() refuse) — warp
    // could never stay open in SP. Warp-paused counts as battle.
    return this.isMp() || (typeof state !== "undefined" &&
      (state === "PLAY" || (this.open && this.paused && state === "PAUSE")));
  },
  cdRemainSec() {
    if (this.isMp()) {
      const me = this.me();
      return me ? Math.max(0, ((me.warpCdUntil || 0) - performance.now()) / 1000) : 0;
    }
    if (typeof GodMode !== "undefined" && GodMode.zeroCooldown) return 0;
    return (typeof player !== "undefined" && player) ? player.dashCd / 60 : 0;
  },
  // Radar minimap geometry — must match engine-render drawMinimap.
  radarRect() {
    // uifix12: use the button's real rect (safe-area/layout proof)
    const btn = document.getElementById("radar-warp-btn");
    const r = btn?.getBoundingClientRect?.();
    if (r && r.width > 0) return { x: r.left, y: r.top, size: r.width };
    const size = Math.min(148, window.innerWidth * 0.22);
    return { x: 12, y: window.innerWidth < 600 ? 74 : 128, size };
  },
  clampTarget(x, y) {
    const m = 40;
    return { x: Math.max(m, Math.min(MAP_SIZE - m, x)),
             y: Math.max(m, Math.min(MAP_SIZE - m, y)) };
  },
  toast(zh, en) {
    const isEn = typeof SaveSys !== "undefined" && SaveSys.data?.lang === "en";
    if (typeof NeonUI !== "undefined" && NeonUI.toast) NeonUI.toast(isEn ? en : zh, "gold");
  },

  openMap(fromPointer) {
    if (this.open || !this.inBattle()) return false;
    if (this.cdRemainSec() > 0) {
      this.toast("WARP 冷卻中", "WARP on cooldown");
      if (typeof AudioSys !== "undefined") AudioSys.playHit();
      return false;
    }
    const me = this.me();
    this.mode = this.isMp() ? "mp" : "sp";
    this.target = fromPointer?.world
      ? this.clampTarget(fromPointer.world.x, fromPointer.world.y)
      : { x: me.x, y: me.y };
    this.open = true;
    document.getElementById("teleport-overlay")?.classList.remove("hidden");
    if (this.mode === "sp" && typeof state !== "undefined" && state === "PLAY") {
      this.paused = true;
      state = "PAUSE"; syncBodyStateAttr();
    }
    this.draw();
    clearInterval(this.redrawTimer);
    this.redrawTimer = setInterval(() => { if (this.open) this.draw(); }, 120);
    return true;
  },
  closeMap(resume = true) {
    this.open = false;
    clearInterval(this.redrawTimer);
    document.getElementById("teleport-overlay")?.classList.add("hidden");
    if (this.paused && resume && typeof state !== "undefined" && state === "PAUSE") {
      state = "PLAY"; syncBodyStateAttr();
    }
    this.paused = false;
    this.pointerId = null;
  },
  cancel() { if (this.open) this.closeMap(true); },
  confirm() {
    if (!this.open) return false;
    if (!this.inBattle()) { this.cancel(); return false; } // died/ended while open
    const t = this.clampTarget(this.target.x, this.target.y);
    const mode = this.mode;
    this.closeMap(true);
    if (mode === "mp") return MP.useSkill("warp", t);
    return teleportToPoint(t.x, t.y);
  },

  draw() {
    const cv = document.getElementById("warp-map");
    if (!cv) return;
    const css = Math.min(window.innerWidth * 0.86, window.innerHeight * 0.58, 520);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(css * dpr)) {
      cv.width = Math.round(css * dpr); cv.height = Math.round(css * dpr);
      cv.style.width = css + "px"; cv.style.height = css + "px";
    }
    const c = cv.getContext("2d");
    const S = cv.width, k = S / MAP_SIZE;
    c.clearRect(0, 0, S, S);
    c.fillStyle = "rgba(4,8,18,.34)"; // glass, background shows through
    c.fillRect(0, 0, S, S);
    c.strokeStyle = "rgba(184,41,255,.35)"; c.lineWidth = 1;
    for (let i = 1; i < GRID_DIV; i++) {
      const p = S / GRID_DIV * i;
      c.beginPath(); c.moveTo(p, 0); c.lineTo(p, S); c.stroke();
      c.beginPath(); c.moveTo(0, p); c.lineTo(S, p); c.stroke();
    }
    const dot = (x, y, r, col) => {
      c.fillStyle = col; c.beginPath();
      c.arc(x * k, y * k, r * dpr, 0, Math.PI * 2); c.fill();
    };
    if (this.mode === "sp" && typeof obstacles !== "undefined")
      obstacles.forEach(o => dot(o.x, o.y, Math.max(2, o.r * k / dpr), "rgba(255,128,255,.6)"));
    // uifix15c poison safe circle on enlarged warp map.
    const pev = this.mode === "mp" ? MP.event
      : (typeof activeEvent !== "undefined" ? activeEvent : null);
    if (pev && pev.type === "poison") {
      c.strokeStyle = "rgba(57,255,20,.95)"; c.lineWidth = 2 * dpr;
      c.beginPath();
      c.arc(pev.x * k, pev.y * k, (pev.radius || pev.r || 650) * k, 0, Math.PI * 2);
      c.stroke();
    }
    const foes = this.mode === "mp" ? (MP.enemies || [])
      : (typeof enemies !== "undefined" ? enemies : []);
    foes.forEach(e => dot(e.x, e.y, e.type === "BOSS" ? 5 : 2.6,
      e.type === "BOSS" ? "#ff0055" : e.elite || e.isElite ? "#ffd23c" : "rgba(255,0,127,.9)"));
    if (this.mode === "mp" && MP.players)
      Object.entries(MP.players).forEach(([id, p]) => {
        if (id !== MP.myId && p.alive) dot(p.x, p.y, 3.4, "#ffee00");
      });
    const me = this.me();
    if (me) {
      dot(me.x, me.y, 4.5, "#00f3ff");
      c.strokeStyle = "rgba(0,243,255,.45)"; c.lineWidth = 1.5 * dpr;
      c.setLineDash([6 * dpr, 6 * dpr]);
      c.beginPath(); c.moveTo(me.x * k, me.y * k);
      c.lineTo(this.target.x * k, this.target.y * k); c.stroke();
      c.setLineDash([]);
    }
    // Destination reticle (theme line icon style).
    const tx = this.target.x * k, ty = this.target.y * k, R = 14 * dpr;
    c.strokeStyle = "#00ff9d"; c.lineWidth = 2 * dpr; c.lineCap = "round";
    c.beginPath(); c.arc(tx, ty, R, 0, Math.PI * 2); c.stroke();
    c.beginPath();
    c.moveTo(tx - R * 1.5, ty); c.lineTo(tx - R * 0.5, ty);
    c.moveTo(tx + R * 0.5, ty); c.lineTo(tx + R * 1.5, ty);
    c.moveTo(tx, ty - R * 1.5); c.lineTo(tx, ty - R * 0.5);
    c.moveTo(tx, ty + R * 0.5); c.lineTo(tx, ty + R * 1.5);
    c.stroke();
    dot(this.target.x, this.target.y, 2.4, "#00ff9d");
    const cd = document.getElementById("warp-map-cd");
    if (cd) {
      const remain = this.cdRemainSec();
      cd.textContent = remain > 0 ? remain.toFixed(1) + "s" : "";
    }
  },

  // uifix21: press state machine. Root causes of the phone warp
  // bug: (1) >24px thumb drift before 400ms permanently killed
  // that press (finger still down, no re-arm, no feedback);
  // (2) press only registered if the button itself got the
  // pointerdown — any overlay above it silently ate the touch;
  // (3) Android long-press pointercancel/contextmenu could kill
  // the timer. Now: coordinate-based window capture fallback,
  // drift re-anchors instead of cancelling, cancel-after-hold
  // opens the map, progress ring shows the press registering.
  _inRadar(x, y, margin = 18) {
    const r = this.radarRect();
    return x >= r.x - margin && x <= r.x + r.size + margin &&
           y >= r.y - margin && y <= r.y + r.size + margin;
  },
  _setRing(p) {
    const btn = document.getElementById("radar-warp-btn");
    if (btn) btn.style.setProperty("--press-p", String(Math.max(0, Math.min(1, p))));
  },
  _stopPress(btn) {
    clearTimeout(this.longTimer);
    clearInterval(this._ringTimer);
    this._setRing(0);
    btn?.classList.remove("pressing");
  },
  _startPress(e, btn) {
    // multi-touch guard: one warp pointer at a time
    if (!this.inBattle() || this.open || this.pointerId !== null) return false;
    this.pointerId = e.pointerId;
    this.pressX = this.lastX = e.clientX;
    this.pressY = this.lastY = e.clientY;
    this.pressAt = performance.now();
    btn.classList.add("pressing");
    clearTimeout(this.longTimer);
    clearInterval(this._ringTimer);
    this._setRing(0.02);
    this._ringTimer = setInterval(() => {
      this._setRing((performance.now() - this.pressAt) / RADAR_LONG_PRESS_MS);
    }, 16);
    this.longTimer = setTimeout(() => {
      const r = this.radarRect();
      const world = {
        x: (this.pressX - r.x) / r.size * MAP_SIZE,
        y: (this.pressY - r.y) / r.size * MAP_SIZE
      };
      this._stopPress(btn);
      this.openMap({ world }); // clear ring even on cd fail
    }, RADAR_LONG_PRESS_MS);
    return true;
  },
  bind() {
    const btn = document.getElementById("radar-warp-btn");
    if (!btn || btn._radarBound) return;
    btn._radarBound = true;
    btn.addEventListener("pointerdown", e => {
      if (this._startPress(e, btn)) { e.preventDefault(); e.stopPropagation(); }
    });
    // Overlay-proof fallback: if some HUD layer sits over the
    // radar and eats the button's pointerdown, a press whose
    // coordinates land on the radar still arms the long-press.
    window.addEventListener("pointerdown", e => {
      if (e.target === btn || btn.contains(e.target)) return;
      if (this.inBattle() && !this.open && this._inRadar(e.clientX, e.clientY))
        this._startPress(e, btn);
    }, true);
    window.addEventListener("pointermove", e => {
      if (e.pointerId !== this.pointerId) return;
      if (!this.open) {
        if (this._inRadar(e.clientX, e.clientY, 44)) {
          // Thumb drift while holding: re-anchor, never kill.
          this.pressX = this.lastX = e.clientX;
          this.pressY = this.lastY = e.clientY;
        } else {
          // Finger slid well away from radar: abandon press,
          // but a fresh press can re-arm immediately.
          this._stopPress(btn);
          this.pointerId = null;
        }
        return;
      }
      const cv = document.getElementById("warp-map");
      const rect = cv?.getBoundingClientRect();
      if (rect && e.pointerType === "mouse" &&
          e.clientX >= rect.left && e.clientX <= rect.right &&
          e.clientY >= rect.top && e.clientY <= rect.bottom) {
        this.target = this.clampTarget(
          (e.clientX - rect.left) / rect.width * MAP_SIZE,
          (e.clientY - rect.top) / rect.height * MAP_SIZE);
      } else if (rect) {
        // Touch drag: relative movement scaled to enlarged map.
        const scale = MAP_SIZE / Math.max(1, rect.width);
        this.target = this.clampTarget(
          this.target.x + (e.clientX - this.lastX) * scale,
          this.target.y + (e.clientY - this.lastY) * scale);
      }
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.draw();
    }, { passive: true });
    const release = (e, cancelled) => {
      if (e.pointerId !== this.pointerId) return;
      const heldMs = performance.now() - this.pressAt;
      this._stopPress(btn);
      if (!this.open) {
        this.pointerId = null;
        // Android long-press can deliver pointercancel (context
        // menu / system gesture) instead of letting the timer
        // fire: a hold that clearly meant warp opens the map;
        // player then taps/drags on it and releases to confirm.
        if (cancelled && heldMs >= 250 && this.inBattle()) {
          const r = this.radarRect();
          this.openMap({ world: {
            x: (this.pressX - r.x) / r.size * MAP_SIZE,
            y: (this.pressY - r.y) / r.size * MAP_SIZE } });
          return;
        }
        // Short tap: hint only (throttled), never teleports.
        const now = performance.now();
        if (!cancelled && this.inBattle() && now - this._hintAt > 4000) {
          this._hintAt = now;
          this.toast("長按雷達地圖傳送", "Long-press the radar to warp");
        }
        return;
      }
      const cancelEl = document.getElementById("warp-cancel-zone");
      const cr = cancelEl?.getBoundingClientRect();
      const inCancel = cr && e.clientX >= cr.left && e.clientX <= cr.right &&
        e.clientY >= cr.top && e.clientY <= cr.bottom;
      this.pointerId = null;
      if (cancelled) return; // pointercancel after open: keep map, re-touch to drag
      if (inCancel) this.cancel();
      else this.confirm();
    };
    window.addEventListener("pointerup", e => release(e, false));
    window.addEventListener("pointercancel", e => release(e, true));
    // Mouse click-drag directly on enlarged map (keyboard-opened).
    const cv = document.getElementById("warp-map");
    cv?.addEventListener("pointerdown", e => {
      if (!this.open || this.pointerId !== null) return; // second finger cannot hijack
      e.preventDefault();
      this.pointerId = e.pointerId;
      this.lastX = e.clientX; this.lastY = e.clientY;
      const rect = cv.getBoundingClientRect();
      this.target = this.clampTarget(
        (e.clientX - rect.left) / rect.width * MAP_SIZE,
        (e.clientY - rect.top) / rect.height * MAP_SIZE);
      this.draw();
    });
    // uifix12 warp bug: Android long-press fires contextmenu (with
    // haptic vibrate) — preventDefault ONLY, never cancel the warp.
    document.getElementById("teleport-overlay")
      ?.addEventListener("contextmenu", e => e.preventDefault());
    btn.addEventListener("contextmenu", e => e.preventDefault());
    document.getElementById("tp-close-btn")
      ?.addEventListener("click", () => this.cancel());
    window.addEventListener("keydown", e => {
      if (!this.open) return;
      const step = e.shiftKey ? 60 : 240;
      if (e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); this.cancel(); }
      else if (e.code === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); this.confirm(); }
      else if (e.code.startsWith("Arrow")) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.code === "ArrowLeft") this.target.x -= step;
        if (e.code === "ArrowRight") this.target.x += step;
        if (e.code === "ArrowUp") this.target.y -= step;
        if (e.code === "ArrowDown") this.target.y += step;
        this.target = this.clampTarget(this.target.x, this.target.y);
        this.draw();
      }
    }, true);
    window.addEventListener("blur", () => {
      this._stopPress(btn);
      if (this.open) this.cancel(); else this.pointerId = null;
    });
    // Radar button visibility + cooldown (cheap 200ms poll).
    setInterval(() => {
      const b = document.getElementById("radar-warp-btn");
      if (!b) return;
      if (this.open && !this.inBattle()) this.cancel(); // death/end leak guard
      const show = this.inBattle() || this.open;
      b.classList.toggle("hidden", !show);
      const remain = this.cdRemainSec();
      b.classList.toggle("on-cd", remain > 0);
      const sec = b.querySelector(".radar-cd-sec");
      if (sec) sec.textContent = remain > 0 ? Math.ceil(remain) + "" : "";
    }, 200);
  }
};
// Compatibility shims (old names used by ui.js/engine-core/tests).
function openWarpMap() { return RadarWarp.openMap(null); }
function openTeleportGrid() { return openWarpMap(); }
function closeTeleportGrid() { RadarWarp.cancel(); }
function buildTeleportGrid() { /* uifix11: grid retired, radar map instead */ }
if (typeof document !== "undefined") {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", () => RadarWarp.bind());
  else RadarWarp.bind();
}

bindClick("start-btn", () => {
  if (typeof NeonChaos !== "undefined") { NeonChaos.mode = "classic"; NeonChaos.pendingBuild = null; }
  OrientationMgr.applyOnBattleStart();
  document.getElementById("menu-overlay")?.classList.add("hidden");
  state = "PLAY";
  InputSys.reset();
  initRun();
  if (typeof DiySys !== "undefined") DiySys.applyLayout();
  syncBodyStateAttr();
});

bindPress("hud-exit-btn", () => {
  if (state !== "PLAY") return;
  InputSys.reset();
  state = "PAUSE";
  syncBodyStateAttr();
  const pw = document.getElementById("pause-wave-txt"); if (pw) pw.textContent = wave;
  const pc = document.getElementById("pause-coins-txt"); if (pc) pc.textContent = runCoins;
  document.getElementById("pause-overlay")?.classList.remove("hidden");
});

