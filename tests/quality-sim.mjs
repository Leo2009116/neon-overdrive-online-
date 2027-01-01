// Quality-pack tests: pure helpers (frame stats, adaptive interp,
// hit-stop cap, tutorial flow, telemetry) + balance simulation
// rationale. Run: node tests/quality-sim.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const read = f => readFileSync(new URL(f, root), "utf8");

// ---- balance simulation (documented rationale) ----
// Base player: dmg 22, fireDelay 21 ticks @60Hz -> DPS.
const baseDps = 22 / (21 / 60);
assert.ok(Math.abs(baseDps - 62.9) < 0.1, "base DPS ~62.9");
// Boss HP old 700+wave*300 vs new 620+wave*220.
for (const wave of [5, 10, 15]) {
  const oldHp = 700 + wave * 300, newHp = 620 + wave * 220;
  const oldTtk = oldHp / baseDps, newTtk = newHp / baseDps;
  console.log(`boss wave ${wave}: HP ${oldHp}->${newHp}, base-DPS TTK ${oldTtk.toFixed(1)}s->${newTtk.toFixed(1)}s`);
  assert.ok(newHp < oldHp && newTtk > 20, "boss still a fight, not a wall");
  assert.ok(newHp / oldHp > 0.7, "not over-nerfed");
}
assert.ok(read("engine.js").includes("620 + wave * 220"), "boss HP formula in engine");
// XP curve 1.5 -> 1.42: cumulative XP to level 6.
const cum = mult => { let need = 10, total = 0; for (let i = 0; i < 5; i++) { total += need; need = Math.floor(need * mult); } return total; };
console.log(`XP to lvl6: old ${cum(1.5)} -> new ${cum(1.42)}`);
assert.ok(cum(1.42) < cum(1.5));
assert.ok(read("engine.js").includes("player.nextXp * 1.42"), "xp curve in engine");

// ---- quality.js pure helpers in vm ----
const store = new Map();
const elements = new Map();
const makeEl = id => ({
  id, textContent: "", classList: { _s: new Set(["hidden"]),
    add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
    contains(c) { return this._s.has(c); } },
  addEventListener() {}
});
const sandbox = {
  console, performance, setTimeout, clearTimeout,
  navigator: {},
  localStorage: { getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
  document: { getElementById: id => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  } },
  SaveSys: { data: { settings: { tutorialDone: false, haptics: false } }, save() {} },
  state: "MENU",
  t: k => k
};
sandbox.window = sandbox;
sandbox.window.matchMedia = () => ({ matches: false });
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(read("quality.js"), sandbox, { filename: "quality.js" });
const Q = sandbox.NeonQualityPack;
assert.ok(Q, "NeonQualityPack exported");

// Frame stats: 90 good frames + 10 jank frames.
for (let i = 0; i < 90; i++) Q.recordFrame(16.7);
for (let i = 0; i < 10; i++) Q.recordFrame(50);
const fs = Q.frameStats();
assert.equal(fs.n, 100);
assert.ok(fs.p95Ms >= 50, "p95 catches jank: " + fs.p95Ms);
assert.equal(fs.jank, 10);
assert.ok(fs.fps < 60 && fs.fps > 40, "avg fps sane: " + fs.fps);

// Adaptive interp: stable 60Hz snapshots -> near 45ms floor.
Q.resetNet();
let now = 1000;
for (let i = 0; i < 60; i++) { now += 1000 / 60; Q.recordSnapshot(now); }
assert.ok(Q.interpDelayMs() <= 55, "stable link low delay: " + Q.interpDelayMs());
// Jittery snapshots -> delay grows, capped at 130.
Q.resetNet(); now = 1000;
for (let i = 0; i < 80; i++) { now += i % 2 ? 4 : 42; Q.recordSnapshot(now); }
assert.ok(Q.interpDelayMs() > 70, "jitter raises delay: " + Q.interpDelayMs());
assert.ok(Q.interpDelayMs() <= 130, "delay capped");

// Hit-stop: capped, expires.
Q.feel("boss"); Q.feel("boss"); Q.feel("hurt");
assert.equal(Q.consumeHitStop(performance.now()), true, "hit-stop active");
assert.equal(Q.consumeHitStop(performance.now() + 500), false, "hit-stop expires <=120ms");
assert.ok(Q.hurtFlashAlpha(performance.now()) > 0, "hurt flash visible");
assert.equal(Q.hurtFlashAlpha(performance.now() + 1000), 0, "hurt flash fades");

// Tutorial: 5 steps, skip/next, marks done, no restart when done.
assert.equal(Q.TUTORIAL_STEPS.length, 5);
assert.equal(Q.startTutorial(false), true, "first run shows tutorial");
assert.equal(Q._tutStep(), 0);
for (let i = 0; i < 5; i++) Q.nextTutorial();
assert.equal(Q._tutStep(), -1, "tutorial ends after last step");
assert.equal(sandbox.SaveSys.data.settings.tutorialDone, true, "marked done");
assert.equal(Q.startTutorial(false), false, "done: no auto restart");
assert.equal(Q.startTutorial(true), true, "replay forces");
Q.endTutorial();

// Telemetry: local aggregate only.
Q.telemetry.reset();
Q.telemetry.runStart(); Q.telemetry.kill(); Q.telemetry.kill();
Q.telemetry.damage(30);
const sm = Q.telemetry.runEnd(7, true);
assert.equal(sm.runs, 1); assert.equal(sm.kills, 2);
assert.equal(sm.avgWave, 7); assert.equal(sm.deaths, 1);
Q.telemetry.mpEnd(true);
assert.equal(Q.telemetry.summary().mpWins, 1);
assert.ok(store.has("neon_quality_telemetry_v1"), "persisted locally");

// Static integration markers.
const html = read("index.html");
const stamp = read("version.txt").trim();
assert.ok(/^\d{8}-uifix\d+$/.test(stamp), "version.txt stamp format");
assert.ok(html.includes(`"${stamp}"`) && read("sw.js").includes(`"${stamp}"`), "version bumped (matches version.txt)");
assert.ok(html.includes('"quality.js"') && read("sw.js").includes('"quality.js"'), "quality.js in loader+sw");
assert.ok(html.includes('id="tutorial-overlay"') && html.includes('id="tutorial-replay-btn"'), "tutorial UI");
assert.ok(read("main.js").includes("recordFrame") && read("main.js").includes("consumeHitStop"), "governor+hitstop wired");
// uifix66: stale in-play p95 must not latch menu recovery shut.
assert.ok(read("main.js").includes("inPlaySample\n    ? (window.__neonFrameStats?.p95Ms"), "menu recovery uses EMA proxy, not frozen p95");
assert.ok(read("multiplayer.js").includes("interpDelayMs") && read("multiplayer.js").includes("recordSnapshot"), "adaptive interp wired");
assert.ok(read("engine-render.js").includes("telegraph") && read("engine-render.js").includes("hurtFlashAlpha"), "readability wired");
assert.ok(!read("quality.js").includes("fetch("), "no external tracking");
// Quality2 audit fixes.
assert.ok(read("multiplayer.js").includes("Half-open watchdog"), "state watchdog");
assert.ok(read("multiplayer.js").includes("[4006, 4008, 4009]"), "definitive close codes stop reconnect");
assert.ok(read("net.js").includes("bufferedAmount > 16384"), "stale input drop");
assert.ok(read("engine.js").includes("_orbitalCd = 18"), "orbital ICD");
assert.ok(read("engine.js").includes("enemyBullets.filter"), "nova radius-only clear");

console.log("quality-sim: all assertions passed");
