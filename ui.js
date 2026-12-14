// ============================================================
// NEON OVERDRIVE ONLINE // ui.js
// 暫停/設置/promo/聯機 UI
// ============================================================

function resumeFromPause() {
  returnToPause = false;
  resumePlayOnClose = false;
  document.getElementById("pause-overlay")?.classList.add("hidden");
  if (state === "PAUSE") { state = "PLAY"; syncBodyStateAttr(); }
}

bindClick("pause-resume-btn", resumeFromPause);
bindClick("pause-resume-x", resumeFromPause);

function backToMainMenuFromRun() {
  // MP pause-quit must leave the session, not orphan it behind menu.
  if (typeof MP !== "undefined" && (MP.active || (typeof Net !== "undefined" && Net.roomCode))) {
    document.getElementById("pause-overlay")?.classList.add("hidden");
    MP.exitLobby(); return;
  }
  if (typeof DiySys !== "undefined") DiySys.closeForBattle();
  bankUnbankedCoins();
  document.getElementById("pause-overlay")?.classList.add("hidden");
  document.getElementById("gameover-overlay")?.classList.add("hidden");
  document.getElementById("levelup-overlay")?.classList.add("hidden");
  document.getElementById("teleport-overlay")?.classList.add("hidden");
  document.getElementById("boss-hud")?.classList.add("hidden");
  document.getElementById("menu-overlay")?.classList.remove("hidden");
  document.getElementById("hud")?.classList.add("hidden");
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

bindPress("dash-btn", () => { if (typeof MP !== "undefined" && MP.active) MP.useSkill("warp"); else openTeleportGrid(); });
bindPress("nova-btn", () => { if (typeof MP !== "undefined" && MP.active) MP.useSkill("nova"); else triggerOverdriveBurst(); });
bindPress("parry-btn", () => { if (typeof MP !== "undefined" && MP.active) MP.useSkill("parry"); else ParrySys.start(); });
bindPress("hud-afk-btn", () => AfkSys.toggleAutoBattle());
bindPress("afk-Quick-btn", () => AfkSys.toggleAutoBattle());
bindClick("pause-afk-btn", () => { AfkSys.toggleAutoBattle(); resumeFromPause(); });

bindClick("tp-close-btn", closeTeleportGrid);

document.querySelectorAll("[data-close]").forEach(btn => {
  btn.onclick = () => handleSubModalClose(btn.getAttribute("data-close"));
});

// DIY = pre-battle button layout only. Menu entry opens it; HUD /
// pause entries are battle-locked (toast, no state change).
bindClick("set-diy-btn", () => {
  // Keep returnToPause/resumePlayOnClose: settings may have been
  // opened mid-battle. DIY is battle-locked then, so a failed open
  // must return to settings instead of stranding state=PAUSE.
  document.getElementById("settings-overlay")?.classList.add("hidden");
  if (!DiySys.open()) openSettingsModal();
});
bindClick("hud-diy-btn", () => { DiySys.open(); });
bindClick("pause-diy-btn", () => { DiySys.open(); });

function openSettingsModal() {
  document.getElementById("settings-overlay")?.classList.remove("hidden");
  const scroller = document.getElementById("settings-scroll");
  if (scroller) scroller.scrollTop = 0;
  SettingsSys.syncUI();
  if (typeof syncQuickTiles === "function") syncQuickTiles();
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

bindClick("ach-btn", () => { if (typeof _menuTabFlash === "function") _menuTabFlash("ach-btn"); document.getElementById("ach-overlay")?.classList.remove("hidden"); AchievementSys.render(); });
bindClick("help-btn", () => {
  document.getElementById("help-overlay")?.classList.remove("hidden");
  const telEl = document.getElementById("telemetry-line");
  if (telEl && window.NeonQualityPack) {
    const sm = NeonQualityPack.telemetry.summary();
    telEl.textContent = t("tel_local") +
      `runs ${sm.runs} · avg wave ${sm.avgWave} · kills/run ${sm.killsPerRun} · MP ${sm.mpWins}/${sm.mpMatches}`;
  }
});

bindClick("open-gacha-btn", () => {
  if (typeof _menuTabFlash === "function") _menuTabFlash("open-gacha-btn");
  document.getElementById("gacha-overlay")?.classList.remove("hidden");
  const bankTxt = document.getElementById("gacha-bank-txt");
  if (bankTxt) bankTxt.textContent = (typeof fmtCompact === "function" ? fmtCompact(SaveSys.data.coins) : SaveSys.data.coins);
  const resBox = document.getElementById("gacha-results");
  if (resBox) resBox.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);padding:16px 0;" data-i18n="gacha_empty">${t("gacha_empty")}</div>`;
});

bindClick("gacha-1-btn", () => {
  const resBox = document.getElementById("gacha-results");
  if (resBox) resBox.innerHTML = "";
  const r = GachaSys.roll();
  if (r) showGachaResult(r);
  const bankTxt = document.getElementById("gacha-bank-txt"); if (bankTxt) bankTxt.textContent = (typeof fmtCompact === "function" ? fmtCompact(SaveSys.data.coins) : SaveSys.data.coins);
  updateMenuText(); renderSkins();
});

bindClick("gacha-10-btn", () => {
  const resBox = document.getElementById("gacha-results");
  if (resBox) resBox.innerHTML = "";
  const rs = GachaSys.rollTen();
  if (rs) rs.forEach(showGachaResult);
  const bankTxt = document.getElementById("gacha-bank-txt"); if (bankTxt) bankTxt.textContent = (typeof fmtCompact === "function" ? fmtCompact(SaveSys.data.coins) : SaveSys.data.coins);
  updateMenuText(); renderSkins();
});

bindClick("open-afk-btn", () => { document.getElementById("afk-overlay")?.classList.remove("hidden"); AfkSys.updateUI(); });
bindClick("claim-afk-btn", () => { AfkSys.claim(1); });

bindClick("levelup-skip-x", () => {
  // Auto-pick: the X takes the first card, never skips the upgrade.
  if (typeof chooseUpgrade === "function" && currentChoices[0]) {
    chooseUpgrade(currentChoices[0]);
  } else if (currentChoices[0] && player) {
    currentChoices[0].apply(player);
    finishLevelUpStep();
  }
});

bindClick("set-sfx-btn", () => { SaveSys.data.settings.sfx = !SaveSys.data.settings.sfx; SaveSys.save(); SettingsSys.syncUI(); syncQuickTiles(); });
bindClick("set-glow-btn", () => { SaveSys.data.settings.neonGlow = !SaveSys.data.settings.neonGlow; SaveSys.save(); SettingsSys.syncUI(); syncQuickTiles(); });
bindClick("set-map-btn", () => { SaveSys.data.settings.showMinimap = !SaveSys.data.settings.showMinimap; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("levelup-auto-toggle", () => {
  SaveSys.data.settings.autoPickUpgrade = !SaveSys.data.settings.autoPickUpgrade;
  SaveSys.save();
  SettingsSys.syncUI();
  if (SaveSys.data.settings.autoPickUpgrade && typeof autoResolveLevelUp === "function") autoResolveLevelUp();
});
bindClick("set-auto-pick-btn", () => {
  SaveSys.data.settings.autoPickUpgrade = !SaveSys.data.settings.autoPickUpgrade;
  SaveSys.save(); SettingsSys.syncUI();
  if (SaveSys.data.settings.autoPickUpgrade && typeof autoResolveLevelUp === "function") autoResolveLevelUp();
});
bindClick("armory-collapse-btn", () => { if (typeof toggleArmoryCollapse === "function") toggleArmoryCollapse(); });
[["set-general-collapse-btn", "setGeneral"], ["set-account-collapse-btn", "setAccount"], ["set-display-collapse-btn", "setDisplay"],
 ["set-promo-collapse-btn", "setPromo"], ["set-advanced-collapse-btn", "setAdvanced"]]
 .forEach(([id, key]) => bindClick(id, () => {
   if (typeof toggleSettingsSection === "function") toggleSettingsSection(key);
 }));
bindClick("set-god-vis-btn", () => {
  // Turning GOD visibility ON is promo-only; turning off always allowed.
  if (!SaveSys.data.settings.showGodBtn && !requirePromoCode()) return;
  SaveSys.data.settings.showGodBtn = !SaveSys.data.settings.showGodBtn; SaveSys.save(); SettingsSys.syncUI();
});
document.querySelectorAll("[data-orient]").forEach(btn => {
  btn.onclick = () => OrientationMgr.setMode(btn.getAttribute("data-orient"));
});
document.querySelectorAll("[data-quality]").forEach(btn => {
  btn.onclick = () => {
    if (typeof setQualityMode === "function") setQualityMode(btn.getAttribute("data-quality"));
    SettingsSys.syncUI();
  };
});
bindClick("set-god-off-btn", () => {
  GodMode.disableAll();
  const msg = document.getElementById("set-pass-msg");
  if (msg) { msg.textContent = t("msg_god_off"); msg.style.color = "var(--warning)"; }
  SettingsSys.syncUI();
});
bindClick("set-reset-btn", async () => {
  if (await NeonUI.confirm(t("msg_reset_confirm"), { danger: true })) {
    localStorage.removeItem(SaveSys.key);
    localStorage.removeItem("neon_hot_base");
    localStorage.removeItem("neon_hot_ver");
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
  if (typeof DiySys !== "undefined") {
    const diyOv = document.getElementById("diy-overlay");
    if (diyOv && !diyOv.classList.contains("hidden")) DiySys.init();
    else DiySys.syncLayoutControls();
  }
  if (typeof MP !== "undefined") { MP.renderLobbyPlayers(); if (MP.active) MP.updateMPHud(); }
}
bindClick("set-lang-btn", toggleLang);

bindClick("hot-base-save-btn", async () => {
  const input = document.getElementById("hot-base-input");
  const msg = document.getElementById("hot-base-msg");
  if (!input || !msg) return;
  const v = input.value.trim();
  if (v && !/^https:\/\//i.test(v)) {
    msg.textContent = t("msg_hot_https"); msg.style.color = "var(--danger)"; return;
  }
  if (v && !(await NeonUI.confirm(t("msg_hot_warn"), { danger: true }))) return;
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
  SettingsSys.syncUI();
});

bindClick("set-account-btn", () => {
  document.getElementById("settings-overlay")?.classList.add("hidden");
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
    applyTranslations(); updateMenuText(); renderShop(); renderSkins(); AchievementSys.render(); SettingsSys.syncUI();
    if (typeof DiySys !== "undefined") { DiySys.init(); DiySys.applyLayout(); }
    AfkSys.updateUI();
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
bindClick("hud-god-btn", () => {
  if (!requirePromoCode()) return;
  document.getElementById("god-panel")?.classList.toggle("hidden");
});

bindClick("god-inv-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); GodMode.invincible = !GodMode.invincible; GodMode.syncUI(); if (typeof MP !== "undefined" && (MP.active || (typeof Net !== "undefined" && Net.roomCode))) MP.syncGod(); });
bindClick("god-ohk-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); GodMode.oneHitKill = !GodMode.oneHitKill; GodMode.syncUI(); if (typeof MP !== "undefined" && (MP.active || (typeof Net !== "undefined" && Net.roomCode))) MP.syncGod(); });
bindClick("god-cd-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); GodMode.zeroCooldown = !GodMode.zeroCooldown; GodMode.syncUI(); if (typeof MP !== "undefined" && (MP.active || (typeof Net !== "undefined" && Net.roomCode))) MP.syncGod(); });
bindClick("god-mag-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); GodMode.globalMagnet = !GodMode.globalMagnet; GodMode.syncUI(); });
bindClick("god-spd-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); GodMode.speedMult = GodMode.speedMult >= 3 ? 1 : GodMode.speedMult + 1; GodMode.syncUI(); });
bindClick("god-spw-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); GodMode.spawnMult = GodMode.spawnMult >= 5 ? 1 : GodMode.spawnMult + 2; GodMode.syncUI(); });
bindClick("god-luck-btn", () => { if (!requirePromoCode()) return; const seq = [1, 2, 5, 10]; GodMode.markUsed(); GodMode.luckMult = seq[(seq.indexOf(GodMode.luckMult) + 1) % seq.length]; GodMode.syncUI(); });
bindClick("god-gacha-guarantee-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); GodMode.gachaGuarantee = !GodMode.gachaGuarantee; GodMode.syncUI(); });

function requirePromoCode() {
  if (GodMode.isPromoActive()) return true;
  AudioSys.playHit();
  NeonUI.message(t("msg_promo_required"));
  return false;
}

bindClick("god-infcoin-btn", () => {
  if (!requirePromoCode()) return;
  GodMode.markUsed();
  GodMode.infiniteCoins = !GodMode.infiniteCoins; // spend-bypass only, balance untouched
  GodMode.syncUI(); updateMenuText(); renderShop();
});
bindClick("god-unlock-all-btn", () => {
  if (!requirePromoCode()) return;
  GodMode.markUsed();
  HULL_SKINS.forEach(s => { if (!SaveSys.data.unlockedSkins.includes(s.id)) SaveSys.data.unlockedSkins.push(s.id); });
  SaveSys.save(); renderSkins(); AudioSys.playPowerup();
});
bindClick("god-coin-btn", () => {
  if (!requirePromoCode()) return;
  GodMode.markUsed();
  SaveSys.data.coins = Math.max(0, Math.min(999999999, Math.floor(Number(SaveSys.data.coins) || 0) + 100000)); SaveSys.save();
  updateMenuText(); renderShop(); updateHUD(); AudioSys.playCoin();
});
bindClick("god-lvl-btn", () => {
  if (!requirePromoCode()) return;
  GodMode.markUsed();
  if (player) {
    player.lvl++; player.pendingUpgrades++; updateHUD();
    if (state === "PLAY") triggerLevelUp();
  }
});
bindClick("god-all-upgrades-btn", () => {
  if (!requirePromoCode()) return;
  if (!player || typeof RUN_UPGRADES === "undefined") return;
  GodMode.markUsed();
  RUN_UPGRADES.forEach(u => {
    try { u.apply(player); } catch (e) {}
    if (player.upgradeCounts && typeof player.upgradeCounts === "object") {
      if (typeof player.upgradeCounts.get === "function" &&
          typeof player.upgradeCounts.set === "function") {
        player.upgradeCounts.set(u.id, (player.upgradeCounts.get(u.id) || 0) + 1);
      } else {
        player.upgradeCounts[u.id] = (Math.floor(Number(player.upgradeCounts[u.id]) || 0)) + 1;
      }
    }
  });
  player.hp = player.maxHp; updateHUD();
  if (typeof addFloatText === "function") addFloatText(player.x, player.y - 40, "✦ ALL UPGRADES!", "#00ff9d");
});
bindClick("god-boss-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); if (state === "PLAY") spawnEnemy(true); });
bindClick("god-nuke-btn", () => { if (!requirePromoCode()) return; GodMode.markUsed(); for (let i = enemies.length - 1; i >= 0; i--) handleEnemyDeath(enemies[i], i); });

bindClick("hud-fullscreen-btn", () => OrientationMgr.requestLandscape());

// ============ 多人模式 UI ============
bindClick("open-mp-btn", () => {
  if (typeof MP !== "undefined") {
    MP.enterLobby();
  } else {
    NeonUI.message(t("mp_not_loaded"));
  }
});

// 將第二個聯機按鈕也綁定，避免使用 HTML 的 onclick 導致重複觸發
bindClick("open-mp-btn-2", () => {
  if (typeof MP !== "undefined") {
    MP.enterLobby();
  }
});

// ===== MEGA-UPDATE UI: menu tab bar + settings quick tiles =====
function _menuTabFlash(id) {
  document.querySelectorAll(".menu-tab").forEach(el =>
    el.classList.toggle("tab-active", el.id === id));
}
bindClick("tab-armory-btn", () => {
  _menuTabFlash("tab-armory-btn");
  if (typeof setUiCollapsed === "function") setUiCollapsed("armory", false);
  if (typeof syncArmoryCollapse === "function") syncArmoryCollapse();
  document.getElementById("armory-collapse-btn")
    ?.scrollIntoView({ block: "start", behavior: "smooth" });
});
bindClick("tab-cons-btn", () => {
  _menuTabFlash("tab-cons-btn");
  if (typeof setUiCollapsed === "function") setUiCollapsed("constellation", false);
  if (typeof renderSkins === "function") renderSkins();
  document.getElementById("constellation-panel")
    ?.scrollIntoView({ block: "start", behavior: "smooth" });
});
function _toggleHaptics() {
  NeonHaptics.set(!NeonHaptics.enabled());
  syncQuickTiles();
}
bindClick("set-haptics-btn", _toggleHaptics);
bindClick("qt-haptics-btn", _toggleHaptics);
bindClick("qt-glow-btn", () => {
  SaveSys.data.settings.neonGlow = !SaveSys.data.settings.neonGlow;
  SaveSys.save(); SettingsSys.syncUI(); syncQuickTiles();
});
bindClick("qt-sfx-btn", () => {
  SaveSys.data.settings.sfx = !SaveSys.data.settings.sfx;
  SaveSys.save(); SettingsSys.syncUI(); syncQuickTiles();
});
bindClick("qt-quality-btn", () => {
  const order = ["auto", "hd", "smooth"];
  const cur = SaveSys.data.settings.qualityMode || "auto";
  const next = order[(order.indexOf(cur) + 1) % order.length];
  if (typeof setQualityMode === "function") setQualityMode(next);
  else { SaveSys.data.settings.qualityMode = next; SaveSys.save(); }
  SettingsSys.syncUI(); syncQuickTiles();
  NeonHaptics.pulse(12);
});

// Map pickers + quick tiles initial paint (menu visible at boot).
if (typeof NeonMaps !== "undefined") NeonMaps.syncPickers();
syncQuickTiles();
