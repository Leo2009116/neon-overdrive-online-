;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix75-test");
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
// uifix11: CASH OUT replaced by 狂熱加速 BOOST. Pressing at
// T1+ consumes ALL heat for a brief acceleration: move speed
// +45%/+65%/+85%/+110% at T1..T4 for 2.0/2.7/3.3/4.0s (uifix12
// faster boost; ARMORY 狂熱引擎 x1.30 cap -> +143% max), plus
// fire-rate +8%/tier. No coin payout (holding heat still
// multiplies coins). ARMORY 狂熱引擎 scales potency/duration.
// uifix24: every boost activation grants +1 stack for the rest
// of the run, NO cap (infinite stacking, user request). Per
// stack, additive-consistent with the heat tier pipeline:
// damage +3%, fire rate +2% (delay /1.02-per-stack additive),
// move speed +1.5%, heat gain +4%. Stacks reset on run start,
// never persisted. Heat also charges 50% faster at base.
// uifix56: shooter planes press frenzy manually again and
// charge slowly — gain base 0.375, half the uifix53 manual
// rate (0.75). Shooter stacks cap at 60 (speed x2.30,
// collision x2.5). Ram planes (Phantom/Manta, no bullets)
// stay always-on with NO stack/speed/collision cap: stacks
// +1/2.5s and +2/kill forever, speed 2.55*(1+0.004n),
// collision 1+0.04n. Ram damage taken falls asymptotically:
// reduction = 0.85*n/(n+40), approaching but never reaching
// 85% (no invincibility, never negative damage).
const CHAOS_HEAT_GAIN_BASE = 0.375;
const CHAOS_FRENZY_STACK_CAP = 60; // shooter only
function chaosBoostStackMods(stacks, isRam) {
  const raw = Math.max(0, Math.floor(stacks || 0));
  const n = isRam ? raw : Math.min(CHAOS_FRENZY_STACK_CAP, raw);
  const d = Math.min(30, n);
  return {
    stacks: n,
    dmgMult: 1 + 0.03 * d,
    fireMult: 1 / (1 + 0.02 * d),   // delay multiplier
    speedMult: 1 + 0.006 * n,
    collisionMult: isRam ? 1 + 0.04 * n
      : Math.min(2.5, 1 + 0.03 * n),
    ramCollisionMult: 1 + 0.04 * n,
    heatGainMult: 1
  };
}
function chaosFrenzySpeed(stacks, isRam) {
  const raw = Math.max(0, Math.floor(stacks || 0));
  if (isRam) return Math.min(3.6, 2.55 * (1 + 0.004 * raw)); // uifix57-test P0: cap speed only; stacks/collision/DR stay uncapped
  const n = Math.min(CHAOS_FRENZY_STACK_CAP, raw);
  return Math.min(2.30, 1.77 * (1 + 0.006 * n));
}
function chaosFrenzyCollisionMult(stacks, isRam) {
  return chaosBoostStackMods(stacks, isRam).collisionMult;
}
function chaosRamDamageReduction(stacks) {
  const n = Math.max(0, Math.floor(stacks || 0));
  return 0.85 * n / (n + 40);
}
function chaosRamDamageTakenMult(stacks) {
  return 1 - chaosRamDamageReduction(stacks);
}
// uifix25: compact heat HUD text. The old single nowrap line
// overflowed narrow phones (user screenshot wave 42: text cut
// both edges, under NOVA/PARRY). Two short lines + compact
// multipliers keep every field visible at 360px.
function chaosFmtMult(v) {
  const n = Math.max(0, Number(v) || 0);
  if (n >= 10000) {
    const k = n / 1000;
    return (k >= 99.95 ? String(Math.round(k)) : k.toFixed(1)) + "k";
  }
  if (n >= 100) return String(Math.round(n));
  if (n >= 10) return n.toFixed(1);
  return n.toFixed(2);
}
function chaosHeatHudLines(o) {
  const en = !!o.en;
  const coin = o.coin < 100 ? Number(o.coin || 0).toFixed(1)
    : chaosFmtMult(o.coin);
  const line1 = (en ? "" : "狂熱") + "T" + o.tier + "·" +
    Math.floor(o.heat) + " DMG×" + chaosFmtMult(o.dmg) +
    " ₵×" + coin + (o.beat || "○");
  const bits = [];
  if (o.picks > 0) {
    let dots = "";
    for (let i = 0; i < o.picks; i++) dots += i < o.active ? "●" : "○";
    bits.push((en ? "" : "改裝") + dots);
  }
  if (o.stacks > 0) bits.push((en ? "STK" : "疊加") + "x" +
    (o.stacks >= 10000 ? chaosFmtMult(o.stacks) : o.stacks));
  if (o.boostSec > 0)
    bits.push((en ? "BST" : "加速") + o.boostSec.toFixed(1) + "s");
  return bits.length ? [line1, bits.join("·")] : [line1];
}
// uifix27: heat charge/release FX spec (pure, tested). Counts
// scale with tier (+ stacks on release) and shed with VFX tier
// so low quality never floods particles.
function chaosHeatFxSpec(tier, stacks, vfxTier) {
  const t = Math.max(0, Math.min(4, Math.floor(tier || 0)));
  const shed = [1, 0.7, 0.45, 0.25][vfxTier || 0] || 1;
  const st = Math.max(0, Math.floor(stacks || 0));
  return {
    chargePerKill: Math.max(1, Math.round((2 + 2 * t) * shed)),
    ambientEvery: t ? Math.max(3, 11 - 2 * t) : 0,
    ambientCount: t >= 4 ? 2 : 1,
    burst: Math.max(2, Math.round((10 + 6 * t + Math.min(20, st)) * shed)),
    ringR: 110 + 35 * t + Math.min(60, st * 2),
    auraAlpha: 0.10 + 0.07 * t,
    cap: Math.max(6, Math.round(42 * shed))
  };
}
function chaosHeatButtonState(heat) {
  const h = Math.max(0, Math.min(100, Number(heat) || 0));
  const tier = chaosHeatTier(h);
  return { pct: h, tier, ready: tier >= 1 };
}
// uifix56: ram always ready; shooter needs T1+ and a press.
function chaosAutoBoostReady(heat, boostTick, isRam) {
  return !!isRam || chaosHeatTier(heat) >= 1;
}
function chaosBoostSpec(heat, enh) {
  const tier = chaosHeatTier(heat);
  if (tier < 1) return null;
  const e = enh || {};
  // uifix53: shooter frenzy weaker than ram planes (x0.7 potency)
  const speedMult = 1 + [0, 0.45, 0.65, 0.85, 1.10][tier] * 0.7 * (e.boostPowerMult || 1);
  const ticks = Math.round([0, 120, 160, 200, 240][tier] * (e.boostDurMult || 1));
  return { tier, speedMult: Math.min(2.45, speedMult),
    ticks: Math.min(330, ticks), fireMult: 1 - 0.08 * tier };
}

// uifix15b event 狂熱召喚 (Heat Summon): reaching HEAT T4 in a
// classic run (wave>=3) attracts a Ghost Fleet raid. First T4
// triggers; repeats need a 90s cooldown. 3s warning banner
// before spawn; never overlaps an active/warning ghost. SP
// only (classic mode; MP/ghost/coop/mirror excluded). Fragments
// reward as normal (ghostFragBonus scales with perm level).
const HEAT_SUMMON_CD_TICKS = 90 * 60;
const HEAT_SUMMON_WARN_TICKS = 3 * 60;
function chaosHeatSummonReady(st) {
  if (!st || st.mode !== "classic") return false;
  if (chaosHeatTier(st.heat) < 4) return false;
  if ((st.wave || 0) < 3) return false;
  if (st.ghostActive || st.warning) return false;
  if (st.everTriggered && (st.tick - (st.lastTick || 0)) < HEAT_SUMMON_CD_TICKS)
    return false;
  return true;
}

