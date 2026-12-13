// ============================================================
// NEON OVERDRIVE ONLINE // systems.js
// 廣告（停用）、方向管理、設置同步
// ============================================================

// ==================== 廣告（暫時停用） ====================
// ADS_ENABLED=false：所有廣告按鈕已移除，triggerRewardedAd 為 no-op，
// 唔會派獎勵、唔會 block 流程。要恢復廣告：改 true 並由 git history 還原按鈕/overlay。
const ADS_ENABLED = false;
const MonetizationManager = {
  enabled: ADS_ENABLED,
  triggerRewardedAd(onComplete) {
    if (!ADS_ENABLED) return false;
    if (onComplete) onComplete();
    return true;
  }
};

// ==================== 螢幕方向管理 ====================
// auto = 戰鬥中自由 rotate（unlock）；landscape/portrait = 嘗試
// fullscreen + screen.orientation.lock，瀏覽器拒絕就 toast 提示，
// layout 照跟當前方向 adapt，唔用 CSS rotate hack（會搞亂 touch 座標）。
const OrientationMgr = {
  MODES: ["auto", "landscape", "portrait"],
  mode() {
    const m = SaveSys?.data?.settings?.orientation;
    return this.MODES.includes(m) ? m : "auto";
  },
  toast(key) {
    const el = document.getElementById("orient-toast");
    const msg = document.getElementById("set-orient-msg");
    const text = (typeof t === "function") ? t(key) : key;
    if (msg) { msg.textContent = text; msg.style.color = "var(--warning)"; }
    if (el) {
      el.textContent = text;
      el.classList.add("show");
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
    }
  },
  async apply(opts) {
    opts = opts || {};
    const mode = this.mode();
    try {
      if (mode === "auto") {
        if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        if (opts.toast) this.toast("msg_orient_auto");
        return true;
      }
      // Lock needs fullscreen + a user gesture in most browsers.
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock(mode);
        return true;
      }
      throw new Error("orientation.lock unsupported");
    } catch (e) {
      if (opts.toast !== false) this.toast("msg_orient_lock_fail");
      return false;
    }
  },
  setMode(mode) {
    if (!this.MODES.includes(mode)) mode = "auto";
    SaveSys.data.settings.orientation = mode;
    SaveSys.save();
    SettingsSys.syncUI();
    return this.apply({ toast: true });
  },
  applyOnBattleStart() { return this.apply({ toast: true }); },
  // Legacy fullscreen button: fullscreen, then honour the saved mode
  // (auto unlocks instead of forcing landscape).
  async requestLandscape() {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (e) {}
    return this.apply({ toast: false });
  }
};

// ==================== 設置同步 ====================
const SettingsSys = {
  syncUI() {
    const setBtn = (id, on) => {
      const el = document.getElementById(id);
      if (el) { el.textContent = on ? "ON" : "OFF"; }
    };
    setBtn("set-sfx-btn", SaveSys.data.settings.sfx);
    setBtn("set-glow-btn", SaveSys.data.settings.neonGlow);
    setBtn("set-map-btn", SaveSys.data.settings.showMinimap);
    setBtn("set-god-vis-btn", SaveSys.data.settings.showGodBtn);
    setBtn("set-auto-pick-btn", !!SaveSys.data.settings.autoPickUpgrade);
    const autoBtn = document.getElementById("set-auto-pick-btn");
    if (autoBtn) autoBtn.setAttribute("aria-pressed", SaveSys.data.settings.autoPickUpgrade ? "true" : "false");
    if (typeof syncLevelUpAutoToggle === "function") syncLevelUpAutoToggle();
    const quality = (typeof SaveSys !== "undefined" && SaveSys.data.settings.qualityMode) || "auto";
    document.querySelectorAll("[data-quality]").forEach(btn => {
      const on = btn.getAttribute("data-quality") === quality;
      btn.classList.toggle("selected", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const orient = OrientationMgr.mode();
    document.querySelectorAll("[data-orient]").forEach(btn => {
      const on = btn.getAttribute("data-orient") === orient;
      btn.classList.toggle("selected", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });

    GodMode.syncUI();
  }
};