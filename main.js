document.addEventListener("neon-ready", () => {
  applyTranslations();
  renderSkins();
  renderShop();
  updateMenuText();
  syncBodyStateAttr();
  SettingsSys.syncUI();
  buildRadial();
  buildTeleportGrid();
  if (typeof syncBuildModeVisibility === "function") syncBuildModeVisibility();
  if (typeof DiySys !== "undefined") DiySys.applyLayout();
  AfkSys.updateUI();

  try {
    const base = localStorage.getItem("neon_hot_base") || "";
    const input = document.getElementById("hot-base-input");
    if (input) input.value = base;
  } catch (e) {}

  setInterval(() => {
    if (GodMode.infiniteCoins) {
      SaveSys.data.coins = 999999999;
      updateMenuText();
    }
  }, 600);

  document.addEventListener("click", (e) => {
    if (!radialOpen) return;
    const fab = document.getElementById("build-fab");
    const radial = document.getElementById("build-radial");
    if (fab && fab.contains(e.target)) return;
    if (radial && radial.contains(e.target)) return;
    toggleRadial(false);
  });

  requestAnimationFrame(gameLoop);
});

let _mpPrevState = null;

function gameLoop(time) {
  // Schedule next frame FIRST: an exception in step/draw must never
  // kill the rAF chain and freeze the screen permanently.
  requestAnimationFrame(gameLoop);
  try {
    if (typeof MP !== "undefined" && MP.active) {
      MP.stepLocal();
      MP.draw();
      if (!MP.isHost) MP.updateMPHud();
      return;
    }

    // Slowmo watchdog: tick down in EVERY state (level-up / pause /
    // game-over used to freeze the countdown), and hard-stop by
    // wall clock so bullet-time can never stick.
    if (slowmoTick > 0) {
      slowmoTick--;
      if (slowmoUntil && performance.now() > slowmoUntil) slowmoTick = 0;
      if (state !== "PLAY") slowmoTick = 0;
    }
    timeScale = slowmoTick > 0 ? 0.4 : 1;
    if (slowmoTick <= 0) slowmoUntil = 0;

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
    // Never freeze on a frame error: reset slowmo and keep looping.
    slowmoTick = 0; slowmoUntil = 0; timeScale = 1;
    if (!gameLoop._errLogged) { gameLoop._errLogged = true; console.error("[gameLoop]", err); }
  }
}