// ----- ARMORY system enhancements (uifix2, moved uifix3) -----
// MOD/HEAT/GHOST levels (mod 0-20, heat/ghost 0-10), bought with coins in
// ARMORY (not on the lobby front), persisted in
// SaveSys.data.chaosEnh. Effects modest + capped; SP only.
const CHAOS_ENH_MAX = 10; // heat/ghost cap; mod cap raised uifix10
const CHAOS_ENH_DEFS = [
  { id: "splice", icon: "wrench", zh: "改裝系統", en: "Mod System", max: 20 },
  { id: "heat",   icon: "flame", zh: "狂熱引擎", en: "Heat", max: 10 },
  { id: "ghost",  icon: "ghost", zh: "幽靈艦隊", en: "Ghost", max: 10 }
];
function chaosEnhMax(id) {
  const d = CHAOS_ENH_DEFS.find(x => x.id === id);
  return d ? d.max : CHAOS_ENH_MAX;
}
function chaosEnhClamp(v, id) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(chaosEnhMax(id), n)) : 0;
}
function chaosEnhLevels(raw) {
  const r = (raw && typeof raw === "object") ? raw : {};
  // uifix15: fractional levels from unified permanent upgrade.
  const fc = (v, id) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(chaosEnhMax(id), n)) : 0;
  };
  return { splice: fc(r.splice, "splice"),
           heat: fc(r.heat, "heat"), ghost: fc(r.ghost, "ghost") };
}
// Cost lvl -> lvl+1 (0 at max). Lv0-10 as before (~220k total);
// mod Lv11-20 gentler 1.35x steps from the Lv10 price (~8M more).
function chaosEnhCost(id, lvl) {
  const l = chaosEnhClamp(lvl, id);
  if (l >= chaosEnhMax(id)) return 0;
  if (l < 10) return Math.round(1000 * Math.pow(1.65, l) / 10) * 10;
  return Math.round(1000 * Math.pow(1.65, 10) *
    Math.pow(1.35, l - 10) / 10) * 10;
}
function chaosEnhEffects(raw) {
  const L = chaosEnhLevels(raw);
  return {
    levels: L,
    // Mods are pre-picked on the start screen and apply
    // automatically in battle (no heat cost / cooldown / UI), so
    // mod enhancement is pure potency: +3%/lvl to Lv10, then
    // +2%/lvl to Lv20 (diminishing), cap x1.50.
    spliceDmgMult: 1 + 0.03 * Math.min(10, L.splice) +
      0.02 * Math.max(0, L.splice - 10),
    heatGainMult: 1 + 0.04 * L.heat,                     // +40% cap
    boostPowerMult: 1 + 0.03 * L.heat,                   // +30% cap
    boostDurMult: 1 + 0.04 * L.heat,                     // +40% cap
    ghostHpMult: 1 + 0.08 * L.ghost,                     // +80% cap
    ghostFireTicks: Math.max(60, Math.round(105 - 3 * L.ghost)), // 105 -> 75
    ghostFragBonus: Math.floor(L.ghost / 3)              // +0..3 frags
  };
}
function chaosEnhDescribe(id, lvl, en) {
  const cur = chaosEnhEffects({ [id]: lvl });
  const nxt = chaosEnhEffects({ [id]: Math.min(chaosEnhMax(id), chaosEnhClamp(lvl, id) + 1) });
  const f = {
    splice: e => en ? `Pre-pick up to 5 mods (slots unlock at perm Lv15/30/50) · mod DMG x${e.spliceDmgMult.toFixed(2)} · auto in battle`
                    : `預選最多 5 個改裝（槽位永久升級 Lv15/30/50 解鎖）· 改裝傷害 x${e.spliceDmgMult.toFixed(2)} · 戰鬥自動生效`,
    heat:   e => en ? `Heat gain x${e.heatGainMult.toFixed(2)} · boost power x${e.boostPowerMult.toFixed(2)} · boost time x${e.boostDurMult.toFixed(2)}`
                    : `狂熱增益 x${e.heatGainMult.toFixed(2)} · 加速威力 x${e.boostPowerMult.toFixed(2)} · 加速時間 x${e.boostDurMult.toFixed(2)}`,
    ghost:  e => en ? `Ghost HP x${e.ghostHpMult.toFixed(2)} · fire ${e.ghostFireTicks}t · +${e.ghostFragBonus} frags`
                    : `幽靈 HP x${e.ghostHpMult.toFixed(2)} · 射速 ${e.ghostFireTicks}t · 碎片 +${e.ghostFragBonus}`
  }[id];
  return f ? { cur: f(cur), next: f(nxt) } : { cur: "", next: "" };
}

const CHAOS_FUSIONS = [
  { id: "storm-missiles", needs: ["tesla", "missile"],
    nameZh: "風暴飛彈", nameEn: "Storm Missiles" },
  { id: "blood-saw", needs: ["orbital", "vamp"],
    nameZh: "血色鋸輪", nameEn: "Blood Saw Ring" },
  { id: "refraction", needs: ["pierce", "ricochet"],
    nameZh: "滿屏折射", nameEn: "Screen Refraction" }
];
function chaosFusionsForCounts(counts) {
  const c = counts || {};
  return CHAOS_FUSIONS.filter(f => f.needs.every(k => (c[k] || 0) > 0)).map(f => f.id);
}

