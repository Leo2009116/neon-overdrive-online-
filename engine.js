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

let selectedBuildingType = null;
let buildCoins = 100;
let buildingsBuiltThisRun = 0;
let buildings = [];
let currentChoices = [];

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
// Build mode is promo-only: hidden in normal play AND in god panel without promo.
function isBuildUnlocked() {
  return typeof GodMode !== "undefined" && GodMode.isPromoActive();
}
function syncBuildModeVisibility() {
  const unlocked = isBuildUnlocked();
  const inRun = ["PLAY", "PAUSE", "LEVEL_UP"].includes(state);
  const wrap = document.getElementById("build-fab-wrap");
  if (wrap) wrap.classList.toggle("hidden", !(unlocked && inRun));
  document.querySelectorAll(".build-god-row").forEach(el => el.classList.toggle("hidden", !unlocked));
  const help2 = document.querySelector('[data-i18n="help_2"]');
  if (help2) help2.classList.toggle("hidden", !unlocked);
  if (unlocked && typeof buildRadial === "function") buildRadial();
  if (!unlocked) {
    selectedBuildingType = null;
    document.querySelectorAll(".radial-slot").forEach(slot => slot.classList.remove("selected"));
    const radial = document.getElementById("build-radial");
    if (radial) { radial.classList.add("hidden"); radial.classList.remove("open"); }
    if (typeof radialOpen !== "undefined") radialOpen = false;
  }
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
  const hudEls = document.querySelectorAll("#hud .hud-group, #active-skills-hud, #god-panel, #god-penalty-banner, #build-fab-wrap, #build-radial, #mp-hud");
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
  if (e.code === "Escape" && selectedBuildingType) selectBuildSlot(selectedBuildingType);

  const mapKey = { Digit1: "TURRET", Digit2: "TESLA", Digit3: "HEAL", Digit4: "MINER", Digit5: "WALL", Digit6: "VORTEX" };
  if (mapKey[e.code] && isBuildUnlocked()) selectBuildSlot(mapKey[e.code]);
});
window.addEventListener("keyup", e => { keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; resetManualFire(); resetJoystick(); });

canvas.addEventListener("contextmenu", e => {
  e.preventDefault();
  if (typeof MP !== "undefined" && MP.active) return;
  if (selectedBuildingType) selectBuildSlot(selectedBuildingType);
});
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
  if (e.button === 2) { if (selectedBuildingType) selectBuildSlot(selectedBuildingType); return; }
  if (e.button !== 0) return;
  if (isPointInsideHud(e.clientX, e.clientY)) return;
  AudioSys.init();
  const wPos = screenToWorld(e.clientX, e.clientY);
  mouseWorldPos.x = clampToMap(wPos.x, 24);
  mouseWorldPos.y = clampToMap(wPos.y, 24);
  mouseWorldPos.active = true;
  if (selectedBuildingType && player && isBuildUnlocked()) {
    tryBuildAt(wPos.x, wPos.y);
    return;
  }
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
    if (selectedBuildingType && player && isBuildUnlocked()) {
      e.preventDefault();
      const wPos = screenToWorld(tTouch.clientX, tTouch.clientY);
      tryBuildAt(wPos.x, wPos.y);
      return;
    }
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

function updateBuildCoinsUI() {
  const el = document.getElementById("build-coins-txt");
  if (el) el.textContent = buildCoins;
}

function selectBuildSlot(type) {
  if (!isBuildUnlocked()) { selectedBuildingType = null; syncBuildModeVisibility(); return false; }
  selectedBuildingType = selectedBuildingType === type ? null : type;
  document.querySelectorAll(".radial-slot").forEach(slot => {
    slot.classList.toggle("selected", slot.getAttribute("data-build") === selectedBuildingType);
  });
}

