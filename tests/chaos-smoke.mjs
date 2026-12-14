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

// Heat + cashout
run(`NeonChaos.heat = 80;`);
assert.equal(run(`NeonChaos.mods().tier`), 3);
const coinsBefore = run(`runCoins`);
assert.equal(run(`NeonChaos.cashout()`), true);
assert.ok(run(`runCoins`) > coinsBefore, "cashout paid");
assert.equal(run(`NeonChaos.heat`), 0);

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

console.log("chaos-smoke: all assertions passed");

process.exit(0);
