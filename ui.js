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
  bankUnbankedCoins();
  document.getElementById("pause-overlay")?.classList.add("hidden");
  document.getElementById("gameover-overlay")?.classList.add("hidden");
  document.getElementById("levelup-overlay")?.classList.add("hidden");
  document.getElementById("teleport-overlay")?.classList.add("hidden");
  document.getElementById("boss-hud")?.classList.add("hidden");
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

bindPress("dash-btn", () => { if (typeof MP !== "undefined" && MP.active) MP.useSkill("warp"); else openTeleportGrid(); });
bindPress("nova-btn", () => { if (typeof MP !== "undefined" && MP.active) MP.useSkill("nova"); else triggerOverdriveBurst(); });
bindPress("parry-btn", () => { if (typeof MP !== "undefined" && MP.active) MP.useSkill("parry"); else ParrySys.start(); });
bindPress("hud-afk-btn", () => AfkSys.toggleAutoBattle());
bindPress("afk-Quick-btn", () => AfkSys.toggleAutoBattle());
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

bindClick("open-afk-btn", () => { document.getElementById("afk-overlay")?.classList.remove("hidden"); AfkSys.updateUI(); });
bindClick("claim-afk-btn", () => { AfkSys.claim(1); });

bindClick("levelup-skip-x", () => {
  if (currentChoices[0] && player) currentChoices[0].apply(player);
  finishLevelUpStep();
});

bindClick("set-sfx-btn", () => { SaveSys.data.settings.sfx = !SaveSys.data.settings.sfx; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("set-glow-btn", () => { SaveSys.data.settings.neonGlow = !SaveSys.data.settings.neonGlow; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("set-map-btn", () => { SaveSys.data.settings.showMinimap = !SaveSys.data.settings.showMinimap; SaveSys.save(); SettingsSys.syncUI(); });
bindClick("set-god-vis-btn", () => {
  // Turning GOD visibility ON is promo-only; turning off always allowed.
  if (!SaveSys.data.settings.showGodBtn && !requirePromoCodeAlert()) return;
  SaveSys.data.settings.showGodBtn = !SaveSys.data.settings.showGodBtn; SaveSys.save(); SettingsSys.syncUI();
});
document.querySelectorAll("[data-orient]").forEach(btn => {
  btn.onclick = () => OrientationMgr.setMode(btn.getAttribute("data-orient"));
});
bindClick("set-god-off-btn", () => {
  GodMode.disableAll();
  const msg = document.getElementById("set-pass-msg");
  if (msg) { msg.textContent = t("msg_god_off"); msg.style.color = "var(--warning)"; }
});
bindClick("set-reset-btn", () => {
  if (confirm(t("msg_reset_confirm"))) {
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
  if (v && !/^https:\/\//i.test(v)) {
    msg.textContent = t("msg_hot_https"); msg.style.color = "var(--danger)"; return;
  }
  if (v && !confirm(t("msg_hot_warn"))) return;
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
bindClick("hud-god-btn", () => {
  if (!requirePromoCodeAlert()) return;
  document.getElementById("god-panel")?.classList.toggle("hidden");
});

bindClick("god-inv-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); GodMode.invincible = !GodMode.invincible; GodMode.syncUI(); if (typeof MP !== "undefined" && (MP.active || (typeof Net !== "undefined" && Net.roomCode))) MP.syncGod(); });
bindClick("god-ohk-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); GodMode.oneHitKill = !GodMode.oneHitKill; GodMode.syncUI(); if (typeof MP !== "undefined" && (MP.active || (typeof Net !== "undefined" && Net.roomCode))) MP.syncGod(); });
bindClick("god-cd-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); GodMode.zeroCooldown = !GodMode.zeroCooldown; GodMode.syncUI(); if (typeof MP !== "undefined" && (MP.active || (typeof Net !== "undefined" && Net.roomCode))) MP.syncGod(); });
bindClick("god-mag-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); GodMode.globalMagnet = !GodMode.globalMagnet; GodMode.syncUI(); });
bindClick("god-spd-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); GodMode.speedMult = GodMode.speedMult >= 3 ? 1 : GodMode.speedMult + 1; GodMode.syncUI(); });
bindClick("god-spw-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); GodMode.spawnMult = GodMode.spawnMult >= 5 ? 1 : GodMode.spawnMult + 2; GodMode.syncUI(); });
bindClick("god-luck-btn", () => { if (!requirePromoCodeAlert()) return; const seq = [1, 2, 5, 10]; GodMode.markUsed(); GodMode.luckMult = seq[(seq.indexOf(GodMode.luckMult) + 1) % seq.length]; GodMode.syncUI(); });
bindClick("god-gacha-guarantee-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); GodMode.gachaGuarantee = !GodMode.gachaGuarantee; GodMode.syncUI(); });

function requirePromoCodeAlert() {
  if (GodMode.isPromoActive()) return true;
  AudioSys.playHit();
  alert(t("msg_promo_required"));
  return false;
}

bindClick("god-infcoin-btn", () => {
  if (!requirePromoCodeAlert()) return;
  GodMode.markUsed();
  GodMode.infiniteCoins = !GodMode.infiniteCoins; // spend-bypass only, balance untouched
  GodMode.syncUI(); updateMenuText(); renderShop();
});
bindClick("god-bc-inf-btn", () => {
  if (!requirePromoCodeAlert()) return;
  GodMode.markUsed();
  GodMode.infiniteBuildCoins = !GodMode.infiniteBuildCoins;
  if (GodMode.infiniteBuildCoins) { buildCoins = Math.max(buildCoins, 9999); updateBuildCoinsUI(); }
  GodMode.syncUI();
});
bindClick("god-bc-add-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); buildCoins += 1000; updateBuildCoinsUI(); });
bindClick("god-unlock-all-btn", () => {
  if (!requirePromoCodeAlert()) return;
  GodMode.markUsed();
  HULL_SKINS.forEach(s => { if (!SaveSys.data.unlockedSkins.includes(s.id)) SaveSys.data.unlockedSkins.push(s.id); });
  SaveSys.save(); renderSkins(); AudioSys.playPowerup();
});
bindClick("god-coin-btn", () => {
  if (!requirePromoCodeAlert()) return;
  GodMode.markUsed();
  SaveSys.data.coins += 100000; SaveSys.save();
  updateMenuText(); renderShop(); updateHUD(); AudioSys.playCoin();
});
bindClick("god-lvl-btn", () => {
  if (!requirePromoCodeAlert()) return;
  GodMode.markUsed();
  if (player) {
    player.lvl++; player.pendingUpgrades++; updateHUD();
    if (state === "PLAY") triggerLevelUp();
  }
});
bindClick("god-all-upgrades-btn", () => {
  if (!requirePromoCodeAlert()) return;
  if (!player || typeof RUN_UPGRADES === "undefined") return;
  GodMode.markUsed();
  RUN_UPGRADES.forEach(u => { try { u.apply(player); } catch (e) {} });
  player.hp = player.maxHp; updateHUD();
  if (typeof addFloatText === "function") addFloatText(player.x, player.y - 40, "✦ ALL UPGRADES!", "#00ff9d");
});
bindClick("god-boss-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); if (state === "PLAY") spawnEnemy(true); });
bindClick("god-nuke-btn", () => { if (!requirePromoCodeAlert()) return; GodMode.markUsed(); for (let i = enemies.length - 1; i >= 0; i--) handleEnemyDeath(enemies[i], i); });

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