const CHAOS_DEVIL_DEALS = [
  { id: "devil-legendary", zh: "魔鬼交易：傳說武器", en: "Devil Deal: Legendary",
    descZh: "即刻扣一半 HP，換多重+穿透+彈射各+1、傷害+40%",
    descEn: "Lose half HP now: +1 multishot/pierce/ricochet, +40% DMG" },
  { id: "devil-greed", zh: "魔鬼交易：貪婪詛咒", en: "Devil Deal: Greed Curse",
    descZh: "敵人永久快25%，但星幣 ×5（本局）",
    descEn: "Enemies +25% speed forever, star coins x5 this run" },
  { id: "devil-glass", zh: "魔鬼交易：玻璃大炮", en: "Devil Deal: Glass Cannon",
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
  heat: 0, lastKillTick: -9999, tick: 0, boostCd: 0, boostTick: 0, boostSpeedMult: 1, boostFireMult: 1, boostStacks: 0, _stackTick: 0,
  heatFx: [], _heatFlash: 0, _boostFxTier: 0, _boostFxTicks: 1,
  fusions: [], devil: {}, // devil flags: greed/glass
  event: null, nextEventTick: 2700, eventSeq: 0,
  snapshots: [], rewindUsed: false, ghost: null,
  beatStart: 0, lastBeat: -1, beatBuffTick: 0,
  modeTicksLeft: 0, bossRef: null, won: false, runGen: 0, _timerWarned: 0,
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
    // uifix15: 改裝/狂熱/幽靈 potency derives from the unified
    // permanent upgrade level (fractional legacy equivalents).
    if (typeof SaveSys !== "undefined" && typeof permDerived === "function") {
      const der = permDerived(permLevel(SaveSys.data));
      return chaosEnhEffects({ splice: der.splice, heat: der.heat, ghost: der.ghost });
    }
    return chaosEnhEffects(typeof SaveSys !== "undefined" ? SaveSys.data?.chaosEnh : null);
  },
  stackMods() { return chaosBoostStackMods(this.boostStacks, this.isRam()); },
  dmgMult() {
    let m = this.mods().dmgMult * this.stackMods().dmgMult;
    if (this.devil.glass) m *= 2;
    if (this.beatBuffTick > 0) m *= 1.25;
    return m;
  },
  coinMult() { return this.mods().coinMult * (this.devil.greed ? 5 : 1); },
  enemySpeedMult() { return this.mods().enemySpeedMult * (this.devil.greed ? 1.25 : 1); },
  vulnMult() {
    // uifix56: ram stacks reduce ALL damage taken (damagePlayer
    // routes through here), asymptotic max 85% reduction.
    return this.mods().vulnMult * (this.devil.glass ? 2 : 1) *
      (this.isRam() ? chaosRamDamageTakenMult(this.boostStacks) : 1);
  },
  damageReduction() {
    return this.isRam() ? chaosRamDamageReduction(this.boostStacks) : 0;
  },

  // ----- run lifecycle -----
  startMode(mode, build) {
    // uifix16: mirror/ghost standalone modes deleted (ghost
    // EVENT raids remain); co-op boss moved into multiplayer.
    if (["mirror", "ghost", "coop"].includes(mode)) mode = "classic";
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
    this.runGen++; // stale endMode timeouts from prior runs die here
    this._timerWarned = 0;
    this.heat = 0; this.lastKillTick = -9999; this.tick = 0; this.boostCd = 0; this.boostTick = 0; this.boostSpeedMult = 1; this.boostFireMult = 1; this.boostStacks = 0; this._stackTick = 0;
    this.heatFx = []; this._heatFlash = 0; this._boostFxTier = 0;
    this.fusions = []; this.devil = {};
    this.event = null; this.nextEventTick = 2700; this.eventSeq = 0;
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
      this.toast("Build Code 挑戰開始（90秒）", "Build Code challenge (90s)");
    }
    if (this.mode === "daily") this.toast("每日挑戰：90秒，種子已鎖定", "Daily: 90s, seed locked");
    if (this.mode === "coop") {
      wave = 5;
      spawnEnemy(true, { coop: true });
      this.toast("Co-op Boss：打弱點，格擋反射雷射！", "Co-op Boss: hit the weak point, parry the laser!");
    }
    if (this.mode === "mirror") {
      wave = 5;
      spawnEnemy(true, { mirror: true });
      this.toast("鏡像 Boss 複製咗你嘅 build！", "Mirror Boss copied your build!");
    }
    this.updateHud(true);
  },

  // ----- heat / boost (uifix11) -----
  // uifix27: heat FX + button wear the equipped plane's palette.
  planePal() {
    const id = (typeof player !== "undefined" && player && player.skinId) ||
      (typeof SaveSys !== "undefined" && SaveSys.data && SaveSys.data.selectedSkin) ||
      "vanguard";
    if (typeof planePalette === "function") return planePalette(id);
    return { primary: "#00f3ff", light: "#a5fbff", deep: "#013a40", faint: "rgba(0,243,255,.13)" };
  },
  vfxTier() {
    return (typeof window !== "undefined" && window.__neonVfxTier) || 0;
  },
  spawnChargeFx(count) {
    if (typeof player === "undefined" || !player) return;
    const spec = chaosHeatFxSpec(chaosHeatTier(this.heat), this.boostStacks, this.vfxTier());
    const pal = this.planePal();
    for (let i = 0; i < count; i++) {
      if (this.heatFx.length >= spec.cap) this.heatFx.shift();
      this.heatFx.push({
        ang: Math.random() * Math.PI * 2,
        dist: 64 + Math.random() * 56,
        spd: 2.2 + Math.random() * 2 + chaosHeatTier(this.heat) * 0.5,
        color: i % 3 === 2 ? pal.light : pal.primary,
        size: 1.8 + Math.random() * 2.2
      });
    }
  },
  planeId() {
    return (typeof player !== "undefined" && player && player.skinId) ||
      (typeof SaveSys !== "undefined" && SaveSys.data?.selectedSkin) || "vanguard";
  },
  isRam() { return chaosIsRamPlane(this.planeId()); },
  addHeat(n) {
    if (this.isRam()) { this.heat = 100; return; } // always frenzy
    // uifix56: slow manual charge (0.375 base, half uifix53).
    if (n > 0) n *= CHAOS_HEAT_GAIN_BASE * this.enh().heatGainMult;
    if (this.boostCd > 0) n *= 0.5; // post-boost heat-gain penalty
    const before = chaosHeatTier(this.heat);
    const prevHeat = this.heat;
    this.heat = Math.max(0, Math.min(100, this.heat + n));
    const after = chaosHeatTier(this.heat);
    if (this.heat > prevHeat && typeof player !== "undefined" && player)
      this.spawnChargeFx(chaosHeatFxSpec(after, this.boostStacks, this.vfxTier()).chargePerKill);
    if (after > before && player) {
      const pal = this.planePal();
      addFloatText(player.x, player.y - 56, "HEAT T" + after, pal.light);
      this._heatFlash = 16;
      this.spawnChargeFx(6 + 3 * after);
      AudioSys.playPowerup();
    }
  },
  gainStack(n) {
    // Ram: no cap. Shooter: cap 60.
    this.boostStacks = this.isRam()
      ? (this.boostStacks || 0) + n
      : Math.min(CHAOS_FRENZY_STACK_CAP, (this.boostStacks || 0) + n);
  },
  autoBoostStep() {
    // Ram only: +1 stack every 2.5s alive, always on.
    // Shooter: manual press only, nothing auto-fires.
    if (!this.isRam()) return false;
    if (++this._stackTick >= 150) { this._stackTick = 0; this.gainStack(1); }
    return this.boost();
  },
  boost() {
    if (state !== "PLAY" || !player || player.hp <= 0) return false;
    if (this.isRam()) { // always-on, no button, no heat cost
      this.heat = 100; this.boostTick = 999999;
      this.boostSpeedMult = chaosFrenzySpeed(this.boostStacks, true);
      this.boostFireMult = 1;
      this._boostFxTier = 4; this._boostFxTicks = 999999;
      return true;
    }
    // Shooter: manual press, needs T1+, consumes ALL heat.
    // uifix57-test P0: no refresh while active, no re-trigger on cooldown.
    if (this.boostTick > 0) {
      this.toast("狂熱加速進行中", "Boost already active");
      return false;
    }
    if (this.boostCd > 0) {
      this.toast("狂熱冷卻中（" + Math.ceil(this.boostCd / 60) + "s）",
        "Boost on cooldown (" + Math.ceil(this.boostCd / 60) + "s)");
      return false;
    }
    const spec = chaosBoostSpec(this.heat, this.enh());
    if (!spec) {
      this.toast("狂熱未夠（要 T1+ 先加速）", "Heat too low (need T1+ to boost)");
      return false;
    }
    this.heat = 0;
    this.gainStack(1);
    this.boostTick = spec.ticks;
    this.boostSpeedMult = spec.speedMult;
    this.boostFireMult = spec.fireMult;
    this.boostCd = 300; // 5s halved heat gain after boost
    const pal = this.planePal();
    const fx = chaosHeatFxSpec(spec.tier, this.boostStacks, this.vfxTier());
    this._boostFxTier = spec.tier;
    this._boostFxTicks = Math.max(1, spec.ticks);
    addFloatText(player.x, player.y - 60,
      (this.isEn() ? "BOOST +" : "狂熱加速 +") +
        Math.round((spec.speedMult - 1) * 100) + "%", pal.light);
    addFloatText(player.x, player.y - 82,
      (this.isEn() ? "STACK x" : "狂熱疊加 x") + this.boostStacks, pal.primary);
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: fx.ringR, color: pal.primary, alpha: 0.95 });
    shockwaves.push({ x: player.x, y: player.y, r: 6, maxR: Math.round(fx.ringR * 0.65), color: pal.light, alpha: 0.8 });
    if (typeof addParticles === "function") {
      addParticles(player.x, player.y, pal.primary, fx.burst);
      addParticles(player.x, player.y, pal.light, Math.ceil(fx.burst / 2));
    }
    this._heatFlash = 20;
    AudioSys.playPowerup();
    this.updateHud(true);
    return true;
  },
  collisionMult() {
    return chaosFrenzyCollisionMult(this.boostStacks, this.isRam());
  },
  // Speed/fire multipliers consumed by engine.js movement+fire.
  boostSpeed() {
    if (this.isRam()) return chaosFrenzySpeed(this.boostStacks, true);
    return Math.min(2.30, (this.boostTick > 0 ? this.boostSpeedMult : 1) *
      this.stackMods().speedMult);
  },
  boostFire() {
    if (this.isRam()) return 1;
    return (this.boostTick > 0 ? this.boostFireMult : 1) *
      this.stackMods().fireMult;
  },

  // ----- kills: heat, thief, boss win -----
  onKill(e) {
    if (!e || !player) return;
    this.lastKillTick = this.tick;
    if (this.isRam()) this.gainStack(2); // uncapped kill stacks
    else this.addHeat(e.type === "BOSS" ? 30 : e.elite ? 14 :
      e.type === "THIEF" ? 10 : 4); // slow manual charge
    if (e.type === "THIEF") {
      const loot = 220 + Math.round(this.rng() * 180);
      for (let i = 0; i < 6; i++) {
        gems.push({ x: clampToMap(e.x + (Math.random() - 0.5) * 90, 8),
          y: clampToMap(e.y + (Math.random() - 0.5) * 90, 8),
          r: 6, type: "COIN", val: Math.round(loot / 6) });
      }
      addFloatText(e.x, e.y - 34, "THIEF LOOT!", "#ffee00");
    }
    if (e.type === "BOSS" && e._weak) { const wi = enemies.indexOf(e._weak); if (wi >= 0) enemies.splice(wi, 1); }
    if (e.type === "BOSS" && (this.mode === "coop" || this.mode === "mirror") && !this.won) {
      this.won = true;
      runCoins += this.mode === "coop" ? 500 : 400;
      this.toast("Boss 擊破！通關！", "Boss down — CLEAR!");
      const gen = this.runGen;
      setTimeout(() => this.endMode(true, "win", gen), 900);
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
          this.toast("武器進化：" + (this.isEn() ? f.nameEn : f.nameZh),
            "Weapon evolution: " + f.nameEn);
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
    this.toast("交易成立，唔准反悔", "Deal sealed. No refunds.", "pink");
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
      addFloatText(e.x, e.y - e.r - 30, "PHASE " + phase, "#ff0055");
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
        addFloatText(wp.x, wp.y - 18, "WEAK x3", "#ffee00");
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
            addFloatText(e.x, e.y - e.r - 44, "LASER REFLECTED!", "#00f3ff");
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
        this.toast("Boss 雷射蓄力——格擋反射佢！", "Boss laser charging — parry to reflect!");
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
      storm: ["霓虹風暴縮圈 incoming", "Neon Storm shrinking"],
      laser: ["旋轉雷射格 incoming", "Rotating laser grid"],
      thief: ["金色小偷出現，追佢！", "Golden thief — chase it!"]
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
        addFloatText(player.x, player.y - 30, "STORM!", "#b829ff");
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


  // ----- fusions fire -----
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
      addFloatText(player.x, player.y - 50, "ON BEAT! +DMG", "#00ff9d");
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
    addFloatText(player.x, player.y - 60, "DEATH REWIND!", "#b829ff");
    this.toast("死亡倒流 5 秒（本局用完）", "Death rewind 5s (used up)");
    AudioSys.playNova();
    updateHUD(true);
    return true;
  },

  // ----- mode end -----
  // outcome: "win" | "timeup" (won=false kept for compat).
  // gen: run generation captured when the ending was scheduled;
  // a stale timeout from a previous run must never end this one.
  endMode(won, outcome, gen) {
    if (gen !== undefined && gen !== this.runGen) return false;
    if (state === "GAMEOVER") return false;
    const result = outcome || (won ? "win" : "timeup");
    state = "GAMEOVER"; syncBodyStateAttr();
    InputSys.reset();
    bankUnbankedCoins();
    const isEn = this.isEn();
    const modeName = { classic: isEn ? "Classic" : "經典", daily: isEn ? "Daily" : "每日挑戰",
      build: "Build Code", coop: "Co-op Boss", mirror: isEn ? "Mirror Boss" : "鏡像Boss",
      ghost: isEn ? "Ghost Fleet" : "幽靈艦隊" }[this.mode] || this.mode.toUpperCase();
    const title = document.getElementById("go-title");
    if (title) {
      title.removeAttribute?.("data-i18n");
      title.textContent = result === "win"
        ? (isEn ? "VICTORY // CLEAR" : "通關 // 勝利")
        : (isEn ? "TIME UP // RUN COMPLETE" : "時間到 // 本局完成");
      title.style.color = result === "win" ? "#00ff9d" : "#ffe94d";
    }
    const gs = document.getElementById("go-stats-text");
    if (gs) gs.textContent = result === "win"
      ? (isEn ? `${modeName} CLEAR! Wave ${wave}, Score ${score}` : `${modeName} 通關！第${wave}波，分數 ${score}`)
      : (isEn ? `${modeName} time up — Wave ${wave}, Score ${score}` : `${modeName} 時間到 — 第${wave}波，分數 ${score}`);
    const gc = document.getElementById("go-coins");
    if (gc) gc.textContent = runCoins;
    document.getElementById("gameover-overlay")?.classList.remove("hidden");
    this.ensureRematchBtn();
    this.updateHud(true);
    return true;
  },
  ensureRematchBtn() {
    if (document.getElementById("chaos-rematch-btn")) return;
    const row = document.querySelector("#gameover-overlay .btn-row");
    if (!row) return;
    const btn = document.createElement("button");
    btn.type = "button"; btn.id = "chaos-rematch-btn";
    btn.className = "action-btn";
    btn.textContent = "↻ 即刻再戰 REMATCH";
    // Rematch = same mode just played (classic stays classic,
    // no surprise 90s timer). startMode("classic") is safe:
    // onRunStart gives classic modeTicksLeft=0.
    btn.onclick = () => this.startMode(this.mode, this.pendingBuild);
    row.appendChild(btn);
  },

  // ----- main SP step (called at end of stepSimulation) -----
  step() {
    if (!player || state !== "PLAY") return;
    this.tick++;
    if (this.boostCd > 0) this.boostCd--;
    if (this.boostTick > 0) this.boostTick--;
    this.autoBoostStep(); // uifix56: ram always on; shooter manual
    // uifix27: converging charge streamers + ambient charging.
    if (this._heatFlash > 0) this._heatFlash--;
    for (let i = this.heatFx.length - 1; i >= 0; i--) {
      const f = this.heatFx[i];
      f.dist -= f.spd; f.ang += 0.03;
      if (f.dist < 10) this.heatFx.splice(i, 1);
    }
    const _fxSpec = chaosHeatFxSpec(chaosHeatTier(this.heat), this.boostStacks, this.vfxTier());
    if (_fxSpec.ambientEvery && this.tick % _fxSpec.ambientEvery === 0)
      this.spawnChargeFx(_fxSpec.ambientCount);
    if (this.beatBuffTick > 0) this.beatBuffTick--;
    if (this.isRam()) this.heat = 100;
    else if (this.tick - this.lastKillTick > 240 && this.heat > 0)
      this.heat = Math.max(0, this.heat - 0.06); // decay after 4s no kill
    this.snapshotStep();
    this.eventStep();
    if (state !== "PLAY") return;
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
    if (this.modeTicksLeft > 0) {
      --this.modeTicksLeft;
      const secsLeft = Math.ceil(this.modeTicksLeft / 60);
      if (secsLeft <= 10 && secsLeft > 0 && this._timerWarned !== secsLeft) {
        this._timerWarned = secsLeft;
        if (secsLeft === 10 || secsLeft <= 3)
          this.toast("剩返 " + secsLeft + " 秒！", secsLeft + "s left!", "pink");
        if (player) addFloatText(player.x, player.y - 84, String(secsLeft), "#ffe94d");
      }
      if (this.modeTicksLeft <= 0) {
        this.toast("時間到，本局完成", "Time up — run complete");
        this.endMode(false, "timeup", this.runGen);
        return;
      }
    }
    this.updateHud();
  },

  // ----- canvas overlay (world space, called from draw) -----
  drawWorld(c) {
    this.updateHud();
    if (!player) return;
    this.drawHeatFx(c);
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
        // uifix8: drawn coin marker (was emoji).
        c.save();
        c.strokeStyle = "#f5c518"; c.fillStyle = "#f5c518"; c.lineWidth = 2;
        c.beginPath(); c.arc(e.x, e.y - e.r - 12, 8, 0, Math.PI * 2); c.stroke();
        c.font = "700 10px Orbitron, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("₵", e.x, e.y - e.r - 11);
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

  // uifix27: plane-colour heat aura + converging streamers.
  // Neon Glow toggle governs shadowBlur (off = flat lines).
  drawHeatFx(c) {
    const tier = chaosHeatTier(this.heat);
    const boosting = this.boostTick > 0;
    if (!tier && !boosting && !this.heatFx.length && !this._heatFlash) return;
    const pal = this.planePal();
    const glowOn = typeof SaveSys !== "undefined" &&
      !!(SaveSys.data && SaveSys.data.settings && SaveSys.data.settings.neonGlow);
    const spec = chaosHeatFxSpec(boosting ? this._boostFxTier : tier,
      this.boostStacks, this.vfxTier());
    c.save();
    c.lineCap = "round";
    // uifix31: circular charging aura/ring REMOVED (user:
    // 不要那個圓圈儲能). Charging reads via converging
    // streamers + a small rotating core diamond flash only.
    // Release shockwave rings in boost() are kept.
    if (tier || boosting || this._heatFlash) {
      const flashA = Math.min(0.9, spec.auraAlpha * 2.2 +
        (boosting ? 0.35 * (this.boostTick / this._boostFxTicks) : 0) +
        (this._heatFlash ? 0.4 * (this._heatFlash / 20) : 0));
      const dr = (player.r || 16) * (0.34 + 0.05 * tier) *
        (1 + Math.sin(performance.now() * 0.01) * 0.12);
      const rot = performance.now() * 0.004;
      c.globalAlpha = flashA;
      c.fillStyle = pal.light;
      if (glowOn) { c.shadowColor = pal.primary; c.shadowBlur = 12; }
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = rot + i * Math.PI / 2;
        const px = player.x + Math.cos(a) * dr, py = player.y + Math.sin(a) * dr;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill();
      c.shadowBlur = 0;
    }
    // uifix33 加速感: speed lines streaming past the plane
    // opposite heading while boosting (camera follows player,
    // so world motion alone reads slow). Deterministic pseudo-
    // random offsets from tick, plane colour, capped count.
    if (boosting) {
      const ang = player.angle || 0, ca = Math.cos(ang), sa = Math.sin(ang);
      const n = Math.min(26, 10 + spec.tier * 4);
      c.strokeStyle = pal.light;
      for (let i = 0; i < n; i++) {
        const seed = (i * 137.5) % 360;
        const side = ((seed % 2) ? 1 : -1) * (34 + (seed % 90));
        const phase = ((performance.now() * 0.55 + seed * 7) % 340) - 170;
        const x = player.x + ca * phase - sa * side;
        const y = player.y + sa * phase + ca * side;
        const L = 26 + spec.tier * 10;
        c.globalAlpha = 0.16 + 0.1 * spec.tier;
        c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - ca * L, y - sa * L); c.stroke();
      }
    }
    // Converging streamers (charging energy into the core).
    for (const f of this.heatFx) {
      const x1 = player.x + Math.cos(f.ang) * (f.dist + 16);
      const y1 = player.y + Math.sin(f.ang) * (f.dist + 16);
      const x2 = player.x + Math.cos(f.ang) * f.dist;
      const y2 = player.y + Math.sin(f.ang) * f.dist;
      c.globalAlpha = Math.max(0.3, Math.min(1, f.dist / 80));
      c.strokeStyle = f.color; c.lineWidth = f.size * 1.35;
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    }
    c.restore();
  },
  // ----- HUD -----
  ensureHud() {
    if (document.getElementById("chaos-hud")) return;
    const hud = document.createElement("div");
    hud.id = "chaos-hud";
    // uifix43: hidden until updateHud shows it in SP. Default
    // visible left a static HEAT T0/boost/empty-status bar in MP
    // (updateHud never runs there) overlapping the skill arc.
    hud.style.display = "none";
    const coarse = typeof matchMedia !== "undefined" &&
      matchMedia("(pointer:coarse)").matches;
    hud.innerHTML =
       '<div id="chaos-combo" aria-label="Combo"></div>' +
       '<div id="chaos-heat">狂熱 HEAT T0</div>' +
      '<button type="button" id="chaos-boost-btn" aria-label="Heat boost (C)">' +
        '<span data-icon="flame"></span>' +
        (this.isEn() ? "BOOST" : "狂熱加速") +
        (coarse ? "" : " (C)") + '</button>' +
      '<div id="chaos-status" role="status"></div>';
    document.body.appendChild(hud);
    if (!document.getElementById("chaos-boost-edge")) {
      const edge = document.createElement("div");
      edge.id = "chaos-boost-edge";
      document.body.appendChild(edge);
    }
    if (typeof NeonIconHydrate === "function") NeonIconHydrate(hud);
    const boostBtn = document.getElementById("chaos-boost-btn");
    if (boostBtn) boostBtn.addEventListener("pointerdown", e => {
      e.preventDefault(); e.stopPropagation(); this.boost();
    });
    window.addEventListener("keydown", e => {
      if (!e.repeat && e.code === "KeyC" && state === "PLAY" &&
          !(typeof MP !== "undefined" && MP.active)) this.boost();
    });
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
    // uifix27: button/HUD wear equipped plane colour; heat fill
    // + ready/dim state. Set even when hidden so a carousel
    // plane change is reflected the moment battle starts.
    const pal = this.planePal();
    const bs = chaosHeatButtonState(this.heat);
    hud.style.setProperty("--heat-col", pal.primary);
    hud.style.setProperty("--heat-light", pal.light);
    hud.style.setProperty("--heat-deep", pal.deep || pal.primary);
    hud.style.setProperty("--heat-pct", bs.pct.toFixed(1) + "%");
    heatEl.dataset.tier = String(bs.tier);
    const btn = document.getElementById("chaos-boost-btn");
    if (btn) { // uifix56: big manual button, shooters only
      btn.style.display = this.isRam() ? "none" : "";
      btn.dataset.ready = bs.ready ? "1" : "0";
      btn.dataset.tier = String(bs.tier);
    }
    const edge = document.getElementById("chaos-boost-edge");
    if (edge) {
      edge.style.setProperty("--heat-col", pal.primary);
      const on = inSp && this.boostTick > 0;
      edge.style.opacity = on
        ? String(0.25 + 0.55 * (this.boostTick / this._boostFxTicks)) : "0";
    }
    if (!inSp) return;
    const m = this.mods();
    const beat = chaosBeatPhase(now, this.beatStart) < 0.18 ? "●" : "○";
    // uifix25: two short lines, never one overflowing nowrap line.
    const lines = chaosHeatHudLines({
      en: this.isEn(), tier: m.tier, heat: this.heat,
      dmg: this.dmgMult(), coin: this.coinMult(), beat,
      picks: (this.splicePicks || []).length,
      active: (this.spliceActive || []).length,
      stacks: this.boostStacks || 0,
      boostSec: this.isRam() ? 99 : (this.boostTick > 0 ? this.boostTick / 60 : 0)
    });
    heatEl.textContent = "";
    lines.forEach((ln, i) => {
      const s = document.createElement("span");
      s.className = i ? "heat-l2" : "heat-l1";
      s.textContent = ln;
      heatEl.appendChild(s);
    });
    const comboEl = document.getElementById("chaos-combo");
    if (comboEl && window.NeonQualityPack) {
      const c = NeonQualityPack.comboState();
      comboEl.textContent = c.count >= 5 ? ("COMBO " + c.count + "  x" + c.mult) : "";
      comboEl.style.display = c.count >= 5 ? "" : "none";
      comboEl.style.setProperty("--combo-pct", Math.round(c.remainMs / 30) + "%");
    }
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
    if (this.modeTicksLeft > 0) bits.push("TIME " + Math.ceil(this.modeTicksLeft / 60) + "s");
    if (this.event) bits.push("EVENT " + this.event.kind);
    if (!this.rewindUsed) bits.push("REWIND ×1");
    return bits;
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
      this.toast("Build Code 無效", "Invalid Build Code", "pink");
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
        this.toast("懸賞領先者：" + (p?.name || "Player") + "（" + leader.kills + " kills）",
          "Bounty leader: " + (p?.name || "Player") + " (" + leader.kills + " kills)", "pink");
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
          this.toast("懸賞到手 +" + reward + " 星幣！", "Bounty claimed +" + reward + " coins!");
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
      el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 54px);z-index:7;background:rgba(4,6,12,.38);border:1px solid #ff0055;border-radius:8px;padding:4px 12px;color:#ff6b9d;font-family:'Share Tech Mono',monospace;font-size:12px;pointer-events:none";
      document.body.appendChild(el);
    }
    if (this.bounty) {
      const p = MP.players[this.bounty.id];
      el.style.display = "";
      el.textContent = "BOUNTY " + (p?.name || "Player") + " · ₵" + this.bounty.pool;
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
    // uifix8: crosshair ticks above bounty target (was emoji).
    c.lineWidth = 2.5; c.beginPath();
    c.moveTo(p.x - 14, p.y - 44); c.lineTo(p.x - 5, p.y - 44);
    c.moveTo(p.x + 5, p.y - 44); c.lineTo(p.x + 14, p.y - 44);
    c.moveTo(p.x, p.y - 58); c.lineTo(p.x, p.y - 49);
    c.moveTo(p.x, p.y - 39); c.lineTo(p.x, p.y - 30);
    c.stroke();
    c.restore();
  }
};
if (typeof window !== "undefined") {
  window.NeonChaos = NeonChaos;
  // Menu buttons + HUD exist before first run.
  document.addEventListener("neon-ready", () => {
    NeonChaos.ensureHud();
    NeonChaos.ensureRematchBtn();
  });
}


