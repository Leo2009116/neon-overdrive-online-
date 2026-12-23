;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix55-test");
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
  if (typeof NeonMaps !== "undefined") NeonMaps.syncPickers();
  if (typeof syncQuickTiles === "function") syncQuickTiles();
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const k = el.getAttribute("data-i18n");
    if (k) el.innerHTML = (typeof NeonIconExpand === "function") ? NeonIconExpand(t(k)) : t(k);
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
  if (bankEl) {
    bankEl.textContent = fmtCompact(SaveSys.data.coins);
    bankEl.title = String(Math.max(0, Math.floor(Number(SaveSys.data.coins) || 0)));
  }
  const bestEl = document.getElementById("best-wave-txt");
  if (bestEl) bestEl.textContent = SaveSys.data.bestWave || 1;
  if (window.NeonLobby && NeonLobby._built) NeonLobby.refresh();
}

function handleSubModalClose(modalId) {
  document.getElementById(modalId)?.classList.add("hidden");
  if (modalId === "account-overlay") {
    // Account is only reached from Settings; closing it returns
    // there so battle pause/resume flags are still honoured by
    // the settings close path instead of softlocking in PAUSE.
    if (typeof openSettingsModal === "function") openSettingsModal();
    else document.getElementById("settings-overlay")?.classList.remove("hidden");
    return;
  }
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
  _toastQueue: [],
  _toastActive: 0,
  toast(msg, tone = "cyan") {
    // Queue, max 3 visible, top-centre stack: never covers the
    // bottom-right skill arc. Extra toasts wait their turn.
    // uifix50: dedupe identical toasts (GRAFFITI NOVA x3 stack).
    msg = String(msg);
    if (this._toastQueue.some(q => q.msg === msg)) return;
    const stack = document.getElementById("neon-toast-stack");
    if (stack && [...stack.children].some(el => el.dataset.msg === msg)) return;
    this._toastQueue.push({ msg, tone });
    if (this._toastQueue.length > 12) this._toastQueue.splice(0, this._toastQueue.length - 12);
    this._drainToasts();
  },
  _drainToasts() {
    let stack = document.getElementById("neon-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "neon-toast-stack";
      document.body.appendChild(stack);
    }
    while (this._toastActive < 3 && this._toastQueue.length) {
      const { msg, tone } = this._toastQueue.shift();
      const el = document.createElement("div");
      el.className = "neon-toast-item";
      if (!document.getElementById("neon-toast")) el.id = "neon-toast";
      el.setAttribute("role", "status");
      el.textContent = (typeof NeonStripIcons === "function") ? NeonStripIcons(msg) : msg;
      el.dataset.tone = tone;
      el.dataset.msg = msg;
      stack.appendChild(el);
      this._toastActive++;
      requestAnimationFrame(() => el.classList.add("show"));
      setTimeout(() => {
        el.classList.remove("show");
        setTimeout(() => {
          if (!el.isConnected) return; // cleared on lobby entry
          el.remove(); this._toastActive--; this._drainToasts();
        }, 140);
      }, 1600); // uifix50: snappier (was 2800, felt slow to leave)
    }
  },
  clearToasts() {
    // uifix50: battle toasts die on battle exit / lobby entry.
    this._toastQueue.length = 0;
    this._toastActive = 0;
    document.getElementById("neon-toast-stack")?.replaceChildren();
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
      h.textContent = (typeof NeonStripIcons === "function") ? NeonStripIcons(title || "NEON // SYSTEM") : (title || "NEON // SYSTEM");
      const b = document.createElement("div");
      b.className = "neon-modal-body";
      b.textContent = (typeof NeonStripIcons === "function") ? NeonStripIcons(body || "") : (body || "");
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

// ============================================================
// MEGA-UPDATE UI P0+P1: i18n extras / maps / compact numbers /
// haptics / quick tiles / HUD polish (merged bar, radial CD,
// ready pop, low-HP vignette, upgrade-card rarity).
// I18N lives in data.js (not a UI file): merge new keys here so
// zh/en parity holds without touching data.js.
// ============================================================
(function mergeUiI18n() {
  if (typeof I18N === "undefined") return;
  const zh = {
    btn_play: "出擊 PLAY", tab_armory: "強化", tab_cons: "命座",
    map_select: "選擇地圖 (MAP):",
    map_neon_city: "霓虹都市", map_neon_city_d: "經典街區 · 均衡",
    map_void_rift: "虛空裂隙", map_void_rift_d: "裂隙重壓 · 高壓",
    map_solar_forge: "太陽熔爐", map_solar_forge_d: "熔爐熱浪 · 爆發",
    map_host_pick: "房主選擇，客機跟隨", map_guest_follow: "跟隨房主選擇",
    qt_glow: "光效", qt_sfx: "音效", qt_haptics: "震動",
    set_haptics: "震動回饋",
    mp_waiting_names: "等緊：", mp_ready_now: "準備好就撳準備",
    layout_overlap: "按鍵重疊：", layout_overlap_ok: "佈局 OK（無重疊）",
    rarity_r: "R", rarity_sr: "SR", rarity_ssr: "SSR"
  };
  const en = {
    btn_play: "PLAY", tab_armory: "ARMORY", tab_cons: "CONSTEL.",
    map_select: "SELECT MAP:",
    map_neon_city: "Neon City", map_neon_city_d: "Classic blocks · balanced",
    map_void_rift: "Void Rift", map_void_rift_d: "Rift pressure · intense",
    map_solar_forge: "Solar Forge", map_solar_forge_d: "Forge heat · burst",
    map_host_pick: "Host picks, guests follow", map_guest_follow: "Following host pick",
    qt_glow: "Glow", qt_sfx: "Sound", qt_haptics: "Haptics",
    set_haptics: "Haptic feedback",
    mp_waiting_names: "Waiting: ", mp_ready_now: "Tap Ready when set",
    layout_overlap: "Buttons overlap: ", layout_overlap_ok: "Layout OK (no overlap)",
    rarity_r: "R", rarity_sr: "SR", rarity_ssr: "SSR"
  };
  [["zh", zh], ["en", en]].forEach(([lang, dict]) => {
    if (!I18N[lang]) I18N[lang] = {};
    Object.entries(dict).forEach(([k, v]) => { if (!(k in I18N[lang])) I18N[lang][k] = v; });
  });
})();

// Compact K/M/B for score/coins (exact value stays in title attr).
function fmtCompact(n) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v < 10000) return String(v);
  const units = [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [div, suf] of units) {
    if (v >= div) {
      const x = v / div;
      return (x >= 100 ? Math.round(x) : Math.round(x * 10) / 10) + suf;
    }
  }
  return String(v);
}
window.fmtCompact = fmtCompact;