function tryBuildAt(worldX, worldY) {
  if (!isBuildUnlocked()) { selectedBuildingType = null; syncBuildModeVisibility(); return false; }
  if (!selectedBuildingType || !player) return false;
  if (buildings.length >= 80) { AudioSys.playHit(); return false; } // entity cap
  if (buildings.some(b => Math.hypot(b.x - worldX, b.y - worldY) < 36)) {
    AudioSys.playHit(); return false; // no stacking on one spot
  }
  const cost = GodMode.infiniteBuildCoins ? 0 : (BUILD_COSTS[selectedBuildingType] || 25);
  if (buildCoins < cost && !GodMode.infiniteBuildCoins) {
    AudioSys.playHit();
    addFloatText(player.x, player.y - 25, (typeof t === "function" ? t("msg_build_coins") : "⚠️ Not enough build coins!"), "#ff0055");
    updateBuildCoinsUI();
    return;
  }
  if (!GodMode.infiniteBuildCoins) buildCoins -= cost;
  buildingsBuiltThisRun++;
  updateBuildCoinsUI();

  const bx = clampToMap(worldX, 36);
  const by = clampToMap(worldY, 36);
  const maxHp = selectedBuildingType === "WALL" ? 450 : 140;
  buildings.push({
    x: bx, y: by, type: selectedBuildingType,
    hp: maxHp, maxHp,
    r: selectedBuildingType === "WALL" ? 24 : 20,
    tick: 0, level: 1, aimAngle: -Math.PI / 2, recoil: 0, hitFlash: 0
  });
  AudioSys.playPowerup();
  addParticles(bx, by, getBuildingAccentColor(selectedBuildingType, SaveSys.data.diy.turretColor), 8);
  addFloatText(bx, by - 22, `+ ${selectedBuildingType}`, "#00ff9d");
  if (buildingsBuiltThisRun >= 10) AchievementSys.unlock("master_builder");
}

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

  addParticles(player.x, player.y, "#b829ff", 16);
  shockwaves.push({ x: player.x, y: player.y, r: 6, maxR: 130, color: "#b829ff", alpha: 0.9 });
  const wfx = player.fx || {};
  if (wfx.warpBomb > 0) constAoe(player.x, player.y, 190, getEffectivePlayerDmg() * (wfx.warpBomb / 30), "#b829ff", { pull: !!wfx.warpPull });
  if (wfx.warpHeal > 0) player.hp = Math.min(player.maxHp, player.hp + wfx.warpHeal);
  if (wfx.warpResetParry && typeof ParrySys !== "undefined") ParrySys.cd = 0;
  player.afterWarpTick = 120;

  player.x = tx; player.y = ty;
  player.dashCd = GodMode.zeroCooldown ? 0 : player.dashMaxCd;
  player.dashActive = 14;

  AudioSys.playDash();
  addParticles(tx, ty, "#00f3ff", 22);
  shockwaves.push({ x: tx, y: ty, r: 8, maxR: 170, color: "#00f3ff", alpha: 0.95 });
  addFloatText(tx, ty - 32, `X${i}Z${j} WARP`, "#00f3ff");
  return true;
}

function getSelectedSkinObj() {
  const unlocked = SaveSys.data.unlockedSkins || [];
  return HULL_SKINS.find(s => s.id === SaveSys.data.selectedSkin && unlocked.includes(s.id))
    || HULL_SKINS[0];
}

