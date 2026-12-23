;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix53-test");
// ============================================================
// NEON OVERDRIVE ONLINE // ui-shop.js
// 商店 + 皮膚，由 ui.js 拆出
// Armory caps + x1/x10 bulk buy via ArmorySys.quote (data.js).
// ============================================================

let _armoryBuying = false;

function uiCollapsed(key) {
  const v = SaveSys?.data?.settings?.uiCollapsed?.[key];
  return typeof v === "boolean" ? v : true; // all collapsed by default
}
function syncArmorySummary() {
  const el = document.getElementById("armory-summary");
  if (!el || !SaveSys?.data) return;
  // uifix15: one permanent upgrade, one summary.
  const lv = typeof permLevel === "function" ? permLevel(SaveSys.data) : 0;
  el.textContent = `Lv ${lv}/100 · ₵${typeof fmtCompact === "function" ? fmtCompact(SaveSys.data.coins) : Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0))}`;
}
function setUiCollapsed(key, collapsed) {
  if (!SaveSys.data.settings) SaveSys.data.settings = {};
  if (!SaveSys.data.settings.uiCollapsed || typeof SaveSys.data.settings.uiCollapsed !== "object") {
    SaveSys.data.settings.uiCollapsed = { constellation: true, armory: true, mpPlane: true, mpAi: true, mpMatch: true, setGeneral: true, setAccount: true, setDisplay: true, setPromo: true, setAdvanced: true };
  }
  SaveSys.data.settings.uiCollapseVer = 1;
  SaveSys.data.settings.uiCollapsed[key] = !!collapsed;
  SaveSys.save();
}
function syncArmoryCollapse() {
  const collapsed = uiCollapsed("armory");
  const btn = document.getElementById("armory-collapse-btn");
  const body = document.getElementById("armory-collapse-body");
  if (btn) {
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.title = t(collapsed ? "section_expand" : "section_collapse");
  }
  if (body) body.classList.toggle("collapsed", collapsed);
  syncArmorySummary();
}
function toggleArmoryCollapse() {
  setUiCollapsed("armory", !uiCollapsed("armory"));
  syncArmoryCollapse();
}