// ---- Haptics (settings.haptics; localStorage mirror because
// save.js sanitize whitelists settings fields) ----
const NeonHaptics = {
  enabled() {
    const s = (typeof SaveSys !== "undefined" && SaveSys.data?.settings) || {};
    if (typeof s.haptics === "boolean") return s.haptics;
    try { return localStorage.getItem("neon_haptics") !== "0"; } catch (e) { return true; }
  },
  set(on) {
    if (typeof SaveSys !== "undefined" && SaveSys.data?.settings) {
      SaveSys.data.settings.haptics = !!on;
      SaveSys.save();
    }
    try { localStorage.setItem("neon_haptics", on ? "1" : "0"); } catch (e) {}
    if (on) this.pulse(20);
  },
  pulse(pattern) {
    if (!this.enabled()) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }
};
window.NeonHaptics = NeonHaptics;

// ---- Maps: UI + sync field only (gameplay is another team) ----
// Contract: settings.mapId + window.__selectedMapId +
// "neon-map-change" CustomEvent {detail:{mapId, source}}.
const NeonMaps = {
  LIST: [
    { id: "neon-city", nameKey: "map_neon_city", descKey: "map_neon_city_d", accent: "#00f3ff" },
    { id: "void-rift", nameKey: "map_void_rift", descKey: "map_void_rift_d", accent: "#b829ff" },
    { id: "solar-forge", nameKey: "map_solar_forge", descKey: "map_solar_forge_d", accent: "#ff9500" }
  ],
  list() {
    // Prefer the gameplay team's MAP_DEFS (data.js) as the single
    // source for names/descs/theme; fall back to the UI list.
    if (typeof MAP_DEFS !== "undefined" && Array.isArray(MAP_DEFS) && MAP_DEFS.length) {
      const isEn = typeof SaveSys !== "undefined" && SaveSys.data?.lang === "en";
      return MAP_DEFS.map(d => ({
        id: d.id,
        name: isEn ? d.nameEn : d.nameZh,
        desc: isEn ? d.descEn : d.descZh,
        accent: d.theme?.accent || "#00f3ff"
      }));
    }
    return this.LIST.map(m => ({
      id: m.id,
      name: typeof t === "function" ? t(m.nameKey) : m.id,
      desc: typeof t === "function" ? t(m.descKey) : "",
      accent: m.accent
    }));
  },
  normalize(id) {
    if (typeof normalizeMapId === "function") return normalizeMapId(id);
    return this.LIST.some(m => m.id === id) ? id : "neon-city";
  },
  name(id) {
    const m = this.list().find(x => x.id === this.normalize(id));
    return m ? m.name : this.normalize(id);
  },
  stored() {
    const s = (typeof SaveSys !== "undefined" && SaveSys.data?.settings) || {};
    if (s.mapId) return this.normalize(s.mapId);
    try { return this.normalize(localStorage.getItem("neon_map_id")); }
    catch (e) { return "neon-city"; }
  },
  // persist=false: guest following host (global changes, own
  // stored preference does not).
  set(id, opts = {}) {
    const mapId = this.normalize(id);
    window.__selectedMapId = mapId;
    if (opts.persist !== false) {
      if (typeof SaveSys !== "undefined" && SaveSys.data?.settings) {
        SaveSys.data.settings.mapId = mapId;
        SaveSys.save();
      }
      try { localStorage.setItem("neon_map_id", mapId); } catch (e) {}
    }
    this.syncPickers();
    try {
      document.dispatchEvent(new CustomEvent("neon-map-change",
        { detail: { mapId, source: opts.source || "ui" } }));
    } catch (e) {}
    return mapId;
  },
  renderPicker(container, opts = {}) {
    if (!container) return;
    const value = this.normalize(opts.value || window.__selectedMapId || this.stored());
    container.innerHTML = "";
    this.list().forEach(m => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "map-card" + (m.id === value ? " selected" : "");
      btn.dataset.mapId = m.id;
      // Menu cards carry data-map (SettingsSys.syncUI marks the
      // selected one); lobby cards must not, guest follows host.
      if (opts.source === "menu") btn.setAttribute("data-map", m.id);
      btn.style.setProperty("--map-accent", m.accent);
      btn.setAttribute("aria-pressed", m.id === value ? "true" : "false");
      btn.disabled = !!opts.disabled;
      const name = document.createElement("span");
      name.textContent = m.name;
      const desc = document.createElement("small");
      desc.textContent = m.desc;
      btn.appendChild(name); btn.appendChild(desc);
      btn.onclick = () => { if (opts.onChange) opts.onChange(m.id); };
      container.appendChild(btn);
    });
  },
  syncPickers() {
    document.querySelectorAll("[data-map-picker]").forEach(box => {
      const isLobby = box.dataset.mapSource === "lobby";
      const value = isLobby
        ? (window.__selectedMapId || this.stored())
        : this.stored();
      const disabled = box.dataset.mapDisabled === "1";
      // Rebuild only when language/value/disabled changed.
      const sig = [value, disabled, (typeof SaveSys !== "undefined" && SaveSys.data?.lang) || "zh"].join("|");
      if (box.dataset.mapSig === sig && box.querySelector(".map-card")) return;
      box.dataset.mapSig = sig;
      this.renderPicker(box, {
        value, disabled, source: isLobby ? "lobby" : "menu",
        onChange: id => {
          if (isLobby && typeof MP !== "undefined" && MP._setMapId) {
            MP._setMapId(id, true); // host path: sync + ready reset
          } else {
            this.set(id, { source: isLobby ? "lobby" : "menu" });
            if (typeof AudioSys !== "undefined") AudioSys.playCoin();
            NeonHaptics.pulse(12);
          }
        }
      });
    });
    const note = document.getElementById("mp-map-note");
    if (note && typeof t === "function") {
      const guest = typeof MP !== "undefined" && !MP.isHost &&
        typeof Net !== "undefined" && !!Net.roomCode;
      note.textContent = (guest ? t("map_guest_follow") : t("map_host_pick")) +
        " · " + this.name(window.__selectedMapId || this.stored());
    }
  }
};
window.NeonMaps = NeonMaps;
window.__selectedMapId = NeonMaps.stored();
if (typeof SaveSys !== "undefined" && SaveSys.data?.settings &&
    !SaveSys.data.settings.mapId) {
  SaveSys.data.settings.mapId = window.__selectedMapId;
}

