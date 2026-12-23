;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix54-test");
// ============================================================
// NEON OVERDRIVE ONLINE // gacha.js
// ============================================================

const GachaSys = {
  COST_SINGLE: 150,
  COST_TEN: 1350,

  getRates() {
    const luck = Math.max(1, GodMode.luckMult || 1);
    let ur = 0.05 * luck;
    let ssr = 0.15 * luck;
    const totalRare = ur + ssr;
    if (totalRare > 0.9) {
      const scale = 0.9 / totalRare;
      ur *= scale; ssr *= scale;
    }
    const remaining = 1 - ur - ssr;
    return { UR: ur, SSR: ssr, SR: remaining * (30 / 80), R: remaining * (50 / 80) };
  },

  rollRarity() {
    const rates = this.getRates();
    const roll = Math.random();
    let acc = 0;
    for (const rarity of ["UR", "SSR", "SR", "R"]) {
      acc += rates[rarity];
      if (roll < acc) return rarity;
    }
    return "R";
  },

  getUnlockedIds() { return SaveSys.data.unlockedSkins || []; },

  rollGuaranteedLocked() {
    const locked = HULL_SKINS.filter(s =>
      (s.rarity === "UR" || s.rarity === "SSR") && !this.getUnlockedIds().includes(s.id)
    );
    if (locked.length === 0) return null;
    return this.makeSkinReward(locked[Math.floor(Math.random() * locked.length)]);
  },

  makeSkinReward(skin) {
    return {
      type: "SKIN", skinId: skin.id,
      skinName: SaveSys.data.lang === "en" ? skin.nameEn : skin.nameZh,
      rarity: skin.rarity
    };
  },

  rollOne() {
    if (GodMode.gachaGuarantee) {
      const forced = this.rollGuaranteedLocked();
      if (forced) return forced;
    }
    const rarity = this.rollRarity();
    if (rarity === "UR" || rarity === "SSR") {
      const pool = HULL_SKINS.filter(s => s.rarity === rarity);
      return this.makeSkinReward(pool[Math.floor(Math.random() * pool.length)]);
    }
    if (rarity === "SR") {
      // SR = a BASE plane copy -> constellation for that plane.
      const pool = HULL_SKINS.filter(s => s.rarity === "BASE");
      const reward = this.makeSkinReward(pool[Math.floor(Math.random() * pool.length)]);
      reward.rarity = "SR";
      return reward;
    }
    return { type: "COINS", amount: 80, rarity };
  },

  // Duplicate plane -> constellation +1 (C1..C6). Beyond C6 -> coins.
  // Mutates reward with outcome: "new" | "cons" | "maxed".
  applyReward(reward) {
    if (!reward) return reward;
    if (reward.type === "SKIN") {
      const d = SaveSys.data;
      if (!d.constellations || typeof d.constellations !== "object") d.constellations = {};
      const owned = d.unlockedSkins.includes(reward.skinId);
      const cur = ConstellationSys.clampLevel(d.constellations[reward.skinId]);
      if (!owned) {
        d.unlockedSkins.push(reward.skinId);
        reward.outcome = "new"; reward.consLevel = 0;
      } else if (cur < ConstellationSys.MAX) {
        d.constellations[reward.skinId] = cur + 1;
        reward.outcome = "cons"; reward.consLevel = cur + 1;
        reward.nodeName = ConstellationSys.nodeName(reward.skinId, cur + 1, d.lang);
        if (cur + 1 >= 6 && typeof AchievementSys !== "undefined") {
          AchievementSys.unlock("cons_c6");
        }
      } else {
        // Conversion EV must stay below pull cost (was +325/pull profit at all-C6).
        const conv = reward.rarity === "UR" ? 500 : reward.rarity === "SSR" ? 250 : 80;
        reward.outcome = "maxed"; reward.consLevel = ConstellationSys.MAX;
        reward.convertCoins = conv;
        if (!GodMode.infiniteCoins) d.coins += conv;
        if (typeof AchievementSys !== "undefined") AchievementSys.unlock("cons_c6");
      }
      if (reward.rarity === "UR") AchievementSys.unlock("gacha_ur");
    } else if (reward.type === "COINS") {
      if (!GodMode.infiniteCoins) SaveSys.data.coins += reward.amount;
    }
    return reward;
  },

  roll(free = false) {
    if (!free && !GodMode.infiniteCoins) {
      if (SaveSys.data.coins < this.COST_SINGLE) { AudioSys.playHit(); return null; }
      SaveSys.data.coins -= this.COST_SINGLE;
    }
    const reward = this.rollOne();
    this.applyReward(reward);
    SaveSys.save();
    return reward;
  },

  rollTen() {
    if (!GodMode.infiniteCoins) {
      if (SaveSys.data.coins < this.COST_TEN) { AudioSys.playHit(); return null; }
      SaveSys.data.coins -= this.COST_TEN;
    }
    const results = [];
    let hasSRPlus = false;
    for (let i = 0; i < 10; i++) {
      const reward = this.rollOne();
      if (reward.rarity !== "R") hasSRPlus = true;
      results.push(reward);
      this.applyReward(reward);
    }
    if (!hasSRPlus) {
      // Ten-pull pity: slot 10 becomes a guaranteed SR (base plane
      // copy -> constellation). Original R coins stay granted.
      const pool = HULL_SKINS.filter(s => s.rarity === "BASE");
      const pity = this.makeSkinReward(pool[Math.floor(Math.random() * pool.length)]);
      pity.rarity = "SR";
      this.applyReward(pity);
      results[9] = pity;
    }
    SaveSys.save();
    return results;
  }
};

function showGachaResult(r) {
  const box = document.getElementById("gacha-results");
  if (!box || !r) return;
  const placeholder = box.querySelector("[data-i18n='gacha_empty']");
  if (placeholder) placeholder.remove();

  const isEn = SaveSys.data.lang === "en";
  const div = document.createElement("div");
  div.className = `gacha-item rarity-${r.rarity}` + (r.outcome === "cons" ? " gacha-cons-up" : "");
  if (r.type === "SKIN") {
    if (r.outcome === "new") {
      div.textContent = `${r.rarity}: ${r.skinName} ${isEn ? "NEW! C0" : "新機體！C0"}`;
    } else if (r.outcome === "cons") {
      div.textContent = `${r.rarity}: ${r.skinName} ◆ C${r.consLevel} ${isEn ? "Constellation" : "命座"}「${r.nodeName || ""}」`;
    } else if (r.outcome === "maxed") {
      div.textContent = `${r.rarity}: ${r.skinName} C6 MAX → +${r.convertCoins}₵`;
    } else {
      div.textContent = `${r.rarity}: ${r.skinName}`;
    }
  } else {
    div.textContent = `${r.rarity}: +${r.amount}₵`;
  }
  box.appendChild(div);
  AudioSys.playCoin();
}
