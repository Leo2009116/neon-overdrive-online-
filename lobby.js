// ============================================================
// NEON OVERDRIVE ONLINE // lobby.js  (20261215-uifix7)
// Start-screen lobby: hero plane centre stage, ONE PLAY +
// single mode selector, plane/core/thruster skin panel with
// minimalist line-art selection pics (decor.js lineArtSVG).
// uifix3: system slots REMOVED from the
// lobby front — their enhancement lives in ARMORY (ui-shop.js)
// and splice genes are pre-picked there. Cyberpunk angular
// accents + Genshin calm + PUBG lobby; original NEON only.
// AI art: NVIDIA flux.2-klein-4b only, WebP embedded as data
// URIs (push route is UTF-8 only); every asset is optional —
// the lobby renders fine if an image fails to decode.
// ============================================================
"use strict";

// ----- AI assets (flux.2-klein-4b, compressed WebP) -----
const NEON_AI_ASSETS = {
  lobbyBg: "data:image/webp;base64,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",
};
window.NeonLobbyAssets = (() => {
  const imgs = {};
  for (const [k, src] of Object.entries(NEON_AI_ASSETS)) {
    try {
      const im = new Image();
      im.decoding = "async";
      im.src = src;
      imgs[k] = im;
    } catch (e) { /* procedural fallback everywhere */ }
  }
  return {
    img: k => (imgs[k] && imgs[k].complete && imgs[k].naturalWidth > 0) ? imgs[k] : null,
  };
})();

