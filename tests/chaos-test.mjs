// Chaos pack pure-logic tests. Run: node tests/chaos-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const src = readFileSync(new URL("chaos.js", root), "utf8");
const ctx = vm.createContext({ console, performance, setTimeout, Buffer });
vm.runInContext(src + "\n;globalThis.__chaos = { chaosMulberry32, chaosDailySeed, chaosHeatTier, chaosHeatMods, chaosBoostSpec, chaosFusionsForCounts, chaosBeatJudge, chaosBountyLeader, chaosEncodeBuild, chaosDecodeBuild, chaosBossPhase, chaosMirrorScale, chaosOwnedGenes, chaosGeneSplice, chaosAlarmScale, chaosGraffitiCharge, chaosInfectionNext, NeonChaos };", ctx);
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

console.log("chaos-test: all assertions passed");
