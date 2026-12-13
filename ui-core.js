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
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    lastPressAt = performance.now();
    handler(e);
    if (el.blur) el.blur(); // Space must not re-click a focused skill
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
  updateMenuText();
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


// ============================================================
// NeonUI: self-made cyberpunk controls replacing every native
// alert/confirm/prompt/select/range/color/checkbox popup.
// ============================================================
const NeonUI = {
  _toastTimer: null,
  toast(msg, tone = "cyan") {
    let el = document.getElementById("neon-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "neon-toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.dataset.tone = tone;
    el.classList.add("show");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  },
  _modal({ title, body, input, confirmText, cancelText, danger }) {
    return new Promise(resolve => {
      document.getElementById("neon-modal")?.remove();
      const ov = document.createElement("div");
      ov.id = "neon-modal";
      ov.className = "neon-modal-overlay";
      const panel = document.createElement("div");
      panel.className = "neon-modal-panel" + (danger ? " danger" : "");
      const h = document.createElement("div");
      h.className = "neon-modal-title";
      h.textContent = title || "NEON // SYSTEM";
      const b = document.createElement("div");
      b.className = "neon-modal-body";
      b.textContent = body || "";
      panel.appendChild(h); panel.appendChild(b);
      let inputEl = null;
      if (input) {
        inputEl = document.createElement("input");
        inputEl.type = input.type || "text";
        inputEl.className = "neon-modal-input";
        inputEl.placeholder = input.placeholder || "";
        inputEl.autocomplete = "off";
        panel.appendChild(inputEl);
      }
      const row = document.createElement("div");
      row.className = "neon-modal-row";
      const done = val => { ov.remove(); document.removeEventListener("keydown", onKey); resolve(val); };
      if (cancelText !== null) {
        const cancel = document.createElement("button");
        cancel.type = "button"; cancel.className = "neon-btn ghost";
        cancel.textContent = cancelText || t("neon_cancel");
        cancel.onclick = () => done(input ? null : false);
        row.appendChild(cancel);
      }
      const ok = document.createElement("button");
      ok.type = "button"; ok.className = "neon-btn" + (danger ? " danger" : "");
      ok.textContent = confirmText || t("neon_confirm");
      ok.onclick = () => done(input ? inputEl.value : true);
      row.appendChild(ok);
      panel.appendChild(row);
      ov.appendChild(panel);
      ov.addEventListener("pointerdown", e => { if (e.target === ov) done(input ? null : false); });
      const onKey = e => {
        if (e.key === "Escape") done(input ? null : false);
        if (e.key === "Enter" && input) done(inputEl.value);
      };
      document.addEventListener("keydown", onKey);
      document.body.appendChild(ov);
      setTimeout(() => (inputEl || ok).focus(), 30);
    });
  },
  confirm(body, opts = {}) { return this._modal({ body, danger: opts.danger, confirmText: opts.confirmText }); },
  prompt(body, opts = {}) { return this._modal({ body, input: { type: opts.type || "text", placeholder: opts.placeholder || "" } }); },
  message(body, opts = {}) { return this._modal({ body, cancelText: null, confirmText: opts.confirmText || t("neon_ok") }); },

  // Segmented chip control. options: [{value,label,color?}]
  segmented(container, options, value, onChange) {
    container.innerHTML = "";
    container.classList.add("neon-segmented");
    container.dataset.value = String(value);
    options.forEach(o => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "neon-chip" + (String(o.value) === String(value) ? " selected" : "");
      btn.dataset.value = String(o.value);
      if (o.color) btn.style.setProperty("--chip-accent", o.color);
      btn.innerHTML = o.html || "";
      if (!o.html) btn.textContent = o.label;
      btn.setAttribute("aria-pressed", String(o.value) === String(value) ? "true" : "false");
      btn.onclick = () => {
        container.dataset.value = String(o.value);
        container.querySelectorAll(".neon-chip").forEach(c => {
          const on = c === btn;
          c.classList.toggle("selected", on);
          c.setAttribute("aria-pressed", on ? "true" : "false");
        });
        if (onChange) onChange(o.value);
      };
      container.appendChild(btn);
    });
    return container;
  },
  setSegmented(container, value) {
    if (!container) return;
    container.dataset.value = String(value);
    container.querySelectorAll(".neon-chip").forEach(c => {
      const on = c.dataset.value === String(value);
      c.classList.toggle("selected", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    });
  },
  setSegmentedDisabled(container, disabled) {
    if (!container) return;
    container.classList.toggle("neon-disabled", !!disabled);
    container.querySelectorAll(".neon-chip").forEach(c => { c.disabled = !!disabled; });
  },

  // Neon toggle switch (replaces checkbox).
  toggle(container, checked, onChange) {
    container.innerHTML = "";
    container.classList.add("neon-toggle");
    container.dataset.checked = checked ? "1" : "";
    container.setAttribute("role", "switch");
    container.setAttribute("aria-checked", checked ? "true" : "false");
    container.tabIndex = 0;
    const knob = document.createElement("span");
    knob.className = "neon-toggle-knob";
    container.appendChild(knob);
    const flip = () => {
      if (container.classList.contains("neon-disabled")) return;
      const on = container.dataset.checked !== "1";
      this.setToggle(container, on);
      if (onChange) onChange(on);
    };
    container.onclick = flip;
    container.onkeydown = e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } };
    return container;
  },
  setToggle(container, checked) {
    if (!container) return;
    container.dataset.checked = checked ? "1" : "";
    container.setAttribute("aria-checked", checked ? "true" : "false");
    container.classList.toggle("on", !!checked);
  },

  // Custom slider: pointer drag + steppers + keyboard.
  slider(container, { min, max, step = 1, value, onInput }) {
    container.innerHTML = "";
    container.classList.add("neon-slider");
    container.dataset.value = String(value);
    const minus = document.createElement("button");
    minus.type = "button"; minus.className = "neon-step"; minus.textContent = "−";
    const track = document.createElement("div");
    track.className = "neon-slider-track";
    const fill = document.createElement("div"); fill.className = "neon-slider-fill";
    const thumb = document.createElement("div"); thumb.className = "neon-slider-thumb";
    track.appendChild(fill); track.appendChild(thumb);
    const plus = document.createElement("button");
    plus.type = "button"; plus.className = "neon-step"; plus.textContent = "+";
    container.appendChild(minus); container.appendChild(track); container.appendChild(plus);
    const clampStep = v => {
      v = Math.max(min, Math.min(max, v));
      v = Math.round((v - min) / step) * step + min;
      return Math.round(v * 1000) / 1000;
    };
    const paint = () => {
      const v = parseFloat(container.dataset.value);
      const pct = ((v - min) / (max - min)) * 100;
      fill.style.width = pct + "%";
      thumb.style.left = pct + "%";
    };
    const set = (v, fire = true) => {
      container.dataset.value = String(clampStep(v));
      paint();
      if (fire && onInput) onInput(parseFloat(container.dataset.value));
    };
    container._neonSet = set;
    minus.onclick = () => set(parseFloat(container.dataset.value) - step);
    plus.onclick = () => set(parseFloat(container.dataset.value) + step);
    let dragging = false;
    const fromEvent = e => {
      const r = track.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      set(min + f * (max - min));
    };
    track.addEventListener("pointerdown", e => {
      dragging = true;
      try { track.setPointerCapture(e.pointerId); } catch (err) {}
      fromEvent(e);
      e.preventDefault(); e.stopPropagation();
    });
    track.addEventListener("pointermove", e => { if (dragging) fromEvent(e); });
    track.addEventListener("pointerup", () => { dragging = false; });
    track.addEventListener("pointercancel", () => { dragging = false; });
    paint();
    return container;
  },
  setSlider(container, value) {
    if (container && container._neonSet) container._neonSet(value, false);
    else if (container) container.dataset.value = String(value);
  },

  // Color swatches + custom HEX (replaces native color picker).
  swatches(container, colors, value, onChange) {
    container.innerHTML = "";
    container.classList.add("neon-swatches");
    container.dataset.value = value;
    colors.forEach(c => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "neon-swatch" + (c.toLowerCase() === String(value).toLowerCase() ? " selected" : "");
      btn.style.setProperty("--sw", c);
      btn.dataset.value = c;
      btn.setAttribute("aria-label", c);
      btn.onclick = () => {
        container.dataset.value = c;
        container.querySelectorAll(".neon-swatch").forEach(x => x.classList.toggle("selected", x === btn));
        const hex = container.querySelector(".neon-hex-input");
        if (hex) hex.value = c;
        if (onChange) onChange(c);
      };
      container.appendChild(btn);
    });
    const hex = document.createElement("input");
    hex.type = "text";
    hex.className = "neon-hex-input";
    hex.value = value;
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.setAttribute("aria-label", typeof t === "function" ? t("diy_color_custom") : "HEX");
    hex.oninput = () => {
      const v = hex.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
        container.dataset.value = v;
        container.querySelectorAll(".neon-swatch").forEach(x =>
          x.classList.toggle("selected", x.dataset.value.toLowerCase() === v.toLowerCase()));
        if (onChange) onChange(v);
      }
    };
    container.appendChild(hex);
    return container;
  }
};
window.NeonUI = NeonUI;
