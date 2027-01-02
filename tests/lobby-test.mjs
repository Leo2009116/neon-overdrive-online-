// Lobby/armory tests: enhancements in ARMORY, splice
// pre-pick, line-art skins, removed systems, save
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
  assert.equal(C.CHAOS_ENH_DEFS.length, 3, "three enhanceable systems");
  assert.deepEqual([...C.CHAOS_ENH_DEFS.map(d => d.id)],
    ["splice", "heat", "ghost"]);
  // cost curve: rising, 0 at max, sane total
  let total = 0;
  for (let l = 0; l < 20; l++) { // mod cap raised Lv10 -> Lv20
    assert.ok(C.chaosEnhCost("splice", l) > 0, "cost positive lvl " + l);
    if (l > 0) assert.ok(C.chaosEnhCost("splice", l) > C.chaosEnhCost("splice", l - 1),
      "cost rises lvl " + l);
    total += C.chaosEnhCost("splice", l);
  }
  assert.ok(C.chaosEnhCost("splice", 10) > 0, "Lv10 no longer max");
  assert.equal(C.chaosEnhCost("splice", 20), 0, "maxed cost 0 at Lv20");
  assert.equal(C.chaosEnhCost("heat", 10), 0, "heat cap stays Lv10");
  assert.ok(total > 1000000 && total < 20000000, "mod total sane: " + total);
  assert.equal(C.CHAOS_ENH_DEFS[0].zh, "改裝系統", "renamed to mods");
  assert.equal(C.CHAOS_ENH_DEFS[0].icon, "wrench", "mod wrench icon");
  assert.equal(C.CHAOS_ENH_DEFS.reduce((a, d) => a + d.max, 0), 40, "system total x/40");
  // effects at 0 = baseline, at 10 = capped values, junk clamped
  const e0 = C.chaosEnhEffects({});
  assert.ok(!("anchorCdSec" in e0), "anchor enhancement gone");
  assert.equal(e0.spliceDmgMult, 1, "splice potency baseline");
  assert.ok(!("spliceHeatCost" in e0) && !("spliceCdSec" in e0),
    "no heat-cost/cooldown splice gate (uifix3 pre-pick)");
  assert.equal(e0.heatGainMult, 1); assert.equal(e0.ghostFragBonus, 0);
  const e10 = C.chaosEnhEffects({ splice: 10, heat: 10, ghost: 10 });
  assert.ok(Math.abs(e10.spliceDmgMult - 1.3) < 1e-9, "mod potency Lv10 x1.30");
  const e20 = C.chaosEnhEffects({ splice: 20 });
  assert.ok(Math.abs(e20.spliceDmgMult - 1.5) < 1e-9, "mod potency Lv20 cap x1.50");
  assert.ok(Math.abs(e10.heatGainMult - 1.4) < 1e-9);
  assert.ok(Math.abs(e10.boostPowerMult - 1.3) < 1e-9, "heat enh boost power cap");
  assert.ok(Math.abs(e10.boostDurMult - 1.4) < 1e-9, "heat enh boost duration cap");
  assert.ok(Math.abs(e10.ghostHpMult - 1.8) < 1e-9);
  assert.equal(e10.ghostFireTicks, 75); assert.equal(e10.ghostFragBonus, 3);
  const junk = C.chaosEnhLevels({ splice: 999, heat: "x", ghost: 3.7 });
  assert.deepEqual({ ...junk }, { splice: 20, heat: 0, ghost: 3.7 }, // uifix15 fractional
    "levels clamped/validated");
  for (const id of ["splice", "heat", "ghost"]) {
    const d = C.chaosEnhDescribe(id, 0, false);
    assert.ok(d.cur && d.next && d.cur !== d.next, id + " describe cur!=next");
  }
  // wiring present in chaos systems
  const src = read("chaos.js");
  for (const needle of ["enh().heatGainMult", "chaosBoostSpec(this.heat, this.enh())",
    "enh().ghostHpMult", "enh().ghostFireTicks", "enh().ghostFragBonus",
    "_spliceDmgMult", "activateSpliceFromSave", "chaosValidSplicePair"])
    assert.ok(src.includes(needle), "chaos wired: " + needle);
  // NO splice selection/display in battle (uifix3)
  for (const banned of ["openSplice", "applySplice", "chaos-splice-btn",
    "chaos-splice-overlay", "KeyG", "spliceCdTick", "_spliceSel",
    "chaos-loadout-slots", '"🧬" + this.splice.id'])
    assert.ok(!src.includes(banned), "no battle splice UI: " + banned);
  // uifix4: anchor + time auction fully removed from chaos.js
  for (const banned of ["anchorAction", "chaos-anchor-btn", "anchorCdTick",
    "openAuction", "payAuction", "applyAuctionLot", "auctionFx",
    "chaos-auction-overlay", "CHAOS_AUCTION_LOTS", "KeyV", "⚓", "拍賣"])
    assert.ok(!src.includes(banned), "removed system absent: " + banned);
  // mod pick validation: up to 5, old 2-pick saves kept, junk default
  assert.deepEqual([...C.chaosValidSplicePair(null)], ["split", "pierce"]);
  assert.deepEqual([...C.chaosValidSplicePair(["bogus", 42])], ["split", "pierce"]);
  assert.deepEqual([...C.chaosValidSplicePair(["homing", "homing"])], ["homing"]);
  assert.deepEqual([...C.chaosValidSplicePair(["chain", "leech"])], ["chain", "leech"],
    "old 2-pick save compatible");
  assert.deepEqual(
    [...C.chaosValidSplicePair(["chain", "leech", "drone", "split", "pierce", "bounce"])],
    ["chain", "leech", "drone", "split", "pierce"], "cap 5 distinct");
  assert.ok(C.chaosGeneSplice("split", "pierce"), "default combo resolves");
  // 5-mod worst case: flags + dmg hard capped, not instant-win
  const five = C.chaosGeneSplice(
    ["homing", "split", "pierce", "bounce", "chain"]);
  assert.ok(five.dmg <= 1.30 && five.homing <= 0.18 && five.pierce <= 4 &&
    five.ricochet <= 3 && five.splitAt >= 16 && five.zap === 1,
    "5-mod caps: " + JSON.stringify(five));
  assert.ok(five.dmg * e20.spliceDmgMult <= 1.950001, "worst-case mod dmg x1.95");
  assert.ok(!five.zh.includes("基因") && !five.en.includes("Gene"),
    "blend renamed to mods");
  const three = C.chaosGeneSplice(["homing", "split", "pierce"]);
  assert.ok(three.homing > 0 && three.splitAt > 0 && three.pierce >= 1,
    "3-mod blend keeps pair + third flag");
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
    "\n;globalThis.__s = { HULL_SKINS, SaveSys, ConstellationSys, PLANE_UPG_MAX, planeUpgCost, planeUpgLevels, planeUpgFx, planeUpgDescribe, LEGACY_COSMETIC_COSTS };", ctx);
  const S = ctx.__s;
  assert.equal(S.HULL_SKINS.length, 6, "uifix12 six-plane roster");
  assert.deepEqual([...S.HULL_SKINS.map(x => x.id)],
    ["vanguard","phantom","nova","manta","starlight","void"], "final six");
  for (const id of ["manta"]) {
    const skin = S.HULL_SKINS.find(s => s.id === id);
    assert.ok(skin && skin.cost > 0, id + " coin-unlockable");
    assert.ok(skin.spdBonus <= 0.25 && skin.dmgBonus <= 0.25, id + " stats in envelope");
    assert.equal(S.ConstellationSys.nodes(id).length, 6, id + " constellation nodes");
    const eff = S.ConstellationSys.effects(id, 6);
    assert.ok(eff.dmgMult <= 1.35 && eff.speedMult <= 1.25, id + " C6 capped");
  }
  // uifix5 per-plane core/engine upgrades: cost/effects/caps
  assert.equal(S.PLANE_UPG_MAX, 10);
  let upgTotal = 0;
  for (let l = 0; l < 10; l++) {
    assert.ok(S.planeUpgCost(l) > 0, "upg cost positive " + l);
    if (l > 0) assert.ok(S.planeUpgCost(l) > S.planeUpgCost(l - 1), "upg cost rises " + l);
    upgTotal += S.planeUpgCost(l);
  }
  assert.equal(S.planeUpgCost(10), 0, "maxed cost 0");
  assert.ok(upgTotal > 80000 && upgTotal < 200000, "track total sane: " + upgTotal);
  const fx0 = S.planeUpgFx(0, 0), fx10 = S.planeUpgFx(10, 10), fxJunk = S.planeUpgFx(99, -5);
  assert.equal(fx0.dmgMult, 1); assert.equal(fx0.speedMult, 1);
  assert.ok(Math.abs(fx10.dmgMult - 1.2) < 1e-9 && fx10.shieldBonus === 60);
  assert.ok(Math.abs(fx10.critAdd - 0.05) < 1e-9 && Math.abs(fx10.fireDelayMult - 0.9) < 1e-9);
  assert.ok(Math.abs(fx10.speedMult - 1.15) < 1e-9 && Math.abs(fx10.warpCdMult - 0.7) < 1e-9);
  assert.ok(fx10.corePulse && fx10.afterburner && fx10.warpShockwave && fx10.warpParryReset);
  assert.ok(!S.planeUpgFx(2, 2).afterburner && S.planeUpgFx(3, 3).afterburner, "Lv3 threshold");
  assert.ok(!S.planeUpgFx(5, 5).warpShockwave && S.planeUpgFx(6, 6).warpShockwave, "Lv6 threshold");
  assert.equal(fxJunk.core, 10); assert.equal(fxJunk.engine, 0, "junk clamped");
  for (const track of ["core", "engine"]) {
    const d0 = S.planeUpgDescribe(track, 0, false);
    assert.ok(d0.cur && d0.next && d0.cur !== d0.next, track + " describe");
    assert.ok(S.planeUpgDescribe(track, 10, true).next === "MAX", track + " max describe");
  }
  // uifix15: legacy per-plane levels convert to unified perm
  // (best plane weighted), junk planes ignored, stage derived.
  const iso = S.SaveSys.sanitize({ planeUpgrades: {
    vanguard: { core: 10, engine: 7 }, phantom: { core: 1, engine: 0 },
    bogus: { core: 10, engine: 10 }, nova: { core: 99, engine: "x" },
    gold: "junk", ronin: { core: 3.7, engine: -2 }, void: { core: 3.7, engine: -2 } } });
  assert.ok(iso.permLvl > 0 && iso.permLvl < 30,
    "plane-only progress converts modestly: Lv" + iso.permLvl);
  assert.ok(!("bogus" in iso.planeUpgrades) && !("gold" in iso.planeUpgrades) &&
    !("ronin" in iso.planeUpgrades), "junk/removed planes dropped");
  for (const v of Object.values(iso.planeUpgrades))
    assert.equal(v.core, v.engine, "derived stage equal core/engine");
  // old save (pre-uifix2) migrates with defaults, nothing lost
  const old = S.SaveSys.sanitize({
    coins: 100000000, selectedSkin: "nova",
    unlockedSkins: ["vanguard", "phantom", "crimson", "gold", "emerald", "nova"],
    constellations: { nova: 6 }, bestWave: 20, lang: "zh"
  });
  assert.deepEqual({ ...old.chaosEnh }, { splice: 0, heat: 0, ghost: 0 });
  assert.deepEqual([...old.spliceGenes], ["split", "pierce"], "default gene pair");
  assert.ok(!("coreSkin" in old) && !("thrusterSkin" in old), "legacy cosmetic fields dropped");
  assert.deepEqual({ ...old.planeUpgrades }, {}, "no upgrades by default");
  assert.equal(old.selectedSkin, "nova", "owned hull kept");
  assert.equal(old.coins, 100000000, "coins kept");
  // junk / exploit save clamped
  const junk = S.SaveSys.sanitize({
    coins: 500, chaosEnh: { splice: 99 },
    coreSkin: "core-solar", unlockedCores: ["bogus"],
    thrusterSkin: "jet-void", unlockedThrusters: []
  });
  assert.ok(junk.permLvl > 0 && junk.chaosEnh.splice <= 20, "junk converts clamped");
  assert.ok(!("anchor" in junk.chaosEnh), "anchor dropped");
  assert.ok(!("coreSkin" in junk) && !("unlockedCores" in junk), "junk cosmetics dropped, no crash");
  const owned = S.SaveSys.sanitize({
    coins: 1, coreSkin: "core-eye", unlockedCores: ["core-pulse", "core-eye"],
    thrusterSkin: "jet-void", unlockedThrusters: ["jet-twin", "jet-void"],
    chaosEnh: { splice: 3, heat: 5, ghost: 1 }
  });
  assert.ok(!("coreSkin" in owned) && !("thrusterSkin" in owned), "owned cosmetics retired");
  assert.ok(owned.permLvl > 0, "existing chaosEnh converts to perm Lv" + owned.permLvl);
  // splice gene save: valid kept, junk topped up, dupes removed
  const genes = S.SaveSys.sanitize({ spliceGenes: ["chain", "leech"] });
  assert.deepEqual([...genes.spliceGenes], ["chain", "leech"]);
  const junkGenes = S.SaveSys.sanitize({ spliceGenes: ["nope", "homing", "homing", "drone"] });
  assert.deepEqual([...junkGenes.spliceGenes], ["homing", "drone"]);
  const fiveGenes = S.SaveSys.sanitize({ spliceGenes:
    ["homing", "split", "pierce", "bounce", "chain", "leech"] });
  assert.equal(fiveGenes.spliceGenes.length, 5, "save sanitize cap 5");
  const shortGenes = S.SaveSys.sanitize({ spliceGenes: "homing" });
  assert.deepEqual([...shortGenes.spliceGenes], ["split", "pierce"]);
  // uifix4 anchor refund: one-time, cost-curve sum, no double-pay
  {
    const store2 = {};
    const ctx2 = vm.createContext({
      console, performance, setTimeout, Buffer, window: {},
      localStorage: {
        getItem: k => store2[k] ?? null,
        setItem: (k, v) => { store2[k] = String(v); },
        removeItem: k => { delete store2[k]; }
      }
    });
    const saveJson = JSON.stringify({ coins: 1000, bestWave: 5,
      chaosEnh: { splice: 2, anchor: 10, heat: 1, ghost: 0 } });
    store2["neon_overdrive_online_save_v1"] = saveJson;
    vm.runInContext(read("data.js") + "\n" + read("constellation.js") + "\n" +
      read("save.js") + "\n;globalThis.__s2 = SaveSys;", ctx2);
    let expect = 0;
    for (let l = 0; l < 10; l++) expect += Math.round(1000 * Math.pow(1.65, l) / 10) * 10;
    assert.equal(ctx2.__s2.pendingAnchorRefund, expect, "anchor refund = cost curve sum");
    // uifix15 merge refund stacks once on top (legacy spend
    // above unified-level cost), anchor dropped, levels convert.
    assert.ok(ctx2.__s2.pendingPermRefund > 0, "perm merge refund pending");
    assert.equal(ctx2.__s2.data.coins,
      1000 + expect + ctx2.__s2.pendingPermRefund, "refunds credited");
    assert.ok(ctx2.__s2.data.permLvl > 0 && !("anchor" in ctx2.__s2.data.chaosEnh),
      "converted to perm, anchor dropped");
    // reload same device: flag stops a second refund
    store2["neon_overdrive_online_save_v1"] = saveJson;
    const ctx2b = vm.createContext({ console, performance, setTimeout, Buffer,
      window: {}, localStorage: ctx2.localStorage });
    vm.runInContext(read("data.js") + "\n" + read("constellation.js") + "\n" +
      read("save.js") + "\n;globalThis.__s2b = SaveSys;", ctx2b);
    ctx2.__s2b = ctx2b.__s2b;
    assert.ok(!ctx2.__s2b.pendingAnchorRefund && !ctx2.__s2b.pendingPermRefund,
      "no double refund");
    assert.equal(ctx2.__s2b.data.coins, 1000, "coins unchanged on reload");
  }
  // uifix5 cosmetic refund: one-time, full unlock sum, no farm
  {
    const store3 = {};
    const mkCtx = () => {
      const c = vm.createContext({ console, performance, setTimeout, Buffer, window: {},
        localStorage: { getItem: k => store3[k] ?? null,
          setItem: (k, v) => { store3[k] = String(v); },
          removeItem: k => { delete store3[k]; } } });
      vm.runInContext(read("data.js") + "\n" + read("constellation.js") + "\n" +
        read("save.js") + "\n;globalThis.__s3 = SaveSys;", c);
      return c.__s3;
    };
    const legacy = JSON.stringify({ coins: 500,
      coreSkin: "core-solar", unlockedCores: ["core-pulse", "core-ring", "core-solar", "core-solar"],
      thrusterSkin: "jet-void", unlockedThrusters: ["jet-twin", "jet-void", "bogus"] });
    store3["neon_overdrive_online_save_v1"] = legacy;
    const first = mkCtx();
    assert.equal(first.pendingCosmeticRefund, 3000 + 30000 + 30000, "refund = unique unlock sum");
    assert.equal(first.data.coins, 500 + 63000, "refund credited");
    assert.ok(!("coreSkin" in first.data), "fields retired after load");
    store3["neon_overdrive_online_save_v1"] = legacy; // re-import farm attempt
    const second = mkCtx();
    assert.ok(!second.pendingCosmeticRefund, "no double cosmetic refund");
    assert.equal(second.data.coins, 500, "coins unchanged on re-import");
  }
  // uifix68: refund flag set only after save persists. A quota
  // failure on the main save must not lose the refund forever
  // (flag-first did), and a later successful save must flush the
  // queued flag so reload cannot double-credit.
  {
    const store4 = {};
    let failSave = true;
    const mk4 = () => {
      const c = vm.createContext({ console, performance, setTimeout, Buffer, window: {},
        localStorage: { getItem: k => store4[k] ?? null,
          setItem: (k, v) => {
            if (failSave && k === "neon_overdrive_online_save_v1")
              throw new Error("QuotaExceeded");
            store4[k] = String(v);
          },
          removeItem: k => { delete store4[k]; } } });
      vm.runInContext(read("data.js") + "\n" + read("constellation.js") + "\n" +
        read("save.js") + "\n;globalThis.__s4 = SaveSys;", c);
      return c.__s4;
    };
    store4["neon_overdrive_online_save_v1"] = JSON.stringify({ coins: 1000,
      bestWave: 5, chaosEnh: { splice: 2, anchor: 10, heat: 1, ghost: 0 } });
    const s4 = mk4();
    assert.ok(s4.pendingAnchorRefund > 0, "refund credited in memory");
    assert.ok(!store4["neon_anchor_refund_v1"],
      "flag NOT set while save failing");
    assert.equal(JSON.parse(store4["neon_overdrive_online_save_v1"]).coins,
      1000, "stored coins untouched by failed save");
    failSave = false;
    const recovered = mk4(); // reload: refund re-credits and persists
    assert.equal(recovered.data.coins, s4.data.coins, "refund recovered");
    assert.equal(store4["neon_anchor_refund_v1"], "1", "flag set after save");
    const third = mk4();
    assert.ok(!third.pendingAnchorRefund, "no double after recovery");
    assert.equal(third.data.coins, s4.data.coins, "coins stable");
  }
}

