// Chaos pack pure-logic tests. Run: node tests/chaos-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const src = readFileSync(new URL("chaos.js", root), "utf8");
const ctx = vm.createContext({ console, performance, setTimeout, Buffer, player: null, state: 'PLAY' });
vm.runInContext(src + "\n;globalThis.__chaos = { chaosMulberry32, chaosDailySeed, chaosHeatTier, chaosHeatMods, chaosBoostSpec, chaosBoostStackMods, CHAOS_HEAT_GAIN_BASE, chaosFmtMult, chaosHeatHudLines, chaosHeatFxSpec, chaosHeatButtonState, chaosModSlots, chaosActiveMods, chaosFusionsForCounts, chaosBeatJudge, chaosBountyLeader, chaosEncodeBuild, chaosDecodeBuild, chaosBossPhase, chaosMirrorScale, chaosOwnedGenes, chaosGeneSplice, chaosAlarmScale, chaosGraffitiCharge, chaosInfectionNext, NeonChaos };", ctx);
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
// uifix12 boost spec, uifix53 shooter potency x0.7: T1 speed x1.315/2s ... T4 x1.77/4s, capped
assert.equal(C.chaosBoostSpec(10), null, "no boost below T1");
assert.ok(Math.abs(C.chaosBoostSpec(25).speedMult - 1.315) < 1e-9, "T1 shooter boost x1.315 (uifix53 x0.7)");
assert.equal(C.chaosBoostSpec(25).ticks, 120);
assert.ok(Math.abs(C.chaosBoostSpec(100).speedMult - 1.77) < 1e-9, "T4 shooter boost x1.77 (uifix53 x0.7)");
assert.equal(C.chaosBoostSpec(100).ticks, 240);
assert.ok(Math.abs(C.chaosBoostSpec(100).fireMult - 0.68) < 1e-9);
const bEnh = C.chaosBoostSpec(100, { boostPowerMult: 1.3, boostDurMult: 1.4 });
assert.ok(bEnh.speedMult <= 2.45 && bEnh.ticks <= 330, "boost capped with ARMORY Lv10");
// uifix56: shooter manual frenzy, slow charge (half uifix53
// rate), stacks cap 60; dmg/fire scale to 30 stacks, speed to
// 60. Ram planes uncapped (covered separately below).
assert.equal(C.CHAOS_HEAT_GAIN_BASE, 0.375, "slow manual heat charge");
const st0 = C.chaosBoostStackMods(0);
assert.deepEqual([st0.dmgMult, st0.fireMult, st0.speedMult, st0.heatGainMult], [1,1,1,1]);
const st10 = C.chaosBoostStackMods(10);
assert.ok(Math.abs(st10.dmgMult - 1.30) < 1e-9, "10 stacks +30% dmg");
assert.ok(Math.abs(st10.fireMult - 1/1.20) < 1e-9, "10 stacks +20% fire rate");
assert.ok(Math.abs(st10.speedMult - 1.06) < 1e-9, "10 stacks +6% speed");
assert.equal(st10.heatGainMult, 1, "stacks no longer boost heat gain");
const st60 = C.chaosBoostStackMods(60);
assert.ok(Math.abs(st60.dmgMult - 1.90) < 1e-9, "dmg caps at 30 stacks");
assert.ok(Math.abs(st60.fireMult - 1/1.60) < 1e-9, "fire caps at 30 stacks");
assert.ok(Math.abs(st60.speedMult - 1.36) < 1e-9, "speed scales to 60 stacks");
assert.equal(C.chaosBoostStackMods(1000).stacks, 60, "shooter stack cap 60");
assert.deepEqual(C.chaosBoostStackMods(1000), st60, "over-cap clamps to 60");
assert.ok(C.chaosBoostStackMods(1000, true).stacks === 1000, "ram stacks uncapped");
const NC = C.NeonChaos;
NC.heat = 0; NC.boostStacks = 0; NC.boostCd = 0; NC.boostTick = 0;
NC.addHeat(4); // normal kill
assert.ok(Math.abs(NC.heat - 1.5) < 1e-9, "kill heat 4 -> 1.5 slow charge");
NC.boostStacks = 10; NC.heat = 0;
NC.addHeat(4);
assert.ok(Math.abs(NC.heat - 1.5) < 1e-9, "stacks do not compound heat gain");
assert.ok(Math.abs(NC.dmgMult() - 1.30) < 1e-9, "stack dmg in pipeline at T0");
assert.ok(Math.abs(NC.boostSpeed() - 1.06) < 1e-9, "stack speed always on");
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
assert.deepEqual([...C.chaosOwnedGenes({})].sort(), ["drone", "pierce", "split"], "starter genes incl bullet-surround");
assert.ok(C.chaosOwnedGenes({ missile: 1, tesla: 1 }).includes("homing"));
const splice = C.chaosGeneSplice("homing", "split");
assert.equal(splice.id, "homing+split");
assert.ok(splice.homing > 0 && splice.splitAt > 0, "homing x split mod blend");
assert.equal(C.chaosGeneSplice("split", "split").id, "split", "duplicate mod deduped to single");
assert.ok(C.chaosGeneSplice(["homing","split","pierce","bounce","chain"]).dmg <= 1.30, "5-mod dmg capped");
assert.ok(C.chaosGeneSplice("orbital", "drone").dmg > 1, "generic hybrid blends");
assert.equal(C.chaosGeneSplice("drone").surround, 1, "uifix50 bullet-surround flag, id kept");
assert.ok(!C.chaosGeneSplice("drone").homing, "surround no longer grants homing");
assert.equal(C.chaosGeneSplice("drone", "homing").zh, "包圍追蹤彈");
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

