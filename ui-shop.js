// ============================================================
// NEON OVERDRIVE ONLINE // ui-shop.js
// 商店 + 皮膚，由 ui.js 拆出
// ============================================================

function renderShop() {
  const box = document.getElementById("shop-container");
  if (!box || !SaveSys?.data) return;
  const isEn = SaveSys.data.lang === "en";
  const ups = [
    { key: "dmgLvl", zh: "火力強化", en: "Damage", descZh: "+15% 傷害", descEn: "+15% DMG", base: 100, accent: "#ff007f",
      icon: '<path d="M4 20 16.5 7.5M14 4l6 6M17 3l4 4-2.5 2.5L14.5 5.5Z"/><path d="M3 15l6 6M6 12l6 6"/>' },
    { key: "hpLvl", zh: "裝甲強化", en: "Hull HP", descZh: "+25 生命", descEn: "+25 HP", base: 120, accent: "#ff0055",
      icon: '<path d="M12 20s-7-4.3-9-9c-1.2-3 .6-6.5 3.8-6.5C9 4.5 11 6 12 7.5 13 6 15 4.5 17.2 4.5c3.2 0 5 3.5 3.8 6.5-2 4.7-9 9-9 9Z"/><path d="M5 12h4l1.5-3 2 5L14 12h5"/>' },
    { key: "speedLvl", zh: "引擎強化", en: "Thrusters", descZh: "+8% 移速", descEn: "+8% Speed", base: 90, accent: "#00f3ff",
      icon: '<path d="M3 8h9a3 3 0 1 0-3-3M2 12h14a3 3 0 1 1-3 3M4 16h7a2.5 2.5 0 1 1-2.5 2.5"/>' },
    { key: "greedLvl", zh: "財富增幅", en: "Greed", descZh: "+20% 星幣", descEn: "+20% Coins", base: 150, accent: "#ffee00",
      icon: '<circle cx="12" cy="12" r="8.5"/><path d="M12 6.5v11M15 8.6c-.7-1-1.8-1.4-3-1.4-1.9 0-3.2 1-3.2 2.4 0 3.4 6.6 1.8 6.6 4.4 0 1.4-1.5 2.4-3.4 2.4-1.3 0-2.5-.5-3.2-1.5"/>' },
    { key: "critLvl", zh: "暴擊瞄準", en: "Crit Rate", descZh: "+5% 暴擊", descEn: "+5% Crit", base: 130, accent: "#b829ff",
      icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>' },
    { key: "shieldLvl", zh: "護盾核心", en: "Shield", descZh: "+20 護盾", descEn: "+20 Shield", base: 110, accent: "#00ff9d",
      icon: '<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"/><path d="m8.5 12 2.5 2.5 4.5-4.5"/>' }
  ];
  box.innerHTML = "";
  ups.forEach(u => {
    const lvl = SaveSys.data[u.key] || 0;
    const cost = Math.round(u.base * Math.pow(1.55, lvl));
    const card = document.createElement("button");
    card.type = "button";
    card.className = "card armory-card";
    card.style.setProperty("--card-accent", u.accent);
    card.innerHTML = `
      <div class="shop-head"><span class="shop-icon"><svg class="neon-icon" viewBox="0 0 24 24">${u.icon}</svg></span><h3 class="shop-title">${isEn ? u.en : u.zh}</h3><span class="tag">Lv.${lvl}</span></div>
      <p class="shop-desc">${isEn ? u.descEn : u.descZh}</p>
      <div class="price">${t("shop_buy")}${cost}</div>`;
    card.onclick = () => {
      if (!GodMode.infiniteCoins && SaveSys.data.coins < cost) { AudioSys.playHit(); return; }
      if (!GodMode.infiniteCoins) SaveSys.data.coins -= cost;
      SaveSys.data[u.key] = lvl + 1;
      SaveSys.save();
      AudioSys.playPowerup();
      renderShop();
      updateMenuText();
    };
    box.appendChild(card);
  });
  updateMenuText();
}

let _consViewSkinId = null;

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
  const nodes = ConstellationSys.nodes(skin.id).map((n, i) => {
    const on = unlocked && lvl >= i + 1;
    return `<div class="cons-node${on ? " on" : ""}">
      <span class="cons-node-lvl">C${i + 1}</span>
      <span class="cons-node-body"><strong>${isEn ? n.en : n.zh}</strong><small>${isEn ? n.de : n.dz}</small></span>
      <span class="cons-node-state">${on ? "⬢" : "🔒"}</span>
    </div>`;
  }).join("");
  panel.style.setProperty("--skin-color", skin.color);
  panel.innerHTML = `
    <div class="cons-head">
      <span class="cons-title">${t("cons_title")}</span>
      <span class="cons-plane">${cleanName}</span>
      <span class="cons-level">${unlocked ? "C" + lvl + (lvl >= 6 ? " " + t("cons_max") : "") : t("cons_locked")}</span>
      <span class="cons-pips">${pips}</span>
    </div>
    <div class="cons-nodes">${nodes}</div>`;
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
    const cleanName = (isEn ? skin.nameEn : skin.nameZh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
    const pips = Array.from({ length: 6 }, (_, i) =>
      `<span class="cons-pip${i < lvl ? " on" : ""}"></span>`).join("");
    chip.innerHTML = `<span class="skin-dot"></span><span class="skin-name">${cleanName}</span>` +
      `<span class="skin-cons">${unlocked ? "C" + lvl : "🔒"}</span><span class="cons-pips">${pips}</span>`;
    chip.style.setProperty("--skin-color", skin.color);
    if (unlocked) chip.style.borderColor = skin.color;
    chip.onclick = () => {
      renderConstellationPanel(skin.id);
      if (!unlocked) { AudioSys.playHit(); return; }
      SaveSys.data.selectedSkin = skin.id;
      SaveSys.save();
      renderSkins();
      AudioSys.playPowerup();
    };
    bar.appendChild(chip);
  });
  renderConstellationPanel(_consViewSkinId || SaveSys.data.selectedSkin);
}
