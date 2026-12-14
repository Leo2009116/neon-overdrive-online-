// ============================================================
// NEON OVERDRIVE ONLINE // chaos.js  (20261214-chaos1)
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
    const bonus = chaosCashoutBonus(this.heat);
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
    hud.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 86px);z-index:7;display:flex;gap:8px;align-items:center;font-family:'Share Tech Mono',monospace;pointer-events:none";
    hud.innerHTML =
      '<div id="chaos-heat" style="background:rgba(4,6,12,.72);border:1px solid #ff8a00;border-radius:8px;padding:4px 10px;color:#ffb300;font-size:12px;min-width:150px;text-align:center">🔥 HEAT T0</div>' +
      '<button type="button" id="chaos-cashout-btn" style="pointer-events:auto;background:rgba(4,6,12,.85);border:1px solid #ffee00;border-radius:8px;padding:6px 12px;color:#ffee00;font-weight:800;cursor:pointer">💰 CASH OUT (C)</button>' +
      '<div id="chaos-status" style="background:rgba(4,6,12,.72);border:1px solid #00f3ff;border-radius:8px;padding:4px 10px;color:#00f3ff;font-size:12px;text-align:center"></div>';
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
    heatEl.textContent = `🔥 HEAT T${m.tier} ${Math.floor(this.heat)} · DMG x${m.dmgMult.toFixed(2)} · ₵x${this.coinMult().toFixed(1)} ${beat}`;
    const st = document.getElementById("chaos-status");
    if (st) {
      const bits = [];
      if (this.modeTicksLeft > 0) bits.push("⏱️ " + Math.ceil(this.modeTicksLeft / 60) + "s");
      if (this.stolen) bits.push("🕵️ " + this.stolen.kind + " " +
        Math.ceil((this.stolen.untilTick - this.tick) / 60) + "s");
      if (this.event) bits.push("⚠️ " + this.event.kind);
      if (!this.rewindUsed) bits.push("⏪x1");
      st.textContent = bits.join(" · ");
      st.style.display = bits.length ? "" : "none";
    }
  },
  ensureMenuButtons() {
    if (document.getElementById("chaos-menu-row")) return;
    const startBtn = document.getElementById("start-btn");
    if (!startBtn || !startBtn.parentElement) return;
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
    startBtn.parentElement.insertBefore(row, startBtn.nextSibling);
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
