;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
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
// uifix7: quality FORCED HD/HDR — no clarity choice. HD DPR
// cap 3.0 / floor 2.5 (uifix6). The emergency governor is the
// ONLY relief: it sheds VFX tiers first, then DPR toward the
// HD floor 2.5 (never below, never switches mode). auto/smooth
// entries remain only so legacy lookups cannot crash; nothing
// can select them.
const QUALITY_MODES = {
  hd:     { cap: 3.0, floor: 2.0 }, // uifix52: emergency governor may reach 2.0 (was 2.5) — VFX shed first, DPR last, restore outside play
  auto:   { cap: 2.5, floor: 2.0 },
  smooth: { cap: 1.5, floor: 1.0 }
};
function savedQualityMode() {
  return "hd"; // forced HD/HDR (uifix7); saved values ignored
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
  mode = "hd"; // forced HD/HDR (uifix7)
  qualityMode = mode;
  pendingQualityMode = null;
  setVfxTier(0);
  setDprCap(QUALITY_MODES[mode].cap);
  return mode;
}
function setQualityMode(mode) {
  mode = "hd"; // forced HD/HDR (uifix7): no-op lock, never downgrades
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
// Fake ray-tracing lighting budget (render-only; consumed by
// engine-render.js NeonRender). HD/HDR is FORCED (uifix7);
// Neon Glow is a user toggle again (uifix8, default OFF), so
// glow OFF returns the zero profile. Only the
// emergency governor sheds: bullet light pools FIRST, then
// reflections, then event lights; directional wash + cast
// shadows survive longest; tier 3 sheds everything (FPS rescue
// only — mode stays HD, DPR never below the 2.0 emergency floor).
function lightingProfile() {
  const off = { level: 0, pools: 0, eventLights: 0, reflections: false,
    shadows: false, directional: 0, poolAlpha: 0 };
  // Glow toggle (uifix8): OFF disables the lighting budget.
  const glow = typeof SaveSys !== "undefined" &&
    SaveSys.data?.settings?.neonGlow === true; // default OFF
  if (!glow) return off;
  const tier = window.__neonVfxTier || 0;
  if (tier >= 3) return off;
  if (qualityMode === "hd") {
    return [
      { level: 3, pools: 48, eventLights: 16, reflections: true,  shadows: true, directional: 1,    poolAlpha: 0.16 },
      { level: 2, pools: 24, eventLights: 10, reflections: true,  shadows: true, directional: 0.8,  poolAlpha: 0.14 },
      { level: 1, pools: 8,  eventLights: 4,  reflections: false, shadows: true, directional: 0.55, poolAlpha: 0.12 }
    ][tier];
  }
  return off; // unreachable: qualityMode is forced "hd"
}
window.NeonQuality = {
  modes: QUALITY_MODES,
  mode: () => qualityMode,
  pendingMode: () => pendingQualityMode,
  setMode: setQualityMode,
  applyPending: applyPendingQualityMode,
  tier: () => window.__neonVfxTier || 0,
  setTier: setVfxTier,
  lighting: lightingProfile,
  dpr: () => dpr,
  dprCap: () => dprCap,
  floor: () => QUALITY_MODES[qualityMode].floor,
  cap: () => QUALITY_MODES[qualityMode].cap
};
function setDprCap(cap) {
  cap = Math.max(1, Math.min(3, cap));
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
let _lastLandscape = window.innerWidth > window.innerHeight;
function handleViewportChange() {
  // Rotate mid-battle: drop stuck touches, then resize + re-clamp
  // custom buttons. Plain resize (URL bar show/hide) must NOT reset
  // input mid-fight — only an actual portrait<->landscape flip does.
  const landscape = window.innerWidth > window.innerHeight;
  if (landscape !== _lastLandscape) {
    _lastLandscape = landscape;
    if (typeof InputSys !== "undefined") InputSys.reset();
  }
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
  const r = Math.min(16, Number.isFinite(opts.visualR) && opts.visualR > 0 ? opts.visualR
    : Number.isFinite(b.r) && b.r > 0 ? b.r : 5);
  const vx = Number.isFinite(b.vx) ? b.vx : 0;
  const vy = Number.isFinite(b.vy) ? b.vy : 0;
  const angle = (vx || vy) ? Math.atan2(vy, vx)
    : (Number.isFinite(b.angle) ? b.angle : (b.baseAngle || 0));
  const heat = Math.max(0, Math.min(1, b.heat || 0));
  const color = b.color || "#00f3ff";
  const pal = (typeof window !== "undefined" && window.NeonDecor?.paletteFromColor)
    ? window.NeonDecor.paletteFromColor(color)
    : { primary: color, light: "#ffffff", deep: "#02040a" };

  // Motion trail = direction readability, not decoration: keep a
  // short single-layer trail even with Neon Glow OFF (default).
  if (opts.trail !== false && tier <= 2 && density <= 170 && (vx || vy)) {
    c.save();
    c.lineCap = "round";
    c.globalAlpha = opts.glow === false ? 0.2 : tier === 0 ? 0.38 : 0.2;
    c.strokeStyle = pal.primary;
    c.lineWidth = Math.max(1.2, r * 0.78);
    c.beginPath();
    const trailLen = opts.glow === false ? 1.25 : 1.9;
    c.moveTo(b.x - vx * trailLen, b.y - vy * trailLen);
    c.lineTo(b.x, b.y);
    c.stroke();
    if (opts.glow !== false && tier === 0 && density <= 70) {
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
  if (!lowGlow && tier === 0 && density <= 90) {
    // Dark keyline keeps rounds readable over bright VFX.
    c.globalAlpha = 0.55;
    c.strokeStyle = pal.deep;
    c.lineWidth = 2.6;
    c.stroke();
    c.globalAlpha = 1;
  }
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

// ============================================================
// InputSys — ONE control layer for normal (SP) and online (MP).
// Normal-mode feel is the standard: floating twin-stick touch
// (1st finger move, 2nd finger drag-aim + hold fire), 48px stick
// radius, 0.25 aim deadzone, WASD/arrows, mouse aim + hold fire,
// F/K fire toward last direction, Space warp, J parry, E nova.
// SP consumes intent() locally; MP sends the same intent to the
// server. No second control scheme exists anymore.
// ============================================================
function isPointInsideHud(clientX, clientY) {
  const hudEls = document.querySelectorAll("#hud .hud-group, #active-skills-hud, #god-panel, #god-penalty-banner, #mp-hud");
  for (let i = 0; i < hudEls.length; i++) {
    const el = hudEls[i];
    if (!el.classList.contains("hidden") && el.offsetParent !== null) {
      const rect = el.getBoundingClientRect();
      if (clientX >= rect.left - 8 && clientX <= rect.right + 8 &&
          clientY >= rect.top - 8 && clientY <= rect.bottom + 8) return true;
    }
  }
  return false;
}


// uifix76: steering damping (owner: all planes higher). Shared
// short-arc exponential damping + angular cap. cap rad/s by plane:
// phantom agile, manta heavy, starlight kept. dt seconds.
const STEER_CAP={vanguard:8.0,phantom:9.5,nova:7.6,manta:6.5,starlight:8.6,void:7.0};
function steerCapFor(skin){return STEER_CAP[skin]||8.0;}
function steerDampAngle(cur,target,dt,cap){
  if(!Number.isFinite(cur))return target;
  let diff=((target-cur+Math.PI*3)%(Math.PI*2))-Math.PI;
  const step=diff*(1-Math.exp(-10*Math.max(0,dt)));
  const maxStep=Math.max(0,cap)*Math.max(0,dt);
  return cur+Math.max(-maxStep,Math.min(maxStep,step));
}

const InputSys = {
  JOY_MAX_R: 48,
  AIM_DEADZONE: 0.25,
  keys: {},
  joy: { active: false, id: null, sx: 0, sy: 0, dx: 0, dy: 0 },
  aim: { id: null, sx: 0, sy: 0, dx: 0, dy: 0 },
  mouse: { down: false, x: 0, y: 0, active: false },
  angle: -Math.PI / 2,
  lastDirX: 0, lastDirY: -1,
  onChange: null, // MP hooks immediate-on-change input send
  _bound: false,

  inMp() { return typeof MP !== "undefined" && !!MP.active; },
  inBattle() { return this.inMp() || state === "PLAY"; },
  _changed() { if (typeof this.onChange === "function") this.onChange(); },

  reset() {
    this.keys = {};
    this.joy.active = false; this.joy.id = null; this.joy.dx = 0; this.joy.dy = 0;
    this.aim.id = null; this.aim.dx = 0; this.aim.dy = 0;
    this.mouse.down = false; this.mouse.active = false;
    this._changed();
  },
  resetJoystick() {
    this.joy.active = false; this.joy.id = null; this.joy.dx = 0; this.joy.dy = 0;
  },
  resetFire() {
    this.mouse.down = false;
    this.aim.id = null; this.aim.dx = 0; this.aim.dy = 0;
  },

  _stick(dx, dy) {
    const dist = Math.hypot(dx, dy);
    if (!dist) return { dx: 0, dy: 0 };
    const mag = Math.min(1, dist / this.JOY_MAX_R);
    return { dx: (dx / dist) * mag, dy: (dy / dist) * mag };
  },

  moveVector() {
    let mx = 0, my = 0;
    if (this.keys["KeyW"] || this.keys["ArrowUp"]) my -= 1;
    if (this.keys["KeyS"] || this.keys["ArrowDown"]) my += 1;
    if (this.keys["KeyA"] || this.keys["ArrowLeft"]) mx -= 1;
    if (this.keys["KeyD"] || this.keys["ArrowRight"]) mx += 1;
    if (this.joy.active) { mx = this.joy.dx; my = this.joy.dy; }
    return { mx, my };
  },

  // ctx.mouseAngle: aim angle toward mouse in world terms (caller
  // owns camera/player position), or null when unavailable.
  // Aim priority is exactly normal mode's: aim-touch > F/K >
  // mouse > move direction. Firing sources are independent ORs:
  // releasing one never cancels another still held.
  intent(ctx) {
    ctx = ctx || {};
    const { mx, my } = this.moveVector();
    const len = Math.hypot(mx, my);
    if (len > 0) {
      const n = len > 1 ? len : 1;
      this.lastDirX = mx / n; this.lastDirY = my / n;
    }
    let firing = false;
    if (this.aim.id !== null) {
      if (Math.hypot(this.aim.dx, this.aim.dy) > this.AIM_DEADZONE)
        this.angle = Math.atan2(this.aim.dy, this.aim.dx);
      firing = true;
    } else if (this.keys["KeyF"] || this.keys["KeyK"]) {
      this.angle = Math.atan2(this.lastDirY, this.lastDirX);
      firing = true;
    } else if (this.mouse.active) {
      if (Number.isFinite(ctx.mouseAngle)) this.angle = ctx.mouseAngle;
      firing = this.mouse.down;
    } else if (len > 0) {
      this.angle = Math.atan2(this.lastDirY, this.lastDirX);
    }
    return { mx, my, angle: this.angle, firing };
  },

  _skill(code) {
    if (this.inMp()) {
      if (code === "Space" && typeof openWarpMap === "function") openWarpMap();
      else if (code === "KeyJ") MP.useSkill("parry");
      else if (code === "KeyE") MP.useSkill("nova");
    } else if (state === "PLAY") {
      if (code === "Space" && typeof openWarpMap === "function") openWarpMap();
      else if (code === "KeyJ" && typeof ParrySys !== "undefined") ParrySys.start();
      else if (code === "KeyE" && typeof triggerOverdriveBurst === "function") triggerOverdriveBurst();
    }
  },

  bind() {
    if (this._bound) return;
    this._bound = true;

    window.addEventListener("keydown", e => {
      if (!this.inBattle()) return; // no input residue from menus/pause
      this.keys[e.code] = true;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code))
        e.preventDefault();
      if (!e.repeat && ["Space", "KeyJ", "KeyE"].includes(e.code)) this._skill(e.code);
      if (!e.repeat && e.code === "Escape") {
        if (this.inMp()) MP.exitLobby();
        else if (state === "PLAY") document.getElementById("hud-exit-btn")?.click();
      }
      this._changed();
    });
    window.addEventListener("keyup", e => {
      this.keys[e.code] = false;
      this._changed();
    });
    // Stuck-input guards, both modes: blur, tab/app switch, rotate.
    window.addEventListener("blur", () => this.reset());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.reset();
    });
    window.addEventListener("orientationchange", () => this.reset());

    canvas.addEventListener("contextmenu", e => { e.preventDefault(); });
    const setMouse = e => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.active = true;
    };
    canvas.addEventListener("mousemove", e => {
      if (!this.inBattle()) return;
      setMouse(e); this._changed();
    });
    window.addEventListener("mousemove", e => {
      if (!this.inBattle()) return;
      setMouse(e); this._changed();
    });
    canvas.addEventListener("mousedown", e => {
      if (!this.inBattle() || e.button !== 0) return;
      if (isPointInsideHud(e.clientX, e.clientY)) return;
      if (typeof AudioSys !== "undefined") AudioSys.init();
      setMouse(e);
      this.mouse.down = true;
      this._changed();
    });
    window.addEventListener("mouseup", e => {
      if (e.button !== 0) return;
      this.mouse.down = false;
      this._changed();
    });

    canvas.addEventListener("touchstart", e => {
      if (!this.inBattle()) return;
      if (typeof AudioSys !== "undefined") AudioSys.init();
      for (const t of e.changedTouches) {
        if (isPointInsideHud(t.clientX, t.clientY)) continue;
        if (!this.joy.active) {
          e.preventDefault();
          this.joy.active = true; this.joy.id = t.identifier;
          this.joy.sx = t.clientX; this.joy.sy = t.clientY;
          this.joy.dx = 0; this.joy.dy = 0;
        } else if (this.aim.id === null && t.identifier !== this.joy.id) {
          e.preventDefault();
          this.aim.id = t.identifier;
          this.aim.sx = t.clientX; this.aim.sy = t.clientY;
          this.aim.dx = 0; this.aim.dy = 0;
        }
      }
      this._changed();
    }, { passive: false });

    window.addEventListener("touchmove", e => {
      if (!this.inBattle()) return;
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) {
          if (e.cancelable) e.preventDefault();
          const v = this._stick(t.clientX - this.joy.sx, t.clientY - this.joy.sy);
          this.joy.dx = v.dx; this.joy.dy = v.dy;
        } else if (this.aim.id !== null && t.identifier === this.aim.id) {
          if (e.cancelable) e.preventDefault();
          const v = this._stick(t.clientX - this.aim.sx, t.clientY - this.aim.sy);
          this.aim.dx = v.dx; this.aim.dy = v.dy;
        }
      }
      this._changed();
    }, { passive: false });

    const endTouch = e => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) this.resetJoystick();
        if (this.aim.id !== null && t.identifier === this.aim.id) {
          this.aim.id = null; this.aim.dx = 0; this.aim.dy = 0;
        }
      }
      this._changed();
    };
    window.addEventListener("touchend", endTouch);
    window.addEventListener("touchcancel", endTouch);
  }
};
InputSys.bind();