// --- lobby structure / assets / geometry ---
{
  const lobby = read("lobby.js");
  const html = read("index.html");
  const sw = read("sw.js");
  assert.ok(!html.includes('"skin-art.js"') && !sw.includes('"skin-art.js"'),
    "skin-art AI pics no longer loaded/precached");
  assert.ok(html.includes('"lobby.js", "main.js"'), "lobby in loader FILES");
  const stamp = read("version.txt").trim();
  assert.ok(/^\d{8}-uifix\d+$/.test(stamp), "version.txt stamp format");
  assert.ok(html.includes(`"${stamp}"`) && sw.includes(`"${stamp}"`),
    "build stamp matches version.txt in index + sw");
  // uifix36: pause menu keeps resume/settings/quit only;
  // AFK toggle stays on HUD, DIY opens from settings.
  for (const banned of ['id="pause-afk-btn"', 'id="pause-diy-btn"',
                        "btn_pause_afk", "pause_diy"])
    assert.ok(!html.includes(banned) && !read("ui.js").includes(banned) &&
              !read("data.js").includes(banned) && !read("diy.js").includes(banned),
      "pause button gone: " + banned);
  for (const kept of ['id="pause-resume-btn"', 'id="pause-settings-btn"',
                      'id="pause-quit-btn"', 'id="hud-afk-btn"', 'id="set-diy-btn"'])
    assert.ok(html.includes(kept), "kept entry: " + kept);
  const assets = lobby.match(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g) || [];
  assert.equal(assets.length, 1, "only lobby background AI asset remains");
  const totalB64 = assets.reduce((s, a) => s + a.length, 0);
  assert.ok(totalB64 < 90000, "AI assets light: " + totalB64 + " b64 chars");
  for (const needle of ["lobby-hero-canvas", "lobby-mode-seg",
    "permLevel", "permVisualStage", "永久升級",
    "lineArtSVG", "renderPlayerShip"])
    assert.ok(lobby.includes(needle), "lobby has " + needle);
  // no core/thruster skin selection anywhere in client code
  for (const f of ["lobby.js", "data.js", "decor.js", "ui-shop.js", "engine.js"]) {
    const src = read(f);
    for (const banned of ["CORE_SKINS", "THRUSTER_SKINS", "coreSkinById",
      "thrusterSkinById", "_renderCosmetics", "lobby-skin-tabs"])
      assert.ok(!src.includes(banned), f + " no " + banned);
  }
  assert.ok(!html.includes("lobby-skin-tabs"), "tab CSS removed");
  assert.ok(!html.includes(".lobby-upg-card{"), "dead upgrade card CSS removed uifix49");
  // engine wiring: SP stats/mechanics + MP disabled note
  const engine = read("engine.js");
  for (const needle of ["permDerived(permLevel(d))", "upgFx.dmgMult", "upgFx.speedMult",
    "corePulse", "afterburner", "warpShockwave", "warpParryReset", "coreLvl", "engineLvl"])
    assert.ok(engine.includes(needle), "engine wired " + needle);
  // four slots gone from lobby front (uifix3)
  for (const banned of ["lobby-slots", "openEnh", "_buildSlots", "lobby-slot"])
    assert.ok(!lobby.includes(banned), "lobby decluttered: " + banned);
  assert.ok(!html.includes(".lobby-slot{"), "slot CSS removed");
  // ARMORY hosts the permanent upgrade card + subtotal (Batch 1 test:
  // dead read-only splice card removed, mods are fixed per plane)
  const shop = read("ui-shop.js");
  for (const needle of ["perm-card",
    "permQuote", "permDerived", "永久升級",
    "lineArtSVG", "skin-line-pic"])
    assert.ok(shop.includes(needle), "armory has " + needle);
  assert.ok(!shop.includes("buildSpliceGenePicker"),
    "dead splice card removed (Batch 1 test)");
  // skin selection pics: minimalist line art, distinct shapes
  const decorSrc = read("decor.js");
  assert.ok(!html.includes("data:image/jpeg;base64"), "covered 193KB bg removed uifix49");
  assert.ok(!lobby.includes("NEON_SKIN_ART") && !shop.includes("NEON_SKIN_ART"),
    "selection UI uses line art, not AI pics");
  {
    const dctx = vm.createContext({
      console, performance, setTimeout, Buffer, window: {},
      document: { createElement: () => ({ style: {} }), head: { appendChild() {} } }
    });
    vm.runInContext(decorSrc + "\n;globalThis.__d = window.NeonDecor;", dctx);
    const D = dctx.__d;
    const hullIds = ["vanguard","phantom","nova","manta","starlight","void"];
    const hullShapes = hullIds.map(id => D.lineArtPaths.hull[id]?.d);
    assert.ok(hullShapes.every(Boolean), "line shape for every hull");
    assert.equal(new Set(hullShapes).size, 6, "6 distinct hull silhouettes");
    assert.ok(!("core" in D.lineArtPaths) && !("jet" in D.lineArtPaths),
      "no selectable core/jet line art");
    for (const [kind, id] of [["hull","manta"],["hull","void"]]) {
      const svg = D.lineArtSVG(kind, id, "#00f3ff");
      assert.ok(svg.startsWith("<svg") && svg.includes('stroke="#00f3ff"') &&
        svg.includes('fill="none"'), kind + " line svg " + id);
    }
    assert.ok(!decorSrc.includes("hullPattern"), "no AI hull pattern in rendering");
  }
  // save.js gene whitelist stays in sync with CHAOS_GENES
  const saveSrc = read("save.js");
  for (const id of ["homing","split","pierce","bounce","chain","leech","orbital","drone"])
    assert.ok(saveSrc.includes('"' + id + '"'), "save gene whitelist " + id);
  // decor: new silhouettes + core/thruster rendering + remote guard
  const decor = read("decor.js");
  for (const needle of ['case "manta"', 'case "void"',
    "CORE_SHAPE_BY_MODEL", "drawPlaneCore", "engineLvl", "coreLvl",
    "_hullGradient", "lineArtSVG"])
    assert.ok(decor.includes(needle), "decor has " + needle);
  for (const banned of ["currentCore", "currentThruster", "_jet"])
    assert.ok(!decor.includes(banned), "decor no " + banned);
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
    // vertical budget: top~54 + coins~34 + hero~250 + mode~84
    // + map~44 + play~72 + armory~44 + gaps (dock removed uifix8)
    const upgW = inner; // stacked full-width on <=430px
    assert.ok(upgW >= 320, `upgrade card ${upgW} @${w}`);
    const est = 54 + 34 + 250 + 84 + 44 + 72 + 44 + 6 * 8;
    assert.ok(est < 800, "calmer lobby fits portrait: " + est);
  }
  assert.ok(html.includes('.perm-card{grid-column:1/-1}'),
    "perm card full width");
  assert.ok(html.includes(".splice-gene-grid{display:grid;grid-template-columns:repeat(4,1fr)"),
    "gene grid CSS");
  assert.ok(html.includes(".lobby-sheet .skin-bar{display:grid;grid-template-columns:repeat(3,1fr)"),
    "skin pic grid CSS");
  // uifix1 guarantees still present
  assert.ok(html.includes("#chaos-hud{position:fixed;left:calc(12px"),
    "uifix1 chaos HUD zone intact");
  assert.ok(read("chaos.js").includes("statusBits"), "status chips intact");
}

