;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
// ============================================================
// NEON OVERDRIVE ONLINE // save.js
// ============================================================

const SaveSys = {
  key: "neon_overdrive_online_save_v1",
  data: {
    commanderName: "Commander",
    coins: 300,
    dmgLvl: 0, hpLvl: 0, speedLvl: 0, greedLvl: 0, critLvl: 0, shieldLvl: 0,
    bestWave: 1,
    unlockedSkins: [...BASE_UNLOCKED_SKINS],
    selectedSkin: DEFAULT_SKIN,
    constellations: {},
    achievements: [],
    achievementsClaimed: [],
    parryCount: 0,
    lastAfkClaimTime: Date.now(),
    lang: "zh",
    settings: { sfx: true, neonGlow: false, glowDefaultVer: 3, showMinimap: true, showGodBtn: false, orientation: "auto", autoPickUpgrade: false, qualityMode: "hd", uiTransparency: 100, uiTransparencyVer: 2, mapId: "neon-city", haptics: true, tutorialDone: false, uiCollapseVer: 1, uiCollapsed: { constellation: true, armory: true, mpPlane: true, mpAi: true, mpMatch: true, setGeneral: true, setAccount: true, setDisplay: true, setPromo: true, setAdvanced: true } },
    mpFirstWin: false,
    uiLayout: {},
    // uifix2: lobby enhancements + core/thruster cosmetics.
    chaosEnh: { splice: 0, heat: 0, ghost: 0 },
    // Mods pre-picked on the start screen (internal field name).
    spliceGenes: ["split", "pierce"],
    // uifix5: per-plane core/engine levels (no separate skins).
    planeUpgrades: {},
    // uifix15: ONE permanent upgrade Lv0-100 (merged tracks).
    permLvl: 0
  },

  // Validate/clamp every field before it touches this.data, so a
  // corrupt save/import can never poison the game (NaN coins,
  // string levels -> NaN hp, bad lang, non-array skins...).
  sanitize(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
    };
    const lvl = (v, max) => Math.floor(num(v, 0, 0, max));
    const armoryMax = key => (typeof ArmorySys !== "undefined" && ArmorySys.def(key)) ? ArmorySys.def(key).max : 15;
    // Whitelist construction: unknown/imported fields never persist
    // (a 50KB junk field used to be stored verbatim and could fill
    // the localStorage quota, silently breaking all future saves).
    const out = {};
    out.commanderName = String(parsed.commanderName || "Commander").slice(0, 24) || "Commander";
    out.coins = Math.floor(num(parsed.coins, 300, 0, 999999999));
    out.dmgLvl = lvl(parsed.dmgLvl, armoryMax("dmgLvl")); out.hpLvl = lvl(parsed.hpLvl, armoryMax("hpLvl"));
    out.speedLvl = lvl(parsed.speedLvl, armoryMax("speedLvl")); out.greedLvl = lvl(parsed.greedLvl, armoryMax("greedLvl"));
    out.critLvl = lvl(parsed.critLvl, armoryMax("critLvl")); out.shieldLvl = lvl(parsed.shieldLvl, armoryMax("shieldLvl"));
    out.bestWave = Math.floor(num(parsed.bestWave, 1, 1, 99999));
    out.parryCount = Math.floor(num(parsed.parryCount, 0, 0, 999999999));
    out.lang = parsed.lang === "en" ? "en" : "zh";
    out.mpFirstWin = !!parsed.mpFirstWin;
    const now = Date.now();
    out.lastAfkClaimTime = num(parsed.lastAfkClaimTime, now, now - 12 * 3600 * 1000, now);
    const validIds = HULL_SKINS.map(s => s.id);
    out.unlockedSkins = Array.isArray(parsed.unlockedSkins)
      ? parsed.unlockedSkins.filter(id => validIds.includes(id)) : [];
    BASE_UNLOCKED_SKINS.forEach(id => {
      if (!out.unlockedSkins.includes(id)) out.unlockedSkins.push(id);
    });
    out.selectedSkin = validIds.includes(parsed.selectedSkin) ? parsed.selectedSkin : DEFAULT_SKIN;
    // Constellations C0-C6 per plane. Migrate legacy duplicate counts
    // (skinDupes / duplicateSkins / skinCounts) if an old save has them:
    // copies beyond the first become constellation levels.
    out.constellations = {};
    const rawCons = (parsed.constellations && typeof parsed.constellations === "object" && !Array.isArray(parsed.constellations))
      ? parsed.constellations : {};
    const legacyDupes = parsed.skinDupes || parsed.duplicateSkins || parsed.skinCounts || {};
    validIds.forEach(id => {
      let lvl = Number(rawCons[id]);
      if (!Number.isFinite(lvl) && legacyDupes && typeof legacyDupes === "object") {
        const copies = Number(legacyDupes[id]);
        if (Number.isFinite(copies)) lvl = Math.max(0, copies - 1);
      }
      lvl = Number.isFinite(lvl) ? Math.max(0, Math.min(6, Math.floor(lvl))) : 0;
      if (lvl > 0) {
        out.constellations[id] = lvl;
        if (!out.unlockedSkins.includes(id)) out.unlockedSkins.push(id);
      }
    });
    const knownAch = new Set((typeof ACHIEVEMENTS_LIST !== "undefined" ? ACHIEVEMENTS_LIST : []).map(a => a.id));
    out.achievements = Array.isArray(parsed.achievements)
      ? [...new Set(parsed.achievements.filter(a => knownAch.has(a)))] : [];
    // Rewards auto-pay on unlock, so old saves (no claimed field)
    // already received theirs: seed claimed = unlocked to stop
    // double-pay. New saves carry the field explicitly.
    out.achievementsClaimed = Array.isArray(parsed.achievementsClaimed)
      ? [...new Set(parsed.achievementsClaimed.filter(a => knownAch.has(a) && out.achievements.includes(a)))]
      : [...out.achievements];
    const ps = (parsed.settings && typeof parsed.settings === "object") ? parsed.settings : {};
    const rawCollapsed = (ps.uiCollapsed && typeof ps.uiCollapsed === "object" && !Array.isArray(ps.uiCollapsed))
      ? ps.uiCollapsed : {};
    out.settings = {
      sfx: ps.sfx !== false,
      // uifix8: Neon Glow toggle restored, default OFF. One-time
      // migration (glowDefaultVer < 3): uifix7 forced it ON, so
      // switch OFF once on upgrade, then respect the toggle.
      neonGlow: Math.floor(num(ps.glowDefaultVer, 0, 0, 99)) < 3
        ? false : ps.neonGlow === true,
      glowDefaultVer: Math.max(3, Math.floor(num(ps.glowDefaultVer, 0, 0, 99))),
      // uifix7: radar minimap FORCED ON, saved false overridden.
      showMinimap: true, showGodBtn: !!ps.showGodBtn,
      orientation: ["auto", "landscape", "portrait"].includes(ps.orientation) ? ps.orientation : "auto",
      autoPickUpgrade: !!ps.autoPickUpgrade,
      // uifix7: quality FORCED HD/HDR; saved auto/smooth overridden.
      qualityMode: "hd",
      // uifix18: transparency default SOLID (100), superseding
      // uifix16 default 0. One-time migration (ver < 2, plus the
      // outside-save flag in load()) sets existing users to solid
      // once even if they changed it after uifix16; slider changes
      // after migration persist.
      uiTransparency: Math.floor(num(ps.uiTransparencyVer, 0, 0, 99)) < 2
        ? 100 : Math.round(num(ps.uiTransparency, 100, 0, 100)),
      uiTransparencyVer: Math.max(2, Math.floor(num(ps.uiTransparencyVer, 0, 0, 99))),
      mapId: ["neon-city", "void-rift", "solar-forge"].includes(ps.mapId) ? ps.mapId : "neon-city",
      haptics: ps.haptics !== false,
      // Existing players (bestWave>1, no flag) are not forced
      // through onboarding; brand-new saves see it once.
      tutorialDone: ps.tutorialDone === true || (ps.tutorialDone === undefined && out.bestWave > 1),
      // One-time migration (uiCollapseVer < 1): every collapsible
      // section resets to collapsed once; later toggles persist.
      uiCollapseVer: Math.max(1, Math.floor(num(ps.uiCollapseVer, 0, 0, 99))),
      uiCollapsed: (Math.floor(num(ps.uiCollapseVer, 0, 0, 99)) < 1)
        ? { constellation: true, armory: true, mpPlane: true, mpAi: true, mpMatch: true, setGeneral: true, setAccount: true, setDisplay: true, setPromo: true, setAdvanced: true }
        : {
            constellation: rawCollapsed.constellation === undefined ? true : !!rawCollapsed.constellation,
            armory: rawCollapsed.armory === undefined ? true : !!rawCollapsed.armory,
            mpPlane: rawCollapsed.mpPlane === undefined ? true : !!rawCollapsed.mpPlane,
            mpAi: rawCollapsed.mpAi === undefined ? true : !!rawCollapsed.mpAi,
            mpMatch: rawCollapsed.mpMatch === undefined ? true : !!rawCollapsed.mpMatch,
            // Settings groups: undefined (old save) = collapsed once,
            // later toggles persist; old five keys untouched.
            setGeneral: rawCollapsed.setGeneral === undefined ? true : !!rawCollapsed.setGeneral,
            setAccount: rawCollapsed.setAccount === undefined ? true : !!rawCollapsed.setAccount,
            setDisplay: rawCollapsed.setDisplay === undefined ? true : !!rawCollapsed.setDisplay,
            setPromo: rawCollapsed.setPromo === undefined ? true : !!rawCollapsed.setPromo,
            setAdvanced: rawCollapsed.setAdvanced === undefined ? true : !!rawCollapsed.setAdvanced
          }
    };
    // Legacy diy bullet fields (shape/traj/scale/color) are ignored:
    // bullet identity is fixed per hull, DIY is button layout only.
    // uiLayout: known button ids only, every value clamped.
    out.uiLayout = {};
    const LAYOUT_IDS = ["parry-btn","nova-btn","afk-Quick-btn",
      "hud-exit-btn","hud-afk-btn","hud-settings-btn","hud-fullscreen-btn","hud-god-btn"];
    const rawLayout = (parsed.uiLayout && typeof parsed.uiLayout === "object" && !Array.isArray(parsed.uiLayout))
      ? parsed.uiLayout : {};
    LAYOUT_IDS.forEach(id => {
      const v = rawLayout[id];
      if (!v || typeof v !== "object") return;
      out.uiLayout[id] = {
        scale: num(v.scale, 1, 0.7, 1.6), x: num(v.x, 0, -900, 900),
        y: num(v.y, 0, -900, 900), opacity: num(v.opacity, 1, 0.25, 1)
      };
    });
    // Lobby enhancements: mod 0-20, heat/ghost 0-10, junk -> 0.
    const rawEnh = (parsed.chaosEnh && typeof parsed.chaosEnh === "object" && !Array.isArray(parsed.chaosEnh))
      ? parsed.chaosEnh : {};
    // uifix4: the removed system's levels are dropped here;
    // load() refunds their coin cost once (flag outside save).
    out.chaosEnh = {
      splice: lvl(rawEnh.splice, 20),
      heat: lvl(rawEnh.heat, 10), ghost: lvl(rawEnh.ghost, 10)
    };
    // Mod pre-pick: up to 5 distinct valid mod ids (list mirrors
    // CHAOS_GENES in chaos.js, which loads after save.js;
    // lobby-test asserts sync). 1-2 picks kept as-is (old saves);
    // empty/junk falls back to the default pair.
    const GENE_IDS = ["homing", "split", "pierce", "bounce",
      "chain", "leech", "orbital", "drone"];
    out.spliceGenes = [];
    if (Array.isArray(parsed.spliceGenes)) {
      for (const id of parsed.spliceGenes) {
        if (GENE_IDS.includes(id) && !out.spliceGenes.includes(id)) {
          out.spliceGenes.push(id);
        }
        if (out.spliceGenes.length >= 5) break;
      }
    }
    if (!out.spliceGenes.length) out.spliceGenes = ["split", "pierce"];
    // uifix5 per-plane core/engine levels: known hulls only,
    // each track clamped 0-10, junk -> 0. Legacy core/thruster
    // skin fields are dropped (load() refunds unlocks once).
    out.planeUpgrades = {};
    const rawUpg = (parsed.planeUpgrades &&
      typeof parsed.planeUpgrades === "object" &&
      !Array.isArray(parsed.planeUpgrades)) ? parsed.planeUpgrades : {};
    validIds.forEach(id => {
      const v = rawUpg[id];
      if (!v || typeof v !== "object" || Array.isArray(v)) return;
      const core = lvl(v.core, 10), engine = lvl(v.engine, 10);
      if (core > 0 || engine > 0) out.planeUpgrades[id] = { core, engine };
    });
    // uifix15: unified permanent upgrade. New saves carry
    // permLvl; pre-uifix15 saves convert from legacy tracks
    // (weighted progress, permConvertLegacy in data.js).
    // Legacy fields are then re-derived (rounded) from permLvl
    // so old Build Codes / readers stay consistent; gameplay
    // reads fractional permDerived() values directly.
    if (Number.isFinite(Number(parsed.permLvl)) &&
        parsed.permLvl !== undefined && parsed.permLvl !== null) {
      out.permLvl = permClamp(parsed.permLvl);
    } else if (typeof permConvertLegacy === "function") {
      out.permLvl = permConvertLegacy(parsed).level;
    } else out.permLvl = 0;
    {
      const der = permDerived(out.permLvl);
      out.dmgLvl = Math.round(der.dmgLvl); out.hpLvl = Math.round(der.hpLvl);
      out.speedLvl = Math.round(der.speedLvl);
      out.greedLvl = Math.round(der.greedLvl);
      out.critLvl = Math.round(der.critLvl);
      out.shieldLvl = Math.round(der.shieldLvl);
      out.chaosEnh = { splice: Math.round(der.splice),
        heat: Math.round(der.heat), ghost: Math.round(der.ghost) };
      const stage = permVisualStage(out.permLvl);
      out.planeUpgrades = {};
      if (stage > 0) validIds.forEach(id => {
        out.planeUpgrades[id] = { core: stage, engine: stage };
      });
    }
    // Selected plane must actually be unlocked (import exploit).
    if (!out.unlockedSkins.includes(out.selectedSkin)) out.selectedSkin = DEFAULT_SKIN;
    return out;
  },

  // uifix68: one-time migration flags are set only AFTER the
  // credited coins actually persisted. Flag-first lost the refund
  // forever when save() threw (quota): flag blocked re-credit on
  // reload while stored coins never got the refund. If save()
  // fails, queue the flag and flush it on the next successful
  // save() (a later gameplay save persisting the credited coins
  // must not leave the flag unset -> double-credit on reload).
  // Queue is in-memory on purpose: if the tab closes first, the
  // coins were never persisted either, so reload re-credits once.
  _pendingFlags: [],
  _migrationDone(flag) {
    if (this.save()) {
      try { localStorage.setItem(flag, "1"); }
      catch (e) { if (!this._pendingFlags.includes(flag)) this._pendingFlags.push(flag); }
    } else if (!this._pendingFlags.includes(flag)) this._pendingFlags.push(flag);
  },

  load() {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const clean = this.sanitize(parsed);
      if (clean) {
        this.data = clean;
        // One-time armory-cap migration: levels above the new cap
        // are clamped by sanitize; refund (capped) exactly once.
        // Flag lives OUTSIDE the save so re-importing an old code
        // on this device cannot farm the refund again.
        try {
          if (!localStorage.getItem("neon_armory_cap_refund_v1")) {
            let refund = 0;
            if (typeof ARMORY_DEFS !== "undefined" && typeof ArmorySys !== "undefined") {
              ARMORY_DEFS.forEach(def => { refund += ArmorySys.refundFor(def, parsed[def.key]); });
            }
            refund = Math.min(200000, refund);
            if (refund > 0) {
              this.data.coins = Math.min(999999999, this.data.coins + refund);
              this.pendingArmoryRefund = refund;
              this._migrationDone("neon_armory_cap_refund_v1");
            } else localStorage.setItem("neon_armory_cap_refund_v1", "1");
          }
        } catch (e) {}
        // One-time refund for the removed anchor enhancement
        // (uifix4): sum of the old cost curve 1000*1.65^lvl
        // (rounded like chaosEnhCost) for levels bought.
        // Flag outside the save: re-import cannot farm it.
        try {
          if (!localStorage.getItem("neon_anchor_refund_v1")) {
            const rawLvl = Math.floor(Number(parsed.chaosEnh?.anchor));
            const bought = Number.isFinite(rawLvl)
              ? Math.max(0, Math.min(10, rawLvl)) : 0;
            let refund = 0;
            for (let l = 0; l < bought; l++)
              refund += Math.round(1000 * Math.pow(1.65, l) / 10) * 10;
            if (refund > 0) {
              this.data.coins = Math.min(999999999, this.data.coins + refund);
              this.pendingAnchorRefund = refund;
              this._migrationDone("neon_anchor_refund_v1");
            } else localStorage.setItem("neon_anchor_refund_v1", "1");
          }
        } catch (e) {}
        // One-time refund for removed core/thruster skins
        // (uifix5): sum of legacy unlock costs for owned items.
        // Flag outside the save: re-import cannot farm it.
        try {
          if (!localStorage.getItem("neon_cosmetic_refund_v1")) {
            let refund = 0;
            const owned = new Set([
              ...(Array.isArray(parsed.unlockedCores) ? parsed.unlockedCores : []),
              ...(Array.isArray(parsed.unlockedThrusters) ? parsed.unlockedThrusters : [])
            ]);
            if (typeof LEGACY_COSMETIC_COSTS !== "undefined") {
              owned.forEach(id => { refund += LEGACY_COSMETIC_COSTS[id] || 0; });
            }
            if (refund > 0) {
              this.data.coins = Math.min(999999999, this.data.coins + refund);
              this.pendingCosmeticRefund = refund;
              this._migrationDone("neon_cosmetic_refund_v1");
            } else localStorage.setItem("neon_cosmetic_refund_v1", "1");
          }
        } catch (e) {}

        // One-time uifix15 permanent-upgrade merge: refund old
        // spend above the new cost to reach the converted level.
        // Flag outside save: re-import cannot farm it.
        try {
          if (!localStorage.getItem("neon_perm_merge_refund_v1")) {
            let refund = 0;
            if ((parsed.permLvl === undefined || parsed.permLvl === null) &&
                typeof permConvertLegacy === "function") {
              refund = permConvertLegacy(parsed).refund;
            }
            if (refund > 0) {
              this.data.coins = Math.min(999999999, this.data.coins + refund);
              this.pendingPermRefund = refund;
              this._migrationDone("neon_perm_merge_refund_v1");
            } else localStorage.setItem("neon_perm_merge_refund_v1", "1");
          }
        } catch (e) {}
        // uifix18: one-time migration to SOLID UI transparency.
        // Flag OUTSIDE the save so it fires exactly once on this
        // device; slider changes afterwards persist.
        try {
          if (!localStorage.getItem("neon_ui_transparency_solid_v1")) {
            if (this.data.settings) {
              this.data.settings.uiTransparency = 100;
              this.data.settings.uiTransparencyVer = 2;
              this._migrationDone("neon_ui_transparency_solid_v1");
            } else localStorage.setItem("neon_ui_transparency_solid_v1", "1");
          }
        } catch (e) {}
        // One-time refund for removed planes (uifix12 roster
        // 12 -> 6): unlock cost + constellation compensation +
        // full core/engine upgrade spend, from the RAW parsed
        // save (sanitize already dropped removed ids; selected
        // plane falls back to Vanguard). Flag outside the save:
        // re-import cannot farm it.
        try {
          if (!localStorage.getItem("neon_roster6_refund_v1")) {
            let refund = 0;
            if (typeof REMOVED_PLANE_REFUNDS !== "undefined") {
              const unlocked = new Set(Array.isArray(parsed.unlockedSkins)
                ? parsed.unlockedSkins : []);
              for (const [id, r] of Object.entries(REMOVED_PLANE_REFUNDS)) {
                const consRaw = Math.floor(Number(parsed.constellations?.[id]));
                const cons = Number.isFinite(consRaw)
                  ? Math.max(0, Math.min(6, consRaw)) : 0;
                const upg = (parsed.planeUpgrades &&
                  typeof parsed.planeUpgrades === "object")
                  ? parsed.planeUpgrades[id] : null;
                const core = upg ? Math.max(0, Math.min(10,
                  Math.floor(Number(upg.core)) || 0)) : 0;
                const engine = upg ? Math.max(0, Math.min(10,
                  Math.floor(Number(upg.engine)) || 0)) : 0;
                if (!unlocked.has(id) && cons === 0 && core === 0 && engine === 0)
                  continue;
                if (unlocked.has(id)) refund += r.unlock;
                refund += cons * r.consPer;
                if (typeof planeUpgCost === "function") {
                  for (let l = 0; l < core; l++) refund += planeUpgCost(l);
                  for (let l = 0; l < engine; l++) refund += planeUpgCost(l);
                }
              }
            }
            if (refund > 0) {
              this.data.coins = Math.min(999999999, this.data.coins + refund);
              this.pendingRosterRefund = refund;
              this._migrationDone("neon_roster6_refund_v1");
            } else localStorage.setItem("neon_roster6_refund_v1", "1");
          }
        } catch (e) {}
      }
    } catch (e) {
      console.warn("[SaveSys] load failed:", e);
      // uifix41: quarantine corrupt raw save before defaults +
      // next save() overwrite it forever (single backup key).
      try {
        const rawBad = localStorage.getItem(this.key);
        if (rawBad) localStorage.setItem(this.key + "_corrupt_backup", rawBad);
      } catch (e2) {}
    }
  },

  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.data));
      // Credited migration coins are now durable: set their flags.
      if (this._pendingFlags.length) {
        this._pendingFlags = this._pendingFlags.filter(flag => {
          try { localStorage.setItem(flag, "1"); return false; }
          catch (e) { return true; }
        });
      }
      return true;
    } catch (e) { console.warn("[SaveSys] save failed:", e); return false; }
  },

  exportCode() {
    try { return btoa(encodeURIComponent(JSON.stringify(this.data))); }
    catch (e) { return ""; }
  },

  importCode(str) {
    try {
      const code = String(str || "").trim();
      if (!code || code.length > 131072) return false; // 128KB cap
      const json = decodeURIComponent(atob(code));
      const parsed = JSON.parse(json);
      if (!parsed || typeof parsed.coins !== "number" || !Number.isFinite(parsed.coins)) return false;
      const clean = this.sanitize(parsed);
      if (!clean) return false;
      const prev = this.data;
      this.data = clean;
      if (!this.save()) { this.data = prev; return false; } // quota: roll back
      return true;
    } catch (e) { console.warn("[SaveSys] import failed:", e); }
    return false;
  }
};

SaveSys.load();