// uifix15: ONE permanent upgrade card. One level raises core,
// engine/nozzle, 火力/裝甲/引擎/財富/暴擊/護盾, 幽靈艦隊,
// 狂熱引擎 and 改裝 potency together. Mod pre-pick lives in
// the same panel (selection, not a separate track).
function renderShop() {
  const box = document.getElementById("shop-container");
  if (!box || !SaveSys?.data) return;
  const isEn = SaveSys.data.lang === "en";
  const lvl = permLevel(SaveSys.data);
  const maxed = lvl >= PERM_MAX;
  const infinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
  const coins = Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0));
  const q1 = permQuote(lvl, coins, 1, infinite);
  const q10 = permQuote(lvl, coins, 10, infinite);
  const fmt = n => typeof fmtCompact === "function" ? fmtCompact(n) : String(n);
  const label = (q, want) => maxed ? t("armory_max")
    : "×" + (q.count > 0 ? q.count : want) + " · ₵" +
      fmt(q.count > 0 ? q.total : permCost(lvl));
  const der = permDerived(lvl);
  const fx = planeUpgFx(der.core, der.engine);
  const enh = (typeof chaosEnhEffects === "function")
    ? chaosEnhEffects({ splice: der.splice, heat: der.heat, ghost: der.ghost })
    : { spliceDmgMult: 1, heatGainMult: 1, ghostHpMult: 1 };
  const pct = v => "+" + Math.round(v * 100) + "%";
  const stats = isEn
    ? `Firepower ${pct(der.dmgLvl * 0.15)} · Armor +${Math.round(der.hpLvl * 25)} HP · Engine ${pct(der.speedLvl * 0.08 + (fx.speedMult - 1))} · Wealth ${pct(der.greedLvl * 0.2)} · Crit ${pct(der.critLvl * 0.05 + fx.critAdd)} · Shield +${Math.round(der.shieldLvl * 20 + fx.shieldBonus)} · Core DMG x${fx.dmgMult.toFixed(2)} · Mod DMG x${enh.spliceDmgMult.toFixed(2)} · Ghost HP x${enh.ghostHpMult.toFixed(2)} · Heat gain x${enh.heatGainMult.toFixed(2)}`
    : `火力 ${pct(der.dmgLvl * 0.15)} · 裝甲 +${Math.round(der.hpLvl * 25)} 生命 · 引擎 ${pct(der.speedLvl * 0.08 + (fx.speedMult - 1))} · 財富 ${pct(der.greedLvl * 0.2)} · 暴擊 ${pct(der.critLvl * 0.05 + fx.critAdd)} · 護盾 +${Math.round(der.shieldLvl * 20 + fx.shieldBonus)} · 核心傷害 x${fx.dmgMult.toFixed(2)} · 改裝傷害 x${enh.spliceDmgMult.toFixed(2)} · 幽靈生命 x${enh.ghostHpMult.toFixed(2)} · 狂熱增益 x${enh.heatGainMult.toFixed(2)}`;
  box.innerHTML = "";
  const card = document.createElement("div");
  card.className = "card armory-card perm-card" + (maxed ? " armory-maxed" : "");
  card.style.setProperty("--card-accent", "#00f3ff");
  card.innerHTML = `
    <div class="shop-head"><span class="shop-icon">${typeof NeonIcon === "function" ? NeonIcon("core") : ""}</span><h3 class="shop-title">${isEn ? "Permanent Upgrade" : "永久升級"}</h3><span class="tag">Lv.${lvl}/${PERM_MAX}${maxed ? " " + t("armory_max") : ""}</span></div>
    <p class="shop-desc">${stats}</p>
    <p class="shop-desc chaos-next">${permNextStage(lvl, isEn)}</p>
    <div class="armory-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${PERM_MAX}" aria-valuenow="${lvl}"><div class="armory-progress-fill" style="width:${lvl}%"></div></div>
    <div class="armory-buy-row">
      <button type="button" class="armory-buy-btn${maxed ? " armory-buy-max" : ""}" data-buy="1" ${maxed || _armoryBuying ? "disabled" : ""}>${label(q1, 1)}</button>
      <button type="button" class="armory-buy-btn${maxed ? " armory-buy-max" : ""}" data-buy="10" ${maxed || _armoryBuying ? "disabled" : ""}>${label(q10, 10)}</button>
    </div>`;
  card.querySelectorAll(".armory-buy-btn").forEach(btn => {
    btn.onclick = () => {
      if (_armoryBuying) return;
      const want = parseInt(btn.dataset.buy, 10) || 1;
      const freshLvl = permLevel(SaveSys.data);
      const freshCoins = Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0));
      const freshInfinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
      const q = permQuote(freshLvl, freshCoins, want, freshInfinite);
      if (q.maxed) {
        if (typeof NeonUI !== "undefined") NeonUI.toast(t("armory_capped"), "gold");
        renderShop(); return;
      }
      if (q.count <= 0) {
        AudioSys.playHit();
        if (typeof NeonUI !== "undefined")
          NeonUI.toast(t("armory_short") + q.shortfall, "danger");
        renderShop(); return;
      }
      _armoryBuying = true;
      try {
        if (!freshInfinite)
          SaveSys.data.coins = Math.max(0, Math.min(999999999, freshCoins - q.total));
        SaveSys.data.permLvl = Math.min(PERM_MAX, freshLvl + q.count);
        // Re-derive legacy fields via sanitize round-trip values.
        const clean = SaveSys.sanitize(SaveSys.data);
        if (clean) SaveSys.data = clean;
        SaveSys.save();
        AudioSys.playPowerup();
        if (q.count < want && typeof NeonUI !== "undefined")
          NeonUI.toast(t("armory_short") + q.shortfall, "gold");
      } finally { _armoryBuying = false; }
      renderShop();
      if (window.NeonLobby) NeonLobby.refresh();
      updateMenuText();
    };
  });
  card.appendChild(buildSpliceGenePicker(isEn));
  box.appendChild(card);
  syncArmoryCollapse();
  updateMenuText();
}

// Mod pre-picker (start screen, inside ARMORY mod card).
// Up to 5 mods selected; tapping a selected mod deselects it
// (minimum 1 stays), tapping a 6th replaces the oldest pick.
// Selection persists in SaveSys.data.spliceGenes (internal
// name) and applies automatically in battle (no in-battle UI).
function buildSpliceGenePicker(isEn) {
  const wrap = document.createElement("div");
  wrap.className = "splice-picker";
  if (typeof CHAOS_GENES === "undefined" ||
      typeof chaosValidSplicePair !== "function") return wrap;
  const picks = chaosValidSplicePair(SaveSys.data.spliceGenes);
  // uifix24: slots unlock by permLvl (2 base, Lv15/30/50);
  // locked picks stay saved in order but inactive in battle.
  const permLv = (typeof permLevel === "function")
    ? permLevel(SaveSys.data) : (SaveSys.data.permLvl || 0);
  const slots = (typeof chaosModSlots === "function")
    ? chaosModSlots(permLv, false) : 5;
  const combo = (typeof chaosGeneSplice === "function")
    ? chaosGeneSplice(picks.slice(0, slots)) : null;
  const head = document.createElement("div");
  head.className = "splice-picker-head";
  head.textContent = (isEn ? "Pre-pick mods " : "預選改裝 ") +
    picks.length + "/5: " +
    (combo ? (isEn ? combo.en : combo.zh) : picks.join(" + "));
  wrap.appendChild(head);
  const grid = document.createElement("div");
  grid.className = "splice-gene-grid";
  CHAOS_GENES.forEach(g => {
    const b = document.createElement("button");
    b.type = "button";
    const pickedAt = picks.indexOf(g.id);
    b.className = "splice-gene-chip" + (pickedAt >= 0 ? " picked" : "");
    b.dataset.gene = g.id;
    b.setAttribute("aria-pressed", pickedAt >= 0 ? "true" : "false");
    const lockedSlot = pickedAt >= slots;
    if (lockedSlot) { b.style.opacity = "0.45"; b.classList.add("locked"); }
    b.textContent = (pickedAt >= 0 ? (pickedAt + 1) + " " : "") +
      (isEn ? g.en : g.zh) +
      (lockedSlot ? ` · Lv${CHAOS_MOD_SLOT_LV[pickedAt]}${isEn ? " unlock" : " 解鎖"}` : "");
    b.onclick = () => {
      let cur = chaosValidSplicePair(SaveSys.data.spliceGenes);
      if (cur.includes(g.id)) {
        if (cur.length <= 1) return; // keep at least 1 mod
        cur = cur.filter(id => id !== g.id);
      } else {
        cur.push(g.id);
        cur = cur.slice(-5); // 6th pick replaces the oldest
      }
      SaveSys.data.spliceGenes = cur;
      SaveSys.save();
      AudioSys.playPowerup();
      renderShop();
    };
    grid.appendChild(b);
  });
  wrap.appendChild(grid);
  const note = document.createElement("div");
  note.className = "splice-picker-note";
  note.textContent = isEn
    ? `Order matters: first 2 slots active, 3rd unlocks at Permanent Lv15, 4th Lv30, 5th Lv50 (you: Lv${permLv}, ${slots} active). Locked picks stay saved. Multiplayer: fixed 2 mods for everyone.`
    : `順序重要：頭2槽生效，第3槽永久升級 Lv15 解鎖、第4槽 Lv30、第5槽 Lv50（你而家 Lv${permLv}，生效 ${slots} 隻）。未解鎖嘅揀咗會保留。聯機固定人人2隻。`;
  wrap.appendChild(note);
  return wrap;
}

