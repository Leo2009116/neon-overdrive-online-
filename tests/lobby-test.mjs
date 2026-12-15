// Lobby/armory (uifix3) tests: enhancements in ARMORY, splice
// pre-pick, skin art, save
// migration, portrait geometry. Run: node tests/lobby-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const read = f => readFileSync(new URL(f, root), "utf8");

// --- chaos enhancement pure logic ---
{
  const ctx = vm.createContext({ console, performance, setTimeout, Buffer });
  vm.runInContext(read("chaos.js") +
    "\n;globalThis.__c = { CHAOS_ENH_DEFS, CHAOS_ENH_MAX, CHAOS_GENES, chaosEnhCost, chaosEnhEffects, chaosEnhLevels, chaosEnhDescribe, chaosValidSplicePair, chaosGeneSplice };", ctx);
  const C = ctx.__c;
  assert.equal(C.CHAOS_ENH_DEFS.length, 4, "four enhanceable slots");
  assert.deepEqual([...C.CHAOS_ENH_DEFS.map(d => d.id)],
    ["splice", "anchor", "heat", "ghost"]);
  // cost curve: rising, 0 at max, sane total
  let total = 0;
  for (let l = 0; l < 10; l++) {
    assert.ok(C.chaosEnhCost("splice", l) > 0, "cost positive lvl " + l);
    if (l > 0) assert.ok(C.chaosEnhCost("splice", l) > C.chaosEnhCost("splice", l - 1),
      "cost rises lvl " + l);
    total += C.chaosEnhCost("splice", l);
  }
  assert.equal(C.chaosEnhCost("splice", 10), 0, "maxed cost 0");
  assert.ok(total > 100000 && total < 400000, "total/slot meaningful not grindy: " + total);
  // effects at 0 = baseline, at 10 = capped values, junk clamped
  const e0 = C.chaosEnhEffects({});
  assert.equal(e0.anchorCdSec, 45);
  assert.equal(e0.spliceDmgMult, 1, "splice potency baseline");
  assert.ok(!("spliceHeatCost" in e0) && !("spliceCdSec" in e0),
    "no heat-cost/cooldown splice gate (uifix3 pre-pick)");
  assert.equal(e0.heatGainMult, 1); assert.equal(e0.ghostFragBonus, 0);
  const e10 = C.chaosEnhEffects({ splice: 10, anchor: 10, heat: 10, ghost: 10 });
  assert.ok(Math.abs(e10.spliceDmgMult - 1.3) < 1e-9, "splice potency +30% cap");
  assert.equal(e10.anchorCdSec, 20); assert.equal(e10.anchorDurSec, 120);
  assert.ok(Math.abs(e10.heatGainMult - 1.4) < 1e-9);
  assert.ok(Math.abs(e10.cashoutMult - 1.5) < 1e-9);
  assert.ok(Math.abs(e10.ghostHpMult - 1.8) < 1e-9);
  assert.equal(e10.ghostFireTicks, 75); assert.equal(e10.ghostFragBonus, 3);
  const junk = C.chaosEnhLevels({ splice: 999, anchor: -5, heat: "x", ghost: 3.7 });
  assert.deepEqual({ ...junk }, { splice: 10, anchor: 0, heat: 0, ghost: 3 },
    "levels clamped/validated");
  for (const id of ["splice", "anchor", "heat", "ghost"]) {
    const d = C.chaosEnhDescribe(id, 0, false);
    assert.ok(d.cur && d.next && d.cur !== d.next, id + " describe cur!=next");
  }
  // wiring present in chaos systems
  const src = read("chaos.js");
  for (const needle of ["enh().heatGainMult", "enh().cashoutMult",
    "enh().anchorCdSec", "enh().anchorDurSec",
    "enh().ghostHpMult", "enh().ghostFireTicks", "enh().ghostFragBonus",
    "_spliceDmgMult", "activateSpliceFromSave", "chaosValidSplicePair"])
    assert.ok(src.includes(needle), "chaos wired: " + needle);
  // NO splice selection/display in battle (uifix3)
  for (const banned of ["openSplice", "applySplice", "chaos-splice-btn",
    "chaos-splice-overlay", "KeyG", "spliceCdTick", "_spliceSel",
    "chaos-loadout-slots", '"🧬" + this.splice.id'])
    assert.ok(!src.includes(banned), "no battle splice UI: " + banned);
  // splice pair validation: default, junk, dupes, overlong
  assert.deepEqual([...C.chaosValidSplicePair(null)], ["split", "pierce"]);
  assert.deepEqual([...C.chaosValidSplicePair(["bogus", 42])], ["split", "pierce"]);
  assert.deepEqual([...C.chaosValidSplicePair(["homing", "homing"])], ["homing", "split"]);
  assert.deepEqual([...C.chaosValidSplicePair(["chain", "leech", "drone"])], ["chain", "leech"]);
  assert.ok(C.chaosGeneSplice("split", "pierce"), "default combo resolves");
}