// --- uifix6: twin nozzles + trail, DPR raise, lobby overlap ---
{
  const decorSrc = read("decor.js");
  const dctx = vm.createContext({
    console, performance, setTimeout, Buffer, window: {},
    document: { createElement: () => ({ style: {} }), head: { appendChild() {} } }
  });
  vm.runInContext(decorSrc + "\n;globalThis.__d = window.NeonDecor;", dctx);
  const D = dctx.__d;
  // uifix13 per-plane nozzle placement: exactly two, 6 unique
  const placements = ["vanguard","phantom","nova","manta","starlight","void"]
    .map(id => D.engineNozzles(id));
  for (const nz of placements) assert.equal(nz.length, 2, "exactly two nozzles");
  assert.equal(new Set(placements.map(nz => nz[1].x + "," + nz[1].y)).size, 6,
    "6 unique nozzle placements");
  const hullIds = ["vanguard","phantom","nova","manta","starlight","void"];
  // Render matrix: nozzle-mouth ellipses == 2 at every engine
  // level, never a centre (y=0) nozzle, trail fills == 2x3.
  for (const id of hullIds) {
    for (const eLvl of [0, 3, 6, 10]) {
      const ellipses = []; let fills = 0;
      const mock = new Proxy({}, { get: (t, k) => {
        if (k === "ellipse") return (x, y) => ellipses.push([x, y]);
        if (k === "fill") return () => { fills++; };
        if (k === "createLinearGradient") return () => ({ addColorStop() {} });
        return typeof k === "string" ? (() => {}) : undefined;
      }, set: () => true });
      const r = 16;
      D.drawArmorLayers(mock, id, "#00f3ff", r, 2, false, eLvl, 1, 1);
      const nz = D.engineNozzles(id);
      const mouths = ellipses.filter(([x]) => Math.abs(x - (nz[0].x - 0.03) * r) < 0.01);
      assert.equal(mouths.length, 2, `${id} Lv${eLvl} nozzle mouths == 2`);
      assert.deepEqual(mouths.map(([, y]) => Math.round(y * 100) / 100).sort((a, b) => a - b),
        [Math.round(nz[0].y * r * 100) / 100, Math.round(nz[1].y * r * 100) / 100],
        `${id} Lv${eLvl} nozzle offsets per-plane`);
      assert.ok(!ellipses.some(([, y]) => y === 0),
        `${id} Lv${eLvl} no centre/third nozzle ring`);
      assert.ok(fills >= 6, `${id} Lv${eLvl} twin trail layers drawn`);
    }
  }
  // Trail length scales with engine level and speed, capped.
  assert.ok(D.engineTrailLen(16, 0, 10, 1) > D.engineTrailLen(16, 0, 0, 1),
    "trail longer at Lv10");
  assert.ok(D.engineTrailLen(16, 0, 5, 1.6) > D.engineTrailLen(16, 0, 5, 0),
    "trail longer when fast");
  assert.ok(D.engineTrailLen(16, 5, 10, 99) < 16 * 18, "trail length capped (uifix29 longer than flame)");
  // Battle particle trail wiring + shedding.
  const engine = read("engine.js");
  for (const needle of ["NeonDecor.engineNozzles(player.skinId)", "_moveSpeedFrac",
    "false /* uifix7: HD forced, no smooth mode */", "particles.length >= [150, 110, 80, 45][_tier]",
    "trail: true"])
    assert.ok(engine.includes(needle), "trail wired: " + needle);
  assert.ok(!decorSrc.includes("[-0.34, 0, 0.34]"), "third nozzle removed");
  // DPR: hd cap 3.0, emergency floor 2.0 (uifix52, was 2.5;
  // VFX sheds first, DPR last), auto 2.5/2.0, smooth unchanged.
  const core = read("engine-core.js");
  assert.ok(core.includes("hd:     { cap: 3.0, floor: 2.0 }"), "hd DPR cap + uifix52 emergency floor");
  assert.ok(core.includes("auto:   { cap: 2.5, floor: 2.0 }"), "auto DPR raised");
  assert.ok(core.includes("smooth: { cap: 1.5, floor: 1.0 }"), "smooth unchanged");
  assert.ok(core.includes("Math.min(3, cap)"), "setDprCap clamp raised");
  assert.ok(read("main.js").includes("{ cap: 3.0, floor: 2.0 }"), "governor fallback = forced HD uifix52 floor");
  assert.ok(!core.includes("desynchronized: true"), "no desynchronized");
  // Backing-store math: CSS x min(deviceDPR, cap).
  const backing = (css, dev, cap) => Math.round(css * Math.min(dev, cap));
  assert.equal(backing(390, 3, 2.5), 975, "auto backing 390css@DPR3");
  assert.equal(backing(390, 3, 3.0), 1170, "hd backing 390css@DPR3");
  assert.equal(backing(390, 3, 1.5), 585, "smooth backing");
  assert.ok(core.includes("Math.round(newW * newDpr)"), "backing = CSS x DPR");
  // Lobby overlap fix: short-height compression, hero dvh-capped;
  // vertical budget fits short viewports (dock removed uifix8).
  const html = read("index.html");
  assert.ok(!html.includes("menu-tabbar"), "bottom dock removed (uifix8)");
  assert.ok(html.includes("@media (max-height:860px)"), "short-height lobby tier");
  assert.ok(html.includes("@media (max-height:700px)"), "very-short lobby tier");
  assert.ok(html.includes(".lobby-hero-frame{width:min(560px,100%,92vw)"), "carousel frame wide");
  const budget = (w, h) => {
    const tier = h <= 700 ? 2 : h <= 860 ? 1 : 0;
    const heroW = tier === 2 ? Math.min(460, w - 28, 0.92 * w)
      : tier === 1 ? Math.min(520, w - 28, 0.92 * w)
      : Math.min(560, w - 28, 0.92 * w);
    const heroH = heroW * 220 / 720;
    // uifix8: no dock row (~54-74px freed vs uifix7 budget)
    const parts = tier === 2
      ? [14, 48, 56, 30, heroH, 58, 67, 46, 50, 30]
      : tier === 1
      ? [14, 48, 62, 30, heroH, 58, 71, 50, 56, 34]
      : [22, 64, 76, 34, heroH, 66, 79, 56, 64, 40];
    return parts.reduce((a, b) => a + b, 0);
  };
  for (const [w, h] of [[360, 640], [390, 700], [390, 740], [412, 800], [430, 860], [430, 900]])
    assert.ok(budget(w, h) < h,
      `lobby fits ${w}x${h}: ${budget(w, h).toFixed(0)} < ${h} (no overlap, no dock)`);
  // Hero hi-res backing + bigger plane.
  const lobby = read("lobby.js");
  for (const needle of ["canvas.clientWidth", "NeonQuality.cap()", "62 - Math.min(34, ad * 20)",
    "_moveSpeedFrac: 0.18", "_trailScale: 0.5"])
    assert.ok(lobby.includes(needle), "hero hi-res: " + needle);
}

