// ============================================================
// NEON OVERDRIVE ONLINE // engine.js
// 遊戲狀態/輸入/模擬
// ============================================================

let player = null;
let bullets = [], enemyBullets = [], missiles = [], enemies = [], gems = [];
let supplyCrates = [], blackHoles = [], particles = [], floatTexts = [], shockwaves = [], lightningBolts = [], afterimages = [];
let obstacles = [];
let score = 0, runCoins = 0, bankedCoins = 0, wave = 1, waveTimer = 0, spawnTimer = 0, crateTimer = 0;
let screenShake = 0, revivedThisRun = false, doubledThisRun = false;
let slowmoTick = 0;
let slowmoUntil = 0; // wall-clock watchdog: slowmo can never outlive this
let timeScale = 1;

let currentChoices = [];
let choosingUpgrade = false;
let upgradeLockoutUntil = 0;
// Combat VFX pools (visual only, capped): ricochet/pierce trails,
// vamp leech motes flying to the player, muzzle chevron flashes.
let trailSegs = [], vampMotes = [], muzzleFlashes = [];
function currentPlanePalette() {
  return planePalette(player?.skinId || SaveSys?.data?.selectedSkin || DEFAULT_SKIN);
}

const touchJoy = { active: false, id: null, startX: 0, startY: 0, curX: 0, curY: 0, dx: 0, dy: 0 };
// Manual firing: mouse hold / second touch (twin-stick) / F-K keys. AFK is the only auto-fire.
const manualFire = { mouse: false, touchId: null, startX: 0, startY: 0, dx: 0, dy: 0 };
const mouseWorldPos = { x: MAP_SIZE / 2, y: MAP_SIZE / 2, active: false };
const mouseScreenPos = { x: 0, y: 0, active: false }; // aim recomputed per step (no stale world point)
const keys = {};

function resetJoystick() {
  touchJoy.active = false; touchJoy.id = null; touchJoy.dx = 0; touchJoy.dy = 0;
}
function resetManualFire() {
  manualFire.mouse = false; manualFire.touchId = null; manualFire.dx = 0; manualFire.dy = 0;
}
function updateSkillCdOverlays() {
  if (!player) return;
  const setH = (id, pct) => { const e = document.getElementById(id); if (e) e.style.height = Math.max(0, Math.min(100, pct)) + "%"; };
  setH("dash-cd-fill", player.dashCd / (player.dashMaxCd || 1) * 100);
  setH("nova-cd-fill", player.burstCd / (player.burstMaxCd || 1) * 100);
  setH("parry-cd-fill", ParrySys.cd / (ParrySys.CD || 1) * 100);
  const pb = document.getElementById("parry-btn");
  if (pb) pb.classList.toggle("on-cd", ParrySys.cd > 0 && ParrySys.active <= 0);
  const db = document.getElementById("dash-btn");
  if (db) db.classList.toggle("on-cd", player.dashCd > 0 && !GodMode.zeroCooldown);
}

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

// ★ 加入 MP.active 隔離，防止聯機時單機事件干擾
window.addEventListener("keydown", e => {
  keys[e.code] = true;
  if (typeof MP !== "undefined" && MP.active) return;
  if (state !== "PLAY") return;

  if (e.code === "Space") { e.preventDefault(); if (!e.repeat) openTeleportGrid(); }
  if (e.code === "KeyJ") { e.preventDefault(); if (!e.repeat) ParrySys.start(); }
  if (e.code === "KeyE") { e.preventDefault(); if (!e.repeat) triggerOverdriveBurst(); }
});
window.addEventListener("keyup", e => { keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; resetManualFire(); resetJoystick(); });

canvas.addEventListener("contextmenu", e => { e.preventDefault(); });
canvas.addEventListener("mousemove", e => {
  if (typeof MP !== "undefined" && MP.active) return;
  if (!player) return;
  const wPos = screenToWorld(e.clientX, e.clientY);
  mouseWorldPos.x = clampToMap(wPos.x, 24);
  mouseWorldPos.y = clampToMap(wPos.y, 24);
  mouseWorldPos.active = true;
  mouseScreenPos.x = e.clientX; mouseScreenPos.y = e.clientY; mouseScreenPos.active = true;
});
canvas.addEventListener("mousedown", e => {
  if (typeof MP !== "undefined" && MP.active) return;
  if (state !== "PLAY") return;
  if (e.button === 2) return;
  if (e.button !== 0) return;
  if (isPointInsideHud(e.clientX, e.clientY)) return;
  AudioSys.init();
  const wPos = screenToWorld(e.clientX, e.clientY);
  mouseWorldPos.x = clampToMap(wPos.x, 24);
  mouseWorldPos.y = clampToMap(wPos.y, 24);
  mouseWorldPos.active = true;
  manualFire.mouse = true;
});
window.addEventListener("mousemove", e => {
  if (typeof MP !== "undefined" && MP.active) return;
  if (!player || state !== "PLAY") return;
  const wPos = screenToWorld(e.clientX, e.clientY);
  mouseWorldPos.x = clampToMap(wPos.x, 24);
  mouseWorldPos.y = clampToMap(wPos.y, 24);
  mouseWorldPos.active = true;
  mouseScreenPos.x = e.clientX; mouseScreenPos.y = e.clientY; mouseScreenPos.active = true;
});
window.addEventListener("mouseup", e => { if (e.button === 0) manualFire.mouse = false; });

canvas.addEventListener("touchstart", e => {
  if (typeof MP !== "undefined" && MP.active) return;
  if (state !== "PLAY") return;
  AudioSys.init();
  for (const tTouch of e.changedTouches) {
    if (isPointInsideHud(tTouch.clientX, tTouch.clientY)) continue;
    if (!touchJoy.active) {
      e.preventDefault();
      touchJoy.active = true; touchJoy.id = tTouch.identifier;
      touchJoy.startX = tTouch.clientX; touchJoy.startY = tTouch.clientY;
      touchJoy.curX = tTouch.clientX; touchJoy.curY = tTouch.clientY;
      touchJoy.dx = 0; touchJoy.dy = 0;
    } else if (manualFire.touchId === null && tTouch.identifier !== touchJoy.id) {
      // Second finger: twin-stick aim + fire while held.
      e.preventDefault();
      manualFire.touchId = tTouch.identifier;
      manualFire.startX = tTouch.clientX; manualFire.startY = tTouch.clientY;
      manualFire.dx = 0; manualFire.dy = 0;
    }
  }
}, { passive: false });

window.addEventListener("touchmove", e => {
  if (typeof MP !== "undefined" && MP.active) return;
  for (const tTouch of e.changedTouches) {
    if (touchJoy.active && tTouch.identifier === touchJoy.id) {
      if (e.cancelable) e.preventDefault();
      const dx = tTouch.clientX - touchJoy.startX, dy = tTouch.clientY - touchJoy.startY;
      const dist = Math.hypot(dx, dy), maxR = 48;
      touchJoy.dx = dist > 0 ? (dx / dist) * Math.min(1, dist / maxR) : 0;
      touchJoy.dy = dist > 0 ? (dy / dist) * Math.min(1, dist / maxR) : 0;
    } else if (tTouch.identifier === manualFire.touchId) {
      if (e.cancelable) e.preventDefault();
      const dx = tTouch.clientX - manualFire.startX, dy = tTouch.clientY - manualFire.startY;
      const dist = Math.hypot(dx, dy), maxR = 48;
      manualFire.dx = dist > 0 ? (dx / dist) * Math.min(1, dist / maxR) : 0;
      manualFire.dy = dist > 0 ? (dy / dist) * Math.min(1, dist / maxR) : 0;
    }
  }
}, { passive: false });

const endTouch = e => {
  for (const tTouch of e.changedTouches) {
    if (tTouch.identifier === touchJoy.id) resetJoystick();
    if (tTouch.identifier === manualFire.touchId) { manualFire.touchId = null; manualFire.dx = 0; manualFire.dy = 0; }
  }
};
window.addEventListener("touchend", endTouch);
window.addEventListener("touchcancel", endTouch);

