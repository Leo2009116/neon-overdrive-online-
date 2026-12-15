// ============================================================
// NEON OVERDRIVE ONLINE // chaos.js  (20261215-chaos2)
// 13-feature chaos pack. Pure logic at top (unit-tested in
// tests/chaos-test.mjs via vm), integration below hooks the
// existing SP sim / parry / MP HUD. No parallel systems:
// events ride eventStepSP cadence, fusions ride pick-3 counts,
// boss rides spawnEnemy BOSS, bounty derives from synced kills.
// MP scope (honest): bounty marker/pool/reward-toast derive
// client-side from server/host-synced kills+deaths, so every
// client computes the same leader; the coin reward is paid
// locally to the killer's own save only when *you* land the
// bounty kill (detected via your synced kill count rising
// while the victim was the marked leader). Heat/events/boss
// are SP; co-op boss is a solo encounter with serializable
// state (MP-ready), not server-simulated.
// ============================================================
"use strict";

// ---------- pure logic ----------
function chaosMulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function chaosHashSeed(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function chaosDailySeed(dateStr) { return chaosHashSeed("neon-daily-" + dateStr); }

// Heat: 0..100, tier every 25 (cap 4).
function chaosHeatTier(heat) { return Math.max(0, Math.min(4, Math.floor((heat || 0) / 25))); }
function chaosHeatMods(heat) {
  const tier = chaosHeatTier(heat);
  return {
    tier,
    dmgMult: 1 + 0.12 * tier,        // +48% at tier 4
    coinMult: 1 + 0.5 * tier,        // x3 coins at tier 4
    enemySpeedMult: 1 + 0.06 * tier, // +24% enemy speed
    vulnMult: 1 + 0.10 * tier        // +40% damage taken
  };
}
function chaosCashoutBonus(heat) {
  const tier = chaosHeatTier(heat);
  if (tier < 1) return 0;
  return Math.round(heat * 2 * tier); // tier4/100 heat -> 800 coins
}

// ----- uifix2 lobby enhancements （開始界面強化） -----
// SPLICE/ANCHOR/HEAT/GHOST levels 0-10, bought with coins on the
// start screen, persisted in SaveSys.data.chaosEnh. Effects are
// modest + capped; SP chaos systems only (MP untouched).
const CHAOS_ENH_MAX = 10;
const CHAOS_ENH_DEFS = [
  { id: "splice", icon: "🧬", zh: "基因編輯", en: "Splice" },
  { id: "anchor", icon: "⚓", zh: "維度錨點", en: "Anchor" },
  { id: "heat",   icon: "🔥", zh: "狂熱引擎", en: "Heat" },
  { id: "ghost",  icon: "👻", zh: "幽靈艦隊", en: "Ghost" }
];
function chaosEnhClamp(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(CHAOS_ENH_MAX, n)) : 0;
}
function chaosEnhLevels(raw) {
  const r = (raw && typeof raw === "object") ? raw : {};
  return { splice: chaosEnhClamp(r.splice), anchor: chaosEnhClamp(r.anchor),
           heat: chaosEnhClamp(r.heat), ghost: chaosEnhClamp(r.ghost) };
}
// Cost to go from lvl -> lvl+1 (0 at max). Total/slot ~220k.
function chaosEnhCost(id, lvl) {
  const l = chaosEnhClamp(lvl);
  if (l >= CHAOS_ENH_MAX) return 0;
  return Math.round(1000 * Math.pow(1.65, l) / 10) * 10;
}
function chaosEnhEffects(raw) {
  const L = chaosEnhLevels(raw);
  return {
    levels: L,
    spliceHeatCost: Math.max(8, 15 - L.splice),          // 15 -> 8
    spliceCdSec: 15 * (1 - 0.04 * L.splice),             // 15s -> 9s
    spliceDmgMult: 1 + 0.02 * L.splice,                  // +20% cap
    anchorCdSec: 45 - 2.5 * L.anchor,                    // 45s -> 20s
    anchorDurSec: 60 + 6 * L.anchor,                     // 60s -> 120s
    heatGainMult: 1 + 0.04 * L.heat,                     // +40% cap
    cashoutMult: 1 + 0.05 * L.heat,                      // +50% cap
    ghostHpMult: 1 + 0.08 * L.ghost,                     // +80% cap
    ghostFireTicks: Math.max(60, 105 - 3 * L.ghost),     // 105 -> 75
    ghostFragBonus: Math.floor(L.ghost / 3)              // +0..3 frags
  };
}
function chaosEnhDescribe(id, lvl, en) {
  const cur = chaosEnhEffects({ [id]: lvl });
  const nxt = chaosEnhEffects({ [id]: Math.min(CHAOS_ENH_MAX, chaosEnhClamp(lvl) + 1) });
  const f = {
    splice: e => en ? `Splice ${e.spliceHeatCost}🔥 · CD ${e.spliceCdSec.toFixed(0)}s · gene DMG x${e.spliceDmgMult.toFixed(2)}`
                    : `編輯 ${e.spliceHeatCost}🔥 · 冷卻 ${e.spliceCdSec.toFixed(0)}秒 · 基因傷害 x${e.spliceDmgMult.toFixed(2)}`,
    anchor: e => en ? `Anchor CD ${e.anchorCdSec.toFixed(0)}s · lasts ${e.anchorDurSec}s`
                    : `錨點冷卻 ${e.anchorCdSec.toFixed(0)}秒 · 維持 ${e.anchorDurSec}秒`,
    heat:   e => en ? `Heat gain x${e.heatGainMult.toFixed(2)} · cash-out x${e.cashoutMult.toFixed(2)}`
                    : `狂熱增益 x${e.heatGainMult.toFixed(2)} · Cash Out x${e.cashoutMult.toFixed(2)}`,
    ghost:  e => en ? `Ghost HP x${e.ghostHpMult.toFixed(2)} · fire ${e.ghostFireTicks}t · +${e.ghostFragBonus} frags`
                    : `幽靈 HP x${e.ghostHpMult.toFixed(2)} · 射速 ${e.ghostFireTicks}t · 碎片 +${e.ghostFragBonus}`
  }[id];
  return f ? { cur: f(cur), next: f(nxt) } : { cur: "", next: "" };
}

const CHAOS_FUSIONS = [
  { id: "storm-missiles", needs: ["tesla", "missile"],
    nameZh: "🌩️🚀 風暴飛彈", nameEn: "🌩️🚀 Storm Missiles" },
  { id: "blood-saw", needs: ["orbital", "vamp"],
    nameZh: "🩸🛰️ 血色鋸輪", nameEn: "🩸🛰️ Blood Saw Ring" },
  { id: "refraction", needs: ["pierce", "ricochet"],
    nameZh: "🗡️🪃 滿屏折射", nameEn: "🗡️🪃 Screen Refraction" }
];
function chaosFusionsForCounts(counts) {
  const c = counts || {};
  return CHAOS_FUSIONS.filter(f => f.needs.every(k => (c[k] || 0) > 0)).map(f => f.id);
}

const CHAOS_DEVIL_DEALS = [
  { id: "devil-legendary", zh: "😈 魔鬼交易：傳說武器", en: "😈 Devil Deal: Legendary",
    descZh: "即刻扣一半 HP，換多重+穿透+彈射各+1、傷害+40%",
    descEn: "Lose half HP now: +1 multishot/pierce/ricochet, +40% DMG" },
  { id: "devil-greed", zh: "😈 魔鬼交易：貪婪詛咒", en: "😈 Devil Deal: Greed Curse",
    descZh: "敵人永久快25%，但星幣 ×5（本局）",
    descEn: "Enemies +25% speed forever, star coins x5 this run" },
  { id: "devil-glass", zh: "😈 魔鬼交易：玻璃大炮", en: "😈 Devil Deal: Glass Cannon",
    descZh: "傷害 ×2，但受傷 ×2（本局）",
    descEn: "Deal x2 damage, take x2 damage this run" }
];

// Beat clock: 128 BPM. phase 0..1 within beat; judge window ms.
const CHAOS_BPM = 128;
function chaosBeatPhase(nowMs, startMs, bpm) {
  const beatMs = 60000 / (bpm || CHAOS_BPM);
  const t = ((nowMs - startMs) % beatMs + beatMs) % beatMs;
  return t / beatMs;
}
function chaosBeatJudge(nowMs, startMs, bpm) {
  const beatMs = 60000 / (bpm || CHAOS_BPM);
  const phase = chaosBeatPhase(nowMs, startMs, bpm);
  const offMs = Math.min(phase, 1 - phase) * beatMs;
  return { onBeat: offMs <= 60, offMs: Math.round(offMs), phase };
}

// Bounty: strict top killer with >=3 kills. Pool grows with
// leader kills; caller adds time growth.
function chaosBountyLeader(players) {
  let best = null;
  for (const [id, p] of Object.entries(players || {})) {
    const kills = p?.kills || 0;
    if (kills < 3) continue;
    if (!best || kills > best.kills) best = { id, kills, name: p.name || "Player", team: p.team };
    else if (kills === best.kills) best.tied = true;
  }
  if (!best || best.tied) return null;
  return { ...best, pool: 100 + 50 * (best.kills - 3) };
}