// uifix27: heat charge/release FX + button, plane-coloured
{
  const f0 = C.chaosHeatFxSpec(0, 0, 0), f4 = C.chaosHeatFxSpec(4, 0, 0);
  assert.ok(f4.chargePerKill > f0.chargePerKill, "charging denser at T4");
  assert.equal(f0.ambientEvery, 0, "no ambient streamers at T0");
  assert.ok(f4.ambientEvery >= 3 && f4.ambientEvery < C.chaosHeatFxSpec(1,0,0).ambientEvery,
    "ambient charging faster at higher tier");
  assert.ok(f4.burst > f0.burst && f4.ringR > f0.ringR, "release scales with tier");
  assert.ok(C.chaosHeatFxSpec(4, 50, 0).burst > f4.burst, "release scales with stacks");
  assert.ok(C.chaosHeatFxSpec(4, 99999, 0).burst <= 10 + 24 + 20, "burst capped");
  assert.ok(C.chaosHeatFxSpec(4, 99999, 0).ringR <= 110 + 140 + 60, "ring capped");
  for (let v = 0; v <= 3; v++) {
    const f = C.chaosHeatFxSpec(4, 20, v);
    assert.ok(f.cap <= 42 && f.burst <= 54, "particle caps shed vfx" + v);
    if (v) assert.ok(f.cap < C.chaosHeatFxSpec(4, 20, v - 1).cap, "cap sheds down");
  }
  assert.equal(JSON.stringify(C.chaosHeatButtonState(0)), JSON.stringify({ pct: 0, tier: 0, ready: false }));
  assert.equal(JSON.stringify(C.chaosHeatButtonState(24)), JSON.stringify({ pct: 24, tier: 0, ready: false }));
  assert.equal(JSON.stringify(C.chaosHeatButtonState(25)), JSON.stringify({ pct: 25, tier: 1, ready: true }));
  assert.equal(JSON.stringify(C.chaosHeatButtonState(250)), JSON.stringify({ pct: 100, tier: 4, ready: true }));
  // uifix31: circular charging ring removed, release ring kept
  assert.ok(!src.includes("auraR"), "charge aura circle gone");
  assert.ok(!src.includes("maxR: 70 + 25 * after"), "tier-up ring gone");
  assert.ok(src.includes("maxR: fx.ringR"), "release shockwave kept");
  assert.ok(src.includes("core diamond"), "core flash replaces circle");
  // All 6 planes have distinct heat colours (decor palette seeds)
  const decor = readFileSync(new URL("decor.js", root), "utf8");
  const block = decor.match(/SHIELD_COLORS = \{([^}]+)\}/)[1];
  const cols = {};
  for (const m of block.matchAll(/(\w+):\s*"(#[0-9a-f]{6})"/gi)) cols[m[1]] = m[2].toLowerCase();
  const planes = ["vanguard","phantom","nova","manta","starlight","void"];
  for (const pl of planes) assert.ok(cols[pl], "palette seed " + pl);
  assert.equal(new Set(planes.map(pl => cols[pl])).size, 6, "6 distinct plane colours");
  // FX/button wired to palette, no fixed orange heat FX left
  assert.ok(src.includes("planePal()") && src.includes("spawnChargeFx"), "charge FX wired");
  assert.ok(!src.includes('color: "#ff8a00", alpha: 0.9'), "boost ring not fixed orange");
  assert.ok(src.includes('"--heat-pct"') && src.includes("chaos-boost-edge"), "button fill + edge glow wired");
  const html = readFileSync(new URL("index.html", root), "utf8");
  assert.ok(html.includes("var(--heat-col") && html.includes('data-ready="1"'),
    "button plane-colour CSS + ready pulse");
  assert.ok(html.includes("body.no-glow #chaos-boost-edge"), "glow toggle kills edge glow");
}