function teleportTo(i, j) {
  if (!player || state !== "PLAY" || player.hp <= 0) return false;
  if (player.dashCd > 0 && !GodMode.zeroCooldown) {
    AudioSys.playHit();
    addFloatText(player.x, player.y - 26, t("warp_cooldown"), "#ff0055");
    return false;
  }
  const cell = MAP_SIZE / GRID_DIV;
  const tx = clampToMap((i - 0.5) * cell, player.r);
  const ty = clampToMap((j - 0.5) * cell, player.r);

  addParticles(player.x, player.y, currentPlanePalette().primary, 10);
  shockwaves.push({ x: player.x, y: player.y, r: 6, maxR: 110, color: currentPlanePalette().primary, alpha: 0.85 });
  const wfx = player.fx || {};
  if (wfx.warpBomb > 0) constAoe(player.x, player.y, 190, getEffectivePlayerDmg() * (wfx.warpBomb / 30), currentPlanePalette().primary, { pull: !!wfx.warpPull });
  if (wfx.warpHeal > 0) player.hp = Math.min(player.maxHp, player.hp + wfx.warpHeal);
  if (wfx.warpResetParry && typeof ParrySys !== "undefined") ParrySys.cd = 0;
  player.afterWarpTick = 120;

  player.x = tx; player.y = ty;
  player.dashCd = GodMode.zeroCooldown ? 0 : player.dashMaxCd;
  player.dashActive = 14;

  AudioSys.playDash();
  addParticles(tx, ty, currentPlanePalette().light, 12);
  shockwaves.push({ x: tx, y: ty, r: 8, maxR: 145, color: currentPlanePalette().light, alpha: 0.9 });
  addFloatText(tx, ty - 32, `X${i}Z${j} WARP`, currentPlanePalette().light);
  return true;
}

function getSelectedSkinObj() {
  const unlocked = SaveSys.data.unlockedSkins || [];
  return HULL_SKINS.find(s => s.id === SaveSys.data.selectedSkin && unlocked.includes(s.id))
    || HULL_SKINS[0];
}

function initRun() {
  if (typeof DiySys !== "undefined") DiySys.closeForBattle();
  const d = SaveSys.data;
  const skin = getSelectedSkinObj();

  obstacles = [];

  const consLvl = typeof ConstellationSys !== "undefined" ? ConstellationSys.levelOf(skin.id, d) : 0;
  const fx = typeof ConstellationSys !== "undefined" ? ConstellationSys.effects(skin.id, consLvl)
    : { dmgMult:1, speedMult:1, hpBonus:0, shieldBonus:0, critAdd:0, critMultAdd:0, fireDelayMult:1,
        pierceAdd:0, ricochetAdd:0, magnetAdd:0, droneAdd:0, novaCdMult:1, warpCdMult:1 };
  player = {
    x: MAP_SIZE / 2, y: MAP_SIZE / 2, r: 16, angle: -Math.PI / 2, lastDirX: 0, lastDirY: -1,
    skinColor: planePalette(skin.id).primary, skinId: skin.id, consLvl, fx,
    maxHp: 100 + (d.hpLvl || 0) * 25 + fx.hpBonus,
    hp: 100 + (d.hpLvl || 0) * 25 + fx.hpBonus,
    maxShield: (d.shieldLvl || 0) * 20 + fx.shieldBonus,
    shield: (d.shieldLvl || 0) * 20 + fx.shieldBonus,
    shieldRegenTick: 0,
    speed: 4.3 * (1 + (d.speedLvl || 0) * 0.08 + skin.spdBonus) * fx.speedMult,
    dmg: 22 * (1 + (d.dmgLvl || 0) * 0.15 + skin.dmgBonus) * fx.dmgMult,
    critChance: Math.min(0.85, 0.05 + (d.critLvl || 0) * 0.05 + fx.critAdd), critMult: 2.2 + fx.critMultAdd,
    fireDelay: Math.max(6, 21 * fx.fireDelayMult), fireTick: 0, shotCount: 0,
    multishot: 1, pierce: 1 + fx.pierceAdd, ricochet: fx.ricochetAdd, orbitals: 0, orbitalAngle: 0,
    teslaLvl: 0, missileLvl: 0, missileTick: 0, empLvl: 0, empTick: 0,
    droneLvl: fx.droneAdd, droneAngle: 0, droneTick: 0, vampLvl: 0,
    dashCd: 0, dashMaxCd: Math.round(300 * fx.warpCdMult), dashActive: 0, hurtCd: 0,
    burstCd: 0, burstMaxCd: Math.round(420 * fx.novaCdMult),
    afterWarpTick: 0, aegisUsed: false, constTick: 0,
    overdriveBuffTick: 0, magnetRadius: 150 + fx.magnetAdd, xp: 0, nextXp: 10, lvl: 1, pendingUpgrades: 0,
    upgradeCounts: {}, _heat: 0, _vampFloatAcc: 0, _vampFloatTick: 0, _orbitalSparkCd: []
  };

  bullets = []; enemyBullets = []; missiles = []; enemies = []; gems = [];
  supplyCrates = []; blackHoles = []; particles = []; floatTexts = [];
  shockwaves = []; lightningBolts = []; afterimages = [];
  trailSegs = []; vampMotes = []; muzzleFlashes = [];
  currentChoices = []; choosingUpgrade = false; upgradeLockoutUntil = 0;
  score = 0; runCoins = 0; bankedCoins = 0; wave = 1; waveTimer = 0; spawnTimer = 0; crateTimer = 0;
  revivedThisRun = false; doubledThisRun = false; returnToPause = false; resumePlayOnClose = false;
  GodMode.usedThisRun = !!(GodMode.invincible || GodMode.oneHitKill || GodMode.zeroCooldown ||
    GodMode.globalMagnet || GodMode.infiniteCoins ||
    GodMode.gachaGuarantee || GodMode.speedMult > 1 || GodMode.spawnMult > 1 ||
    GodMode.luckMult > 1 || GodMode.dmgMult > 1);
  ParrySys.active = 0; ParrySys.cd = 0;
  slowmoTick = 0; slowmoUntil = 0; timeScale = 1;
  resetJoystick();
  resetManualFire();
  if (typeof AfkSys !== "undefined" && AfkSys.autoBattle) AfkSys.setAutoBattle(false); // AFK never carries into a new run

  document.getElementById("hud")?.classList.remove("hidden");
  document.getElementById("active-skills-hud")?.classList.remove("hidden");
  document.getElementById("boss-hud")?.classList.add("hidden");

  GodMode.syncUI();
  updateHUD();
}

function bankUnbankedCoins() {
  const unbanked = Math.max(0, runCoins - bankedCoins);
  if (unbanked > 0 && !GodMode.isRewardBlocked()) {
    SaveSys.data.coins += unbanked;
    bankedCoins = runCoins;
  }
  if (wave > (SaveSys.data.bestWave || 1) && !GodMode.isRewardBlocked()) SaveSys.data.bestWave = wave;
  SaveSys.save();
}

function triggerOverdriveBurst() {
  if (!player || state !== "PLAY") return;
  if (player.burstCd > 0 && !GodMode.zeroCooldown) return;
  player.burstCd = GodMode.zeroCooldown ? 0 : player.burstMaxCd;
  const fx = player.fx || {};
  AudioSys.playNova();
  screenShake = 12;
  const radius = 330 * (fx.novaRadiusMult || 1);
  shockwaves.push({ x: player.x, y: player.y, r: 15, maxR: radius, color: currentPlanePalette().primary, alpha: 0.95 });
  enemyBullets = [];
  const burstDmg = getEffectivePlayerDmg() * 3.8 * (fx.novaDmgMult || 1);
  const doBlast = (dmg, rad) => constAoe(player.x, player.y, rad, dmg, currentPlanePalette().primary,
    { pull: !!fx.novaPull, slow: !!fx.novaSlow, burn: !!fx.novaBurn });
  doBlast(burstDmg, radius);
  if (fx.novaEcho > 0) doBlast(burstDmg * fx.novaEcho, radius * 0.85);
  if (fx.novaChain) {
    let chained = 0;
    for (let i = enemies.length - 1; i >= 0 && chained < 6; i--) {
      const e = enemies[i];
      if (!e || e.hp <= 0) continue;
      e.hp -= burstDmg * 0.35; chained++;
      shockwaves.push({ x: e.x, y: e.y, r: 4, maxR: 40, color: currentPlanePalette().light, alpha: 0.85 });
      if (e.hp <= 0) handleEnemyDeath(e, i);
    }
  }
  if (fx.novaHeal > 0) {
    player.hp = Math.min(player.maxHp, player.hp + fx.novaHeal);
    addFloatText(player.x, player.y - 30, "+" + fx.novaHeal + " HP", currentPlanePalette().light);
  }
  if (fx.novaShield > 0 && player.maxShield > 0) {
    player.shield = Math.min(player.maxShield, player.shield + fx.novaShield);
  }
  updateHUD();
}