// ---- Settings quick tiles sync ----
function syncQuickTiles() {
  const s = (typeof SaveSys !== "undefined" && SaveSys.data?.settings) || {};
  const set = (id, on, label) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle("qt-on", !!on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
    const st = el.querySelector(".quick-tile-state");
    if (st) st.textContent = label;
  };
  set("qt-glow-btn", s.neonGlow === true, s.neonGlow === true ? "ON" : "OFF"); // glow toggle, default OFF (uifix8)
  set("qt-sfx-btn", !!s.sfx, s.sfx ? "ON" : "OFF");
  const autoState = document.getElementById("levelup-auto-state");
  if (autoState) autoState.textContent = s.autoPickUpgrade ? "ON" : "OFF";
}
window.syncQuickTiles = syncQuickTiles;

// ---- HUD polish loop (100ms; cheap DOM writes only on change) ----
(function hudPolish() {
  const prevCd = {};
  let cdInit = false;
  const setText = (id, v) => {
    const el = document.getElementById(id);
    if (el && el.textContent !== v) el.textContent = v;
    return el;
  };
  function skillStates() {
    // Returns {btnId: {remain, max}} in ms (MP) or frames (SP).
    const out = {};
    if (typeof MP !== "undefined" && MP.active && MP.players?.[MP.myId]) {
      const me = MP.players[MP.myId], now = performance.now();
      out["parry-btn"] = { remain: Math.max(0, (me.parryCdUntil || 0) - now), max: MP.SKILL.PARRY_CD, sec: 1000 };
      out["nova-btn"] = { remain: Math.max(0, (me.novaCdUntil || 0) - now), max: MP.SKILL.NOVA_CD, sec: 1000 };
    } else if (typeof player !== "undefined" && player) {
      const zero = typeof GodMode !== "undefined" && GodMode.zeroCooldown;
      out["parry-btn"] = { remain: (typeof ParrySys !== "undefined" && ParrySys.active > 0) ? 0 : (typeof ParrySys !== "undefined" ? ParrySys.cd : 0), max: (typeof ParrySys !== "undefined" ? ParrySys.CD : 96), sec: 60 };
      out["nova-btn"] = { remain: zero ? 0 : player.burstCd, max: player.burstMaxCd || 420, sec: 60 };
    }
    return out;
  }
  function tick() {
    try {
      const hud = document.getElementById("active-skills-hud");
      const skillsVisible = hud && !hud.classList.contains("hidden");
      // Merged HP+SHD bar widths (engine sets each vs own max;
      // re-scale vs combined pool so segments share one track).
      let hpFrac = null;
      if (typeof MP !== "undefined" && MP.active && MP.players?.[MP.myId]) {
        const me = MP.players[MP.myId];
        if (me.maxHp > 0) hpFrac = me.hp / me.maxHp;
      } else if (typeof player !== "undefined" && player && player.maxHp > 0) {
        hpFrac = player.hp / player.maxHp;
        const pool = player.maxHp + Math.max(0, player.maxShield || 0);
        const hpBar = document.getElementById("hp-bar");
        const shBar = document.getElementById("shield-bar");
        if (hpBar) hpBar.style.width = Math.max(0, Math.min(100, player.hp / pool * 100)) + "%";
        if (shBar) shBar.style.width = Math.max(0, Math.min(100, (player.shield || 0) / pool * 100)) + "%";
        // Wave countdown to next wave (600 frames @60Hz).
        if (typeof waveTimer !== "undefined" && typeof state !== "undefined" && state === "PLAY") {
          const remain = Math.max(0, Math.ceil((600 - waveTimer) / 60));
          setText("wave-timer-text", "· " + remain + "s");
        }
        // Compact score/coins badges (engine writes raw numbers).
        [["score-text", typeof score !== "undefined" ? score : 0],
         ["coin-text", typeof runCoins !== "undefined" ? runCoins : 0]].forEach(([id, v]) => {
          const el = document.getElementById(id);
          if (!el) return;
          const txt = fmtCompact(v);
          if (el.textContent !== txt) el.textContent = txt;
          el.title = String(Math.max(0, Math.floor(Number(v) || 0)));
        });
      }
      const inPlay = (typeof state !== "undefined" && state === "PLAY") ||
        (typeof MP !== "undefined" && MP.active);
      document.body.classList.toggle("low-hp",
        !!(inPlay && hpFrac !== null && hpFrac > 0 && hpFrac <= 0.3));
      // Radial CD sweep + seconds + ready pop (no glow needed).
      if (skillsVisible) {
        const states = skillStates();
        Object.entries(states).forEach(([id, st]) => {
          const btn = document.getElementById(id);
          if (!btn) return;
          const frac = st.max > 0 ? Math.max(0, Math.min(1, st.remain / st.max)) : 0;
          btn.style.setProperty("--cd-deg", Math.round(frac * 360) + "deg");
          const secEl = btn.querySelector(".skill-cd-sec");
          if (secEl) {
            const label = st.remain > 0 ? String(Math.ceil(st.remain / st.sec)) : "";
            if (secEl.textContent !== label) secEl.textContent = label;
          }
          const onCd = st.remain > 0;
          if (cdInit && prevCd[id] && !onCd && inPlay && !document.hidden) {
            btn.classList.remove("skill-ready-pop");
            void btn.offsetWidth; // restart animation
            btn.classList.add("skill-ready-pop");
            setTimeout(() => btn.classList.remove("skill-ready-pop"), 480);
            if (typeof AudioSys !== "undefined" && AudioSys.playTone) {
              AudioSys.playTone(1320, 0.07, "sine", 0.05);
            }
            NeonHaptics.pulse(12);
          }
          prevCd[id] = onCd;
        });
        cdInit = true;
      } else {
        cdInit = false;
      }
      // Auto-pick state stays visible on the level-up sheet.
      if (typeof syncQuickTiles === "function") {
        const autoState = document.getElementById("levelup-auto-state");
        const on = !!(typeof SaveSys !== "undefined" &&
          SaveSys.data?.settings?.autoPickUpgrade);
        if (autoState && autoState.textContent !== (on ? "ON" : "OFF")) {
          autoState.textContent = on ? "ON" : "OFF";
        }
      }
    } catch (e) { /* HUD polish must never break the game loop */ }
  }
  setInterval(tick, 100);
})();