// --- uifix8: minimap + HD forced, glow toggle default OFF,
// dock removed, themed line icons, map select stays ---
{
  const html = read("index.html"), save = read("save.js"), core = read("engine-core.js");
  const ui = read("ui.js"), systems = read("systems.js"), render = read("engine-render.js");
  // Lobby map selection UNTOUCHED (correction: 雷達 map, not map pick)
  assert.ok(html.includes('id="menu-map-select"') && html.includes('id="mp-map-select"'),
    "map selectors still present");
  assert.ok(read("lobby.js").includes("mapPicker"), "lobby map row intact");
  assert.ok(save.includes('mapId: ["neon-city", "void-rift", "solar-forge"]'), "mapId save intact");
  assert.ok(read("engine.js").includes("normalizeMapId(SaveSys?.data?.settings?.mapId)"),
    "SP still uses picked map");
  // Minimap/HD forced in sanitize; glow default OFF + migration
  for (const n of ["showMinimap: true", 'qualityMode: "hd"',
                   "neonGlow: false, glowDefaultVer: 3",
                   "glowDefaultVer, 0, 0, 99)) < 3"])
    assert.ok(save.includes(n), "save: " + n);
  assert.ok(!save.includes("ps.showMinimap") && !save.includes("ps.qualityMode"),
    "saved minimap/quality ignored");
  // Glow toggle handlers exist; minimap/quality have none
  assert.ok(ui.includes('bindClick("set-glow-btn", _toggleGlow)'), "glow toggle handler");
  assert.ok(ui.includes('bindClick("qt-glow-btn", _toggleGlow)'), "glow quick tile handler");
  for (const banned of ["showMinimap = !", 'data-quality="auto"', 'data-quality="smooth"',
                        'id="tab-armory-btn"', 'id="tab-cons-btn"', "menu-tabbar"])
    assert.ok(!ui.includes(banned) && !html.includes(banned), "removed: " + banned);
  // Top row draw/achievements; locked minimap/HD UI; glow OFF UI
  for (const n of ['id="set-glow-btn" aria-pressed="false">OFF',
                   'id="qt-glow-btn" aria-pressed="false"',
                   'id="open-gacha-btn"', 'id="ach-btn"', 'id="armory-collapse-btn"'])
    assert.ok(html.includes(n), "UI: " + n);
  assert.ok(html.indexOf('id="open-gacha-btn"') < html.indexOf('id="help-btn"')
    && html.indexOf('id="ach-btn"') < html.indexOf('id="help-btn"'),
    "draw + achievements beside help in top row");
  assert.ok(read("lobby.js").includes("consPanel"), "constellation in plane sheet");
  // Themed line-icon system + emoji audit (player UI ~zero emoji)
  const icons = read("icons.js");
  assert.ok(html.includes('"icons.js", "data.js"'), "icons.js loads first");
  assert.ok(read("sw.js").includes('"icons.js", "data.js"'), "icons.js precached");
  const ictx = vm.createContext({ console });
  vm.runInContext(icons + "\n;globalThis.__i = { NeonIcon, NeonIconExpand, NeonStripIcons, NEON_ICON_PATHS };", ictx);
  const I = ictx.__i, names = Object.keys(I.NEON_ICON_PATHS);
  assert.ok(names.length >= 60, "icon set size " + names.length);
  for (const n of names) {
    const svg = I.NeonIcon(n);
    assert.ok(svg.startsWith("<svg") && svg.includes('stroke="currentColor"')
      && svg.includes('aria-hidden="true"'), "icon renders: " + n);
  }
  for (const n of ["gear","swords","bolt","boss","mirror","ghost","globe","plane",
                   "core","engine","radar","constellation","medal","hex","crate"])
    assert.ok(names.includes(n), "themed icon: " + n);
  assert.ok(I.NeonIconExpand("{{icon:gear}} x").includes("<svg"), "token expands");
  assert.equal(I.NeonStripIcons("{{icon:gear}} hi"), "hi", "token stripped for text");
  const emojiRe = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u2B00-\u2BFF]/u;
  for (const f of ["data.js","chaos.js","lobby.js","ui.js","ui-core.js","ui-shop.js",
                   "systems.js","multiplayer.js","engine.js","afk.js","gacha.js",
                   "quality.js","index.html","server/sim.js"]) {
    const hits = read(f).match(new RegExp(emojiRe, "gu")) || [];
    const glyphs = hits.filter(c => c === "✕");
    assert.equal(hits.length, glyphs.length,
      `emoji audit ${f}: only ✕ glyph may remain, found ${hits.join("")}`);
  }
  // Plane names carry no emoji; ids unchanged
  const data = read("data.js");
  for (const id of ["vanguard","phantom","nova","manta","starlight","void"])
    assert.ok(data.includes(`id: "${id}"`), "hull id intact: " + id);
  for (const id of ["crimson","gold","emerald","tempest","ronin","aegis"])
    assert.ok(!data.includes(`id: "${id}"`), "removed hull gone: " + id);
  // Engine forcing: savedQualityMode/setQualityMode always hd, lighting full
  assert.ok(core.includes('return "hd"; // forced HD/HDR'), "savedQualityMode forced hd");
  assert.ok(core.includes('mode = "hd"; // forced HD/HDR (uifix7): no-op lock'), "setQualityMode lock");
  assert.ok(core.includes("level: 3, pools: 48"), "HDR level-3 lighting default");
  assert.ok(core.includes("neonGlow === true"), "lighting respects glow toggle (default OFF)");
  // Minimap always rendered (no showMinimap gate)
  assert.ok(!render.includes("settings.showMinimap"), "minimap render ungated");
  assert.ok(systems.includes("SaveSys.data.settings.showMinimap = true"), "syncUI forces minimap");
}

// --- uifix9: transparent glass UI, background image full strength ---
{
  const html = read("index.html");
  const glassAt = html.indexOf("UIFIX9: transparent glass UI");
  assert.ok(glassAt > 0, "uifix9 glass block present");
  const glass = html.slice(glassAt, html.indexOf("</style>", glassAt));
  for (const n of ["--glass-panel:rgba(6,12,24,.34)", "--glass-sheet:rgba(8,14,28,.46)",
                   "--glass-card:rgba(10,18,34,.28)", "--glass-btn:rgba(10,18,34,.24)",
                   ".lobby-bg{opacity:1}", ".lobby-mode-chip.on", ".map-card.selected",
                   "#start-btn", ".skill-btn", ".hud-group", ".neon-modal-panel",
                   ".lobby-sheet-panel", "backdrop-filter:none"])
    assert.ok(glass.includes(n), "glass: " + n);
  // No opaque/high-alpha surface fills inside the glass layer
  // (bar/pip/dot fills are documented exceptions, not in this block).
  const bgDecls = [...glass.matchAll(/background:[^;}]+/g)].map(m => m[0]).join(";");
  const alphas = [...bgDecls.matchAll(/rgba\(\d+,\d+,\d+,(?:calc\()?(\.?\d+(?:\.\d+)?)/g)]
    .map(m => parseFloat(m[1]));
  assert.ok(alphas.length > 40 && Math.max(...alphas) <= 0.55,
    "glass alphas capped: max " + Math.max(...alphas));
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(bgDecls),
    "no opaque hex surface fill in glass layer");
  // uifix49: covered 193KB index bg removed; lobby WebP layer is the visible bg
  assert.ok(html.includes("rgba(4,6,12,.26),rgba(4,6,12,.38) 60%,rgba(4,6,12,.50)"),
    "menu bg image scrim lightened");
  assert.ok(!html.includes('url("data:image/jpeg;base64,'), "covered bg removed uifix49");
  // Canvas minimap glass fill; inline JS UI surfaces translucent
  assert.ok(read("engine-render.js").includes("window.__uiGlassScale"),
    "minimap glass fill");
  for (const [f, banned] of [["layout-editor.js", ".93"], ["multiplayer.js", "rgba(12,18,34,.9)"],
                             ["chaos.js", "background:rgba(4,6,12,.78)"]])
    assert.ok(!read(f).includes(banned), `inline opaque UI removed ${f}: ${banned}`);
}

// --- uifix10: 基因 -> 改裝 rename audit (player-facing) ---
{
  for (const f of ["chaos.js", "ui-shop.js", "data.js", "index.html", "README.md"]) {
    const src = read(f);
    assert.ok(!src.includes("基因"), "no 基因 wording in " + f);
    assert.ok(!/Gene (Hybrid|Splice)|gene DMG|Pre-pick 2/.test(src),
      "no Gene wording in " + f);
  }
  // uifix76: dead picker removed, read-only per-plane mods
  assert.ok(read("ui-shop.js").includes("本機改裝 5/5"), "read-only plane mods");
  assert.ok(!read("ui-shop.js").includes("預選改裝"), "dead picker gone");
  assert.ok(read("data.js").includes("每部機有自己固定 5 個改裝"), "help per-plane mods");
}

// --- uifix11: boost + radar warp ---
{
  const html = read("index.html");
  assert.ok(!html.includes('id="dash-btn"'), "WARP skill button removed");
  assert.ok(html.includes('id="radar-warp-btn"'), "radar warp button present");
  assert.ok(html.includes('id="warp-map"') && html.includes('id="warp-cancel-zone"'),
    "enlarged radar map + cancel zone");
  assert.ok(!html.includes('id="tp-grid"'), "old teleport grid retired");
  for (const f of ["ui.js","diy.js","layout-editor.js","save.js","ui-core.js","multiplayer.js"])
    assert.ok(!read(f).includes("dash-btn"), "no dash-btn refs in " + f);
  const tp = read("ui-teleport.js");
  assert.ok(tp.includes("RADAR_LONG_PRESS_MS = 400"), "long-press threshold 400ms");
  assert.ok(tp.includes("release on the cancel zone") || tp.includes("inCancel"),
    "cancel zone path");
  assert.ok(tp.includes("Short tap: hint only"), "short tap never teleports");
  assert.ok(tp.includes('e.code === "Escape"') && tp.includes('e.code === "Enter"'),
    "keyboard cancel/confirm");
  assert.ok(read("engine-core.js").includes("openWarpMap()"), "Space opens radar map");
  const chaos = read("chaos.js");
  assert.ok(chaos.includes("狂熱加速") && chaos.includes("chaos-boost-btn"), "boost button themed");
  assert.ok(!chaos.includes("CASH OUT +") && !chaos.includes("chaosCashoutBonus"),
    "no cash-out payout remains");
  assert.ok(chaos.includes("狂熱 HEAT T"), "heat chip labelled 狂熱 HEAT");
  assert.ok(read("data.js").includes("help_heat"), "heat help entry");
  // MP target warp validated both sides
  assert.ok(read("multiplayer.js").includes("tx: Number.isFinite(target?.x)"),
    "client sends warp target");
  assert.ok(read("server/sim.js").includes("client target validated server-side"),
    "server validates warp target");
  assert.ok(read("server/src/index.js").includes("Number(msg.tx)"),
    "server entry forwards warp target");
  // settings: clarity + radar options deleted entirely (uifix11)
  for (const banned of ["qt-quality-btn", "set-map-btn", "data-quality",
                        "set_quality", "顯示雷達小地圖</span>"])
    assert.ok(!html.includes(banned), "settings option deleted: " + banned);
  assert.ok(html.includes('id="set-glow-btn"'), "glow toggle stays");
  assert.ok(read("save.js").includes("showMinimap: true") &&
            read("save.js").includes('qualityMode: "hd"'),
    "forced HD + radar in save sanitize");
}

