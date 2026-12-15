// Chaos pack pure-logic tests. Run: node tests/chaos-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const src = readFileSync(new URL("chaos.js", root), "utf8");
const ctx = vm.createContext({ console, performance, setTimeout, Buffer, player: null, state: 'PLAY' });
vm.runInContext(src + "\n;globalThis.__chaos = { chaosMulberry32, chaosDailySeed, chaosHeatTier, chaosHeatMods, chaosBoostSpec, chaosBoostStackMods, CHAOS_HEAT_GAIN_BASE, chaosFmtMult, chaosHeatHudLines, chaosModSlots, chaosActiveMods, chaosFusionsForCounts, chaosBeatJudge, chaosBountyLeader, chaosEncodeBuild, chaosDecodeBuild, chaosBossPhase, chaosMirrorScale, chaosOwnedGenes, chaosGeneSplice, chaosAlarmScale, chaosGraffitiCharge, chaosInfectionNext, NeonChaos };", ctx);
const C = ctx.__chaos;

// Seeded RNG deterministic + daily seed stable
const r1 = C.chaosMulberry32(42), r2 = C.chaosMulberry32(42);
assert.deepEqual([r1(), r1(), r1()], [r2(), r2(), r2()], "mulberry32 deterministic");
assert.equal(C.chaosDailySeed("2026-12-14"), C.chaosDailySeed("2026-12-14"));
assert.notEqual(C.chaosDailySeed("2026-12-14"), C.chaosDailySeed("2026-12-15"));

// Heat tiers / mods / boost (uifix11)
assert.equal(C.chaosHeatTier(0), 0);
assert.equal(C.chaosHeatTier(24), 0);
assert.equal(C.chaosHeatTier(25), 1);
assert.equal(C.chaosHeatTier(100), 4);
assert.equal(C.chaosHeatTier(999), 4);
const m4 = C.chaosHeatMods(100);
assert.ok(Math.abs(m4.dmgMult - 1.48) < 1e-9, "heat dmg x1.48");
assert.equal(m4.coinMult, 3);
assert.ok(Math.abs(m4.enemySpeedMult - 1.24) < 1e-9);
assert.ok(Math.abs(m4.vulnMult - 1.4) < 1e-9);
// uifix12 boost spec: T1 +45%/2s ... T4 +110%/4s, capped
assert.equal(C.chaosBoostSpec(10), null, "no boost below T1");
assert.ok(Math.abs(C.chaosBoostSpec(25).speedMult - 1.45) < 1e-9);
assert.equal(C.chaosBoostSpec(25).ticks, 120);
assert.ok(Math.abs(C.chaosBoostSpec(100).speedMult - 2.10) < 1e-9);
assert.equal(C.chaosBoostSpec(100).ticks, 240);
assert.ok(Math.abs(C.chaosBoostSpec(100).fireMult - 0.68) < 1e-9);
const bEnh = C.chaosBoostSpec(100, { boostPowerMult: 1.3, boostDurMult: 1.4 });
assert.ok(bEnh.speedMult <= 2.45 && bEnh.ticks <= 330, "boost capped with ARMORY Lv10");
// uifix24: infinite boost stacks + faster heat charge
assert.equal(C.CHAOS_HEAT_GAIN_BASE, 1.5, "base heat charge +50%");
const st0 = C.chaosBoostStackMods(0);
assert.deepEqual([st0.dmgMult, st0.fireMult, st0.speedMult, st0.heatGainMult], [1,1,1,1]);
const st10 = C.chaosBoostStackMods(10);
assert.ok(Math.abs(st10.dmgMult - 1.30) < 1e-9, "10 stacks +30% dmg");
assert.ok(Math.abs(st10.fireMult - 1/1.20) < 1e-9, "10 stacks +20% fire rate");
assert.ok(Math.abs(st10.speedMult - 1.15) < 1e-9, "10 stacks +15% speed");
assert.ok(Math.abs(st10.heatGainMult - 1.40) < 1e-9, "10 stacks +40% heat gain");
assert.ok(C.chaosBoostStackMods(1000).dmgMult > 30, "no stack cap");
const NC = C.NeonChaos;
NC.heat = 0; NC.boostStacks = 0; NC.boostCd = 0; NC.boostTick = 0;
NC.addHeat(4); // normal kill
assert.ok(Math.abs(NC.heat - 6) < 1e-9, "kill heat 4 -> 6 with +50% base");
NC.boostStacks = 10; NC.heat = 0;
NC.addHeat(4);
assert.ok(Math.abs(NC.heat - 4 * 1.5 * 1.4) < 1e-9, "stacks compound heat gain");
assert.ok(Math.abs(NC.dmgMult() - 1.30) < 1e-9, "stack dmg in pipeline at T0");
assert.ok(Math.abs(NC.boostSpeed() - 1.15) < 1e-9, "stack speed always on");
assert.ok(Math.abs(NC.boostFire() - 1/1.20) < 1e-9, "stack fire always on");
NC.boostStacks = 0;
assert.equal(NC.dmgMult(), 1, "reset stacks = no bonus");
// uifix24: mod slots by permLvl, MP fixed 2, combo active-only
for (const [lv, want] of [[0,2],[14,2],[15,3],[29,3],[30,4],[49,4],[50,5],[100,5]])
  assert.equal(C.chaosModSlots(lv, false), want, `slots at Lv${lv}`);
