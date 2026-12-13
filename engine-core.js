// ============================================================
// NEON OVERDRIVE ONLINE // engine-core.js
// 狀態/canvas/相機/渲染 helpers，由 engine.js 拆出
// ============================================================

let state = "MENU";
let returnToPause = false;
let resumePlayOnClose = false;

function syncBodyStateAttr() { document.body.setAttribute("data-state", state); }

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true }) || canvas.getContext("2d");
let dprCap = 2; // adaptive quality governor lowers this on slow devices
let dpr = Math.min(window.devicePixelRatio || 1, dprCap);
function setDprCap(cap) {
  cap = Math.max(1, Math.min(2, cap));
  if (Math.abs(cap - dprCap) < 0.01) return;
  dprCap = cap;
  resizeCanvas();
}
let W = window.innerWidth, H = window.innerHeight;

function resizeCanvas() {
  dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  const vv = window.visualViewport;
  W = Math.round(vv ? vv.width : window.innerWidth);
  H = Math.round(vv ? vv.height : window.innerHeight);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + "px";
  canvas.style.height = H + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  document.body.setAttribute("data-orientation", W >= H ? "landscape" : "portrait");
}
let _resizeTimer = null;
function handleViewportChange() {
  // Rotate mid-battle: drop stuck touches first, then resize + re-clamp
  // custom buttons into the new viewport. Game state is untouched.
  if (typeof resetJoystick === "function") resetJoystick();
  if (typeof resetManualFire === "function") resetManualFire();
  resizeCanvas();
  clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(() => {
    resizeCanvas();
    if (typeof DiySys !== "undefined") DiySys.applyLayout();
  }, 120);
}
resizeCanvas();
window.addEventListener("resize", handleViewportChange);
window.addEventListener("orientationchange", () => setTimeout(handleViewportChange, 60));
if (window.visualViewport) window.visualViewport.addEventListener("resize", handleViewportChange);

const MAP_BORDER_PAD = 4;

function clampToMap(val, radius = 0) {
  const min = radius + MAP_BORDER_PAD;
  const max = MAP_SIZE - radius - MAP_BORDER_PAD;
  return Math.max(min, Math.min(max, val));
}

function getCameraPos() {
  if (!player) return { x: 0, y: 0 };
  let camX = Math.max(0, Math.min(MAP_SIZE - W, player.x - W / 2));
  let camY = Math.max(0, Math.min(MAP_SIZE - H, player.y - H / 2));
  if (W >= MAP_SIZE) camX = (MAP_SIZE - W) / 2;
  if (H >= MAP_SIZE) camY = (MAP_SIZE - H) / 2;
  return { x: camX, y: camY };
}

function screenToWorld(clientX, clientY) {
  const cam = getCameraPos();
  return { x: cam.x + clientX, y: cam.y + clientY };
}

function drawPolygonPath(c, sides, radius, rotation = 0) {
  c.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i * Math.PI * 2) / sides;
    const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.closePath();
}

function getBuildingAccentColor(type, diyTurretColor) {
  switch (type) {
    case "TURRET": return diyTurretColor || "#ff0055";
    case "TESLA": return "#00f3ff";
    case "HEAL": return "#00ff9d";
    case "MINER": return "#ffee00";
    case "WALL": return "#38bdf8";
    case "VORTEX": return "#b829ff";
    default: return "#00f3ff";
  }
}

function getBuildingRange(type) {
  switch (type) {
    case "TURRET": return 260;
    case "TESLA": return 180;
    case "HEAL": return 160;
    case "MINER": return 90;
    case "WALL": return 48;
    case "VORTEX": return 180;
    default: return 150;
  }
}

function renderBuilding(c, b, diyShape = "HEX", diyTurretColor = "#00ff9d", lowGlow = false) {
  if (window.NeonDecor && window.NeonDecor.renderBuilding) {
    return window.NeonDecor.renderBuilding(c, b, diyShape, diyTurretColor, lowGlow);
  }
  const accent = b.hitFlash > 0 ? "#ffffff" : getBuildingAccentColor(b.type, diyTurretColor);
  const sides = diyShape === "OCTA" ? 8 : diyShape === "TRI" ? 3 : 6;
  const baseRadius = b.r || 20;
  const baseRot = sides === 3 ? -Math.PI / 2 : sides === 8 ? Math.PI / 8 : 0;
  c.save();
  c.translate(b.x, b.y);
  c.scale(1, 0.9);
  drawPolygonPath(c, sides, baseRadius, baseRot);
  c.fillStyle = "#060a14"; c.fill();
  c.strokeStyle = accent; c.lineWidth = 2; c.stroke();
  c.restore();
}

function renderBulletShape(c, b) {
  c.save();
  c.translate(b.x, b.y);
  const angle = Math.atan2(b.vy, b.vx);

  if (b.shape === "LASER") {
    c.rotate(angle);
    c.fillStyle = b.color;
    c.fillRect(-b.r * 2.2, -b.r * 0.45, b.r * 4.4, b.r * 0.9);
    c.fillStyle = "#fff";
    c.fillRect(-b.r * 1.6, -b.r * 0.18, b.r * 3.2, b.r * 0.36);
  } else if (b.shape === "STAR") {
    c.rotate(angle);
    drawPolygonPath(c, 4, b.r * 1.4, 0);
    c.fillStyle = b.color; c.fill();
  } else if (b.shape === "DIAMOND") {
    c.rotate(angle);
    c.beginPath();
    c.moveTo(b.r * 1.5, 0); c.lineTo(0, b.r * 0.85);
    c.lineTo(-b.r * 1.5, 0); c.lineTo(0, -b.r * 0.85);
    c.closePath();
    c.fillStyle = b.color; c.fill();
  } else if (b.shape === "HEART") {
    c.fillStyle = b.color;
    c.beginPath();
    c.arc(-b.r * 0.38, -b.r * 0.35, b.r * 0.65, Math.PI, 0);
    c.arc(b.r * 0.38, -b.r * 0.35, b.r * 0.65, Math.PI, 0);
    c.lineTo(0, b.r * 1.15);
    c.closePath(); c.fill();
  } else {
    c.fillStyle = b.color;
    c.beginPath(); c.arc(0, 0, b.r, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#fff";
    c.beginPath(); c.arc(0, 0, b.r * 0.45, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

