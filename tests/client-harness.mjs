// Client harness: loads data/save/diy/multiplayer in a vm with DOM
// stubs and verifies fixed bullet identity, SP cancel, DIY layout-
// only + battle lock, collapse migration, ready UI logic, i18n
// parity. Run: node tests/client-harness.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const read = f => readFileSync(new URL(f, root), "utf8");

// ---- index.html static checks (DIY overlay layout-only) ----
const html = read("index.html");
const diyStart = html.indexOf('id="diy-overlay"');
const diyHtml = html.slice(diyStart, html.indexOf('id="settings-overlay"', diyStart));
for (const banned of ["diy-panel-weapon", "diy-preview", "data-diytab",
                      "bulletShape", "bulletTraj", "bulletScale", "diy-color-follow"]) {
  assert.ok(!diyHtml.includes(banned), `DIY overlay must not contain ${banned}`);
}
for (const needed of ["layout-size-slider", "layout-opacity-slider", "layout-editor-btn",
                      "diy-save-btn", "mp-ready-btn", "mp-lobby-diy-btn", "armory-summary"]) {
  assert.ok(html.includes(needed), `index.html missing ${needed}`);
}
assert.ok(html.includes('aria-expanded="false" aria-controls="armory-collapse-body"'),
  "armory collapsed by default in markup");
const stamp = read("version.txt").trim();
assert.ok(/^\d{8}-uifix\d+$/.test(stamp), "version.txt stamp format");
assert.ok(html.includes(`"${stamp}"`) && read("sw.js").includes(`"${stamp}"`),
  "VERSION bumped in index + sw (matches version.txt)");
// uifix22: GOD in MP must not silently do nothing.
assert.ok(read("multiplayer.js").includes("_godAllowedHere") &&
  read("multiplayer.js").includes("mp_god_restricted") &&
  read("multiplayer.js").includes("_godResyncAt"),
  "god restricted toast + periodic resync (uifix22)");
assert.ok(read("server/sim.js").includes("_godAllowed") &&
  read("data.js").includes("mp_god_restricted"),
  "server god gate + i18n (uifix22)");
// uifix23: GOD online all-planes-freeze fix.
assert.ok(read("multiplayer.js").includes("_brainNovaAt") &&
  read("multiplayer.js").includes("_skillSentAt._any") &&
  read("server/sim.js").includes("_brainNovaAt") &&
  read("server/sim.js").includes("_sanitizeEntity") &&
  read("server/src/index.js").includes("DROP excess messages"),
  "brain cadence + global skill throttle + tick/rate guards (uifix23)");
// NVIDIA deep-debug fixes: MP pause-quit leaves session, exitLobby hides overlays, skill/ready throttle.
assert.ok(read("ui.js").includes("MP.exitLobby(); return;"), "MP pause-quit guard");
assert.ok(read("multiplayer.js").includes('"settings-overlay","account-overlay","pause-overlay"'), "exitLobby overlay cleanup");
assert.ok(read("multiplayer.js").includes("_skillSentAt") && read("multiplayer.js").includes("_readySentAt"), "skill/ready throttle");
assert.ok(!read("server/sim.js").includes("msg.afk !== undefined"), "no input afk/god smuggling");
// Mega update markers: maps, fake RT, events, UI overhaul.
for (const [f, marks] of Object.entries({
  "data.js": ["neon-city","void-rift","solar-forge","MAPS"],
  "engine-render.js": ["NeonRender","beginWorld","lighting"],
  "engine.js": ["activeEvent","synerg","NeonChaos"],
  "chaos.js": ["NeonChaos","chaosBoostSpec","chaosDecodeBuild","mpStep"],
  "multiplayer.js": ["_decodeMechEv","barrelTiers","NeonRender"],
  "index.html": ["play-primary","top-util","quick-tile","data-icon"],
  "icons.js": ["NeonIcon","NEON_ICON_PATHS","NeonStripIcons"],
  "save.js": ["mapId","haptics"],
})) for (const m of marks) assert.ok(read(f).includes(m), `${f} missing mega marker ${m}`);
// uifix8: Glow toggle restored, default OFF; minimap/HD forced.
assert.ok(!html.includes("menu-tabbar") && !html.includes('id="tab-armory-btn"')
  && !html.includes('id="tab-cons-btn"'), "bottom dock removed (uifix8)");
