// ============================================================
// NEON OVERDRIVE ONLINE // ui.js
// ============================================================

function bindClick(id, handler) {
  const el = document.getElementById(id);
  if (el) el.onclick = handler;
}

// Press binding for combat buttons: pointerdown triggers immediately even
// while the movement finger is held (click is cancelled by touchmove
// preventDefault during movement, which made skills unusable while moving).
function bindPress(id, handler) {
  const el = document.getElementById(id);
  if (!el) return;
  let lastPressAt = 0;
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    lastPressAt = performance.now();
    handler(e);
  });
  el.addEventListener("touchstart", (e) => { e.stopPropagation(); }, { passive: true });
  el.onclick = (e) => {
    // Ignore the synthetic click that follows a pointerdown press.
    if (performance.now() - lastPressAt < 700) { e.preventDefault(); e.stopPropagation(); return; }
    handler(e);
  };
}

function t(key) {
  const lang = SaveSys?.data?.lang || "zh";
  return (typeof I18N !== "undefined" && I18N[lang] && I18N[lang][key]) ? I18N[lang][key] : key;
}

function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const k = el.getAttribute("data-i18n");
    if (k) el.innerHTML = t(k);
  });
  document.querySelectorAll("[data-i18n-title]").forEach(el => {
    el.title = t(el.getAttribute("data-i18n-title"));
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    el.placeholder = t(el.getAttribute("data-i18n-placeholder"));
  });
  document.documentElement.lang = (SaveSys?.data?.lang === "en") ? "en" : "zh-Hant";
  buildRadial();
  updateMenuText();
  if (typeof syncBuildModeVisibility === "function") syncBuildModeVisibility();
}

function updateMenuText() {
  if (!SaveSys?.data) return;
  const nameEl = document.getElementById("account-name-txt");
  if (nameEl) nameEl.textContent = SaveSys.data.commanderName || t("btn_account");
  const bankEl = document.getElementById("bank-coins");
  if (bankEl) bankEl.textContent = SaveSys.data.coins;
  const bestEl = document.getElementById("best-wave-txt");
  if (bestEl) bestEl.textContent = SaveSys.data.bestWave || 1;
}

function handleSubModalClose(modalId) {
  document.getElementById(modalId)?.classList.add("hidden");
  if (modalId === "diy-overlay" || modalId === "settings-overlay") {
    if (returnToPause) {
      returnToPause = false;
      state = "PAUSE";
      document.getElementById("pause-overlay")?.classList.remove("hidden");
    } else if (resumePlayOnClose) {
      resumePlayOnClose = false;
      state = "PLAY";
    }
    syncBodyStateAttr();
  }
}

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