// Build code: NEON1.<base64url json>.<checksum4>
function chaosB64UrlEncode(str) {
  const b64 = (typeof btoa !== "undefined")
    ? btoa(unescape(encodeURIComponent(str)))
    : Buffer.from(str, "utf8").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function chaosB64UrlDecode(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  if (typeof atob !== "undefined") return decodeURIComponent(escape(atob(b64)));
  return Buffer.from(b64, "base64").toString("utf8");
}
const CHAOS_BUILD_KEYS = ["multishot", "Attack_spd", "pierce", "ricochet",
  "orbital", "drone", "tesla", "missile", "vamp"];
function chaosEncodeBuild(build) {
  const counts = {};
  for (const k of CHAOS_BUILD_KEYS) {
    const v = Math.max(0, Math.min(20, Math.floor(build?.counts?.[k] || 0)));
    if (v) counts[k] = v;
  }
  const payload = {
    v: 1,
    seed: (build?.seed >>> 0) || 0,
    skin: String(build?.skin || "vanguard").slice(0, 24),
    map: String(build?.map || "neon-city").slice(0, 24),
    counts
  };
  const body = chaosB64UrlEncode(JSON.stringify(payload));
  const chk = chaosHashSeed(body).toString(36).slice(0, 4);
  return "NEON1." + body + "." + chk;
}
function chaosDecodeBuild(code) {
  try {
    const parts = String(code || "").trim().split(".");
    if (parts.length !== 3 || parts[0] !== "NEON1") return null;
    if (chaosHashSeed(parts[1]).toString(36).slice(0, 4) !== parts[2]) return null;
    const payload = JSON.parse(chaosB64UrlDecode(parts[1]));
    if (!payload || payload.v !== 1 || typeof payload.counts !== "object") return null;
    const counts = {};
    for (const k of CHAOS_BUILD_KEYS) {
      const v = Math.floor(Number(payload.counts[k]) || 0);
      if (v > 0) counts[k] = Math.min(20, v);
    }
    return {
      seed: payload.seed >>> 0,
      skin: String(payload.skin || "vanguard").slice(0, 24),
      map: String(payload.map || "neon-city").slice(0, 24),
      counts
    };
  } catch (e) { return null; }
}

// Boss phase from hp fraction: 1 (>66%), 2 (>33%), 3.
function chaosBossPhase(hp, maxHp) {
  const f = maxHp > 0 ? hp / maxHp : 0;
  return f > 0.66 ? 1 : f > 0.33 ? 2 : 3;
}
// Mirror scaling: sqrt so a strong build is scary, not unfair.
function chaosMirrorScale(playerDmg, multishot) {
  return {
    dmg: Math.round(8 + Math.sqrt(Math.max(0, playerDmg || 22)) * 2.2),
    shots: Math.max(1, Math.min(5, multishot || 1)),
    hpMult: 1 + Math.min(1.5, Math.max(0, (playerDmg || 22) - 22) / 120)
  };
}

// ---------- runtime state ----------
const NeonChaos = {
  mode: "classic", // classic | daily | coop | mirror | build
  seed: 0, rng: Math.random,
  heat: 0, lastKillTick: -9999, tick: 0, cashoutCd: 0,
  fusions: [], devil: {}, // devil flags: greed/glass
  stolen: null, // {kind, untilTick, fireTick}
  event: null, nextEventTick: 2700, eventSeq: 0,
  gamble: null, nextGambleTick: 3600,
  snapshots: [], rewindUsed: false, ghost: null,
  beatStart: 0, lastBeat: -1, beatBuffTick: 0,
  modeTicksLeft: 0, bossRef: null, won: false,
  pendingBuild: null,
  bounty: null, bountySince: 0, _myKillsSeen: null, _bountyVictimId: null,
  _hudAt: 0,

  isEn() { return typeof SaveSys !== "undefined" && SaveSys.data?.lang === "en"; },
  toast(zh, en, tone) {
    const msg = this.isEn() ? en : zh;
    if (typeof NeonUI !== "undefined" && NeonUI.toast) NeonUI.toast(msg, tone || "gold");
  },
  mods() { return chaosHeatMods(this.heat); },
  enh() {
    return chaosEnhEffects(typeof SaveSys !== "undefined" ? SaveSys.data?.chaosEnh : null);
  },
  dmgMult() {
    let m = this.mods().dmgMult;
    if (this.devil.glass) m *= 2;
    if (this.beatBuffTick > 0) m *= 1.25;
    return m;
  },
  coinMult() { return this.mods().coinMult * (this.devil.greed ? 5 : 1); },
  enemySpeedMult() { return this.mods().enemySpeedMult * (this.devil.greed ? 1.25 : 1); },
  vulnMult() { return this.mods().vulnMult * (this.devil.glass ? 2 : 1); },

  // ----- run lifecycle -----
  startMode(mode, build) {
    this.mode = mode;
    this.pendingBuild = build || null;
    if (mode === "daily") {
      const d = new Date();
      const ds = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
      this.seed = chaosDailySeed(ds);
    } else if (mode === "build" && build) this.seed = build.seed || 1;
    else this.seed = (Math.random() * 0xffffffff) >>> 0;
    this.rng = chaosMulberry32(this.seed);
    if (typeof OrientationMgr !== "undefined") OrientationMgr.applyOnBattleStart();
    document.getElementById("menu-overlay")?.classList.add("hidden");
    document.getElementById("gameover-overlay")?.classList.add("hidden");
    state = "PLAY"; syncBodyStateAttr();
    InputSys.reset();
    initRun(); // -> onRunStart()
    if (typeof DiySys !== "undefined") DiySys.applyLayout();
  },
  onRunStart() {
    this.heat = 0; this.lastKillTick = -9999; this.tick = 0; this.cashoutCd = 0;
    this.fusions = []; this.devil = {}; this.stolen = null;
    this.event = null; this.nextEventTick = 2700; this.eventSeq = 0;
    this.gamble = null; this.nextGambleTick = 3600;
    this.snapshots = []; this.rewindUsed = false; this.ghost = null;
    this.beatStart = performance.now(); this.lastBeat = -1; this.beatBuffTick = 0;
    this.won = false; this.bossRef = null;
    this.modeTicksLeft = (this.mode === "daily" || this.mode === "build") ? 90 * 60 : 0;
    if (this.mode === "classic") { this.seed = this.seed || 1; this.rng = chaosMulberry32(this.seed); }
    this.ensureHud();
    // Build-code challenge: pre-apply encoded pick-3 stacks.
    if (this.mode === "build" && this.pendingBuild) {
      const counts = this.pendingBuild.counts || {};
      for (const [id, n] of Object.entries(counts)) {
        const u = RUN_UPGRADES.find(x => x.id === id);
        if (!u) continue;
        for (let i = 0; i < n; i++) {
          try { u.apply(player); } catch (e) {}
          player.upgradeCounts[id] = (player.upgradeCounts[id] || 0) + 1;
        }
      }
      if (typeof refreshSynergies === "function") refreshSynergies(false);
      this.checkFusions(true);
      this.toast("🔗 Build Code 挑戰開始（90秒）", "🔗 Build Code challenge (90s)");
    }
    if (this.mode === "daily") this.toast("⚡ 每日挑戰：90秒，種子已鎖定", "⚡ Daily: 90s, seed locked");
    if (this.mode === "coop") {
      wave = 5;
      spawnEnemy(true, { coop: true });
      this.toast("👹 Co-op Boss：打弱點，格擋反射雷射！", "👹 Co-op Boss: hit the weak point, parry the laser!");
    }
    if (this.mode === "mirror") {
      wave = 5;
      spawnEnemy(true, { mirror: true });
      this.toast("🪞 鏡像 Boss 複製咗你嘅 build！", "🪞 Mirror Boss copied your build!");
    }
    this.updateHud(true);
  },

  // ----- heat / cashout -----
  addHeat(n) {
    if (n > 0) n *= this.enh().heatGainMult;
    if (this.cashoutCd > 0) n *= 0.5;
    const before = chaosHeatTier(this.heat);
    this.heat = Math.max(0, Math.min(100, this.heat + n));
    const after = chaosHeatTier(this.heat);
    if (after > before && player) {
      addFloatText(player.x, player.y - 56, "🔥 HEAT T" + after, "#ff8a00");
      AudioSys.playPowerup();
    }
  },
  cashout() {
    if (state !== "PLAY" || !player || player.hp <= 0) return false;
    const bonus = Math.round(chaosCashoutBonus(this.heat) * this.enh().cashoutMult);
    if (bonus <= 0) {
      this.toast("🔥 狂熱未夠（要 T1+ 先 cash out）", "🔥 Heat too low (need T1+)");
      return false;
    }
    runCoins += bonus;
    addFloatText(player.x, player.y - 60, "💰 CASH OUT +" + bonus, "#ffee00");
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 160, color: "#ffee00", alpha: 0.9 });
    AudioSys.playCoin();
    this.heat = 0; this.cashoutCd = 600; // 10s halved heat gain
    this.updateHud(true);
    return true;
  },

  // ----- kills: heat, thief, steal, boss win -----
  onKill(e) {
    if (!e || !player) return;
    this.lastKillTick = this.tick;
    this.addHeat(e.type === "BOSS" ? 30 : e.elite ? 14 : e.type === "THIEF" ? 10 : 4);
    if (e.type === "THIEF") {
      const loot = 220 + Math.round(this.rng() * 180);
      for (let i = 0; i < 6; i++) {
        gems.push({ x: clampToMap(e.x + (Math.random() - 0.5) * 90, 8),
          y: clampToMap(e.y + (Math.random() - 0.5) * 90, 8),
          r: 6, type: "COIN", val: Math.round(loot / 6) });
      }
      addFloatText(e.x, e.y - 34, "💰 THIEF LOOT!", "#ffee00");
    }
    if (e.elite && e.type !== "BOSS") {
      const kind = e.type === "SNIPER" ? "sniper" : e.type === "TANK" ? "scatter" : "laser";
      this.stolen = { kind, untilTick: this.tick + 30 * 60, fireTick: 0 };
      const names = { sniper: "🎯 狙擊炮", scatter: "💥 散射炮", laser: "🔦 雷射" };
      this.toast("🕵️ 偷到精英武器：" + names[kind] + "（30秒）",
        "🕵️ Stole elite weapon: " + kind + " (30s)");
      addFloatText(player.x, player.y - 64, names[kind] + " 30s", "#00ff9d");
    }
    if (e.type === "BOSS" && e._weak) { const wi = enemies.indexOf(e._weak); if (wi >= 0) enemies.splice(wi, 1); }
    if (e.type === "BOSS" && (this.mode === "coop" || this.mode === "mirror") && !this.won) {
      this.won = true;
      runCoins += this.mode === "coop" ? 500 : 400;
      setTimeout(() => this.endMode(true), 600);
    }
  },

  // ----- fusions / devil -----
  checkFusions(silent) {
    if (!player) return;
    const counts = buildCountsFromUpgrades(player.upgradeCounts);
    const now = chaosFusionsForCounts(counts);
    for (const id of now) {
      if (!this.fusions.includes(id)) {
        this.fusions.push(id);
        const f = CHAOS_FUSIONS.find(x => x.id === id);
        if (!silent) {
          this.toast("✦ 武器進化：" + (this.isEn() ? f.nameEn : f.nameZh),
            "✦ Weapon evolution: " + f.nameEn);
          addFloatText(player.x, player.y - 70, this.isEn() ? f.nameEn : f.nameZh, "#ff00aa");
          AudioSys.playPowerup();
        }
      }
    }
  },
  maybeDevil(choices) {
    // From wave 2, ~35% of level-ups swap last card for a devil deal.
    if (wave < 2 || Object.keys(this.devil).length || this.rng() > 0.35) return choices; // one devil deal per run
    const deal = CHAOS_DEVIL_DEALS[Math.floor(this.rng() * CHAOS_DEVIL_DEALS.length)];
    const card = {
      id: deal.id, icon: "M12 3l2 5 5 .7-3.6 3.5.9 5L12 14.8 6.7 17.2l.9-5L4 8.7 9 8z",
      zh: deal.zh, en: deal.en, descZh: deal.descZh, descEn: deal.descEn,
      apply: p => this.applyDevil(deal.id, p)
    };
    return [...choices.slice(0, 2), card];
  },
  applyDevil(id, p) {
    this.devil[id.replace("devil-", "")] = true;
    if (id === "devil-legendary") {
      p.hp = Math.max(1, Math.floor(p.hp / 2));
      p.multishot++; p.pierce++; p.ricochet++; p.dmg *= 1.4;
    }
    this.toast("😈 交易成立，唔准反悔", "😈 Deal sealed. No refunds.", "pink");
  },

  // ----- boss decoration / mechanics -----
  decorateBoss(e, opts) {
    opts = opts || {};
    const mirror = !!opts.mirror || (this.mode === "classic" && wave >= 10);
    e._chaosBoss = true;
    e._phase = 1;
    e._laserTick = 480; e._laserWarn = 0; e._laserAngle = 0; e._laserFire = 0;
    if (opts.coop) { e.hp = e.maxHp = Math.round(e.maxHp * 1.6); e.r = 48; }
    if (mirror) {
      const scale = chaosMirrorScale(player?.dmg, player?.multishot);
      e._mirror = true;
      e.color = player?.skinColor || "#00f3ff";
      e.hp = e.maxHp = Math.round(e.maxHp * scale.hpMult);
      e._mirrorDmg = scale.dmg; e._mirrorShots = scale.shots;
      e._mirrorSkin = player?.skinId;
      e._mirrorCounts = { ...(player?.upgradeCounts || {}) };
    }
    this.bossRef = e;
    this.spawnWeakpoint(e);
    return e;
  },
  spawnWeakpoint(boss) {
    const hp = Math.round(boss.maxHp * 0.18);
    const wp = { x: boss.x, y: boss.y - boss.r - 26, r: 15, hp, maxHp: hp,
      speed: 0, color: "#ffee00", type: "WEAKPOINT", xpVal: 0,
      shootTick: 0, stunTick: 0, angle: 0, elite: false, flank: 1,
      dodgeTick: 0, dodgeCdTick: 0, dodgeDir: 1, retreatTick: 0, retreatCdTick: 0,
      _boss: boss, _lastHp: hp, _orbitA: Math.random() * Math.PI * 2 };
    boss._weak = wp;
    enemies.push(wp);
    return wp;
  },
  bossStep(e) {
    const phase = chaosBossPhase(e.hp, e.maxHp);
    if (phase !== e._phase) {
      e._phase = phase;
      e.speed = 1.15 + 0.35 * (phase - 1);
      addFloatText(e.x, e.y - e.r - 30, "👹 PHASE " + phase, "#ff0055");
      screenShake = Math.max(screenShake, 10);
      // Radial burst on phase change.
      const n = 10 + phase * 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        enemyBullets.push(BulletSys.init({
          x: e.x, y: e.y, vx: Math.cos(a) * 3.6, vy: Math.sin(a) * 3.6,
          baseAngle: a, speed: 3.6, r: 5, visualR: 5, dmg: 9,
          kind: "boss", team: "enemy", ownerId: e, color: "#ff0055", ttl: 300, pierce: 1
        }, { straight: true, shape: "CIRCLE" }));
      }
      if (!enemies.includes(e._weak) || e._weak.hp <= 0) this.spawnWeakpoint(e);
    }
    // Weak point orbits boss; damage to it hits boss x3.
    const wp = e._weak;
    if (wp && enemies.includes(wp) && wp.hp > 0) {
      wp._orbitA += 0.02;
      wp.x = e.x + Math.cos(wp._orbitA) * (e.r + 30);
      wp.y = e.y + Math.sin(wp._orbitA) * (e.r + 30);
      const dealt = (wp._lastHp ?? wp.hp) - wp.hp;
      if (dealt > 0) {
        e.hp -= dealt * 3;
        addFloatText(wp.x, wp.y - 18, "🎯 WEAK x3", "#ffee00");
        if (e.hp <= 0) { handleEnemyDeath(e, enemies.indexOf(e)); return; }
      }
      wp._lastHp = wp.hp;
    }
    // Mirror fire: copies player multishot pattern + hull colour.
    if (e._mirror) {
      e._mirrorTick = (e._mirrorTick || 0) + 1;
      if (e._mirrorTick >= 95 && Math.hypot(player.x - e.x, player.y - e.y) < 760) {
        e._mirrorTick = 0;
        const base = Math.atan2(player.y - e.y, player.x - e.x);
        const n = e._mirrorShots || 1;
        for (let i = 0; i < n; i++) {
          const a = base + (i - (n - 1) / 2) * 0.14;
          const idn = planeBulletIdentity(e._mirrorSkin || "vanguard");
          enemyBullets.push(BulletSys.init({
            x: e.x, y: e.y, vx: Math.cos(a) * 5, vy: Math.sin(a) * 5,
            baseAngle: a, speed: 5, r: 5, visualR: bulletVisualR(idn, "main"),
            dmg: e._mirrorDmg || 12, kind: "boss", team: "enemy", ownerId: e,
            color: e.color, ttl: 360, pierce: 1
          }, { identity: idn }));
        }
      }
    }
    // Full-screen laser (phase 2+): telegraph, then fire.
    // Perfect parry during fire reflects it for big boss damage.
    if (e._phase >= 2) {
      if (e._laserFire > 0) {
        e._laserFire--;
        const dx = player.x - e.x, dy = player.y - e.y;
        const along = dx * Math.cos(e._laserAngle) + dy * Math.sin(e._laserAngle);
        const perp = Math.abs(-dx * Math.sin(e._laserAngle) + dy * Math.cos(e._laserAngle));
        if (along > 0 && perp < 34) {
          if (ParrySys.active > 0 && !e._laserReflected) {
            e._laserReflected = true;
            e.hp -= getEffectivePlayerDmg() * 12;
            addFloatText(e.x, e.y - e.r - 44, "🛡️ LASER REFLECTED!", "#00f3ff");
            this.addHeat(20);
            if (e.hp <= 0) { handleEnemyDeath(e, enemies.indexOf(e)); return; }
          } else if (!e._laserReflected && this.tick % 12 === 0) {
            damagePlayer(14);
          }
        }
      } else if (e._laserWarn > 0) {
        e._laserWarn--;
        if (e._laserWarn === 0) { e._laserFire = 26; e._laserReflected = false; AudioSys.playNova(); }
      } else if (--e._laserTick <= 0) {
        e._laserTick = 540;
        e._laserWarn = 60;
        e._laserAngle = Math.atan2(player.y - e.y, player.x - e.x);
        this.toast("⚠️ Boss 雷射蓄力——格擋反射佢！", "⚠️ Boss laser charging — parry to reflect!");
      }
    }
  },

  // ----- chaos map events -----
  startChaosEvent() {
    const kinds = ["storm", "laser", "thief", "blackhole"];
    const kind = kinds[this.eventSeq % kinds.length];
    this.eventSeq++;
    if (kind === "blackhole") {
      if (!activeEvent && typeof startEventSP === "function") startEventSP("blackhole");
      this.event = { kind, phase: "active", ticks: 16 * 60 };
      return;
    }
    this.event = { kind, phase: "warn", ticks: 180, angle: this.rng() * Math.PI };
    const names = {
      storm: ["🌪️ 霓虹風暴縮圈 incoming", "🌪️ Neon Storm shrinking"],
      laser: ["🔺 旋轉雷射格 incoming", "🔺 Rotating laser grid"],
      thief: ["💰 金色小偷出現，追佢！", "💰 Golden thief — chase it!"]
    };
    this.toast(names[kind][0], names[kind][1]);
    AudioSys.playPowerup();
  },
  eventStep() {
    if (!this.event) {
      if (this.tick >= this.nextEventTick) this.startChaosEvent();
      return;
    }
    const ev = this.event;
    if (ev.phase === "warn") {
      if (--ev.ticks <= 0) {
        ev.phase = "active";
        ev.ticks = ev.kind === "thief" ? 20 * 60 : 14 * 60;
        if (ev.kind === "thief") this.spawnThief();
        if (ev.kind === "storm") { ev.cx = MAP_SIZE / 2; ev.cy = MAP_SIZE / 2; ev.radius = 1500; }
      }
      return;
    }
    if (--ev.ticks <= 0) {
      this.event = null;
      this.nextEventTick = this.tick + 2700; // every ~45s
      return;
    }
    if (ev.kind === "storm") {
      ev.radius = Math.max(650, ev.radius - 1.1);
      const d = Math.hypot(player.x - ev.cx, player.y - ev.cy);
      if (d > ev.radius && this.tick % 30 === 0) {
        damagePlayer(7);
        addFloatText(player.x, player.y - 30, "🌪️ STORM!", "#b829ff");
      }
    } else if (ev.kind === "laser") {
      ev.angle += 0.0045;
      // 3 lines through map centre at 60° apart, rotating.
      if (this.tick % 15 === 0) {
        for (let k = 0; k < 3; k++) {
          const a = ev.angle + k * Math.PI / 3;
          const dx = player.x - MAP_SIZE / 2, dy = player.y - MAP_SIZE / 2;
          const perp = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a));
          if (perp < 20) { damagePlayer(10); break; }
        }
      }
    } else if (ev.kind === "thief") {
      const thief = enemies.find(e => e.type === "THIEF");
      if (!thief) { this.event = null; this.nextEventTick = this.tick + 2700; }
    }
  },
  spawnThief() {
    const a = this.rng() * Math.PI * 2;
    enemies.push({
      x: clampToMap(player.x + Math.cos(a) * 520, 20),
      y: clampToMap(player.y + Math.sin(a) * 520, 20),
      r: 15, hp: 90 + wave * 22, maxHp: 90 + wave * 22, speed: 3.55,
      color: "#ffee00", type: "THIEF", xpVal: 12, shootTick: 0, stunTick: 0,
      angle: 0, elite: false, flank: 1, dodgeTick: 0, dodgeCdTick: 0,
      dodgeDir: 1, retreatTick: 0, retreatCdTick: 0
    });
  },
  thiefStep(e) {
    // Flee directly away; engine movement then adds chase, so
    // counter-steer here with stronger flee velocity.
    const a = Math.atan2(e.y - player.y, e.x - player.x);
    e.x = clampToMap(e.x + Math.cos(a) * e.speed * 1.9, e.r);
    e.y = clampToMap(e.y + Math.sin(a) * e.speed * 1.9, e.r);
    if (this.tick % 20 === 0) addParticles(e.x, e.y, "#ffee00", 2);
  },

  // ----- warp gamble -----
  gambleStep() {
    if (!this.gamble && this.tick >= this.nextGambleTick) {
      const a = this.rng() * Math.PI * 2;
      this.gamble = {
        x: clampToMap(player.x + Math.cos(a) * 420, 60),
        y: clampToMap(player.y + Math.sin(a) * 420, 60),
        untilTick: this.tick + 20 * 60
      };
      this.toast("🎲 Warp 賭博房出現——入唔入你揀", "🎲 Warp gamble portal — enter if you dare");
    }
    if (!this.gamble) return;
    if (this.tick > this.gamble.untilTick) {
      this.gamble = null; this.nextGambleTick = this.tick + 3600; return;
    }
    if (Math.hypot(player.x - this.gamble.x, player.y - this.gamble.y) < 52) {
      const g = this.gamble;
      this.gamble = null; this.nextGambleTick = this.tick + 3600;
      // Teleport to a random sector either way.
      player.x = clampToMap(400 + this.rng() * (MAP_SIZE - 800), player.r);
      player.y = clampToMap(400 + this.rng() * (MAP_SIZE - 800), player.r);
      player.hurtCd = Math.max(player.hurtCd, 45);
      shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 180, color: "#ff00aa", alpha: 0.95 });
      if (this.rng() < 0.5) {
        const coins = 300 + Math.round(this.rng() * 300);
        runCoins += coins;
        player.hp = Math.min(player.maxHp, player.hp + 40);
        player.pendingUpgrades++;
        this.toast("🎲 寶藏房！+" + coins + " 星幣 +40HP +1升級",
          "🎲 Treasure! +" + coins + " coins +40HP +1 upgrade");
        if (state === "PLAY") triggerLevelUp();
      } else {
        this.heat = Math.max(0, this.heat - 40);
        for (let i = 0; i < 3; i++) spawnEnemy(false, { elite: true });
        this.toast("🎲 陷阱房！精英突襲，狂熱-40", "🎲 Trap! Elite ambush, heat -40", "pink");
        damagePlayer(18);
      }
      AudioSys.playNova();
    }
  },

  // ----- stolen weapon / fusions fire -----
  fireBullet(angle, speed, dmg, kind, extra) {
    const idn = planeBulletIdentity(player.skinId);
    bullets.push(BulletSys.init(Object.assign({
      x: player.x + Math.cos(angle) * 18, y: player.y + Math.sin(angle) * 18,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      baseAngle: angle, speed, r: 5, visualR: bulletVisualR(idn, "main"),
      dmg, pierce: 1, ricochet: 0, kind: kind || "main",
      team: "player", ownerId: "player", skinId: player.skinId,
      color: player.skinColor || "#00f3ff"
    }, extra || {}), { identity: idn, straight: true }));
  },
  stolenStep() {
    if (!this.stolen) return;
    if (this.tick > this.stolen.untilTick) {
      this.stolen = null;
      this.toast("🕵️ 偷嚟嘅武器到期", "🕵️ Stolen weapon expired");
      return;
    }
    const s = this.stolen;
    if (++s.fireTick < (s.kind === "sniper" ? 55 : s.kind === "scatter" ? 42 : 7)) return;
    s.fireTick = 0;
    const a = player.angle;
    const dmg = getEffectivePlayerDmg();
    if (s.kind === "sniper") this.fireBullet(a, 19, dmg * 3.2, "main", { pierce: 6, r: 4 });
    else if (s.kind === "scatter") {
      for (let i = -3; i <= 3; i++) this.fireBullet(a + i * 0.11, 12, dmg * 0.55, "main", { ttl: 42 });
    } else this.fireBullet(a + (Math.random() - 0.5) * 0.02, 17, dmg * 0.32, "main", { pierce: 3 });
  },
  fusionStep() {
    if (this.fusions.includes("storm-missiles") && this.tick % 100 === 0) {
      const tgt = findNearestEnemy(player.x, player.y, 900);
      if (tgt) {
        for (let i = 0; i < 3; i++) {
          const a = player.angle + (i - 1) * 0.35;
          this.fireBullet(a, 10, getEffectivePlayerDmg() * 1.3, "missile",
            { homing: 0.14, ttl: 200, _storm: true, ricochet: 1 });
        }
      }
    }
    // Storm missiles zap on proximity.
    for (const b of bullets) {
      if (!b._storm || b._zapped) continue;
      const near = findNearestEnemy(b.x, b.y, 130);
      if (near) { b._zapped = true; zapFromSP(b.x, b.y, near, getEffectivePlayerDmg() * 0.9); }
    }
    if (this.fusions.includes("blood-saw") && player.orbitals > 0 && this.tick % 18 === 0) {
      // Second saw ring: damage + heal, radius larger than orbitals.
      let hitAny = false;
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (Math.abs(d - 92) < e.r + 14) {
          e.hp -= getEffectivePlayerDmg() * 1.1; hitAny = true;
          addParticles(e.x, e.y, "#ff2e63", 2);
          if (e.hp <= 0) handleEnemyDeath(e, i);
        }
      }
      if (hitAny && player.hp < player.maxHp) {
        player.hp = Math.min(player.maxHp, player.hp + 0.6);
      }
    }
    if (this.fusions.includes("refraction")) {
      // Fresh main bullets split into two refracting copies once.
      const fresh = bullets.filter(b => b.kind === "main" && !b._refracted && (b.age || 0) <= 2);
      for (const b of fresh.slice(0, 6)) {
        b._refracted = true;
        for (const off of [-0.5, 0.5]) {
          const a = b.baseAngle + off;
          const idn = planeBulletIdentity(player.skinId);
          bullets.push(BulletSys.init({
            x: b.x, y: b.y, vx: Math.cos(a) * b.speed, vy: Math.sin(a) * b.speed,
            baseAngle: a, speed: b.speed, r: 4, visualR: bulletVisualR(idn, "split"),
            dmg: b.dmg * 0.5, pierce: 2, ricochet: 2, kind: "split",
            team: "player", ownerId: "player", skinId: player.skinId,
            color: currentPlanePalette().light, _refracted: true
          }, { identity: idn, straight: true }));
        }
      }
    }
  },

  // ----- beat BGM -----
  beatStep() {
    const now = performance.now();
    const beatMs = 60000 / CHAOS_BPM;
    const beatIdx = Math.floor((now - this.beatStart) / beatMs);
    if (beatIdx === this.lastBeat) return;
    this.lastBeat = beatIdx;
    if (!SaveSys?.data?.settings?.sfx) return;
    const tier = chaosHeatTier(this.heat);
    // Kick every beat; bass from T1; hats T2; arp T3+.
    AudioSys.playTone(55, 0.16, "sine", 0.16);
    const bassNotes = [110, 110, 130.8, 98];
    if (tier >= 1) AudioSys.playTone(bassNotes[beatIdx % 4], 0.22, "triangle", 0.07);
    if (tier >= 2) setTimeout(() => AudioSys.playTone(6000, 0.03, "square", 0.015), beatMs / 2);
    if (tier >= 3) {
      const arp = [440, 554, 659, 880];
      AudioSys.playTone(arp[beatIdx % 4], 0.12, "square", 0.03);
    }
  },
  onParryStart() {
    const j = chaosBeatJudge(performance.now(), this.beatStart);
    if (j.onBeat && player) {
      this.beatBuffTick = 120; // +25% dmg 2s via dmgMult()
      this.addHeat(8);
      if (player.maxShield > 0) player.shield = Math.min(player.maxShield, player.shield + 10);
      addFloatText(player.x, player.y - 50, "🎵 ON BEAT! +DMG", "#00ff9d");
    }
    return j;
  },

  // ----- rewind -----
  snapshotStep() {
    if (this.tick % 10 !== 0) return;
    this.snapshots.push({
      tick: this.tick,
      px: player.x, py: player.y, hp: player.hp, shield: player.shield,
      angle: player.angle, runCoins, score, wave, heat: this.heat,
      enemies: enemies.slice(0, 60).map(e => ({ e, x: e.x, y: e.y, hp: e.hp }))
    });
    if (this.snapshots.length > 30) this.snapshots.shift(); // 5s at 6Hz
  },
  tryRewind() {
    if (this.rewindUsed || !this.snapshots.length) return false;
    if (typeof MP !== "undefined" && MP.active) return false;
    const snap = this.snapshots[0];
    this.rewindUsed = true;
    // Ghost replay: path from snapshot to death, drawn after.
    this.ghost = {
      path: this.snapshots.map(s => ({ x: s.px, y: s.py, angle: s.angle })),
      idx: 0
    };
    player.x = snap.px; player.y = snap.py;
    player.hp = Math.max(30, snap.hp); player.shield = snap.shield;
    player.hurtCd = 120;
    // Restore economy to snapshot: no coin duplication.
    runCoins = snap.runCoins;
    bankedCoins = Math.min(bankedCoins, runCoins);
    score = snap.score; this.heat = Math.floor(snap.heat / 2);
    for (const rec of snap.enemies) {
      if (enemies.includes(rec.e)) { rec.e.x = rec.x; rec.e.y = rec.y; rec.e.hp = Math.max(rec.hp, 1); }
    }
    enemyBullets = [];
    this.snapshots = [];
    shockwaves.push({ x: player.x, y: player.y, r: 12, maxR: 320, color: "#b829ff", alpha: 0.95 });
    addFloatText(player.x, player.y - 60, "⏪ DEATH REWIND!", "#b829ff");
    this.toast("⏪ 死亡倒流 5 秒（本局用完）", "⏪ Death rewind 5s (used up)");
    AudioSys.playNova();
    updateHUD(true);
    return true;
  },

  // ----- mode end -----
  endMode(won) {
    if (state === "GAMEOVER") return;
    state = "GAMEOVER"; syncBodyStateAttr();
    InputSys.reset();
    bankUnbankedCoins();
    const isEn = this.isEn();
    const gs = document.getElementById("go-stats-text");
    if (gs) gs.textContent = won
      ? (isEn ? `🏆 ${this.mode.toUpperCase()} CLEAR! Score ${score}` : `🏆 ${this.mode} 通關！分數 ${score}`)
      : (isEn ? `⏱️ 90s done — Wave ${wave}, Score ${score}` : `⏱️ 90秒完 — 第${wave}波，分數 ${score}`);
    const gc = document.getElementById("go-coins");
    if (gc) gc.textContent = runCoins;
    document.getElementById("gameover-overlay")?.classList.remove("hidden");
    this.ensureRematchBtn();
    this.updateHud(true);
  },
  ensureRematchBtn() {
    if (document.getElementById("chaos-rematch-btn")) return;
    const row = document.querySelector("#gameover-overlay .btn-row");
    if (!row) return;
    const btn = document.createElement("button");
    btn.type = "button"; btn.id = "chaos-rematch-btn";
    btn.className = "action-btn";
    btn.textContent = "↻ 即刻再戰 REMATCH";
    btn.onclick = () => this.startMode(this.mode === "classic" ? "daily" : this.mode, this.pendingBuild);
    row.appendChild(btn);
  },

  // ----- main SP step (called at end of stepSimulation) -----
  step() {
    if (!player || state !== "PLAY") return;
    this.tick++;
    if (this.cashoutCd > 0) this.cashoutCd--;
    if (this.beatBuffTick > 0) this.beatBuffTick--;
    // Heat decay after 4s without a kill.
    if (this.tick - this.lastKillTick > 240 && this.heat > 0) {
      this.heat = Math.max(0, this.heat - 0.06);
    }
    this.snapshotStep();
    this.eventStep();
    if (state !== "PLAY") return;
    this.gambleStep();
    this.stolenStep();
    this.fusionStep();
    this.beatStep();
    for (const e of [...enemies]) {
      if (e.type === "BOSS" && e._chaosBoss && e.hp > 0) this.bossStep(e);
      if (e.type === "THIEF" && e.hp > 0) this.thiefStep(e);
      if (state !== "PLAY") return;
    }
    if (this.ghost) {
      this.ghost.idx++;
      if (this.ghost.idx >= this.ghost.path.length) this.ghost = null;
    }
    if (this.modeTicksLeft > 0 && --this.modeTicksLeft <= 0) {
      this.endMode(false);
      return;
    }
    this.updateHud();
  },

  // ----- canvas overlay (world space, called from draw) -----
  drawWorld(c) {
    this.updateHud();
    if (!player) return;
    const ev = this.event;
    if (ev && ev.kind === "storm" && ev.phase === "active") {
      c.save();
      c.strokeStyle = "#b829ff"; c.lineWidth = 5;
      c.setLineDash([18, 12]);
      c.beginPath(); c.arc(ev.cx, ev.cy, ev.radius, 0, Math.PI * 2); c.stroke();
      c.setLineDash([]);
      c.fillStyle = "rgba(184,41,255,.08)";
      c.beginPath(); c.arc(ev.cx, ev.cy, ev.radius, 0, Math.PI * 2);
      c.rect(MAP_SIZE, 0, -MAP_SIZE, MAP_SIZE); c.fill("evenodd");
      c.restore();
    }
    if (ev && ev.kind === "laser" && ev.phase === "active") {
      c.save();
      c.strokeStyle = "#ff0055"; c.lineWidth = 4; c.globalAlpha = 0.8;
      for (let k = 0; k < 3; k++) {
        const a = ev.angle + k * Math.PI / 3;
        c.beginPath();
        c.moveTo(MAP_SIZE / 2 - Math.cos(a) * MAP_SIZE, MAP_SIZE / 2 - Math.sin(a) * MAP_SIZE);
        c.lineTo(MAP_SIZE / 2 + Math.cos(a) * MAP_SIZE, MAP_SIZE / 2 + Math.sin(a) * MAP_SIZE);
        c.stroke();
      }
      c.restore();
    }
    if (this.gamble) {
      const g = this.gamble;
      c.save();
      c.translate(g.x, g.y);
      c.rotate(performance.now() * 0.003);
      c.strokeStyle = "#ff00aa"; c.lineWidth = 4;
      c.beginPath(); c.arc(0, 0, 44, 0, Math.PI * 2); c.stroke();
      c.rotate(-performance.now() * 0.003);
      c.fillStyle = "#ff00aa"; c.font = "900 34px Orbitron, sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("?", 0, 2);
      c.restore();
    }
    // Boss weak point + laser telegraph/fire.
    for (const e of enemies) {
      if (e.type === "WEAKPOINT" && e.hp > 0) {
        c.save();
        c.fillStyle = "#ffee00";
        c.beginPath(); c.arc(e.x, e.y, e.r * (0.8 + 0.2 * Math.sin(performance.now() * 0.01)), 0, Math.PI * 2); c.fill();
        c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke();
        c.fillStyle = "#000"; c.font = "900 13px Orbitron, sans-serif";
        c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("◎", e.x, e.y);
        c.restore();
      }
      if (e.type === "BOSS" && e._chaosBoss && (e._laserWarn > 0 || e._laserFire > 0)) {
        c.save();
        c.strokeStyle = e._laserFire > 0 ? "#ff0055" : "rgba(255,0,85,.45)";
        c.lineWidth = e._laserFire > 0 ? 34 : 3;
        if (e._laserWarn > 0) c.setLineDash([14, 10]);
        c.beginPath();
        c.moveTo(e.x, e.y);
        c.lineTo(e.x + Math.cos(e._laserAngle) * MAP_SIZE, e.y + Math.sin(e._laserAngle) * MAP_SIZE);
        c.stroke();
        c.restore();
      }
      if (e.type === "THIEF") {
        c.save();
        c.font = "20px sans-serif"; c.textAlign = "center";
        c.fillText("💰", e.x, e.y - e.r - 8);
        c.restore();
      }
    }
    if (this.ghost && this.ghost.path[this.ghost.idx]) {
      const g = this.ghost.path[this.ghost.idx];
      c.save();
      c.globalAlpha = 0.45;
      c.translate(g.x, g.y); c.rotate(g.angle || 0);
      c.strokeStyle = "#b829ff"; c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(16, 0); c.lineTo(-12, 11); c.lineTo(-12, -11); c.closePath(); c.stroke();
      c.restore();
    }
    if (this.fusions.includes("blood-saw") && player.orbitals > 0) {
      c.save();
      c.strokeStyle = "rgba(255,46,99,.55)"; c.lineWidth = 5;
      c.setLineDash([16, 10]);
      c.lineDashOffset = -performance.now() * 0.05;
      c.beginPath(); c.arc(player.x, player.y, 92, 0, Math.PI * 2); c.stroke();
      c.restore();
    }
  },

  // ----- HUD -----
  ensureHud() {
    if (document.getElementById("chaos-hud")) return;
    const hud = document.createElement("div");
    hud.id = "chaos-hud";
    const coarse = typeof matchMedia !== "undefined" &&
      matchMedia("(pointer:coarse)").matches;
    hud.innerHTML =
      '<div id="chaos-heat">🔥 HEAT T0</div>' +
      '<button type="button" id="chaos-cashout-btn" aria-label="Cash out heat (C)">💰 CASH OUT' +
        (coarse ? "" : " (C)") + '</button>' +
      '<div id="chaos-status" role="status"></div>';
    document.body.appendChild(hud);
    document.getElementById("chaos-cashout-btn").addEventListener("pointerdown", e => {
      e.preventDefault(); e.stopPropagation(); this.cashout();
    });
    window.addEventListener("keydown", e => {
      if (!e.repeat && e.code === "KeyC" && state === "PLAY" &&
          !(typeof MP !== "undefined" && MP.active)) this.cashout();
    });
    this.ensureMenuButtons();
  },
  updateHud(force) {
    const now = performance.now();
    if (!force && now - this._hudAt < 150) return;
    this._hudAt = now;
    const heatEl = document.getElementById("chaos-heat");
    const hud = document.getElementById("chaos-hud");
    if (!heatEl || !hud) return;
    const inSp = state === "PLAY" && !(typeof MP !== "undefined" && MP.active);
    hud.style.display = inSp ? "flex" : "none";
    if (!inSp) return;
    const m = this.mods();
    const beat = chaosBeatPhase(now, this.beatStart) < 0.18 ? "●" : "○";
    heatEl.textContent = (typeof innerWidth !== "undefined" && innerWidth < 600)
      ? `🔥 T${m.tier}·${Math.floor(this.heat)}  DMG×${m.dmgMult.toFixed(2)}  ₵×${this.coinMult().toFixed(1)} ${beat}`
      : `🔥 HEAT T${m.tier} ${Math.floor(this.heat)} · DMG x${m.dmgMult.toFixed(2)} · ₵x${this.coinMult().toFixed(1)} ${beat}`;
    const st = document.getElementById("chaos-status");
    if (st) {
      // Replace, never append: appending every tick duplicated the
      // status pill into a tall repeating column (2026-12-15 bug).
      const bits = this.statusBits().slice(0, 4);
      st.textContent = bits.join("  ");
      st.style.display = bits.length ? "" : "none";
    }
  },
  statusBits() {
    const bits = [];
    if (this.modeTicksLeft > 0) bits.push("⏱️" + Math.ceil(this.modeTicksLeft / 60) + "s");
    if (this.event) bits.push("⚠️" + this.event.kind);
    if (this.stolen) bits.push("🕵️" + Math.ceil((this.stolen.untilTick - this.tick) / 60) + "s");
    if (!this.rewindUsed) bits.push("⏪×1");
    return bits;
  },
  ensureMenuButtons() {
    if (document.getElementById("chaos-menu-row")) return;
    const startBtn = document.getElementById("start-btn");
    if (!startBtn || !startBtn.parentElement) return;
    if (!document.getElementById("chaos-loadout-slots")) {
      const slots = document.createElement("div");
      slots.id = "chaos-loadout-slots";
      slots.setAttribute("aria-label", "Loadout slots");
      slots.innerHTML = [["🧬","SPLICE"],["⚓","ANCHOR"],["🔥","HEAT"],["👻","GHOST"]]
        .map(([i,l]) => `<span class="loadout-slot"><b>${i}</b><small>${l}</small></span>`).join("");
      startBtn.parentElement.insertBefore(slots, startBtn.nextSibling);
    }
    const row = document.createElement("div");
    row.id = "chaos-menu-row";
    row.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin:8px 0";
    const mk = (id, label, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.id = id; b.className = "action-btn btn-secondary";
      b.style.cssText = "flex:1 1 30%;min-width:104px;font-size:.8rem;padding:9px 4px";
      b.textContent = label;
      b.onclick = fn;
      row.appendChild(b);
    };
    mk("chaos-daily-btn", "⚡ 90秒每日", () => this.startMode("daily"));
    mk("chaos-coop-btn", "👹 Co-op Boss", () => this.startMode("coop"));
    mk("chaos-mirror-btn", "🪞 鏡像Boss", () => this.startMode("mirror"));
    mk("chaos-build-btn", "🔗 Build Code", () => this.buildCodeFlow());
    const slotsEl = document.getElementById("chaos-loadout-slots");
    startBtn.parentElement.insertBefore(row,
      slotsEl ? slotsEl.nextSibling : startBtn.nextSibling);
  },
  currentBuild() {
    return {
      seed: this.seed || chaosDailySeed(new Date().toDateString()),
      skin: player?.skinId || SaveSys?.data?.selectedSkin || "vanguard",
      map: typeof currentMapId !== "undefined" ? currentMapId : "neon-city",
      counts: { ...(player?.upgradeCounts || {}) }
    };
  },
  async buildCodeFlow() {
    const code = chaosEncodeBuild(this.currentBuild());
    try { await navigator.clipboard.writeText(code); } catch (e) {}
    const input = await NeonUI.prompt(
      (this.isEn() ? "Your Build Code (copied):\n" : "你嘅 Build Code（已複製）：\n") + code +
      (this.isEn() ? "\nPaste a friend's code to start their 90s challenge:" : "\n貼朋友嘅 code 開始佢嘅90秒挑戰："),
      { placeholder: "NEON1...." });
    if (!input) return;
    const build = chaosDecodeBuild(input);
    if (!build) {
      this.toast("❌ Build Code 無效", "❌ Invalid Build Code", "pink");
      return;
    }
    if (build.skin && SaveSys?.data?.unlockedSkins?.includes(build.skin)) {
      SaveSys.data.selectedSkin = build.skin;
    }
    if (build.map && SaveSys?.data?.settings) SaveSys.data.settings.mapId = build.map;
    this.startMode("build", build);
  },

  // ----- MP bounty (derived from synced kills) -----
  mpStep() {
    if (typeof MP === "undefined" || !MP.active) {
      const el = document.getElementById("chaos-bounty");
      if (el) el.style.display = "none";
      this.bounty = null; this._myKillsSeen = null;
      return;
    }
    const prevVictimId = this._bountyVictimId;
    const prevVictimDeaths = this._victimDeathsSeen || 0;
    const prevPool = this.bounty?.pool || 150;
    const leader = chaosBountyLeader(MP.players);
    const now = performance.now();
    if (!leader) {
      this.bounty = null; this._bountyVictimId = null;
    } else {
      if (!this.bounty || this.bounty.id !== leader.id) {
        this.bountySince = now;
        const p = MP.players[leader.id];
        this.toast("🎯 懸賞領先者：" + (p?.name || "Player") + "（" + leader.kills + " kills）",
          "🎯 Bounty leader: " + (p?.name || "Player") + " (" + leader.kills + " kills)", "pink");
      }
      const pool = leader.pool + Math.floor((now - this.bountySince) / 1000) * 2;
      this.bounty = { ...leader, pool };
      this._bountyVictimId = leader.id;
    }
    // Reward: my synced kills rose while a bounty was marked and
    // the leader's deaths rose -> I claimed it (local save only).
    const me = MP.players[MP.myId];
    if (me) {
      if (this._myKillsSeen !== null && me.kills > this._myKillsSeen &&
          prevVictimId && prevVictimId !== MP.myId) {
        const victim = MP.players[prevVictimId];
        if (victim && (victim.deaths || 0) > prevVictimDeaths) {
          const reward = prevPool;
          if (typeof SaveSys !== "undefined" && !GodMode.isRewardBlocked()) {
            SaveSys.data.coins += reward; SaveSys.save();
          }
          this.toast("🎯 懸賞到手 +" + reward + " 星幣！", "🎯 Bounty claimed +" + reward + " coins!");
          this._bountyVictimId = null;
        }
      }
      this._myKillsSeen = me.kills || 0;
      const victim = this._bountyVictimId ? MP.players[this._bountyVictimId] : null;
      this._victimDeathsSeen = victim ? (victim.deaths || 0) : 0;
    }
    let el = document.getElementById("chaos-bounty");
    if (!el) {
      el = document.createElement("div");
      el.id = "chaos-bounty";
      el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 54px);z-index:7;background:rgba(4,6,12,.78);border:1px solid #ff0055;border-radius:8px;padding:4px 12px;color:#ff6b9d;font-family:'Share Tech Mono',monospace;font-size:12px;pointer-events:none";
      document.body.appendChild(el);
    }
    if (this.bounty) {
      const p = MP.players[this.bounty.id];
      el.style.display = "";
      el.textContent = "🎯 BOUNTY " + (p?.name || "Player") + " · ₵" + this.bounty.pool;
    } else el.style.display = "none";
  },
  mpDrawWorld(c) {
    if (!this.bounty || typeof MP === "undefined" || !MP.active) return;
    const p = MP.players[this.bounty.id];
    if (!p || !p.alive) return;
    c.save();
    c.strokeStyle = "#ff0055"; c.lineWidth = 3;
    c.setLineDash([8, 6]);
    c.lineDashOffset = -performance.now() * 0.03;
    c.beginPath(); c.arc(p.x, p.y, 30, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
    c.font = "20px sans-serif"; c.textAlign = "center";
    c.fillText("🎯", p.x, p.y - 40);
    c.restore();
  }
};
if (typeof window !== "undefined") {
  window.NeonChaos = NeonChaos;
  // Menu buttons + HUD exist before first run.
  document.addEventListener("neon-ready", () => {
    NeonChaos.ensureHud();
    NeonChaos.ensureMenuButtons();
    NeonChaos.ensureRematchBtn();
  });
}