function initRun() {
  const d = SaveSys.data;
  const skin = getSelectedSkinObj();

  buildCoins = 150;
  buildingsBuiltThisRun = 0;
  buildings = [];
  obstacles = [];
  updateBuildCoinsUI();

  const consLvl = typeof ConstellationSys !== "undefined" ? ConstellationSys.levelOf(skin.id, d) : 0;
  const fx = typeof ConstellationSys !== "undefined" ? ConstellationSys.effects(skin.id, consLvl)
    : { dmgMult:1, speedMult:1, hpBonus:0, shieldBonus:0, critAdd:0, critMultAdd:0, fireDelayMult:1,
        pierceAdd:0, ricochetAdd:0, magnetAdd:0, droneAdd:0, novaCdMult:1, warpCdMult:1 };
  player = {
    x: MAP_SIZE / 2, y: MAP_SIZE / 2, r: 16, angle: -Math.PI / 2, lastDirX: 0, lastDirY: -1,
    skinColor: skin.color, skinId: skin.id, consLvl, fx,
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
    overdriveBuffTick: 0, magnetRadius: 150 + fx.magnetAdd, xp: 0, nextXp: 10, lvl: 1, pendingUpgrades: 0
  };

  bullets = []; enemyBullets = []; missiles = []; enemies = []; gems = [];
  supplyCrates = []; blackHoles = []; particles = []; floatTexts = [];
  shockwaves = []; lightningBolts = []; afterimages = [];
  score = 0; runCoins = 0; bankedCoins = 0; wave = 1; waveTimer = 0; spawnTimer = 0; crateTimer = 0;
  revivedThisRun = false; doubledThisRun = false; returnToPause = false; resumePlayOnClose = false;
  GodMode.usedThisRun = !!(GodMode.invincible || GodMode.oneHitKill || GodMode.zeroCooldown ||
    GodMode.globalMagnet || GodMode.infiniteCoins || GodMode.infiniteBuildCoins ||
    GodMode.gachaGuarantee || GodMode.speedMult > 1 || GodMode.spawnMult > 1 ||
    GodMode.luckMult > 1 || GodMode.dmgMult > 1);
  ParrySys.active = 0; ParrySys.cd = 0;
  slowmoTick = 0; slowmoUntil = 0; timeScale = 1;
  selectedBuildingType = null;
  resetJoystick();
  resetManualFire();
  if (typeof AfkSys !== "undefined" && AfkSys.autoBattle) AfkSys.setAutoBattle(false); // AFK never carries into a new run

  document.getElementById("hud")?.classList.remove("hidden");
  syncBuildModeVisibility();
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
  shockwaves.push({ x: player.x, y: player.y, r: 15, maxR: radius, color: "#ff007f", alpha: 1 });
  enemyBullets = [];
  const burstDmg = getEffectivePlayerDmg() * 3.8 * (fx.novaDmgMult || 1);
  const doBlast = (dmg, rad) => constAoe(player.x, player.y, rad, dmg, "#ff007f",
    { pull: !!fx.novaPull, slow: !!fx.novaSlow, burn: !!fx.novaBurn });
  doBlast(burstDmg, radius);
  if (fx.novaEcho > 0) doBlast(burstDmg * fx.novaEcho, radius * 0.85);
  if (fx.novaChain) {
    let chained = 0;
    for (let i = enemies.length - 1; i >= 0 && chained < 6; i--) {
      const e = enemies[i];
      if (!e || e.hp <= 0) continue;
      e.hp -= burstDmg * 0.35; chained++;
      shockwaves.push({ x: e.x, y: e.y, r: 4, maxR: 44, color: "#00f3ff", alpha: 0.9 });
      if (e.hp <= 0) handleEnemyDeath(e, i);
    }
  }
  if (fx.novaHeal > 0) {
    player.hp = Math.min(player.maxHp, player.hp + fx.novaHeal);
    addFloatText(player.x, player.y - 30, "+" + fx.novaHeal + " HP", "#00ff9d");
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
  shockwaves.push({ x, y, r: 10, maxR: radius, color: color || "#ffee00", alpha: 0.9 });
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
    addParticles(e.x, e.y, color || "#ffee00", 5);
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
  if (particles.length > 220) particles.splice(0, particles.length - 220);
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 1 + Math.random() * 4.5;
    particles.push({
      x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
      life: 1, decay: 0.035 + Math.random() * 0.025, color, size: 2 + Math.random() * 2.5
    });
  }
}

function addFloatText(x, y, txt, color = "#fff") {
  if (floatTexts.length > 40) floatTexts.shift();
  floatTexts.push({ x, y, txt: String(txt), color, life: 1, vy: -1.1 });
}

function triggerLevelUp() {
  if (state === "LEVEL_UP") return;
  state = "LEVEL_UP";
  syncBodyStateAttr();
  resetJoystick();
  AudioSys.playPowerup();
  rollUpgradeChoices();
  document.getElementById("levelup-overlay").classList.remove("hidden");
}

function rollUpgradeChoices() {
  const box = document.getElementById("upgrade-choices");
  box.innerHTML = "";
  const isEn = SaveSys.data.lang === "en";
  currentChoices = RUN_UPGRADES.filter(u => u.id !== "turret_boost" || isBuildUnlocked())
    .sort(() => Math.random() - 0.5).slice(0, 3);
  currentChoices.forEach(u => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "card armory-card upgrade-card";
    card.innerHTML = `<div><h3 class="shop-title">${(isEn ? u.en : u.zh).replace(/^[^\p{L}\p{N}]+/u, "").trim()}</h3><p class="shop-desc" style="margin-left:0;">${isEn ? u.descEn : u.descZh}</p></div><div class="price" style="margin-left:0;color:var(--accent);">${t("upgrade_select")}</div>`;
    card.onclick = () => { u.apply(player); finishLevelUpStep(); };
    box.appendChild(card);
  });
}

