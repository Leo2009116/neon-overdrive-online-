// ============================================================
// NEON OVERDRIVE ONLINE // ui-core.js
// bind/i18n/翻譯，由 ui.js 拆出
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

