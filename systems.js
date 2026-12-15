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


// ==================== UI transparency (uifix12) ====================
// Slider 0-100% 界面透明度. 65% = uifix9 glass look (alpha scale 1).
// 0% = near-opaque (scale 2.6, alphas capped .96); 100% = max
// transparent (scale .25). Borders/text/icons never fade; the
// background image is never touched.
const UI_TRANSPARENCY_DEFAULT = 65;
function uiTransparencyClamp(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : UI_TRANSPARENCY_DEFAULT;
}
function uiGlassScale(v) {
  const t = uiTransparencyClamp(v);
  return t <= 65 ? 2.6 - (t / 65) * 1.6 : 1 - ((t - 65) / 35) * 0.75;
}
function applyUiTransparency(v) {
  const t = uiTransparencyClamp(
    v === undefined ? SaveSys?.data?.settings?.uiTransparency : v);
  const scale = uiGlassScale(t);
  if (typeof window !== "undefined") window.__uiGlassScale = scale;
  if (typeof document !== "undefined" && document.documentElement) {
    const root = document.documentElement.style;
    const a = base => Math.max(0.04, Math.min(0.96, base * scale)).toFixed(3);
    root.setProperty("--glass-scale", scale.toFixed(3));
    root.setProperty("--bg-panel", `rgba(6,12,24,${a(0.34)})`);
    root.setProperty("--bg-card", `rgba(10,18,34,${a(0.28)})`);
    root.setProperty("--glass-panel", `rgba(6,12,24,${a(0.34)})`);
    root.setProperty("--glass-sheet", `rgba(8,14,28,${a(0.46)})`);
    root.setProperty("--glass-card", `rgba(10,18,34,${a(0.28)})`);
    root.setProperty("--glass-btn", `rgba(10,18,34,${a(0.24)})`);
    root.setProperty("--glass-chip", `rgba(10,18,34,${a(0.26)})`);
    root.setProperty("--glass-hud", `rgba(6,12,24,${a(0.30)})`);
    root.setProperty("--glass-input", `rgba(4,8,16,${a(0.34)})`);
  }
  const slider = typeof document !== "undefined" &&
    document.getElementById("set-ui-transparency");
  if (slider && Number(slider.value) !== t) slider.value = String(t);
  const val = typeof document !== "undefined" &&
    document.getElementById("set-ui-transparency-val");
  if (val) val.textContent = t + "%";
  return t;
}