function finishLevelUpStep() {
  if (state !== "LEVEL_UP" || !player) return;
  player.pendingUpgrades = Math.max(0, player.pendingUpgrades - 1);
  if (player.pendingUpgrades > 0) rollUpgradeChoices();
  else {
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
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 300, color: "#ffee00", alpha: 1 });
    addFloatText(player.x, player.y - 36, "⬢ AEGIS!", "#ffee00");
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

  if (player.vampLvl > 0 && player.hp < player.maxHp) {
    player.hp = Math.min(player.maxHp, player.hp + player.vampLvl * 1.5);
  }
  if (player.fx?.lifestealKill > 0) {
    player.hp = Math.min(player.maxHp, player.hp + player.fx.lifestealKill);
  }

  const greedMult = 1 + (SaveSys.data.greedLvl || 0) * 0.2;
  const coinDrop = Math.max(1, Math.round((e.type === "BOSS" ? 45 : 3) * greedMult * (player.fx?.coinMult || 1)));
  buildCoins += e.type === "BOSS" ? 30 : 2;
  updateBuildCoinsUI();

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

  if (GodMode.infiniteBuildCoins) {
    buildCoins = Math.max(buildCoins, 9999);
    updateBuildCoinsUI();
  }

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
        bullets.push({ x: player.x, y: player.y, vx: Math.cos(a) * 12, vy: Math.sin(a) * 12,
          baseAngle: a, speed: 12, r: 6, dmg: getEffectivePlayerDmg() * 1.2,
          pierce: 1, ricochet: 0, color: "#ffee00", shape: "DIAMOND", traj: "STRAIGHT", tick: 0, homing: 0.09 });
      }
    }
    if (cfx.periodic === "void" && player.constTick >= 360) {
      player.constTick = 0;
      const tgt = findNearestEnemy(player.x, player.y, 700);
      const bx = tgt ? tgt.x : player.x, by = tgt ? tgt.y : player.y;
      addFloatText(bx, by - 40, "⬢ EVENT HORIZON", "#b829ff");
      constAoe(bx, by, 320, getEffectivePlayerDmg() * 1.6, "#b829ff", { pull: true, slow: true });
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
    const diy = SaveSys.data.diy;
    const count = player.multishot;
    const spread = 0.14;
    const baseAng = player.angle - ((count - 1) * spread) / 2;
    player.shotCount = (player.shotCount || 0) + 1;
    const forceCrit = !!(player.fx?.critEvery5 && player.shotCount % 5 === 0);
    for (let i = 0; i < count; i++) {
      const a = baseAng + i * spread;
      bullets.push({
        x: player.x + Math.cos(a) * 16, y: player.y + Math.sin(a) * 16,
        vx: Math.cos(a) * 11, vy: Math.sin(a) * 11, baseAngle: a, speed: 11,
        r: 5 * (diy.bulletScale || 1), dmg: getEffectivePlayerDmg(),
        pierce: player.pierce, ricochet: player.ricochet,
        color: diy.bulletColor || "#00f3ff", shape: diy.bulletShape || "CIRCLE",
        traj: diy.bulletTraj || "STRAIGHT", tick: 0,
        homing: player.fx?.homing || 0, forceCrit
      });
    }
  }

  const effDmg = getEffectivePlayerDmg();
  if (player.orbitals > 0) {
    player.orbitalAngle += 0.065;
    for (let i = 0; i < player.orbitals; i++) {
      const ang = player.orbitalAngle + (i * Math.PI * 2) / player.orbitals;
      const ox = player.x + Math.cos(ang) * 62, oy = player.y + Math.sin(ang) * 62;
      for (const e of enemies) {
        if (Math.hypot(e.x - ox, e.y - oy) < e.r + 12) e.hp -= effDmg * 0.22;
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
        bullets.push({
          x: dx, y: dy, vx: Math.cos(ang) * 12, vy: Math.sin(ang) * 12,
          baseAngle: ang, speed: 12, r: 4, dmg: effDmg * 0.4,
          pierce: 1, ricochet: 0, color: "#ffee00", shape: "CIRCLE", traj: "STRAIGHT", tick: 0
        });
      }
    }
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.tick++;
    if (b.tick > 360) { bullets.splice(i, 1); continue; } // spiral bullets used to live forever
    if (b.homing > 0) {
      const tgt = findNearestEnemy(b.x, b.y, 620);
      if (tgt) {
        const want = Math.atan2(tgt.y - b.y, tgt.x - b.x);
        let diff = want - b.baseAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        b.baseAngle += Math.max(-b.homing, Math.min(b.homing, diff));
        b.vx = Math.cos(b.baseAngle) * b.speed;
        b.vy = Math.sin(b.baseAngle) * b.speed;
        if (b.traj === "SPIRAL") b.traj = "STRAIGHT";
      }
    }
    if (b.traj === "WAVE") {
      const waveOffset = Math.sin(b.tick * 0.3) * 3;
      b.x += b.vx - Math.sin(b.baseAngle) * waveOffset;
      b.y += b.vy + Math.cos(b.baseAngle) * waveOffset;
    } else if (b.traj === "SPIRAL") {
      b.baseAngle += 0.1;
      b.x += Math.cos(b.baseAngle) * b.speed;
      b.y += Math.sin(b.baseAngle) * b.speed;
    } else {
      b.x += b.vx; b.y += b.vy;
    }

    if (pointInObstacle(b.x, b.y)) { bullets.splice(i, 1); continue; }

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
        addParticles(b.x, b.y, b.color, 4);
        if (isCrit) addFloatText(b.x, b.y - 10, "CRIT!", "#ffee00");
        if (player.fx?.slowOnHit) e.slowUntil = performance.now() + 1600;
        if (player.fx?.lifestealHit > 0) {
          player.hp = Math.min(player.maxHp, player.hp + finalDmg * player.fx.lifestealHit);
        }
        if (isCrit && player.fx?.critBoom > 0) {
          const boomX = e.x, boomY = e.y;
          if (e.hp <= 0) handleEnemyDeath(e, j);
          constAoe(boomX, boomY, 130, getEffectivePlayerDmg() * (player.fx.critBoom / 40), "#ff0055");
        } else if (e.hp <= 0) handleEnemyDeath(e, j);
        if (player.fx?.chainChance > 0 && Math.random() < player.fx.chainChance) {
          const nextC = findNearestEnemy(e.x, e.y, 320, e);
          if (nextC) {
            nextC.hp -= finalDmg * 0.55;
            shockwaves.push({ x: nextC.x, y: nextC.y, r: 4, maxR: 42, color: "#00f3ff", alpha: 0.9 });
            addFloatText(nextC.x, nextC.y - 12, "⚡CHAIN", "#00f3ff");
            if (nextC.hp <= 0) handleEnemyDeath(nextC, enemies.indexOf(nextC));
          }
        }
        if (player.fx?.splitChance > 0 && !b._splitGen && Math.random() < player.fx.splitChance) {
          [-0.45, 0.45].forEach(off => {
            const sa = b.baseAngle + off;
            bullets.push({ x: b.x, y: b.y, vx: Math.cos(sa) * b.speed, vy: Math.sin(sa) * b.speed,
              baseAngle: sa, speed: b.speed, r: b.r * 0.85, dmg: b.dmg * 0.55,
              pierce: 1, ricochet: 0, color: "#ffdd00", shape: "DIAMOND", traj: "STRAIGHT",
              tick: 0, homing: b.homing || 0, _splitGen: 1 });
          });
        }

        if (b.ricochet > 0) {
          b.ricochet--;
          const nextE = findNearestEnemy(b.x, b.y, 300, e);
          if (nextE) {
            const a = Math.atan2(nextE.y - b.y, nextE.x - b.x);
            b.vx = Math.cos(a) * b.speed; b.vy = Math.sin(a) * b.speed; b.baseAngle = a;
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
        shots.forEach(off => enemyBullets.push({
          x: e.x, y: e.y, vx: Math.cos(sa + off) * 4.5, vy: Math.sin(sa + off) * 4.5,
          r: 5, color: "#ff0055", tick: 0
        }));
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
    b.tick = (b.tick || 0) + 1;
    if (b.tick > 420) { enemyBullets.splice(i, 1); continue; }
    b.x += b.vx * ts; b.y += b.vy * ts;
    if (pointInObstacle(b.x, b.y)) { enemyBullets.splice(i, 1); continue; }
    if (Math.hypot(player.x - b.x, player.y - b.y) < player.r + b.r) {
      damagePlayer(8);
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

  for (let i = (isBuildUnlocked() ? buildings.length - 1 : -1); i >= 0; i--) {
    const b = buildings[i];
    b.tick++;
    if (b.hitFlash > 0) b.hitFlash--;

    if (b.type === "TURRET" && b.tick % 30 === 0) {
      const e = findNearestEnemy(b.x, b.y, getBuildingRange(b.type));
      if (e) {
        b.aimAngle = Math.atan2(e.y - b.y, e.x - b.x);
        b.recoil = 2;
        bullets.push({
          x: b.x, y: b.y, vx: Math.cos(b.aimAngle) * 12, vy: Math.sin(b.aimAngle) * 12,
          baseAngle: b.aimAngle, speed: 12, r: 4, dmg: 15, pierce: 1, ricochet: 0,
          color: SaveSys.data.diy.turretColor || "#00ff9d", shape: "CIRCLE", traj: "STRAIGHT", tick: 0
        });
      }
    }
    if (b.type === "TESLA" && b.tick % 45 === 0) {
      const e = findNearestEnemy(b.x, b.y, getBuildingRange(b.type));
      if (e) {
        e.hp -= 20;
        shockwaves.push({ x: e.x, y: e.y, r: 5, maxR: 40, color: "#00f3ff", alpha: 0.8 });
        if (e.hp <= 0) handleEnemyDeath(e, enemies.indexOf(e));
      }
    }
    if (b.type === "HEAL" && b.tick % 60 === 0) {
      if (Math.hypot(player.x - b.x, player.y - b.y) < getBuildingRange(b.type)) {
        player.hp = Math.min(player.maxHp, player.hp + 5);
        addFloatText(player.x, player.y - 15, "+5 HP", "#00ff9d");
        updateHUD();
      }
    }
    if (b.type === "MINER" && b.tick % 120 === 0) {
      gems.push({
        x: clampToMap(b.x + (Math.random() - 0.5) * 20, 6),
        y: clampToMap(b.y + (Math.random() - 0.5) * 20, 6),
        r: 6, type: "COIN", val: 5
      });
    }
    if (b.type === "VORTEX") {
      const range = getBuildingRange("VORTEX");
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (!e || e.hp <= 0) continue;
        const d = Math.hypot(e.x - b.x, e.y - b.y);
        if (d < range && d > 10) {
          const pullAng = Math.atan2(b.y - e.y, b.x - e.x);
          e.x = clampToMap(e.x + Math.cos(pullAng) * 1.6 * ts, e.r);
          e.y = clampToMap(e.y + Math.sin(pullAng) * 1.6 * ts, e.r);
          if (b.tick % 20 === 0) { e.hp -= 6; if (e.hp <= 0) handleEnemyDeath(e, j); }
        }
      }
    }
    if (b.recoil > 0) b.recoil -= 0.2;

    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (!e || e.hp <= 0) continue;
      if (Math.hypot(b.x - e.x, b.y - e.y) < b.r + e.r) {
        if (b.tick % 20 === 0) { b.hp -= 25; e.hp -= (b.type === "WALL" ? 10 : 50); } // DPS, not per-frame
        b.hitFlash = 5;
        const pushAng = Math.atan2(e.y - b.y, e.x - b.x);
        e.x = clampToMap(e.x + Math.cos(pushAng) * 10, e.r);
        e.y = clampToMap(e.y + Math.sin(pushAng) * 10, e.r);
        if (e.hp <= 0) handleEnemyDeath(e, j);
      }
    }
    if (b.hp <= 0) {
      addParticles(b.x, b.y, getBuildingAccentColor(b.type, SaveSys.data.diy.turretColor), 15);
      buildings.splice(i, 1);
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
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const s = shockwaves[i];
    s.r += 8; s.alpha -= 0.05;
    if (s.alpha <= 0) shockwaves.splice(i, 1);
  }
  for (let i = floatTexts.length - 1; i >= 0; i--) {
    const f = floatTexts[i];
    f.y += f.vy; f.life -= 0.02;
    if (f.life <= 0) floatTexts.splice(i, 1);
  }
  for (let i = afterimages.length - 1; i >= 0; i--) {
    afterimages[i].alpha -= 0.05;
    if (afterimages[i].alpha <= 0) afterimages.splice(i, 1);
  }

  updateHUD();
}
