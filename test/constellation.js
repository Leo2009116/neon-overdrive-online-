;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix53-test");
// ============================================================
// NEON OVERDRIVE ONLINE // constellation.js
// 飛機命座 C0-C6：抽獎重複同一隻機 -> 命座 +1（滿 C6 轉星幣）
// 每隻機 6 個節點都係獨特技能，唔係齋加數值。
// Effects 由呢度統一推導，單人 engine 同聯機 host 共用同一套，
// host 只信 skin id + 命座等級（clamp 0-6），唔信 client 報嘅數值。
// ============================================================

const CONSTELLATION_NODES = {
  vanguard: [
    { zh: "霓虹裝甲", en: "Neon Plating", dz: "護盾上限 +25", de: "+25 max shield" },
    { zh: "鏡面格擋", en: "Mirror Parry", dz: "格擋窗口 +40%，反彈傷害 +50%", de: "+40% parry window, +50% reflect damage" },
    { zh: "不屈核心", en: "Unyielding Core", dz: "生命 +20，護盾回復速度 x2", de: "+20 HP, shield regen x2" },
    { zh: "新星護壁", en: "Nova Bulwark", dz: "NOVA 命中回復 25 護盾", de: "NOVA restores 25 shield" },
    { zh: "盾牆火力", en: "Bulwark Fire", dz: "護盾存在時傷害 +12%", de: "+12% damage while shield is up" },
    { zh: "神盾不滅", en: "Aegis Immortal", dz: "致命一擊時以 30% 生命存活（每局/每命一次）", de: "Survive a lethal hit at 30% HP (once per run/life)" }
  ],
  phantom: [
    { zh: "幻影引擎", en: "Phantom Drive", dz: "移動速度 +8%", de: "+8% move speed" },
    { zh: "相位冷卻", en: "Phase Cooldown", dz: "WARP 冷卻 -30%", de: "-30% WARP cooldown" },
    { zh: "弱點獵手", en: "Weakpoint Hunter", dz: "暴擊率 +10%", de: "+10% crit chance" },
    { zh: "殘影炸彈", en: "Afterimage Bomb", dz: "WARP 原地留下爆炸殘影", de: "WARP leaves an exploding afterimage" },
    { zh: "相位突襲", en: "Phase Ambush", dz: "WARP 後 2 秒傷害 +25%", de: "+25% damage for 2s after WARP" },
    { zh: "雙重幻影", en: "Twin Phantom", dz: "WARP 冷卻再 -25%，WARP 重置格擋冷卻", de: "WARP cooldown -25% more; WARP resets parry CD" }
  ],
  starlight: [
    { zh: "貫星彈", en: "Star-piercer", dz: "子彈貫穿 +1", de: "+1 bullet pierce" },
    { zh: "星屑分裂", en: "Stardust Split", dz: "子彈命中 35% 分裂成兩發", de: "Hits have 35% chance to split into two bullets" },
    { zh: "星輝增幅", en: "Starlight Amp", dz: "傷害 +12%", de: "+12% damage" },
    { zh: "引力導引", en: "Gravity Guidance", dz: "子彈輕微自動追蹤敵機", de: "Bullets gently home toward enemies" },
    { zh: "星鏡連鎖", en: "Star-mirror Chain", dz: "格擋反彈傷害 x2 並連鎖附近敵機", de: "Parry reflect x2 and chains to nearby enemies" },
    { zh: "星落回響", en: "Starfall Echo", dz: "NOVA 後再爆一次回響，貫穿再 +1", de: "NOVA echoes a second blast; +1 pierce" }
  ],
  void: [
    { zh: "虛空磁吸", en: "Void Magnet", dz: "拾取範圍 +100，近身敵機輕微緩速", de: "+100 pickup radius, nearby enemies slightly slowed" },
    { zh: "熵蝕彈", en: "Entropy Rounds", dz: "子彈命中緩速敵機", de: "Bullet hits slow enemies" },
    { zh: "坍縮傳送", en: "Collapse Warp", dz: "WARP 原地產生引力爆炸拉扯敵機", de: "WARP leaves a gravity blast that pulls enemies" },
    { zh: "奇點新星", en: "Singularity Nova", dz: "NOVA 將敵機拉向中心，傷害 +20%", de: "NOVA pulls enemies in, +20% damage" },
    { zh: "暗物質盾", en: "Dark Matter Shield", dz: "護盾 +25，命中吸血", de: "+25 shield, hits lifesteal" },
    { zh: "事件視界", en: "Event Horizon", dz: "定期產生黑洞拉扯並傷害周圍敵機", de: "Periodically spawns a damaging black hole" }
  ],
  nova: [
    { zh: "新星冷卻", en: "Nova Cooldown", dz: "NOVA 冷卻 -20%", de: "-20% NOVA cooldown" },
    { zh: "超新星擴張", en: "Supernova Expansion", dz: "NOVA 傷害 +35%，範圍 +20%", de: "+35% NOVA damage, +20% radius" },
    { zh: "新星回春", en: "Nova Renewal", dz: "NOVA 回復 18 生命", de: "NOVA heals 18 HP" },
    { zh: "雙重新星", en: "Twin Nova", dz: "NOVA 後再爆一次 50% 回響", de: "NOVA echoes at 50% power" },
    { zh: "相位新星", en: "Phase Nova", dz: "WARP 原地引爆小型新星", de: "WARP detonates a mini nova at origin" },
    { zh: "終焉超新星", en: "Final Supernova", dz: "NOVA 傷害再 +30%、範圍再 +25% 並燃燒敵機", de: "NOVA +30% damage, +25% radius, ignites enemies" }
  ],
  manta: [
    { zh: "寬翼", en: "Wide Wing", dz: "護盾 +20", de: "+20 shield" },
    { zh: "洋流", en: "Ocean Current", dz: "移動速度 +6%，拾取範圍 +60", de: "+6% speed, +60 pickup radius" },
    { zh: "潮汐", en: "Tide", dz: "每秒回復 0.5 生命", de: "Regenerate 0.5 HP/s" },
    { zh: "深海", en: "Deep Sea", dz: "周圍敵機緩速 20%", de: "Nearby enemies 20% slower" },
    { zh: "巨浪", en: "Great Wave", dz: "NOVA 回復 20 護盾", de: "NOVA restores 20 shield" },
    { zh: "海神", en: "Sea God", dz: "傷害 +12%，護盾再 +20", de: "+12% damage, +20 more shield" }
  ],
};

