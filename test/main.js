;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
let _booted = false;
document.addEventListener("neon-ready", () => {
  if (_booted) return; // duplicate dispatch must not spawn a 2nd rAF chain
  _booted = true;
  // Start the loop FIRST: a throw in any init call below must never
  // leave a frozen menu with no rAF chain.
  requestAnimationFrame(gameLoop);
  const safe = (name, fn) => { try { fn(); } catch (e) { console.error("[boot]", name, e); } };
  safe("applyTranslations", () => applyTranslations());
  safe("renderSkins", () => renderSkins());
  safe("renderShop", () => renderShop());
  safe("updateMenuText", () => updateMenuText());
  safe("syncBodyStateAttr", () => syncBodyStateAttr());
  safe("SettingsSys.syncUI", () => SettingsSys.syncUI());
  safe("DiySys.applyLayout", () => { if (typeof DiySys !== "undefined") DiySys.applyLayout(); });
  safe("AfkSys.updateUI", () => AfkSys.updateUI());
  safe("tutorial", () => {
    if (window.NeonQualityPack) {
      NeonQualityPack.bindTutorial();
      // First run only; existing players are migrated to done.
      setTimeout(() => NeonQualityPack.startTutorial(false), 600);
    }
  });
  safe("armoryRefundToast", () => {
    const refund = Math.floor(Number(SaveSys.pendingArmoryRefund) || 0);
    if (refund > 0 && typeof NeonUI !== "undefined") {
      NeonUI.toast(t("armory_refund") + refund, "gold");
      SaveSys.pendingArmoryRefund = 0;
    }
    const anchorRefund = Math.floor(Number(SaveSys.pendingAnchorRefund) || 0);
    if (anchorRefund > 0 && typeof NeonUI !== "undefined") {
      NeonUI.toast((SaveSys.data.lang === "en"
        ? "Anchor removed — upgrade refund +₵"
        : "錨點系統已取消，強化退款 +₵") + anchorRefund, "gold");
      SaveSys.pendingAnchorRefund = 0;
    }
    const rosterRefund = Math.floor(Number(SaveSys.pendingRosterRefund) || 0);
    if (rosterRefund > 0 && typeof NeonUI !== "undefined") {
      NeonUI.toast((SaveSys.data.lang === "en"
        ? "Roster trimmed to 6 planes — refund +₵"
        : "機隊精簡至六隻，移除機體退款 +₵") + rosterRefund, "gold");
      SaveSys.pendingRosterRefund = 0;
    }
    const permRefund = Math.floor(Number(SaveSys.pendingPermRefund) || 0);
    if (permRefund > 0 && typeof NeonUI !== "undefined") {
      NeonUI.toast((SaveSys.data.lang === "en"
        ? "Permanent upgrades merged into one — refund +₵"
        : "永久升級合併成一個，退款 +₵") + permRefund, "gold");
      SaveSys.pendingPermRefund = 0;
    }
    const cosmeticRefund = Math.floor(Number(SaveSys.pendingCosmeticRefund) || 0);
    if (cosmeticRefund > 0 && typeof NeonUI !== "undefined") {
      NeonUI.toast((SaveSys.data.lang === "en"
        ? "Core/thruster skins removed — refund +₵"
        : "核心/噴射皮膚已取消，改為每隻機升級，退款 +₵") + cosmeticRefund, "gold");
      SaveSys.pendingCosmeticRefund = 0;
    }
  });

  // Infinite coins is a spend-bypass only; it must never rewrite
  // the real balance (turning it off used to leave max coins saved).
  document.addEventListener("visibilitychange", () => {
    try {
      if (document.hidden) {
        if (typeof AudioSys !== "undefined") AudioSys.init();
        // Auto-pause single-player; MP handles its own AFK switch.
        if (state === "PLAY" && !(typeof MP !== "undefined" && MP.active)) {
          state = "PAUSE"; syncBodyStateAttr();
          document.getElementById("pause-overlay")?.classList.remove("hidden");
          InputSys.reset();
        }
      } else if (typeof AudioSys !== "undefined") AudioSys.init(); // resume ctx
    } catch (e) {}
  });
});

