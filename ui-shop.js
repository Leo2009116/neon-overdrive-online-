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
  const keys = ["dmgLvl", "hpLvl", "speedLvl", "greedLvl", "critLvl", "shieldLvl"];
  let lv = 0, max = 0;
  keys.forEach(k => {
    const def = (typeof ArmorySys !== "undefined" && ArmorySys.def(k)) || { max: 15 };
    max += def.max || 0;
    lv += Math.max(0, Math.min(def.max || 0, Math.floor(Number(SaveSys.data[k]) || 0)));
  });
  // uifix3: chaos system enhancements live in ARMORY too, but
  // keep their subtotal separate so a maxed base armory still
  // reads 75/75 (not a confusing 75/115).
  let chaosTxt = "";
  if (typeof chaosEnhLevels === "function" && typeof CHAOS_ENH_MAX !== "undefined") {
    const cl = chaosEnhLevels(SaveSys.data.chaosEnh);
    const csum = cl.splice + cl.heat + cl.ghost;
    chaosTxt = ` · ${SaveSys.data.lang === "en" ? "SYS" : "系統"} ${csum}/${CHAOS_ENH_DEFS.reduce((a, d) => a + d.max, 0)}`;
  }
  el.textContent = `ΣLv ${lv}/${max}${chaosTxt} · ₵${typeof fmtCompact === "function" ? fmtCompact(SaveSys.data.coins) : Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0))}`;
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

