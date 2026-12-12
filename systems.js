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
const OrientationMgr = {
  requestLandscape() {
    try {
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock("landscape").catch(() => {});
      }
    } catch (e) {}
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

    GodMode.syncUI();
  }
};