function getEffectivePlayerDmg() {
  if (GodMode.oneHitKill) return 9999999;
  let m = GodMode.dmgMult * (player.overdriveBuffTick > 0 ? 1.8 : 1);
  const fx = player.fx || {};
  if (fx.shieldDmg > 1 && player.shield > 0) m *= fx.shieldDmg;
  if (player.afterWarpTick > 0 && fx.afterWarpDmg > 1) m *= fx.afterWarpDmg;
  return player.dmg * m;
}

// Constellation AoE helper (warp bomb / crit boom / periodic / nova echo).
function constAoe(x, y, radius, dmg, color, opts = {}) {
  shockwaves.push({ x, y, r: 10, maxR: radius, color: color || currentPlanePalette().primary, alpha: 0.85 });
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e || e.hp <= 0) continue;
    const dist = Math.hypot(e.x - x, e.y - y);
    if (dist > radius + e.r) continue;
    if (opts.pull && dist > 10) {
      const a = Math.atan2(y - e.y, x - e.x);
      e.x = clampToMap(e.x + Math.cos(a) * Math.min(120, dist * 0.6), e.r);
      e.y = clampToMap(e.y + Math.sin(a) * Math.min(120, dist * 0.6), e.r);
    }
    if (opts.slow) e.slowUntil = performance.now() + 2500;
    if (opts.burn) { e.burnTick = 180; e.burnDmg = Math.max(e.burnDmg || 0, dmg * 0.08); }
    e.hp -= dmg;
    addParticles(e.x, e.y, color || currentPlanePalette().primary, 3);
    if (e.hp <= 0) handleEnemyDeath(e, i);
  }
}

function spawnEnemy(forceBoss = false) {
  if (enemies.length >= 140) return; // entity cap
  // Rejection sampling: clamping a spawn near a wall used to drop
  // enemies ~28px from the player for instant contact damage.
  let x = player.x, y = player.y;
  for (let tries = 0; tries < 12; tries++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 650 + Math.random() * 300;
    x = clampToMap(player.x + Math.cos(ang) * dist, 36);
    y = clampToMap(player.y + Math.sin(ang) * dist, 36);
    if (Math.hypot(x - player.x, y - player.y) >= 450) break;
    if (tries === 11) { // fallback: opposite side of the map
      x = clampToMap(MAP_SIZE - player.x, 36);
      y = clampToMap(MAP_SIZE - player.y, 36);
    }
  }

  if (forceBoss) {
    const hp = 700 + wave * 300;
    enemies.push({ x, y, r: 36, hp, maxHp: hp, speed: 1.15, color: "#ff0055", type: "BOSS", xpVal: 50, shootTick: 0, stunTick: 0, angle: 0 });
    return;
  }

  const roll = Math.random();
  let type = "CHASER", r = 14, hp = 30 + wave * 15,
      speed = 1.7 + Math.min(wave * 0.08, 1.8), color = "#ff0055", xpVal = 3;

  if (wave >= 2 && roll < 0.24) { type = "SPEEDER"; r = 11; hp = 18 + wave * 9; speed = 3.1 + Math.min(wave * 0.1, 2.0); color = "#ffee00"; xpVal = 4; }
  else if (wave >= 3 && roll >= 0.24 && roll < 0.4) { type = "SPLITTER"; r = 16; hp = 42 + wave * 16; speed = 1.55; color = "#00ff9d"; xpVal = 5; }
  else if (wave >= 4 && roll >= 0.4 && roll < 0.54) { type = "SNIPER"; r = 14; hp = 32 + wave * 13; speed = 1.35; color = "#00f3ff"; xpVal = 6; }
  else if (wave >= 3 && roll > 0.84) { type = "TANK"; r = 24; hp = 100 + wave * 48; speed = 1.05; color = "#b829ff"; xpVal = 10; }

  enemies.push({ x, y, r, hp, maxHp: hp, speed, color, type, xpVal, shootTick: Math.floor(Math.random() * 60), stunTick: 0, angle: 0 });
}

function addParticles(x, y, color, count = 6) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const tier = typeof window !== "undefined" ? (window.__neonVfxTier || 0) : 0;
  const cap = [180, 130, 80, 45][tier] || 180;
  count = Math.max(count > 0 ? 1 : 0, Math.round(count * [1, 0.7, 0.45, 0.25][tier]));
  if (particles.length > cap) particles.splice(0, particles.length - cap);
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 1 + Math.random() * 4.5;
    particles.push({
      x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
      life: 1, decay: 0.035 + Math.random() * 0.025, color, size: 2.4 + Math.random() * 3.2
    });
  }
  if (particles.length > cap) particles.splice(0, particles.length - cap);
}

// --- Combat VFX spawners (visual only; never affect hitbox/dmg) ---
function pushTrailSeg(x1, y1, x2, y2, color, width = 2) {
  trailSegs.push({ x1, y1, x2, y2, color: color || currentPlanePalette().primary, width, life: 1, decay: 0.1 });
  const cap = [24, 16, 8, 0][window.__neonVfxTier || 0];
  if (trailSegs.length > cap) trailSegs.splice(0, trailSegs.length - cap);
}
function pushMuzzleFlash(x, y, angle, color, scale = 1) {
  muzzleFlashes.push({ x, y, angle, color: color || currentPlanePalette().primary, scale, life: 1, decay: 0.22 });
  const cap = [8, 6, 3, 0][window.__neonVfxTier || 0];
  if (muzzleFlashes.length > cap) muzzleFlashes.splice(0, muzzleFlashes.length - cap);
}
// Leech motes arc from the kill point to the player; the +HP float is
// aggregated and throttled to ~1/sec so vamp builds don't spam text.
function spawnVampMotes(x, y, healed) {
  if (!player || !(healed > 0)) return;
  const n = Math.min([5,4,3,2][window.__neonVfxTier || 0], 2 + Math.ceil(healed));
  for (let i = 0; i < n; i++) {
    vampMotes.push({
      sx: x + (Math.random() - 0.5) * 18, sy: y + (Math.random() - 0.5) * 18,
      t: 0, dur: 24 + Math.random() * 14, bend: (Math.random() - 0.5) * 90,
      color: currentPlanePalette().primary, size: 2.4 + Math.random() * 1.8
    });
  }
  if (vampMotes.length > 16) vampMotes.splice(0, vampMotes.length - 16);
  player._vampFloatAcc = (player._vampFloatAcc || 0) + healed;
  if ((player._vampFloatTick || 0) <= 0) {
    addFloatText(player.x, player.y - 30, "+" + Math.round(player._vampFloatAcc) + " HP", currentPlanePalette().light);
    player._vampFloatAcc = 0;
    player._vampFloatTick = 60;
  }
}

function addFloatText(x, y, txt, color = "#fff") {
  const cap = [24, 18, 10, 6][window.__neonVfxTier || 0];
  while (floatTexts.length >= cap) floatTexts.shift();
  floatTexts.push({ x, y, txt: String(txt), color, life: 1, vy: -0.9 });
}
let _critTextAt = 0, _critAgg = 0, _critFloat = null;
function addCritText(x, y) {
  const now = performance.now();
  const tier = window.__neonVfxTier || 0;
  if (now - _critTextAt < (tier >= 2 ? 700 : 420) && _critFloat && floatTexts.includes(_critFloat)) {
    _critAgg++;
    _critFloat.txt = `CRIT ×${_critAgg}`;
    _critFloat.x = x; _critFloat.y = y - 12; _critFloat.life = 1;
    return;
  }
  _critTextAt = now; _critAgg = 1;
  addFloatText(x, y - 12, "CRIT!", currentPlanePalette().light);
  _critFloat = floatTexts[floatTexts.length - 1];
}