// ============================================================
// chaos2 pack (20261215-chaos2, trimmed uifix4): Alarm
// Barrage, Soul Swap (SP mirror/elite variant; MP swap lives
// in multiplayer.js + server/sim.js), Bullet Mod System,
// Neon Graffiti, Ghost Fleet, Viral Infection.
// ============================================================

// ---------- chaos2 pure logic ----------
const CHAOS_GENES = [
  { id: "homing", zh: "追蹤", en: "Homing", needs: "missile" },
  { id: "split", zh: "分裂", en: "Split", needs: null },
  { id: "pierce", zh: "穿透", en: "Pierce", needs: null },
  { id: "bounce", zh: "彈射", en: "Bounce", needs: "ricochet" },
  { id: "chain", zh: "連鎖", en: "Chain", needs: "tesla" },
  { id: "leech", zh: "吸血", en: "Leech", needs: "vamp" },
  { id: "orbital", zh: "環繞", en: "Orbital", needs: "orbital" },
  { id: "drone", zh: "子彈包圍", en: "Bullet Surround", needs: null } // uifix50: id kept for save compat
];
// uifix53 test overhaul: 8 mods distributed, each of 6 planes
// fixed 5 mods. Seeded-random 2 planes (phantom+manta) fire no
// bullets: infinite stronger 狂熱加速, damage by ramming; their
// mods reinterpret on collision (homing=steer, pierce=pass ram,
// bounce=knockback, chain=zap, leech=heal, split=shockwave,
// orbital=blades, drone=surround shield ring).
const CHAOS_RAM_PLANES = ["phantom", "manta"];
const CHAOS_PLANE_MODS = {
  vanguard:  ["split", "pierce", "bounce", "chain", "drone"],
  phantom:   ["homing", "pierce", "bounce", "leech", "orbital"],
  nova:      ["split", "chain", "leech", "orbital", "drone"],
  manta:     ["homing", "split", "bounce", "leech", "drone"],
  starlight: ["homing", "pierce", "bounce", "chain", "orbital"],
  void:      ["homing", "split", "pierce", "chain", "leech"]
};
function chaosIsRamPlane(id) { return CHAOS_RAM_PLANES.includes(id); }
function chaosPlaneMods(id) {
  return [...(CHAOS_PLANE_MODS[id] || CHAOS_PLANE_MODS.vanguard)];
}
function chaosRamSpec() {
  return { speedMult: 2.55, ramDmgMult: 2.4, selfDmgMult: 0.45, infinite: true };
}
function chaosCollisionDmg(kind, wave) {
  const w = Math.max(0, Math.floor(wave || 0));
  if (kind === "ram") return { toEnemy: 55 + w * 6, toPlayer: 6 + Math.min(6, w) };
  if (kind === "boss") return { toEnemy: 30, toPlayer: 34 };
  if (kind === "elite") return { toEnemy: 30, toPlayer: 20 };
  if (kind === "plane-plane") return { toEnemy: 18 + w * 2, toPlayer: 0 };
  return { toEnemy: 26 + w * 3, toPlayer: 10 + Math.min(10, w) };
}
function chaosOwnedGenes(counts) {
  const c = counts || {};
  return CHAOS_GENES.filter(g => !g.needs || (c[g.needs] || 0) > 0).map(g => g.id);
}
// Mods are pre-selected on the start screen (ARMORY mod card)
// and persist in SaveSys.data.spliceGenes (internal field name
// kept for save compat). Up to 5 distinct valid mod ids; a
// 1-2 pick save keeps working; junk/empty -> default pair.
const CHAOS_SPLICE_DEFAULT = ["split", "pierce"];
const CHAOS_MOD_PICK_MAX = 5;
// uifix24: pre-pick up to 5 in order, but active slots unlock
// by permanent upgrade level: 2 base, 3rd Lv15, 4th Lv30,
// 5th Lv50 (user: 升到50 lvl先畀). MP fairness: fixed 2 for
// everyone, MP never reads permLvl.
const CHAOS_MOD_SLOT_LV = [0, 0, 15, 30, 50];
function chaosModSlots(permLvl, isMp) {
  if (isMp) return 2;
  const lv = Math.max(0, Math.floor(permLvl || 0));
  return lv >= 50 ? 5 : lv >= 30 ? 4 : lv >= 15 ? 3 : 2;
}
function chaosActiveMods(picks, permLvl, isMp) {
  return (picks || []).slice(0, chaosModSlots(permLvl, isMp));
}
function chaosValidSplicePair(raw) {
  const valid = CHAOS_GENES.map(g => g.id);
  const picked = [];
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (valid.includes(id) && !picked.includes(id)) picked.push(id);
      if (picked.length >= CHAOS_MOD_PICK_MAX) break;
    }
  }
  return picked.length ? picked : [...CHAOS_SPLICE_DEFAULT];
}
const CHAOS_GENE_COMBOS = {
  "homing+split": { zh: "追蹤分裂彈", en: "Homing Splitter", homing: 0.13, splitAt: 24 },
  "bounce+pierce": { zh: "折射穿心彈", en: "Refract Piercer", pierce: 2, ricochet: 2, dmg: 1.2 },
  "chain+leech": { zh: "血電鏈", en: "Blood Chain", zap: 1, leech: 1 },
  "homing+pierce": { zh: "鎖定穿心彈", en: "Lock-on Piercer", homing: 0.11, pierce: 3 },
  "bounce+split": { zh: "彈射分裂彈", en: "Bounce Splitter", splitAt: 20, ricochet: 2 },
  "chain+split": { zh: "連鎖分裂彈", en: "Chain Splitter", splitAt: 22, zap: 1 },
  "chain+homing": { zh: "追蹤電鏈", en: "Homing Chain", homing: 0.12, zap: 1 },
  "leech+pierce": { zh: "吸血穿心彈", en: "Leech Piercer", pierce: 2, leech: 1 },
  "drone+homing": { zh: "包圍追蹤彈", en: "Surround Tracker", homing: 0.10, surround: 1 },
  "orbital+split": { zh: "環繞分裂彈", en: "Orbital Splitter", splitAt: 16, ricochet: 1 }
};
// Generic mod flag, hard-capped so 5-mod blends cannot run away:
// homing <=0.18, pierce <=+4, ricochet <=+3, splitAt >=16,
// zap/leech once, combo dmg <=x1.30 (see chaosGeneSplice).
function chaosApplyModFlag(out, g) {
  if (g === "homing")
    out.homing = Math.min(0.18, Math.max(out.homing || 0, 0.1));
  if (g === "drone") out.surround = 1; // 子彈包圍: shot bullets orbit (uifix51)
  if (g === "split" || g === "orbital")
    out.splitAt = Math.max(16, Math.min(out.splitAt || 22, 22));
  if (g === "pierce") out.pierce = Math.min(4, (out.pierce || 0) + 1);
  if (g === "bounce") out.ricochet = Math.min(3, (out.ricochet || 0) + 1);
  if (g === "chain") out.zap = 1;
  if (g === "leech") out.leech = 1;
  return out;
}
function chaosModPair(a, b) {
  const key = [a, b].sort().join("+");
  const combo = CHAOS_GENE_COMBOS[key];
  if (combo) return { id: key, ...combo };
  const out = { id: key, zh: "改裝混合彈", en: "Mod Hybrid", dmg: 1.15 };
  for (const g of [a, b]) chaosApplyModFlag(out, g);
  return out;
}
// Blend 1-5 mods. Strongest pair combo applies once (named
// combo preferred, then highest dmg); every extra mod adds
// only its capped generic flag + dmg x1.03, combo dmg hard
// capped at x1.30. Worst case (5 mods, Lv20): mod dmg
// x1.30 * x1.50 = x1.95 on main bullets, flags capped above.
function chaosGeneSplice(...args) {
  const valid = CHAOS_GENES.map(g => g.id);
  const ids = args.flat().filter((id, i, arr) =>
    valid.includes(id) && arr.indexOf(id) === i).slice(0, 5);
  if (!ids.length) return null;
  if (ids.length === 1) {
    const out = { id: ids[0], zh: "改裝彈", en: "Mod Round", dmg: 1.05 };
    return chaosApplyModFlag(out, ids[0]);
  }
  if (ids.length === 2) return chaosModPair(ids[0], ids[1]);
  let best = null, bestPair = null;
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const cand = chaosModPair(ids[i], ids[j]);
      const score = (CHAOS_GENE_COMBOS[cand.id] ? 10 : 0) + (cand.dmg || 1);
      if (!best || score > best.score) {
        best = { ...cand, score }; bestPair = [ids[i], ids[j]];
      }
    }
  const out = { ...best };
  delete out.score;
  for (const id of ids)
    if (!bestPair.includes(id)) chaosApplyModFlag(out, id);
  out.id = [...ids].sort().join("+");
  out.dmg = Math.min(1.30, (out.dmg || 1) *
    Math.pow(1.03, ids.length - 2));
  if (CHAOS_GENE_COMBOS[best.id]) {
    out.zh = best.zh + "＋改裝"; out.en = best.en + " Mod";
  } else { out.zh = "改裝混合彈"; out.en = "Mod Hybrid"; }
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
function chaosInfectionNext(hops) {
  // Hop cap (Ultra directive): after 3 passes it must explode/cure.
  return (hops || 0) >= 3 ? "explode" : "pass";
}

