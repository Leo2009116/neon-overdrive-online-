// ============================================================
// NEON OVERDRIVE ONLINE // layout-editor.js
// PUBG-style drag layout editor: fullscreen overlay, drag the
// actual HUD buttons (clones) to reposition, tap to select,
// size + opacity sliders, snap, save/cancel/reset.
// Draft edits only persist on 保存 (Save).
// ============================================================

Object.assign(DiySys, {
  _editorDraft: null,
  _editorSelected: "parry-btn",
  _editorSnap: true,

  // Pure helpers (harness-tested)
  _layoutSnapVal(v, snapOn) { return snapOn ? Math.round(v / 8) * 8 : Math.round(v); },
  _layoutClampDrag(v, baseRect, vw, vh) {
    // Keep the whole proxy inside an 8px safe area.
    const loX = 8 - baseRect.left, hiX = vw - 8 - baseRect.right;
    const loY = 8 - baseRect.top, hiY = vh - 8 - baseRect.bottom;
    return {
      x: Math.max(-420, Math.min(420, Math.max(loX, Math.min(hiX, v.x)))),
      y: Math.max(-420, Math.min(420, Math.max(loY, Math.min(hiY, v.y))))
    };
  },

  _editorAnchor(id, vw, vh) {
    // Fallback positions when the real HUD is hidden (menu/DIY).
    const A = {
      "parry-btn": [vw - 84, vh - 110], "nova-btn": [vw - 84, vh - 196],
      "dash-btn": [vw - 170, vh - 110], "afk-Quick-btn": [vw - 170, vh - 196],
      "build-fab-wrap": [16, vh - 84], "hud-exit-btn": [vw - 110, 12],
      "hud-afk-btn": [12, 12], "hud-diy-btn": [12, 56],
      "hud-settings-btn": [vw - 170, 12], "hud-fullscreen-btn": [vw - 220, 12],
      "hud-god-btn": [12, 100]
    };
    return A[id] || [vw / 2, vh / 2];
  },

  openLayoutEditor() {
    this.closeLayoutEditor();
    this._editorDraft = {};
    this.LAYOUT_BUTTONS.forEach(b => { this._editorDraft[b.id] = this.getLayout(b.id); });
    this._editorSelected = this._layoutSelected || "parry-btn";
    const tr = k => (typeof t === "function") ? t(k) : k;

    const ov = document.createElement("div");
    ov.id = "layout-editor-overlay";
    ov.style.cssText = "position:fixed;inset:0;z-index:300;overflow:hidden;touch-action:none;" +
      "background:radial-gradient(ellipse at 50% 40%,rgba(20,10,50,.82),rgba(2,4,10,.94))," +
      "repeating-linear-gradient(0deg,rgba(0,243,255,.06) 0 1px,transparent 1px 40px)," +
      "repeating-linear-gradient(90deg,rgba(0,243,255,.06) 0 1px,transparent 1px 40px);";
    const hint = document.createElement("div");
    hint.textContent = tr("layout_editor_hint");
    hint.style.cssText = "position:absolute;top:10px;left:50%;transform:translateX(-50%);color:#a5fbff;" +
      "font:700 .8rem Orbitron,'Noto Sans TC',sans-serif;letter-spacing:.08em;text-shadow:0 0 12px rgba(0,243,255,.8);" +
      "background:rgba(6,10,20,.75);border:1px solid rgba(0,243,255,.5);padding:6px 14px;pointer-events:none;white-space:nowrap;";
    ov.appendChild(hint);

    const vw = window.innerWidth, vh = window.innerHeight;
    const proxies = {};
    this.LAYOUT_BUTTONS.forEach(b => {
      const real = document.getElementById(b.id);
      let proxy;
      const rect = real ? real.getBoundingClientRect() : null;
      const visible = rect && rect.width > 0 && rect.height > 0 &&
        getComputedStyle(real).display !== "none" && getComputedStyle(real).visibility !== "hidden";
      if (real) {
        proxy = real.cloneNode(true);
        proxy.removeAttribute("id");
        proxy.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
        proxy.classList.remove("hidden");
      } else {
        proxy = document.createElement("button");
        proxy.textContent = tr(b.key);
      }
      const base = visible
        ? { left: rect.left - this._editorDraft[b.id].x, top: rect.top - this._editorDraft[b.id].y,
            right: rect.right - this._editorDraft[b.id].x, bottom: rect.bottom - this._editorDraft[b.id].y,
            w: rect.width, h: rect.height }
        : (() => { const [x, y] = this._editorAnchor(b.id, vw, vh);
            return { left: x, top: y, right: x + 64, bottom: y + 64, w: 64, h: 64 }; })();
      proxy.dataset.layoutId = b.id;
      proxy.style.cssText += ";position:absolute;margin:0;touch-action:none;cursor:grab;pointer-events:auto;" +
        `left:${base.left}px;top:${base.top}px;width:${base.w}px;height:${base.h}px;` +
        "outline:1px dashed rgba(0,243,255,.45);outline-offset:3px;";
      proxy._baseRect = base;
      proxies[b.id] = proxy;
      ov.appendChild(proxy);
      this._editorPaint(proxy, b.id);
      this._editorBindDrag(proxy, b.id, proxies);
    });

    // Toolbar
    const bar = document.createElement("div");
    bar.style.cssText = "position:absolute;left:50%;transform:translateX(-50%);bottom:10px;z-index:5;" +
      "display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:center;max-width:96vw;" +
      "background:rgba(6,10,24,.92);border:1px solid rgba(0,243,255,.6);padding:10px 14px;" +
      "box-shadow:0 0 24px rgba(0,243,255,.35);color:#dff9ff;font:700 .75rem Orbitron,'Noto Sans TC',sans-serif;";
    const mk = html => { const d = document.createElement("label"); d.innerHTML = html;
      d.style.cssText = "display:flex;align-items:center;gap:6px;"; bar.appendChild(d); return d; };
    const selName = document.createElement("span");
    selName.id = "layout-editor-selected";
    selName.style.cssText = "color:#ff7ad9;text-shadow:0 0 10px rgba(255,0,127,.8);min-width:90px;text-align:center;";
    bar.appendChild(selName);
    const sizeL = mk(`${tr("layout_size")} <input type="range" id="layout-editor-size" min="0.7" max="1.6" step="0.05"> <span id="layout-editor-size-val"></span>`);
    const opL = mk(`${tr("layout_opacity")} <input type="range" id="layout-editor-opacity" min="0.25" max="1" step="0.05"> <span id="layout-editor-opacity-val"></span>`);
    const snapL = mk(`<input type="checkbox" id="layout-editor-snap" ${this._editorSnap ? "checked" : ""}> ${tr("layout_snap")}`);
    const btn = (label, bg) => { const x = document.createElement("button"); x.type = "button";
      x.textContent = label;
      x.style.cssText = `background:${bg};color:#fff;border:1px solid rgba(0,243,255,.7);padding:8px 16px;` +
        "font:800 .8rem Orbitron,'Noto Sans TC',sans-serif;cursor:pointer;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px);";
      bar.appendChild(x); return x; };
    const saveBtn = btn(tr("layout_save"), "linear-gradient(135deg,#0077ff,#00c853)");
    const cancelBtn = btn(tr("layout_cancel"), "rgba(40,50,80,.9)");
    const resetBtn = btn(tr("layout_reset_short"), "linear-gradient(135deg,#7b1fa2,#ff007f)");
    ov.appendChild(bar);
    document.body.appendChild(ov);
    this._editorOverlay = ov;
    this._editorProxies = proxies;

    const sizeEl = sizeL.querySelector("input"), opEl = opL.querySelector("input");
    const syncBar = () => {
      const v = this._editorDraft[this._editorSelected];
      const def = this.LAYOUT_BUTTONS.find(b => b.id === this._editorSelected);
      selName.textContent = def ? tr(def.key) : this._editorSelected;
      sizeEl.value = v.scale; opEl.value = v.opacity;
      bar.querySelector("#layout-editor-size-val").textContent = v.scale.toFixed(2) + "x";
      bar.querySelector("#layout-editor-opacity-val").textContent = Math.round(v.opacity * 100) + "%";
      Object.entries(proxies).forEach(([id, p]) =>
        p.style.outline = id === this._editorSelected
          ? "2px solid #ff007f" : "1px dashed rgba(0,243,255,.45)");
    };
    this._editorSyncBar = syncBar;
    sizeEl.oninput = () => { this._editorDraft[this._editorSelected].scale = parseFloat(sizeEl.value);
      this._editorPaint(proxies[this._editorSelected], this._editorSelected); syncBar(); };
    opEl.oninput = () => { this._editorDraft[this._editorSelected].opacity = parseFloat(opEl.value);
      this._editorPaint(proxies[this._editorSelected], this._editorSelected); syncBar(); };
    snapL.querySelector("input").onchange = e => { this._editorSnap = e.target.checked; };
    saveBtn.onclick = () => {
      if (!SaveSys.data.uiLayout || typeof SaveSys.data.uiLayout !== "object") SaveSys.data.uiLayout = {};
      this.LAYOUT_BUTTONS.forEach(b => {
        SaveSys.data.uiLayout[b.id] = this._clampLayout(this._editorDraft[b.id]);
      });
      SaveSys.save(); this.applyLayout(); this.syncLayoutControls();
      this.closeLayoutEditor();
      if (typeof AudioSys !== "undefined") AudioSys.playPowerup();
    };
    cancelBtn.onclick = () => this.closeLayoutEditor();
    resetBtn.onclick = () => {
      this.LAYOUT_BUTTONS.forEach(b => {
        this._editorDraft[b.id] = { scale: 1, x: 0, y: 0, opacity: 1 };
        this._editorPaint(proxies[b.id], b.id);
      });
      syncBar();
    };
    syncBar();
  },

  _editorPaint(proxy, id) {
    const v = this._editorDraft[id];
    proxy.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`;
    proxy.style.opacity = String(v.opacity);
  },

  _editorBindDrag(proxy, id, proxies) {
    let drag = null;
    proxy.addEventListener("pointerdown", e => {
      e.preventDefault(); e.stopPropagation();
      this._editorSelected = id;
      if (this._editorSyncBar) this._editorSyncBar();
      drag = { pid: e.pointerId, sx: e.clientX, sy: e.clientY,
               ox: this._editorDraft[id].x, oy: this._editorDraft[id].y };
      try { proxy.setPointerCapture(e.pointerId); } catch (err) {}
      proxy.style.cursor = "grabbing";
    });
    proxy.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.pid) return;
      e.preventDefault();
      let nx = drag.ox + (e.clientX - drag.sx);
      let ny = drag.oy + (e.clientY - drag.sy);
      nx = this._layoutSnapVal(nx, this._editorSnap);
      ny = this._layoutSnapVal(ny, this._editorSnap);
      const c = this._layoutClampDrag({ x: nx, y: ny }, proxy._baseRect,
        window.innerWidth, window.innerHeight);
      this._editorDraft[id].x = c.x;
      this._editorDraft[id].y = c.y;
      this._editorPaint(proxy, id);
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.pid) return;
      drag = null;
      proxy.style.cursor = "grab";
    };
    proxy.addEventListener("pointerup", end);
    proxy.addEventListener("pointercancel", end);
  },

  closeLayoutEditor() {
    if (this._editorOverlay) { this._editorOverlay.remove(); this._editorOverlay = null; }
    this._editorDraft = null;
    this._editorProxies = null;
    this._editorSyncBar = null;
  }
});