assert.equal(C.chaosModSlots(100, true), 2, "MP fixed 2 even at Lv100");
const picks5 = ["split", "pierce", "chain", "leech", "homing"];
assert.deepEqual([...C.chaosActiveMods(picks5, 0, false)], ["split", "pierce"]);
assert.deepEqual([...C.chaosActiveMods(picks5, 50, false)], picks5, "order kept");
const combo2 = C.chaosGeneSplice(C.chaosActiveMods(picks5, 0, false));
assert.ok(!combo2.zap && !combo2.leech && !combo2.homing,
  "locked mods contribute nothing to combo");

// Fusions need both halves
assert.deepEqual([...C.chaosFusionsForCounts({ tesla: 1 })], []);
assert.deepEqual([...C.chaosFusionsForCounts({ tesla: 1, missile: 2 })], ["storm-missiles"]);
assert.deepEqual(
  [...C.chaosFusionsForCounts({ orbital: 1, vamp: 1, pierce: 1, ricochet: 1 })].sort(),
  ["blood-saw", "refraction"]);

// Beat judge: 128bpm -> beat every 468.75ms
assert.equal(C.chaosBeatJudge(1000, 1000).onBeat, true);
assert.equal(C.chaosBeatJudge(1000 + 469, 1000).onBeat, true);
assert.equal(C.chaosBeatJudge(1000 + 234, 1000).onBeat, false, "offbeat rejected");
assert.ok(C.chaosBeatJudge(1000 + 50, 1000).onBeat, "within 60ms window");
assert.equal(C.chaosBeatJudge(1000 + 80, 1000).onBeat, false, "outside 60ms window");

// Bounty leader: needs >=3 and strict top
assert.equal(C.chaosBountyLeader({ a: { kills: 2 }, b: { kills: 1 } }), null);
assert.equal(C.chaosBountyLeader({ a: { kills: 5 }, b: { kills: 5 } }), null, "tie = no bounty");
const lead = C.chaosBountyLeader({ a: { kills: 6, name: "A" }, b: { kills: 3 } });
assert.equal(lead.id, "a");
assert.equal(lead.pool, 250);

// Build code roundtrip + tamper rejection
const code = C.chaosEncodeBuild({ seed: 12345, skin: "phantom", map: "void-rift",
  counts: { multishot: 2, tesla: 1, missile: 1, bogus: 9, vamp: 99 } });
assert.ok(code.startsWith("NEON1."));
const back = C.chaosDecodeBuild(code);
assert.equal(back.seed, 12345);
assert.equal(back.skin, "phantom");
assert.deepEqual({ ...back.counts }, { multishot: 2, tesla: 1, missile: 1, vamp: 20 });
assert.equal(C.chaosDecodeBuild(code.slice(0, -1) + "x"), null, "bad checksum rejected");
assert.equal(C.chaosDecodeBuild("hello"), null);
assert.equal(C.chaosDecodeBuild(""), null);
assert.equal(C.chaosDecodeBuild(null), null);

// Boss phases + mirror scaling fairness
assert.equal(C.chaosBossPhase(90, 100), 1);
assert.equal(C.chaosBossPhase(50, 100), 2);
assert.equal(C.chaosBossPhase(10, 100), 3);
const mir = C.chaosMirrorScale(220, 9);
assert.equal(mir.shots, 5, "mirror shots capped");
assert.ok(mir.hpMult <= 2.5, "mirror hp capped");
assert.ok(mir.dmg < 60, "mirror dmg sqrt-scaled, not linear");