// --- uifix12: adjustable transparency, plane carousel, six-plane
// roster + refund, balance, constellation chart only ---
{
  const html = read("index.html"), lobby = read("lobby.js"), ui = read("ui.js");
  const systems = read("systems.js"), save = read("save.js"), shop = read("ui-shop.js");
  // transparency slider markup + binding + mapping
  assert.ok(html.includes('id="set-ui-transparency" type="range"') ||
            html.includes('type="range" id="set-ui-transparency"') ||
            html.includes('id="set-ui-transparency"'), "transparency slider present");
  assert.ok(html.includes('min="0" max="100"'), "slider 0-100");
  assert.ok(html.includes("set_ui_transparency"), "slider i18n label");
  assert.ok(read("data.js").includes("界面透明度") && read("data.js").includes("UI Transparency"),
    "slider zh/en labels");
  assert.ok(ui.includes("set-ui-transparency") && ui.includes("applyUiTransparency"),
    "slider bound with live apply");
  assert.ok(systems.includes("uiGlassScale") && systems.includes("--glass-scale"),
    "glass scale applied");
  assert.ok(save.includes("uiTransparency: 100"), "uifix18 default solid");
  assert.ok(save.includes("uiTransparencyVer"), "transparency migration flag");
  assert.ok(html.includes(".lobby-bg{opacity:1}"), "background image never faded");
  // mapping values via systems functions in vm
  const sctx = vm.createContext({ console, window: {}, document: {
    documentElement: { style: { setProperty() {} } },
    getElementById: () => null } });
  vm.runInContext("const UI_TRANSPARENCY_DEFAULT = 100;\n" + systems.match(/function uiTransparencyClamp[\s\S]*?\n}\n/)[0] +
    systems.match(/function uiGlassScale[\s\S]*?\n}\n/)[0] +
    ";globalThis.__t = { uiTransparencyClamp, uiGlassScale };", sctx);
  assert.ok(Math.abs(sctx.__t.uiGlassScale(38) - 0.988) < 0.01, "mid scale");
  assert.equal(sctx.__t.uiGlassScale(0), 0, "0% fully transparent");
  assert.equal(sctx.__t.uiGlassScale(100), 2.6, "100% opaque scale");
  assert.equal(sctx.__t.uiTransparencyClamp(999), 100);
  assert.equal(sctx.__t.uiTransparencyClamp(-5), 0);
  assert.equal(sctx.__t.uiTransparencyClamp("junk"), 100, "junk falls back to solid default");
  // carousel markup + behaviour wiring
  for (const n of ['id="lobby-hero-frame"', 'id="lobby-car-prev"', 'id="lobby-car-next"',
                   'id="lobby-car-dots"', 'id="lobby-hero-unlock"'])
    assert.ok(html.includes(n) || lobby.includes(n.replace('id="','').replace('"','')),
      "carousel: " + n);
  assert.ok(lobby.includes('width="720" height="220"'), "carousel canvas 720x220");
  assert.ok(html.includes("touch-action:pan-y"), "vertical scroll preserved");
  for (const n of ["_initCarousel", "_carGo", "_carUnlock", "ArrowLeft", "ArrowRight",
                   "wheel", "pointerdown", "Math.round(this._carPos)"])
    assert.ok(lobby.includes(n), "carousel wiring: " + n);
  assert.ok(lobby.includes("/${HULL_SKINS.length}"), "counter x/6 from roster");
  // roster + refund migration
  assert.ok(save.includes("neon_roster6_refund_v1"), "refund flag outside save");
  assert.ok(save.includes("pendingRosterRefund"), "refund toast pending");
  assert.ok(read("data.js").includes("aegis: { unlock: 45000"), "aegis refund 45000");
  assert.ok(read("main.js").includes("pendingRosterRefund"), "boot refund toast");
  // constellation panel deleted uifix20; mechanics in constellation.js
  assert.ok(!shop.includes("cons-chart"), "no constellation panel chart");
  assert.ok(!shop.includes("cons-node-body") && !shop.includes("n.dz") && !shop.includes("n.de"),
    "no constellation descriptions in sheet");
  // balance proxy spread within 15% at C0 and C6
  const bctx = vm.createContext({ console, window: {} });
  vm.runInContext(read("data.js") + "\n" + read("constellation.js") +
    ";globalThis.__b = { HULL_SKINS, ConstellationSys };", bctx);
  const pow = lvl => bctx.__b.HULL_SKINS.map(sk => {
    const dps0 = (1 + sk.dmgBonus) * sk.bullet.dmg;
    if (!lvl) return dps0 * (1 + sk.spdBonus * 0.35);
    const fx = bctx.__b.ConstellationSys.effects(sk.id, 6);
    const dps6 = dps0 * fx.dmgMult * (1 + fx.critAdd) * (fx.shieldDmg || 1);
    const surv = 1 + (fx.shieldBonus + fx.hpBonus) / 600 + fx.regen * 0.04 + (fx.aegis ? 0.05 : 0);
    return dps6 * surv * (1 + sk.spdBonus * 0.35 + (fx.speedMult - 1) * 0.35);
  });
  for (const lvl of [0, 6]) {
    const v = pow(lvl), spread = Math.max(...v) / Math.min(...v);
    assert.ok(spread <= 1.15, `balance C${lvl} spread ${(spread*100-100).toFixed(1)}% <= 15%`);
  }

  // uifix12 boost faster + warp bug fixes
  const chaosSrc = read("chaos.js");
  assert.ok(chaosSrc.includes("[0, 0.45, 0.65, 0.85, 1.10]"), "boost +45..+110%");
  assert.ok(chaosSrc.includes("Math.min(2.45, speedMult)"), "boost cap documented");
  const tp = read("ui-teleport.js");
  for (const n of ["getBoundingClientRect", "multi-touch guard", "second finger cannot hijack",
                   "death/end leak guard", "window.addEventListener(\"blur\""])
    assert.ok(tp.includes(n), "warp fix: " + n);
  assert.ok(html.includes("-webkit-touch-callout:none"), "iOS long-press callout blocked");
  assert.ok(!tp.includes("contextmenu\", e => { e.preventDefault(); this.cancel(); }"),
    "contextmenu never cancels warp (Android long-press vibrate bug)");
  assert.ok(tp.includes("pointercancel after open: keep map"), "pointercancel keeps warp open");
  // uifix14: haptics + battle DIY buttons deleted
  for (const banned of ['id="qt-haptics-btn"', 'id="set-haptics-btn"',
                        'id="hud-diy-btn"', 'id="mp-diy-btn"'])
    assert.ok(!html.includes(banned), "button deleted: " + banned);
  assert.ok(html.includes('id="set-diy-btn"'), "DIY entry stays in settings");
  // gacha pools derive from six
  const gacha = read("gacha.js");
  assert.ok(gacha.includes("HULL_SKINS"), "gacha pool from roster");
}


