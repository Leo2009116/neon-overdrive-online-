// ============================================================
// NEON OVERDRIVE ONLINE // god.js
// GodMode 特權面板，由 systems.js 拆出
// ============================================================

// ==================== GodMode（特權面板） ====================
const PROMO_CODE = "@qwerty@";
const GodMode = {
  enabled: false,
  invincible: false,
  oneHitKill: false,
  zeroCooldown: false,
  globalMagnet: false,
  infiniteCoins: false,
  infiniteBuildCoins: false,
  gachaGuarantee: false,
  speedMult: 1,
  spawnMult: 1,
  luckMult: 1,
  dmgMult: 1,
  usedThisRun: false,
  promoActive: false,

  constructorInit() {
    try { this.promoActive = localStorage.getItem("neon_promo") === "1"; } catch (e) {}
    if (this.promoActive) this.enabled = true;
  },

  verifyPassword(pass) {
    if (pass === PROMO_CODE) {
      this.promoActive = true;
      this.enabled = true;
      try { localStorage.setItem("neon_promo", "1"); } catch (e) {}
      this.syncUI();
      if (typeof syncBuildModeVisibility === "function") syncBuildModeVisibility();
      return true;
    }
    return false;
  },
  clearPromo() {
    this.promoActive = false;
    this.enabled = false;
    this.disableAll(); // cheats must not survive promo removal
    document.getElementById("god-panel")?.classList.add("hidden");
    try { localStorage.removeItem("neon_promo"); } catch (e) {}
    this.syncUI();
    if (typeof syncBuildModeVisibility === "function") syncBuildModeVisibility();
  },

  redeemPromoCode(code) { return this.verifyPassword(code); },
  isPromoActive() { return this.promoActive; },
  isRewardBlocked() { return !this.promoActive && this.usedThisRun; },
  markUsed() {
    this.usedThisRun = true;
    this.syncUI();
    this.updateBanner();
  },
  disableAll() {
    this.invincible = false;
    this.oneHitKill = false;
    this.zeroCooldown = false;
    this.globalMagnet = false;
    this.infiniteCoins = false;
    this.infiniteBuildCoins = false;
    this.gachaGuarantee = false;
    this.speedMult = 1;
    this.spawnMult = 1;
    this.luckMult = 1;
    this.dmgMult = 1;
    // Keep usedThisRun: turning cheats off at the end must not
    // retroactively make this run reward-eligible.
    this.syncUI();
    this.updateBanner();
  },
  registerSecretTap() {
    this._taps = (this._taps || 0) + 1;
    setTimeout(() => { this._taps = 0; }, 2000);
    if (this._taps >= 5) {
      if (!this.promoActive) {
        const pass = prompt(t("msg_promo_prompt"));
        if (pass && this.verifyPassword(pass)) {
          SaveSys.data.settings.showGodBtn = true;
          SaveSys.save();
          SettingsSys.syncUI();
          alert(t("msg_promo_ok_short"));
        } else if (pass) {
          alert(t("msg_promo_bad_short"));
        }
      } else {
        SaveSys.data.settings.showGodBtn = true;
        SaveSys.save();
        SettingsSys.syncUI();
      }
      this._taps = 0;
    }
  },
  syncUI() {
    const setBtn = (id, on) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = on ? "ON" : "OFF";
        el.classList.toggle("active", on);
      }
    };
    setBtn("god-inv-btn", this.invincible);
    setBtn("god-ohk-btn", this.oneHitKill);
    setBtn("god-cd-btn", this.zeroCooldown);
    setBtn("god-mag-btn", this.globalMagnet);
    setBtn("god-infcoin-btn", this.infiniteCoins);
    setBtn("god-bc-inf-btn", this.infiniteBuildCoins);
    setBtn("god-gacha-guarantee-btn", this.gachaGuarantee);
    const spdBtn = document.getElementById("god-spd-btn");
    if (spdBtn) spdBtn.textContent = this.speedMult + "x";
    const spwBtn = document.getElementById("god-spw-btn");
    if (spwBtn) spwBtn.textContent = this.spawnMult + "x";
    const luckBtn = document.getElementById("god-luck-btn");
    if (luckBtn) luckBtn.textContent = this.luckMult + "x";
    const authBadge = document.getElementById("god-auth-badge");
    if (authBadge) {
      authBadge.textContent = t(this.promoActive ? "god_auth_ok" : "god_auth_no");
      authBadge.style.color = this.promoActive ? "var(--success)" : "var(--danger)";
    }
    const passStatus = document.getElementById("set-god-status");
    if (passStatus) {
      passStatus.textContent = t(this.promoActive ? "promo_status_ok" : "promo_status_no");
      passStatus.style.color = this.promoActive ? "var(--success)" : "var(--text-muted)";
    }
    const hudGodBtn = document.getElementById("hud-god-btn");
    // Promo-only: visibility setting alone never reveals GOD.
    if (hudGodBtn) hudGodBtn.classList.toggle("hidden",
      !(this.promoActive && SaveSys?.data?.settings?.showGodBtn));
    if (typeof syncBuildModeVisibility === "function") syncBuildModeVisibility();
    this.updateBanner();
  },
  updateBanner() {
    const banner = document.getElementById("god-penalty-banner");
    if (!banner) return;
    banner.classList.toggle("hidden", !this.isRewardBlocked());
  }
};
GodMode.constructorInit();

