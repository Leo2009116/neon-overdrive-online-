// ============================================================
// NEON OVERDRIVE ONLINE // ui-build.js
// 建造 radial + 傳送格，由 ui.js 拆出
// ============================================================

const BUILD_DEFS = [
  { type: "TURRET", icon: "⌖", key: "1" },
  { type: "TESLA", icon: "⚡", key: "2" },
  { type: "HEAL", icon: "✚", key: "3" },
  { type: "MINER", icon: "⬢", key: "4" },
  { type: "WALL", icon: "▦", key: "5" },
  { type: "VORTEX", icon: "◎", key: "6" }
];

let radialOpen = false;

function buildRadial() {
  const box = document.getElementById("build-radial");
  if (!box || typeof BUILD_COSTS === "undefined") return;
  box.innerHTML = "";
  if (typeof isBuildUnlocked === "function" && !isBuildUnlocked()) {
    box.classList.add("hidden"); box.classList.remove("open"); radialOpen = false; return;
  }
  const R = 100;
  const start = -Math.PI / 2;
  const end = 0;
  BUILD_DEFS.forEach((d, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "radial-slot" + (selectedBuildingType === d.type ? " selected" : "");
    btn.setAttribute("data-build", d.type);
    btn.innerHTML = `<span class="r-icon">${d.icon}</span><span class="r-name">${t("b_" + d.type.toLowerCase())}</span><span class="r-cost">${BUILD_COSTS[d.type]}₵</span>`;
    const ang = start + (end - start) * (i / (BUILD_DEFS.length - 1));
    const dx = Math.cos(ang) * R;
    const dy = Math.sin(ang) * R;
    btn.style.transform = `translate(-50%,-50%) translate(${dx}px, ${dy}px)`;
    let _radialPressAt = 0;
    const _radialPick = (ev) => { ev.preventDefault(); ev.stopPropagation(); AudioSys.init(); selectBuildSlot(d.type); toggleRadial(false); };
    btn.addEventListener("pointerdown", (ev) => { _radialPressAt = performance.now(); _radialPick(ev); });
    btn.onclick = (ev) => { if (performance.now() - _radialPressAt < 700) return; _radialPick(ev); };
    box.appendChild(btn);
  });
}

function toggleRadial(force) {
  const box = document.getElementById("build-radial");
  const fab = document.getElementById("build-fab");
  if (!box || !fab) return;
  if (typeof isBuildUnlocked === "function" && !isBuildUnlocked()) {
    radialOpen = false; box.classList.add("hidden"); box.classList.remove("open");
    syncBuildModeVisibility(); return;
  }
  radialOpen = (typeof force === "boolean") ? force : !radialOpen;
  box.classList.toggle("open", radialOpen);
  box.classList.toggle("hidden", !radialOpen);
  fab.style.boxShadow = radialOpen ? "0 0 28px rgba(0,243,255,.95)" : "0 0 18px rgba(0,243,255,.6)";
}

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
  OrientationMgr.applyOnBattleStart();
  document.getElementById("menu-overlay")?.classList.add("hidden");
  state = "PLAY";
  initRun();
  syncBodyStateAttr();
});

bindPress("hud-exit-btn", () => {
  if (state !== "PLAY") return;
  state = "PAUSE";
  syncBodyStateAttr();
  const pw = document.getElementById("pause-wave-txt"); if (pw) pw.textContent = wave;
  const pc = document.getElementById("pause-coins-txt"); if (pc) pc.textContent = runCoins;
  document.getElementById("pause-overlay")?.classList.remove("hidden");
});