// ============================================================
// chaos2 pack (20261215-chaos2): Alarm Barrage, Soul Swap (SP
// mirror/elite variant; MP swap lives in multiplayer.js +
// server/sim.js), Bullet Gene Splice, Neon Graffiti, Time
// Auction, Ghost Fleet, Viral Infection, Dimension Anchor.
// NVIDIA Ultra directives adopted: atomic swap, infection hop
// cap, gene validation/clamp, anchor state snapshot. Deviated:
// no lockstep/ECS rewrite (conflicts global-script codebase).
// ============================================================

// ---------- chaos2 pure logic ----------
const CHAOS_GENES = [
  { id: "homing", zh: "🎯 追蹤", en: "🎯 Homing", needs: "missile" },
  { id: "split", zh: "🔱 分裂", en: "🔱 Split", needs: null },
  { id: "pierce", zh: "🗡️ 穿透", en: "🗡️ Pierce", needs: null },
  { id: "bounce", zh: "🪃 彈射", en: "🪃 Bounce", needs: "ricochet" },
  { id: "chain", zh: "🌩️ 連鎖", en: "🌩️ Chain", needs: "tesla" },
  { id: "leech", zh: "🩸 吸血", en: "🩸 Leech", needs: "vamp" },
  { id: "orbital", zh: "🛰️ 環繞", en: "🛰️ Orbital", needs: "orbital" },
  { id: "drone", zh: "🤖 無人機", en: "🤖 Drone", needs: "drone" }
];
function chaosOwnedGenes(counts) {
  const c = counts || {};
  return CHAOS_GENES.filter(g => !g.needs || (c[g.needs] || 0) > 0).map(g => g.id);
}
const CHAOS_GENE_COMBOS = {
  "homing+split": { zh: "🧬 追蹤分裂彈", en: "🧬 Homing Splitter", homing: 0.13, splitAt: 24 },
  "bounce+pierce": { zh: "🧬 折射穿心彈", en: "🧬 Refract Piercer", pierce: 2, ricochet: 2, dmg: 1.2 },
  "chain+leech": { zh: "🧬 血電鏈", en: "🧬 Blood Chain", zap: 1, leech: 1 },
  "homing+pierce": { zh: "🧬 鎖定穿心彈", en: "🧬 Lock-on Piercer", homing: 0.11, pierce: 3 },
  "bounce+split": { zh: "🧬 彈射分裂彈", en: "🧬 Bounce Splitter", splitAt: 20, ricochet: 2 },
  "chain+split": { zh: "🧬 連鎖分裂彈", en: "🧬 Chain Splitter", splitAt: 22, zap: 1 },
  "chain+homing": { zh: "🧬 追蹤電鏈", en: "🧬 Homing Chain", homing: 0.12, zap: 1 },
  "leech+pierce": { zh: "🧬 吸血穿心彈", en: "🧬 Leech Piercer", pierce: 2, leech: 1 },
  "drone+homing": { zh: "🧬 蜂群導引彈", en: "🧬 Swarm Guide", homing: 0.16, splitAt: 30 },
  "orbital+split": { zh: "🧬 環繞分裂彈", en: "🧬 Orbital Splitter", splitAt: 16, ricochet: 1 }
};
function chaosGeneSplice(a, b) {
  if (!a || !b || a === b) return null;
  const key = [a, b].sort().join("+");
  const combo = CHAOS_GENE_COMBOS[key];
  if (combo) return { id: key, ...combo };
  // Generic third-gen: blend flags of both parents.
  const flags = { homing: 0.1, split: 0, pierce: 1, bounce: 1, chain: 0, leech: 0, orbital: 0, drone: 0 };
  const out = { id: key, zh: "🧬 基因混合彈", en: "🧬 Gene Hybrid", dmg: 1.15 };
  for (const g of [a, b]) {
    if (g === "homing" || g === "drone") out.homing = Math.max(out.homing || 0, flags.homing);
    if (g === "split" || g === "orbital") out.splitAt = 22;
    if (g === "pierce") out.pierce = (out.pierce || 0) + 1;
    if (g === "bounce") out.ricochet = (out.ricochet || 0) + 1;
    if (g === "chain") out.zap = 1;
    if (g === "leech") out.leech = 1;
  }
  return out;
}
function chaosAlarmScale(phase, beatInBurst) {
  if (phase === "freeze") return 0;
  if (phase === "burst") return beatInBurst % 2 === 0 ? 1.8 : 0.55;
  return 1;
}
function chaosGraffitiCharge(add, charge) {
  return Math.max(0, Math.min(100, (charge || 0) + (add || 0)));
}
const CHAOS_AUCTION_LOTS = [
  { id: "boss-laser-off", zh: "👹 下隻 Boss 冇雷射", en: "👹 Next boss: no laser", cost: 30, pay: "heat" },
  { id: "boss-weak-big", zh: "🎯 下隻 Boss 弱點變大", en: "🎯 Next boss: big weak point", cost: 25, pay: "heat" },
  { id: "gold-bullets", zh: "🟡 金彈：傷害+15% 一波", en: "🟡 Gold bullets +15% DMG 1 wave", cost: 20, pay: "hp" },
  { id: "safe-zone", zh: "🛡️ 安全區回血圈一波", en: "🛡️ Safe heal zone 1 wave", cost: 25, pay: "heat" },
  { id: "danger-coins", zh: "💰 危險金圈：企入去賺星幣", en: "💰 Danger coin zone", cost: 15, pay: "hp" },
  { id: "boss-slow", zh: "🐌 下隻 Boss 慢30%", en: "🐌 Next boss -30% speed", cost: 35, pay: "heat" }
];
function chaosAuctionLots(rng, n) {
  const pool = [...CHAOS_AUCTION_LOTS];
  const out = [];
  while (out.length < Math.min(n || 3, pool.length)) {
    out.push(pool.splice(Math.floor((rng || Math.random)() * pool.length), 1)[0]);
  }
  return out;
}
function chaosInfectionNext(hops) {
  // Hop cap (Ultra directive): after 3 passes it must explode/cure.
  return (hops || 0) >= 3 ? "explode" : "pass";
}

