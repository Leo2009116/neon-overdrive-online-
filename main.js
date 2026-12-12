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
  safe("buildRadial", () => buildRadial());
  safe("buildTeleportGrid", () => buildTeleportGrid());
  safe("syncBuildModeVisibility", () => { if (typeof syncBuildModeVisibility === "function") syncBuildModeVisibility(); });
  safe("DiySys.applyLayout", () => { if (typeof DiySys !== "undefined") DiySys.applyLayout(); });
  safe("AfkSys.updateUI", () => AfkSys.updateUI());

  try {
    const base = localStorage.getItem("neon_hot_base") || "";
    const input = document.getElementById("hot-base-input");
    if (input) input.value = base;
  } catch (e) {}

  setInterval(() => {
    try {
      if (GodMode.infiniteCoins) {
        SaveSys.data.coins = 999999999;
        updateMenuText();
      }
    } catch (e) {}
  }, 600);

  document.addEventListener("click", (e) => {
    if (!radialOpen) return;
    const fab = document.getElementById("build-fab");
    const radial = document.getElementById("build-radial");
    if (fab && fab.contains(e.target)) return;
    if (radial && radial.contains(e.target)) return;
    toggleRadial(false);
  });
});

let _mpPrevState = null;

function gameLoop(time) {
  // Schedule next frame FIRST: an exception in step/draw must never
  // kill the rAF chain and freeze the screen permanently.
  requestAnimationFrame(gameLoop);
  try {
    // Slowmo watchdog runs in EVERY branch incl. multiplayer.
    if (slowmoTick > 0) {
      slowmoTick--;
      if (slowmoUntil && performance.now() > slowmoUntil) slowmoTick = 0;
      if (state !== "PLAY") slowmoTick = 0;
    }
    timeScale = slowmoTick > 0 ? 0.4 : 1;
    if (slowmoTick <= 0) slowmoUntil = 0;

    if (typeof MP !== "undefined" && MP.active) {
      MP.stepLocal();
      MP.draw();
      if (!MP.isHost) MP.updateMPHud();
      return;
    }

    if (state === "PLAY") {
      ParrySys.update();
      if (typeof updateSkillCdOverlays === "function") updateSkillCdOverlays();

      const loops = Math.min(3, Math.max(1, GodMode.speedMult || 1));
      for (let i = 0; i < loops; i++) {
        if (state !== "PLAY") break;
        stepSimulation();
      }
    } else if (ParrySys.flashTick > 0) {
      ParrySys.flashTick--;
    }
    draw();
  } catch (err) {
    // Never freeze on a frame error: reset slowmo + canvas transform
    // (a throw between ctx.save/translate and restore otherwise
    // accumulates translate every frame = scene slides off-screen).
    slowmoTick = 0; slowmoUntil = 0; timeScale = 1;
    try {
      if (typeof ctx !== "undefined" && ctx && ctx.setTransform) {
        const d = (typeof dpr !== "undefined" && dpr) || 1;
        ctx.setTransform(d, 0, 0, d, 0, 0);
      }
    } catch (e) {}
    const now = performance.now();
    if (!gameLoop._errAt || now - gameLoop._errAt > 5000) {
      gameLoop._errAt = now;
      console.error("[gameLoop]", err);
    }
  }
}