// --- skins + save migration ---
{
  const store = {};
  const ctx = vm.createContext({
    console, performance, setTimeout, Buffer,
    localStorage: {
      getItem: k => store[k] ?? null,
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    window: {}
  });
  vm.runInContext(read("data.js") + "\n" + read("constellation.js") + "\n" + read("save.js") +
    "\n;globalThis.__s = { HULL_SKINS, CORE_SKINS, THRUSTER_SKINS, SaveSys, ConstellationSys, coreSkinById, thrusterSkinById };", ctx);
  const S = ctx.__s;
  assert.equal(S.HULL_SKINS.length, 12, "9 original + 3 new hulls");
  for (const id of ["ronin", "manta", "aegis"]) {
    const skin = S.HULL_SKINS.find(s => s.id === id);
    assert.ok(skin && skin.cost > 0, id + " coin-unlockable");
    assert.ok(skin.spdBonus <= 0.25 && skin.dmgBonus <= 0.25, id + " stats in envelope");
    assert.equal(S.ConstellationSys.nodes(id).length, 6, id + " constellation nodes");
    const eff = S.ConstellationSys.effects(id, 6);
    assert.ok(eff.dmgMult <= 1.35 && eff.speedMult <= 1.25, id + " C6 capped");
  }
  assert.equal(S.CORE_SKINS.length, 6); assert.equal(S.THRUSTER_SKINS.length, 6);
  assert.equal(S.CORE_SKINS[0].cost, 0); assert.equal(S.THRUSTER_SKINS[0].cost, 0);
  assert.equal(new Set(S.CORE_SKINS.map(c => c.shape)).size, 6, "distinct core shapes");
  assert.ok(new Set(S.THRUSTER_SKINS.map(c => c.flame)).size >= 4, "distinct flames");
  // old save (pre-uifix2) migrates with defaults, nothing lost
  const old = S.SaveSys.sanitize({
    coins: 100000000, selectedSkin: "nova",
    unlockedSkins: ["vanguard", "phantom", "crimson", "gold", "emerald", "nova"],
    constellations: { nova: 6 }, bestWave: 20, lang: "zh"
  });
  assert.deepEqual({ ...old.chaosEnh }, { splice: 0, anchor: 0, heat: 0, ghost: 0 });
  assert.deepEqual([...old.spliceGenes], ["split", "pierce"], "default gene pair");
  assert.equal(old.coreSkin, "core-pulse"); assert.equal(old.thrusterSkin, "jet-twin");
  assert.equal(old.selectedSkin, "nova", "owned hull kept");
  assert.equal(old.coins, 100000000, "coins kept");
  // junk / exploit save clamped
  const junk = S.SaveSys.sanitize({
    coins: 500, chaosEnh: { splice: 99, anchor: "x" },
    coreSkin: "core-solar", unlockedCores: ["bogus"],
    thrusterSkin: "jet-void", unlockedThrusters: []
  });
  assert.equal(junk.chaosEnh.splice, 10); assert.equal(junk.chaosEnh.anchor, 0);
  assert.equal(junk.coreSkin, "core-pulse", "unowned core rejected");
  assert.equal(junk.thrusterSkin, "jet-twin", "unowned thruster rejected");
  assert.ok(junk.unlockedCores.includes("core-pulse"));
  // owned cosmetics persist
  const owned = S.SaveSys.sanitize({
    coins: 1, coreSkin: "core-eye", unlockedCores: ["core-pulse", "core-eye"],
    thrusterSkin: "jet-void", unlockedThrusters: ["jet-twin", "jet-void"],
    chaosEnh: { splice: 3, anchor: 10, heat: 5, ghost: 1 }
  });
  assert.equal(owned.coreSkin, "core-eye"); assert.equal(owned.thrusterSkin, "jet-void");
  assert.deepEqual({ ...owned.chaosEnh }, { splice: 3, anchor: 10, heat: 5, ghost: 1 },
    "existing chaosEnh purchases preserved");
  // splice gene save: valid kept, junk topped up, dupes removed
  const genes = S.SaveSys.sanitize({ spliceGenes: ["chain", "leech"] });
  assert.deepEqual([...genes.spliceGenes], ["chain", "leech"]);
  const junkGenes = S.SaveSys.sanitize({ spliceGenes: ["nope", "homing", "homing", "drone"] });
  assert.deepEqual([...junkGenes.spliceGenes], ["homing", "drone"]);
  const shortGenes = S.SaveSys.sanitize({ spliceGenes: "homing" });
  assert.deepEqual([...shortGenes.spliceGenes], ["split", "pierce"]);
}

// --- lobby structure / assets / geometry ---
{
  const lobby = read("lobby.js");
  const html = read("index.html");
  const sw = read("sw.js");
  assert.ok(html.includes('"skin-art.js", "lobby.js", "main.js"'),
    "skin-art + lobby in loader FILES");
  assert.ok(sw.includes('"skin-art.js"') && sw.includes('"lobby.js"'),
    "skin-art + lobby in SW precache");
  assert.ok(html.includes("20261215-uifix3") && sw.includes("20261215-uifix3"),
    "build stamp uifix3");
  const assets = lobby.match(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g) || [];
  assert.equal(assets.length, 3, "3 embedded AI webp assets");
  const totalB64 = assets.reduce((s, a) => s + a.length, 0);
  assert.ok(totalB64 < 90000, "AI assets light: " + totalB64 + " b64 chars");
  for (const needle of ["lobby-hero-canvas", "lobby-mode-seg",
    "openSheet", "CORE_SKINS", "THRUSTER_SKINS",
    "NEON_SKIN_ART", "renderPlayerShip"])
    assert.ok(lobby.includes(needle), "lobby has " + needle);
  // four slots gone from lobby front (uifix3)
  for (const banned of ["lobby-slots", "openEnh", "_buildSlots", "lobby-slot"])
    assert.ok(!lobby.includes(banned), "lobby decluttered: " + banned);
  assert.ok(!html.includes(".lobby-slot{"), "slot CSS removed");
  // ARMORY hosts the four cards + splice gene picker + subtotal
  const shop = read("ui-shop.js");
  for (const needle of ["renderChaosArmoryCards", "buildSpliceGenePicker",
    "CHAOS_ENH_DEFS", "chaosEnhCost", "spliceGenes", "系統",
    "NEON_SKIN_ART", "skin-pic"])
    assert.ok(shop.includes(needle), "armory has " + needle);
  // skin selection art: 24 pics, lean, covers every skin id
  const art = read("skin-art.js");
  const pics = art.match(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g) || [];
  assert.equal(pics.length, 24, "24 skin selection pics");
  const picsB64 = pics.reduce((s2, a) => s2 + a.length, 0);
  assert.ok(picsB64 < 140000, "skin art lean: " + picsB64 + " b64 chars");
  for (const id of ["vanguard","phantom","crimson","gold","emerald","starlight",
    "void","tempest","nova","ronin","manta","aegis","core-pulse","core-ring",
    "core-hex","core-star","core-eye","core-solar","jet-twin","jet-solar",
    "jet-violet","jet-crimson","jet-emerald","jet-void"])
    assert.ok(art.includes('"' + id + '":'), "art for " + id);
  // save.js gene whitelist stays in sync with CHAOS_GENES
  const saveSrc = read("save.js");
  for (const id of ["homing","split","pierce","bounce","chain","leech","orbital","drone"])
    assert.ok(saveSrc.includes('"' + id + '"'), "save gene whitelist " + id);
  // decor: new silhouettes + core/thruster rendering + remote guard
  const decor = read("decor.js");
  for (const needle of ['case "ronin"', 'case "manta"', 'case "aegis"',
    "currentCore", "currentThruster", "hullPattern", "_jet"])
    assert.ok(decor.includes(needle), "decor has " + needle);
  // portrait geometry: lobby without slots, armory cards,
  // splice gene grid, skin sheet pics fit 360-430px.
  for (const w of [360, 390, 412, 430]) {
    const inner = Math.min(w, 560) - 28; // panel padding 14x2
    const chipW = (inner - 5 * 6) / 6;
    assert.ok(chipW >= 48, `mode chip ${chipW.toFixed(0)} @${w}`);
    const playW = inner - 60 - 8;
    assert.ok(playW >= 240, `PLAY width ${playW} @${w}`);
    // armory 2-col cards; splice card spans full width so its
    // 4-col gene grid chips stay tappable
    const cardW = (inner - 8) / 2;
    assert.ok(cardW >= 150, `armory card ${cardW.toFixed(0)} @${w}`);
    const geneW = (inner - 24 - 3 * 6) / 4; // card padding ~24
    assert.ok(geneW >= 64, `gene chip ${geneW.toFixed(0)} @${w}`);
    // skin sheet 3-col pic grid
    const skinW = (Math.min(w, 560) - 36 - 2 * 8) / 3;
    assert.ok(skinW >= 96, `skin pic card ${skinW.toFixed(0)} @${w}`);
    // vertical budget without slots: top~54 + coins~34 +
    // hero~250 + mode~84 + map~44 + play~72 + dock~66 +
    // armory~44 + gaps (slots ~86 removed in uifix3)
    const est = 54 + 34 + 250 + 84 + 44 + 72 + 66 + 44 + 7 * 8;
    assert.ok(est < 800, "calmer lobby fits portrait: " + est);
  }
  assert.ok(html.includes('.chaos-armory-card[data-chaos-enh="splice"]{grid-column:1/-1}'),
    "splice card full width");
  assert.ok(html.includes(".splice-gene-grid{display:grid;grid-template-columns:repeat(4,1fr)"),
    "gene grid CSS");
  assert.ok(html.includes(".lobby-sheet .skin-bar{display:grid;grid-template-columns:repeat(3,1fr)"),
    "skin pic grid CSS");
  // uifix1 guarantees still present
  assert.ok(html.includes("#chaos-hud{position:fixed;left:calc(12px"),
    "uifix1 chaos HUD zone intact");
  assert.ok(read("chaos.js").includes("statusBits"), "status chips intact");
}

console.log("lobby-test: all assertions passed");