// ---------- chaos2 runtime ----------
Object.assign(NeonChaos, {
  alarm: null, nextAlarmTick: 1800,
  graffiti: [], graffitiCharge: 0, graffitiBuffTick: 0,
  splice: null,
  ghostFleet: [], fragments: 0,
  infection: null, nextVirusTick: 2100,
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
      addFloatText(player.x, player.y - 50, "WARP ON BEAT!", "#00ff9d");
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
        addFloatText(player.x, player.y - 64, "ALARM SHATTER +" + (n * 3), "#ffee00");
      }
    }
  },

  // ----- 1. Alarm Barrage -----
  alarmStep() {
    if (!this.alarm) {
      if (this.tick >= this.nextAlarmTick && wave >= 2) {
        this.alarm = { phase: "warn", ticks: 84, beat: 0 };
        this.toast("鬧鐘彈幕 incoming——跟拍 Parry/Warp！",
          "Alarm Barrage incoming — parry/warp on beat!");
        AudioSys.playPowerup();
      }
      return;
    }
    const a = this.alarm;
    if (--a.ticks > 0) return;
    if (a.phase === "warn") {
      a.phase = "freeze"; a.ticks = 28; // ~1 beat frozen
      addFloatText(player.x, player.y - 70, "FREEZE!", "#00f3ff");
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
    addFloatText(player.x, player.y - 72, "GRAFFITI NOVA!", "#ff00aa");
    this.toast("塗鴉牆填滿——GRAFFITI NOVA！", "Graffiti wall full — NOVA!");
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

  // ----- 3. Bullet Mod System (pre-picked, uifix3) -----
  // Genes are chosen on the start screen (ARMORY splice card)
  // and stored in SaveSys.data.spliceGenes. In battle there is
  // NO splice button, NO G-key popup, NO status chip and NO
  // selection interruption: the combo is simply active from
  // run start. Balance: combo effects are the same capped
  // capped blends; enhancement adds mod DMG
  // potency only (see chaosEnhEffects).
  activateSpliceFromSave() {
    // uifix53: mods fixed per plane (5 each); SP all 5 active,
    // MP first 2 for fairness. Ram planes start frenzy on.
    const picks = chaosPlaneMods(this.planeId());
    const isMp = typeof MP !== "undefined" && MP.active;
    this.splicePicks = picks;
    this.spliceActive = isMp ? picks.slice(0, 2) : [...picks];
    if (this.isRam() && !isMp) { this.heat = 100; this.boost(); }
    // Combo/hybrid uses ONLY currently-unlocked mods.
    this.splice = chaosGeneSplice(this.spliceActive);
    return this.splice;
  },
  spliceStep() {
    const s = this.splice;
    const _spliceDmgMult = this.enh().spliceDmgMult;
    // 子彈包圍 (uifix51, user correction): NOT extra ring bullets.
    // The player's own fired main bullets are captured into an
    // orbit around the plane, spread evenly into a surround ring,
    // then released toward the current aim (homing combo: nearest
    // enemy). Same bullet count/damage; ttl extended by the hold
    // so range/DPS are preserved. Id "drone" kept for saves.
    const SURROUND_HOLD = 36, SURROUND_R = 66, SURROUND_CAP = 28;
    const surroundOn = (this.spliceActive || []).includes("drone") && !!player;
    const normAng = a => Math.atan2(Math.sin(a), Math.cos(a));
    for (const b of bullets) {
      if (b.kind !== "main") continue;
      if (!b._geneTagged) {
        b._geneTagged = true;
        if (s) {
          if (s.homing) b.homing = Math.max(b.homing || 0, s.homing);
          if (s.pierce) { b.pierce += s.pierce; b.pierce0 = (b.pierce0 || 1) + s.pierce; }
          if (s.ricochet) { b.ricochet += s.ricochet; b.ricochet0 = (b.ricochet0 || 0) + s.ricochet; }
          if (s.dmg) b.dmg *= s.dmg;
          b.dmg *= _spliceDmgMult;
          b._gene = s;
        }
        if (surroundOn) {
          b._surroundState = "orbit";
          b._surroundSeq = (this._surroundSeq = (this._surroundSeq || 0) + 1);
          b._surroundHeld = 0;
          b._surroundAngle = b.baseAngle;
          b._surroundR = 30;
          b._surroundSpread = normAng(b.baseAngle - (player.angle || 0));
          b.ttl = (b.ttl || 360) + SURROUND_HOLD;
        }
      }
    }
    if (surroundOn) {
      const orbiting = bullets
        .filter(b => b._surroundState === "orbit")
        .sort((x, y) => x._surroundSeq - y._surroundSeq);
      this._surroundSpin = (this._surroundSpin || 0) + 0.06;
      const release = b => {
        b._surroundState = "released";
        let ang = (player.angle || 0) + (b._surroundSpread || 0);
        if (b._gene && b._gene.homing) {
          const tgt = findNearestEnemy(player.x, player.y, 700);
          if (tgt) ang = Math.atan2(tgt.y - b.y, tgt.x - b.x);
        }
        BulletSys.reanchor(b, ang, true);
      };
      // Cap: oldest release early so the ring never stalls DPS.
      while (orbiting.length > SURROUND_CAP) release(orbiting.shift());
      orbiting.forEach((b, i) => {
        b._surroundHeld++;
        if (b._surroundHeld >= SURROUND_HOLD) { release(b); return; }
        // Slide to an evenly-spaced slot so the shot bullets form
        // a full surround ring, rotating slowly around the plane.
        const target = this._surroundSpin +
          (i * Math.PI * 2) / Math.max(1, orbiting.length);
        const diff = normAng(target - b._surroundAngle);
        b._surroundAngle += Math.max(-0.16, Math.min(0.16, diff));
        b._surroundR += (SURROUND_R - b._surroundR) * 0.22;
        b.px = b.x; b.py = b.y;
        b.x = player.x + Math.cos(b._surroundAngle) * b._surroundR;
        b.y = player.y + Math.sin(b._surroundAngle) * b._surroundR;
        b.vx = b.x - b.px; b.vy = b.y - b.py;
        b.baseAngle = b._surroundAngle + Math.PI / 2; // tangent facing
      });
      this._surroundCount = orbiting.filter(
        b => b._surroundState === "orbit").length;
    } else {
      // Mod turned off mid-run: never leave shot bullets stuck.
      for (const b of bullets)
        if (b._surroundState === "orbit") {
          b._surroundState = "released";
          BulletSys.reanchor(b, (player ? player.angle || 0 : 0) +
            (b._surroundSpread || 0), true);
        }
      this._surroundCount = 0;
    }
    for (const b of [...bullets]) {
      if (b.kind !== "main" || b._surroundState === "orbit") continue;
      const g = b._gene;
      if (!g) continue;
      const effAge = (b.age || 0) - (b._surroundHeld || 0);
      if (g.splitAt && !b._geneSplit && effAge >= g.splitAt) {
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
      if (g.leech && !g.zap && !b._geneLeeched && effAge > 30) {
        const near = findNearestEnemy(b.x, b.y, 90);
        if (near) {
          b._geneLeeched = true;
          if (player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + 1);
        }
      }
    }
  },

  // ----- 5. Ghost Fleet -----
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
    this.toast("幽靈艦隊出現：" + ghost._ghostLabel,
      "Ghost Fleet: " + ghost._ghostLabel);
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
        this._ghostWaveSeen !== wave && !this.ghostFleet.length &&
        !this._heatSummonWarnUntil) {
      this._ghostWaveSeen = wave;
      this.spawnGhost(this.currentBuild(), "你嘅幽靈 build");
    }
    // uifix15b 狂熱召喚： HEAT T4 attracts the Ghost Fleet.
    if (this._heatSummonWarnUntil) {
      if (this.tick >= this._heatSummonWarnUntil) {
        this._heatSummonWarnUntil = 0;
        if (!this.ghostFleet.length)
          this.spawnGhost(this.currentBuild(), "狂熱召喚");
      }
    } else if (chaosHeatSummonReady({
        mode: this.mode, heat: this.heat, wave,
        ghostActive: this.ghostFleet.length > 0, warning: false,
        everTriggered: !!this._heatSummonEver,
        lastTick: this._heatSummonLastTick || 0, tick: this.tick })) {
      this._heatSummonEver = true;
      this._heatSummonLastTick = this.tick;
      this._heatSummonWarnUntil = this.tick + HEAT_SUMMON_WARN_TICKS;
      this.toast("狂熱召喚：幽靈艦隊被狂熱吸引，3 秒後到！",
        "Heat Summon: the Ghost Fleet is drawn to your heat — 3s!", "pink");
      if (player) addFloatText(player.x, player.y - 72,
        this.isEn() ? "HEAT SUMMON!" : "狂熱召喚！", "#ff2d95");
      AudioSys.playPowerup();
    }
  },

  // ----- 6. Viral Infection -----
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
    this.toast("你感染咗！15秒內殺敵傳染出去，唔係就爆",
      "Infected! Kill to pass it on in 15s or explode", "pink");
    addFloatText(player.x, player.y - 66, "INFECTED 15s", "#39ff14");
    AudioSys.playHit();
  },
  cureInfection(how) {
    if (!this.infection) return;
    this.infection = null;
    runCoins += 120;
    this.addHeat(18);
    this.toast("感染解除 +120星幣", "Cured +120 coins");
    addFloatText(player.x, player.y - 60, "CURED +120", "#39ff14");
  },
  infectionStep() {
    if (!this.infection && this.tick >= this.nextVirusTick && wave >= 2 &&
        !enemies.some(e => e.type === "VIRUS")) {
      this.spawnVirus(0);
      this.nextVirusTick = this.tick + 35 * 60;
      this.toast("病毒載體接近中", "Virus carrier incoming");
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
      addFloatText(player.x, player.y - 66, "VIRAL EXPLOSION!", "#39ff14");
      player.hurtCd = 0;
      damagePlayer(26);
      AudioSys.playNova();
    }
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
    addFloatText(player.x, player.y - 74, "SOUL SWAP! 3s INVULN", "#b8f4ff");
    this.toast("靈魂互換：你而家用緊對方機體+build（3秒無敵）",
      "Soul Swap: you now fly their hull+build (3s invuln)");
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
    // Pre-picked mods apply silently from run start.
    this.activateSpliceFromSave();
    this.ghostFleet = []; this.fragments = 0; this._ghostWaveSeen = 0;
    this._heatSummonEver = false; this._heatSummonLastTick = 0; this._heatSummonWarnUntil = 0;
    this.infection = null; this.nextVirusTick = 2100;
    this.soulSwapCdTick = 0; this.invulnTick = 0;
    if (this.mode === "ghost") {
      this.modeTicksLeft = 90 * 60;
      this.spawnGhost(this.pendingBuild || this.currentBuild(), "Build Code 幽靈");
      this.toast("幽靈艦隊：90秒內擊破佢拎 build 碎片",
        "Ghost Fleet: break it in 90s for build fragments");
    }
    this.ensureHud();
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
      this.toast("幽靈擊破！+" + frags + " build 碎片 +1升級",
        "Ghost broken! +" + frags + " fragments +1 upgrade");
      if (this.mode === "ghost" && !this.won) {
        this.won = true;
        runCoins += 400;
        this.toast("幽靈擊破！通關！", "Ghost broken — CLEAR!");
        const gen = this.runGen;
        setTimeout(() => this.endMode(true, "win", gen), 900);
      } else if (state === "PLAY") triggerLevelUp();
    }
    if (e.type === "VIRUS") {
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (!this.infection && d < 340) this.infectPlayer(e._hops || 0);
      else if (!this.infection) {
        runCoins += 80;
        addFloatText(e.x, e.y - 30, "CARRIER DOWN +80", "#39ff14");
      }
      this.nextVirusTick = this.tick + 35 * 60;
    } else if (this.infection && e.type !== "WEAKPOINT") {
      // Pass infection to a fresh carrier at the kill site.
      const hops = this.infection.hops;
      this.cureInfection("pass");
      if (chaosInfectionNext(hops) === "pass") {
        this.spawnVirus(hops + 1, e.x, e.y);
        addFloatText(e.x, e.y - 36, "PASSED!", "#39ff14");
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
    this.alarmStep();
    this.graffitiStep();
    this.spliceStep();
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
    this.updateHud();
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
    if (this._surroundCount > 0 && state === "PLAY") {
      // 子彈包圍 (uifix51): faint guide ring only — the ring
      // bullets themselves are the player's real shot bullets,
      // drawn by the normal bullet renderer.
      c.save();
      c.strokeStyle = "rgba(255,238,0,.28)"; c.lineWidth = 2;
      c.beginPath(); c.arc(player.x, player.y, 66, 0, Math.PI * 2); c.stroke();
      c.restore();
    }
    if (this.alarm) {
      c.save();
      c.font = "900 30px Orbitron, sans-serif";
      c.textAlign = "center";
      c.fillStyle = this.alarm.phase === "freeze" ? "#00f3ff" : "#ffee00";
      c.fillText(this.alarm.phase === "warn" ? "ALARM!" :
        this.alarm.phase === "freeze" ? "FREEZE — PARRY ON BEAT!" : "BURST!",
        player.x, player.y - 110);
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
        // uifix8: ghost outline marker (was emoji).
        c.strokeStyle = "#b8f4ff"; c.lineWidth = 2;
        const gy = e.y - e.r - 14;
        c.beginPath();
        c.arc(e.x, gy, 7, Math.PI, 0);
        c.lineTo(e.x + 7, gy + 9); c.lineTo(e.x + 3.5, gy + 6);
        c.lineTo(e.x, gy + 9); c.lineTo(e.x - 3.5, gy + 6);
        c.lineTo(e.x - 7, gy + 9); c.closePath(); c.stroke();
        c.fillStyle = "#b8f4ff";
        c.beginPath(); c.arc(e.x - 2.8, gy - 1, 1.1, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.arc(e.x + 2.8, gy - 1, 1.1, 0, Math.PI * 2); c.fill();
        c.restore();
      }
      if (e.type === "VIRUS") {
        // uifix8: spiky virus marker (was emoji).
        c.save();
        c.strokeStyle = "#39ff14"; c.lineWidth = 2;
        const vy = e.y - e.r - 14;
        c.beginPath(); c.arc(e.x, vy, 6, 0, Math.PI * 2); c.stroke();
        c.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = k * Math.PI / 4;
          c.moveTo(e.x + Math.cos(a) * 6, vy + Math.sin(a) * 6);
          c.lineTo(e.x + Math.cos(a) * 10.5, vy + Math.sin(a) * 10.5);
        }
        c.stroke();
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
  const _statusBits = NeonChaos.statusBits.bind(NeonChaos);
  NeonChaos.statusBits = function () {
    // Urgent first, icon+timer only, capped at 4 by updateHud.
    const bits = [];
    if (this.infection) bits.push("VIRUS " + Math.ceil(this.infection.ticksLeft / 60) + "s");
    if (this.alarm) bits.push("ALARM " + this.alarm.phase);
    if (this.graffitiCharge > 0) bits.push("ART " + Math.floor(this.graffitiCharge) + "%");
    if (this.fragments) bits.push("FRAG " + this.fragments);
    return bits.concat(_statusBits());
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
      this.toast("SOUL SWAP：你而家用緊對方機體（3秒無敵）",
        "Soul Swap: you fly their hull now (3s invuln)", "pink");
    }
    if (me.skin) this._mpSkinSeen = me.skin;
    const infected = (me.infectedMs || 0) > 0 ||
      ((me.infectedUntil || 0) > performance.now());
    if (infected && !this._mpInfectedSeen) {
      this.toast("你感染咗！15秒內殺敵傳染/解毒，唔係就爆",
        "Infected! Kill within 15s to pass/cure or explode", "pink");
    }
    this._mpInfectedSeen = infected;
  };
})();