function renderShop() {
  const box = document.getElementById("shop-container");
  if (!box || !SaveSys?.data) return;
  const isEn = SaveSys.data.lang === "en";
  const ups = [
    { key: "dmgLvl", zh: "火力強化", en: "Damage", descZh: "+15% 傷害", descEn: "+15% DMG", accent: "#ff007f",
      icon: '<path d="M4 20 16.5 7.5M14 4l6 6M17 3l4 4-2.5 2.5L14.5 5.5Z"/><path d="M3 15l6 6M6 12l6 6"/>' },
    { key: "hpLvl", zh: "裝甲強化", en: "Hull HP", descZh: "+25 生命", descEn: "+25 HP", accent: "#ff0055",
      icon: '<path d="M12 20s-7-4.3-9-9c-1.2-3 .6-6.5 3.8-6.5C9 4.5 11 6 12 7.5 13 6 15 4.5 17.2 4.5c3.2 0 5 3.5 3.8 6.5-2 4.7-9 9-9 9Z"/><path d="M5 12h4l1.5-3 2 5L14 12h5"/>' },
    { key: "speedLvl", zh: "引擎強化", en: "Thrusters", descZh: "+8% 移速", descEn: "+8% Speed", accent: "#00f3ff",
      icon: '<path d="M3 8h9a3 3 0 1 0-3-3M2 12h14a3 3 0 1 1-3 3M4 16h7a2.5 2.5 0 1 1-2.5 2.5"/>' },
    { key: "greedLvl", zh: "財富增幅", en: "Greed", descZh: "+20% 星幣", descEn: "+20% Coins", accent: "#ffee00",
      icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 6.5v11M15 8.6c-.7-1-1.8-1.4-3-1.4-1.9 0-3.2 1-3.2 2.4 0 3.4 6.6 1.8 6.6 4.4 0 1.4-1.5 2.4-3.4 2.4-1.3 0-2.5-.5-3.2-1.5"/>' },
    { key: "critLvl", zh: "暴擊瞄準", en: "Crit Rate", descZh: "+5% 暴擊", descEn: "+5% Crit", accent: "#b829ff",
      icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>' },
    { key: "shieldLvl", zh: "護盾核心", en: "Shield", descZh: "+20 護盾", descEn: "+20 Shield", accent: "#00ff9d",
      icon: '<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"/><path d="m8.5 12 2.5 2.5 4.5-4.5"/>' }
  ];
  const infinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
  const coins = Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0));
  box.innerHTML = "";
  ups.forEach(u => {
    const def = (typeof ArmorySys !== "undefined" && ArmorySys.def(u.key)) ||
      { key: u.key, base: 100, max: 15 };
    const max = def.max;
    const lvl = Math.max(0, Math.min(max, Math.floor(Number(SaveSys.data[u.key]) || 0)));
    const maxed = lvl >= max;
    const quote = want => (typeof ArmorySys !== "undefined" && ArmorySys.quote)
      ? ArmorySys.quote(def, lvl, coins, want, infinite)
      : { count: maxed ? 0 : Math.min(want, max - lvl), total: 0, room: Math.min(want, max - lvl), maxed, shortfall: 0 };
    const q1 = quote(1), q10 = quote(10);
    const nextCost = maxed ? 0 : ((typeof ArmorySys !== "undefined" && ArmorySys.costAt)
      ? ArmorySys.costAt(def, lvl) : 0);
    const label = (q, want) => maxed
      ? t("armory_max")
      : "×" + (q.count > 0 ? q.count : want) + " · ₵" + (q.count > 0 ? q.total : nextCost);
    const card = document.createElement("div");
    card.className = "card armory-card" + (maxed ? " armory-maxed" : "");
    card.style.setProperty("--card-accent", u.accent);
    card.innerHTML = `
      <div class="shop-head"><span class="shop-icon"><svg class="neon-icon" viewBox="0 0 24 24">${u.icon}</svg></span><h3 class="shop-title">${isEn ? u.en : u.zh}</h3><span class="tag">Lv.${lvl}/${max}${maxed ? " " + t("armory_max") : ""}</span></div>
      <p class="shop-desc">${isEn ? u.descEn : u.descZh}</p>
      <div class="armory-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${lvl}"><div class="armory-progress-fill" style="width:${max ? Math.round(lvl / max * 100) : 100}%"></div></div>
      <div class="armory-buy-row">
        <button type="button" class="armory-buy-btn${maxed ? " armory-buy-max" : ""}" data-buy="1" ${maxed || _armoryBuying ? "disabled" : ""}>${label(q1, 1)}</button>
        <button type="button" class="armory-buy-btn${maxed ? " armory-buy-max" : ""}" data-buy="10" ${maxed || _armoryBuying ? "disabled" : ""}>${label(q10, 10)}</button>
      </div>`;
    card.querySelectorAll(".armory-buy-btn").forEach(btn => {
      btn.onclick = () => {
        if (_armoryBuying) return;
        const want = parseInt(btn.dataset.buy, 10) || 1;
        // Fresh read at click time: coins/level/infinite may have
        // changed since render (AFK claim, god toggle, other buys).
        const freshDef = (typeof ArmorySys !== "undefined" && ArmorySys.def(u.key)) || def;
        const freshLvl = Math.max(0, Math.min(freshDef.max,
          Math.floor(Number(SaveSys.data[u.key]) || 0)));
        const freshCoins = Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0));
        const freshInfinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
        const q = (typeof ArmorySys !== "undefined" && ArmorySys.quote)
          ? ArmorySys.quote(freshDef, freshLvl, freshCoins, want, freshInfinite)
          : { count: 0, total: 0, room: 0, maxed: freshLvl >= freshDef.max, shortfall: 0 };
        if (q.maxed || freshLvl >= freshDef.max) {
          if (typeof NeonUI !== "undefined") NeonUI.toast(t("armory_capped"), "gold");
          renderShop();
          return;
        }
        if (q.count <= 0) {
          AudioSys.playHit();
          if (typeof NeonUI !== "undefined") {
            NeonUI.toast(t("armory_short") + Math.max(0, q.shortfall), "danger");
          }
          renderShop(); // refresh labels with the fresh balance
          return;
        }
        _armoryBuying = true;
        box.querySelectorAll(".armory-buy-btn").forEach(b => { b.disabled = true; });
        try {
          if (!freshInfinite) {
            SaveSys.data.coins = Math.max(0, Math.min(999999999, freshCoins - q.total));
          }
          SaveSys.data[u.key] = Math.min(freshDef.max, freshLvl + q.count);
          SaveSys.save();
          AudioSys.playPowerup();
          if (q.count < want && typeof NeonUI !== "undefined") {
            NeonUI.toast(t("armory_short") + Math.max(0, q.shortfall), "gold");
          }
        } finally {
          _armoryBuying = false;
        }
        renderShop();
        updateMenuText();
      };
    });
    box.appendChild(card);
  });
  renderChaosArmoryCards(box, isEn);
  syncArmoryCollapse();
  updateMenuText();
}