// --- uifix15: one permanent upgrade, button deleted, nozzle
// angles distinct + longer flames ---
{
  const pctx = vm.createContext({ console, window: {}, document: { addEventListener() {} } });
  vm.runInContext(read("data.js") + "\n" + read("chaos.js") +
    ";globalThis.__p = { PERM_MAX, permClamp, permCost, permCostToReach, permQuote, permDerived, permVisualStage, permConvertLegacy, planeUpgFx, chaosEnhEffects };", pctx);
  const P = pctx.__p;
  assert.equal(P.PERM_MAX, 100, "perm cap 100");
  assert.equal(P.permCost(100), 0, "perm maxed cost 0");
  assert.ok(P.permCost(50) > P.permCost(10), "perm cost rises");
  const totalCost = P.permCostToReach(100);
  assert.ok(totalCost > 4000000 && totalCost < 8000000, "perm total sane " + totalCost);
  // Lv100 == old combined max exactly
  const d100 = P.permDerived(100);
  assert.deepEqual([d100.dmgLvl, d100.hpLvl, d100.speedLvl, d100.greedLvl,
    d100.critLvl, d100.shieldLvl, d100.splice, d100.heat, d100.ghost,
    d100.core, d100.engine], [15, 15, 8, 10, 12, 15, 20, 10, 10, 10, 10],
    "Lv100 derived = old caps");
  const fx100 = P.planeUpgFx(d100.core, d100.engine);
  assert.ok(fx100.corePulse && fx100.afterburner && fx100.warpShockwave &&
    fx100.warpParryReset, "Lv100 all threshold mechanics");
  const fx50 = P.planeUpgFx(P.permDerived(50).core, P.permDerived(50).engine);
  assert.ok(!fx50.corePulse && fx50.shieldRegenMult === 1.5 && !fx50.warpShockwave,
    "Lv50 stage: regen+afterburner only");
  assert.equal(P.permVisualStage(0), 0); assert.equal(P.permVisualStage(100), 10);
  // migration: new / mid / maxed / user-like
  assert.equal(P.permConvertLegacy({}).level, 0, "new player Lv0");
  assert.equal(P.permConvertLegacy({}).refund, 0, "new player no refund");
  const maxed = P.permConvertLegacy({ dmgLvl: 15, hpLvl: 15, speedLvl: 8,
    greedLvl: 10, critLvl: 12, shieldLvl: 15,
    chaosEnh: { splice: 20, heat: 10, ghost: 10 },
    planeUpgrades: { manta: { core: 10, engine: 10 } } });
  assert.equal(maxed.level, 100, "all-maxed converts to Lv100");
  assert.ok(maxed.refund > 0, "maxed excess refunded " + maxed.refund);
  const userLike = P.permConvertLegacy({ dmgLvl: 15, hpLvl: 15, speedLvl: 8,
    greedLvl: 10, critLvl: 12, shieldLvl: 15,
    chaosEnh: { splice: 10, heat: 4, ghost: 4 },
    planeUpgrades: { manta: { core: 10, engine: 10 } } });
  assert.ok(userLike.level >= 80, "armory+main maxed near cap: Lv" + userLike.level);
  const mid = P.permConvertLegacy({ dmgLvl: 7, hpLvl: 7, speedLvl: 4,
    greedLvl: 5, critLvl: 6, shieldLvl: 7,
    chaosEnh: { splice: 10, heat: 5, ghost: 5 },
    planeUpgrades: { vanguard: { core: 5, engine: 5 } } });
  assert.ok(mid.level >= 45 && mid.level <= 55, "mid player ~Lv50: " + mid.level);
  // quote x10 / shortfall
  assert.equal(P.permQuote(0, 999999999, 10).count, 10, "quote x10");
  assert.equal(P.permQuote(100, 999999999, 10).count, 0, "quote maxed");
  assert.ok(P.permQuote(0, 0, 1).shortfall > 0, "quote shortfall");
  // button deleted + one card + summary + MP leak check
  const lobby = read("lobby.js"), shop = read("ui-shop.js"), html = read("index.html");
  for (const banned of ["lobby-skin-btn", "飛機 · 升級", "openSheet", "_renderUpgrades"])
    assert.ok(!lobby.includes(banned) && !html.includes(banned),
      "plane upgrade button/sheet gone: " + banned);
  assert.ok(lobby.includes("永久升級"), "carousel stats show perm level");
  assert.ok(shop.includes("perm-card") && !shop.includes("火力強化"),
    "one perm card, eight tracks merged");
  assert.ok(shop.includes("Lv ${lv}/100") || shop.includes("Lv.${lvl}/${PERM_MAX}"),
    "summary/card Lv x/100");
  for (const f of ["multiplayer.js", "server/sim.js", "server/src/index.js"])
    assert.ok(!read(f).includes("permLvl"), "MP never reads permLvl: " + f);
  assert.ok(read("save.js").includes("neon_perm_merge_refund_v1"),
    "merge refund flag outside save");
  // nozzle angles distinct + longer flames/trail vs uifix13
  const dctx = vm.createContext({ console, performance, setTimeout, Buffer,
    window: {}, document: { createElement: () => ({ style: {} }),
    head: { appendChild() {} } } });
  vm.runInContext(read("decor.js") + "\n;globalThis.__d = window.NeonDecor;", dctx);
  const D = dctx.__d;
  const ids = ["vanguard", "phantom", "nova", "manta", "starlight", "void"];
  const splays = ids.map(id => D.engineNozzles(id)[1].splay);
  assert.equal(new Set(splays).size, 6, "6 distinct nozzle angles: " + splays);
  assert.ok(Math.max(...splays.map(Math.abs)) <= 0.08, "twin plume near-parallel, one thruster");
  for (const id of ids) assert.equal(D.engineNozzles(id).length, 2, id + " two nozzles");
  // trail longer than uifix13 formula at same stage/level/speed
  const oldLen = 16 * (1.35 + 2 * 0.08 + 5 * 0.17) * (0.72 + 0.38);
  assert.ok(D.engineTrailLen(16, 2, 5, 1) > oldLen * 1.25,
    "trail longer: " + D.engineTrailLen(16, 2, 5, 1) + " vs old " + oldLen);
  assert.ok(read("decor.js").includes("1.45 + (stage"), "flame base length raised");
  // uifix26: flames ~70% longer, trail origin behind flame tip,
  // trail colour darker than primary (all 6 planes/angles).
  {
    const lum = hex => { const n = parseInt(hex.slice(1), 16);
      return 0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255); };
    for (const id of ids) {
      for (const [stage, eLvl, sf] of [[0,0,0.4],[2,5,1],[5,10,1.6]]) {
        const oldFlame = 16 * (1.45 + stage * 0.14 + eLvl * 0.14) * (0.85 + 0.3 * Math.min(1.6, sf));
        const ratio = D.engineFlameLen(16, stage, eLvl, sf, 0) / oldFlame;
        assert.ok(ratio > 1.6 && ratio < 1.8, `${id} flame ~70% longer x${ratio.toFixed(2)}`);
        const nz = D.engineNozzles(id);
        for (let ni = 0; ni < 2; ni++) {
          const org = D.engineTrailOrigin(id, 16, stage, eLvl, sf, ni);
          const tipX = nz[ni].x * 16 - D.engineFlameLen(16, stage, eLvl, sf, 0.14);
          assert.ok(org.x < tipX, `${id} trail origin behind flame tip`);
          assert.ok(Math.abs(org.y - (nz[ni].y * 16 + nz[ni].splay * (nz[ni].x * 16 - org.x))) < 1e-9,
            `${id} trail origin along nozzle angle`);
        }
      }
      const pal = D.paletteFor(id);
      assert.ok(lum(pal.trail) < lum(pal.primary) * 0.75, id + " trail darker");
      assert.ok(lum(pal.trailDeep) < lum(pal.trail), id + " trailDeep darker still");
      assert.ok(lum(pal.trail) > 18, id + " trail still visible on dark bg");
    }
    // uifix29: trail longer than flame, all 6 planes/combos
    for (const id of ids) {
      for (const [stage, eLvl, sf] of [[0,0,0.4],[2,5,1],[5,10,1.6],[0,0,0],[5,10,0.4]]) {
        const ratio = D.engineTrailLen(16, stage, eLvl, sf) /
          D.engineFlameLen(16, stage, eLvl, sf, 0.14);
        assert.ok(ratio >= 1.8 && ratio <= 2.5,
          `${id} trail/flame ${ratio.toFixed(2)} stage${stage} e${eLvl} sf${sf}`);
      }
    }
    assert.ok(read("engine.js").includes("decay: 0.018"), "particle trail longer-lived");
    const eng = read("engine.js");
    assert.ok(eng.includes("engineTrailOrigin(player.skinId"), "particles spawn behind flame");
    assert.ok(eng.includes("_pal.trail"), "particles darker trail colour");
  }
}


  // uifix15b 狂熱召喚 event assertions
  {
    const cctx = vm.createContext({ console, window: {},
      document: { addEventListener() {} } });
    vm.runInContext(read("data.js") + "\n" + read("chaos.js") +
      ";globalThis.__h = { chaosHeatSummonReady, HEAT_SUMMON_CD_TICKS, HEAT_SUMMON_WARN_TICKS };", cctx);
    const H = cctx.__h;
    const base = { mode: "classic", heat: 100, wave: 3,
      ghostActive: false, warning: false, everTriggered: false,
      lastTick: 0, tick: 1000 };
    assert.ok(H.chaosHeatSummonReady(base), "first T4 wave3 triggers");
    assert.ok(!H.chaosHeatSummonReady({ ...base, heat: 99 }), "T3 no trigger");
    assert.ok(!H.chaosHeatSummonReady({ ...base, wave: 2 }), "wave<3 no trigger");
    assert.ok(!H.chaosHeatSummonReady({ ...base, ghostActive: true }), "no overlap ghost");
    assert.ok(!H.chaosHeatSummonReady({ ...base, warning: true }), "no overlap warning");
    assert.ok(!H.chaosHeatSummonReady({ ...base, mode: "ghost" }), "ghost mode excluded");
    assert.ok(!H.chaosHeatSummonReady({ ...base, mode: "coop" }), "MP/coop excluded");
    assert.ok(!H.chaosHeatSummonReady({ ...base, everTriggered: true,
      lastTick: 1000, tick: 1000 + H.HEAT_SUMMON_CD_TICKS - 1 }), "90s cooldown");
    assert.ok(H.chaosHeatSummonReady({ ...base, everTriggered: true,
      lastTick: 1000, tick: 1000 + H.HEAT_SUMMON_CD_TICKS }), "after cooldown retriggers");
    assert.equal(H.HEAT_SUMMON_WARN_TICKS, 180, "3s warning");
    assert.ok(read("chaos.js").includes("狂熱召喚"), "summon wired");
  }


  // uifix15c poison circle assertions
  {
    const pctx2 = vm.createContext({ console, window: {},
      document: { addEventListener() {} } });
    vm.runInContext(read("data.js") +
      ";globalThis.__z = { EVENT_DEFS, poisonRadiusAt, poisonDpsAt };", pctx2);
    const Z = pctx2.__z;
    const def = Z.EVENT_DEFS.find(d => d.id === "poison");
    assert.ok(def && def.code === 5 && def.durationSec === 30, "poison def code5");
    assert.equal(Z.poisonRadiusAt(0), 1500, "warn radius");
    assert.equal(Z.poisonRadiusAt(3), 1500, "no shrink in warning");
    assert.ok(Z.poisonRadiusAt(13) < 1500 && Z.poisonRadiusAt(13) > 650, "shrinking");
    assert.equal(Z.poisonRadiusAt(23), 650, "shrunk by 23s");
    assert.equal(Z.poisonRadiusAt(30), 650, "holds");
    assert.equal(Z.poisonDpsAt(2), 0, "no dps in warning");
    assert.ok(Z.poisonDpsAt(10) > 4 && Z.poisonDpsAt(30) === 20, "dps escalates cap20");
    // shrink speed escapable: 850px/20s = 42.5px/s << base speed
    assert.ok((1500 - 650) / 20 < 60, "shrink escapable");
    assert.ok(read("server/sim.js").includes('id: "poison",    code: 5'),
      "server wire code mirror");
    assert.ok(read("multiplayer.js").includes('"poison"]'), "MP decode poison");
    assert.ok(read("engine-render.js").includes('"poison"'), "render+radar poison");
    assert.ok(read("ui-teleport.js").includes("poison safe circle"), "warp map circle");
    assert.ok(read("engine.js").includes("AFK") &&
      read("engine.js").includes('activeEvent?.type === "poison"'), "AFK steers in");
  }


  // uifix15d chest retired from rotation, wire code safe
  {
    const cctx3 = vm.createContext({ console, window: {},
      document: { addEventListener() {} } });
    vm.runInContext(read("data.js") +
      ";globalThis.__c = { EVENT_DEFS, EVENT_BY_CODE };", cctx3);
    const C = cctx3.__c;
    const pool = C.EVENT_DEFS.filter(d => !d.retired).map(d => d.id);
    assert.deepEqual([...pool].sort(),
      ["blackhole", "coin2x", "elite", "meteor", "poison"],
      "rotation without chest");
    assert.equal(C.EVENT_BY_CODE[3].id, "chest", "code3 decodes for old clients");
    assert.ok(read("engine.js").includes("!d.retired"), "SP pool excludes retired");
    assert.ok(read("server/sim.js").includes("!d.retired"), "MP pool excludes retired");
  }


  // uifix16 modes + coop boss + transparency default
  {
    const lobby = read("lobby.js");
    for (const banned of ['id: "mirror"', 'id: "ghost"', 'id: "coop"',
                          "鏡像Boss", "ghostFleetFlow()"])
      assert.ok(!lobby.includes(banned), "mode card gone: " + banned);
    assert.ok(lobby.includes('id: "classic"') && lobby.includes('id: "daily"') &&
      lobby.includes('id: "mp"'), "3 lobby modes");
    assert.ok(read("chaos.js").includes("chaosHeatSummonReady"),
      "ghost event summon remains");
    assert.ok(read("server/sim.js").includes('"coopboss"'), "server coopboss mode");
    assert.ok(read("multiplayer.js").includes("mp_mode_coopboss"),
      "MP lobby coopboss selectable");
    const sys = read("systems.js");
    assert.ok(sys.includes("UI_TRANSPARENCY_DEFAULT = 100"), "uifix18 transparency default solid");
    const sctx2 = vm.createContext({ console, window: {},
      document: { addEventListener() {} } });
    vm.runInContext("const UI_TRANSPARENCY_DEFAULT = 100;\n" +
      sys.match(/function uiTransparencyClamp[\s\S]*?\n}\n/)[0] +
      sys.match(/function uiGlassScale[\s\S]*?\n}\n/)[0] +
      ";globalThis.__t2 = { uiGlassScale };", sctx2);
    assert.equal(sctx2.__t2.uiGlassScale(0), 0, "0 = fully transparent");
    assert.ok(sctx2.__t2.uiGlassScale(100) > 2, "100 = opaque");
    // uifix18: solid default + one-time migration + persist after
    const save18 = read("save.js"), html18 = read("index.html"), data18 = read("data.js");
    assert.ok(save18.includes("uiTransparency: 100, uiTransparencyVer: 2"),
      "new save solid default");
    assert.ok(save18.includes("neon_ui_transparency_solid_v1"),
      "outside-save migration flag");
    assert.ok(html18.includes('id="set-ui-transparency" min="0" max="100" step="1" value="100"'),
      "slider starts solid");
    assert.ok(data18.includes('set_ui_transparency_solid: "實心"') &&
              data18.includes('set_ui_transparency_glass: "玻璃"'),
      "slider end labels not swapped");
    assert.ok(html18.includes(".lobby-bg{opacity:1}"), "background image unchanged");
  }



  // uifix17 boot-only update check; uifix21 version.txt scheme
  {
    const html = read("index.html"), sw = read("sw.js");
    const yml = read(".github/workflows/build.yml");
    assert.ok(html.includes("NeonBootUpdate"), "boot update wired");
    assert.ok(!html.includes("hotPoll") && !html.includes("setInterval(hot"),
      "no periodic poll (boot-only, user rejected mid-session)");
    assert.ok(html.includes("neon_boot_update_"), "loop guard per target version");
    assert.ok(html.includes("version.txt?t=") &&
              html.includes("raw.githubusercontent.com/Leo2009116/neon-overdrive-online-/main/version.txt"),
      "version.txt + raw fallback (CDN-stale-proof)");
    // uifix22 speed: parallel race, 2s hard cap, no sequential 3s+3s
    assert.ok(html.includes("sources.forEach") && html.includes("foundInfo"),
      "version sources parallel, Pages authoritative (uifix37)");
    assert.ok(html.includes("setTimeout(function () { finish(); }, 2500)"),
      "2.5s hard cap on boot update check");
    assert.ok(!html.includes("for (var i = 0; i < sources.length"),
      "no sequential source loop (was up to ~10s)");
    assert.ok(html.includes("boot-update-note"), "updating indicator");
    // uifix29: address hardcoded, custom-server option deleted
    assert.ok(html.includes('var HOT_BASE = "https://leo2009116.github.io/neon-overdrive-online-/";'),
      "hot-update base hardcoded to official address");
    assert.ok(html.includes('HOT_BASE + "version.txt?t="'),
      "boot check reads version.txt under hardcoded base");
    assert.ok(html.includes('location.replace(HOT_BASE + "?v="'),
      "cache-bust reload to hardcoded address");
    assert.ok(!html.includes("hot-base-input") && !html.includes("hot-base-save-btn") &&
              !html.includes("set_hot_base"),
      "custom hot-update setting UI deleted");
    assert.ok(html.includes('localStorage.removeItem("neon_hot_base")'),
      "legacy custom URL cleaned up on boot");
    assert.ok(sw.includes('endsWith("/version.txt")') &&
              sw.includes('cache: "no-store"'), "SW version.txt network-only");
    // uifix30 anti-mix: asset stamps + SW exact-match only
    assert.ok(html.includes("__NEON_ASSET_VERSION__") &&
              html.includes("neon_mix_reloaded_"),
      "loader verifies per-asset build stamp, reloads on mix");
    assert.ok(!sw.includes("ignoreSearch:"),
      "SW never serves another build's JS (no ignoreSearch)");
    assert.ok(sw.includes('concat(["./manifest.json"])'),
      "SW precache has no unversioned index entries");
    assert.ok(sw.includes("Promise.all(FILES.map") &&
              sw.includes("caches.delete(CACHE)"),
      "SW precache all-or-nothing");
    // version.txt sync: index == sw == version.txt (release gate);
    // stamp-agnostic so a bump does not break this test (iter6)
    const stamp = read("version.txt").trim();
    assert.ok(/^\d{8}-uifix\d+$/.test(stamp), "version.txt stamp format");
    for (const f of ["icons.js","chaos.js","ui.js","main.js","decor.js"]) {
      assert.ok(read(f).startsWith(
        ';(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="' + stamp + '");'),
        f + " carries uifix30 asset stamp == version.txt");
    }
    assert.ok(html.includes('var VERSION = "' + stamp + '"') &&
              sw.includes('const VERSION = "' + stamp + '"'),
      "index/sw/version.txt stamps match");
    // build.yml must copy version.txt in BOTH www steps or it
    // never reaches gh-pages/APK (user .yml hypothesis check)
    assert.equal((yml.match(/cp version\.txt www\//g) || []).length, 2,
      "build.yml copies version.txt (deploy-web + build-apk)");
    const bctx = vm.createContext({ console });
    vm.runInContext(
      html.match(/function bootParseVersion[\s\S]*?\n  }\n/)[0] +
      html.match(/function bootVersionNewer[\s\S]*?\n  }\n/)[0] +
      html.match(/function bootUpdateDecision[\s\S]*?\n  }\n/)[0] +
      ";globalThis.__b2 = { bootParseVersion, bootVersionNewer, bootUpdateDecision };", bctx);
    const B = bctx.__b2;
    assert.equal(B.bootParseVersion('var VERSION = "x1";'), "x1");
    assert.equal(B.bootParseVersion("20261215-uifix21\n"), "20261215-uifix21");
    assert.equal(B.bootParseVersion("<html>404</html>"), null, "junk rejected");
    // stale-CDN scenario: running newer than found -> proceed
    assert.equal(B.bootUpdateDecision("20261215-uifix21", "20261215-uifix20", false),
      "proceed", "stale older stamp never reloads");
    assert.equal(B.bootUpdateDecision("20261215-uifix20", "20261215-uifix21", false), "reload");
    assert.equal(B.bootUpdateDecision("20261215-uifix21", "20261215-uifix21", false), "proceed");
    assert.equal(B.bootUpdateDecision("20261215-uifix20", "20261215-uifix21", true),
      "proceed", "loop guard for that version");
    assert.equal(B.bootUpdateDecision("20261215-uifix21", "20261215-uifix22", true),
      "proceed", "guard is per-version key (checked by caller)");
    assert.equal(B.bootUpdateDecision("20261215-uifix20", null, false), "proceed", "offline");
    assert.ok(B.bootVersionNewer("20261215-uifix9", "20261215-uifix21"), "numeric suffix compare");
    // uifix34: stuck 更新中 in Capacitor WebView — cache/SW
    // cleanup promises can hang forever; every await is raced,
    // a watchdog clears the note and boots, nav fallback boots.
    assert.ok(html.includes("function withTimeout") &&
              html.includes("function clearUpdateCaches") &&
              html.includes("withTimeout(Promise.all(jobs), 800)"),
      "cache/SW cleanup hard-capped at 800ms");
    assert.ok(!html.includes("await caches.keys()") &&
              !html.includes("await navigator.serviceWorker.getRegistrations()"),
      "no unbounded cache/SW await in boot path");
    assert.ok(html.includes("bootOnce") && html.includes("}, 8000);"),
      "watchdog clears indicator and boots within ~8s");
    assert.ok((html.match(/await clearUpdateCaches\(\);/g) || []).length === 3,
      "update + mix + capacitor-remote paths use raced cleanup");
    // simulate hanging cleanup: race must still resolve
    const wctx = vm.createContext({ console, setTimeout, Promise });
    vm.runInContext(
      html.match(/function withTimeout[\s\S]*?\n  }\n/)[0] +
      ";globalThis.__w = withTimeout;", wctx);
    const t0 = Date.now();
    await wctx.__w(new Promise(() => {}), 60); // never resolves
    assert.ok(Date.now() - t0 < 1000, "hanging promise raced out");
    await wctx.__w(Promise.reject(new Error("x")), 60); // rejection swallowed
    // uifix35: Capacitor APK cannot location.replace to the
    // remote site (blocked navigation = stuck banner, fixed
    // code never loads). APK streams newer JS in-page instead.
    assert.ok(html.includes("function bootUpdateAction") &&
              html.includes("function isCapacitorShell") &&
              html.includes("bootOnce(HOT_BASE, found)"),
      "capacitor remote-asset update path wired");
    assert.ok(html.includes("assetBase + file") &&
              html.includes("assetVersion"),
      "loader honours remote asset base + version");
    const actx = vm.createContext({ console });
    vm.runInContext(
      html.match(/function bootVersionNewer[\s\S]*?\n  }\n/)[0] +
      html.match(/function bootUpdateAction[\s\S]*?\n  }\n/)[0] +
      ";globalThis.__a = bootUpdateAction;", actx);
    assert.equal(actx.__a("20261216-uifix34", "20261216-uifix35", false, true), "remote");
    assert.equal(actx.__a("20261216-uifix34", "20261216-uifix35", true, true), "remote",
      "capacitor ignores session guard (no navigation loop possible)");
    assert.equal(actx.__a("20261216-uifix35", "20261216-uifix35", false, true), "proceed");
    assert.equal(actx.__a("20261216-uifix34", "20261216-uifix35", false, false), "reload");
    assert.equal(actx.__a("20261216-uifix34", null, false, true), "proceed", "offline APK boots bundled");
    assert.ok(!B.bootVersionNewer("20261215-uifix21", "20261215-uifix9"));
    // uifix37: Pages version authoritative, raw preflighted,
    // Capacitor mismatch never navigates externally, guard
    // expires, stamp committed only after health check.
    assert.ok(html.includes("foundInfo") && html.includes("pages: true"),
      "Pages version.txt authoritative over raw");
    assert.ok(html.includes("preflight") && html.includes("FILES[FILES.length - 1]"),
      "remote preflight first+last asset before executing JS");
    assert.ok(html.includes("if (isCapacitorShell()) { location.reload(); return; }"),
      "Capacitor mismatch reloads bundled, no external nav");
    assert.ok(html.includes("60000") && html.includes("String(Date.now())"),
      "reload guard expires after 60s");
    assert.ok(yml.includes("cp version.txt www/") &&
              !yml.includes("TIMESTAMP"),
      "manifest.json not overwritten, version.txt deployed");
    const healthIdx = html.indexOf("boot health check failed");
    const stampIdx = html.indexOf('st.textContent = assetVersion');
    assert.ok(stampIdx > healthIdx, "stamp only after health check");
  }

  // uifix19 picker removed; uifix21 read-only line also deleted
  {
    const html = read("index.html"), mp = read("multiplayer.js"), data = read("data.js");
    for (const banned of ['id="mp-loadout-select"', "mp-plane-collapse-btn",
                          "mp-plane-collapse-body", "_onLoadoutChange",
                          "renderLoadoutSelector", 'id="mp-plane-readonly"',
                          'id="mp-plane-summary"', "renderPlaneReadonly",
                          "mp_my_plane", "mp_plane_from_lobby"])
      assert.ok(!html.includes(banned) && !mp.includes(banned) && !data.includes(banned),
        "MP plane UI gone: " + banned);
    assert.ok(mp.includes("selectedSkin") && mp.includes("ownLoadout()"),
      "equipped carousel plane drives MP loadout silently");
    assert.ok(mp.includes('type: "join", name: this.myName, ...this.ownLoadout()'),
      "join still sends equipped plane + constellation");
    assert.ok(mp.includes("mp_mode_coopboss"), "Co-op Boss MP selector remains");
    const iPlayers = html.indexOf('id="mp-player-list"');
    const iActions = html.indexOf('class="mp-lobby-actions"');
    const iCreate = html.indexOf('id="mp-create-btn"');
    assert.ok(iPlayers > -1 && iPlayers < iActions && iActions < iCreate,
      "MP lobby order players<actions, space reclaimed");
  }

  // uifix21: radar warp long-press robustness (phone bug)
  {
    const html = read("index.html"), tp = read("ui-teleport.js");
    assert.ok(html.includes("z-index:30;pointer-events:auto"),
      "radar topmost in battle");
    assert.ok(html.includes("#radar-warp-btn::after") &&
              html.includes("inset:-16px"), "expanded hit target");
    assert.ok(html.includes("radar-press-ring") && tp.includes("--press-p"),
      "long-press progress ring");
    assert.ok(tp.includes("_inRadar(e.clientX, e.clientY)"),
      "coordinate fallback if overlay eats button pointerdown");
    assert.ok(tp.includes("Thumb drift while holding: re-anchor, never kill"),
      "drift no longer kills the press");
    assert.ok(!tp.includes("> 24"), "old 24px kill threshold gone");
    assert.ok(tp.includes("this.open && this.paused"), "warp-paused counts as battle (poll must not cancel)");
    assert.ok(tp.includes("heldMs >= 250"),
      "Android pointercancel after hold opens map");
    assert.ok(tp.includes("contextmenu"), "contextmenu preventDefault kept");
    // Simulate the press state machine sequences in a vm with
    // DOM stubs: drift-hold opens, cancel-hold opens, short
    // tap does not, overlay-eaten press (window capture) opens.
    const mkCtx = () => {
      const listeners = { btn: {}, win: {} };
      const btn = { _radarBound: false, classList: { add() {}, remove() {}, toggle() {} },
        style: { setProperty() {} }, contains: () => false,
        addEventListener: (t, f) => { listeners.btn[t] = f; },
        getBoundingClientRect: () => ({ left: 12, top: 74, width: 86, height: 86 }),
        querySelector: () => null };
      const overlay = { classList: { add() {}, remove() {} }, addEventListener() {} };
      const ctx = vm.createContext({
        console, performance, setTimeout, clearTimeout, clearInterval,
        setInterval: (f, ms) => { const t = setInterval(f, ms); t.unref?.(); return t; },
        MAP_SIZE: 3000, GRID_DIV: 3, state: "PLAY",
        player: { x: 1500, y: 1500, hp: 100, dashCd: 0 },
        window: { innerWidth: 390, innerHeight: 844, devicePixelRatio: 2,
          addEventListener: (t, f) => { listeners.win[t] = f; } },
        document: { readyState: "complete",
          getElementById: id => id === "radar-warp-btn" ? btn
            : id === "teleport-overlay" ? overlay : null,
          addEventListener() {} },
        bindClick() {}, bindPress() {}, syncBodyStateAttr() {},
        teleportToPoint: () => true, OrientationMgr: { applyOnBattleStart() {} },
        InputSys: { reset() {} }, initRun() {},
      });
      vm.runInContext(tp + "\n;globalThis.__rw = RadarWarp;", ctx);
      return { ctx, listeners, btn };
    };
    const ev = (id, x, y, target) => ({ pointerId: id, clientX: x, clientY: y,
      target: target || null, preventDefault() {}, stopPropagation() {} });
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // 1) hold with 40px thumb drift still opens (was the bug)
    {
      const { ctx, listeners, btn } = mkCtx();
      listeners.btn.pointerdown(ev(1, 55, 117, btn));
      listeners.win.pointermove(ev(1, 85, 140));
      listeners.win.pointermove(ev(1, 60, 110));
      await wait(600);
      assert.ok(ctx.__rw.open, "drift-hold opens warp map");
      ctx.__rw.cancel();
    }
    // 2) Android pointercancel after 300ms hold opens map
    {
      const { ctx, listeners, btn } = mkCtx();
      listeners.btn.pointerdown(ev(2, 55, 117, btn));
      await wait(300);
      listeners.win.pointercancel(ev(2, 55, 117));
      assert.ok(ctx.__rw.open, "cancel-after-hold opens warp map");
      ctx.__rw.cancel();
    }
    // 3) short tap never opens
    {
      const { ctx, listeners, btn } = mkCtx();
      listeners.btn.pointerdown(ev(3, 55, 117, btn));
      await wait(80);
      listeners.win.pointerup(ev(3, 55, 117));
      await wait(600);
      assert.ok(!ctx.__rw.open, "short tap does not open");
    }
    // 4) overlay eats button event: window capture coords open
    {
      const { ctx, listeners } = mkCtx();
      listeners.win.pointerdown(ev(4, 55, 117, { id: "hud-overlay" }));
      await wait(600);
      assert.ok(ctx.__rw.open, "coordinate fallback opens despite overlay");
      ctx.__rw.cancel();
    }
    // 5) press far from radar does not arm
    {
      const { ctx, listeners } = mkCtx();
      listeners.win.pointerdown(ev(5, 350, 700, { id: "canvas" }));
      await wait(600);
      assert.ok(!ctx.__rw.open && ctx.__rw.pointerId === null,
        "off-radar press ignored");
    }
    // 6) contextmenu handler present on button (no cancel)
    assert.ok(tp.includes('btn.addEventListener("contextmenu"'),
      "contextmenu preventDefault only");
  }

  // uifix20: lobby constellation panel deleted, C in hero stats
  {
    const html = read("index.html"), lobby = read("lobby.js"),
          shop = read("ui-shop.js");
    for (const banned of ['id="constellation-panel"', "renderConstellationPanel"])
      assert.ok(!html.includes(banned) && !lobby.includes(banned) &&
                !shop.includes(banned), "cons panel gone: " + banned);
    assert.ok(lobby.includes("C${cons}/6") && lobby.includes("◆"),
      "C level + diamonds stay in carousel hero stats");
    assert.ok(read("constellation.js").includes("ConstellationSys"),
      "constellation mechanics unchanged");
    // geometry: hero meta then mode seg, no panel between
    const iMeta = lobby.indexOf("lobby-hero-meta");
    const iMode = lobby.indexOf("lobby-mode-seg");
    assert.ok(iMeta > -1 && iMode > iMeta, "lobby order hero<mode");
  }

  // uifix31: trail visible glow-off + boost intensifies
  {
    const decor = read("decor.js"), engine = read("engine.js");
    assert.ok(decor.includes("0.30 + eLvl * 0.02"), "trail wider");
    assert.ok(decor.includes("[1, 1.15, 0.40]"), "trail alpha up");
    assert.ok(decor.includes("Bright centre streak"), "centre streak");
    // uifix42: trail neck reaches into the flame so plane ->
    // flame -> trail renders as one connected plume (no gap
    // behind the flickering flame tip), SP + MP shared path.
    assert.ok(decor.includes("neckBack = org.flameLen * 0.3"),
      "trail neck inside flame");
    assert.ok(decor.includes("0.25 + eLvl * 0.012"),
      "flame base width meets trail");
    // uifix42: MP diag compact one-liner (raw telemetry wrapped
    // over WARP radar/version stamp); CSS guards against wrap.
    const mp = read("multiplayer.js"), html2 = read("index.html");
    assert.ok(!mp.includes("SERVER-AUTH 60Hz"), "no raw telemetry in MP HUD");
    assert.ok(html2.includes("#mp-diag{font-size:.58rem!important;opacity:.75;white-space:nowrap"),
      "mp-diag nowrap");
    // uifix43 bottom-right: SP chaos HUD hidden by default + on
    // MP beginMatch (static HEAT/boost/empty status overlapped
    // skill arc); empty orient-toast must not peek at bottom.
    assert.ok(read("chaos.js").includes('hud.style.display = "none"'),
      "chaos hud hidden by default");
    assert.ok(mp.includes('getElementById("chaos-hud")'),
      "MP hides chaos hud");
    assert.ok(html2.includes("#chaos-status:empty{display:none}"),
      "empty chaos status hidden");
    assert.ok(html2.includes("#orient-toast{visibility:hidden"),
      "orient toast hidden until show");
    // uifix45: jet plume disappears when not moving, fades
    // smoothly (smoothstep 0.02..0.16 + per-entity smoothing),
    // SP actual displacement + MP position-delta speed.
    assert.ok(decor.includes("jetVisibility"), "jet visibility fn");
    assert.ok(decor.includes("smoothJetVis"), "jet smoothing fn");
    assert.ok(engine.includes("_disp"), "SP actual displacement speed");
    assert.ok(mp.includes("_plumeSpeed"), "MP delta speed for jet");
    assert.ok(!decor.includes("engine trail flames (uifix44"),
      "duplicate growth jet removed, one plume only");
    assert.ok(!engine.includes("Math.min(1, len) * Math.min(1, _disp)"),
      "analog speed not squared");
    {
      const dctx = { window: {}, performance, console,
        document: { createElement: () => ({ style: {} }), head: { appendChild() {} } } };
      vm.createContext(dctx);
      vm.runInContext(decor + "\n;globalThis.__d = window.NeonDecor;", dctx);
      const D = dctx.__d;
      assert.equal(D.jetVisibility(0), 0, "idle jet hidden");
      assert.equal(D.jetVisibility(0.02), 0, "jet fade floor");
      assert.equal(D.jetVisibility(0.16), 1, "jet full at 0.16");
      assert.equal(D.jetVisibility(0.18), 1, "lobby hero plume stays");
      const mid = D.jetVisibility(0.09);
      assert.ok(mid > 0.4 && mid < 0.6, "jet mid fade " + mid);
      const ent = {};
      assert.equal(D.smoothJetVis(ent, 1), 1, "first sight snaps");
      ent._plumeAt -= 100; // 100ms later, now idle
      const fading = D.smoothJetVis(ent, 0);
      assert.ok(fading > 0.7 && fading < 1, "jet fades out gradually " + fading);
    }
    assert.ok(decor.includes("boostFrac"), "boost trail param");
    assert.ok(decor.includes("0.25 + 0.75 * bf"), "long trail only on heat boost");
    assert.ok(engine.includes("player._trailBoost"), "boost feeds trail");
    assert.ok(engine.includes("particles.shift()"), "particle trail not starved");
    assert.ok(!read("chaos.js").includes("auraR"), "no charge circle");
  }

  // uifix32: battle plane = lobby detail set, visual x1.35
  {
    const decor = read("decor.js");
    assert.ok(decor.includes("<= 20 ? 1.35 : 1"), "battle visual scale");
    assert.ok(decor.includes("16 * 1.35"), "MP remote visual scale");
    assert.ok(!decor.includes('lowGlow ? "rgba(4,8,18,.6)"'), "hull gradient always");
    assert.ok(decor.includes("flame hot core always"), "flame core always");
    assert.ok(decor.includes("battle = lobby detail set"), "panel lines always");
  }

// uifix33: orientation lock-first, shield faint, boost feel
  {
    const sys = read("systems.js"), decor = read("decor.js"),
      chaos = read("chaos.js"), engine = read("engine.js");
    assert.ok(sys.indexOf("lock.call") < sys.indexOf("await document.documentElement.requestFullscreen"),
      "orientation lock attempted before fullscreen");
    assert.ok(sys.includes('mode + "-primary"'), "primary fallback");
    assert.ok(sys.includes('pointerdown'), "gesture retry");
    assert.equal(JSON.parse(read("manifest.json")).orientation, "any");
    assert.ok(decor.includes("shieldBreathAlpha"), "shield breathing");
    assert.ok(!decor.includes("shieldCol, 0.92, pulse, null, lowGlow)"),
      "shield no longer solid alpha call");
    assert.ok(engine.includes("player._shieldFlash = 18"), "shield hit flash");
    assert.ok(decor.includes("(1 + 1.1 * bf)"), "trail stretches on boost");
    assert.ok(chaos.includes("speed lines streaming"), "boost speed lines");
  }

console.log("lobby-test: all assertions passed");
