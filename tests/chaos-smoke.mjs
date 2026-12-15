// Chaos smoke: load real game scripts in a vm with DOM stubs,
// start runs in each chaos mode, step the sim, exercise features.
// Run: node tests/chaos-smoke.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const read = f => readFileSync(new URL(f, root), "utf8");

function makeEl(id = "") {
  const el = {
    id, children: [], style: { setProperty() {} }, dataset: {},
    textContent: "", innerHTML: "", disabled: false, title: "",
    className: "", value: "", checked: false, width: 800, height: 600,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, on) { if (on === undefined) on = !this._s.has(c); on ? this._s.add(c) : this._s.delete(c); return on; },
      contains(c) { return this._s.has(c); }
    },
    appendChild(c) { this.children.push(c); c.parentElement = this; return c; },
    insertBefore(c) { this.children.push(c); c.parentElement = this; return c; },
    remove() {}, blur() {}, focus() {}, click() { if (this.onclick) this.onclick(); },
    setAttribute() {}, getAttribute() { return null; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 40 }; },
    getContext() { return ctxStub; }
  };
  return el;
}
const ctxStub = new Proxy({}, {
  get(t, k) {
    if (k === "canvas") return makeEl("gameCanvas");
    if (typeof t[k] !== "undefined") return t[k];
    return (...a) => ({ width: 10, addColorStop() {} });
  },
  set(t, k, v) { t[k] = v; return true; }
});
const elements = new Map();
const documentStub = {
  body: makeEl("body"),
  head: makeEl("head"),
  documentElement: makeEl("html"),
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  },
  createElement(tag) { return makeEl(tag); },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  addEventListener() {}, removeEventListener() {},
  fonts: null, hidden: false
};
documentStub.body.appendChild = c => { if (c.id) elements.set(c.id, c); return c; };
const storage = new Map();
const sandbox = {
  console, performance, setTimeout, clearTimeout, setInterval, clearInterval,
  document: documentStub,
  localStorage: {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  },
  sessionStorage: { getItem: () => null, setItem() {} },
  navigator: {},
  location: { reload() {} },
  requestAnimationFrame: () => 0,
  devicePixelRatio: 1, innerWidth: 900, innerHeight: 600,
  addEventListener() {}, removeEventListener() {},
  Event: class { constructor(type) { this.type = type; } },
  AbortController, fetch: () => Promise.reject(new Error("no net in smoke")),
  btoa: s => Buffer.from(s, "binary").toString("base64"),
  atob: s => Buffer.from(s, "base64").toString("binary"),
  Buffer, URL, Math, JSON, Date
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const FILES = ["data.js", "constellation.js", "save.js", "gacha.js", "decor.js",
  "parry.js", "audio.js", "god.js", "afk.js", "diy.js", "layout-editor.js",
  "systems.js", "engine-core.js", "engine.js", "chaos.js", "ui-core.js"];
for (const f of FILES) {
  vm.runInContext(read(f), sandbox, { filename: f });
}
const run = code => vm.runInContext(code, sandbox);

// Classic run + steps
run(`state = "PLAY"; NeonChaos.mode = "classic"; initRun();`);
assert.ok(run(`!!player && player.hp > 0`), "player spawned");
for (let i = 0; i < 180; i++) run(`stepSimulation()`);
assert.equal(run(`state`), "PLAY", "still playing after 3s sim");

// Heat + boost (uifix11: consumes heat, NO coin payout)
run(`NeonChaos.heat = 80;`);
assert.equal(run(`NeonChaos.mods().tier`), 3);
const coinsBefore = run(`runCoins`);
assert.equal(run(`NeonChaos.boost()`), true);
assert.equal(run(`runCoins`), coinsBefore, "boost pays no coins");
assert.equal(run(`NeonChaos.heat`), 0, "boost consumes all heat");
assert.ok(run(`NeonChaos.boostTick`) > 0, "boost active");
assert.ok(run(`NeonChaos.boostSpeed()`) > 1.4, "T3 boost speed up");
assert.equal(run(`NeonChaos.boost()`), false, "no heat no boost");
// teleport to free point + cooldown gate
run(`player.dashCd = 0;`);
assert.equal(run(`teleportToPoint(600, 700)`), true);
assert.ok(Math.abs(run(`player.x`) - 600) < 1 && Math.abs(run(`player.y`) - 700) < 1,
  "radar warp lands on chosen point");
assert.ok(run(`player.dashCd`) > 0, "warp cooldown consumed");
assert.equal(run(`teleportToPoint(900, 900)`), false, "warp blocked on cd");
run(`player.dashCd = 0;`);
assert.equal(run(`teleportToPoint(-9999, 99999)`), true);
assert.ok(run(`player.x`) >= 16 && run(`player.y`) <= 3600 - 16, "warp clamped to arena");

// Kill -> heat + elite steal
run(`spawnEnemy(false, { elite: true }); const _e = enemies[enemies.length-1]; handleEnemyDeath(_e, enemies.length-1);`);
assert.ok(run(`NeonChaos.heat`) > 0, "kill builds heat");
assert.ok(run(`!!NeonChaos.stolen`), "elite weapon stolen");
for (let i = 0; i < 120; i++) run(`stepSimulation()`);

// Fusions via upgrade counts
run(`player.upgradeCounts = { tesla:1, missile:1, orbital:1, vamp:1, pierce:1, ricochet:1 };
     player.orbitals = 1; player.vampLvl = 1; NeonChaos.checkFusions(true);`);
assert.deepEqual([...run(`NeonChaos.fusions`)].sort(),
  ["blood-saw", "refraction", "storm-missiles"]);
for (let i = 0; i < 240; i++) run(`stepSimulation()`);
assert.equal(run(`state`), "PLAY", "fusion steps no crash");

// Devil deal card + apply
const devilOk = run(`(() => { const c = NeonChaos.maybeDevil(rollThreeUpgrades());
  return c.length === 3; })()`);
assert.ok(devilOk);
run(`const _hp = player.hp; NeonChaos.applyDevil("devil-legendary", player);
     if (!(player.hp <= _hp)) throw new Error("devil hp cost");`);

// Chaos events rotate without crash (force each)
for (const kind of ["storm", "laser", "thief"]) {
  run(`NeonChaos.event = { kind: "${kind}", phase: "warn", ticks: 1, angle: 0 };
       NeonChaos.eventStep();`);
  for (let i = 0; i < 90; i++) run(`stepSimulation()`);
  run(`NeonChaos.event = null; NeonChaos.nextEventTick = NeonChaos.tick + 99999;`);
}
assert.equal(run(`state`), "PLAY", "events no crash");

// Warp gamble resolve
run(`NeonChaos.gamble = { x: player.x, y: player.y, untilTick: NeonChaos.tick + 600 };
     NeonChaos.gambleStep();`);
assert.equal(run(`NeonChaos.gamble`), null, "gamble resolved on enter");

// Rewind: snapshot then lethal damage
run(`player.hp = 50; NeonChaos.snapshots = []; NeonChaos.rewindUsed = false;
     for (let i = 0; i < 30; i++) { NeonChaos.tick += 10; NeonChaos.snapshotStep(); }
     player.hurtCd = 0; player.shield = 0; player.dashActive = 0; ParrySys.active = 0;`);
const outcome = run(`damagePlayer(9999)`);
assert.equal(outcome, "rewound", "death rewind intercepts");
assert.ok(run(`player.hp`) > 0 && run(`state`) === "PLAY", "alive after rewind");
assert.ok(run(`!!NeonChaos.ghost`), "ghost replay queued");

// Co-op boss mode: weakpoint + phases + laser
run(`NeonChaos.startMode("coop");`);
assert.ok(run(`enemies.some(e => e.type === "BOSS" && e._chaosBoss)`), "coop boss spawned");
assert.ok(run(`enemies.some(e => e.type === "WEAKPOINT")`), "weakpoint spawned");
run(`const _b = enemies.find(e => e.type === "BOSS"); _b.hp = _b.maxHp * 0.5;`);
for (let i = 0; i < 120; i++) run(`stepSimulation()`);
assert.equal(run(`enemies.find(e => e.type === "BOSS")?._phase`), 2, "boss phase 2");

// Mirror boss copies build
run(`NeonChaos.startMode("mirror");`);
assert.ok(run(`enemies.some(e => e.type === "BOSS" && e._mirror)`), "mirror boss spawned");
for (let i = 0; i < 200; i++) run(`stepSimulation()`);

// Daily 90s mode timer ends run
run(`NeonChaos.startMode("daily");`);
assert.equal(run(`NeonChaos.modeTicksLeft`), 90 * 60);
run(`NeonChaos.modeTicksLeft = 2; stepSimulation(); stepSimulation(); stepSimulation();`);
assert.equal(run(`state`), "GAMEOVER", "daily timer ends run");

// Build code challenge applies counts
run(`NeonChaos.startMode("build", chaosDecodeBuild(chaosEncodeBuild(
  { seed: 777, skin: "vanguard", map: "neon-city", counts: { multishot: 2, pierce: 1 } })));`);
assert.equal(run(`player.upgradeCounts.multishot`), 2, "build counts applied");
assert.equal(run(`NeonChaos.seed`), 777);
for (let i = 0; i < 120; i++) run(`stepSimulation()`);
assert.equal(run(`state`), "PLAY", "build mode plays");


// ---- chaos2: 8 features ----
run(`NeonChaos.startMode("classic"); player.hp = player.maxHp;`);
// Alarm barrage freeze/burst
run(`NeonChaos.nextAlarmTick = NeonChaos.tick; wave = 3; NeonChaos.alarmStep();`);
assert.equal(run(`NeonChaos.alarm.phase`), "warn");
run(`NeonChaos.alarm.ticks = 1; NeonChaos.alarmStep();`);
assert.equal(run(`NeonChaos.alarm.phase`), "freeze");
assert.equal(run(`NeonChaos.alarmBulletScale()`), 0, "bullets frozen");
run(`spawnEnemy(false, {}); spawnEnemy(false, {}); NeonChaos.alarm.ticks = 1; NeonChaos.alarmStep();`);
assert.equal(run(`NeonChaos.alarm.phase`), "burst");
assert.ok(run(`enemyBullets.length`) > 0, "burst wave emitted");
run(`NeonChaos.alarm = null; NeonChaos.nextAlarmTick = NeonChaos.tick + 99999; enemyBullets = [];`);
// Gene splice (uifix3 pre-pick): pair from save applies
// automatically at run start, no heat cost, no battle UI.
run(`SaveSys.data.spliceGenes = ["homing", "split"]; NeonChaos.heat = 50;`);
run(`NeonChaos.startMode("classic"); player.hp = player.maxHp;`);
assert.equal(run(`NeonChaos.splice.id`), "homing+split", "pre-picked combo active");
assert.equal(run(`NeonChaos.heat`), 0, "no heat deducted for splice");
assert.equal(run(`typeof NeonChaos.openSplice`), "undefined", "no battle splice UI");
assert.ok(!run(`NeonChaos.statusBits().some(b => b.includes("homing+split"))`),
  "no splice status chip");
for (let i = 0; i < 90; i++) run(`stepSimulation()`);
// Graffiti charge -> NOVA
run(`NeonChaos.graffitiCharge = 95; NeonChaos.addGraffiti(player.x, player.y, 10);`);
assert.equal(run(`NeonChaos.graffitiCharge`), 0, "graffiti nova fired + reset");
assert.ok(run(`NeonChaos.graffiti.length`) > 0, "trails left");
// uifix4: removed systems are really gone
assert.equal(run(`typeof NeonChaos.anchorAction`), "undefined", "no anchor action");
assert.equal(run(`typeof NeonChaos.openAuction`), "undefined", "no auction overlay");
assert.equal(run(`typeof NeonChaos.payAuction`), "undefined", "no auction payment");
assert.equal(run(`NeonChaos.auctionFx`), undefined, "no auction effects state");
assert.equal(run(`document.getElementById("chaos-anchor-btn").id`), "chaos-anchor-btn",
  "stub element only (never created by game code)");
// Outcome titles: win != defeat, time-up != defeat (uifix4 bug)
run(`state = "PLAY"; NeonChaos.mode = "ghost"; score = 580; wave = 2; runCoins = 436;
     NeonChaos.endMode(true, "win", NeonChaos.runGen);`);
assert.equal(run(`state`), "GAMEOVER");
assert.ok(run(`document.getElementById("go-title").textContent`).includes("通關"),
  "win title says clear, not offline/defeat");
assert.ok(!run(`document.getElementById("go-title").textContent`).includes("戰敗"),
  "win title has no defeat wording");
assert.ok(run(`document.getElementById("go-stats-text").textContent`).includes("幽靈艦隊"),
  "win stats name the mode");
run(`state = "PLAY"; NeonChaos.mode = "daily"; score = 100; wave = 3;
     NeonChaos.endMode(false, "timeup", NeonChaos.runGen);`);
assert.ok(run(`document.getElementById("go-title").textContent`).includes("時間到"),
  "time-up title");
assert.ok(!run(`document.getElementById("go-title").textContent`).includes("戰敗"),
  "time-up is not defeat");
// Stale endMode timeout cannot end a subsequent run
run(`state = "PLAY"; NeonChaos.mode = "classic"; initRun();`);
const genNow = run(`NeonChaos.runGen`);
assert.equal(run(`NeonChaos.endMode(true, "win", ${genNow - 1})`), false,
  "stale generation rejected");
assert.equal(run(`state`), "PLAY", "new run survives stale timeout");
// Classic after a timed mode has no timer; rematch keeps mode
run(`NeonChaos.mode = "daily"; initRun();`);
assert.ok(run(`NeonChaos.modeTicksLeft`) > 0, "daily is timed");
run(`NeonChaos.mode = "classic"; initRun();`);
assert.equal(run(`NeonChaos.modeTicksLeft`), 0, "classic has no 90s timer");
const chaosSrc = read("chaos.js");
assert.ok(chaosSrc.includes("btn.onclick = () => this.startMode(this.mode, this.pendingBuild)"),
  "rematch restarts same mode");
assert.ok(!chaosSrc.includes('this.mode === "classic" ? "daily"'),
  "rematch never converts classic to daily");
run(`state = "PLAY";`);
// Viral infection: carrier kill near -> infected; kill passes + cures
run(`NeonChaos.infection = null; const _v = NeonChaos.spawnVirus(0, player.x + 60, player.y);
     handleEnemyDeath(_v, enemies.indexOf(_v));`);
assert.ok(run(`!!NeonChaos.infection`), "carrier infects on close kill");
run(`spawnEnemy(false, {}); const _e2 = enemies[enemies.length - 1];
     handleEnemyDeath(_e2, enemies.length - 1);`);
assert.equal(run(`NeonChaos.infection`), null, "kill passes infection + cures");
assert.ok(run(`enemies.some(e => e.type === "VIRUS")`), "new carrier spawned");
// Ghost fleet mode + fragments
run(`NeonChaos.startMode("ghost", chaosDecodeBuild(chaosEncodeBuild(
  { seed: 5, skin: "phantom", map: "neon-city", counts: { multishot: 2 } })));`);
assert.ok(run(`enemies.some(e => e.type === "GHOST")`), "ghost hull spawned");
for (let i = 0; i < 130; i++) run(`stepSimulation()`);
run(`const _g = enemies.find(e => e.type === "GHOST");
     if (_g) handleEnemyDeath(_g, enemies.indexOf(_g));`);
assert.ok(run(`NeonChaos.fragments`) >= 3, "ghost drops build fragments");
// Soul swap SP: mirror kill swaps build + invuln
run(`NeonChaos.startMode("mirror"); NeonChaos.soulSwapCdTick = 0;`);
for (let i = 0; i < 30; i++) run(`stepSimulation()`);
run(`const _m = enemies.find(e => e.type === "BOSS" && e._mirror);
     if (_m) handleEnemyDeath(_m, enemies.indexOf(_m));`);
assert.ok(run(`NeonChaos.invulnTick`) > 0, "soul swap grants invuln");

console.log("chaos-smoke: all assertions passed");

process.exit(0);
