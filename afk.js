// ============================================================
// NEON OVERDRIVE ONLINE // afk.js
// 成就 + AFK 系統，由 systems.js 拆出
// ============================================================

// ==================== 成就 ====================
// Rewards auto-pay on unlock (incl. infiniteCoins: the grant is
// real balance, spend-bypass never eats it) and are recorded in
// achievementsClaimed so the page can show PAID vs LOCKED.
const AchievementSys = {
  _toastQueue: [],
  _toastShowing: false,
  _toastTimer: null,

  unlock(id) {
    const ach = (typeof ACHIEVEMENTS_LIST !== "undefined" ? ACHIEVEMENTS_LIST : [])
      .find(a => a.id === id);
    if (!ach) return false; // validate id: unknown ids never persist/pay
    if (typeof GodMode !== "undefined" && GodMode.isRewardBlocked()) return false;
    const data = SaveSys.data;
    if (!Array.isArray(data.achievements)) data.achievements = [];
    if (!Array.isArray(data.achievementsClaimed)) data.achievementsClaimed = [];
    const already = data.achievements.includes(id);
    if (already && data.achievementsClaimed.includes(id)) return false;
    if (!already) data.achievements.push(id);
    // Auto-grant always (also retro-pays an unlocked-but-unclaimed
    // entry), clamped to the save coin ceiling.
    const reward = Math.max(0, Math.floor(Number(ach.reward) || 0));
    data.coins = Math.max(0, Math.min(999999999,
      Math.floor(Number(data.coins) || 0) + reward));
    data.achievementsClaimed.push(id);
    SaveSys.save();
    if (!already) this.showToast(ach); // retro-pay silently, never re-pop
    if (typeof updateMenuText === "function") updateMenuText();
    return true;
  },

  showToast(ach) {
    if (!ach) return;
    this._toastQueue.push(ach);
    if (!this._toastShowing) this._nextToast();
  },

  _nextToast() {
    const ach = this._toastQueue.shift();
    const toast = document.getElementById("ach-toast");
    if (!ach || !toast) { this._toastShowing = false; return; }
    this._toastShowing = true;
    const iconEl = document.getElementById("ach-toast-icon");
    const titleEl = document.getElementById("ach-toast-title");
    const rewardEl = document.getElementById("ach-toast-reward");
    if (iconEl) iconEl.innerHTML = typeof NeonIcon === "function" ? NeonIcon(ach.icon, "nicon-lg") : "";
    if (titleEl) titleEl.textContent = SaveSys.data.lang === "en" ? ach.en : ach.zh;
    if (rewardEl) {
      rewardEl.textContent = "+₵" + Math.max(0, Math.floor(Number(ach.reward) || 0)) +
        " · " + t("ach_paid");
    }
    toast.classList.add("show");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      toast.classList.remove("show");
      // Brief gap so queued unlocks read as separate toasts.
      setTimeout(() => this._nextToast(), 260);
    }, 3000);
  },

  render() {
    const box = document.getElementById("ach-container");
    if (!box) return;
    const isEn = SaveSys.data.lang === "en";
    const unlockedIds = Array.isArray(SaveSys.data.achievements) ? SaveSys.data.achievements : [];
    const claimedIds = Array.isArray(SaveSys.data.achievementsClaimed)
      ? SaveSys.data.achievementsClaimed : [];
    const total = ACHIEVEMENTS_LIST.length;
    const done = ACHIEVEMENTS_LIST.filter(a => unlockedIds.includes(a.id)).length;
    box.innerHTML = "";
    const summary = document.createElement("div");
    summary.className = "ach-summary";
    summary.style.gridColumn = "1/-1";
    summary.innerHTML = `<span>${done}/${total}</span>` +
      `<span class="ach-progress" style="flex:1;margin:0;"><span class="ach-progress-fill" style="display:block;width:${total ? Math.round(done / total * 100) : 0}%"></span></span>` +
      `<span>${total ? Math.round(done / total * 100) : 0}%</span>`;
    box.appendChild(summary);
    ACHIEVEMENTS_LIST.forEach(a => {
      const unlocked = unlockedIds.includes(a.id);
      const paid = unlocked && claimedIds.includes(a.id);
      const div = document.createElement("div");
      div.className = "ach-item" + (paid ? " unlocked paid" : unlocked ? " unlocked" : " locked");
      div.innerHTML = `
        <div class="ach-icon">${typeof NeonIcon === "function" ? NeonIcon(a.icon) : ""}</div>
        <div class="ach-body">
          <div class="ach-name">${isEn ? a.en : a.zh}</div>
          <div class="ach-desc">${isEn ? a.descEn : a.descZh}</div>
          <div class="ach-meta">
            <span class="ach-reward">${t("ach_reward")} +₵${a.reward}</span>
            <span class="ach-state${paid ? " paid" : ""}">${paid ? t("ach_paid") : unlocked ? t("ach_reward") : t("ach_locked")}</span>
          </div>
          <div class="ach-progress"><div class="ach-progress-fill" style="width:${unlocked ? 100 : 0}%"></div></div>
        </div>
      `;
      box.appendChild(div);
    });
  }
};