// ---------- chaos2 runtime ----------
Object.assign(NeonChaos, {
  alarm: null, nextAlarmTick: 1800,
  graffiti: [], graffitiCharge: 0, graffitiBuffTick: 0,
  splice: null, spliceCdTick: 0, _spliceSel: [],
  auction: null, lastWaveSeen: 1, auctionFx: {},
  ghostFleet: [], fragments: 0,
  infection: null, nextVirusTick: 2100,
  anchor: null, anchorCdTick: 0,
  soulSwapCdTick: 0, invulnTick: 0,

  alarmBulletScale() {
    if (!this.alarm) return 1;
    return chaosAlarmScale(this.alarm.phase, this.alarm.beat || 0);
  },
  onWarpBeat() {
    const j = chaosBeatJudge(performance.now(), this.beatStart);
    if (j.onBeat && player) {
      this.beatBuffTick = Math.max(this.beatBuffTick, 120);
      this.addHeat(6);
      addFloatText(player.x, player.y - 50, "🎵 WARP ON BEAT!", "#00ff9d");
      this.addGraffiti(player.x, player.y, 8);
    }
    return j;
  },
  onPerfectParry() {
    if (!player) return;
    this.addGraffiti(player.x, player.y, 14);
    if (this.alarm && this.alarm.phase === "freeze") {
      // On-beat parry during freeze shatters frozen bullets.
      const j = chaosBeatJudge(performance.now(), this.beatStart);
      if (j.onBeat && enemyBullets.length) {
        const n = enemyBullets.length;
        enemyBullets = [];
        runCoins += n * 3;
        addFloatText(player.x, player.y - 64, "⏰ ALARM SHATTER +" + (n * 3), "#ffee00");
      }
    }
  },

  // ----- 1. Alarm Barrage -----
  alarmStep() {
    if (!this.alarm) {
      if (this.tick >= this.nextAlarmTick && wave >= 2) {
        this.alarm = { phase: "warn", ticks: 84, beat: 0 };
        this.toast("⏰ 鬧鐘彈幕 incoming——跟拍 Parry/Warp！",
          "⏰ Alarm Barrage incoming — parry/warp on beat!");
        AudioSys.playPowerup();
      }
      return;
    }
    const a = this.alarm;
    if (--a.ticks > 0) return;
    if (a.phase === "warn") {
      a.phase = "freeze"; a.ticks = 28; // ~1 beat frozen
      addFloatText(player.x, player.y - 70, "⏰ FREEZE!", "#00f3ff");
    } else if (a.phase === "freeze") {
      a.phase = "burst"; a.ticks = 28; a.beat = 0;
      this.alarmBurstWave();
    } else if (a.phase === "burst") {
      a.beat++;
      if (a.beat >= 4) {
        this.alarm = null;
        this.nextAlarmTick = this.tick + 1800; // every ~30s
        return;
      }
      a.ticks = 28;
      this.alarmBurstWave();
    }
  },
  alarmBurstWave() {
    // Rhythm wave: nearest enemies emit a ring on the beat.
    const sorted = [...enemies]
      .filter(e => e.hp > 0 && e.type !== "WEAKPOINT" && e.type !== "THIEF")
      .sort((x, y) => Math.hypot(x.x - player.x, x.y - player.y) -
                      Math.hypot(y.x - player.x, y.y - player.y))
      .slice(0, 3);
    for (const e of sorted) {
      const n = 8;
      const off = (this.alarm?.beat || 0) * (Math.PI / n);
      for (let i = 0; i < n; i++) {
        const ang = off + (i / n) * Math.PI * 2;
        enemyBullets.push(BulletSys.init({
          x: e.x, y: e.y, vx: Math.cos(ang) * 3.4, vy: Math.sin(ang) * 3.4,
          baseAngle: ang, speed: 3.4, r: 5, visualR: 5, dmg: 8,
          kind: "enemy", team: "enemy", ownerId: e, color: "#ffee00",
          ttl: 300, pierce: 1
        }, { straight: true, shape: "CIRCLE" }));
      }
    }
    if (SaveSys?.data?.settings?.sfx) AudioSys.playTone(880, 0.12, "square", 0.05);
  },

  // ----- 4. Neon Graffiti -----
  addGraffiti(x, y, charge) {
    const colors = ["#ff00aa", "#00f3ff", "#ffee00", "#00ff9d", "#b829ff"];
    for (let i = 0; i < 5; i++) {
      this.graffiti.push({
        x: x + (Math.random() - 0.5) * 50, y: y + (Math.random() - 0.5) * 50,
        r: 10 + Math.random() * 14, life: 700,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    if (this.graffiti.length > 140) this.graffiti.splice(0, this.graffiti.length - 140);
    this.graffitiCharge = chaosGraffitiCharge(charge, this.graffitiCharge);
    if (this.graffitiCharge >= 100) this.graffitiNova();
  },
  graffitiNova() {
    this.graffitiCharge = 0;
    const R = 460;
    shockwaves.push({ x: player.x, y: player.y, r: 14, maxR: R, color: "#ff00aa", alpha: 0.95 });
    enemyBullets = enemyBullets.filter(b => Math.hypot(b.x - player.x, b.y - player.y) > R);
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e && e.hp > 0 && Math.hypot(e.x - player.x, e.y - player.y) <= R + e.r) {
        e.hp -= getEffectivePlayerDmg() * 3;
        addParticles(e.x, e.y, "#ff00aa", 4);
        if (e.hp <= 0) handleEnemyDeath(e, i);
      }
    }
    addFloatText(player.x, player.y - 72, "🎨 GRAFFITI NOVA!", "#ff00aa");
    this.toast("🎨 塗鴉牆填滿——GRAFFITI NOVA！", "🎨 Graffiti wall full — NOVA!");
    AudioSys.playNova();
    if (this.infection) this.cureInfection("graffiti");
  },
  graffitiStep() {
    for (let i = this.graffiti.length - 1; i >= 0; i--) {
      if (--this.graffiti[i].life <= 0) this.graffiti.splice(i, 1);
    }
    // Standing on your graffiti: +DMG buff (teammate buff in SP
    // applies to you; MP graffiti is local-only, see report).
    const onTrail = this.graffiti.some(g =>
      Math.hypot(g.x - player.x, g.y - player.y) < g.r + 22);
    this.graffitiBuffTick = onTrail ? 30 : Math.max(0, this.graffitiBuffTick - 1);
  },

  // ----- 3. Bullet Gene Splice -----
  openSplice() {
    if (state !== "PLAY" || !player) return false;
    if (this.spliceCdTick > 0) {
      this.toast("🧬 基因編輯冷卻中", "🧬 Splice on cooldown");
      return false;
    }
    const owned = chaosOwnedGenes(player.upgradeCounts);
    this._spliceSel = [];
    let ov = document.getElementById("chaos-splice-overlay");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "chaos-splice-overlay";
      ov.style.cssText = "position:fixed;inset:0;z-index:30;background:rgba(3,4,10,.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px";
      document.body.appendChild(ov);
    }
    const isEn = this.isEn();
    ov.innerHTML = "";
    const title = document.createElement("div");
    title.style.cssText = "color:#00ff9d;font-weight:900;font-size:20px;text-align:center";
    const _sc = this.enh().spliceHeatCost;
    title.textContent = isEn ? `🧬 Pick 2 genes · ${_sc}🔥` : `🧬 揀 2 個基因 · ${_sc}🔥`;
    ov.appendChild(title);
    const row = document.createElement("div");
    row.className = "chaos-gene-row";
    for (const gid of owned) {
      const g = CHAOS_GENES.find(x => x.id === gid);
      const b = document.createElement("button");
      b.type = "button"; b.className = "chaos-gene-card";
      b.textContent = "🧬 " + (isEn ? g.en : g.zh);
      b.onclick = () => {
        if (this._spliceSel.includes(gid)) return;
        this._spliceSel.push(gid);
        b.classList.add("picked");
        if (this._spliceSel.length >= 2) {
          ov.style.display = "none";
          state = "PLAY"; syncBodyStateAttr();
          this.applySplice(this._spliceSel[0], this._spliceSel[1]);
        }
      };
      row.appendChild(b);
    }
    ov.appendChild(row);
    const cancel = document.createElement("button");
    cancel.type = "button"; cancel.className = "action-btn chaos-splice-cancel";
    cancel.textContent = isEn ? "Cancel" : "取消";
    cancel.onclick = () => { ov.style.display = "none"; state = "PLAY"; syncBodyStateAttr(); };
    ov.appendChild(cancel);
    ov.style.display = "flex";
    state = "PAUSE"; syncBodyStateAttr();
    return true;
  },
  applySplice(a, b) {
    const combo = chaosGeneSplice(a, b);
    if (!combo) return false;
    const _enh = this.enh();
    if (this.heat < _enh.spliceHeatCost) {
      this.toast(`🧬 狂熱不足（要${_enh.spliceHeatCost}）`, `🧬 Need ${_enh.spliceHeatCost} heat to splice`, "pink");
      return false;
    }
    this.heat -= _enh.spliceHeatCost;
    this.splice = combo;
    this.spliceCdTick = Math.round(_enh.spliceCdSec * 60);
    this.toast("🧬 基因編輯完成：" + (this.isEn() ? combo.en : combo.zh),
      "🧬 Spliced: " + combo.en);
    addFloatText(player.x, player.y - 66, this.isEn() ? combo.en : combo.zh, "#00ff9d");
    AudioSys.playPowerup();
    return true;
  },
  spliceStep() {
    if (this.spliceCdTick > 0) this.spliceCdTick--;
    const s = this.splice;
    const gold = this.auctionFx.goldUntilWave >= wave;
    const _spliceDmgMult = this.enh().spliceDmgMult;
    for (const b of [...bullets]) {
      if (b.kind !== "main") continue;
      if (!b._geneTagged) {
        b._geneTagged = true;
        if (gold) { b.color = "#ffee00"; b.dmg *= 1.15; }
        if (s) {
          if (s.homing) b.homing = Math.max(b.homing || 0, s.homing);
          if (s.pierce) { b.pierce += s.pierce; b.pierce0 = (b.pierce0 || 1) + s.pierce; }
          if (s.ricochet) { b.ricochet += s.ricochet; b.ricochet0 = (b.ricochet0 || 0) + s.ricochet; }
          if (s.dmg) b.dmg *= s.dmg;
          b.dmg *= _spliceDmgMult;
          b._gene = s;
        }
      }
      const g = b._gene;
      if (!g) continue;
      if (g.splitAt && !b._geneSplit && (b.age || 0) >= g.splitAt) {
        b._geneSplit = true;
        for (const off of [-0.42, 0.42]) {
          const ang = b.baseAngle + off;
          const idn = planeBulletIdentity(player.skinId);
          bullets.push(BulletSys.init({
            x: b.x, y: b.y, vx: Math.cos(ang) * b.speed, vy: Math.sin(ang) * b.speed,
            baseAngle: ang, speed: b.speed, r: 4, visualR: bulletVisualR(idn, "split"),
            dmg: b.dmg * 0.6, pierce: b.pierce, ricochet: b.ricochet,
            kind: "split", team: "player", ownerId: "player",
            skinId: player.skinId, color: "#00ff9d",
            homing: g.homing || 0, _gene: g, _geneSplit: true, _geneTagged: true
          }, { identity: idn, straight: true }));
        }
      }
      if (g.zap && !b._geneZapped) {
        const near = findNearestEnemy(b.x, b.y, 120);
        if (near) {
          b._geneZapped = true;
          zapFromSP(b.x, b.y, near, getEffectivePlayerDmg() * 0.8);
          if (g.leech && player.hp < player.maxHp) {
            player.hp = Math.min(player.maxHp, player.hp + 1.5);
          }
        }
      }
      if (g.leech && !g.zap && !b._geneLeeched && (b.age || 0) > 30) {
        const near = findNearestEnemy(b.x, b.y, 90);
        if (near) {
          b._geneLeeched = true;
          if (player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + 1);
        }
      }
    }
  },

  // ----- 5. Time Auction -----
  auctionCheck() {
    if (wave === this.lastWaveSeen) return;
    const prev = this.lastWaveSeen;
    this.lastWaveSeen = wave;
    if (wave % 2 !== 0 || this.mode === "coop" || this.mode === "mirror") return;
    if (state !== "PLAY" || !player || player.hp <= 0) return;
    if (typeof AfkSys !== "undefined" && AfkSys.autoBattle) return;
    this.openAuction();
  },
  openAuction() {
    const lots = chaosAuctionLots(this.rng, 3);
    this.auction = { lots, wave };
    let ov = document.getElementById("chaos-auction-overlay");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "chaos-auction-overlay";
      ov.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 92px);z-index:30;background:rgba(3,4,10,.88);border:1px solid #ffee00;border-radius:14px;display:flex;flex-direction:column;align-items:center;gap:10px;padding:14px;max-width:min(94vw,680px)";
      document.body.appendChild(ov);
    }
    const isEn = this.isEn();
    ov.innerHTML = "";
    const title = document.createElement("div");
    title.style.cssText = "color:#ffee00;font-weight:900;font-size:20px;text-align:center";
    title.textContent = (isEn ? "⏳ Time Auction — Wave " : "⏳ 時空拍賣行——第") + wave +
      (isEn ? " · bid heat/HP" : "波 · 用狂熱/HP競投");
    ov.appendChild(title);
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:640px";
    for (const lot of lots) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "action-btn btn-secondary";
      b.style.cssText = "flex:1 1 160px;padding:14px 8px";
      b.textContent = (isEn ? lot.en : lot.zh) + " · " +
        (lot.pay === "heat" ? "🔥" + lot.cost : "❤️" + lot.cost);
      b.onclick = () => {
        if (this.payAuction(lot)) ov.style.display = "none";
      };
      row.appendChild(b);
    }
    ov.appendChild(row);
    const skip = document.createElement("button");
    skip.type = "button"; skip.className = "action-btn";
    skip.textContent = isEn ? "Skip auction" : "唔拍，跳過";
    skip.onclick = () => { ov.style.display = "none"; };
    ov.appendChild(skip);
    ov.style.display = "flex";
    // Non-pausing 12s bidding window between waves.
    const auctionWave = wave;
    setTimeout(() => {
      if (this.auction && this.auction.wave === auctionWave) {
        ov.style.display = "none";
        this.auction = null;
      }
    }, 12000);
  },
  payAuction(lot) {
    if (lot.pay === "heat") {
      if (this.heat < lot.cost) {
        this.toast("⏳ 狂熱不足", "⏳ Not enough heat", "pink");
        return false;
      }
      this.heat -= lot.cost;
    } else {
      if (player.hp <= lot.cost + 5) {
        this.toast("⏳ HP 太低，唔可以咁賭", "⏳ HP too low to bid", "pink");
        return false;
      }
      player.hp -= lot.cost;
    }
    this.applyAuctionLot(lot.id);
    this.toast("⏳ 拍賣成交：" + (this.isEn() ? lot.en : lot.zh),
      "⏳ Auction won: " + lot.en);
    AudioSys.playCoin();
    return true;
  },
  applyAuctionLot(id) {
    if (id === "boss-laser-off") this.auctionFx.bossLaserOff = true;
    else if (id === "boss-weak-big") this.auctionFx.bossWeakBig = true;
    else if (id === "boss-slow") this.auctionFx.bossSlow = true;
    else if (id === "gold-bullets") this.auctionFx.goldUntilWave = wave;
    else if (id === "safe-zone") {
      this.auctionFx.safeZone = { x: player.x, y: player.y, r: 190, untilWave: wave };
    } else if (id === "danger-coins") {
      const a = this.rng() * Math.PI * 2;
      this.auctionFx.dangerZone = {
        x: clampToMap(player.x + Math.cos(a) * 380, 80),
        y: clampToMap(player.y + Math.sin(a) * 380, 80),
        r: 150, untilWave: wave, tick: 0
      };
    }
  },
  auctionStep() {
    const fx = this.auctionFx;
    if (fx.safeZone) {
      if (wave > fx.safeZone.untilWave) fx.safeZone = null;
      else if (Math.hypot(player.x - fx.safeZone.x, player.y - fx.safeZone.y) < fx.safeZone.r &&
               this.tick % 30 === 0 && player.hp < player.maxHp) {
        player.hp = Math.min(player.maxHp, player.hp + 3);
        addFloatText(player.x, player.y - 34, "🛡️ +3 HP", "#00ff9d");
      }
    }
    if (fx.dangerZone) {
      const z = fx.dangerZone;
      if (wave > z.untilWave) fx.dangerZone = null;
      else if (Math.hypot(player.x - z.x, player.y - z.y) < z.r) {
        if (++z.tick % 30 === 0) {
          runCoins += 18;
          addFloatText(player.x, player.y - 34, "💰 +18", "#ffee00");
          if (z.tick % 90 === 0) damagePlayer(6);
        }
      }
    }
  },

  // ----- 6. Ghost Fleet -----
  spawnGhost(build, label) {
    const counts = (build && build.counts) || {};
    const shots = Math.max(1, Math.min(5, 1 + (counts.multishot || 0)));
    const hp = Math.round((420 + wave * 60 + Object.values(counts).reduce((s, n) => s + n, 0) * 35) * this.enh().ghostHpMult);
    const a = this.rng() * Math.PI * 2;
    const ghost = {
      x: clampToMap(player.x + Math.cos(a) * 520, 30),
      y: clampToMap(player.y + Math.sin(a) * 520, 30),
      r: 20, hp, maxHp: hp, speed: 0, color: "#b8f4ff", type: "GHOST",
      xpVal: 40, shootTick: 0, stunTick: 0, angle: 0, elite: true,
      flank: 1, dodgeTick: 0, dodgeCdTick: 0, dodgeDir: 1,
      retreatTick: 0, retreatCdTick: 0,
      _ghostBuild: build || null, _ghostShots: shots,
      _ghostSkin: (build && build.skin) || "vanguard",
      _ghostLabel: label || "GHOST", _ghostTick: 0, _orbitA: a
    };
    enemies.push(ghost);
    this.ghostFleet.push(ghost);
    this.toast("👻 幽靈艦隊出現：" + ghost._ghostLabel,
      "👻 Ghost Fleet: " + ghost._ghostLabel);
    return ghost;
  },
  ghostStep() {
    this.ghostFleet = this.ghostFleet.filter(g => enemies.includes(g) && g.hp > 0);
    for (const g of this.ghostFleet) {
      g._ghostTick++;
      g._orbitA += 0.011;
      const tx = player.x + Math.cos(g._orbitA) * 430;
      const ty = player.y + Math.sin(g._orbitA) * 430;
      g.x = clampToMap(g.x + (tx - g.x) * 0.02, g.r);
      g.y = clampToMap(g.y + (ty - g.y) * 0.02, g.r);
      g.angle = Math.atan2(player.y - g.y, player.x - g.x);
      if (g._ghostTick % this.enh().ghostFireTicks === 0) {
        const n = g._ghostShots || 1;
        for (let i = 0; i < n; i++) {
          const ang = g.angle + (i - (n - 1) / 2) * 0.15;
          enemyBullets.push(BulletSys.init({
            x: g.x, y: g.y, vx: Math.cos(ang) * 4.6, vy: Math.sin(ang) * 4.6,
            baseAngle: ang, speed: 4.6, r: 5, visualR: 5, dmg: 10,
            kind: "enemy", team: "enemy", ownerId: g, color: "#b8f4ff",
            ttl: 330, pierce: 1
          }, { straight: true, shape: "CIRCLE" }));
        }
      }
    }
    // Classic: a ghost fleet raids every 3 waves from wave 6.
    if (this.mode === "classic" && wave >= 6 && wave % 3 === 0 &&
        this._ghostWaveSeen !== wave && !this.ghostFleet.length) {
      this._ghostWaveSeen = wave;
      this.spawnGhost(this.currentBuild(), "你嘅幽靈 build");
    }
  },
  async ghostFleetFlow() {
    const input = await NeonUI.prompt(
      this.isEn()
        ? "Paste a Build Code to fight its ghost (blank = your own build):"
        : "貼 Build Code 打佢嘅幽靈（留空 = 打自己個 build）：",
      { placeholder: "NEON1...." });
    let build = this.currentBuild();
    if (input) {
      build = chaosDecodeBuild(input);
      if (!build) {
        this.toast("❌ Build Code 無效", "❌ Invalid Build Code", "pink");
        return;
      }
    }
    this.startMode("ghost", build);
  },

  // ----- 7. Viral Infection -----
  spawnVirus(hops, x, y) {
    const a = this.rng() * Math.PI * 2;
    const v = {
      x: x !== undefined ? x : clampToMap(player.x + Math.cos(a) * 460, 24),
      y: y !== undefined ? y : clampToMap(player.y + Math.sin(a) * 460, 24),
      r: 16, hp: 130 + wave * 26, maxHp: 130 + wave * 26, speed: 2.9,
      color: "#39ff14", type: "VIRUS", xpVal: 18, shootTick: 0,
      stunTick: 0, angle: 0, elite: true, flank: 1, dodgeTick: 0,
      dodgeCdTick: 0, dodgeDir: 1, retreatTick: 0, retreatCdTick: 0,
      _hops: hops || 0
    };
    enemies.push(v);
    return v;
  },
  infectPlayer(hops) {
    if (this.infection) return;
    this.infection = { ticksLeft: 15 * 60, hops: hops || 0 };
    this.toast("🦠 你感染咗！15秒內殺敵傳染出去，唔係就爆",
      "🦠 Infected! Kill to pass it on in 15s or explode", "pink");
    addFloatText(player.x, player.y - 66, "🦠 INFECTED 15s", "#39ff14");
    AudioSys.playHit();
  },
  cureInfection(how) {
    if (!this.infection) return;
    this.infection = null;
    runCoins += 120;
    this.addHeat(18);
    this.toast("💊 感染解除 +120星幣", "💊 Cured +120 coins");
    addFloatText(player.x, player.y - 60, "💊 CURED +120", "#39ff14");
  },
  infectionStep() {
    if (!this.infection && this.tick >= this.nextVirusTick && wave >= 2 &&
        !enemies.some(e => e.type === "VIRUS")) {
      this.spawnVirus(0);
      this.nextVirusTick = this.tick + 35 * 60;
      this.toast("🦠 病毒載體接近中", "🦠 Virus carrier incoming");
    }
    if (!this.infection) return;
    if (--this.infection.ticksLeft <= 0) {
      const hops = this.infection.hops;
      this.infection = null;
      this.nextVirusTick = this.tick + 35 * 60;
      shockwaves.push({ x: player.x, y: player.y, r: 12, maxR: 300, color: "#39ff14", alpha: 0.95 });
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (e && e.hp > 0 && Math.hypot(e.x - player.x, e.y - player.y) < 300) {
          e.hp -= getEffectivePlayerDmg() * 2;
          if (e.hp <= 0) handleEnemyDeath(e, i);
        }
      }
      addFloatText(player.x, player.y - 66, "🦠💥 VIRAL EXPLOSION!", "#39ff14");
      player.hurtCd = 0;
      damagePlayer(26);
      AudioSys.playNova();
    }
  },

  // ----- 8. Dimension Anchor -----
  anchorAction() {
    if (state !== "PLAY" || !player || player.hp <= 0) return false;
    if (!this.anchor) {
      if (this.anchorCdTick > 0) {
        this.toast("⚓ 維度錨點冷卻中 " + Math.ceil(this.anchorCdTick / 60) + "s",
          "⚓ Anchor cooldown " + Math.ceil(this.anchorCdTick / 60) + "s");
        return false;
      }
      this.anchor = {
        x: player.x, y: player.y, hp: player.hp, shield: player.shield,
        heat: this.heat, dashCd: player.dashCd, burstCd: player.burstCd,
        parryCd: (typeof ParrySys !== "undefined" ? ParrySys.cd : 0),
        untilTick: this.tick + Math.round(this.enh().anchorDurSec * 60)
      };
      addFloatText(player.x, player.y - 58, "⚓ ANCHOR SET", "#00f3ff");
      this.toast("⚓ 錨點已放——再撳 V/⚓ 傳送返嚟（連 HP/狂熱/冷卻）",
        "⚓ Anchor set — press V/⚓ to return (HP/heat/cooldowns restored)");
      AudioSys.playPowerup();
      return true;
    }
    const a = this.anchor;
    this.anchor = null;
    this.anchorCdTick = Math.round(this.enh().anchorCdSec * 60);
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 160, color: "#00f3ff", alpha: 0.9 });
    player.x = a.x; player.y = a.y;
    player.hp = Math.min(player.maxHp, Math.max(player.hp, a.hp));
    player.shield = Math.max(player.shield, a.shield);
    this.heat = a.heat;
    player.dashCd = a.dashCd; player.burstCd = a.burstCd;
    if (typeof ParrySys !== "undefined") ParrySys.cd = a.parryCd;
    player.hurtCd = Math.max(player.hurtCd, 60);
    shockwaves.push({ x: a.x, y: a.y, r: 10, maxR: 200, color: "#00f3ff", alpha: 0.95 });
    addFloatText(a.x, a.y - 58, "⚓ DIMENSION RETURN!", "#00f3ff");
    AudioSys.playDash();
    updateHUD(true);
    return true;
  },

  // ----- 2. Soul Swap (SP variant) -----
  soulSwapStep() {
    if (this.soulSwapCdTick > 0) this.soulSwapCdTick--;
    if (this.invulnTick > 0) {
      this.invulnTick--;
      player.hurtCd = Math.max(player.hurtCd, 2);
    }
  },
  soulSwapWith(e) {
    // SP: killing mirror boss / elite swaps hull identity + build
    // counts + heat with the victim's stored build, 3s invuln.
    // MP swap is host/server authoritative (see multiplayer.js).
    if (this.soulSwapCdTick > 0) return false;
    const victimCounts = e._mirrorCounts || { multishot: 1, pierce: 1 };
    const victimSkin = e._mirrorSkin || player.skinId;
    const myCounts = { ...(player.upgradeCounts || {}) };
    const mySkin = player.skinId;
    // Rebuild player stats from victim counts (clamped).
    const base = { multishot: 1, pierce: 1, ricochet: 0, orbitals: 0,
      droneLvl: 0, teslaLvl: 0, missileLvl: 0, vampLvl: 0 };
    Object.assign(player, base);
    player.upgradeCounts = {};
    for (const [id, n] of Object.entries(victimCounts)) {
      const u = RUN_UPGRADES.find(x => x.id === id);
      if (!u) continue;
      const stacks = Math.max(0, Math.min(10, Math.floor(n) || 0));
      for (let i = 0; i < stacks; i++) {
        try { u.apply(player); } catch (err) {}
        player.upgradeCounts[id] = (player.upgradeCounts[id] || 0) + 1;
      }
    }
    player.skinId = victimSkin;
    if (typeof planePalette === "function") player.skinColor = planePalette(victimSkin).primary;
    this.heat = Math.min(100, this.heat + 25);
    this.invulnTick = 3 * 60;
    player.hurtCd = Math.max(player.hurtCd, 180);
    this.soulSwapCdTick = 20 * 60;
    this.checkFusions(true);
    addFloatText(player.x, player.y - 74, "👻 SOUL SWAP! 3s INVULN", "#b8f4ff");
    this.toast("👻 靈魂互換：你而家用緊對方機體+build（3秒無敵）",
      "👻 Soul Swap: you now fly their hull+build (3s invuln)");
    AudioSys.playNova();
    return true;
  }
});

