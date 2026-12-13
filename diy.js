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
    if (!this.LAYOUT_BUTTONS.some(b => b.id === this._layoutSelected)) {
      this._layoutSelected = "parry-btn";
    }
    const sel = document.getElementById("layout-btn-select");
    if (sel && typeof NeonUI !== "undefined") {
      NeonUI.segmented(sel,
        this.LAYOUT_BUTTONS.map(b => ({ value: b.id, label: t(b.key) })),
        this._layoutSelected,
        id => { this._layoutSelected = id; this.syncLayoutControls(); });
      NeonUI.setSegmented(sel, this._layoutSelected);
    }
    const v = this.getLayout(this._layoutSelected);
    const setSlider = (id, val, valId, txt) => {
      const el = document.getElementById(id);
      if (el && typeof NeonUI !== "undefined") NeonUI.setSlider(el, val);
      else if (el) el.dataset.value = String(val);
      const valEl = document.getElementById(valId);
      if (valEl) valEl.textContent = txt;
    };
    setSlider("layout-size-slider", v.scale, "layout-size-val", v.scale.toFixed(2) + "x");
    setSlider("layout-x-slider", v.x, "layout-x-val", String(Math.round(v.x)));
    setSlider("layout-y-slider", v.y, "layout-y-val", String(Math.round(v.y)));
    setSlider("layout-opacity-slider", v.opacity, "layout-opacity-val",
      Math.round(v.opacity * 100) + "%");
  },

  bindLayoutControls() {
    const bindSlider = (id, field, min, max, step, fmt) => {
      const el = document.getElementById(id);
      if (!el || typeof NeonUI === "undefined") return;
      NeonUI.slider(el, {
        min, max, step, value: this.getLayout(this._layoutSelected)[field],
        onInput: val => {
          const v = this.setLayout(this._layoutSelected, { [field]: val });
          const valEl = document.getElementById(id.replace("-slider", "-val"));
          if (valEl) valEl.textContent = fmt(v[field]);
        }
      });
    };
    bindSlider("layout-size-slider", "scale", 0.7, 1.6, 0.05, x => x.toFixed(2) + "x");
    bindSlider("layout-x-slider", "x", -900, 900, 2, x => String(Math.round(x)));
    bindSlider("layout-y-slider", "y", -900, 900, 2, x => String(Math.round(x)));
    bindSlider("layout-opacity-slider", "opacity", 0.25, 1, 0.05,
      x => Math.round(x * 100) + "%");
    const enterBtn = document.getElementById("layout-editor-btn");
    if (enterBtn) enterBtn.onclick = () => this.openLayoutEditor();
    const resetBtn = document.getElementById("layout-reset-btn");
    if (resetBtn) resetBtn.onclick = async () => {
      if (typeof NeonUI !== "undefined" &&
          !(await NeonUI.confirm(t("layout_reset"), { danger: true }))) return;
      this.resetLayout();
      const msg = document.getElementById("layout-msg");
      if (msg) msg.textContent = t("layout_reset_done");
      if (typeof NeonUI !== "undefined") NeonUI.toast(t("layout_reset_done"));
      AudioSys.playPowerup();
    };
    this.syncLayoutControls();
  },

  // Instant apply + autosave for every weapon field: the preview
  // (and the next shot / MP sync) always matches what is on screen.
  bulletColor() {
    return typeof planeBulletColor === "function"
      ? planeBulletColor(SaveSys.data.selectedSkin) : "#00f3ff";
  },
  syncBulletColorFollow() {
    const box = document.getElementById("diy-bullet-color-follow");
    if (!box) return;
    const skin = (typeof HULL_SKINS !== "undefined")
      ? HULL_SKINS.find(h => h.id === SaveSys.data.selectedSkin) : null;
    const color = this.bulletColor();
    box.style.setProperty("--hull-color", color);
    const name = document.getElementById("diy-bullet-color-name");
    if (name) {
      const raw = skin ? (SaveSys.data.lang === "en" ? skin.nameEn : skin.nameZh) : "";
      name.textContent = raw.replace(/^[^\p{L}\p{N}]+/u, "").trim() + " · " + color.toUpperCase();
    }
  },
  _applyDiy(patch) {
    const clean = Object.assign({}, patch);
    delete clean.bulletColor; // color follows hull, never user-picked
    Object.assign(SaveSys.data.diy, clean);
    delete SaveSys.data.diy.bulletColor;
    SaveSys.save();
    if (typeof MP !== "undefined" && MP.syncLoadout) MP.syncLoadout();
    this.drawPreview(performance.now());
    this.startPreview();
  },

  init() {
    const d = SaveSys.data.diy;
    if (!["CIRCLE", "STAR", "HEART", "DIAMOND", "LASER"].includes(d.bulletShape)) d.bulletShape = "CIRCLE";
    delete d.bulletColor; // legacy saves: color now follows hull
    if (!["STRAIGHT", "WAVE", "SPIRAL"].includes(d.bulletTraj)) d.bulletTraj = "STRAIGHT";
    d.bulletScale = Math.max(0.6, Math.min(2.2, Number(d.bulletScale) || 1));
    const el = id => document.getElementById(id);
    if (typeof NeonUI !== "undefined") {
      if (el("diy-bullet-shape")) NeonUI.segmented(el("diy-bullet-shape"), [
        { value: "CIRCLE", label: t("opt_energy_ball"), color: planeBulletColor(SaveSys.data.selectedSkin) },
        { value: "STAR", label: t("opt_shuriken"), color: planeBulletColor(SaveSys.data.selectedSkin) },
        { value: "HEART", label: t("opt_heart"), color: planeBulletColor(SaveSys.data.selectedSkin) },
        { value: "DIAMOND", label: t("opt_crystal"), color: planeBulletColor(SaveSys.data.selectedSkin) },
        { value: "LASER", label: t("opt_laser"), color: planeBulletColor(SaveSys.data.selectedSkin) }
      ], d.bulletShape, v => this._applyDiy({ bulletShape: v }));
      if (el("diy-bullet-traj")) NeonUI.segmented(el("diy-bullet-traj"), [
        { value: "STRAIGHT", label: t("opt_straight"), color: planeBulletColor(SaveSys.data.selectedSkin) },
        { value: "WAVE", label: t("opt_wave"), color: planeBulletColor(SaveSys.data.selectedSkin) },
        { value: "SPIRAL", label: t("opt_spiral"), color: planeBulletColor(SaveSys.data.selectedSkin) }
      ], d.bulletTraj, v => this._applyDiy({ bulletTraj: v }));
      if (el("diy-bsize-slider")) NeonUI.slider(el("diy-bsize-slider"), {
        min: 0.6, max: 2.2, step: 0.2, value: d.bulletScale,
        onInput: v => {
          const valEl = el("diy-bsize-val");
          if (valEl) valEl.textContent = v.toFixed(1) + "x";
          this._applyDiy({ bulletScale: v });
        }
      });
    }
    const bsizeVal = el("diy-bsize-val");
    if (bsizeVal) bsizeVal.textContent = d.bulletScale.toFixed(1) + "x";
    this.syncBulletColorFollow();
    this.bindTabs();
    this.bindInputs();
    this.bindLayoutControls();
    this.applyLayout();
    this.drawPreview(performance.now());
    this.startPreview();
  },

  bindTabs() {
    document.querySelectorAll("[data-diytab]").forEach(tab => {
      tab.onclick = () => {
        const name = tab.getAttribute("data-diytab");
        document.querySelectorAll("[data-diytab]").forEach(x =>
          x.classList.toggle("active", x === tab));
        document.getElementById("diy-panel-weapon")?.classList.toggle("hidden", name !== "weapon");
        document.getElementById("diy-panel-buttons")?.classList.toggle("hidden", name !== "buttons");
        if (name === "buttons") this.syncLayoutControls();
        if (name === "weapon") { this.drawPreview(performance.now()); this.startPreview(); }
      };
    });
  },

  bindInputs() {
    const saveBtn = document.getElementById("diy-save-btn");
    if (!saveBtn) return;
    saveBtn.onclick = () => {
      // Fields already applied+autosaved instantly; the button is
      // the explicit confirm: final dataset sync, achievement,
      // toast, then close (respecting pause-return routing).
      const el = id => document.getElementById(id);
      const d = SaveSys.data.diy;
      if (el("diy-bullet-shape")?.dataset.value) d.bulletShape = el("diy-bullet-shape").dataset.value;
      delete d.bulletColor;
      if (el("diy-bullet-traj")?.dataset.value) d.bulletTraj = el("diy-bullet-traj").dataset.value;
      const scale = parseFloat(el("diy-bsize-slider")?.dataset.value);
      if (Number.isFinite(scale)) d.bulletScale = Math.max(0.6, Math.min(2.2, scale));
      SaveSys.save();
      if (typeof MP !== "undefined" && MP.syncLoadout) MP.syncLoadout();
      if (typeof AchievementSys !== "undefined") AchievementSys.unlock("diy_creator");
      AudioSys.playPowerup();
      if (typeof NeonUI !== "undefined") NeonUI.toast(t("msg_diy_saved"), "gold");
      this.stopPreview();
      if (typeof handleSubModalClose === "function") handleSubModalClose("diy-overlay");
      else document.getElementById("diy-overlay")?.classList.add("hidden");
    };
  },

  // Animated bullet preview: rAF runs only while the DIY overlay
  // + weapon panel are visible; it self-stops when hidden.
  _previewRaf: null,
  _previewVisible() {
    const ov = document.getElementById("diy-overlay");
    const panel = document.getElementById("diy-panel-weapon");
    return !!(ov && panel && !ov.classList.contains("hidden") &&
      !panel.classList.contains("hidden") && !document.hidden);
  },
  startPreview() {
    if (this._previewRaf || !this._previewVisible()) return;
    const step = ts => {
      this._previewRaf = null;
      if (!this._previewVisible()) return;
      this.drawPreview(ts);
      this._previewRaf = requestAnimationFrame(step);
    };
    this._previewRaf = requestAnimationFrame(step);
  },
  stopPreview() {
    if (this._previewRaf) cancelAnimationFrame(this._previewRaf);
    this._previewRaf = null;
  },
  renderPreview() { this.drawPreview(performance.now()); this.startPreview(); },
  drawPreview(now) {
    const canvas = document.getElementById("diy-preview-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const d = SaveSys.data.diy;
    ctx.fillStyle = "#04060c"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(0,243,255,.10)"; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 22) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 22) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.strokeStyle = "rgba(255,0,127,.25)";
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    const tSec = (Number(now) || 0) / 1000;
    const r = Math.max(3, 7 * (Number(d.bulletScale) || 1));
    for (let i = 0; i < 4; i++) {
      const frac = ((tSec * 0.28 + i / 4) % 1 + 1) % 1;
      const x = 24 + frac * (w - 48);
      let y = h / 2;
      if (d.bulletTraj === "WAVE") y += Math.sin(frac * Math.PI * 4 - tSec * 2) * h * 0.28;
      else if (d.bulletTraj === "SPIRAL") {
        const a = frac * Math.PI * 6 - tSec * 3;
        y += Math.sin(a) * h * 0.30;
      }
      // Trail
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = this.bulletColor(); ctx.lineWidth = Math.max(1, r * 0.45);
      ctx.shadowColor = this.bulletColor(); ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(Math.max(6, x - 34), y); ctx.lineTo(x, y); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.shadowColor = this.bulletColor(); ctx.shadowBlur = 14;
      if (typeof renderBulletShape === "function") {
        renderBulletShape(ctx, { x, y, vx: 1, vy: 0, r, color: this.bulletColor(), shape: d.bulletShape });
      } else {
        ctx.fillStyle = this.bulletColor();
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
};