// ==================== AFK 系統 ====================
const AfkSys = {
  autoBattle: false,
  RATE_PER_MIN: 10,
  MAX_HOURS: 12,

  setAutoBattle(on) {
    if (on && typeof MP !== "undefined" && MP.active && MP.afkDisabled) on = false;
    this.autoBattle = !!on;
    const btn = document.getElementById("hud-afk-btn");
    if (btn) { btn.textContent = this.autoBattle ? "◈ AFK: ON" : "◈ AFK: OFF"; btn.classList.toggle("afk-active-pill", this.autoBattle); }
    const quick = document.getElementById("afk-Quick-btn");
    if (quick) quick.classList.toggle("afk-on", this.autoBattle);
    const mpBtn = document.getElementById("mp-afk-btn");
    if (mpBtn) { mpBtn.textContent = this.autoBattle ? "◈ AFK: ON" : "◈ AFK: OFF"; mpBtn.classList.toggle("afk-active-pill", this.autoBattle); }
    if (typeof MP !== "undefined" && MP.active) MP.setAfk(this.autoBattle);
    if (this.autoBattle) {
      AfkSys.updateUI();
      // AFK must never sit stuck on the pick-3 modal.
      if (typeof autoResolveLevelUp === "function") autoResolveLevelUp();
    }
  },

  toggleAutoBattle() { this.setAutoBattle(!this.autoBattle); },

  getElapsedMs() {
    const last = SaveSys.data.lastAfkClaimTime || Date.now();
    return Math.max(0, Math.min(this.MAX_HOURS * 3600 * 1000, Date.now() - last)); // clock skew guard
  },

  getRatePerMin() {
    const max = (typeof ArmorySys !== "undefined" && ArmorySys.def("greedLvl"))
      ? ArmorySys.def("greedLvl").max : 10;
    const greed = Math.max(0, Math.min(max, Math.floor(Number(SaveSys.data.greedLvl) || 0)));
    return this.RATE_PER_MIN * (1 + greed * 0.2);
  },

  getPendingReward() {
    const ms = this.getElapsedMs();
    return Math.floor((ms / 60000) * this.getRatePerMin());
  },

  updateUI() {
    const reward = document.getElementById("afk-reward-txt");
    if (reward) reward.textContent = this.getPendingReward();
    const rate = document.getElementById("afk-rate-txt");
    if (rate) rate.textContent = this.getRatePerMin().toFixed(0) + " ₵ / min";
    const time = document.getElementById("afk-time-txt");
    if (time) {
      const ms = this.getElapsedMs();
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      time.textContent = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
    const badge = document.getElementById("afk-menu-badge");
    if (badge) badge.textContent = this.getPendingReward();
  },

  claim(mult) {
    const reward = this.getPendingReward() * mult;
    if (reward <= 0) {
      AudioSys.playHit();
      return;
    }
    if (!GodMode.infiniteCoins) SaveSys.data.coins = Math.max(0, Math.min(999999999, Math.floor(Number(SaveSys.data.coins) || 0) + reward));
    SaveSys.data.lastAfkClaimTime = Date.now();
    SaveSys.save();
    AudioSys.playCoin();
    this.updateUI();
    document.getElementById("afk-overlay")?.classList.add("hidden");
    updateMenuText();
    renderShop();
  }
};