// ---- Upgrade cards: rarity chip (cards are built by engine.js;
// presentation tiers live here, whole card is already a button) ----
(function upgradeCardRarity() {
  const TIERS = {
    multishot: ["SSR", "#ffee00"], pierce: ["SSR", "#ffee00"],
    orbital: ["SR", "#d8b4fe"], drone: ["SR", "#d8b4fe"],
    tesla: ["SR", "#d8b4fe"], missile: ["SR", "#d8b4fe"],
    vamp: ["SR", "#d8b4fe"], Attack_spd: ["R", "#00f3ff"],
    ricochet: ["R", "#00f3ff"]
  };
  const box = document.getElementById("upgrade-choices");
  if (!box || typeof MutationObserver === "undefined") return;
  const augment = () => {
    box.querySelectorAll(".upgrade-card").forEach(card => {
      if (card.querySelector(".upgrade-rarity")) return;
      const tier = TIERS[card.dataset.upgradeId] || ["R", "#00f3ff"];
      const chip = document.createElement("span");
      chip.className = "upgrade-rarity";
      chip.style.setProperty("--rarity-color", tier[1]);
      chip.textContent = tier[0];
      card.appendChild(chip);
    });
  };
  new MutationObserver(augment).observe(box, { childList: true });
  augment();
})();