function renderSkins() {
  const bar = document.getElementById("skin-selector-bar");
  if (!bar || typeof HULL_SKINS === "undefined") return;
  const isEn = SaveSys.data.lang === "en";
  bar.innerHTML = "";
  HULL_SKINS.forEach(skin => {
    const unlocked = SaveSys.data.unlockedSkins.includes(skin.id);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "skin-chip" + (SaveSys.data.selectedSkin === skin.id ? " selected" : "") + (unlocked ? "" : " locked");
    const cleanName = (isEn ? skin.nameEn : skin.nameZh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
    chip.innerHTML = `<span class="skin-dot"></span><span class="skin-name">${cleanName}</span>`;
    chip.style.setProperty("--skin-color", skin.color);
    if (unlocked) chip.style.borderColor = skin.color;
    chip.onclick = () => {
      if (!unlocked) return;
      SaveSys.data.selectedSkin = skin.id;
      SaveSys.save();
      renderSkins();
      AudioSys.playPowerup();
    };
    bar.appendChild(chip);
  });
}

const BUILD_DEFS = [
  { type: "TURRET", icon: "⌖", key: "1" },
  { type: "TESLA", icon: "⚡", key: "2" },
  { type: "HEAL", icon: "✚", key: "3" },
  { type: "MINER", icon: "⬢", key: "4" },
  { type: "WALL", icon: "▦", key: "5" },
  { type: "VORTEX", icon: "◎", key: "6" }
];

let radialOpen = false;

function buildRadial() {
  const box = document.getElementById("build-radial");
  if (!box || typeof BUILD_COSTS === "undefined") return;
  box.innerHTML = "";
  if (typeof isBuildUnlocked === "function" && !isBuildUnlocked()) {
    box.classList.add("hidden"); box.classList.remove("open"); radialOpen = false; return;
  }
  const R = 100;
  const start = -Math.PI / 2;
  const end = 0;
  BUILD_DEFS.forEach((d, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "radial-slot" + (selectedBuildingType === d.type ? " selected" : "");
    btn.setAttribute("data-build", d.type);
    btn.innerHTML = `<span class="r-icon">${d.icon}</span><span class="r-name">${t("b_" + d.type.toLowerCase())}</span><span class="r-cost">${BUILD_COSTS[d.type]}₵</span>`;
    const ang = start + (end - start) * (i / (BUILD_DEFS.length - 1));
    const dx = Math.cos(ang) * R;
    const dy = Math.sin(ang) * R;
    btn.style.transform = `translate(-50%,-50%) translate(${dx}px, ${dy}px)`;
    let _radialPressAt = 0;
    const _radialPick = (ev) => { ev.preventDefault(); ev.stopPropagation(); AudioSys.init(); selectBuildSlot(d.type); toggleRadial(false); };
    btn.addEventListener("pointerdown", (ev) => { _radialPressAt = performance.now(); _radialPick(ev); });
    btn.onclick = (ev) => { if (performance.now() - _radialPressAt < 700) return; _radialPick(ev); };
    box.appendChild(btn);
  });
}

function toggleRadial(force) {
  const box = document.getElementById("build-radial");
  const fab = document.getElementById("build-fab");
  if (!box || !fab) return;
  if (typeof isBuildUnlocked === "function" && !isBuildUnlocked()) {
    radialOpen = false; box.classList.add("hidden"); box.classList.remove("open");
    syncBuildModeVisibility(); return;
  }
  radialOpen = (typeof force === "boolean") ? force : !radialOpen;
  box.classList.toggle("open", radialOpen);
  box.classList.toggle("hidden", !radialOpen);
  fab.style.boxShadow = radialOpen ? "0 0 28px rgba(0,243,255,.95)" : "0 0 18px rgba(0,243,255,.6)";
}

function buildTeleportGrid() {
  const grid = document.getElementById("tp-grid");
  if (!grid || typeof GRID_DIV === "undefined") return;
  grid.innerHTML = "";
  for (let j = 1; j <= GRID_DIV; j++) {
    for (let i = 1; i <= GRID_DIV; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tp-cell";
      btn.setAttribute("data-i", i);
      btn.setAttribute("data-j", j);
      btn.innerHTML = `X${i}<small>Z${j}</small>`;
      btn.onclick = () => { if (teleportTo(i, j)) closeTeleportGrid(); };
      grid.appendChild(btn);
    }
  }
}

function highlightSelfCell() {
  if (!player) return;
  const cell = MAP_SIZE / GRID_DIV;
  const ci = Math.min(GRID_DIV, Math.max(1, Math.ceil(player.x / cell)));
  const cj = Math.min(GRID_DIV, Math.max(1, Math.ceil(player.y / cell)));
  document.querySelectorAll(".tp-cell").forEach(c => {
    c.classList.toggle("self", Number(c.getAttribute("data-i")) === ci && Number(c.getAttribute("data-j")) === cj);
  });
}

function openTeleportGrid() {
  if (state !== "PLAY" || !player) return;
  const tpOverlay = document.getElementById("teleport-overlay");
  if (tpOverlay && !tpOverlay.classList.contains("hidden")) { closeTeleportGrid(); return; }
  if (player.dashCd > 0 && !GodMode.zeroCooldown) {
    AudioSys.playHit();
    addFloatText(player.x, player.y - 26, "WARP COOLDOWN", "#ff0055");
    return;
  }
  highlightSelfCell();
  tpOverlay?.classList.remove("hidden");
}

function closeTeleportGrid() {
  document.getElementById("teleport-overlay")?.classList.add("hidden");
}

bindClick("start-btn", () => {
  OrientationMgr.requestLandscape();
  document.getElementById("menu-overlay")?.classList.add("hidden");
  state = "PLAY";
  initRun();
  syncBodyStateAttr();
});

bindPress("hud-exit-btn", () => {
  state = "PAUSE";
  syncBodyStateAttr();
  const pw = document.getElementById("pause-wave-txt"); if (pw) pw.textContent = wave;
  const pc = document.getElementById("pause-coins-txt"); if (pc) pc.textContent = runCoins;
  document.getElementById("pause-overlay")?.classList.remove("hidden");
});

function resumeFromPause() {
  returnToPause = false;
  resumePlayOnClose = false;
  document.getElementById("pause-overlay")?.classList.add("hidden");
  if (state === "PAUSE") { state = "PLAY"; syncBodyStateAttr(); }
}

bindClick("pause-resume-btn", resumeFromPause);
bindClick("pause-resume-x", resumeFromPause);

function backToMainMenuFromRun() {
  bankUnbankedCoins();
  document.getElementById("pause-overlay")?.classList.add("hidden");
  document.getElementById("gameover-overlay")?.classList.add("hidden");
  document.getElementById("menu-overlay")?.classList.remove("hidden");
  document.getElementById("hud")?.classList.add("hidden");
  document.getElementById("build-fab-wrap")?.classList.add("hidden");
  toggleRadial(false);
  selectedBuildingType = null;
  if (typeof resetManualFire === "function") resetManualFire();
  document.getElementById("active-skills-hud")?.classList.add("hidden");
  document.getElementById("god-panel")?.classList.add("hidden");
  state = "MENU";
  syncBodyStateAttr();
  renderShop();
  updateMenuText();
}

bindClick("pause-quit-btn", backToMainMenuFromRun);
bindClick("return-menu-btn", backToMainMenuFromRun);
bindClick("gameover-close-x", backToMainMenuFromRun);

bindPress("dash-btn", openTeleportGrid);
bindPress("nova-btn", triggerOverdriveBurst);
bindPress("parry-btn", () => ParrySys.start());
bindPress("hud-afk-btn", () => AfkSys.toggleAutoBattle());
bindPress("afk-Quick-btn", () => AfkSys.toggleAutoBattle());
bindPress("afk-quick-btn", () => AfkSys.toggleAutoBattle());
bindClick("pause-afk-btn", () => { AfkSys.toggleAutoBattle(); resumeFromPause(); });

bindClick("tp-close-btn", closeTeleportGrid);

bindPress("build-fab", (e) => { e.stopPropagation(); if (!isBuildUnlocked()) { syncBuildModeVisibility(); return; } AudioSys.init(); toggleRadial(); });

document.querySelectorAll("[data-close]").forEach(btn => {
  btn.onclick = () => handleSubModalClose(btn.getAttribute("data-close"));
});

bindClick("open-diy-btn", () => {
  returnToPause = false; resumePlayOnClose = false;
  document.getElementById("diy-overlay")?.classList.remove("hidden");
  DiySys.init();
});
bindClick("hud-diy-btn", () => {
  returnToPause = false; resumePlayOnClose = true; state = "PAUSE"; syncBodyStateAttr();
  document.getElementById("diy-overlay")?.classList.remove("hidden");
  DiySys.init();
});
bindClick("pause-diy-btn", () => {
  returnToPause = true; resumePlayOnClose = false;
  document.getElementById("pause-overlay")?.classList.add("hidden");
  document.getElementById("diy-overlay")?.classList.remove("hidden");
  DiySys.init();
});

function openSettingsModal() {
  document.getElementById("settings-overlay")?.classList.remove("hidden");
  SettingsSys.syncUI();
  const passInput = document.getElementById("set-god-pass-input");
  const passMsg = document.getElementById("set-pass-msg");
  if (GodMode.isPromoActive()) {
    if (passInput && !passInput.value) passInput.placeholder = t("promo_active_ph");
    if (passMsg && !passMsg.textContent) {
      passMsg.textContent = t("msg_promo_active");
      passMsg.style.color = "var(--success)";
    }
  }
}

bindClick("open-settings-btn", () => { returnToPause = false; resumePlayOnClose = false; openSettingsModal(); });
bindClick("hud-settings-btn", () => { returnToPause = false; resumePlayOnClose = true; state = "PAUSE"; syncBodyStateAttr(); openSettingsModal(); });
bindClick("pause-settings-btn", () => {
  returnToPause = true; resumePlayOnClose = false; state = "PAUSE"; syncBodyStateAttr();
  document.getElementById("pause-overlay")?.classList.add("hidden");
  openSettingsModal();
});

bindClick("ach-btn", () => { document.getElementById("ach-overlay")?.classList.remove("hidden"); AchievementSys.render(); });
bindClick("help-btn", () => { syncBuildModeVisibility(); document.getElementById("help-overlay")?.classList.remove("hidden"); });

bindClick("open-gacha-btn", () => {
  document.getElementById("gacha-overlay")?.classList.remove("hidden");
  const bankTxt = document.getElementById("gacha-bank-txt");
  if (bankTxt) bankTxt.textContent = SaveSys.data.coins;
  const resBox = document.getElementById("gacha-results");
  if (resBox) resBox.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);padding:16px 0;" data-i18n="gacha_empty">${t("gacha_empty")}</div>`;
});