assert.ok(html.includes('id="open-gacha-btn"') && html.includes('id="ach-btn"')
  && html.indexOf('id="open-gacha-btn"') < html.indexOf('id="help-btn"'),
  "draw + achievements in top row beside help");
assert.ok(html.includes("body.no-glow *") && html.includes("text-shadow:none!important")
  && html.includes("body.no-glow #scanlines{opacity:0!important}"), "no-glow CSS override");
assert.ok(html.includes('id="set-glow-btn" aria-pressed="false">OFF'), "glow toggle default OFF, enabled");
assert.ok(!html.includes('id="set-map-btn"'), "radar option deleted (uifix11, radar always on)");
assert.ok(html.includes('id="menu-map-select"'), "lobby map selection stays");
assert.ok(html.includes('data-i18n="set_glow_note"'), "glow note i18n");
// No ungated non-zero shadowBlur in canvas code.
for (const f of ["decor.js","engine-render.js","engine-core.js","multiplayer.js","main.js"]) {
  for (const m of read(f).matchAll(/shadowBlur\s*=\s*([^;]+);/g)) {
    assert.ok(m[1].trim() === "0" || m[1].includes("?"), `${f} ungated shadowBlur: ${m[0]}`);
  }
}
// Settings collapse + scroll structure (settingsfix1)
for (const needed of ["settings-scroll", "settings-actions", "set-general-collapse-btn",
                      "set-display-collapse-btn", "set-promo-collapse-btn",
                      "set-advanced-collapse-btn", "set-general-summary",
                      "set-reset-btn"]) {
  assert.ok(html.includes(needed), `settings missing ${needed}`);
}
// uifix29: hot-update address hardcoded, custom option deleted
assert.ok(html.includes('var HOT_BASE = "https://leo2009116.github.io/neon-overdrive-online-/";'),
  "hot-update base hardcoded");
assert.ok(html.includes('HOT_BASE + "version.txt?t="') &&
          html.includes('location.replace(HOT_BASE + "?v="'),
  "boot check + update reload use hardcoded base");
assert.ok(!html.includes("hot-base-input") && !html.includes("set_hot_base"),
  "custom hot-update setting UI deleted");
for (const g of ["general", "account", "display", "promo", "advanced"]) {
  assert.ok(html.includes(`aria-expanded="false" aria-controls="set-${g}-collapse-body"`),
    `settings ${g} collapsed by default`);
  assert.ok(html.includes(`class="collapsible-body collapsed" id="set-${g}-collapse-body"`),
    `settings ${g} body collapsed`);
}
for (const css of [".settings-panel{", "100dvh", "safe-area-inset-bottom",
                   ".settings-scroll{", "touch-action:pan-y",
                   ".modal-overlay>.panel:not(.mp-lobby-panel)",
                   "#teleport-overlay{overflow-y:auto"]) {
  assert.ok(html.includes(css), `panel scroll css missing ${css}`);
}
// Language/account/DIY live in Settings only (uisettings1):
// menu top-bar + tab bar must not expose them; settings group does.
for (const banned of ['id="account-btn"', 'id="lang-switch-btn"', 'id="open-diy-btn"']) {
  assert.ok(!html.includes(banned), `menu must not expose ${banned}`);
}
for (const needed of ["set-account-collapse-btn", "set-account-summary",
                      "set-lang-btn", "set-account-btn", "set-diy-btn",
                      "account-name-txt"]) {
  assert.ok(html.includes(needed), `settings missing ${needed}`);
}
assert.ok(!html.includes('id="mp-loadout-select"') &&
          !html.includes('id="mp-plane-readonly"') &&
          !html.includes('id="mp-plane-summary"'),
  "uifix21 MP plane picker + read-only line both removed");