const NeonLobby = {
  mode: "classic",
  _raf: 0,
  _built: false,
  // uifix12 plane carousel: fractional scroll position, target
  // index, previewed plane (locked preview != selected plane).
  _carPos: 0, _carTarget: 0, _carDrag: null, _previewId: null,

  isEn() { return typeof SaveSys !== "undefined" && SaveSys.data?.lang === "en"; },
  coins() { return Math.max(0, Math.floor(Number(SaveSys?.data?.coins) || 0)); },
  fmt(n) { return typeof fmtCompact === "function" ? fmtCompact(n) : String(n); },

  MODES: [
    { id: "classic", icon: "swords", zh: "經典波次", en: "Classic",
      dz: "經典波次 + 大Boss · 每 5 波出首領", de: "Classic waves + boss every 5" },
    { id: "daily", icon: "bolt", zh: "90秒每日", en: "Daily 90s",
      dz: "90 秒每日挑戰 · 種子鎖定", de: "90s daily challenge · locked seed" },
    { id: "coop", icon: "boss", zh: "Co-op Boss", en: "Co-op Boss",
      dz: "打 Boss 弱點 · 格擋反射雷射", de: "Hit the weak point · parry the laser" },
    { id: "mirror", icon: "mirror", zh: "鏡像Boss", en: "Mirror Boss",
      dz: "鏡像複製你嘅 build 嚟打你", de: "Mirror copies your build" },
    { id: "ghost", icon: "ghost", zh: "幽靈艦隊", en: "Ghost Fleet",
      dz: "90 秒擊破幽靈 build 拎碎片", de: "Break the ghost build in 90s" },
    { id: "mp", icon: "globe", zh: "聯機", en: "Online",
      dz: "多人團隊對戰 · PVE + PVP", de: "Multiplayer team battle" }
  ],

  init() {
    if (this._built) { this.refresh(); return; }
    const overlay = document.getElementById("menu-overlay");
    const panel = overlay?.querySelector(".panel");
    const startBtn = document.getElementById("start-btn");
    if (!overlay || !panel || !startBtn) return;
    this._built = true;
    overlay.classList.add("lobby-overlay");
    panel.classList.add("lobby-panel");
    // AI lobby backdrop (optional layer over the CSS gradient).
    const bg = document.createElement("div");
    bg.className = "lobby-bg";
    bg.style.backgroundImage = `url("${NEON_AI_ASSETS.lobbyBg}")`;
    overlay.prepend(bg);

    const $ = id => document.getElementById(id);
    const topBar = panel.querySelector(".top-bar");
    const coinsRow = panel.querySelector(".menu-top-coins");
    const mapPicker = $("menu-map-select");
    const skinBar = $("skin-selector-bar");
    const consPanel = $("constellation-panel");
    const modeCard = panel.querySelector(".mode-card");
    const armoryBtn = $("armory-collapse-btn");
    const armoryBody = $("armory-collapse-body");
    // Legacy section labels + mode card: superseded by lobby zones.
    panel.querySelectorAll(".section-label").forEach(el => {
      if (el.id !== "armory-collapse-btn") el.classList.add("lobby-hide");
    });
    if (modeCard) modeCard.classList.add("lobby-hide");
    // Chaos wall-of-buttons + decorative slots: replaced below.
    $("chaos-menu-row")?.classList.add("lobby-hide");
    $("open-mp-btn-2")?.classList.add("lobby-hide");
    $("deploy-hint")?.classList.add("lobby-hide");

    // ----- hero stage -----
    const hero = document.createElement("section");
    hero.className = "lobby-hero";
    hero.innerHTML = `
      <div class="lobby-hero-frame" id="lobby-hero-frame" tabindex="0" role="listbox"
          aria-label="Plane carousel: swipe horizontally to change plane">
        <canvas id="lobby-hero-canvas" width="720" height="220"
          aria-label="Plane carousel preview"></canvas>
        <button type="button" class="lobby-car-arrow lobby-car-prev" id="lobby-car-prev" aria-label="Previous plane"></button>
        <button type="button" class="lobby-car-arrow lobby-car-next" id="lobby-car-next" aria-label="Next plane"></button>
        <button type="button" class="lobby-skin-btn" id="lobby-skin-btn"></button>
      </div>
      <div class="lobby-hero-meta">
        <div class="lobby-hero-name" id="lobby-hero-name">—</div>
        <div class="lobby-hero-stats" id="lobby-hero-stats"></div>
        <button type="button" class="lobby-hero-unlock hidden" id="lobby-hero-unlock"></button>
        <div class="lobby-car-dots" id="lobby-car-dots"></div>
      </div>`;
    // ----- mode selector (one control) -----
    const modeWrap = document.createElement("div");
    modeWrap.className = "lobby-mode";
    modeWrap.innerHTML = `
      <div class="lobby-mode-seg" id="lobby-mode-seg" role="tablist"></div>
      <div class="lobby-mode-desc" id="lobby-mode-desc"></div>`;
    // ----- play row -----
    const playRow = document.createElement("div");
    playRow.className = "lobby-play-row";
    const buildBtn = document.createElement("button");
    buildBtn.type = "button";
    buildBtn.className = "lobby-util-btn";
    buildBtn.id = "lobby-build-btn";
    buildBtn.title = "Build Code";
    buildBtn.setAttribute("aria-label", "Build Code");
    buildBtn.innerHTML = typeof NeonIcon === "function" ? NeonIcon("link") : "LINK";
    buildBtn.onclick = () => { if (typeof NeonChaos !== "undefined") NeonChaos.buildCodeFlow(); };

    // Assemble in lobby order: top, coins, hero, mode, map,
    // PLAY, armory (uifix8: bottom dock removed; draw +
    // achievements live in the top utility row). Moved, never
    // cloned, so every existing binding keeps working.
    const order = [topBar, coinsRow, hero, modeWrap];
    order.forEach(el => { if (el) panel.appendChild(el); });
    if (mapPicker) { mapPicker.classList.add("lobby-map"); panel.appendChild(mapPicker); }
    panel.appendChild(playRow);
    playRow.appendChild(startBtn);
    playRow.appendChild(buildBtn);
    if (armoryBtn) panel.appendChild(armoryBtn);
    if (armoryBody) panel.appendChild(armoryBody);
    // Skin bar + constellation live inside the skin sheet now.
    this._buildSheet(skinBar, consPanel);
    this._buildModeSeg();
    $("lobby-skin-btn").onclick = () => this.openSheet();
    this._initCarousel(hero);
    // PLAY dispatches by selected mode; classic falls through
    // to the original start-btn binding untouched.
    startBtn.addEventListener("click", e => {
      if (this.mode === "classic") return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (typeof AudioSys !== "undefined") AudioSys.init?.();
      if (this.mode === "mp") { $("open-mp-btn-2")?.click(); return; }
      if (typeof NeonChaos === "undefined") return;
      if (this.mode === "ghost") NeonChaos.ghostFleetFlow();
      else NeonChaos.startMode(this.mode);
    }, true);
    this.refresh();
    this._startHeroLoop();
  },

  _buildModeSeg() {
    const seg = document.getElementById("lobby-mode-seg");
    if (!seg) return;
    seg.innerHTML = "";
    for (const m of this.MODES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lobby-mode-chip" + (m.id === this.mode ? " on" : "");
      b.dataset.mode = m.id;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", m.id === this.mode ? "true" : "false");
      b.innerHTML = `<span class="lobby-mode-ico">${typeof NeonIcon === "function" ? NeonIcon(m.icon) : ""}</span><span>${this.isEn() ? m.en : m.zh}</span>`;
      b.onclick = () => {
        this.mode = m.id;
        if (typeof AudioSys !== "undefined") AudioSys.playPowerup?.();
        this._buildModeSeg();
        this._syncPlayLabel();
      };
      seg.appendChild(b);
    }
    const cur = this.MODES.find(m => m.id === this.mode) || this.MODES[0];
    const desc = document.getElementById("lobby-mode-desc");
    if (desc) desc.textContent = this.isEn() ? cur.de : cur.dz;
    this._syncPlayLabel();
  },
  _syncPlayLabel() {
    const btn = document.getElementById("start-btn");
    if (!btn) return;
    const cur = this.MODES.find(m => m.id === this.mode) || this.MODES[0];
    const ico = typeof NeonIcon === "function" ? NeonIcon(this.mode === "mp" ? "globe" : "play") : "▶";
    btn.innerHTML = this.mode === "mp"
      ? `${ico} ${this.isEn() ? "ENTER LOBBY" : "進入聯機大廳"}`
      : `${ico} ${this.isEn() ? "PLAY" : "出擊"} · ${this.isEn() ? cur.en : cur.zh}`;
  },

  // ----- bottom sheet (skin panel shell) -----
  _buildSheet(skinBar, consPanel) {
    if (document.getElementById("lobby-sheet")) return;
    const sheet = document.createElement("div");
    sheet.id = "lobby-sheet";
    sheet.className = "lobby-sheet hidden";
    sheet.innerHTML = `
      <div class="lobby-sheet-backdrop" data-close></div>
      <div class="lobby-sheet-panel" role="dialog" aria-modal="true">
        <div class="lobby-sheet-grab"></div>
        <div class="lobby-sheet-head">
          <div class="lobby-sheet-title" id="lobby-sheet-title"></div>
          <button type="button" class="lobby-sheet-x" data-close aria-label="Close">✕</button>
        </div>
        <div class="lobby-sheet-body" id="lobby-sheet-body"></div>
      </div>`;
    document.body.appendChild(sheet);
    sheet.querySelectorAll("[data-close]").forEach(el =>
      el.addEventListener("click", () => this.closeSheet()));
    // Park plane-selection nodes inside the sheet body holder so
    // renderSkins()/renderConstellationPanel() keep working.
    const holder = document.createElement("div");
    holder.id = "lobby-plane-holder";
    holder.className = "hidden";
    if (skinBar) holder.appendChild(skinBar);
    if (consPanel) holder.appendChild(consPanel);
    sheet.querySelector(".lobby-sheet-panel").appendChild(holder);
  },
  _sheet(title, buildBody) {
    const sheet = document.getElementById("lobby-sheet");
    const body = document.getElementById("lobby-sheet-body");
    const holder = document.getElementById("lobby-plane-holder");
    if (!sheet || !body) return;
    document.getElementById("lobby-sheet-title").textContent = title;
    // Park the plane holder back on the panel first: clearing
    // body would otherwise destroy skin-bar/constellation nodes.
    if (holder) {
      holder.classList.add("hidden");
      sheet.querySelector(".lobby-sheet-panel").appendChild(holder);
    }
    body.innerHTML = "";
    buildBody(body);
    sheet.classList.remove("hidden");
  },
  closeSheet() {
    document.getElementById("lobby-sheet")?.classList.add("hidden");
    this.refresh();
  },

  // ----- plane selection + per-plane core/engine upgrades -----
  // uifix5: no core/thruster skin tabs or pattern choice; each
  // plane's own core/engine grow by upgrade, colour follows it.
  openSheet() {
    const en = this.isEn();
    this._sheet(en ? "Plane · Core/Engine Upgrades" : "飛機 · 核心/引擎升級", body => {
      const content = document.createElement("div");
      content.className = "lobby-skin-content";
      const holder = document.getElementById("lobby-plane-holder");
      if (holder) { holder.classList.remove("hidden"); content.appendChild(holder); }
      const upg = document.createElement("div");
      upg.id = "lobby-upg-holder";
      content.appendChild(upg);
      body.appendChild(content);
      if (typeof renderSkins === "function") renderSkins();
      this._renderUpgrades();
    });
  },
  _renderUpgrades() {
    const holder = document.getElementById("lobby-upg-holder");
    if (!holder || typeof planeUpgLevels !== "function") return;
    const en = this.isEn();
    const d = SaveSys.data;
    const skin = HULL_SKINS.find(x => x.id === d.selectedSkin) || HULL_SKINS[0];
    const pal = planePalette(skin.id);
    const upg = planeUpgLevels(d, skin.id);
    const clean = (en ? skin.nameEn : skin.nameZh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
    const trackCard = track => {
      const lvl = upg[track];
      const desc = planeUpgDescribe(track, lvl, en);
      const maxed = lvl >= PLANE_UPG_MAX;
      let cost10 = 0, lv10 = 0;
      for (let l = lvl; l < PLANE_UPG_MAX && lv10 < 10; l++) { cost10 += planeUpgCost(l); lv10++; }
      const title = (typeof NeonIcon === "function" ? NeonIcon(track === "core" ? "core" : "engine") : "") + " " +
        (track === "core" ? (en ? "Core" : "核心") : (en ? "Engine" : "引擎"));
      const pips = Array.from({ length: PLANE_UPG_MAX },
        (_, i) => `<span class="lobby-upg-pip${i < lvl ? " on" : ""}"></span>`).join("");
      return `<div class="lobby-upg-card" style="--upg-color:${pal.primary}">
        <div class="lobby-upg-head"><strong>${title} Lv${lvl}/${PLANE_UPG_MAX}</strong>
        <span class="lobby-upg-pips">${pips}</span></div>
        <div class="lobby-upg-now">${desc.cur}</div>
        <div class="lobby-upg-next">${maxed ? desc.next : "→ " + desc.next}</div>
        <div class="lobby-upg-btns">
          <button type="button" data-upg="${track}" data-n="1" ${maxed ? "disabled" : ""}>${maxed ? "MAX" : (en ? "Upgrade" : "升級") + " ₵" + this.fmt(planeUpgCost(lvl))}</button>
          <button type="button" data-upg="${track}" data-n="10" ${maxed ? "disabled" : ""}>×${lv10} ₵${this.fmt(cost10)}</button>
        </div></div>`;
    };
    holder.innerHTML =
      `<div class="lobby-upg-title" style="color:${pal.primary}">${clean} · ${en ? "colour follows the plane" : "顏色跟機體"}</div>` +
      `<div class="lobby-upg-grid">${trackCard("core")}${trackCard("engine")}</div>`;
    holder.querySelectorAll("[data-upg]").forEach(btn => {
      btn.onclick = () => {
        const track = btn.dataset.upg;
        const n = Math.max(1, Math.min(10, Number(btn.dataset.n) || 1));
        const infinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
        const cur = planeUpgLevels(d, skin.id);
        let lvl = cur[track], bought = 0;
        while (bought < n && lvl < PLANE_UPG_MAX) {
          const cost = planeUpgCost(lvl);
          if (!infinite && this.coins() < cost) {
            if (bought === 0 && typeof NeonUI !== "undefined")
              NeonUI.toast((en ? "Need ₵" : "星幣不足 ₵") + this.fmt(cost - this.coins()), "danger");
            break;
          }
          if (!infinite) d.coins = Math.max(0, this.coins() - cost);
          lvl++; bought++;
        }
        if (bought > 0) {
          if (!d.planeUpgrades || typeof d.planeUpgrades !== "object") d.planeUpgrades = {};
          d.planeUpgrades[skin.id] = { core: cur.core, engine: cur.engine, [track]: lvl };
          SaveSys.save();
          if (typeof AudioSys !== "undefined") AudioSys.playPowerup?.();
          if (typeof updateMenuText === "function") updateMenuText();
          if (typeof renderSkins === "function") renderSkins();
        }
        this._renderUpgrades();
        this.refresh();
      };
    });
  },


  // ----- uifix12: horizontal plane carousel -----
  // Planes form a horizontal scrolling strip: centre large,
  // neighbours peeking smaller/faded. Swipe/drag/wheel/arrows/
  // keyboard scroll; snap selects owned planes, locked planes
  // preview only (selected plane unchanged until unlocked).
  _carIndexOf(id) {
    const i = (typeof HULL_SKINS !== "undefined" ? HULL_SKINS : [])
      .findIndex(x => x.id === id);
    return i >= 0 ? i : 0;
  },
  _carSkin() {
    const list = typeof HULL_SKINS !== "undefined" ? HULL_SKINS : [];
    return list[Math.max(0, Math.min(list.length - 1, this._carTarget))] || list[0];
  },
  _carOwned(skin) {
    return !!skin && (SaveSys?.data?.unlockedSkins || []).includes(skin.id);
  },
  _initCarousel(hero) {
    const frame = hero.querySelector(".lobby-hero-frame");
    if (!frame) return;
    const prev = document.getElementById("lobby-car-prev");
    const next = document.getElementById("lobby-car-next");
    if (prev) prev.innerHTML = typeof NeonIcon === "function" ? NeonIcon("chevL") : "‹";
    if (next) next.innerHTML = typeof NeonIcon === "function" ? NeonIcon("chevR") : "›";
    if (prev) prev.onclick = e => { e.stopPropagation(); this._carGo(this._carTarget - 1); };
    if (next) next.onclick = e => { e.stopPropagation(); this._carGo(this._carTarget + 1); };
    const idx = this._carIndexOf(SaveSys?.data?.selectedSkin);
    this._carPos = idx; this._carTarget = idx;
    this._previewId = SaveSys?.data?.selectedSkin || null;
    const SPACING = 150; // logical px between planes (720-wide strip)
    frame.addEventListener("pointerdown", e => {
      if (e.target.closest("button")) return;
      this._carDrag = { id: e.pointerId, x: e.clientX, y: e.clientY,
        pos: this._carPos, moved: false, horiz: false };
      try { frame.setPointerCapture(e.pointerId); } catch (err) {}
    });
    frame.addEventListener("pointermove", e => {
      const d = this._carDrag;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      // Direction lock: vertical intent = lobby scroll, release.
      if (!d.horiz && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        this._carDrag = null; frame.classList.remove("dragging"); return;
      }
      if (Math.abs(dx) > 6) { d.horiz = true; d.moved = true; frame.classList.add("dragging"); }
      if (d.horiz) {
        const scale = 720 / Math.max(1, frame.clientWidth || 720);
        const max = (typeof HULL_SKINS !== "undefined" ? HULL_SKINS.length : 1) - 1;
        this._carPos = Math.max(-0.35, Math.min(max + 0.35,
          d.pos - (dx * scale) / SPACING));
        const near = Math.max(0, Math.min(max, Math.round(this._carPos)));
        if (near !== this._carTarget) { this._carTarget = near; this._carMeta(); }
      }
    });
    const endDrag = e => {
      const d = this._carDrag;
      if (!d || (e.pointerId !== undefined && e.pointerId !== d.id)) return;
      this._carDrag = null;
      frame.classList.remove("dragging");
      if (d.moved) this._carGo(Math.round(this._carPos));
    };
    frame.addEventListener("pointerup", endDrag);
    frame.addEventListener("pointercancel", endDrag);
    let wheelAt = 0;
    frame.addEventListener("wheel", e => {
      const now = performance.now();
      if (now - wheelAt < 220) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) < 8) return;
      wheelAt = now;
      e.preventDefault();
      this._carGo(this._carTarget + (delta > 0 ? 1 : -1));
    }, { passive: false });
    frame.addEventListener("keydown", e => {
      if (e.key === "ArrowLeft") { e.preventDefault(); this._carGo(this._carTarget - 1); }
      if (e.key === "ArrowRight") { e.preventDefault(); this._carGo(this._carTarget + 1); }
    });
    const unlockBtn = document.getElementById("lobby-hero-unlock");
    if (unlockBtn) unlockBtn.onclick = () => this._carUnlock();
  },
  _carGo(idx) {
    const max = (typeof HULL_SKINS !== "undefined" ? HULL_SKINS.length : 1) - 1;
    this._carTarget = Math.max(0, Math.min(max, Math.round(idx) || 0));
    const skin = this._carSkin();
    if (!skin) return;
    this._previewId = skin.id;
    if (this._carOwned(skin) && SaveSys.data.selectedSkin !== skin.id) {
      SaveSys.data.selectedSkin = skin.id;
      SaveSys.save();
      if (typeof AudioSys !== "undefined") AudioSys.playPowerup?.();
      if (typeof renderSkins === "function") renderSkins();
      if (typeof updateMenuText === "function") updateMenuText();
    }
    this._carMeta();
  },
  _carUnlock() {
    const skin = this._carSkin();
    if (!skin || this._carOwned(skin)) return;
    const en = this.isEn();
    if (!skin.cost) { // gacha-only hull
      document.getElementById("open-gacha-btn")?.click();
      return;
    }
    const infinite = typeof GodMode !== "undefined" && !!GodMode.infiniteCoins;
    const coins = this.coins();
    if (!infinite && coins < skin.cost) {
      if (typeof NeonUI !== "undefined") NeonUI.toast(
        (en ? "Need ₵" : "星幣不足 ₵") + this.fmt(skin.cost - coins), "danger");
      if (typeof AudioSys !== "undefined") AudioSys.playHit?.();
      return;
    }
    if (!infinite) SaveSys.data.coins = coins - skin.cost;
    SaveSys.data.unlockedSkins.push(skin.id);
    SaveSys.data.selectedSkin = skin.id;
    SaveSys.save();
    if (typeof AudioSys !== "undefined") AudioSys.playPowerup?.();
    if (typeof renderSkins === "function") renderSkins();
    if (typeof updateMenuText === "function") updateMenuText();
    this._carMeta();
  },
  _carMeta() { this.refresh(); },

  // ----- hero preview -----