const ConstellationSys = {
  MAX: 6,
  clampLevel(v) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.max(0, Math.min(this.MAX, n)) : 0;
  },
  levelOf(skinId, saveData) {
    const d = saveData || (typeof SaveSys !== "undefined" ? SaveSys.data : null);
    if (!d || !d.constellations) return 0;
    return this.clampLevel(d.constellations[skinId]);
  },
  nodes(skinId) { return CONSTELLATION_NODES[skinId] || []; },
  nodeName(skinId, level, lang) {
    const n = this.nodes(skinId)[level - 1];
    if (!n) return "";
    return lang === "en" ? n.en : n.zh;
  },

  // Cumulative effects for a plane at constellation `level` (0-6).
  // All values capped by construction — C6 is strong, not instant-win.
  effects(skinId, level) {
    const L = this.clampLevel(level);
    const e = {
      level: L, dmgMult: 1, speedMult: 1, hpBonus: 0, shieldBonus: 0,
      critAdd: 0, critMultAdd: 0, fireDelayMult: 1, pierceAdd: 0, ricochetAdd: 0,
      magnetAdd: 0, coinMult: 1, lifestealKill: 0, lifestealHit: 0, regen: 0,
      shieldRegenMult: 1, parryWindowMult: 1, parryReflectMult: 1, parryHeal: 0, parryChain: 0,
      novaDmgMult: 1, novaRadiusMult: 1, novaCdMult: 1, novaHeal: 0, novaShield: 0,
      novaEcho: 0, novaPull: false, novaSlow: false, novaChain: false, novaBurn: false,
      warpCdMult: 1, warpBomb: 0, warpHeal: 0, warpPull: false, warpResetParry: false,
      afterWarpDmg: 1, droneAdd: 0, splitChance: 0, homing: 0, slowAura: 0, slowAuraR: 260,
      chainChance: 0, critBoom: 0, execute: false, critEvery5: false, aegis: false,
      shieldDmg: 1, slowOnHit: false, periodic: null
    };
    if (L <= 0) return e;
    const at = n => L >= n;
    switch (skinId) {
      case "vanguard":
        if (at(1)) e.shieldBonus += 25;
        if (at(2)) { e.parryWindowMult = 1.4; e.parryReflectMult = 1.5; }
        if (at(3)) { e.hpBonus += 20; e.shieldRegenMult = 2; }
        if (at(4)) e.novaShield = 25;
        if (at(5)) e.shieldDmg = 1.12;
        if (at(6)) e.aegis = true;
        break;
      case "phantom":
        if (at(1)) e.speedMult *= 1.08;
        if (at(2)) e.warpCdMult *= 0.7;
        if (at(3)) e.critAdd += 0.10;
        if (at(4)) e.warpBomb = Math.max(e.warpBomb, 60);
        if (at(5)) e.afterWarpDmg = 1.25;
        if (at(6)) { e.warpCdMult *= 0.75; e.warpResetParry = true; e.speedMult *= 1.04; }
        break;
      case "starlight":
        if (at(1)) e.pierceAdd += 1;
        if (at(2)) e.splitChance = 0.35;
        if (at(3)) e.dmgMult *= 1.12;
        if (at(4)) e.homing = 0.07;
        if (at(5)) { e.parryReflectMult = 2; e.parryChain = 60; }
        if (at(6)) { e.novaEcho = Math.max(e.novaEcho, 0.6); e.pierceAdd += 1; }
        break;
      case "void":
        if (at(1)) { e.magnetAdd += 100; e.slowAura = Math.max(e.slowAura, 0.15); }
        if (at(2)) e.slowOnHit = true;
        if (at(3)) { e.warpBomb = Math.max(e.warpBomb, 40); e.warpPull = true; }
        if (at(4)) { e.novaPull = true; e.novaDmgMult *= 1.2; }
        if (at(5)) { e.shieldBonus += 25; e.lifestealHit = Math.max(e.lifestealHit, 0.03); }
        if (at(6)) e.periodic = "void";
        break;
      case "nova":
        if (at(1)) e.novaCdMult *= 0.8;
        if (at(2)) { e.novaDmgMult *= 1.35; e.novaRadiusMult *= 1.2; }
        if (at(3)) e.novaHeal = Math.max(e.novaHeal, 18);
        if (at(4)) e.novaEcho = Math.max(e.novaEcho, 0.5);
        if (at(5)) e.warpBomb = Math.max(e.warpBomb, 50);
        if (at(6)) { e.novaDmgMult *= 1.3; e.novaRadiusMult *= 1.25; e.novaBurn = true; }
        break;
      case "manta":
        if (at(1)) e.shieldBonus += 20;
        if (at(2)) { e.speedMult *= 1.06; e.magnetAdd += 60; }
        if (at(3)) e.regen += 0.5;
        if (at(4)) e.slowAura = Math.max(e.slowAura, 0.2);
        if (at(5)) e.novaShield = Math.max(e.novaShield, 20);
        if (at(6)) { e.dmgMult *= 1.12; e.shieldBonus += 20; }
        break;
    }
    // Hard caps (MP fairness + balance).
    e.dmgMult = Math.min(e.dmgMult, 1.35);
    e.speedMult = Math.min(e.speedMult, 1.25);
    e.critAdd = Math.min(e.critAdd, 0.25);
    e.novaDmgMult = Math.min(e.novaDmgMult, 1.9);
    e.novaRadiusMult = Math.min(e.novaRadiusMult, 1.6);
    return e;
  }
};