function renderSkins() {
  const bar = document.getElementById("skin-selector-bar");
  if (!bar || typeof HULL_SKINS === "undefined") return;
  const isEn = SaveSys.data.lang === "en";
  bar.innerHTML = "";
  HULL_SKINS.forEach(skin => {
    const unlocked = SaveSys.data.unlockedSkins.includes(skin.id);
    const lvl = unlocked && typeof ConstellationSys !== "undefined" ? ConstellationSys.levelOf(skin.id) : 0;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "skin-chip" + (SaveSys.data.selectedSkin === skin.id ? " selected" : "") + (unlocked ? "" : " locked");
    chip.dataset.rarity = skin.rarity || "BASE";
    if (!unlocked) chip.title = t("cons_unlock_hint");
    const cleanName = (isEn ? skin.nameEn : skin.nameZh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
    const pips = Array.from({ length: 6 }, (_, i) =>
      `<span class="cons-pip${i < lvl ? " on" : ""}"></span>`).join("");
    const lineArt = (typeof NeonDecor !== "undefined" && NeonDecor.lineArtSVG)
      ? NeonDecor.lineArtSVG("hull", skin.id, skin.color) : "";
    chip.innerHTML = (lineArt
      ? `<span class="skin-pic skin-line-pic">${lineArt}</span>`
      : `<span class="skin-dot"></span>`) +
      `<span class="skin-name">${cleanName}</span>` +
      (unlocked
        ? `<span class="skin-cons">C${lvl}/6</span><span class="cons-pips">${pips}</span>`
        : `<span class="skin-lock" aria-label="${t("cons_locked")}">${typeof NeonIcon === "function" ? NeonIcon("lock", "nicon-sm") : "◇"}</span><span class="skin-cons">${skin.cost ? "₵" + (typeof fmtCompact === "function" ? fmtCompact(skin.cost) : skin.cost) : (skin.rarity || "")}</span>`);
    chip.style.setProperty("--skin-color", skin.color);
    if (unlocked) chip.style.borderColor = skin.color;
    chip.onclick = () => {
      if (!SaveSys.data.unlockedSkins.includes(skin.id)) {
        // uifix2 coin-unlockable hulls (lobby skin panel).
        const infinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
        const coins = Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0));
        if (skin.cost && (infinite || coins >= skin.cost)) {
          if (!infinite) SaveSys.data.coins = coins - skin.cost;
          SaveSys.data.unlockedSkins.push(skin.id);
          SaveSys.data.selectedSkin = skin.id;
          SaveSys.save();
          renderSkins();
          if (window.NeonLobby) { NeonLobby.refresh(); }
          if (typeof updateMenuText === "function") updateMenuText();
          AudioSys.playPowerup();
          return;
        }
        AudioSys.playHit();
        if (skin.cost && typeof NeonUI !== "undefined") {
          NeonUI.toast((SaveSys.data.lang === "en" ? "Need ₵" : "星幣不足 ₵") +
            (typeof fmtCompact === "function" ? fmtCompact(skin.cost - coins) : skin.cost - coins), "danger");
        }
        return;
      }
      SaveSys.data.selectedSkin = skin.id;
      SaveSys.save();
      renderSkins();
      if (window.NeonLobby) { NeonLobby.refresh(); }
      AudioSys.playPowerup();
    };
    bar.appendChild(chip);
  });
}