// uifix3: SPLICE/HEAT/GHOST enhancement moved from the
// lobby front into ARMORY, same card style as permanent
// upgrades. Levels persist in SaveSys.data.chaosEnh (existing
// purchases preserved). The mod card also hosts the mod
// pre-picker: pick up to 3 mods here on the start screen; they
// apply automatically in battle with no in-battle UI.
function renderChaosArmoryCards(box, isEn) {
  if (!box || typeof CHAOS_ENH_DEFS === "undefined" ||
      typeof chaosEnhLevels !== "function") return;
  const accents = { splice: "#00ff9d",
    heat: "#ff8a00", ghost: "#b8f4ff" };
  const quoteChaos = (id, lvl, coins, want, infinite) => {
    const room = Math.min(want, chaosEnhMax(id) - lvl);
    let count = 0, total = 0;
    while (count < room) {
      const c = chaosEnhCost(id, lvl + count);
      if (!infinite && total + c > coins) break;
      total += c; count++;
    }
    const shortfall = count < room
      ? chaosEnhCost(id, lvl + count) - (coins - total) : 0;
    return { count, total, room, shortfall: Math.max(0, shortfall) };
  };
  CHAOS_ENH_DEFS.forEach(def => {
    const lvl = chaosEnhLevels(SaveSys.data.chaosEnh)[def.id];
    const maxed = lvl >= def.max;
    const infinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
    const coins = Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0));
    const desc = chaosEnhDescribe(def.id, lvl, isEn);
    const q1 = quoteChaos(def.id, lvl, coins, 1, infinite);
    const q10 = quoteChaos(def.id, lvl, coins, 10, infinite);
    const label = (q, want) => maxed ? t("armory_max")
      : "×" + (q.count > 0 ? q.count : want) + " · ₵" +
        (typeof fmtCompact === "function"
          ? fmtCompact(q.count > 0 ? q.total : chaosEnhCost(def.id, lvl))
          : (q.count > 0 ? q.total : chaosEnhCost(def.id, lvl)));
    const card = document.createElement("div");
    card.className = "card armory-card chaos-armory-card" +
      (maxed ? " armory-maxed" : "");
    card.dataset.chaosEnh = def.id;
    card.style.setProperty("--card-accent", accents[def.id] || "#00f3ff");
    card.innerHTML = `
      <div class="shop-head"><span class="shop-icon chaos-armory-ico">${typeof NeonIcon === "function" ? NeonIcon(def.icon) : ""}</span><h3 class="shop-title">${isEn ? def.en : def.zh}</h3><span class="tag">Lv.${lvl}/${def.max}${maxed ? " " + t("armory_max") : ""}</span></div>
      <p class="shop-desc">${desc.cur}</p>
      ${maxed ? "" : `<p class="shop-desc chaos-next">→ Lv.${lvl + 1}: ${desc.next}</p>`}
      <div class="armory-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${def.max}" aria-valuenow="${lvl}"><div class="armory-progress-fill" style="width:${Math.round(lvl / def.max * 100)}%"></div></div>
      <div class="armory-buy-row">
        <button type="button" class="armory-buy-btn${maxed ? " armory-buy-max" : ""}" data-buy="1" ${maxed || _armoryBuying ? "disabled" : ""}>${label(q1, 1)}</button>
        <button type="button" class="armory-buy-btn${maxed ? " armory-buy-max" : ""}" data-buy="10" ${maxed || _armoryBuying ? "disabled" : ""}>${label(q10, 10)}</button>
      </div>`;
    card.querySelectorAll(".armory-buy-btn").forEach(btn => {
      btn.onclick = () => {
        if (_armoryBuying) return;
        const want = parseInt(btn.dataset.buy, 10) || 1;
        const freshLvl = chaosEnhLevels(SaveSys.data.chaosEnh)[def.id];
        const freshCoins = Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0));
        const freshInfinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
        const q = quoteChaos(def.id, freshLvl, freshCoins, want, freshInfinite);
        if (freshLvl >= def.max) {
          if (typeof NeonUI !== "undefined") NeonUI.toast(t("armory_capped"), "gold");
          renderShop();
          return;
        }
        if (q.count <= 0) {
          AudioSys.playHit();
          if (typeof NeonUI !== "undefined")
            NeonUI.toast(t("armory_short") + q.shortfall, "danger");
          renderShop();
          return;
        }
        _armoryBuying = true;
        try {
          if (!freshInfinite)
            SaveSys.data.coins = Math.max(0, Math.min(999999999, freshCoins - q.total));
          if (!SaveSys.data.chaosEnh || typeof SaveSys.data.chaosEnh !== "object")
            SaveSys.data.chaosEnh = {};
          SaveSys.data.chaosEnh[def.id] =
            Math.min(def.max, freshLvl + q.count);
          SaveSys.save();
          AudioSys.playPowerup();
          if (q.count < want && typeof NeonUI !== "undefined")
            NeonUI.toast(t("armory_short") + q.shortfall, "gold");
        } finally { _armoryBuying = false; }
        renderShop();
        updateMenuText();
      };
    });
    if (def.id === "splice") card.appendChild(buildSpliceGenePicker(isEn));
    box.appendChild(card);
  });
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
  const combo = (typeof chaosGeneSplice === "function")
    ? chaosGeneSplice(picks) : null;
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
    b.textContent = (pickedAt >= 0 ? (pickedAt + 1) + " " : "") +
      (isEn ? g.en : g.zh);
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
    ? "Applies automatically in battle — no mid-battle picking."
    : "戰鬥自動生效，唔使戰鬥中途揀。";
  wrap.appendChild(note);
  return wrap;
}