bindClick("gacha-1-btn", () => {
  const resBox = document.getElementById("gacha-results");
  if (resBox) resBox.innerHTML = "";
  const r = GachaSys.roll();
  if (r) showGachaResult(r);
  const bankTxt = document.getElementById("gacha-bank-txt"); if (bankTxt) bankTxt.textContent = SaveSys.data.coins;
  updateMenuText(); renderSkins();
});

bindClick("gacha-10-btn", () => {
  const resBox = document.getElementById("gacha-results");
  if (resBox) resBox.innerHTML = "";
  const rs = GachaSys.rollTen();
  if (rs) rs.forEach(showGachaResult);
  const bankTxt = document.getElementById("gacha-bank-txt"); if (bankTxt) bankTxt.textContent = SaveSys.data.coins;
  updateMenuText(); renderSkins();
});

bindClick("gacha-ad-btn", () => {
  MonetizationManager.triggerRewardedAd(() => {
    const resBox = document.getElementById("gacha-results");
    if (resBox) resBox.innerHTML = "";
    const r = GachaSys.roll(true);
    if (r) showGachaResult(r);
    const bankTxt = document.getElementById("gacha-bank-txt"); if (bankTxt) bankTxt.textContent = SaveSys.data.coins;
    updateMenuText(); renderSkins();
  });
});