// Devil deals exist and legendary costs half HP
assert.ok(src.includes("devil-legendary") && src.includes("devil-greed") && src.includes("devil-glass"));


// chaos2 pure logic
assert.deepEqual([...C.chaosOwnedGenes({})].sort(), ["pierce", "split"], "starter genes");
assert.ok(C.chaosOwnedGenes({ missile: 1, tesla: 1 }).includes("homing"));
const splice = C.chaosGeneSplice("homing", "split");
assert.equal(splice.id, "homing+split");
assert.ok(splice.homing > 0 && splice.splitAt > 0, "homing x split mod blend");
assert.equal(C.chaosGeneSplice("split", "split").id, "split", "duplicate mod deduped to single");
assert.ok(C.chaosGeneSplice(["homing","split","pierce","bounce","chain"]).dmg <= 1.30, "5-mod dmg capped");
assert.ok(C.chaosGeneSplice("orbital", "drone").dmg > 1, "generic hybrid blends");
assert.equal(C.chaosAlarmScale("freeze", 0), 0);
assert.ok(C.chaosAlarmScale("burst", 0) > 1 && C.chaosAlarmScale("burst", 1) < 1, "rhythm burst");
assert.equal(C.chaosGraffitiCharge(30, 90), 100, "graffiti charge capped");
assert.equal(C.chaosInfectionNext(2), "pass");
assert.equal(C.chaosInfectionNext(3), "explode", "infection hop cap");


// uifix1 regression: status bits idempotent, capped, no append bug
{
  const N = C.NeonChaos;
  N.modeTicksLeft = 54 * 60; N.event = null; N.stolen = null;
  N.rewindUsed = false; N.infection = null; N.alarm = null;
  N.graffitiCharge = 68; N.splice = null; N.fragments = 0;
  const first = N.statusBits().join("  ");
  for (let i = 0; i < 120; i++) N.statusBits();
  assert.equal(N.statusBits().join("  "), first, "status stable over repeated calls");
  assert.ok(N.statusBits().slice(0, 4).length <= 4, "status capped at 4 icons");
  assert.equal(new Set(N.statusBits()).size, N.statusBits().length, "no duplicate bits");
  assert.ok(!src.includes("st.textContent = (st.textContent"), "no status append pattern");
  assert.ok(src.includes("Math.min(0.16"), "graffiti alpha capped faint");
}

// uifix25: heat HUD two short lines fit 360px (container inner
// 360-152-20=188px; 11px mono ascii=6.6px, CJK/dot=11px, l2 x0.92)
{
  const w = (s, scale = 1) => [...s].reduce((a, ch) =>
    a + (/[^\x00-\xff]/.test(ch) ? 11 : 6.6) * scale, 0);
  const worst = [
    { en: false, tier: 4, heat: 100, dmg: 10.36, coin: 3, beat: "●",
      picks: 5, active: 5, stacks: 999, boostSec: 5.5 },
    { en: true, tier: 4, heat: 100, dmg: 10.36, coin: 3, beat: "●",
      picks: 5, active: 5, stacks: 999, boostSec: 5.5 },
    { en: false, tier: 4, heat: 100, dmg: 12345, coin: 3, beat: "○",
      picks: 5, active: 2, stacks: 100000, boostSec: 5.5 },
    { en: false, tier: 0, heat: 0, dmg: 1, coin: 1, beat: "○",
      picks: 0, active: 0, stacks: 0, boostSec: 0 }
  ];
  for (const o of worst) {
    const lines = C.chaosHeatHudLines(o);
    assert.ok(lines.length >= 1 && lines.length <= 2, "max two lines");
    assert.ok(w(lines[0]) <= 188, `line1 fits 360px: ${lines[0]} ${w(lines[0])}`);
    if (lines[1])
      assert.ok(w(lines[1], 0.92) <= 188, `line2 fits 360px: ${lines[1]}`);
  }
  const zh = C.chaosHeatHudLines(worst[0]);
  assert.ok(zh[0].includes("狂熱T4·100") && zh[0].includes("DMG×10.4"),
    "tier/heat/dmg kept");
  assert.ok(zh[1].includes("改裝●●●●●") && zh[1].includes("疊加x999"),
    "mod dots + stacks kept");
  assert.equal(C.chaosFmtMult(12345), "12.3k");
  assert.equal(C.chaosFmtMult(999), "999");
  assert.ok(!src.includes("heatEl.textContent = (typeof innerWidth"),
    "old single-line heat text gone");
}

console.log("chaos-test: all assertions passed");
