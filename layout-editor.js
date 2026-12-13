// ============================================================
// NEON OVERDRIVE ONLINE // layout-editor.js
// PUBG-style drag layout editor: fullscreen overlay, drag the
// actual HUD buttons (clones) to reposition, tap to select,
// size + opacity sliders, snap, save/cancel/reset.
// Draft edits only persist on 保存 (Save).
// All 10 HUD buttons are draggable, including HUD AFK.
// Clones are always clamped inside the safe area between the
// instruction banner (top) and the compact control sheet
// (bottom), in both portrait and landscape.
// ============================================================

Object.assign(DiySys, {
  _editorDraft: null,
  _editorSelected: "parry-btn",
  _editorSnap: true,

  // Pure helpers (harness-tested)
  _layoutSnapVal(v, snapOn) { return snapOn ? Math.round(v / 8) * 8 : Math.round(v); },
  _layoutClampDrag(v, baseRect, vw, vh, scale, safe) {
    // Keep the whole scaled proxy inside the safe area.
    const s = scale || 1;
    const w = baseRect.w || (baseRect.right - baseRect.left);
    const h = baseRect.h || (baseRect.bottom - baseRect.top);
    const area = safe || { left: 8, top: 8, right: vw - 8, bottom: vh - 8 };
    const growX = (s - 1) * w / 2, growY = (s - 1) * h / 2;
    const loX = area.left - baseRect.left + growX;
    const hiX = area.right - w * s - baseRect.left + growX;
    const loY = area.top - baseRect.top + growY;
    const hiY = area.bottom - h * s - baseRect.top + growY;
    return {
      x: Math.max(-900, Math.min(900, hiX < loX ? loX : Math.max(loX, Math.min(hiX, v.x)))),
      y: Math.max(-900, Math.min(900, hiY < loY ? loY : Math.max(loY, Math.min(hiY, v.y))))
    };
  },

  // Natural (unscaled) size estimate when the real button is hidden
  // or layout is unavailable. Matches index.html CSS sizes.
  _editorFallbackSize(id, vw) {
    const small = vw <= 520;
    const skill = small ? 48 : 56;
    const S = {
      "parry-btn": [skill, skill], "nova-btn": [skill, skill],
      "dash-btn": [skill, skill], "afk-Quick-btn": [small ? 40 : 48, small ? 40 : 48],
      "hud-afk-btn": [96, 32], "hud-diy-btn": [68, 32],
      "hud-god-btn": [76, 32], "hud-fullscreen-btn": [38, 32],
      "hud-settings-btn": [38, 32], "hud-exit-btn": [80, 32]
    };
    const [w, h] = S[id] || [64, 64];
    return { w, h };
  },

  // Fallback anchor (top-left) when the real HUD is hidden.
  // Slots sit inside the safe area: top-left column, top-right row,
  // bottom-right skill cluster.
  _editorAnchor(id, vw, vh, w, h, safe) {
    const a = safe || { left: 8, top: 56, right: vw - 8, bottom: vh - 190 };
    const skill = Math.max(w, h);
    const A = {
      "parry-btn": [a.right - w, a.bottom - h],
      "nova-btn": [a.right - w, a.bottom - h - skill - 10],
      "dash-btn": [a.right - w - skill - 10, a.bottom - h],
      "afk-Quick-btn": [a.right - w - skill - 10, a.bottom - h - skill - 10],
      "hud-afk-btn": [a.left, a.top],
      "hud-diy-btn": [a.left, a.top + 40],
      "hud-god-btn": [a.left, a.top + 80],
      "hud-exit-btn": [a.right - w, a.top],
      "hud-settings-btn": [a.right - 88 - w, a.top],
      "hud-fullscreen-btn": [a.right - 134 - w, a.top]
    };
    return A[id] || [(vw - w) / 2, (vh - h) / 2];
  },

  _editorSafeArea() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const bannerH = (this._editorBanner && this._editorBanner.offsetHeight) || 40;
    const barH = (this._editorBar && this._editorBar.offsetHeight) ||
      (vw > vh ? 122 : 176);
    return {
      left: 8, right: vw - 8,
      top: 10 + bannerH + 8,
      bottom: Math.max(10 + bannerH + 70, vh - 8 - barH - 8)
    };
  },

  openLayoutEditor() {
    if (typeof this.isBattleLocked === "function" && this.isBattleLocked()) {
      this.syncLockButtons();
      if (typeof NeonUI !== "undefined" && NeonUI.toast &&
          typeof t === "function") NeonUI.toast(t("msg_diy_battle_locked"), "gold");
      if (typeof AudioSys !== "undefined") AudioSys.playHit();
      return false;
    }
    this.closeLayoutEditor();
    this._editorDraft = {};
    this.LAYOUT_BUTTONS.forEach(b => { this._editorDraft[b.id] = this.getLayout(b.id); });
    this._editorSelected = this._layoutSelected || "parry-btn";
    const tr = k => (typeof t === "function") ? t(k) : k;

    const ov = document.createElement("div");
    ov.id = "layout-editor-overlay";
    // Near-opaque backdrop: the DIY workshop behind is dimmed out
    // and this overlay (top layer) blocks all background input.
    ov.style.cssText = "position:fixed;inset:0;z-index:300;overflow:hidden;touch-action:none;" +
      "background:radial-gradient(ellipse at 50% 40%,rgba(16,8,42,.93),rgba(2,4,10,.97))," +
      "repeating-linear-gradient(0deg,rgba(0,243,255,.06) 0 1px,transparent 1px 40px)," +
      "repeating-linear-gradient(90deg,rgba(0,243,255,.06) 0 1px,transparent 1px 40px);";
    ov.addEventListener("pointerdown", e => { e.stopPropagation(); });

    const hint = document.createElement("div");
    hint.id = "layout-editor-hint";
    hint.textContent = tr("layout_editor_hint");
    hint.style.cssText = "position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:6;" +
      "box-sizing:border-box;max-width:calc(100vw - 16px);text-align:center;color:#a5fbff;" +
      "font:700 .75rem Orbitron,'Noto Sans TC',sans-serif;letter-spacing:.06em;" +
      "text-shadow:0 0 12px rgba(0,243,255,.8);background:rgba(6,10,20,.88);" +
      "border:1px solid rgba(0,243,255,.5);padding:6px 12px;pointer-events:none;";
    ov.appendChild(hint);
    this._editorBanner = hint;

    // ---- Compact control sheet (bottom dock) ----
    const bar = document.createElement("div");
    bar.id = "layout-editor-panel";
    bar.style.cssText = "position:absolute;left:50%;transform:translateX(-50%);bottom:8px;z-index:5;" +
      "box-sizing:border-box;width:min(620px,calc(100vw - 16px));max-height:42vh;overflow-y:auto;" +
      "display:grid;gap:8px 14px;align-items:center;" +
      "background:rgba(6,10,24,.96);border:1px solid rgba(0,243,255,.6);padding:10px 14px;" +
      "box-shadow:0 0 24px rgba(0,243,255,.35);color:#dff9ff;" +
      "font:700 .75rem Orbitron,'Noto Sans TC',sans-serif;";
    const selName = document.createElement("span");
    selName.id = "layout-editor-selected";
    selName.style.cssText = "color:#ff7ad9;text-shadow:0 0 10px rgba(255,0,127,.8);" +
      "white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;";
    bar.appendChild(selName);
    const mkSlider = (labelKey, inputId) => {
      const d = document.createElement("div");
      d.style.cssText = "display:flex;align-items:center;gap:8px;min-width:0;";
      const lbl = document.createElement("span");
      lbl.textContent = tr(labelKey);
      lbl.style.cssText = "flex:0 0 auto;white-space:nowrap;";
      const input = document.createElement("div");
      input.id = inputId;
      input.style.cssText = "flex:1 1 auto;min-width:0;";
      const val = document.createElement("span");
      val.id = inputId + "-val";
      val.style.cssText = "flex:0 0 46px;text-align:right;white-space:nowrap;font-family:'Share Tech Mono',monospace;";
      d.appendChild(lbl); d.appendChild(input); d.appendChild(val);
      bar.appendChild(d);
      return { label: d, input, val };
    };
    const sizeCtl = mkSlider("layout_size", "layout-editor-size");
    const opCtl = mkSlider("layout_opacity", "layout-editor-opacity");
    const snapL = document.createElement("div");
    snapL.style.cssText = "display:flex;align-items:center;gap:8px;white-space:nowrap;justify-self:end;";
    const snapTxt = document.createElement("span");
    snapTxt.textContent = tr("layout_snap");
    snapTxt.style.cssText = "white-space:nowrap;";
    const snapCtl = document.createElement("div");
    snapCtl.id = "layout-editor-snap";
    snapL.appendChild(snapTxt);
    snapL.appendChild(snapCtl);
    bar.appendChild(snapL);
    if (typeof NeonUI !== "undefined") {
      NeonUI.toggle(snapCtl, !!this._editorSnap, on => { this._editorSnap = on; });
    }
    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;gap:8px;grid-column:1/-1;";
    const btn = (label, bg) => { const x = document.createElement("button"); x.type = "button";
      x.textContent = label;
      x.style.cssText = `flex:1 1 0;min-height:40px;background:${bg};color:#fff;` +
        "border:1px solid rgba(0,243,255,.7);padding:8px 4px;white-space:nowrap;" +
        "font:800 .8rem Orbitron,'Noto Sans TC',sans-serif;cursor:pointer;" +
        "clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px);";
      btnRow.appendChild(x); return x; };
    const saveBtn = btn(tr("layout_save"), "linear-gradient(135deg,#0077ff,#00c853)");
    const cancelBtn = btn(tr("layout_cancel"), "rgba(40,50,80,.9)");
    const resetBtn = btn(tr("layout_reset_short"), "linear-gradient(135deg,#7b1fa2,#ff007f)");
    bar.appendChild(btnRow);
    ov.appendChild(bar);
    this._editorBar = bar;

    // Grid arrangement: portrait = stacked rows, landscape = 2 cols.
    const layoutChrome = () => {
      const landscape = window.innerWidth > window.innerHeight;
      bar.style.gridTemplateColumns = landscape ? "1fr 1fr" : "1fr auto";
      selName.style.gridColumn = "1";
      snapL.style.gridColumn = landscape ? "2" : "2";
      snapL.style.gridRow = "1";
      sizeCtl.label.style.gridColumn = landscape ? "1" : "1/-1";
      opCtl.label.style.gridColumn = landscape ? "2" : "1/-1";
    };
    layoutChrome();
    this._editorLayoutChrome = layoutChrome;

    document.body.appendChild(ov);
    this._editorOverlay = ov;
    // Background DIY panel: non-interactive while editor is open.
    const diyOv = document.getElementById("diy-overlay");
    if (diyOv) { try { diyOv.inert = true; } catch (e) {} this._editorDiyInert = diyOv; }

    // ---- Draggable clones (all 10, incl. HUD AFK) ----
    const vw = window.innerWidth, vh = window.innerHeight;
    const safe = this._editorSafeArea();
    const proxies = {};
    this.LAYOUT_BUTTONS.forEach(b => {
      const real = document.getElementById(b.id);
      let proxy;
      const rect = real ? real.getBoundingClientRect() : null;
      const visible = !!(rect && rect.width > 0 && rect.height > 0 &&
        getComputedStyle(real).display !== "none" &&
        getComputedStyle(real).visibility !== "hidden");
      if (real) {
        proxy = real.cloneNode(true);
        proxy.removeAttribute("id");
        proxy.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
        proxy.classList.remove("hidden");
      } else {
        proxy = document.createElement("button");
        proxy.textContent = tr(b.key);
      }
      // Unscaled natural size (rect already includes the layout
      // scale — using it as width would double-scale the clone).
      const nat = (real && real.offsetWidth > 0 && real.offsetHeight > 0)
        ? { w: real.offsetWidth, h: real.offsetHeight }
        : this._editorFallbackSize(b.id, vw);
      const draft = this._editorDraft[b.id];
      let base;
      if (visible) {
        const cx = rect.left + rect.width / 2 - draft.x;
        const cy = rect.top + rect.height / 2 - draft.y;
        base = { left: cx - nat.w / 2, top: cy - nat.h / 2, w: nat.w, h: nat.h };
      } else {
        const [x, y] = this._editorAnchor(b.id, vw, vh, nat.w, nat.h, safe);
        base = { left: x, top: y, w: nat.w, h: nat.h };
      }
      base.right = base.left + base.w;
      base.bottom = base.top + base.h;
      proxy.dataset.layoutId = b.id;
      proxy.style.cssText += ";position:absolute;margin:0;touch-action:none;cursor:grab;" +
        "pointer-events:auto;z-index:1;white-space:nowrap;flex:none;" +
        `left:${base.left}px;top:${base.top}px;width:${base.w}px;height:${base.h}px;` +
        "outline:1px dashed rgba(0,243,255,.45);outline-offset:3px;";
      proxy._baseRect = base;
      proxies[b.id] = proxy;
      ov.appendChild(proxy);
      this._editorPaint(proxy, b.id);
      this._editorBindDrag(proxy, b.id, proxies);
    });
    this._editorProxies = proxies;
    this._editorLastSize = { vw, vh };

    // Rotate / resize mid-editor: rescale base positions, repaint
    // (paint clamps everything back inside the new safe area).
    this._editorResize = () => {
      const nvw = window.innerWidth, nvh = window.innerHeight;
      const last = this._editorLastSize || { vw: nvw, vh: nvh };
      if (last.vw && last.vh && (last.vw !== nvw || last.vh !== nvh)) {
        Object.values(proxies).forEach(p => {
          p._baseRect.left *= nvw / last.vw;
          p._baseRect.top *= nvh / last.vh;
          p._baseRect.right = p._baseRect.left + p._baseRect.w;
          p._baseRect.bottom = p._baseRect.top + p._baseRect.h;
          p.style.left = p._baseRect.left + "px";
          p.style.top = p._baseRect.top + "px";
        });
      }
      this._editorLastSize = { vw: nvw, vh: nvh };
      layoutChrome();
      Object.entries(proxies).forEach(([id, p]) => this._editorPaint(p, id));
    };
    window.addEventListener("resize", this._editorResize);
    window.addEventListener("orientationchange", this._editorResize);

    const sizeEl = sizeCtl.input, opEl = opCtl.input;
    const syncBar = () => {
      const v = this._editorDraft[this._editorSelected];
      const def = this.LAYOUT_BUTTONS.find(b => b.id === this._editorSelected);
      selName.textContent = def ? tr(def.key) : this._editorSelected;
      if (typeof NeonUI !== "undefined") {
        NeonUI.setSlider(sizeEl, v.scale);
        NeonUI.setSlider(opEl, v.opacity);
        NeonUI.setToggle(snapCtl, !!this._editorSnap);
      } else {
        sizeEl.dataset.value = String(v.scale);
        opEl.dataset.value = String(v.opacity);
      }
      sizeCtl.val.textContent = v.scale.toFixed(2) + "x";
      opCtl.val.textContent = Math.round(v.opacity * 100) + "%";
      Object.entries(proxies).forEach(([id, p]) => {
        const sel = id === this._editorSelected;
        p.style.outline = sel ? "2px solid #ff007f" : "1px dashed rgba(0,243,255,.45)";
        p.style.zIndex = sel ? "2" : "1";
      });
    };
    this._editorSyncBar = syncBar;
    if (typeof NeonUI !== "undefined") {
      NeonUI.slider(sizeEl, {
        min: 0.7, max: 1.6, step: 0.05,
        value: this._editorDraft[this._editorSelected].scale,
        onInput: val => {
          this._editorDraft[this._editorSelected].scale = val;
          this._editorPaint(proxies[this._editorSelected], this._editorSelected);
          syncBar();
        }
      });
      NeonUI.slider(opEl, {
        min: 0.25, max: 1, step: 0.05,
        value: this._editorDraft[this._editorSelected].opacity,
        onInput: val => {
          this._editorDraft[this._editorSelected].opacity = val;
          this._editorPaint(proxies[this._editorSelected], this._editorSelected);
          syncBar();
        }
      });
    }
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
    const base = proxy._baseRect;
    // Visual clamp: scaled clone always fully inside the safe area
    // (below banner, above control sheet), even if the saved draft
    // offset points off-screen. Draft itself is not mutated here.
    let corrX = 0, corrY = 0;
    if (base) {
      const safe = this._editorSafeArea();
      const w2 = base.w * v.scale, h2 = base.h * v.scale;
      const left = base.left + v.x - (w2 - base.w) / 2;
      const top = base.top + v.y - (h2 - base.h) / 2;
      const clampedLeft = Math.max(safe.left, Math.min(Math.max(safe.left, safe.right - w2), left));
      const clampedTop = Math.max(safe.top, Math.min(Math.max(safe.top, safe.bottom - h2), top));
      corrX = clampedLeft - left;
      corrY = clampedTop - top;
      proxy._visualRect = { left: clampedLeft, top: clampedTop,
        right: clampedLeft + w2, bottom: clampedTop + h2, w: w2, h: h2 };
    }
    proxy.style.transform =
      `translate(${v.x + corrX}px, ${v.y + corrY}px) scale(${v.scale})`;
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
        window.innerWidth, window.innerHeight,
        this._editorDraft[id].scale, this._editorSafeArea());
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
    if (this._editorResize) {
      window.removeEventListener("resize", this._editorResize);
      window.removeEventListener("orientationchange", this._editorResize);
      this._editorResize = null;
    }
    if (this._editorDiyInert) {
      try { this._editorDiyInert.inert = false; } catch (e) {}
      this._editorDiyInert = null;
    }
    if (this._editorOverlay) { this._editorOverlay.remove(); this._editorOverlay = null; }
    this._editorDraft = null;
    this._editorProxies = null;
    this._editorSyncBar = null;
    this._editorBanner = null;
    this._editorBar = null;
    this._editorLayoutChrome = null;
    this._editorLastSize = null;
  }
});