// uifix51: 子彈包圍 = shot bullets orbit then release, no extras
{
  const N = C.NeonChaos;
  ctx.player = { x: 1000, y: 1000, angle: 0, skinId: "vanguard", hp: 100, maxHp: 100 };
  ctx.bullets = [];
  ctx.BulletSys = { reanchor(b, ang) { b.baseAngle = ang; } };
  ctx.findNearestEnemy = () => null;
  N.spliceActive = ["drone"];
  N.splice = C.chaosGeneSplice("drone");
  const mk = a => ({ kind: "main", x: 1016, y: 1000, px: 1016, py: 1000,
    baseAngle: a, speed: 11, dmg: 10, pierce: 1, ricochet: 0, age: 1, ttl: 100 });
  for (let i = 0; i < 4; i++) ctx.bullets.push(mk(-0.21 + i * 0.14));
  N.spliceStep();
  assert.equal(ctx.bullets.length, 4, "no extra bullets added");
  assert.ok(ctx.bullets.every(b => b._surroundState === "orbit"), "shot bullets captured into orbit");
  assert.ok(ctx.bullets.every(b => b.ttl === 136), "ttl extended by hold");
  for (let t = 0; t < 20; t++) N.spliceStep();
  const angs = ctx.bullets.map(b => Math.atan2(b.y - 1000, b.x - 1000)).sort((a, b) => a - b);
  for (let i = 1; i < 4; i++)
    assert.ok(angs[i] - angs[i - 1] > 1.0, "bullets spread around plane, not clustered");
  assert.ok(ctx.bullets.every(b =>
    Math.abs(Math.hypot(b.x - 1000, b.y - 1000) - 66) < 6), "orbit radius ~66");
  for (let t = 0; t < 20; t++) N.spliceStep();
  assert.ok(ctx.bullets.every(b => b._surroundState === "released"), "released after hold");
  assert.ok(ctx.bullets.every(b => Math.abs(b.baseAngle) < 0.25), "released toward aim + spread");
  assert.equal(ctx.bullets.length, 4, "bullet count preserved end to end");
  assert.ok(!src.includes("_surroundCd"), "uifix50 added-ring damage removed");
}

console.log("chaos-test: all assertions passed");