// Wrap chaos1 lifecycle/step/kill/draw/hud with chaos2 systems.
(function () {
  const _onRunStart = NeonChaos.onRunStart.bind(NeonChaos);
  NeonChaos.onRunStart = function () {
    _onRunStart();
    this.alarm = null; this.nextAlarmTick = 1800;
    this.graffiti = []; this.graffitiCharge = 0; this.graffitiBuffTick = 0;
    this.splice = null; this.spliceCdTick = 0; this._spliceSel = [];
    this.auction = null; this.lastWaveSeen = wave; this.auctionFx = {};
    this.ghostFleet = []; this.fragments = 0; this._ghostWaveSeen = 0;
    this.infection = null; this.nextVirusTick = 2100;
    this.anchor = null; this.anchorCdTick = 0;
    this.soulSwapCdTick = 0; this.invulnTick = 0;
    if (this.mode === "ghost") {
      this.modeTicksLeft = 90 * 60;
      this.spawnGhost(this.pendingBuild || this.currentBuild(), "Build Code 幽靈");
      this.toast("👻 幽靈艦隊：90秒內擊破佢拎 build 碎片",
        "👻 Ghost Fleet: break it in 90s for build fragments");
    }
    this.ensureChaos2Hud();
  };
  const _dmgMult = NeonChaos.dmgMult.bind(NeonChaos);
  NeonChaos.dmgMult = function () {
    return _dmgMult() * (this.graffitiBuffTick > 0 ? 1.12 : 1);
  };
  const _onKill = NeonChaos.onKill.bind(NeonChaos);
  NeonChaos.onKill = function (e) {
    _onKill(e);
    if (!e || !player) return;
    this.addGraffiti(e.x, e.y, e.type === "BOSS" ? 30 : e.elite ? 10 : 4);
    if (e.type === "GHOST") {
      const frags = 3 + Math.floor(this.rng() * 3) + this.enh().ghostFragBonus;
      this.fragments += frags;
      for (let i = 0; i < frags; i++) {
        gems.push({ x: clampToMap(e.x + (Math.random() - 0.5) * 110, 8),
          y: clampToMap(e.y + (Math.random() - 0.5) * 110, 8),
          r: 7, type: "COIN", val: 60 });
      }
      player.pendingUpgrades++;
      this.toast("👻 幽靈擊破！+" + frags + " build 碎片 +1升級",
        "👻 Ghost broken! +" + frags + " fragments +1 upgrade");
      if (this.mode === "ghost" && !this.won) {
        this.won = true;
        runCoins += 400;
        setTimeout(() => this.endMode(true), 600);
      } else if (state === "PLAY") triggerLevelUp();
    }
    if (e.type === "VIRUS") {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (!this.infection && d < 340) this.infectPlayer(e._hops || 0);
      else if (!this.infection) {
        runCoins += 80;
        addFloatText(e.x, e.y - 30, "💊 CARRIER DOWN +80", "#39ff14");
      }
      this.nextVirusTick = this.tick + 35 * 60;
    } else if (this.infection && e.type !== "WEAKPOINT") {
      // Pass infection to a fresh carrier at the kill site.
      const hops = this.infection.hops;
      this.cureInfection("pass");
      if (chaosInfectionNext(hops) === "pass") {
        this.spawnVirus(hops + 1, e.x, e.y);
        addFloatText(e.x, e.y - 36, "🦠 PASSED!", "#39ff14");
      }
    }
    if ((e._mirror || (e.elite && e.type === "BOSS")) && this.mode !== "coop") {
      this.soulSwapWith(e);
    }
  };
  const _step = NeonChaos.step.bind(NeonChaos);
  NeonChaos.step = function () {
    _step();
    if (!player || state !== "PLAY") return;
    if (this.anchorCdTick > 0) this.anchorCdTick--;
    if (this.anchor && this.tick > this.anchor.untilTick) {
      this.anchor = null;
      this.toast("⚓ 錨點過期", "⚓ Anchor expired");
    }
    this.alarmStep();
    this.graffitiStep();
    this.spliceStep();
    this.auctionCheck();
    if (state !== "PLAY") return;
    this.auctionStep();
    this.ghostStep();
    this.infectionStep();
    this.soulSwapStep();
    // Virus carrier contact infects.
    for (const e of enemies) {
      if (e.type === "VIRUS" && e.hp > 0 &&
          Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r + 6) {
        if (!this.infection) this.infectPlayer(e._hops || 0);
        e.hp = 0;
        handleEnemyDeath(e, enemies.indexOf(e));
        break;
      }
    }
    this.updateChaos2Hud();
  };
  const _draw = NeonChaos.drawWorld.bind(NeonChaos);
  NeonChaos.drawWorld = function (c) {
    _draw(c);
    if (!player) return;
    // Graffiti trails
    for (const g of this.graffiti) {
      c.save();
      // Faint wash + thin ring: readable trail, never hides
      // enemies/bullets (was alpha .5 filled discs, r up to 38).
      c.globalAlpha = Math.min(0.16, (g.life / 700) * 0.16);
      c.fillStyle = g.color;
      c.beginPath(); c.arc(g.x, g.y, g.r, 0, Math.PI * 2); c.fill();
      c.globalAlpha = Math.min(0.4, (g.life / 700) * 0.4);
      c.strokeStyle = g.color; c.lineWidth = 2;
      c.beginPath(); c.arc(g.x, g.y, g.r, 0, Math.PI * 2); c.stroke();
      c.restore();
    }
    if (this.alarm) {
      c.save();
      c.font = "900 30px Orbitron, sans-serif";
      c.textAlign = "center";
      c.fillStyle = this.alarm.phase === "freeze" ? "#00f3ff" : "#ffee00";
      c.fillText(this.alarm.phase === "warn" ? "⏰ ALARM!" :
        this.alarm.phase === "freeze" ? "⏰ FREEZE — PARRY ON BEAT!" : "⏰ BURST!",
        player.x, player.y - 110);
      c.restore();
    }
    if (this.anchor) {
      c.save();
      c.strokeStyle = "#00f3ff"; c.lineWidth = 3;
      c.setLineDash([10, 8]);
      c.lineDashOffset = -performance.now() * 0.04;
      c.beginPath(); c.arc(this.anchor.x, this.anchor.y, 34, 0, Math.PI * 2); c.stroke();
      c.setLineDash([]);
      c.font = "26px sans-serif"; c.textAlign = "center";
      c.fillText("⚓", this.anchor.x, this.anchor.y + 8);
      c.restore();
    }
    const fx = this.auctionFx;
    if (fx.safeZone) {
      c.save();
      c.strokeStyle = "#00ff9d"; c.lineWidth = 3;
      c.beginPath(); c.arc(fx.safeZone.x, fx.safeZone.y, fx.safeZone.r, 0, Math.PI * 2); c.stroke();
      c.fillStyle = "rgba(0,255,157,.07)"; c.fill();
      c.restore();
    }
    if (fx.dangerZone) {
      c.save();
      c.strokeStyle = "#ffee00"; c.lineWidth = 3;
      c.setLineDash([14, 10]);
      c.beginPath(); c.arc(fx.dangerZone.x, fx.dangerZone.y, fx.dangerZone.r, 0, Math.PI * 2); c.stroke();
      c.fillStyle = "rgba(255,238,0,.08)"; c.fill();
      c.restore();
    }
    for (const e of enemies) {
      if (e.type === "GHOST") {
        c.save();
        c.globalAlpha = 0.75;
        c.translate(e.x, e.y); c.rotate(e.angle || 0);
        c.strokeStyle = "#b8f4ff"; c.lineWidth = 3;
        c.beginPath();
        c.moveTo(24, 0); c.lineTo(-16, 15); c.lineTo(-9, 0); c.lineTo(-16, -15);
        c.closePath(); c.stroke();
        c.restore();
        c.save();
        c.font = "20px sans-serif"; c.textAlign = "center";
        c.fillText("👻", e.x, e.y - e.r - 10);
        c.restore();
      }
      if (e.type === "VIRUS") {
        c.save();
        c.font = "22px sans-serif"; c.textAlign = "center";
        c.fillText("🦠", e.x, e.y - e.r - 8);
        c.restore();
      }
    }
    if (this.infection) {
      c.save();
      c.strokeStyle = "#39ff14"; c.lineWidth = 3;
      c.beginPath();
      c.arc(player.x, player.y, 30,
        -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (this.infection.ticksLeft / 900));
      c.stroke();
      c.restore();
    }
  };
  NeonChaos.ensureChaos2Hud = function () {
    this.ensureHud();
    if (document.getElementById("chaos2-hud")) return;
    const hud = document.createElement("div");
    hud.id = "chaos2-hud";
    const coarse = typeof matchMedia !== "undefined" &&
      matchMedia("(pointer:coarse)").matches;
    const mk = (id, label, key, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.id = id; b.className = "chaos-action-btn";
      b.setAttribute("aria-label", label + " (" + key + ")");
      b.textContent = label + (coarse ? "" : " (" + key + ")");
      b.addEventListener("pointerdown", ev => {
        ev.preventDefault(); ev.stopPropagation(); fn();
      });
      hud.appendChild(b);
      return b;
    };
    mk("chaos-splice-btn", "🧬 SPLICE", "G", () => this.openSplice());
    mk("chaos-anchor-btn", "⚓ ANCHOR", "V", () => this.anchorAction());
    document.body.appendChild(hud);
    window.addEventListener("keydown", e => {
      if (e.repeat || state !== "PLAY" ||
          (typeof MP !== "undefined" && MP.active)) return;
      if (e.code === "KeyG") this.openSplice();
      if (e.code === "KeyV") this.anchorAction();
    });
  };
  const _statusBits = NeonChaos.statusBits.bind(NeonChaos);
  NeonChaos.statusBits = function () {
    // Urgent first, icon+timer only, capped at 4 by updateHud.
    const bits = [];
    if (this.infection) bits.push("🦠" + Math.ceil(this.infection.ticksLeft / 60) + "s");
    if (this.alarm) bits.push("⏰" + this.alarm.phase);
    if (this.graffitiCharge > 0) bits.push("🎨" + Math.floor(this.graffitiCharge) + "%");
    if (this.splice) bits.push("🧬" + this.splice.id);
    if (this.anchor) bits.push("⚓✓");
    else if (this.anchorCdTick > 0) bits.push("⚓" + Math.ceil(this.anchorCdTick / 60) + "s");
    if (this.fragments) bits.push("🧩" + this.fragments);
    return bits.concat(_statusBits());
  };
  NeonChaos.updateChaos2Hud = function () {
    const hud = document.getElementById("chaos2-hud");
    if (!hud) return;
    const inSp = state === "PLAY" && !(typeof MP !== "undefined" && MP.active);
    hud.style.display = inSp ? "flex" : "none";
    // Status text is owned solely by updateHud (replace-only).
    if (inSp) this.updateHud();
  };
  const _menu = NeonChaos.ensureMenuButtons.bind(NeonChaos);
  NeonChaos.ensureMenuButtons = function () {
    _menu();
    const row = document.getElementById("chaos-menu-row");
    if (!row || document.getElementById("chaos-ghost-btn")) return;
    const b = document.createElement("button");
    b.type = "button"; b.id = "chaos-ghost-btn";
    b.className = "action-btn btn-secondary";
    b.style.cssText = "flex:1 1 30%;min-width:104px;font-size:.8rem;padding:9px 4px";
    b.textContent = "👻 幽靈艦隊";
    b.onclick = () => this.ghostFleetFlow();
    row.appendChild(b);
  };
  // Auction boss lots consumed at boss decoration.
  const _decorate = NeonChaos.decorateBoss.bind(NeonChaos);
  NeonChaos.decorateBoss = function (e, opts) {
    const boss = _decorate(e, opts);
    if (this.auctionFx.bossLaserOff) {
      boss._laserTick = 999999;
      this.auctionFx.bossLaserOff = false;
      this.toast("⏳ 拍賣生效：Boss 雷射已封印", "⏳ Auction: boss laser sealed");
    }
    if (this.auctionFx.bossSlow) {
      boss.speed *= 0.7;
      this.auctionFx.bossSlow = false;
    }
    if (this.auctionFx.bossWeakBig && boss._weak) {
      boss._weak.r = 26;
      this.auctionFx.bossWeakBig = false;
    }
    return boss;
  };
})();

// MP chaos2 derived toasts: soul swap / infection from snapshot.
(function () {
  const _mpStep = NeonChaos.mpStep.bind(NeonChaos);
  NeonChaos.mpStep = function () {
    _mpStep();
    if (typeof MP === "undefined" || !MP.active) return;
    const me = MP.players[MP.myId];
    if (!me) return;
    if (this._mpSkinSeen && me.skin && me.skin !== this._mpSkinSeen) {
      this.toast("👻 SOUL SWAP：你而家用緊對方機體（3秒無敵）",
        "👻 Soul Swap: you fly their hull now (3s invuln)", "pink");
    }
    if (me.skin) this._mpSkinSeen = me.skin;
    const infected = (me.infectedMs || 0) > 0 ||
      ((me.infectedUntil || 0) > performance.now());
    if (infected && !this._mpInfectedSeen) {
      this.toast("🦠 你感染咗！15秒內殺敵傳染/解毒，唔係就爆",
        "🦠 Infected! Kill within 15s to pass/cure or explode", "pink");
    }
    this._mpInfectedSeen = infected;
  };
})();
