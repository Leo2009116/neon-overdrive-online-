// ============================================================
// NEON OVERDRIVE ONLINE // afk.js
// 成就 + AFK 系統，由 systems.js 拆出
// ============================================================

// ==================== 成就 ====================
const AchievementSys = {
  unlock(id) {
    if (GodMode.isRewardBlocked()) return;
    const data = SaveSys.data;
    if (!data.achievements) data.achievements = [];
    if (data.achievements.includes(id)) return;
    data.achievements.push(id);
    const ach = ACHIEVEMENTS_LIST.find(a => a.id === id);
    if (ach) {
      if (!GodMode.infiniteCoins) data.coins += ach.reward;
      this.showToast(ach);
    }
    SaveSys.save();
  },
  showToast(ach) {
    const toast = document.getElementById("ach-toast");
    if (!toast) return;
    const iconEl = document.getElementById("ach-toast-icon");
    const titleEl = document.getElementById("ach-toast-title");
    if (iconEl) iconEl.textContent = ach.icon;
    if (titleEl) titleEl.textContent = SaveSys.data.lang === "en" ? ach.en : ach.zh;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3000);
  },
  render() {
    const box = document.getElementById("ach-container");
    if (!box) return;
    const isEn = SaveSys.data.lang === "en";
    box.innerHTML = "";
    ACHIEVEMENTS_LIST.forEach(a => {
      const unlocked = SaveSys.data.achievements?.includes(a.id);
      const div = document.createElement("div");
      div.className = "ach-item" + (unlocked ? " unlocked" : "");
      div.innerHTML = `
        <div class="ach-icon">${a.icon}</div>
        <div style="flex:1;">
          <div style="font-weight:800;font-size:.85rem;">${isEn ? a.en : a.zh}</div>
          <div style="font-size:.7rem;color:var(--text-muted);">${isEn ? a.descEn : a.descZh}</div>
          <div style="font-size:.72rem;color:var(--warning);font-weight:800;margin-top:2px;">+₵${a.reward}</div>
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
    if (this.autoBattle) AfkSys.updateUI();
  },

  toggleAutoBattle() { this.setAutoBattle(!this.autoBattle); },

  getElapsedMs() {
    const last = SaveSys.data.lastAfkClaimTime || Date.now();
    return Math.max(0, Math.min(this.MAX_HOURS * 3600 * 1000, Date.now() - last)); // clock skew guard
  },

  getRatePerMin() {
    const greed = SaveSys.data.greedLvl || 0;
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
    if (!GodMode.infiniteCoins) SaveSys.data.coins += reward;
    SaveSys.data.lastAfkClaimTime = Date.now();
    SaveSys.save();
    AudioSys.playCoin();
    this.updateUI();
    document.getElementById("afk-overlay")?.classList.add("hidden");
    updateMenuText();
    renderShop();
  }
};