let _mpPrevState = null;

// Fixed-timestep simulation (60Hz) decoupled from display refresh:
// 120Hz phones used to run the game at 2x speed, 30fps at half.
const _SIM_STEP_MS = 1000 / 60;
let _simAcc = 0, _simLastAt = 0;
let _frameEmaMs = 16.7, _govFrames = 0, _govSlow = 0, _govFast = 0, _govCooldownUntil = 0;
window.__neonFps = 60;
window.__neonQuality = "high";

function _qualityGovernor(frameMs) {
  // Sample only during play: menu/modal/tab-return hitches must
  // not degrade battle quality. p95 + cooldown stops tier flap.
  const inPlaySample = (typeof state !== "undefined" && state === "PLAY") ||
    (typeof MP !== "undefined" && MP.active);
  const stats = (inPlaySample && window.NeonQualityPack)
    ? NeonQualityPack.recordFrame(frameMs) : null;
  if (stats) window.__neonFrameStats = stats;
  _frameEmaMs = _frameEmaMs * 0.92 + frameMs * 0.08;
  window.__neonFps = Math.round(1000 / Math.max(1, _frameEmaMs));
  if (typeof applyPendingQualityMode === "function") applyPendingQualityMode();
  if (++_govFrames % 30 === 0) {
    const fpsEl = document.getElementById("fps-txt");
    if (fpsEl) {
      const tier = window.__neonVfxTier || 0;
      const d = typeof dpr !== "undefined" ? dpr : 1;
      const p95 = window.__neonFrameStats ? ` · p95 ${window.__neonFrameStats.p95Ms}ms` : "";
      fpsEl.textContent = `${window.__neonFps} FPS${p95} · ${d.toFixed(2)}x · V${tier}`;
    }
  }
  if (typeof setDprCap !== "function" || typeof setVfxTier !== "function") return;
  const mode = (typeof QUALITY_MODES !== "undefined" && QUALITY_MODES[qualityMode])
    ? QUALITY_MODES[qualityMode] : { cap: 3.0, floor: 2.0 } /* uifix52 emergency floor */;
  const inPlay = (typeof state !== "undefined" && state === "PLAY") ||
    (typeof MP !== "undefined" && MP.active && state !== "PAUSE");
  // uifix66: frame stats only sample in play, so p95 freezes at
  // the last in-play value in menu and latched recovery shut
  // (janky run p95>20 -> menu fast frames never counted, VFX/DPR
  // never restored). Outside play use EMA as the recovery proxy;
  // >240 fast frames + cooldown still gate each restore step.
  const p95Ms = inPlaySample
    ? (window.__neonFrameStats?.p95Ms || _frameEmaMs)
    : _frameEmaMs;
  if (window.__neonPendingDprDegrade && !inPlay) {
    if (dprCap <= mode.floor) window.__neonPendingDprDegrade = false;
    else {
    window.__neonPendingDprDegrade = false;
    setDprCap(Math.max(mode.floor, dprCap - 0.25));
    _govCooldownUntil = performance.now() + 2500;
    return;
    }
  }
  if (performance.now() < _govCooldownUntil) { _govSlow = 0; _govFast = 0; return; }
  // Degrade only on in-play samples; recovery may count anywhere
  // (DPR restore itself is gated to outside play below).
  if (inPlaySample && (_frameEmaMs > 22 || p95Ms > 26)) { _govSlow++; _govFast = 0; }
  else if (_frameEmaMs <= 17.5 && p95Ms <= 20) { _govFast++; _govSlow = 0; }
  else { _govSlow = 0; _govFast = 0; }

  // Shed VFX first (trails/glow/particles/CRIT/scanlines), DPR last.
  // Clarity is the thing the user actually sees; effects are not.
  if (_govSlow > 45) {
    const tier = window.__neonVfxTier || 0;
    if (tier < 3) { setVfxTier(tier + 1); _govSlow = 0; _govCooldownUntil = performance.now() + 2500; }
    else if (_govSlow > 90 && dprCap > mode.floor) {
      // uifix41: no canvas realloc mid-battle (Android corruption);
      // defer DPR step-down to first out-of-play frame.
      if (!inPlay) setDprCap(Math.max(mode.floor, dprCap - 0.25));
      else window.__neonPendingDprDegrade = true;
      _govSlow = 0; _govCooldownUntil = performance.now() + 2500;
    }
  } else if (_govFast > 240) {
    // 60Hz-reachable recovery (EMA <=17.5ms). Restore DPR only
    // outside play to avoid backing-store realloc corruption;
    // VFX tier can recover gradually in play.
    if (dprCap < mode.cap && !inPlay) {
      setDprCap(Math.min(mode.cap, dprCap + 0.25));
      _govFast = 0; _govCooldownUntil = performance.now() + 2500;
    } else if ((window.__neonVfxTier || 0) > 0) {
      setVfxTier((window.__neonVfxTier || 0) - 1);
      _govFast = 0; _govCooldownUntil = performance.now() + 2500;
    }
  }
}