// ==================== 設置同步 ====================
const SettingsSys = {
  // Battlefield map (SP reads settings.mapId at initRun; MP host
  // sends it in settings and the server allowlists it). UI marks
  // choices with [data-map="<mapId>"] buttons.
  mapId() {
    const v = SaveSys?.data?.settings?.mapId;
    return (typeof normalizeMapId === "function") ? normalizeMapId(v) : "neon-city";
  },
  setMapId(id) {
    const next = (typeof normalizeMapId === "function") ? normalizeMapId(id) : "neon-city";
    if (!SaveSys.data.settings) SaveSys.data.settings = {};
    SaveSys.data.settings.mapId = next;
    SaveSys.save();
    this.syncUI();
    return next;
  },
  syncUI() {
    const setBtn = (id, on) => {
      const el = document.getElementById(id);
      if (el) { el.textContent = on ? "ON" : "OFF"; }
    };
    setBtn("set-sfx-btn", SaveSys.data.settings.sfx);
    // uifix8: Neon Glow is a user toggle again (default OFF).
    // uifix11: clarity + radar options deleted from settings;
    // HD/HDR + radar minimap stay forced underneath.
    SaveSys.data.settings.showMinimap = true;
    SaveSys.data.settings.qualityMode = "hd";
    const glowOn = SaveSys.data.settings.neonGlow === true; // default OFF (uifix8)
    applyUiTransparency(); // uifix12 slider, live everywhere
    if (document.body) document.body.classList.toggle("no-glow", !glowOn);
    const glowBtn = document.getElementById("set-glow-btn");
    if (glowBtn) { glowBtn.textContent = glowOn ? "ON" : "OFF"; glowBtn.disabled = false; glowBtn.setAttribute("aria-pressed", glowOn ? "true" : "false"); }
    setBtn("set-god-vis-btn", SaveSys.data.settings.showGodBtn);
    setBtn("set-auto-pick-btn", !!SaveSys.data.settings.autoPickUpgrade);
    const autoBtn = document.getElementById("set-auto-pick-btn");
    if (autoBtn) autoBtn.setAttribute("aria-pressed", SaveSys.data.settings.autoPickUpgrade ? "true" : "false");
    if (typeof syncLevelUpAutoToggle === "function") syncLevelUpAutoToggle();
    const mapId = this.mapId();
    document.querySelectorAll("[data-map]").forEach(btn => {
      const on = btn.getAttribute("data-map") === mapId;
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
    if (typeof syncSettingsCollapse === "function") syncSettingsCollapse();
  }
};

// Settings groups collapse (default collapsed, header summary keeps
// current values visible). Keys persist via settings.uiCollapsed.
const SETTINGS_SECTIONS = [
  ["setGeneral", "set-general-collapse-btn", "set-general-collapse-body", "set-general-summary"],
  ["setAccount", "set-account-collapse-btn", "set-account-collapse-body", "set-account-summary"],
  ["setDisplay", "set-display-collapse-btn", "set-display-collapse-body", "set-display-summary"],
  ["setPromo", "set-promo-collapse-btn", "set-promo-collapse-body", "set-promo-summary"],
  ["setAdvanced", "set-advanced-collapse-btn", "set-advanced-collapse-body", "set-advanced-summary"]
];
function syncSettingsCollapse() {
  if (typeof document === "undefined" || !SaveSys?.data) return;
  const s = SaveSys.data.settings || {};
  const onOff = v => v ? "ON" : "OFF";
  const orientKey = { auto: "set_orient_auto", landscape: "set_orient_landscape", portrait: "set_orient_portrait" }[s.orientation] || "set_orient_auto";
  let hotCustom = false;
  try { hotCustom = !!localStorage.getItem("neon_hot_base"); } catch (e) {}
  const promo = (typeof GodMode !== "undefined" && GodMode.isPromoActive && GodMode.isPromoActive())
    ? t("promo_status_ok") : t("promo_status_no");
  const summaries = {
    setGeneral: `SFX ${onOff(s.sfx)} · AUTO ${onOff(s.autoPickUpgrade)}`,
    setAccount: `${SaveSys.data.lang === "en" ? "EN" : "繁體中文"} · ${SaveSys.data.commanderName || t("btn_account")} · DIY`,
    setDisplay: `GLOW ${onOff(s.neonGlow === true)} · ${uiTransparencyClamp(s.uiTransparency)}% · ${t(orientKey)}`,
    setPromo: `${promo} · GOD ${onOff(s.showGodBtn)}`,
    setAdvanced: hotCustom ? t("set_hot_custom") : t("set_hot_local")
  };
  SETTINGS_SECTIONS.forEach(([key, btnId, bodyId, sumId]) => {
    const collapsed = typeof uiCollapsed === "function" ? uiCollapsed(key) : true;
    const btn = document.getElementById(btnId);
    const body = document.getElementById(bodyId);
    const sum = document.getElementById(sumId);
    if (btn) {
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      btn.title = t(collapsed ? "section_expand" : "section_collapse");
    }
    if (body) {
      body.classList.toggle("collapsed", collapsed);
      body.setAttribute("aria-hidden", collapsed ? "true" : "false");
      if ("inert" in body) body.inert = collapsed;
    }
    if (sum) sum.textContent = summaries[key] || "";
  });
}
function toggleSettingsSection(key) {
  if (typeof setUiCollapsed === "function" && typeof uiCollapsed === "function") {
    setUiCollapsed(key, !uiCollapsed(key));
  }
  syncSettingsCollapse();
  // Aux-AI second opinion (Gemini): expanding a group near the
  // bottom must not leave its content off-screen.
  const sec = SETTINGS_SECTIONS.find(([k]) => k === key);
  const btn = sec && document.getElementById(sec[1]);
  if (btn && typeof uiCollapsed === "function" && !uiCollapsed(key) &&
      typeof btn.scrollIntoView === "function") {
    setTimeout(() => btn.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
  }
}