let _consViewSkinId = null;
const _LOCK_SVG = '<svg class="neon-icon" viewBox="0 0 24 24" style="width:15px;height:15px" aria-hidden="true"><rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

function renderConstellationPanel(skinId) {
  const panel = document.getElementById("constellation-panel");
  if (!panel || typeof ConstellationSys === "undefined") return;
  const skin = HULL_SKINS.find(s => s.id === skinId) || HULL_SKINS[0];
  _consViewSkinId = skin.id;
  const isEn = SaveSys.data.lang === "en";
  const unlocked = SaveSys.data.unlockedSkins.includes(skin.id);
  const lvl = unlocked ? ConstellationSys.levelOf(skin.id) : 0;
  const cleanName = (isEn ? skin.nameEn : skin.nameZh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
  const pips = Array.from({ length: 6 }, (_, i) =>
    `<span class="cons-pip${i < lvl ? " on" : ""}"></span>`).join("");
  const spd = Math.round((skin.spdBonus || 0) * 100);
  const dmg = Math.round((skin.dmgBonus || 0) * 100);
  const stats = `<div class="cons-stats">` +
    `<span class="cons-stat"><b>${skin.rarity || "BASE"}</b></span>` +
    `<span class="cons-stat">${t("cons_stats_spd")} <b>+${spd}%</b></span>` +
    `<span class="cons-stat">${t("cons_stats_dmg")} <b>+${dmg}%</b></span>` +
    `<span class="cons-stat"><b>C${lvl}/6</b></span></div>`;
  const hint = unlocked ? "" :
    `<div class="cons-locked-hint">◇ ${t("cons_locked")} · ${t("cons_unlock_hint")}</div>`;
  const nodes = ConstellationSys.nodes(skin.id).map((n, i) => {
    const on = unlocked && lvl >= i + 1;
    const next = unlocked && lvl < 6 && i === lvl;
    return `<div class="cons-node${on ? " on" : ""}${next ? " next" : ""}">
      <span class="cons-node-lvl">C${i + 1}</span>
      <span class="cons-node-body"><strong>${isEn ? n.en : n.zh}${next ? `<span class="cons-node-next-tag">${t("cons_next")}</span>` : ""}</strong><small>${isEn ? n.de : n.dz}</small></span>
      <span class="cons-node-state">${on ? (typeof NeonIcon === "function" ? NeonIcon("check", "nicon-sm") : "◆") : next ? "◇" : _LOCK_SVG}</span>
    </div>`;
  }).join("");
  panel.style.setProperty("--skin-color", skin.color);
  const collapsed = uiCollapsed("constellation");
  panel.innerHTML = `
    <button type="button" class="cons-head cons-head-toggle" id="cons-collapse-btn"
      aria-expanded="${collapsed ? "false" : "true"}" aria-controls="cons-collapse-body"
      title="${t(collapsed ? "section_expand" : "section_collapse")}">
      <span class="cons-title">${typeof NeonIcon === "function" ? NeonIcon("constellation") : ""} ${t("cons_title")}</span>
      <span class="cons-plane">${cleanName}</span>
      <span class="cons-level">${unlocked ? "C" + lvl + "/6" + (lvl >= 6 ? " " + t("cons_max") : "") : t("cons_locked")}</span>
      <span class="cons-pips">${pips}</span>
      <span class="collapse-chevron" aria-hidden="true">▾</span>
    </button>
    ${stats}
    <div class="cons-bullet-line" style="font-family:var(--font-mono);font-size:.72rem;color:var(--accent);padding:2px 10px 6px">${t("cons_bullet")}: ${bulletIdentityLabel(skin.id, isEn ? "en" : "zh")}</div>
    <div class="collapsible-body${collapsed ? " collapsed" : ""}" id="cons-collapse-body"><div>
      ${hint}
      <div class="cons-nodes">${nodes}</div>
    </div></div>`;
  const consBtn = document.getElementById("cons-collapse-btn");
  if (consBtn) consBtn.onclick = () => {
    setUiCollapsed("constellation", !uiCollapsed("constellation"));
    renderConstellationPanel(skin.id);
  };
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
        ? `<span class="skin-cons">C${lvl}/6 ${typeof NeonIcon === "function" ? NeonIcon("core") : "◎"}${(typeof planeUpgLevels === "function" ? planeUpgLevels(SaveSys.data, skin.id).core : 0)} ${typeof NeonIcon === "function" ? NeonIcon("engine") : ""}${(typeof planeUpgLevels === "function" ? planeUpgLevels(SaveSys.data, skin.id).engine : 0)}</span><span class="cons-pips">${pips}</span>`
        : `<span class="skin-lock" aria-label="${t("cons_locked")}">${typeof NeonIcon === "function" ? NeonIcon("lock", "nicon-sm") : "◇"}</span><span class="skin-cons">${skin.cost ? "₵" + (typeof fmtCompact === "function" ? fmtCompact(skin.cost) : skin.cost) : (skin.rarity || "")}</span>`);
    chip.style.setProperty("--skin-color", skin.color);
    if (unlocked) chip.style.borderColor = skin.color;
    chip.onclick = () => {
      renderConstellationPanel(skin.id);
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
          if (window.NeonLobby) { NeonLobby.refresh(); NeonLobby._renderUpgrades?.(); }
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
      if (window.NeonLobby) { NeonLobby.refresh(); NeonLobby._renderUpgrades?.(); }
      AudioSys.playPowerup();
    };
    bar.appendChild(chip);
  });
  renderConstellationPanel(_consViewSkinId || SaveSys.data.selectedSkin);
}