function gameLoop(time) {
  // Schedule next frame FIRST: an exception in step/draw must never
  // kill the rAF chain and freeze the screen permanently.
  requestAnimationFrame(gameLoop);
  try {
    const nowMs = performance.now();
    const frameMs = _simLastAt ? Math.min(250, nowMs - _simLastAt) : 16.7;
    _qualityGovernor(frameMs);
    // Slowmo watchdog runs in EVERY branch incl. multiplayer.
    if (slowmoTick > 0) {
      slowmoTick -= frameMs / _SIM_STEP_MS;
      if (slowmoUntil && nowMs > slowmoUntil) slowmoTick = 0;
      if (state !== "PLAY") slowmoTick = 0;
    }
    timeScale = slowmoTick > 0 ? 0.4 : 1;
    if (slowmoTick <= 0) slowmoUntil = 0;

    if (typeof MP !== "undefined" && MP.active) {
      _simLastAt = nowMs; _simAcc = 0;
      MP.stepLocal();
      MP.draw();
      if (!MP._simulates()) MP.updateMPHud();
      return;
    }

    if (state === "PLAY" && window.NeonQualityPack && NeonQualityPack.consumeHitStop(nowMs)) {
      _simLastAt = nowMs; _simAcc = 0;
      draw();
      return;
    }
    if (state === "PLAY") {
      // God speed scales simulation rate (whole world), not just
      // the player (which used to compound to 4x/9x).
      const rate = Math.min(3, Math.max(1, GodMode.speedMult || 1));
      _simAcc += Math.min(250, frameMs) * rate;
      let steps = 0;
      while (_simAcc >= _SIM_STEP_MS && steps < 10) {
        _simAcc -= _SIM_STEP_MS;
        steps++;
        ParrySys.update();
        stepSimulation();
        if (state !== "PLAY") { _simAcc = 0; break; }
      }
      if (steps >= 10) _simAcc = 0; // drop backlog: no spiral of death
      // Skill CD overlays: updateHUD (10Hz) + hudPolish radial own
      // this; per-rAF DOM writes here were pure churn.
    } else {
      _simAcc = 0;
      if (ParrySys.flashTick > 0) ParrySys.flashTick--;
    }
    _simLastAt = nowMs;
    draw();
  } catch (err) {
    _simLastAt = performance.now(); _simAcc = 0;
    // Never freeze on a frame error: reset slowmo + canvas transform
    // (a throw between ctx.save/translate and restore otherwise
    // accumulates translate every frame = scene slides off-screen).
    slowmoTick = 0; slowmoUntil = 0; timeScale = 1;
    try {
      if (typeof resetCanvasState === "function") resetCanvasState();
      else if (typeof ctx !== "undefined" && ctx && ctx.setTransform) {
        const d = (typeof dpr !== "undefined" && dpr) || 1;
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
        if (ctx.setLineDash) ctx.setLineDash([]);
      }
    } catch (e) {}
    const now = performance.now();
    if (!gameLoop._errAt || now - gameLoop._errAt > 5000) {
      gameLoop._errAt = now;
      console.error("[gameLoop]", err);
    }
  }
}