bindClick("open-afk-btn", () => { document.getElementById("afk-overlay")?.classList.remove("hidden"); AfkSys.updateUI(); });
bindClick("claim-afk-btn", () => { AfkSys.claim(1); });
bindClick("claim-afk-2x-btn", () => { MonetizationManager.triggerRewardedAd(() => AfkSys.claim(2)); });

bindClick("ad-bonus-btn", () => {
  MonetizationManager.triggerRewardedAd(() => {
    if (!GodMode.infiniteCoins) SaveSys.data.coins += 500;
    SaveSys.save();
    renderShop();
    updateMenuText();
  });
});

bindClick("revive-ad-btn", () => {
  MonetizationManager.triggerRewardedAd(() => {
    if (!player) return;
    player.hp = player.maxHp;
    revivedThisRun = true;
    document.getElementById("revive-ad-btn")?.classList.add("hidden");
    document.getElementById("gameover-overlay")?.classList.add("hidden");
    state = "PLAY"; syncBodyStateAttr(); updateHUD();
  });
});

bindClick("double-ad-btn", () => {
  MonetizationManager.triggerRewardedAd(() => {
    if (!doubledThisRun) {
      runCoins *= 2;
      doubledThisRun = true;
      bankUnbankedCoins();
      const goCoins = document.getElementById("go-coins"); if (goCoins) goCoins.textContent = runCoins;
      updateMenuText();
    }
    document.getElementById("double-ad-btn")?.classList.add("hidden");
  });
});

bindClick("levelup-skip-x", () => {
  if (currentChoices[0] && player) currentChoices[0].apply(player);
  finishLevelUpStep();
});
bindClick("reroll-ad-btn", () => { MonetizationManager.triggerRewardedAd(() => rollUpgradeChoices()); });
bindClick("takeall-ad-btn", () => {
  MonetizationManager.triggerRewardedAd(() => {
    if (player) currentChoices.forEach(u => u.apply(player));
    finishLevelUpStep();
  });
});