function autoPickWanted() {
  return !!SaveSys.data?.settings?.autoPickUpgrade ||
    (typeof AfkSys !== "undefined" && !!AfkSys.autoBattle);
}
function syncLevelUpAutoToggle() {
  const el = document.getElementById("levelup-auto-toggle");
  if (!el) return;
  const on = !!SaveSys.data?.settings?.autoPickUpgrade;
  el.dataset.checked = on ? "1" : "";
  el.setAttribute("aria-checked", on ? "true" : "false");
}
window.syncLevelUpAutoToggle = syncLevelUpAutoToggle;
function eligibleUpgradePool() {
  // Rapid Fire drops out once fireDelay is at/near its floor, so
  // neither manual nor auto pick can waste a level on it.
  return RUN_UPGRADES.filter(u =>
    !(u.id === "Attack_spd" && player.fireDelay <= 4.01));
}
function rollThreeUpgrades() {
  const pool = eligibleUpgradePool();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}
// Auto strategy: survive first (Nano Leech under 45% HP), otherwise
// core DPS in a fixed sensible order among the rolled three.
function pickAutoUpgrade(choices) {
  if (!choices.length) return null;
  const byId = id => choices.find(u => u.id === id);
  if (player.hp < player.maxHp * 0.45 && byId("vamp")) return byId("vamp");
  for (const id of ["multishot", "pierce", "ricochet", "Attack_spd",
                    "orbital", "drone", "tesla", "missile", "vamp"]) {
    if (byId(id)) return byId(id);
  }
  return choices[0];
}
function applyUpgradeCore(u) {
  const pal = currentPlanePalette();
  const accent = pal.primary;
  try {
    u.apply(player);
  } catch (err) {
    if (typeof console !== "undefined") console.warn("upgrade apply failed", err);
  }
  if (!player.upgradeCounts) player.upgradeCounts = {};
  player.upgradeCounts[u.id] = (player.upgradeCounts[u.id] || 0) + 1;
  const isEn = SaveSys.data.lang === "en";
  const title = (isEn ? u.en : u.zh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
  shockwaves.push({ x: player.x, y: player.y, r: 8, maxR: 96, color: accent, alpha: 0.95 });
  addParticles(player.x, player.y, pal.light, 7);
  addFloatText(player.x, player.y - 34,
    `${title} Lv.${player.upgradeCounts[u.id]}`, pal.light);
  return title;
}
// Resolve every pending level-up without the modal (setting ON, or
// AFK so the run never sits stuck on the pick-3 screen). Safe to
// call with the modal already open: first pick uses the shown three.
function autoResolveLevelUp() {
  if (!player || !(player.pendingUpgrades > 0) || !autoPickWanted()) return false;
  if (state !== "PLAY" && state !== "LEVEL_UP") return false;
  if (choosingUpgrade) { setTimeout(autoResolveLevelUp, 200); return true; }
  const picked = [];
  for (let guard = 0; player.pendingUpgrades > 0 && guard < 100; guard++) {
    const choices = currentChoices.length ? currentChoices : rollThreeUpgrades();
    currentChoices = [];
    const u = pickAutoUpgrade(choices);
    if (!u) break;
    picked.push(applyUpgradeCore(u));
    player.pendingUpgrades--;
  }
  player.pendingUpgrades = Math.max(0, player.pendingUpgrades);
  document.getElementById("levelup-overlay")?.classList.add("hidden");
  if (state === "LEVEL_UP") { state = "PLAY"; syncBodyStateAttr(); }
  AudioSys.playPowerup();
  if (picked.length && typeof NeonUI !== "undefined" && NeonUI.toast) {
    NeonUI.toast(t("lvl_auto_picked") + picked.join(" + "), "gold");
  }
  updateHUD();
  return true;
}
window.autoResolveLevelUp = autoResolveLevelUp;

function triggerLevelUp() {
  if (state === "LEVEL_UP") return;
  syncLevelUpAutoToggle();
  if (autoPickWanted() && autoResolveLevelUp()) return; // no modal
  state = "LEVEL_UP";
  syncBodyStateAttr();
  resetJoystick();
  AudioSys.playPowerup();
  rollUpgradeChoices();
  document.getElementById("levelup-overlay").classList.remove("hidden");
}

function rollUpgradeChoices() {
  const box = document.getElementById("upgrade-choices");
  if (!box || !player) return;
  box.innerHTML = "";
  const isEn = SaveSys.data.lang === "en";
  if (!player.upgradeCounts) player.upgradeCounts = {};
  currentChoices = rollThreeUpgrades();
  // Pending count badge above the cards (created once, reused).
  let pendingEl = document.getElementById("upgrade-pending-count");
  if (!pendingEl && box.parentElement) {
    pendingEl = document.createElement("div");
    pendingEl.id = "upgrade-pending-count";
    pendingEl.className = "upgrade-pending-count";
    box.parentElement.insertBefore(pendingEl, box);
  }
  if (pendingEl) {
    pendingEl.textContent = player.pendingUpgrades > 1
      ? (isEn ? `PENDING UPGRADES ×${player.pendingUpgrades}` : `待選升級 ×${player.pendingUpgrades}`)
      : "";
    pendingEl.classList.toggle("hidden", !(player.pendingUpgrades > 1));
  }
  const pal = currentPlanePalette();
  currentChoices.forEach((u, idx) => {
    const accent = pal.primary;
    const stack = player.upgradeCounts[u.id] || 0;
    const title = (isEn ? u.en : u.zh).replace(/^[^\p{L}\p{N}]+/u, "").trim();
    const card = document.createElement("button");
    card.type = "button";
    card.className = "card armory-card upgrade-card upgrade-card-in";
    card.dataset.upgradeId = u.id;
    card.style.setProperty("--card-accent", accent);
    card.style.animationDelay = (idx * 70) + "ms";
    card.innerHTML =
      `<span class="tag upgrade-stack-tag" style="border-color:${accent};">Lv.${stack} \u2192 ${stack + 1}</span>` +
      `<svg class="upgrade-icon" viewBox="0 0 24 24" fill="none" stroke="${pal.light}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${u.icon || ""}"/></svg>` +
      `<div class="upgrade-copy"><h3 class="shop-title">${title}</h3><p class="shop-desc" style="margin-left:0;">${isEn ? u.descEn : u.descZh}</p></div>` +
      `<div class="price" style="margin-left:0;color:${pal.light};">${t("upgrade_select")}</div>`;
    card.onclick = () => chooseUpgrade(u);
    box.appendChild(card);
  });
}

// Single entry point for picking a card — the overlay X button also
// routes here via chooseUpgrade(currentChoices[0]). Guarded against
// double-clicks, stale choices and click-through into a reroll.
function chooseUpgrade(u) {
  if (state !== "LEVEL_UP" || !player || !u) return false;
  if (choosingUpgrade) return false;
  if (performance.now() < upgradeLockoutUntil) return false;
  if (!currentChoices.includes(u)) return false;
  choosingUpgrade = true;
  currentChoices = [];
  document.querySelectorAll("#upgrade-choices .upgrade-card").forEach(card => {
    const picked = card.dataset.upgradeId === u.id;
    card.classList.toggle("selected", picked);
    card.disabled = true;
    if (!picked) card.classList.add("dimmed");
  });
  // Never soft-locks: applyUpgradeCore swallows apply() errors.
  applyUpgradeCore(u);
  setTimeout(() => {
    choosingUpgrade = false;
    // Click-through lockout: applies to the rerolled cards too.
    upgradeLockoutUntil = performance.now() + 300;
    finishLevelUpStep();
  }, 150);
  return true;
}
window.chooseUpgrade = chooseUpgrade;

function finishLevelUpStep() {
  if (state !== "LEVEL_UP" || !player) return;
  player.pendingUpgrades = Math.max(0, player.pendingUpgrades - 1);
  if (player.pendingUpgrades > 0 && autoPickWanted() && autoResolveLevelUp()) return;
  if (player.pendingUpgrades > 0) rollUpgradeChoices();
  else {
    currentChoices = [];
    document.getElementById("levelup-overlay")?.classList.add("hidden");
    state = "PLAY";
    syncBodyStateAttr();
  }
  updateHUD();
}

function updateHUD() {
  if (!player) return;
  const setT = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  const setW = (id, v) => { const e = document.getElementById(id); if (e) e.style.width = v; };

  setT("hp-text", `${Math.ceil(player.hp)}/${player.maxHp}`);
  setW("hp-bar", `${Math.max(0, (player.hp / player.maxHp) * 100)}%`);
  setT("shield-text", `${Math.ceil(player.shield)}/${player.maxShield}`);
  setW("shield-bar", player.maxShield > 0 ? `${Math.max(0, (player.shield / player.maxShield) * 100)}%` : "0%");
  setT("lvl-text", player.lvl);
  setW("xp-bar", `${Math.min(100, (player.xp / player.nextXp) * 100)}%`);
  setT("wave-text", wave);
  setT("score-text", score);
  setT("coin-text", runCoins);

  updateSkillCdOverlays();

  const activeBoss = enemies.find(e => e.type === "BOSS");
  const bossHud = document.getElementById("boss-hud");
  if (activeBoss) {
    bossHud.classList.remove("hidden");
    const bb = document.getElementById("boss-bar");
    if (bb) bb.style.width = `${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%`;
  } else if (bossHud) bossHud.classList.add("hidden");
}

function findNearestEnemy(x, y, maxDist = 9999, exclude = null) {
  let best = null, bestD = maxDist;
  for (const e of enemies) {
    if (e === exclude) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function collideObstacles(entity, r) {
  if (!obstacles || obstacles.length === 0) return;
  for (const o of obstacles) {
    const d = Math.hypot(entity.x - o.x, entity.y - o.y);
    const minD = r + o.r;
    if (d < minD && d > 0.01) {
      const a = Math.atan2(entity.y - o.y, entity.x - o.x);
      entity.x = o.x + Math.cos(a) * minD;
      entity.y = o.y + Math.sin(a) * minD;
    }
  }
}

function pointInObstacle(x, y) {
  for (const o of obstacles) {
    if (Math.hypot(x - o.x, y - o.y) < o.r) return true;
  }
  return false;
}

// Returns "parried" | "blocked" | "hit" | "dead" | "none".
function damagePlayer(amount) {
  if (!player || !Number.isFinite(amount) || amount <= 0) return "none";
  // Perfect parry first: it must trigger even while invincible/dashing.
  if (ParrySys.tryParry()) return "parried";
  if (GodMode.invincible) return "blocked";
  if (player.dashActive > 0) return "blocked";
  if (player.hurtCd > 0) return "blocked";
  player.hurtCd = 24;

  player.shieldRegenTick = 0;
  if (player.shield > 0) {
    const absorbed = Math.min(player.shield, amount);
    player.shield -= absorbed;
    amount -= absorbed;
  }
  if (amount > 0) {
    player.hp -= amount;
    screenShake = 7;
    AudioSys.playHit();
  }
  if (player.hp <= 0 && player.fx?.aegis && !player.aegisUsed) {
    player.aegisUsed = true;
    player.hp = Math.round(player.maxHp * 0.3);
    player.hurtCd = 90;
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 300, color: currentPlanePalette().light, alpha: 0.95 });
    addFloatText(player.x, player.y - 36, "⬢ AEGIS!", currentPlanePalette().light);
    AudioSys.playPowerup();
  }
  updateHUD();
  if (player.hp <= 0) { player.hp = 0; triggerGameOver(); return "dead"; }
  return "hit";
}

function triggerGameOver() {
  state = "GAMEOVER";
  syncBodyStateAttr();
  resetJoystick();
  bankUnbankedCoins();
  const isEn = SaveSys.data.lang === "en";
  const gs = document.getElementById("go-stats-text");
  if (gs) gs.textContent = isEn
    ? `Survived until Wave ${wave} (Score: ${score})`
    : `你在第 ${wave} 波撐了下來（分數：${score}）`;
  const gc = document.getElementById("go-coins");
  if (gc) gc.textContent = runCoins;
  document.getElementById("teleport-overlay")?.classList.add("hidden");
  document.getElementById("gameover-overlay")?.classList.remove("hidden");
}

function handleEnemyDeath(e, index) {
  const realIdx = enemies.indexOf(e);
  if (realIdx >= 0) enemies.splice(realIdx, 1);

  AudioSys.playExplosion();
  addParticles(e.x, e.y, e.color, e.type === "BOSS" ? 18 : 6);
  score += e.xpVal * 10;
  AchievementSys.unlock("first_blood");
  if (e.type === "BOSS") { AchievementSys.unlock("boss_slayer"); screenShake = 12; }

  const leechWant = (player.vampLvl > 0 ? player.vampLvl * 1.5 : 0) +
    (player.fx?.lifestealKill > 0 ? player.fx.lifestealKill : 0);
  if (leechWant > 0 && player.hp < player.maxHp) {
    const healed = Math.min(player.maxHp - player.hp, leechWant);
    if (healed > 0) {
      player.hp += healed;
      spawnVampMotes(e.x, e.y, healed);
    }
  }

  const greedMult = 1 + (SaveSys.data.greedLvl || 0) * 0.2;
  const coinDrop = Math.max(1, Math.round((e.type === "BOSS" ? 45 : 3) * greedMult * (player.fx?.coinMult || 1)));

  const gx = clampToMap(e.x, 8);
  const gy = clampToMap(e.y, 8);
  gems.push({ x: gx, y: gy, r: 5.5, type: "XP", val: e.xpVal });
  if (Math.random() < 0.58 || e.type === "BOSS") {
    gems.push({
      x: clampToMap(e.x + (Math.random() - 0.5) * 14, 8),
      y: clampToMap(e.y + (Math.random() - 0.5) * 14, 8),
      r: 6, type: "COIN", val: coinDrop
    });
  }
  if (e.type === "SPLITTER") {
    for (let k = 0; k < 2; k++) {
      enemies.push({
        x: clampToMap(e.x + (k === 0 ? -12 : 12), 9),
        y: clampToMap(e.y, 9),
        r: 9,
        hp: 15 + wave * 6, maxHp: 15 + wave * 6, speed: 2.5,
        color: "#00ff9d", type: "MINI", xpVal: 2, shootTick: 0, stunTick: 0, angle: 0
      });
    }
  }
}

function stepSimulation() {
  if (!player) return;
  if (typeof MP !== "undefined" && MP.active) return;
  // Entity caps (oldest recycled): late waves must not O(n^2) the frame.
  if (bullets.length > 400) bullets.splice(0, bullets.length - 400);
  if (enemyBullets.length > 300) enemyBullets.splice(0, enemyBullets.length - 300);
  if (gems.length > 300) gems.splice(0, gems.length - 300);
  if (enemies.length > 140) enemies.splice(0, enemies.length - 140);

  // slowmoTick is decremented once per frame in main.js gameLoop only.
  const ts = Number.isFinite(timeScale) ? Math.min(1, Math.max(0.1, timeScale)) : 1;

  let mx = 0, my = 0;
  if (keys["KeyW"] || keys["ArrowUp"]) my -= 1;
  if (keys["KeyS"] || keys["ArrowDown"]) my += 1;
  if (keys["KeyA"] || keys["ArrowLeft"]) mx -= 1;
  if (keys["KeyD"] || keys["ArrowRight"]) mx += 1;
  if (touchJoy.active) { mx = touchJoy.dx; my = touchJoy.dy; }

  if (mx === 0 && my === 0 && AfkSys.autoBattle) {
    let nearGem = null, minGD = 420;
    for (const g of gems) {
      const d = Math.hypot(g.x - player.x, g.y - player.y);
      if (d < minGD) { minGD = d; nearGem = g; }
    }
    const nearE = findNearestEnemy(player.x, player.y, 260);
    if (nearE && Math.hypot(nearE.x - player.x, nearE.y - player.y) < 160) {
      mx = player.x - nearE.x; my = player.y - nearE.y;
    } else if (nearGem) {
      mx = nearGem.x - player.x; my = nearGem.y - player.y;
    } else {
      mx = Math.cos(performance.now() * 0.001); my = Math.sin(performance.now() * 0.001);
    }
  }

  const len = Math.hypot(mx, my);
  if (len > 0) {
    const normX = mx / (len > 1 ? len : 1);
    const normY = my / (len > 1 ? len : 1);
    const spd = player.speed * (player.dashActive > 0 ? 2.6 : 1); // god speed = sim rate (main.js), not player-only
    player.x = clampToMap(player.x + normX * spd, player.r);
    player.y = clampToMap(player.y + normY * spd, player.r);
    player.lastDirX = normX; player.lastDirY = normY;
    collideObstacles(player, player.r);
  }

  player.x = clampToMap(player.x, player.r);
  player.y = clampToMap(player.y, player.r);

  if (player.dashActive > 0) {
    player.dashActive--;
    if (player.dashActive % 2 === 0) afterimages.push({ x: player.x, y: player.y, angle: player.angle, alpha: 0.65 });
  }
  if (player.dashCd > 0) player.dashCd--;
  if (player.hurtCd > 0) player.hurtCd--;
  if (player.burstCd > 0) player.burstCd--;
  if (player.overdriveBuffTick > 0) player.overdriveBuffTick--;
  if (player.afterWarpTick > 0) player.afterWarpTick--;
  if (player._heat > 0) player._heat = Math.max(0, player._heat - 0.008);
  if (player._vampFloatTick > 0) {
    player._vampFloatTick--;
    if (player._vampFloatTick <= 0 && player._vampFloatAcc > 0) {
      addFloatText(player.x, player.y - 30,
        "+" + Math.round(player._vampFloatAcc) + " HP", currentPlanePalette().light);
      player._vampFloatAcc = 0;
    }
  }
  const cfx = player.fx || {};
  if (cfx.regen > 0 && player.hp > 0 && player.hp < player.maxHp) {
    player.hp = Math.min(player.maxHp, player.hp + cfx.regen / 60);
  }
  if (cfx.periodic) {
    player.constTick = (player.constTick || 0) + 1;
    if (cfx.periodic === "gold" && player.constTick >= 300) {
      player.constTick = 0;
      const tgt = findNearestEnemy(player.x, player.y, 900);
      if (tgt) for (let m = 0; m < 3; m++) {
        const a = Math.atan2(tgt.y - player.y, tgt.x - player.x) + (m - 1) * 0.3;
        const pidn = planeBulletIdentity(player.skinId);
        bullets.push(BulletSys.init({ x: player.x, y: player.y, vx: Math.cos(a) * 12, vy: Math.sin(a) * 12,
          baseAngle: a, speed: 12, r: 5, visualR: bulletVisualR(pidn, "periodic"),
          dmg: getEffectivePlayerDmg() * 1.2, dmgMult: pidn.dmg * (player.dmg / 22),
          pierce: 1, ricochet: 0, color: currentPlanePalette().light, homing: 0.09, kind: "periodic",
          team: "player", ownerId: "player", skinId: player.skinId },
          { identity: pidn, straight: true }));
      }
    }
    if (cfx.periodic === "void" && player.constTick >= 360) {
      player.constTick = 0;
      const tgt = findNearestEnemy(player.x, player.y, 700);
      const bx = tgt ? tgt.x : player.x, by = tgt ? tgt.y : player.y;
      addFloatText(bx, by - 40, "⬢ EVENT HORIZON", currentPlanePalette().light);
      constAoe(bx, by, 320, getEffectivePlayerDmg() * 1.6, currentPlanePalette().primary, { pull: true, slow: true });
    }
  }

  if (player.maxShield > 0 && player.shield < player.maxShield) {
    player.shieldRegenTick++;
    if (player.shieldRegenTick > 150 / (player.fx?.shieldRegenMult || 1)) {
      player.shield = Math.min(player.maxShield, player.shield + 0.15 * (player.fx?.shieldRegenMult || 1));
      updateHUD();
    }
  }

  const target = findNearestEnemy(player.x, player.y, 680);
  // Manual aim/fire. Only AFK autoBattle auto-aims and auto-fires.
  let firing = false;
  if (AfkSys.autoBattle) {
    if (target) { player.angle = Math.atan2(target.y - player.y, target.x - player.x); firing = true; }
    else if (len > 0) player.angle = Math.atan2(player.lastDirY, player.lastDirX);
  } else if (manualFire.touchId !== null) {
    if (Math.hypot(manualFire.dx, manualFire.dy) > 0.25) player.angle = Math.atan2(manualFire.dy, manualFire.dx);
    firing = true;
  } else if (keys["KeyF"] || keys["KeyK"]) {
    player.angle = Math.atan2(player.lastDirY, player.lastDirX);
    firing = true;
  } else if (mouseScreenPos.active) {
    const wp = screenToWorld(mouseScreenPos.x, mouseScreenPos.y);
    player.angle = Math.atan2(wp.y - player.y, wp.x - player.x);
    firing = manualFire.mouse;
  } else if (len > 0) {
    player.angle = Math.atan2(player.lastDirY, player.lastDirX);
  }

  const effDelay = player.overdriveBuffTick > 0 ? player.fireDelay * 0.55 : player.fireDelay;
  if (!firing) player.fireTick = Math.min(player.fireTick + 1, effDelay);
  else player.fireTick++;
  if (firing && player.fireTick >= effDelay) {
    player.fireTick = 0;
    AudioSys.playShoot();
    if (player.multishot >= 3 && (window.__neonVfxTier || 0) <= 1)
      screenShake = Math.max(screenShake, 1.4);
    const idn = planeBulletIdentity(player.skinId);
    const count = player.multishot;
    const spread = 0.14;
    const baseAng = player.angle - ((count - 1) * spread) / 2;
    player.shotCount = (player.shotCount || 0) + 1;
    const forceCrit = !!(player.fx?.critEvery5 && player.shotCount % 5 === 0);
    // Rapid Fire heat: sustained fire with Attack_spd stacks heats
    // the barrels (visual tint only, decays in stepSimulation).
    const spdStacks = player.upgradeCounts?.Attack_spd || 0;
    if (spdStacks > 0) player._heat = Math.min(1, (player._heat || 0) + 0.07 + spdStacks * 0.03);
    for (let i = 0; i < count; i++) {
      const a = baseAng + i * spread;
      const mxp = player.x + Math.cos(a) * 16, myp = player.y + Math.sin(a) * 16;
      player._bulletSeq = (player._bulletSeq || 0) + 1;
      bullets.push(BulletSys.init({
        x: mxp, y: myp,
        vx: Math.cos(a) * 11 * idn.speed, vy: Math.sin(a) * 11 * idn.speed,
        baseAngle: a, speed: 11 * idn.speed,
        r: 5, visualR: bulletVisualR(idn, "main"),
        dmg: getEffectivePlayerDmg() * idn.dmg, dmgMult: idn.dmg * (player.dmg / 22),
        pierce: player.pierce, ricochet: player.ricochet,
        pierce0: player.pierce, ricochet0: player.ricochet,
        kind: "main", heat: player._heat || 0,
        color: player.skinColor || "#00f3ff",
        team: "player", ownerId: "player", skinId: player.skinId,
        homing: player.fx?.homing || 0, forceCrit
      }, { identity: idn, seq: player._bulletSeq }));
      if (i === Math.floor(count / 2)) pushMuzzleFlash(mxp, myp, a, player.skinColor || "#00f3ff", count > 1 ? 1.35 : 1.1);
    }
  }

  const effDmg = getEffectivePlayerDmg();
  if (player.orbitals > 0) {
    player.orbitalAngle += 0.065;
    if (!Array.isArray(player._orbitalSparkCd)) player._orbitalSparkCd = [];
    for (let i = 0; i < player.orbitals; i++) {
      const ang = player.orbitalAngle + (i * Math.PI * 2) / player.orbitals;
      const ox = player.x + Math.cos(ang) * 62, oy = player.y + Math.sin(ang) * 62;
      if (player._orbitalSparkCd[i] > 0) player._orbitalSparkCd[i]--;
      for (const e of enemies) {
        if (Math.hypot(e.x - ox, e.y - oy) < e.r + 12) {
          e.hp -= effDmg * 0.22;
          if (!(player._orbitalSparkCd[i] > 0)) {
            player._orbitalSparkCd[i] = 10; // spark throttle per blade
            if (i < 8) addParticles(ox, oy, currentPlanePalette().light, 1);
          }
        }
      }
    }
  }

  if (player.droneLvl > 0) {
    player.droneAngle += 0.05;
    player.droneTick++;
    if (player.droneTick > 25 && target && (AfkSys.autoBattle || firing)) {
      player.droneTick = 0;
      const droneCount = Math.min(4, player.droneLvl); // C4 = really 2 drones
      for (let dn = 0; dn < droneCount; dn++) {
        const da = player.droneAngle + (dn * Math.PI * 2) / droneCount;
        const dx = player.x + Math.cos(da) * 45;
        const dy = player.y + Math.sin(da) * 45;
        const ang = Math.atan2(target.y - dy, target.x - dx);
        const didn = planeBulletIdentity(player.skinId);
        bullets.push(BulletSys.init({
          x: dx, y: dy, vx: Math.cos(ang) * 12, vy: Math.sin(ang) * 12,
          baseAngle: ang, speed: 12, r: 5, visualR: bulletVisualR(didn, "drone"),
          dmg: effDmg * 0.4, dmgMult: didn.dmg * (player.dmg / 22),
          pierce: 1, ricochet: 0, pierce0: 1, ricochet0: 0,
          kind: "drone", heat: 0, ttl: 100,
          color: currentPlanePalette().primary,
          team: "player", ownerId: "player", skinId: player.skinId
        }, { identity: didn, straight: true }));
        pushMuzzleFlash(dx, dy, ang, currentPlanePalette().light, 0.6);
      }
    }
  }

  // Bullet phase order: move -> obstacle -> cancel -> hit.
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    if (b.homing > 0) {
      const tgt = findNearestEnemy(b.x, b.y, 620);
      if (tgt) {
        const want = Math.atan2(tgt.y - b.y, tgt.x - b.x);
        let diff = want - b.baseAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        // Homing re-aims the anchor, keeps forward speed + traj age.
        BulletSys.reanchor(b,
          b.baseAngle + Math.max(-b.homing, Math.min(b.homing, diff)), false);
      }
    }
    BulletSys.step(b);
    if (b.kind === "missile" && b.tick % 4 === 0 && (window.__neonVfxTier || 0) < 2 && particles.length < 120) {
      particles.push({
        x: b.x - b.vx * 0.6, y: b.y - b.vy * 0.6,
        vx: -b.vx * 0.04 + (Math.random() - 0.5) * 0.6,
        vy: -b.vy * 0.04 + (Math.random() - 0.5) * 0.6,
        life: 0.65, decay: 0.06, color: currentPlanePalette().faint, size: 3 + Math.random() * 2
      });
    }
    if (b.age > (b.ttl || 360) || pointInObstacle(b.x, b.y) ||
        b.x < 0 || b.x > MAP_SIZE || b.y < 0 || b.y > MAP_SIZE) {
      bullets.splice(i, 1);
    }
  }
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    const b = enemyBullets[i];
    BulletSys.step(b, ts);
    if (b.age > (b.ttl || 420) || pointInObstacle(b.x, b.y) ||
        b.x < 0 || b.x > MAP_SIZE || b.y < 0 || b.y > MAP_SIZE) {
      enemyBullets.splice(i, 1);
    }
  }
  {
    let clashFx = 0;
    BulletSys.cancel(bullets, enemyBullets, (x, y) => {
      if (++clashFx > 10) return;
      shockwaves.push({ x, y, r: 3, maxR: 38, color: currentPlanePalette().light, alpha: 0.95 });
      addParticles(x, y, currentPlanePalette().primary, 5);
      addParticles(x, y, "#ff0055", 3);
    });
    if (clashFx) {
      bullets = bullets.filter(b => !b._cancelDead);
      enemyBullets = enemyBullets.filter(b => !b._cancelDead);
    }
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    let hit = false;
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (!e || e.hp <= 0) continue;
      if (b._hitSet && b._hitSet.has(e)) continue;
      if (Math.hypot(b.x - e.x, b.y - e.y) < b.r + e.r) {
        (b._hitSet || (b._hitSet = new Set())).add(e);
        const isCrit = b.forceCrit || Math.random() < player.critChance;
        let finalDmg = isCrit ? b.dmg * player.critMult : b.dmg;
        if (player.fx?.execute && e.maxHp && e.hp < e.maxHp * 0.3) finalDmg *= 1.5;
        e.hp -= finalDmg;
        hit = true;
        addParticles(b.x, b.y, b.color, 7);
        if (isCrit) addCritText(b.x, b.y);
        if (player.fx?.slowOnHit) e.slowUntil = performance.now() + 1600;
        if (player.fx?.lifestealHit > 0) {
          player.hp = Math.min(player.maxHp, player.hp + finalDmg * player.fx.lifestealHit);
        }
        if (isCrit && player.fx?.critBoom > 0) {
          const boomX = e.x, boomY = e.y;
          if (e.hp <= 0) handleEnemyDeath(e, j);
          constAoe(boomX, boomY, 130, getEffectivePlayerDmg() * (player.fx.critBoom / 40), currentPlanePalette().primary);
        } else if (e.hp <= 0) handleEnemyDeath(e, j);
        if (player.fx?.chainChance > 0 && Math.random() < player.fx.chainChance) {
          const nextC = findNearestEnemy(e.x, e.y, 320, e);
          if (nextC) {
            nextC.hp -= finalDmg * 0.55;
            shockwaves.push({ x: nextC.x, y: nextC.y, r: 4, maxR: 40, color: currentPlanePalette().light, alpha: 0.85 });
            addFloatText(nextC.x, nextC.y - 12, "⚡CHAIN", currentPlanePalette().light);
            if (nextC.hp <= 0) handleEnemyDeath(nextC, enemies.indexOf(nextC));
          }
        }
        if (player.fx?.splitChance > 0 && !b._splitGen && Math.random() < player.fx.splitChance) {
          [-0.45, 0.45].forEach(off => {
            const sa = b.baseAngle + off;
            const sidn = planeBulletIdentity(player.skinId);
            bullets.push(BulletSys.init({ x: b.x, y: b.y, vx: Math.cos(sa) * b.speed, vy: Math.sin(sa) * b.speed,
              baseAngle: sa, speed: b.speed, r: 5, visualR: bulletVisualR(sidn, "split"),
              dmg: b.dmg * 0.55, dmgMult: b.dmgMult,
              pierce: 1, ricochet: 0, color: currentPlanePalette().light, kind: "split",
              team: "player", ownerId: "player", skinId: player.skinId,
              homing: b.homing || 0, _splitGen: 1 }, { identity: sidn, straight: true }));
          });
        }

        if ((b.pierce0 || 0) > 1) {
          // Pierce cross/shards at the puncture point.
          const pa = b.baseAngle || 0, px = Math.cos(pa), py = Math.sin(pa);
          pushTrailSeg(b.x - px * 14, b.y - py * 14, b.x + px * 14, b.y + py * 14, currentPlanePalette().light, 2.2);
          pushTrailSeg(b.x + py * 10, b.y - px * 10, b.x - py * 10, b.y + px * 10, currentPlanePalette().light, 1.6);
          addParticles(b.x, b.y, currentPlanePalette().light, 3);
        }
        if (b.ricochet > 0) {
          b.ricochet--;
          const nextE = findNearestEnemy(b.x, b.y, 300, e);
          if (nextE) {
            const a = Math.atan2(nextE.y - b.y, nextE.x - b.x);
            // Bounce node + trail from the old heading into the new one.
            pushTrailSeg(b.x - b.vx * 2, b.y - b.vy * 2, b.x, b.y, currentPlanePalette().light, 2.4);
            pushTrailSeg(b.x, b.y, b.x + Math.cos(a) * 30, b.y + Math.sin(a) * 30, currentPlanePalette().light, 2.4);
            shockwaves.push({ x: b.x, y: b.y, r: 3, maxR: 26, color: currentPlanePalette().light, alpha: 0.9 });
            addParticles(b.x, b.y, currentPlanePalette().light, 3);
            BulletSys.reanchor(b, a, true); // ricochet resets traj age/phase
          }
        } else b.pierce--;
        break;
      }
    }
    if (hit && b.pierce <= 0) { bullets.splice(i, 1); continue; }
    if (b.x < 0 || b.x > MAP_SIZE || b.y < 0 || b.y > MAP_SIZE) bullets.splice(i, 1);
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e) continue;
    if (e.hp <= 0) { handleEnemyDeath(e, i); continue; }
    if (e.burnTick > 0) { e.burnTick--; e.hp -= e.burnDmg || 0.4; if (e.hp <= 0) { handleEnemyDeath(e, i); continue; } }
    let slowFactor = 1;
    if (e.slowUntil && performance.now() < e.slowUntil) slowFactor *= 0.55;
    if (player.fx?.slowAura > 0 && Math.hypot(player.x - e.x, player.y - e.y) < (player.fx.slowAuraR || 260)) {
      slowFactor *= (1 - player.fx.slowAura);
    }
    const a = Math.atan2(player.y - e.y, player.x - e.x);
    e.angle = a;
    e.x = clampToMap(e.x + Math.cos(a) * e.speed * ts * slowFactor, e.r);
    e.y = clampToMap(e.y + Math.sin(a) * e.speed * ts * slowFactor, e.r);
    collideObstacles(e, e.r);

    // Only ranged archetypes shoot; boss gets a 3-way spread.
    if (e.shootTick !== undefined && (e.type === "SNIPER" || e.type === "BOSS")) {
      e.shootTick += ts;
      const period = e.type === "BOSS" ? 140 : 110;
      if (e.shootTick > period && Math.hypot(player.x - e.x, player.y - e.y) < 560) {
        e.shootTick = 0;
        const sa = Math.atan2(player.y - e.y, player.x - e.x);
        const shots = e.type === "BOSS" ? [-0.28, 0, 0.28] : [0];
        shots.forEach(off => enemyBullets.push(BulletSys.init({
          x: e.x, y: e.y, vx: Math.cos(sa + off) * 4.5, vy: Math.sin(sa + off) * 4.5,
          baseAngle: sa + off, speed: 4.5, r: 5, visualR: 5, dmg: 8,
          kind: e.type === "BOSS" ? "boss" : "enemy",
          team: "enemy", ownerId: e, color: "#ff0055", ttl: 420, pierce: 1
        }, { straight: true, shape: "CIRCLE" })));
      }
    }

    if (e.contactCd > 0) e.contactCd--;
    if (Math.hypot(player.x - e.x, player.y - e.y) < e.r + player.r && !(e.contactCd > 0)) {
      e.contactCd = 45;
      const outcome = damagePlayer(e.type === "BOSS" ? 40 : 10);
      if (enemies.indexOf(e) < 0) continue;
      // Contact trade only when the hit actually landed.
      if (outcome === "hit" || outcome === "dead") {
        e.hp -= 50;
        if (e.hp <= 0) handleEnemyDeath(e, i);
      }
    }
  }

  if (state !== "PLAY") { updateHUD(); return; } // died mid-step: stop simulating
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    const b = enemyBullets[i];
    if (Math.hypot(player.x - b.x, player.y - b.y) < player.r + b.r) {
      damagePlayer(Number.isFinite(b.dmg) ? b.dmg : 8);
      if (enemyBullets[i] === b) enemyBullets.splice(i, 1);
      continue;
    }
    if (b.x < 0 || b.x > MAP_SIZE || b.y < 0 || b.y > MAP_SIZE) enemyBullets.splice(i, 1);
  }

  const magnetR = GodMode.globalMagnet ? 9999 : player.magnetRadius;
  for (let i = gems.length - 1; i >= 0; i--) {
    const g = gems[i];
    const d = Math.hypot(player.x - g.x, player.y - g.y);
    if (d < magnetR) {
      const a = Math.atan2(player.y - g.y, player.x - g.x);
      g.x = clampToMap(g.x + Math.cos(a) * 8, g.r);
      g.y = clampToMap(g.y + Math.sin(a) * 8, g.r);
      if (d < player.r + g.r) {
        if (g.type === "XP") {
          player.xp += g.val;
          if (!Number.isFinite(player.nextXp) || player.nextXp < 1) player.nextXp = 10;
          if (!Number.isFinite(player.xp) || player.xp < 0) player.xp = 0;
          for (let guard = 0; player.xp >= player.nextXp && guard < 100; guard++) {
            player.xp -= player.nextXp;
            player.lvl++;
            player.nextXp = Math.max(1, Math.floor(player.nextXp * 1.5));
            player.pendingUpgrades++;
          }
          if (player.pendingUpgrades > 0 && state === "PLAY") triggerLevelUp();
        } else {
          runCoins += g.val;
          if (runCoins >= 3000) AchievementSys.unlock("rich_commander");
          AudioSys.playCoin();
        }
        gems.splice(i, 1);
      }
    }
  }

  waveTimer += ts;
  if (waveTimer > 600) {
    wave++;
    waveTimer = 0;
    if (wave >= 5) AchievementSys.unlock("wave_5");
    if (wave >= 10) AchievementSys.unlock("wave_10");
    if (wave % 5 === 0) spawnEnemy(true);
  }
  spawnTimer += ts;
  const spawnRate = Math.max(20, 100 - wave * 5) / (GodMode.spawnMult || 1);
  if (spawnTimer > spawnRate) { spawnTimer = 0; spawnEnemy(); }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
  if (shockwaves.length > 24) shockwaves.splice(0, shockwaves.length - 24);
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const s = shockwaves[i];
    const maxR = Number.isFinite(s.maxR) ? s.maxR : s.r + 60;
    s.r += Math.max(1.5, (maxR - s.r) * 0.2); // approach maxR, never past it
    if (s.r > maxR) s.r = maxR;
    s.alpha -= 0.05;
    if (s.alpha <= 0 || (s.r >= maxR - 0.5 && s.alpha < 0.35)) shockwaves.splice(i, 1);
  }
  if (lightningBolts.length > 16) lightningBolts.splice(0, lightningBolts.length - 16);
  for (let i = lightningBolts.length - 1; i >= 0; i--) {
    lightningBolts[i].life = (lightningBolts[i].life || 0) - 1;
    if (lightningBolts[i].life <= 0) lightningBolts.splice(i, 1);
  }
  if (trailSegs.length > 32) trailSegs.splice(0, trailSegs.length - 32);
  for (let i = trailSegs.length - 1; i >= 0; i--) {
    trailSegs[i].life -= trailSegs[i].decay || 0.07;
    if (trailSegs[i].life <= 0) trailSegs.splice(i, 1);
  }
  if (vampMotes.length > 16) vampMotes.splice(0, vampMotes.length - 16);
  for (let i = vampMotes.length - 1; i >= 0; i--) {
    vampMotes[i].t++;
    if (vampMotes[i].t >= vampMotes[i].dur) vampMotes.splice(i, 1);
  }
  if (muzzleFlashes.length > 6) muzzleFlashes.splice(0, muzzleFlashes.length - 6);
  for (let i = muzzleFlashes.length - 1; i >= 0; i--) {
    muzzleFlashes[i].life -= muzzleFlashes[i].decay || 0.24;
    if (muzzleFlashes[i].life <= 0) muzzleFlashes.splice(i, 1);
  }
  for (let i = floatTexts.length - 1; i >= 0; i--) {
    const f = floatTexts[i];
    f.y += f.vy; f.life -= 0.02;
    if (f.life <= 0) floatTexts.splice(i, 1);
  }
  if (afterimages.length > 16) afterimages.splice(0, afterimages.length - 16);
  for (let i = afterimages.length - 1; i >= 0; i--) {
    afterimages[i].alpha -= 0.05;
    if (afterimages[i].alpha <= 0) afterimages.splice(i, 1);
  }

  updateHUD();
}