refresh() {
    if (!this._built) return;
    const en = this.isEn();
    // Carousel preview plane (locked preview does not change the
    // selected/equipped plane). Fall back to selected on boot.
    if (!this._previewId) {
      this._previewId = SaveSys?.data?.selectedSkin || null;
      this._carTarget = this._carIndexOf(this._previewId);
      if (!this._carDrag) this._carPos = this._carTarget;
    }
    const skin = this._carSkin();
    const nameEl = document.getElementById("lobby-hero-name");
    const statsEl = document.getElementById("lobby-hero-stats");
    const skinBtn = document.getElementById("lobby-skin-btn");
    if (skinBtn) skinBtn.innerHTML = (typeof NeonIcon === "function" ? NeonIcon("plane") : "") + (en ? "Plane · Upgrades" : "飛機 · 升級");
    if (skin && nameEl) {
      const owned = this._carOwned(skin);
      const equipped = SaveSys?.data?.selectedSkin === skin.id;
      const clean = (en ? skin.nameEn : skin.nameZh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
      const cons = owned && typeof ConstellationSys !== "undefined"
        ? ConstellationSys.levelOf(skin.id) : 0;
      nameEl.innerHTML = `${clean} <span class="lobby-rarity" data-rarity="${skin.rarity || "BASE"}">${skin.rarity || "BASE"}</span>` +
        (owned ? "" : ` <span class="lobby-rarity" data-rarity="LOCK">${typeof NeonIcon === "function" ? NeonIcon("lock", "nicon-sm") : ""}${en ? "LOCKED" : "未解鎖"}</span>`);
      if (statsEl) {
        const upg = (typeof planeUpgLevels === "function")
          ? planeUpgLevels(SaveSys.data, skin.id) : { core: 0, engine: 0 };
        const pal = (typeof planePalette === "function")
          ? planePalette(skin.id) : { primary: "#00f3ff" };
        statsEl.innerHTML =
          `<span>C${cons}/6 ${"◆".repeat(cons)}${"◇".repeat(6 - cons)}</span>` +
          `<span>${en ? "SPD" : "速度"} +${Math.round((skin.spdBonus || 0) * 100)}%</span>` +
          `<span>${en ? "DMG" : "傷害"} +${Math.round((skin.dmgBonus || 0) * 100)}%</span>` +
          `<span style="color:${pal.primary}">${typeof NeonIcon === "function" ? NeonIcon("core") : "◎"} ${en ? "Core" : "核心"} Lv${upg.core}</span>` +
          `<span style="color:${pal.primary}">${typeof NeonIcon === "function" ? NeonIcon("engine") : ""} ${en ? "Engine" : "引擎"} Lv${upg.engine}</span>` +
          (equipped ? `<span style="color:#5fffc0">${en ? "EQUIPPED" : "已裝備"}</span>` : "");
      }
      const unlockBtn = document.getElementById("lobby-hero-unlock");
      if (unlockBtn) {
        unlockBtn.classList.toggle("hidden", owned);
        if (!owned) unlockBtn.innerHTML =
          (typeof NeonIcon === "function" ? NeonIcon("lock") : "") + " " +
          (skin.cost
            ? (en ? "Unlock ₵" : "解鎖 ₵") + this.fmt(skin.cost)
            : (en ? "Get from Draw" : "去抽獎取得"));
      }
      const dots = document.getElementById("lobby-car-dots");
      if (dots && typeof HULL_SKINS !== "undefined") {
        dots.innerHTML = HULL_SKINS.map((x, i) =>
          `<span class="lobby-car-dot${i === this._carTarget ? " on" : ""}"></span>`).join("") +
          `<span class="lobby-car-count">${this._carTarget + 1}/${HULL_SKINS.length} · ${en ? "swipe" : "左右捲動"}</span>`;
      }
    }
    this._buildModeSeg();
  },
  _startHeroLoop() {
    const canvas = document.getElementById("lobby-hero-canvas");
    if (!canvas || this._raf) return;
    const ctx = canvas.getContext("2d");
    const drawFrame = () => {
      this._raf = requestAnimationFrame(drawFrame);
      const overlay = document.getElementById("menu-overlay");
      if (!overlay || overlay.classList.contains("hidden") || document.hidden) return;
      // uifix12: horizontal plane strip on one canvas. Logical
      // 720x220; centre plane large, neighbours peek smaller and
      // faded. Backing = CSS size x DPR (quality-capped).
      const W = 720, H = 220, SPACING = 150;
      const cssW = canvas.clientWidth || 720;
      const cap = (typeof NeonQuality !== "undefined" && NeonQuality.cap)
        ? NeonQuality.cap() : 2.5;
      const scale = Math.max(1, Math.min(window.devicePixelRatio || 1, cap)) * cssW / W;
      const bw = Math.round(W * scale), bh = Math.round(H * scale);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw; canvas.height = bh;
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const now = performance.now();
      // Snap animation: ease fractional position to target.
      if (!this._carDrag && Math.abs(this._carPos - this._carTarget) > 0.001) {
        this._carPos += (this._carTarget - this._carPos) * 0.18;
        if (Math.abs(this._carPos - this._carTarget) <= 0.001)
          this._carPos = this._carTarget;
      }
      const list = typeof HULL_SKINS !== "undefined" ? HULL_SKINS : [];
      const centre = this._carSkin();
      if (centre) {
        const pal = (typeof planePalette === "function")
          ? planePalette(centre.id) : { primary: "#00f3ff", faint: "rgba(0,243,255,.14)" };
        const upg = (typeof planeUpgLevels === "function" && SaveSys?.data)
          ? planeUpgLevels(SaveSys.data, centre.id) : { core: 0, engine: 0 };
        ctx.save();
        ctx.strokeStyle = pal.faint; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(W / 2, H / 2, 80 + Math.sin(now * 0.002) * 3, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(W / 2, H / 2, 96 + Math.sin(now * 0.002 + 1) * 4, 0, Math.PI * 2); ctx.stroke();
        if (upg.core >= 6) {
          ctx.strokeStyle = pal.primary; ctx.globalAlpha = 0.35;
          ctx.setLineDash([6, 8]); ctx.lineDashOffset = -now * 0.02;
          ctx.beginPath(); ctx.arc(W / 2, H / 2, 62, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]); ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
      if (typeof NeonDecor === "undefined" || !NeonDecor.renderPlayerShip) return;
      // Draw far-to-near so the centre plane sits on top.
      const order = list.map((skin, i) => ({ skin, i, d: i - this._carPos }))
        .filter(o => Math.abs(o.d) <= 2.6)
        .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
      for (const { skin, d } of order) {
        const ad = Math.abs(d);
        const r = 62 - Math.min(34, ad * 20);
        const alpha = Math.max(0.22, 1 - ad * 0.34);
        const owned = this._carOwned(skin);
        const upg = (typeof planeUpgLevels === "function" && SaveSys?.data)
          ? planeUpgLevels(SaveSys.data, skin.id) : { core: 0, engine: 0 };
        const cons = owned && typeof ConstellationSys !== "undefined"
          ? ConstellationSys.levelOf(skin.id) : 0;
        ctx.save();
        ctx.globalAlpha = alpha * (owned ? 1 : 0.55);
        NeonDecor.renderPlayerShip(ctx,
          { x: W / 2 + d * SPACING,
            y: H / 2 + Math.sin(now * 0.0022 + d) * 5 + ad * 8,
            r, angle: -Math.PI / 2 + Math.sin(now * 0.0016 + d) * 0.05 - d * 0.04,
            lvl: 13, cons, shield: 0, _moveSpeedFrac: 0.18, _trailScale: 0.5,
            coreLvl: upg.core, engineLvl: upg.engine },
          skin, null, false, false);
        ctx.restore();
        if (!owned && ad < 0.5) {
          ctx.save();
          ctx.strokeStyle = "#ffe94d"; ctx.lineWidth = 2.4;
          ctx.strokeRect(W / 2 - 11, H / 2 + 34, 22, 17);
          ctx.beginPath(); ctx.arc(W / 2, H / 2 + 34, 7, Math.PI, 0); ctx.stroke();
          ctx.restore();
        }
      }
    };
    this._raf = requestAnimationFrame(drawFrame);
  }
};
window.NeonLobby = NeonLobby;
document.addEventListener("neon-ready", () => {
  try { NeonLobby.init(); } catch (e) { console.error("[lobby]", e); }
});