// Battle softlock guards: DIY from battle-settings must reopen
// settings when locked; account close must return to settings.
assert.ok(read("ui.js").includes("if (!DiySys.open()) openSettingsModal()"),
  "locked DIY from settings reopens settings");
assert.ok(read("ui-core.js").includes('modalId === "account-overlay"'),
  "account close returns to settings");
// Orphan MP method guard: every this._x( call must be defined in
// multiplayer.js (bulletid1 deleted _skinColor/_palette, dead MP btn).
{
  const mp = read("multiplayer.js");
  const called = new Set([...mp.matchAll(/this\.(_\w+)\(/g)].map(m => m[1]));
  for (const name of called) {
    assert.ok(mp.includes("\n  " + name + "(") || mp.includes("\n  " + name + ":"),
      `MP.${name} called but not defined`);
  }
  assert.ok(mp.includes("_skinColor(skin)") && mp.includes("_palette(skin)"),
    "palette helpers restored");
}
// VFX heavy but capped/tiered
{
  const decor = read("decor.js"), core = read("engine-core.js"), eng = read("engine.js");
  assert.ok(decor.includes("drawArmorLayers"), "armor layers");
  assert.ok(core.includes("tier <= 2 && density <= 170"), "bullet readability trail gate (glow-off kept)");
  assert.ok(core.includes("density <= 90"), "bullet glow density gate");
  assert.ok(eng.includes("[8, 6, 3, 0]"), "muzzle cap by tier");
  assert.ok(eng.includes("[180, 130, 80, 45]"), "particle cap by tier");
}

// ---- vm sandbox ----
const elements = new Map();
function makeEl(id = "") {
  const el = {
    id, children: [], style: { setProperty() {} }, dataset: {},
    textContent: "", innerHTML: "", disabled: false, title: "",
    className: "", value: "", checked: false,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, on) { if (on === undefined) on = !this._s.has(c); on ? this._s.add(c) : this._s.delete(c); return on; },
      contains(c) { return this._s.has(c); }
    },
    setAttribute() {}, getAttribute() { return null; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {}
  };
  return el;
}
const documentStub = {
  body: makeEl("body"),
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  },
  createElement() { return makeEl(); },
  createTextNode(text) { return { nodeType: 3, textContent: String(text) }; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  addEventListener() {}
};
const sent = [];
const sandbox = {
  console, performance, setTimeout, clearTimeout, setInterval, clearInterval,
  document: documentStub,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: {},
  AudioSys: { playHit() {}, playPowerup() {}, playClick() {} },
  Net: { roomCode: "TEST", send(m) { sent.push(m); }, broadcast() {} },
  ConstellationSys: { levelOf: () => 2, clampLevel: v => Math.max(0, Math.min(6, Math.floor(Number(v) || 0))) },
  syncBodyStateAttr() {},
  showToast() {},
  requestAnimationFrame: () => 0,
  cancelAnimationFrame() {}
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const prelude = `
  let state = "MENU";
  function t(key) {
    const lang = (typeof SaveSys !== "undefined" && SaveSys.data?.lang) || "zh";
    return (I18N[lang] && I18N[lang][key]) || I18N.zh[key] || key;
  }
`;
const testCode = `
;(function runClientTests() {
  const assert = globalThis.__assert;
  const sent = globalThis.__sent;
  const elements = globalThis.__elements;

  // --- 6 fixed identities (uifix12 roster) ---
  const table = {
    vanguard: ["CIRCLE","STRAIGHT",0,0,1.10,1.02,1.02,150],
    phantom: ["STAR","WAVE",18,36,0.92,1.15,0.96,125],
    nova: ["HEART","SPIRAL",38,30,1.12,0.92,1.03,125],
    manta: ["DIAMOND","WAVE",44,44,1.02,0.98,0.99,145],
    starlight: ["STAR","STRAIGHT",0,0,0.95,1.08,0.97,155],
    void: ["CIRCLE","SPIRAL",48,34,1.18,0.85,1.01,130]
  };
  assert.equal(HULL_SKINS.length, 6);
  for (const [skin, exp] of Object.entries(table)) {
    const i = planeBulletIdentity(skin);
    assert.deepEqual([i.shape,i.traj,i.amp,i.period,i.scale,i.speed,i.dmg,i.ttl], exp, skin);
    assert.ok(bulletIdentityLabel(skin, "zh").length > 3);
    assert.ok(bulletIdentityLabel(skin, "en").length > 3);
  }
  // Shape-norm visual radius: scale pure visual, hitbox separate.
  assert.ok(Math.abs(bulletVisualR(planeBulletIdentity("vanguard"), "main") - 5 * 1.10 * 1.10) < 1e-9);
  assert.ok(bulletVisualR(planeBulletIdentity("nova"), "split") <
            bulletVisualR(planeBulletIdentity("nova"), "main"), "split one size smaller");

  // --- i18n parity ---
  const zhKeys = Object.keys(I18N.zh).sort(), enKeys = Object.keys(I18N.en).sort();
  assert.deepEqual(enKeys, zhKeys, "zh/en i18n parity");
  for (const k of ["mp_ready_btn","mp_unready_btn","mp_not_ready","mp_wait_ready",
                   "mp_all_ready","mp_press_ready","mp_not_ready_error","mp_rematch_first",
                   "msg_diy_battle_locked","help_bullet","help_cancel","cons_bullet"]) {
    assert.ok(I18N.zh[k] && I18N.en[k], "i18n " + k);
  }

  // --- SP cancel: main vs enemy, pierce survivor, grace ---
  const mk = over => {
    const b = BulletSys.init({
      x: 500, y: 500, vx: 11, vy: 0, baseAngle: 0, speed: 11,
      skinId: "vanguard", kind: "main", team: "player", ownerId: "player",
      r: 5, dmg: 22, dmgMult: 1, pierce: 1, pierce0: 1, ...over
    }, { identity: planeBulletIdentity(over?.skinId || "vanguard"), straight: true });
    b.age = 10; b.px = b.x - b.vx; b.py = b.y - b.vy;
    return b;
  };
  let a = mk(), e = mk({ team: "enemy", ownerId: "e1", kind: "enemy", vx: -11, baseAngle: Math.PI });
  let clashes = 0;
  BulletSys.cancel([a], [e], () => clashes++);
  assert.ok(a._cancelDead && e._cancelDead && clashes === 1, "SP 1-for-1 cancel + clash fx");
  a = mk({ pierce: 3, pierce0: 3 });
  e = mk({ team: "enemy", ownerId: "e1", kind: "enemy", vx: -11, baseAngle: Math.PI });
  BulletSys.cancel([a], [e]);
  assert.ok(!a._cancelDead && e._cancelDead && a.pierce === 2 && a.dmg < 22, "pierce survivor weakened");
  a = mk(); a.age = 1;
  e = mk({ team: "enemy", ownerId: "e1", kind: "enemy", vx: -11, baseAngle: Math.PI });
  BulletSys.cancel([a], [e]);
  assert.ok(!a._cancelDead && !e._cancelDead, "grace age<3");

  // --- collapse defaults / migration / persist ---
  const fresh = SaveSys.sanitize({});
  assert.deepEqual(fresh.settings.uiCollapsed,
    { constellation: true, armory: true, mpPlane: true, mpAi: true, mpMatch: true,
      setGeneral: true, setAccount: true, setDisplay: true, setPromo: true, setAdvanced: true });
  assert.equal(fresh.settings.uiCollapseVer, 1);
  // uifix8: glow toggle default OFF + one-time migration;
  // minimap + HD still FORCED.
  assert.equal(fresh.settings.neonGlow, false, "fresh glow default OFF");
  assert.equal(fresh.settings.glowDefaultVer, 3);
  assert.equal(SaveSys.sanitize({ settings: { neonGlow: true, glowDefaultVer: 2 } }).settings.neonGlow, false,
    "uifix7 forced-ON migrated OFF once");
  assert.equal(SaveSys.sanitize({ settings: { neonGlow: true, glowDefaultVer: 3 } }).settings.neonGlow, true,
    "glow ON persists after migration");
  assert.equal(SaveSys.sanitize({ settings: { neonGlow: false, glowDefaultVer: 3 } }).settings.neonGlow, false,
    "glow OFF persists after migration");
  assert.equal(SaveSys.sanitize({ settings: { showMinimap: false } }).settings.showMinimap, true,
    "saved minimap false overridden");
  assert.equal(SaveSys.sanitize({ settings: { qualityMode: "smooth" } }).settings.qualityMode, "hd",
    "saved smooth overridden to HD");
  assert.equal(SaveSys.sanitize({ settings: { qualityMode: "auto", mapId: "void-rift" } }).settings.mapId, "void-rift",
    "map selection save untouched");
  assert.equal(fresh.settings.tutorialDone, false, "new save sees tutorial");
  assert.equal(SaveSys.sanitize({ bestWave: 6 }).settings.tutorialDone, true,
    "existing player not forced through tutorial");
  assert.equal(SaveSys.sanitize({ bestWave: 6, settings: { tutorialDone: false } }).settings.tutorialDone, false,
    "explicit tutorial flag respected");
  assert.equal(fresh.diy, undefined, "no diy in save");
  const legacy = SaveSys.sanitize({
    diy: { bulletShape: "HEART", bulletTraj: "SPIRAL", bulletScale: 2 },
    settings: { uiCollapsed: { constellation: false, armory: false, mpPlane: false, mpAi: false, mpMatch: false } }
  });
  assert.equal(legacy.diy, undefined, "legacy diy ignored");
  assert.ok(Object.values(legacy.settings.uiCollapsed).every(v => v === true),
    "migration ver<1 resets all collapsed once");
  const migrated = SaveSys.sanitize({
    settings: { uiCollapseVer: 1,
      uiCollapsed: { constellation: false, armory: true, mpPlane: false, mpAi: true, mpMatch: true } }
  });
  assert.equal(migrated.settings.uiCollapsed.constellation, false, "toggle persists after migration");
  assert.equal(migrated.settings.uiCollapsed.mpPlane, false);
  // Settings groups: old save (no keys) defaults collapsed, explicit
  // expanded persists, old five keys not reset.
  assert.equal(migrated.settings.uiCollapsed.setGeneral, true, "settings default collapsed");
  const setMigrated = SaveSys.sanitize({ settings: { uiCollapseVer: 1,
    uiCollapsed: { armory: false, setDisplay: false, setPromo: true } } });
  assert.equal(setMigrated.settings.uiCollapsed.armory, false, "old key preserved");
  assert.equal(setMigrated.settings.uiCollapsed.setDisplay, false, "settings toggle persists");
  assert.equal(setMigrated.settings.uiCollapsed.setAdvanced, true);

  // --- DIY lock states ---
  MP.active = false; state = "MENU";
  assert.equal(DiySys.isBattleLocked(), false, "menu unlocked");
  for (const st of ["PLAY", "PAUSE", "LEVEL_UP", "GAMEOVER"]) {
    state = st;
    assert.equal(DiySys.isBattleLocked(), true, st + " locked");
    document.getElementById("diy-overlay")?.classList.add("hidden");
    assert.equal(DiySys.open(), false, "open refused in " + st);
    assert.ok(document.getElementById("diy-overlay").classList.contains("hidden"), "overlay stays hidden");
  }
  state = "MENU"; MP.active = true;
  assert.equal(DiySys.isBattleLocked(), true, "MP active locked");
  MP.active = false;
  document.getElementById("diy-overlay")?.classList.remove("hidden");
  DiySys.closeForBattle();
  assert.ok(document.getElementById("diy-overlay").classList.contains("hidden"), "closeForBattle hides overlay");

  // --- loadout wire: only {skin, cons} ---
  const lo = MP.ownLoadout();
  assert.deepEqual(Object.keys(lo).sort(), ["cons", "skin"]);

  // --- MP button path: enterLobby must unhide lobby, not throw ---
  assert.equal(typeof MP._skinColor, "function");
  assert.equal(typeof MP._palette, "function");
  assert.equal(MP._skinColor("nova"), planePalette("nova").primary);
  document.getElementById("mp-lobby-overlay").classList.add("hidden");
  // uifix65: phase defaults to "lobby", which masked an enterLobby
  // throw at resetInput (InputSys absent in this bundle) — the
  // render/status/collapse-sync after it never ran yet tests passed.
  // Start from "finished" + mode-select hidden so only a complete
  // enterLobby can satisfy the asserts below.
  MP.phase = "finished";
  document.getElementById("mp-room-code-box").classList.add("hidden");
  MP.enterLobby();
  assert.equal(document.getElementById("mp-lobby-overlay").classList.contains("hidden"), false,
    "enterLobby unhides lobby");
  assert.equal(MP.phase, "lobby", "enterLobby completes past resetInput");
  // Net.roomCode="TEST" => inRoom, so _syncLobbyActions (last step)
  // unhides the room-code box and hides mode-select; asserting the
  // box proves the whole post-resetInput init ran, not just phase.
  assert.equal(document.getElementById("mp-room-code-box").classList.contains("hidden"), false,
    "enterLobby ran _syncLobbyActions (post-resetInput init complete)");

  // --- ready UI logic ---
  MP.myId = "me"; MP.ownerId = "me"; MP.isHost = true;
  MP.phase = "lobby"; MP.active = false; MP.serverAuth = true;
  MP.players = {
    me: { name: "Me", team: "red", skin: "vanguard", cons: 0, ready: false, bot: false, connected: true, owner: true },
    guest: { name: "G", team: "blue", skin: "nova", cons: 1, ready: false, bot: false, connected: true },
    bot1: { name: "[AI]", team: "blue", skin: "nova", cons: 0, ready: true, bot: true, connected: true }
  };
  assert.deepEqual(MP._readySummary(), { ready: 0, total: 2, allReady: false });
  MP.renderLobbyPlayers();
  const startBtn = document.getElementById("mp-start-btn");
  assert.equal(startBtn.disabled, true, "start disabled until all ready");
  assert.ok(startBtn.textContent.includes("0/2"), "wait text r/n: " + startBtn.textContent);
  assert.equal(MP.toggleReady(), true);
  assert.equal(MP.players.me.ready, true, "optimistic ready");
  assert.deepEqual(sent.at(-1), { type: "ready", on: true }, "ready sent");
  MP.players.guest.ready = true;
  MP.renderLobbyPlayers();
  assert.equal(startBtn.disabled, false, "all ready enables start");
  // Finished phase: start button becomes rematch-reopen.
  MP.phase = "finished"; MP.finished = true;
  MP.renderLobbyPlayers();
  assert.equal(startBtn.textContent, t("mp_rematch_first"));
  assert.equal(MP.toggleReady(), false, "no ready outside lobby phase");
  // PeerJS host reopen clears bots + ready.
  MP.serverAuth = false;
  MP._reopenLobbyLocal();
  assert.equal(MP.phase, "lobby");
  assert.equal(MP.players.bot1, undefined, "bots cleared on reopen");
  assert.equal(MP.players.me.ready, false, "ready reset on reopen");
  assert.equal(state, "MENU");
  console.log("client harness: all assertions passed");
})();
`;
sandbox.__assert = assert;
sandbox.__sent = sent;
sandbox.__elements = elements;
const code = prelude + read("data.js") + "\n" + read("save.js") + "\n" +
  read("diy.js") + "\n" + read("multiplayer.js") + "\n" + testCode;
vm.runInContext(code, sandbox, { filename: "client-harness-bundle.js" });
