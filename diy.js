// ============================================================
// NEON OVERDRIVE ONLINE // diy.js
// DIY 工坊：純按鍵佈局（戰前限定），彈幕固定跟隨機體身份
// ============================================================

// ==================== DIY ====================
const DiySys = {
  // ===== Combat button layout (size + position, persisted) =====
  LAYOUT_BUTTONS: [
    { id: "parry-btn", key: "layout_parry" },
    { id: "nova-btn", key: "layout_nova" },
    { id: "dash-btn", key: "layout_warp" },
    { id: "afk-Quick-btn", key: "layout_afk" },
    { id: "hud-exit-btn", key: "layout_pause" },
    { id: "hud-afk-btn", key: "layout_hud_afk" },
    { id: "hud-diy-btn", key: "layout_hud_diy" },
    { id: "hud-settings-btn", key: "layout_hud_settings" },
    { id: "hud-fullscreen-btn", key: "layout_hud_fullscreen" },
    { id: "hud-god-btn", key: "layout_hud_god" }
  ],
  _layoutSelected: "parry-btn",

  _clampLayout(v) {
    const num = (x, lo, hi, dflt) => {
      const n = Number(x);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
    };
    v = (v && typeof v === "object") ? v : {};
    return { scale: num(v.scale, 0.8, 1.6, 1), x: num(v.x, -900, 900, 0), y: num(v.y, -900, 900, 0), opacity: num(v.opacity, 0.25, 1, 1) };
  },

  getLayout(id) {
    if (!SaveSys.data.uiLayout || typeof SaveSys.data.uiLayout !== "object") SaveSys.data.uiLayout = {};
    return this._clampLayout(SaveSys.data.uiLayout[id]);
  },

  applyLayout() {
    const vw = window.innerWidth, vh = window.innerHeight, M = 16; // safe edge >=16px
    this.LAYOUT_BUTTONS.forEach(b => {
      const el = document.getElementById(b.id);
      if (!el) return;
      const v = this.getLayout(b.id);
      el.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`;
      // CSS var, not inline opacity: inline opacity (even 1) used to
      // override .skill-btn.on-cd dimming permanently.
      el.style.opacity = "";
      el.style.setProperty("--diy-opacity", String(v.opacity));
      // After rotate, a saved offset can push the button off-screen.
      // Nudge the *rendered* position back inside (saved x/y unchanged,
      // so rotating back restores the user's layout).
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return; // hidden: clamp on next resize/show
      let dx = 0, dy = 0;
      if (r.left < M) dx = M - r.left;
      else if (r.right > vw - M) dx = (vw - M) - r.right;
      if (r.top < M) dy = M - r.top;
      else if (r.bottom > vh - M) dy = (vh - M) - r.bottom;
      if (dx || dy) {
        el.style.transform = `translate(${v.x + dx}px, ${v.y + dy}px) scale(${v.scale})`;
      }
    });
  },

  setLayout(id, patch) {
    if (!SaveSys.data.uiLayout || typeof SaveSys.data.uiLayout !== "object") SaveSys.data.uiLayout = {};
    SaveSys.data.uiLayout[id] = this._clampLayout(Object.assign({}, this.getLayout(id), patch));
    SaveSys.save();
    this.applyLayout();
    return SaveSys.data.uiLayout[id];
  },

  resetLayout() {
    SaveSys.data.uiLayout = {};
    SaveSys.save();
    this.applyLayout();
    this.syncLayoutControls();
  },

  syncLayoutControls() {
    if (!this.LAYOUT_BUTTONS.some(b => b.id === this._layoutSelected)) {
      this._layoutSelected = "parry-btn";
    }
    const sel = document.getElementById("layout-btn-select");
    if (sel && typeof NeonUI !== "undefined") {
      NeonUI.segmented(sel,
        this.LAYOUT_BUTTONS.map(b => ({ value: b.id, label: t(b.key) })),
        this._layoutSelected,
        id => { this._layoutSelected = id; this.syncLayoutControls(); });
      NeonUI.setSegmented(sel, this._layoutSelected);
    }
    const v = this.getLayout(this._layoutSelected);
    const setSlider = (id, val, valId, txt) => {
      const el = document.getElementById(id);
      if (el && typeof NeonUI !== "undefined") NeonUI.setSlider(el, val);
      else if (el) el.dataset.value = String(val);
      const valEl = document.getElementById(valId);
      if (valEl) valEl.textContent = txt;
    };
    setSlider("layout-size-slider", v.scale, "layout-size-val", v.scale.toFixed(2) + "x");
    setSlider("layout-x-slider", v.x, "layout-x-val", String(Math.round(v.x)));
    setSlider("layout-y-slider", v.y, "layout-y-val", String(Math.round(v.y)));
    setSlider("layout-opacity-slider", v.opacity, "layout-opacity-val",
      Math.round(v.opacity * 100) + "%");
  },

  bindLayoutControls() {
    const bindSlider = (id, field, min, max, step, fmt) => {
      const el = document.getElementById(id);
      if (!el || typeof NeonUI === "undefined") return;
      NeonUI.slider(el, {
        min, max, step, value: this.getLayout(this._layoutSelected)[field],
        onInput: val => {
          const v = this.setLayout(this._layoutSelected, { [field]: val });
          const valEl = document.getElementById(id.replace("-slider", "-val"));
          if (valEl) valEl.textContent = fmt(v[field]);
        }
      });
    };
    bindSlider("layout-size-slider", "scale", 0.8, 1.6, 0.05, x => x.toFixed(2) + "x");
    bindSlider("layout-x-slider", "x", -900, 900, 2, x => String(Math.round(x)));
    bindSlider("layout-y-slider", "y", -900, 900, 2, x => String(Math.round(x)));
    bindSlider("layout-opacity-slider", "opacity", 0.25, 1, 0.05,
      x => Math.round(x * 100) + "%");
    const enterBtn = document.getElementById("layout-editor-btn");
    if (enterBtn) enterBtn.onclick = () => this.openLayoutEditor();
    const resetBtn = document.getElementById("layout-reset-btn");
    if (resetBtn) resetBtn.onclick = async () => {
      if (typeof NeonUI !== "undefined" &&
          !(await NeonUI.confirm(t("layout_reset"), { danger: true }))) return;
      this.resetLayout();
      const msg = document.getElementById("layout-msg");
      if (msg) msg.textContent = t("layout_reset_done");
      if (typeof NeonUI !== "undefined") NeonUI.toast(t("layout_reset_done"));
      AudioSys.playPowerup();
    };
    this.syncLayoutControls();
  },

  // ===== Battle lock: DIY is pre-battle only =====
  isBattleLocked() {
    if (typeof MP !== "undefined" && MP.active) return true;
    return typeof state !== "undefined" &&
      ["PLAY", "PAUSE", "LEVEL_UP", "GAMEOVER"].includes(state);
  },
  syncLockButtons() {
    const locked = this.isBattleLocked();
    ["hud-diy-btn", "mp-diy-btn", "pause-diy-btn"].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle("diy-locked", locked);
      el.setAttribute("aria-disabled", locked ? "true" : "false");
    });
    return locked;
  },
  open() {
    if (this.isBattleLocked()) {
      this.syncLockButtons();
      if (typeof NeonUI !== "undefined" && NeonUI.toast &&
          typeof t === "function") NeonUI.toast(t("msg_diy_battle_locked"), "gold");
      if (typeof AudioSys !== "undefined") AudioSys.playHit();
      return false;
    }
    document.getElementById("diy-overlay")?.classList.remove("hidden");
    this.init();
    return true;
  },
  // Force-close on battle transitions so the overlay/editor can
  // never get stuck over a match.
  closeForBattle() {
    document.getElementById("diy-overlay")?.classList.add("hidden");
    if (typeof this.closeLayoutEditor === "function") this.closeLayoutEditor();
    if (typeof returnToPause !== "undefined") returnToPause = false;
    if (typeof resumePlayOnClose !== "undefined") resumePlayOnClose = false;
    this.syncLockButtons();
  },

  init() {
    this.bindInputs();
    this.bindLayoutControls();
    this.applyLayout();
    this.syncLockButtons();
  },

  bindInputs() {
    const saveBtn = document.getElementById("diy-save-btn");
    if (!saveBtn) return;
    saveBtn.onclick = () => {
      // Layout fields apply + autosave instantly; the button is the
      // explicit confirm: achievement, toast, then close.
      SaveSys.save();
      if (typeof AchievementSys !== "undefined") AchievementSys.unlock("diy_creator");
      AudioSys.playPowerup();
      if (typeof NeonUI !== "undefined") NeonUI.toast(t("msg_diy_saved"), "gold");
      if (typeof handleSubModalClose === "function") handleSubModalClose("diy-overlay");
      else document.getElementById("diy-overlay")?.classList.add("hidden");
    };
  }
};

