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
// Clarity modes: HD prioritizes sharpness, Auto is the default
// balance, Smooth is for weak devices. The governor sheds VFX
// tiers first and only then lowers DPR toward the mode floor.
const QUALITY_MODES = {
  hd:     { cap: 2.5, floor: 2.0 },
  auto:   { cap: 2.0, floor: 1.5 },
  smooth: { cap: 1.5, floor: 1.0 }
};
function savedQualityMode() {
  const m = (typeof SaveSys !== "undefined" && SaveSys.data?.settings?.qualityMode) || "auto";
  return QUALITY_MODES[m] ? m : "auto";
}
let qualityMode = savedQualityMode();
let pendingQualityMode = null;
let dprCap = QUALITY_MODES[qualityMode].cap;
let dpr = Math.min(window.devicePixelRatio || 1, dprCap);
window.__neonVfxTier = 0; // 0 full, 1 reduced, 2 low, 3 minimal
window.__neonQuality = "high";
function setVfxTier(tier) {
  tier = Math.max(0, Math.min(3, Math.round(tier) || 0));
  window.__neonVfxTier = tier;
  window.__neonQuality = tier === 0 ? "high" : tier === 1 ? "med" : "low";
  if (document.documentElement) document.documentElement.dataset.vfxTier = String(tier);
  return tier;
}
function qualityInPlay() {
  return (typeof state !== "undefined" && state === "PLAY") ||
    (typeof MP !== "undefined" && MP.active && state !== "PAUSE");
}
function applyQualityMode(mode) {
  if (!QUALITY_MODES[mode]) mode = "auto";
  qualityMode = mode;
  pendingQualityMode = null;
  setVfxTier(0);
  setDprCap(QUALITY_MODES[mode].cap);
  return mode;
}
function setQualityMode(mode) {
  if (!QUALITY_MODES[mode]) mode = "auto";
  if (typeof SaveSys !== "undefined" && SaveSys.data?.settings) {
    SaveSys.data.settings.qualityMode = mode;
    SaveSys.save();
  }
  // Reallocating the backing store mid-battle can corrupt present
  // on some Android GPUs: defer until pause/menu/next run.
  if (qualityInPlay()) { pendingQualityMode = mode; return mode; }
  return applyQualityMode(mode);
}
function applyPendingQualityMode() {
  if (!pendingQualityMode || qualityInPlay()) return false;
  applyQualityMode(pendingQualityMode);
  return true;
}
window.NeonQuality = {
  modes: QUALITY_MODES,
  mode: () => qualityMode,
  pendingMode: () => pendingQualityMode,
  setMode: setQualityMode,
  applyPending: applyPendingQualityMode,
  tier: () => window.__neonVfxTier || 0,
  setTier: setVfxTier,
  dpr: () => dpr,
  dprCap: () => dprCap,
  floor: () => QUALITY_MODES[qualityMode].floor,
  cap: () => QUALITY_MODES[qualityMode].cap
};
function setDprCap(cap) {
  cap = Math.max(1, Math.min(2.5, cap));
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
// shape (fixed hull identity), kind, pierce0, ricochet0,
// heat. Unknown/absent fields fall back to a plain orb.
function renderBulletShape(c, b, opts = {}) {
  if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return;
  const tier = Number.isFinite(opts.tier) ? opts.tier
    : (typeof window !== "undefined" ? (window.__neonVfxTier || 0) : 0);
  const density = Number.isFinite(opts.density) ? opts.density : 0;
  const lowGlow = !!(opts.lowGlow || opts.quality === "low" || tier >= 2 || density > 170);
  const r = Math.min(16, Number.isFinite(b.r) && b.r > 0 ? b.r : 5);
  const vx = Number.isFinite(b.vx) ? b.vx : 0;
  const vy = Number.isFinite(b.vy) ? b.vy : 0;
  const angle = (vx || vy) ? Math.atan2(vy, vx)
    : (Number.isFinite(b.angle) ? b.angle : (b.baseAngle || 0));
  const heat = Math.max(0, Math.min(1, b.heat || 0));
  const color = b.color || "#00f3ff";
  const pal = (typeof window !== "undefined" && window.NeonDecor?.paletteFromColor)
    ? window.NeonDecor.paletteFromColor(color)
    : { primary: color, light: "#ffffff", deep: "#02040a" };

  // Motion trail from the previous position (skipped on low quality).
  if (opts.trail !== false && tier <= 1 && density <= 130 && (vx || vy)) {
    c.save();
    c.lineCap = "round";
    c.globalAlpha = tier === 0 ? 0.38 : 0.2;
    c.strokeStyle = pal.primary;
    c.lineWidth = Math.max(1.2, r * 0.78);
    c.beginPath();
    c.moveTo(b.x - vx * 1.9, b.y - vy * 1.9);
    c.lineTo(b.x, b.y);
    c.stroke();
    if (tier === 0 && density <= 70) {
      c.globalAlpha = 0.55;
      c.strokeStyle = pal.light;
      c.lineWidth = Math.max(1, r * 0.34);
      c.beginPath();
      c.moveTo(b.x - vx * 1.25, b.y - vy * 1.25);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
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
    } else if (b.shape === "DIAMOND") {
      const len = r * 1.5;
      const wid = r * 0.85;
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
  // HEART path is drawn tip-down; rotate so the tip points forward.
  c.rotate(angle + ((b.shape === "HEART" && b.kind !== "missile" && b.kind !== "drone")
    ? -Math.PI / 2 : 0));
  c.lineJoin = "round"; c.lineCap = "round";

  if (b.kind === "missile") {
    // Flickering exhaust flame behind the body.
    const flame = r * (1.1 + Math.random() * 0.7);
    c.globalAlpha = lowGlow ? 0.7 : 0.9;
    c.fillStyle = pal.light;
    c.beginPath();
    c.moveTo(-r * 1.5, -r * 0.42);
    c.lineTo(-r * 1.5 - flame, 0);
    c.lineTo(-r * 1.5, r * 0.42);
    c.closePath(); c.fill();
    c.globalAlpha = 1;
    // Tail fins.
    c.fillStyle = pal.deep;
    c.beginPath();
    c.moveTo(-r * 0.9, -r * 0.5); c.lineTo(-r * 1.7, -r * 1.05); c.lineTo(-r * 1.45, -r * 0.35);
    c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(-r * 0.9, r * 0.5); c.lineTo(-r * 1.7, r * 1.05); c.lineTo(-r * 1.45, r * 0.35);
    c.closePath(); c.fill();
  }

  buildPath();
  c.fillStyle = pal.primary;
  c.fill();
  if (!lowGlow && opts.glow !== false && density <= 140) {
    // One clean edge stroke; the old double halo turned dense
    // spiral/multishot patterns into mush and cost fill-rate.
    if (tier === 0 && density <= 90) {
      c.globalAlpha = 0.18;
      c.strokeStyle = pal.primary;
      c.lineWidth = 4.5;
      c.stroke();
    }
    c.globalAlpha = tier === 0 ? 0.92 : 0.55;
    c.strokeStyle = pal.light;
    c.lineWidth = 1.8;
    c.stroke();
    c.globalAlpha = 1;
  }

  if (heat > 0.15 && heat <= 0.65) {
    // Amber heat tint over the hull color.
    buildPath();
    c.globalAlpha = heat * 0.55;
    c.fillStyle = pal.light;
    c.fill();
    c.globalAlpha = 1;
  }

  if (prism) {
    // Prism outline marks ricochet rounds (shape, not a fixed hue).
    c.strokeStyle = pal.light;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(r * 1.9, 0); c.lineTo(0, r * 1.15);
    c.lineTo(-r * 1.9, 0); c.lineTo(0, -r * 1.15);
    c.closePath(); c.stroke();
  }

  if (spear) {
    // Pierce spear overlay: elongated outline + shaft over the
    // identity shape (never replaces it).
    c.save();
    c.globalAlpha = 0.85;
    c.strokeStyle = pal.light;
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(r * 2.3, 0); c.lineTo(0, r * 0.62);
    c.lineTo(-r * 2.3, 0); c.lineTo(0, -r * 0.62);
    c.closePath(); c.stroke();
    c.beginPath(); c.moveTo(-r * 2.3, 0); c.lineTo(r * 2.3, 0); c.stroke();
    c.restore();
  }

  // White-hot core (LASER keeps its long core bar).
  c.fillStyle = "#fff";
  if (b.shape === "LASER" && b.kind !== "missile" && b.kind !== "drone") {
    c.fillRect(-r * 1.6, -r * 0.18, r * 3.2, r * 0.36);
  } else {
    c.beginPath();
    c.arc(b.kind === "missile" ? r * 0.5 : 0, 0, r * 0.48, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
