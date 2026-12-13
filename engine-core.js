// ============================================================
// NEON OVERDRIVE ONLINE // engine-core.js
// 狀態/canvas/相機/渲染 helpers，由 engine.js 拆出
// ============================================================

let state = "MENU";
let returnToPause = false;
let resumePlayOnClose = false;

function syncBodyStateAttr() { document.body.setAttribute("data-state", state); }

const canvas = document.getElementById("gameCanvas");
// NOTE: desynchronized:true caused partial-tile/black-rectangle present
// corruption on some Android GPUs when combined with mid-game DPR
// reallocs (2026-12-13 real-device screenshot). Keep alpha:false only.
const ctx = canvas.getContext("2d", { alpha: false }) || canvas.getContext("2d");
// Hard-reset every piece of ctx state a render helper could leak
// (alpha/shadow/dash/composite/transform). Called at every frame
// start so one bad frame can never smear into all following frames.
function resetCanvasState() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
  ctx.shadowColor = "transparent";
  if (ctx.setLineDash) ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  if ("filter" in ctx) ctx.filter = "none";
}
// Full opaque clear in device pixels, immune to leaked state.
function clearCanvasFrame() {
  resetCanvasState();
  ctx.fillStyle = "#04060c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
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
  const newDpr = Math.min(window.devicePixelRatio || 1, dprCap);
  const vv = window.visualViewport;
  const newW = Math.round(vv ? vv.width : window.innerWidth);
  const newH = Math.round(vv ? vv.height : window.innerHeight);
  const bw = Math.round(newW * newDpr), bh = Math.round(newH * newDpr);
  // Same-size guard: assigning canvas.width (even the same value)
  // reallocs the backing store and clears to opaque black. URL-bar
  // visualViewport storms used to realloc many times per second.
  if (newW === W && newH === H && bw === canvas.width && bh === canvas.height) {
    dpr = newDpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return;
  }
  dpr = newDpr; W = newW; H = newH;
  canvas.width = bw;
  canvas.height = bh;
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

// Bullet renderer shared by single-player and MP.
// opts (all optional): { lowGlow, quality: "low"|"high", trail, glow }
// Bullet fields read: x, y, vx, vy (or angle/baseAngle), r, color,
// shape (DIY), kind ("main"|"drone"|"missile"), pierce0, ricochet0,
// heat. Unknown/absent fields fall back to the plain DIY look.
function renderBulletShape(c, b, opts = {}) {
  if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return;
  const lowGlow = !!(opts.lowGlow || opts.quality === "low" ||
    (typeof window !== "undefined" && window.__neonQuality === "low"));
  const r = Math.min(16, Number.isFinite(b.r) && b.r > 0 ? b.r : 5);
  const vx = Number.isFinite(b.vx) ? b.vx : 0;
  const vy = Number.isFinite(b.vy) ? b.vy : 0;
  const angle = (vx || vy) ? Math.atan2(vy, vx)
    : (Number.isFinite(b.angle) ? b.angle : (b.baseAngle || 0));
  const heat = Math.max(0, Math.min(1, b.heat || 0));
  let color = b.color || "#00f3ff";
  if (b.kind === "drone") color = b.color || "#ffee00";
  if (b.kind === "missile") color = b.color || "#ff6a00";
  if (heat > 0.65) color = "#ffb300"; // overheated barrels run amber

  // Motion trail from the previous position (skipped on low quality).
  if (opts.trail !== false && !lowGlow && (vx || vy)) {
    c.save();
    c.globalAlpha = 0.32;
    c.strokeStyle = color;
    c.lineWidth = Math.max(1.2, r * 0.65);
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(b.x - vx * 1.8, b.y - vy * 1.8);
    c.lineTo(b.x, b.y);
    c.stroke();
    c.restore();
  }

  const spear = (b.pierce0 || 0) > 1 && b.kind !== "missile";
  const prism = (b.ricochet0 || 0) > 0;

  const buildPath = () => {
    c.beginPath();
    if (b.kind === "missile") {
      // Elongated body + nose cone; fins/flame drawn after fill.
      c.moveTo(r * 1.9, 0);
      c.lineTo(r * 0.7, -r * 0.55);
      c.lineTo(-r * 1.3, -r * 0.55);
      c.lineTo(-r * 1.6, 0);
      c.lineTo(-r * 1.3, r * 0.55);
      c.lineTo(r * 0.7, r * 0.55);
      c.closePath();
    } else if (b.kind === "drone") {
      c.moveTo(r * 1.7, 0); c.lineTo(0, r * 0.95);
      c.lineTo(-r * 1.2, 0); c.lineTo(0, -r * 0.95);
      c.closePath();
    } else if (b.shape === "LASER") {
      c.rect(-r * 2.2, -r * 0.45, r * 4.4, r * 0.9);
    } else if (b.shape === "STAR") {
      drawPolygonPath(c, 4, r * 1.4, 0);
    } else if (b.shape === "DIAMOND" || spear) {
      const len = spear ? r * 2.3 : r * 1.5;
      const wid = spear ? r * 0.62 : r * 0.85;
      c.moveTo(len, 0); c.lineTo(0, wid);
      c.lineTo(-len, 0); c.lineTo(0, -wid);
      c.closePath();
    } else if (b.shape === "HEART") {
      c.arc(-r * 0.38, -r * 0.35, r * 0.65, Math.PI, 0);
      c.arc(r * 0.38, -r * 0.35, r * 0.65, Math.PI, 0);
      c.lineTo(0, r * 1.15);
      c.closePath();
    } else {
      c.arc(0, 0, r, 0, Math.PI * 2);
    }
  };

  c.save();
  c.translate(b.x, b.y);
  c.rotate(angle);
  c.lineJoin = "round"; c.lineCap = "round";

  if (b.kind === "missile") {
    // Flickering exhaust flame behind the body.
    const flame = r * (1.1 + Math.random() * 0.7);
    c.globalAlpha = lowGlow ? 0.7 : 0.9;
    c.fillStyle = "#ffb300";
    c.beginPath();
    c.moveTo(-r * 1.5, -r * 0.42);
    c.lineTo(-r * 1.5 - flame, 0);
    c.lineTo(-r * 1.5, r * 0.42);
    c.closePath(); c.fill();
    c.globalAlpha = 1;
    // Tail fins.
    c.fillStyle = "#ff3d00";
    c.beginPath();
    c.moveTo(-r * 0.9, -r * 0.5); c.lineTo(-r * 1.7, -r * 1.05); c.lineTo(-r * 1.45, -r * 0.35);
    c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(-r * 0.9, r * 0.5); c.lineTo(-r * 1.7, r * 1.05); c.lineTo(-r * 1.45, r * 0.35);
    c.closePath(); c.fill();
  }

  buildPath();
  c.fillStyle = color;
  c.fill();
  if (!lowGlow && opts.glow !== false) {
    // Double-stroke glow: wide faint halo + tight bright edge.
    c.globalAlpha = 0.28;
    c.strokeStyle = color;
    c.lineWidth = 4;
    c.stroke();
    c.globalAlpha = 0.85;
    c.lineWidth = 1.4;
    c.stroke();
    c.globalAlpha = 1;
  }

  if (heat > 0.15 && heat <= 0.65) {
    // Amber heat tint over the DIY color.
    buildPath();
    c.globalAlpha = heat * 0.55;
    c.fillStyle = "#ffb300";
    c.fill();
    c.globalAlpha = 1;
  }

  if (prism) {
    // Magenta prism outline marks ricochet rounds.
    c.strokeStyle = "#ff00e5";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(r * 1.9, 0); c.lineTo(0, r * 1.15);
    c.lineTo(-r * 1.9, 0); c.lineTo(0, -r * 1.15);
    c.closePath(); c.stroke();
  }

  // White-hot core (LASER keeps its long core bar).
  c.fillStyle = "#fff";
  if (b.shape === "LASER" && b.kind !== "missile" && b.kind !== "drone") {
    c.fillRect(-r * 1.6, -r * 0.18, r * 3.2, r * 0.36);
  } else {
    c.beginPath();
    c.arc(b.kind === "missile" ? r * 0.5 : 0, 0, r * 0.4, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