bindClick("set-sfx-btn", () => { SaveSys.data.settings.sfx = !SaveSys.data.settings.sfx; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("set-glow-btn", () => { SaveSys.data.settings.neonGlow = !SaveSys.data.settings.neonGlow; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("set-map-btn", () => { SaveSys.data.settings.showMinimap = !SaveSys.data.settings.showMinimap; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("set-god-vis-btn", () => { SaveSys.data.settings.showGodBtn = !SaveSys.data.settings.showGodBtn; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("set-god-off-btn", () => {
  GodMode.disableAll();
  const msg = document.getElementById("set-pass-msg");
  if (msg) { msg.textContent = t("msg_god_off"); msg.style.color = "var(--warning)"; }
});
bindClick("set-reset-btn", () => {
  if (confirm(t("msg_reset_confirm"))) {
    localStorage.removeItem(SaveSys.key);
    GodMode.clearPromo();
    location.reload();
  }
});

function toggleLang() {
  SaveSys.data.lang = SaveSys.data.lang === "en" ? "zh" : "en";
  SaveSys.save();
  applyTranslations();
  renderShop();
  renderSkins();
  AchievementSys.render();
  updateMenuText();
  SettingsSys.syncUI();
  GodMode.syncUI();
  AfkSys.updateUI();
  if (typeof DiySys !== "undefined") DiySys.syncLayoutControls();
  if (typeof MP !== "undefined") { MP.renderLobbyPlayers(); if (MP.active) MP.updateMPHud(); }
}
bindClick("lang-switch-btn", toggleLang);
bindClick("set-lang-btn", toggleLang);

bindClick("hot-base-save-btn", () => {
  const input = document.getElementById("hot-base-input");
  const msg = document.getElementById("hot-base-msg");
  if (!input || !msg) return;
  const v = input.value.trim();
  try {
    if (v) localStorage.setItem("neon_hot_base", v);
    else localStorage.removeItem("neon_hot_base");
    localStorage.removeItem("neon_hot_ver");
    msg.textContent = v ? t("msg_hot_saved") : t("msg_hot_cleared");
    msg.style.color = "var(--success)";
  } catch (e) {
    msg.textContent = t("msg_save_fail") + e.message;
    msg.style.color = "var(--danger)";
  }
});

bindClick("account-btn", () => {
  document.getElementById("account-overlay")?.classList.remove("hidden");
  const cmdInput = document.getElementById("commander-input"); if (cmdInput) cmdInput.value = SaveSys.data.commanderName || "";
  const codeBox = document.getElementById("save-code-box"); if (codeBox) codeBox.value = "";
  const msg = document.getElementById("acc-status-msg"); if (msg) msg.textContent = "";
});
bindClick("save-callsign-btn", () => {
  const cmdInput = document.getElementById("commander-input");
  const msg = document.getElementById("acc-status-msg");
  const name = cmdInput ? cmdInput.value.trim() : "";
  if (name) {
    SaveSys.data.commanderName = name;
    SaveSys.save();
    updateMenuText();
    if (msg) { msg.textContent = t("msg_callsign_saved"); msg.style.color = "var(--success)"; }
  }
});
bindClick("export-save-btn", () => {
  const code = SaveSys.exportCode();
  const codeBox = document.getElementById("save-code-box"); if (codeBox) codeBox.value = code;
  navigator.clipboard?.writeText(code).catch(() => {});
  const msg = document.getElementById("acc-status-msg");
  if (msg) { msg.textContent = t("msg_exported"); msg.style.color = "var(--accent)"; }
});
bindClick("import-save-btn", () => {
  const codeBox = document.getElementById("save-code-box");
  const msg = document.getElementById("acc-status-msg");
  const code = codeBox ? codeBox.value.trim() : "";
  if (SaveSys.importCode(code)) {
    if (msg) { msg.textContent = t("msg_import_ok"); msg.style.color = "var(--success)"; }
    updateMenuText(); renderShop(); renderSkins(); AchievementSys.render(); SettingsSys.syncUI();
  } else if (msg) {
    msg.textContent = t("msg_import_bad"); msg.style.color = "var(--danger)";
  }
});

bindClick("settings-title-secret", () => GodMode.registerSecretTap());

function handlePromoRedeem() {
  const input = document.getElementById("set-god-pass-input");
  const msg = document.getElementById("set-pass-msg");
  const code = input ? input.value.trim() : "";
  const ok = GodMode.redeemPromoCode(code);
  if (ok) {
    if (SaveSys?.data?.settings) { SaveSys.data.settings.showGodBtn = true; SaveSys.save(); }
    SettingsSys.syncUI();
    syncBuildModeVisibility();
    if (input) { input.value = ""; input.placeholder = t("promo_active_ph"); }
    if (msg) { msg.textContent = t("msg_promo_ok"); msg.style.color = "var(--success)"; }
  } else {
    AudioSys.playHit();
    if (msg) { msg.textContent = t("msg_promo_bad"); msg.style.color = "var(--danger)"; }
  }
}

bindClick("set-god-pass-btn", handlePromoRedeem);

const promoInputEl = document.getElementById("set-god-pass-input");
if (promoInputEl) {
  promoInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); handlePromoRedeem(); }
  });
}

bindClick("god-close-btn", () => document.getElementById("god-panel")?.classList.add("hidden"));
bindClick("hud-god-btn", () => document.getElementById("god-panel")?.classList.toggle("hidden"));

bindClick("god-inv-btn", () => { GodMode.invincible = !GodMode.invincible; GodMode.markUsed(); });
bindClick("god-ohk-btn", () => { GodMode.oneHitKill = !GodMode.oneHitKill; GodMode.markUsed(); });
bindClick("god-cd-btn", () => { GodMode.zeroCooldown = !GodMode.zeroCooldown; GodMode.markUsed(); });
bindClick("god-mag-btn", () => { GodMode.globalMagnet = !GodMode.globalMagnet; GodMode.markUsed(); });
bindClick("god-spd-btn", () => { GodMode.speedMult = GodMode.speedMult >= 3 ? 1 : GodMode.speedMult + 1; GodMode.markUsed(); });
bindClick("god-spw-btn", () => { GodMode.spawnMult = GodMode.spawnMult >= 5 ? 1 : GodMode.spawnMult + 2; GodMode.markUsed(); });
bindClick("god-luck-btn", () => { const seq = [1, 2, 5, 10]; GodMode.luckMult = seq[(seq.indexOf(GodMode.luckMult) + 1) % seq.length]; GodMode.markUsed(); });
bindClick("god-gacha-guarantee-btn", () => { GodMode.gachaGuarantee = !GodMode.gachaGuarantee; GodMode.markUsed(); });

function requirePromoCodeAlert() {
  if (GodMode.isPromoActive()) return true;
  AudioSys.playHit();
  alert(t("msg_promo_required"));
  return false;
}

bindClick("god-infcoin-btn", () => {
  if (!requirePromoCodeAlert()) return;
  GodMode.infiniteCoins = !GodMode.infiniteCoins;
  if (GodMode.infiniteCoins) { SaveSys.data.coins = 999999999; SaveSys.save(); updateMenuText(); renderShop(); }
  GodMode.markUsed();
});
bindClick("god-bc-inf-btn", () => {
  if (!requirePromoCodeAlert()) return;
  GodMode.infiniteBuildCoins = !GodMode.infiniteBuildCoins;
  if (GodMode.infiniteBuildCoins) { buildCoins = Math.max(buildCoins, 9999); updateBuildCoinsUI(); }
  GodMode.markUsed();
});
bindClick("god-bc-add-btn", () => { if (!requirePromoCodeAlert()) return; buildCoins += 1000; updateBuildCoinsUI(); GodMode.markUsed(); });
bindClick("god-unlock-all-btn", () => {
  if (!requirePromoCodeAlert()) return;
  HULL_SKINS.forEach(s => { if (!SaveSys.data.unlockedSkins.includes(s.id)) SaveSys.data.unlockedSkins.push(s.id); });
  SaveSys.save(); renderSkins(); AudioSys.playPowerup(); GodMode.markUsed();
});
bindClick("god-coin-btn", () => {
  if (!requirePromoCodeAlert()) return;
  SaveSys.data.coins += 100000; SaveSys.save();
  updateMenuText(); renderShop(); updateHUD(); AudioSys.playCoin(); GodMode.markUsed();
});
bindClick("god-lvl-btn", () => {
  if (player) {
    player.lvl++; player.pendingUpgrades++; updateHUD();
    if (state === "PLAY") triggerLevelUp();
  }
  GodMode.markUsed();
});
bindClick("god-boss-btn", () => { if (state === "PLAY") spawnEnemy(true); GodMode.markUsed(); });
bindClick("god-nuke-btn", () => { for (let i = enemies.length - 1; i >= 0; i--) handleEnemyDeath(enemies[i], i); GodMode.markUsed(); });

bindClick("hud-fullscreen-btn", () => OrientationMgr.requestLandscape());

// ============ 多人模式 UI ============
bindClick("open-mp-btn", () => {
  if (typeof MP !== "undefined") {
    MP.enterLobby();
  } else {
    alert(t("mp_not_loaded"));
  }
});

// 將第二個聯機按鈕也綁定，避免使用 HTML 的 onclick 導致重複觸發
bindClick("open-mp-btn-2", () => {
  if (typeof MP !== "undefined") {
    MP.enterLobby();
  }
});