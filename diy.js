// ============================================================
// NEON OVERDRIVE ONLINE // diy.js
// DIY 工坊 + 按鍵佈局，由 systems.js 拆出
// ============================================================

// ==================== DIY ====================
const DiySys = {
  // ===== Combat button layout (size + position, persisted) =====
  LAYOUT_BUTTONS: [
    { id: "parry-btn", key: "layout_parry" },
    { id: "nova-btn", key: "layout_nova" },
    { id: "dash-btn", key: "layout_warp" },
    { id: "afk-Quick-btn", key: "layout_afk" },
    { id: "build-fab-wrap", key: "layout_build" },
    { id: "hud-exit-btn", key: "layout_pause" },
    { id: "hud-afk-btn", key: "layout_hud_afk" },
    { id: "hud-diy-btn", key: "layout_hud_diy" },
    { id: "hud-settings-btn", key: "layout_hud_settings" },
    { id: "hud-fullscreen-btn", key: "layout_hud_fullscreen" },
    { id: "hud-god-btn", key: "layout_hud_god" }
  ],
  _layoutSelected: "parry-btn",

  _clampLayout(v) {
    const num = (x, lo, hi, dflt) => {
      const n = Number(x);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
    };
    v = (v && typeof v === "object") ? v : {};
    return { scale: num(v.scale, 0.7, 1.6, 1), x: num(v.x, -900, 900, 0), y: num(v.y, -900, 900, 0), opacity: num(v.opacity, 0.25, 1, 1) };
  },

  getLayout(id) {
    if (!SaveSys.data.uiLayout || typeof SaveSys.data.uiLayout !== "object") SaveSys.data.uiLayout = {};
    return this._clampLayout(SaveSys.data.uiLayout[id]);
  },

  applyLayout() {
    const vw = window.innerWidth, vh = window.innerHeight, M = 4;
    this.LAYOUT_BUTTONS.forEach(b => {
      const el = document.getElementById(b.id);
      if (!el) return;
      const v = this.getLayout(b.id);
      el.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`;
      el.style.opacity = String(v.opacity);
      // After rotate, a saved offset can push the button off-screen.
      // Nudge the *rendered* position back inside (saved x/y unchanged,
      // so rotating back restores the user's layout).
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return; // hidden: clamp on next resize/show
      let dx = 0, dy = 0;
      if (r.left < M) dx = M - r.left;
      else if (r.right > vw - M) dx = (vw - M) - r.right;
      if (r.top < M) dy = M - r.top;
      else if (r.bottom > vh - M) dy = (vh - M) - r.bottom;
      if (dx || dy) {
        el.style.transform = `translate(${v.x + dx}px, ${v.y + dy}px) scale(${v.scale})`;
      }
    });
  },

  setLayout(id, patch) {
    if (!SaveSys.data.uiLayout || typeof SaveSys.data.uiLayout !== "object") SaveSys.data.uiLayout = {};
    SaveSys.data.uiLayout[id] = this._clampLayout(Object.assign({}, this.getLayout(id), patch));
    SaveSys.save();
    this.applyLayout();
    return SaveSys.data.uiLayout[id];
  },

  resetLayout() {
    SaveSys.data.uiLayout = {};
    SaveSys.save();
    this.applyLayout();
    this.syncLayoutControls();
  },

  syncLayoutControls() {
    const sel = document.getElementById("layout-btn-select");
    if (sel) {
      const cur = sel.value || this._layoutSelected;
      sel.innerHTML = "";
      this.LAYOUT_BUTTONS.forEach(b => {
        const opt = document.createElement("option");
        opt.value = b.id;
        opt.textContent = (typeof t === "function") ? t(b.key) : b.id;
        sel.appendChild(opt);
      });
      sel.value = this.LAYOUT_BUTTONS.some(b => b.id === cur) ? cur : "parry-btn";
      this._layoutSelected = sel.value;
    }
    const v = this.getLayout(this._layoutSelected);
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    const setT = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set("layout-size-slider", v.scale); setT("layout-size-val", v.scale.toFixed(2) + "x");
    set("layout-x-slider", v.x); setT("layout-x-val", String(Math.round(v.x)));
    set("layout-y-slider", v.y); setT("layout-y-val", String(Math.round(v.y)));
    set("layout-opacity-slider", v.opacity); setT("layout-opacity-val", Math.round(v.opacity * 100) + "%");
  },

  bindLayoutControls() {
    const sel = document.getElementById("layout-btn-select");
    if (sel) sel.onchange = () => { this._layoutSelected = sel.value; this.syncLayoutControls(); };
    const bindSlider = (id, field, fmt) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.oninput = () => {
        const v = this.setLayout(this._layoutSelected, { [field]: parseFloat(el.value) });
        const valEl = document.getElementById(id.replace("-slider", "-val"));
        if (valEl) valEl.textContent = fmt(v[field]);
      };
    };
    bindSlider("layout-size-slider", "scale", x => x.toFixed(2) + "x");
    bindSlider("layout-x-slider", "x", x => String(Math.round(x)));
    bindSlider("layout-y-slider", "y", x => String(Math.round(x)));
    bindSlider("layout-opacity-slider", "opacity", x => Math.round(x * 100) + "%");
    const enterBtn = document.getElementById("layout-editor-btn");
    if (enterBtn) enterBtn.onclick = () => this.openLayoutEditor();
    const resetBtn = document.getElementById("layout-reset-btn");
    if (resetBtn) resetBtn.onclick = () => {
      this.resetLayout();
      const msg = document.getElementById("layout-msg");
      if (msg) msg.textContent = (typeof t === "function") ? t("layout_reset_done") : "Layout reset";
      AudioSys.playPowerup();
    };
    this.syncLayoutControls();
  },

  init() {
    const d = SaveSys.data.diy;
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    setVal("diy-bullet-shape", d.bulletShape);
    setVal("diy-bullet-color", d.bulletColor);
    setVal("diy-bullet-traj", d.bulletTraj);
    setVal("diy-bsize-slider", d.bulletScale);
    setVal("diy-turret-shape", d.turretShape);
    setVal("diy-turret-color", d.turretColor);
    const bsizeVal = document.getElementById("diy-bsize-val");
    if (bsizeVal) bsizeVal.textContent = d.bulletScale.toFixed(1) + "x";

    this.renderPreview();
    this.bindTabs();
    this.bindInputs();
    this.bindLayoutControls();
    this.applyLayout();
  },

  bindTabs() {
    document.querySelectorAll("[data-diytab]").forEach(tab => {
      tab.onclick = () => {
        const t = tab.getAttribute("data-diytab");
        document.querySelectorAll("[data-diytab]").forEach(x => x.classList.toggle("active", x === tab));
        document.getElementById("diy-panel-weapon")?.classList.toggle("hidden", t !== "weapon");
        document.getElementById("diy-panel-turret")?.classList.toggle("hidden", t !== "turret");
        document.getElementById("diy-panel-buttons")?.classList.toggle("hidden", t !== "buttons");
        if (t === "buttons") DiySys.syncLayoutControls();
        if (t === "turret") this.renderPreview();
      };
    });
  },

  bindInputs() {
    const el = (id) => document.getElementById(id);
    const bsizeSlider = el("diy-bsize-slider");
    if (bsizeSlider) {
      bsizeSlider.oninput = () => {
        const v = parseFloat(bsizeSlider.value) || 1;
        const bsizeVal = el("diy-bsize-val");
        if (bsizeVal) bsizeVal.textContent = v.toFixed(1) + "x";
        SaveSys.data.diy.bulletScale = v;
      };
    }
    const tcolor = el("diy-turret-color");
    if (tcolor) tcolor.oninput = () => { SaveSys.data.diy.turretColor = tcolor.value; this.renderPreview(); };
    const tshape = el("diy-turret-shape");
    if (tshape) tshape.onchange = () => { SaveSys.data.diy.turretShape = tshape.value; this.renderPreview(); };

    const saveBtn = el("diy-save-btn");
    if (saveBtn) {
      saveBtn.onclick = () => {
        SaveSys.data.diy.bulletShape = el("diy-bullet-shape")?.value || "CIRCLE";
        SaveSys.data.diy.bulletColor = el("diy-bullet-color")?.value || "#00f3ff";
        SaveSys.data.diy.bulletTraj = el("diy-bullet-traj")?.value || "STRAIGHT";
        SaveSys.data.diy.bulletScale = parseFloat(el("diy-bsize-slider")?.value) || 1;
        SaveSys.data.diy.turretShape = el("diy-turret-shape")?.value || "HEX";
        SaveSys.data.diy.turretColor = el("diy-turret-color")?.value || "#00ff9d";
        SaveSys.save();
        AchievementSys.unlock("diy_creator");
        AudioSys.playPowerup();
        alert(t("msg_diy_saved"));
      };
    }
  },

  renderPreview() {
    const canvas = document.getElementById("diy-turret-preview-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = "#04060c"; ctx.fillRect(0, 0, w, h);
    // 網格
    ctx.strokeStyle = "rgba(0,243,255,.1)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    // 用 NeonDecor 繪製
    if (window.NeonDecor && window.NeonDecor.renderBuilding) {
      const mock = {
        x: w / 2, y: h / 2 + 10, r: 22, hp: 100, maxHp: 100,
        type: "TURRET", tick: 20, aimAngle: Math.PI, recoil: 0, hitFlash: 0
      };
      // 需要先 translate
      const origRender = window.NeonDecor.renderBuilding;
      origRender(ctx, mock, SaveSys.data.diy.turretShape, SaveSys.data.diy.turretColor, false);
    }
  }
};

