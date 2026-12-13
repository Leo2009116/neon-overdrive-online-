// ============================================================
// NEON OVERDRIVE ONLINE // ui-teleport.js
// WARP 傳送格 + start/pause bindings
// ============================================================

function buildTeleportGrid() {
  const grid = document.getElementById("tp-grid");
  if (!grid || typeof GRID_DIV === "undefined") return;
  grid.innerHTML = "";
  for (let j = 1; j <= GRID_DIV; j++) {
    for (let i = 1; i <= GRID_DIV; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tp-cell";
      btn.setAttribute("data-i", i);
      btn.setAttribute("data-j", j);
      btn.innerHTML = `X${i}<small>Z${j}</small>`;
      btn.onclick = () => { closeTeleportGrid(true); if (!teleportTo(i, j)) { /* stayed in PLAY */ } };
      grid.appendChild(btn);
    }
  }
}

function highlightSelfCell() {
  if (!player) return;
  const cell = MAP_SIZE / GRID_DIV;
  const ci = Math.min(GRID_DIV, Math.max(1, Math.ceil(player.x / cell)));
  const cj = Math.min(GRID_DIV, Math.max(1, Math.ceil(player.y / cell)));
  document.querySelectorAll(".tp-cell").forEach(c => {
    c.classList.toggle("self", Number(c.getAttribute("data-i")) === ci && Number(c.getAttribute("data-j")) === cj);
  });
}

let _teleportPaused = false;
function openTeleportGrid() {
  if (state !== "PLAY" || !player) return;
  const tpOverlay = document.getElementById("teleport-overlay");
  if (tpOverlay && !tpOverlay.classList.contains("hidden")) { closeTeleportGrid(); return; }
  if (player.dashCd > 0 && !GodMode.zeroCooldown) {
    AudioSys.playHit();
    addFloatText(player.x, player.y - 26, t("warp_cooldown"), "#ff0055");
    return;
  }
  highlightSelfCell();
  tpOverlay?.classList.remove("hidden");
  // Pause the simulation while choosing: enemies must not keep
  // hitting you behind the grid. teleportTo() needs state PLAY,
  // so the cell handler resumes first, then teleports.
  _teleportPaused = true;
  state = "PAUSE"; syncBodyStateAttr();
}

function closeTeleportGrid(resume = true) {
  document.getElementById("teleport-overlay")?.classList.add("hidden");
  if (_teleportPaused && resume && state === "PAUSE") {
    state = "PLAY"; syncBodyStateAttr();
  }
  _teleportPaused = false;
}

bindClick("start-btn", () => {
  // Online DEPLOY gate: enter the live match, do NOT start an SP run.
  if (typeof MP !== "undefined" && MP.active && MP._awaitingDeploy) {
    MP.deployIntoMatch();
    return;
  }
  OrientationMgr.applyOnBattleStart();
  document.getElementById("menu-overlay")?.classList.add("hidden");
  state = "PLAY";
  InputSys.reset();
  initRun();
  if (typeof DiySys !== "undefined") DiySys.applyLayout();
  syncBodyStateAttr();
});

bindPress("hud-exit-btn", () => {
  if (state !== "PLAY") return;
  InputSys.reset();
  state = "PAUSE";
  syncBodyStateAttr();
  const pw = document.getElementById("pause-wave-txt"); if (pw) pw.textContent = wave;
  const pc = document.getElementById("pause-coins-txt"); if (pc) pc.textContent = runCoins;
  document.getElementById("pause-overlay")?.classList.remove("hidden");
});

