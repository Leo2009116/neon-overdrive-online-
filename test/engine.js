;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
// ============================================================
// NEON OVERDRIVE ONLINE // engine.js
// 遊戲狀態/輸入/模擬
// ============================================================

let player = null;
let bullets = [], enemyBullets = [], missiles = [], enemies = [], gems = [];
let particles = [], floatTexts = [], shockwaves = [], lightningBolts = [], afterimages = [];
let obstacles = [];
// Mega-update map/mechanism/event state (render reads these):
// currentMapId -> MAPS[currentMapId] static layout + theme;
// mapBarrels dynamic barrel hp/alive; activeEvent null or
// {type, code, x, y, remainTicks, strikes:[{x,y,impactTick}]};
// coinMult 2 during the coin2x event, else 1.
let currentMapId = (typeof DEFAULT_MAP_ID !== "undefined") ? DEFAULT_MAP_ID : "neon-city";
let mapBarrels = [];
let barrels = mapBarrels; // alias: render reads dynamic barrels by this name
let activeEvent = null;
let eventTick = 0, nextEventTick = 2400;
let coinMult = 1;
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

// Control: shared InputSys (engine-core.js) — identical in SP and MP.
function resetJoystick() { InputSys.resetJoystick(); }
function resetManualFire() { InputSys.resetFire(); }

function updateSkillCdOverlays() {
  if (!player) return;
  const setH = (id, pct) => { const e = document.getElementById(id); if (e) e.style.height = Math.max(0, Math.min(100, pct)) + "%"; };
  setH("nova-cd-fill", player.burstCd / (player.burstMaxCd || 1) * 100);
  setH("parry-cd-fill", ParrySys.cd / (ParrySys.CD || 1) * 100);
  const pb = document.getElementById("parry-btn");
  if (pb) pb.classList.toggle("on-cd", ParrySys.cd > 0 && ParrySys.active <= 0);
  const nb = document.getElementById("nova-btn");
  if (nb) nb.classList.toggle("on-cd", player.burstCd > 0 && !GodMode.zeroCooldown);
}

// uifix11: warp target is a free point chosen on the enlarged
// radar map (was a 3x3 grid sector). teleportTo(i,j) kept as a
// sector wrapper for compatibility/tests.
function teleportTo(i, j) {
  const cell = MAP_SIZE / GRID_DIV;
  return teleportToPoint((i - 0.5) * cell, (j - 0.5) * cell);
}
function teleportToPoint(px, py) {
  if (!player || state !== "PLAY" || player.hp <= 0) return false;
  if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
  if (player.dashCd > 0 && !GodMode.zeroCooldown) {
    AudioSys.playHit();
    addFloatText(player.x, player.y - 26, t("warp_cooldown"), "#ff0055");
    return false;
  }
  const tx = clampToMap(px, player.r);
  const ty = clampToMap(py, player.r);

  addParticles(player.x, player.y, currentPlanePalette().primary, 10);
  shockwaves.push({ x: player.x, y: player.y, r: 6, maxR: 110, color: currentPlanePalette().primary, alpha: 0.85 });
  const wfx = player.fx || {};
  if (wfx.warpBomb > 0) constAoe(player.x, player.y, 190, getEffectivePlayerDmg() * (wfx.warpBomb / 30), currentPlanePalette().primary, { pull: !!wfx.warpPull });
  if (wfx.warpHeal > 0) player.hp = Math.min(player.maxHp, player.hp + wfx.warpHeal);
  if (wfx.warpResetParry && typeof ParrySys !== "undefined") ParrySys.cd = 0;
  player.afterWarpTick = 120;
  // uifix5 engine mechanics (SP only; MP never sets these).
  if (player.upgFx?.warpShockwave)
    constAoe(player.x, player.y, 160, getEffectivePlayerDmg() * 0.8,
      currentPlanePalette().primary, {});
  if (player.upgFx?.warpParryReset) {
    if (typeof ParrySys !== "undefined") ParrySys.cd = 0;
    player.hurtCd = Math.max(player.hurtCd, 30);
  }

  player.x = tx; player.y = ty;
  player.dashCd = GodMode.zeroCooldown ? 0 : player.dashMaxCd;
  player.dashActive = 14;
  player.hurtCd = Math.max(player.hurtCd || 0, 30); // brief warp guard

  AudioSys.playDash();
  addParticles(tx, ty, currentPlanePalette().light, 12);
  shockwaves.push({ x: tx, y: ty, r: 8, maxR: 145, color: currentPlanePalette().light, alpha: 0.9 });
  addFloatText(tx, ty - 32, "WARP", currentPlanePalette().light);
  if (typeof NeonChaos !== "undefined") NeonChaos.onWarpBeat();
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

  setupMapForRun();

  const consLvl = typeof ConstellationSys !== "undefined" ? ConstellationSys.levelOf(skin.id, d) : 0;
  const fx = typeof ConstellationSys !== "undefined" ? ConstellationSys.effects(skin.id, consLvl)
    : { dmgMult:1, speedMult:1, hpBonus:0, shieldBonus:0, critAdd:0, critMultAdd:0, fireDelayMult:1,
        pierceAdd:0, ricochetAdd:0, magnetAdd:0, droneAdd:0, novaCdMult:1, warpCdMult:1 };
  // uifix15 unified permanent upgrade (SP only — MP builds its
  // own players server-side and never reads permLvl). Legacy
  // component levels derive fractionally from permLvl.
  const perm = (typeof permDerived === "function")
    ? permDerived(permLevel(d))
    : { dmgLvl: d.dmgLvl || 0, hpLvl: d.hpLvl || 0, speedLvl: d.speedLvl || 0,
        greedLvl: d.greedLvl || 0, critLvl: d.critLvl || 0,
        shieldLvl: d.shieldLvl || 0, core: 0, engine: 0 };
  const upg = { core: perm.core, engine: perm.engine };
  const upgFx = planeUpgFx(upg.core, upg.engine);
  const permStage = (typeof permVisualStage === "function")
    ? permVisualStage(permLevel(d)) : 0;
  fx.shieldRegenMult = (fx.shieldRegenMult || 1) * upgFx.shieldRegenMult;
  fx.novaCdMult = (fx.novaCdMult || 1) * upgFx.novaCdMult;
  fx.novaRadiusMult = (fx.novaRadiusMult || 1) * upgFx.novaRadiusMult;
  player = {
    x: MAP_SIZE / 2, y: MAP_SIZE / 2, r: 16, angle: -Math.PI / 2, lastDirX: 0, lastDirY: -1,
    skinColor: planePalette(skin.id).primary, skinId: skin.id, consLvl, fx,
    coreLvl: permStage, engineLvl: permStage, upgFx, perm,
    corePulseTick: 0, engineTrailTick: 0, _moveSpeedFrac: 0, _trailTick: 0,
    maxHp: 100 + perm.hpLvl * 25 + fx.hpBonus,
    hp: 100 + perm.hpLvl * 25 + fx.hpBonus,
    maxShield: perm.shieldLvl * 20 + fx.shieldBonus + upgFx.shieldBonus,
    shield: perm.shieldLvl * 20 + fx.shieldBonus + upgFx.shieldBonus,
    shieldRegenTick: 0,
    speed: 4.3 * (1 + perm.speedLvl * 0.08 + skin.spdBonus) * fx.speedMult * upgFx.speedMult,
    dmg: 22 * (1 + perm.dmgLvl * 0.15 + skin.dmgBonus) * fx.dmgMult * upgFx.dmgMult,
    critChance: Math.min(0.85, 0.05 + perm.critLvl * 0.05 + fx.critAdd + upgFx.critAdd), critMult: 2.2 + fx.critMultAdd,
    fireDelay: Math.max(6, 21 * fx.fireDelayMult * upgFx.fireDelayMult), fireTick: 0, shotCount: 0,
    multishot: 1, pierce: 1 + fx.pierceAdd, ricochet: fx.ricochetAdd, orbitals: 0, orbitalAngle: 0,
    teslaLvl: 0, missileLvl: 0, missileTick: 0, empLvl: 0, empTick: 0,
    droneLvl: fx.droneAdd, droneAngle: 0, droneTick: 0, vampLvl: 0,
    dashCd: 0, dashMaxCd: Math.round(300 * fx.warpCdMult * upgFx.warpCdMult), dashActive: 0, hurtCd: 0,
    burstCd: 0, burstMaxCd: Math.round(420 * fx.novaCdMult),
    afterWarpTick: 0, aegisUsed: false, constTick: 0,
    overdriveBuffTick: 0, magnetRadius: 150 + fx.magnetAdd + upgFx.magnetAdd, xp: 0, nextXp: 10, lvl: 1, pendingUpgrades: 0,
    upgradeCounts: {}, _heat: 0, _vampFloatAcc: 0, _vampFloatTick: 0, _orbitalSparkCd: [],
    portalCdTick: 0, boostTick: 0, boostAngle: 0, synergyMask: 0, synergies: []
  };

  bullets = []; enemyBullets = []; missiles = []; enemies = []; gems = [];
  particles = []; floatTexts = [];
  shockwaves = []; lightningBolts = []; afterimages = [];
  trailSegs = []; vampMotes = []; muzzleFlashes = [];
  currentChoices = []; choosingUpgrade = false; upgradeLockoutUntil = 0;
  score = 0; runCoins = 0; bankedCoins = 0; wave = 1; waveTimer = 0; spawnTimer = 0; crateTimer = 0;
  revivedThisRun = false; doubledThisRun = false; returnToPause = false; resumePlayOnClose = false;
  GodMode.usedThisRun = !!(GodMode.invincible || GodMode.oneHitKill || GodMode.zeroCooldown ||
    GodMode.globalMagnet || GodMode.infiniteCoins ||
    GodMode.gachaGuarantee || GodMode.speedMult > 1 || GodMode.spawnMult > 1 ||
    GodMode.luckMult > 1 || GodMode.dmgMult > 1);
  ParrySys.active = 0; ParrySys.cd = 0; ParrySys.grazeGate = 0;
  slowmoTick = 0; slowmoUntil = 0; timeScale = 1;
  if (window.NeonQualityPack) NeonQualityPack.telemetry.runStart();
  resetJoystick();
  resetManualFire();
  if (typeof AfkSys !== "undefined" && AfkSys.autoBattle) AfkSys.setAutoBattle(false); // AFK never carries into a new run

  document.getElementById("hud")?.classList.remove("hidden");
  document.getElementById("active-skills-hud")?.classList.remove("hidden");
  document.getElementById("boss-hud")?.classList.add("hidden");

  GodMode.syncUI();
  updateHUD();
  if (typeof NeonChaos !== "undefined") NeonChaos.onRunStart();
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
  if (window.NeonQualityPack) NeonQualityPack.feel("nova");
  // NOVA clears only inside its radius (was: whole map).
  enemyBullets = enemyBullets.filter(b => Math.hypot(b.x - player.x, b.y - player.y) > radius);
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
  if (typeof NeonChaos !== "undefined") m *= NeonChaos.dmgMult();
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

function spawnEnemy(forceBoss = false, opts = {}) {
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
    // Balance (quality pack): boss was a sponge — base DPS ~63
    // meant ~35s at wave 5 before upgrades. -22% HP keeps the
    // fight long but not a wall. See tests/quality-sim.mjs.
    const hp = 620 + wave * 220;
    const boss = { x, y, r: 36, hp, maxHp: hp, speed: 1.15, color: "#ff0055", type: "BOSS", planeModel: "void", xpVal: 50, shootTick: 0, stunTick: 0, angle: 0, elite: false, flank: 0, dodgeTick: 0, dodgeCdTick: 0, dodgeDir: 1, retreatTick: 0, retreatCdTick: 0 };
    enemies.push(boss);
    if (typeof NeonChaos !== "undefined") NeonChaos.decorateBoss(boss, opts);
    return;
  }

  const roll = (typeof NeonChaos !== "undefined" && (NeonChaos.mode === "daily" || NeonChaos.mode === "build")) ? NeonChaos.rng() : Math.random();
  let type = "CHASER", r = 14, hp = 30 + wave * 15,
      speed = 1.7 + Math.min(wave * 0.08, 1.8), color = "#ff0055", xpVal = 3;

  if (wave >= 2 && roll < 0.24) { type = "SPEEDER"; r = 11; hp = 18 + wave * 9; speed = 3.1 + Math.min(wave * 0.1, 2.0); color = "#ffee00"; xpVal = 4; }
  else if (wave >= 3 && roll >= 0.24 && roll < 0.4) { type = "SPLITTER"; r = 16; hp = 42 + wave * 16; speed = 1.55; color = "#00ff9d"; xpVal = 5; }
  else if (wave >= 4 && roll >= 0.4 && roll < 0.54) { type = "SNIPER"; r = 14; hp = 32 + wave * 13; speed = 1.35; color = "#00f3ff"; xpVal = 6; }
  else if (wave >= 3 && roll > 0.84) { type = "TANK"; r = 24; hp = 100 + wave * 48; speed = 1.05; color = "#b829ff"; xpVal = 10; }

  const planeModel = { CHASER: "vanguard", SPEEDER: "phantom",
    SPLITTER: "nova", SNIPER: "starlight", TANK: "manta" }[type] || "vanguard";
  const enemy = { x, y, r, hp, maxHp: hp, speed, color, type, xpVal, planeModel,
    shootTick: Math.floor(Math.random() * 60), stunTick: 0, angle: 0,
    elite: !!opts.elite, flank: Math.random() < 0.5 ? -1 : 1,
    dodgeTick: 0, dodgeCdTick: 0, dodgeDir: 1, retreatTick: 0, retreatCdTick: 0 };
  if (opts.elite) { // elite raid variant: tanky, fast, rich
    enemy.hp = enemy.maxHp = Math.round(hp * 4.5);
    enemy.r = r + 7;
    enemy.speed = speed * 1.18;
    enemy.xpVal = xpVal * 5;
    enemy.color = "#ff3d00";
  }
  enemies.push(enemy);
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
  return choices.find(u => !String(u.id).startsWith("devil-")) || choices[0];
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
  refreshSynergies(true);
  if (typeof NeonChaos !== "undefined") NeonChaos.checkFusions(false);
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
  InputSys.reset();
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
  currentChoices = (typeof NeonChaos !== "undefined") ? NeonChaos.maybeDevil(rollThreeUpgrades()) : rollThreeUpgrades();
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

const _hudEls = {}, _hudVals = {};
let _hudAt = 0;
function updateHUD(force) {
  if (!player) return;
  // 10Hz + change-only DOM writes (was: full DOM churn every
  // 60Hz sim step). force=true for death/level-up immediacy.
  const nowMs = performance.now();
  if (!force && nowMs - _hudAt < 100) return;
  _hudAt = nowMs;
  const el = id => _hudEls[id] || (_hudEls[id] = document.getElementById(id));
  const setT = (id, v) => { v = String(v); if (_hudVals[id] === v) return; _hudVals[id] = v;
    const e = el(id); if (e) e.textContent = v; };
  const setW = (id, v) => { const q = Math.round(parseFloat(v) * 2) / 2 + "%";
    if (_hudVals[id] === q) return; _hudVals[id] = q;
    const e = el(id); if (e) e.style.width = q; };

  setT("hp-text", `${Math.ceil(Math.min(player.hp, player.maxHp))}/${Math.ceil(player.maxHp)}`); // uifix41 no 402/401.25
  setW("hp-bar", `${Math.min(100, Math.max(0, (player.hp / player.maxHp) * 100))}%`);
  setT("shield-text", `${Math.ceil(Math.min(player.shield, player.maxShield))}/${Math.ceil(player.maxShield)}`);
  setW("shield-bar", player.maxShield > 0 ? `${Math.min(100, Math.max(0, (player.shield / player.maxShield) * 100))}%` : "0%");
  setT("lvl-text", player.lvl);
  setW("xp-bar", `${Math.min(100, (player.xp / player.nextXp) * 100)}%`);
  setT("wave-text", wave);
  setT("score-text", score);
  setT("coin-text", runCoins);

  updateSkillCdOverlays();

  const activeBoss = enemies.find(e => e.type === "BOSS");
  const bossHud = el("boss-hud");
  if (activeBoss && bossHud) {
    bossHud.classList.remove("hidden");
    setW("boss-bar", `${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%`);
  } else if (bossHud) bossHud.classList.add("hidden");
}

function findNearestEnemy(x, y, maxDist = 9999, exclude = null) {
  if (!(maxDist > 0)) return null; // squared form would flip sign traps
  let best = null, bestD2 = maxDist * maxDist;
  for (const e of enemies) {
    if (e === exclude) continue;
    const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = e; }
  }
  return best;
}

function collideObstacles(entity, r) {
  if (!obstacles || obstacles.length === 0) return;
  for (const o of obstacles) {
    const dx = entity.x - o.x, dy = entity.y - o.y;
    const minD = r + o.r;
    // Squared early-out (negated form keeps NaN a miss); most
    // obstacles are far, so hypot/atan2 only run on real overlap.
    if (!(dx * dx + dy * dy < minD * minD)) continue;
    // Dead-centre (d <= 0.01) used to stay embedded forever; match
    // MP resolveCollision / server sim: push out along angle 0.
    const d = Math.hypot(dx, dy);
    const a = d > 0.01 ? Math.atan2(dy, dx) : 0;
    entity.x = o.x + Math.cos(a) * minD;
    entity.y = o.y + Math.sin(a) * minD;
  }
}

function pointInObstacle(x, y) {
  for (const o of obstacles) {
    // Squared form (o.r always positive, authored 52-125 x1.12);
    // NaN/Infinity coords compare false, same as hypot did.
    const dx = x - o.x, dy = y - o.y;
    if (dx * dx + dy * dy < o.r * o.r) return true;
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
  if (typeof NeonChaos !== "undefined") amount *= NeonChaos.vulnMult();

  player.shieldRegenTick = 0;
  const shieldBefore = player.shield;
  if (player.shield > 0) {
    const absorbed = Math.min(player.shield, amount);
    player.shield -= absorbed;
    player._shieldFlash = 18; // uifix33 shield hit flash
    amount -= absorbed;
  }
  if (amount > 0) {
    player.hp -= amount;
    screenShake = Math.min(9, screenShake + 6);
    if (window.NeonQualityPack) {
      NeonQualityPack.feel("hurt");
      NeonQualityPack.telemetry.damage(amount);
    } else AudioSys.playHit();
  } else if (shieldBefore > 0 && player.shield <= 0) {
    // Shield break: distinct feedback, no HP loss.
    shockwaves.push({ x: player.x, y: player.y, r: 8, maxR: 90, color: "#00f3ff", alpha: 0.9 });
    if (window.NeonQualityPack) NeonQualityPack.haptic([20, 30, 20]);
    AudioSys.playParry();
  }
  if (player.hp <= 0 && player.fx?.aegis && !player.aegisUsed) {
    player.aegisUsed = true;
    player.hp = Math.round(player.maxHp * 0.3);
    player.hurtCd = 90;
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 300, color: currentPlanePalette().light, alpha: 0.95 });
    addFloatText(player.x, player.y - 36, "AEGIS!", currentPlanePalette().light);
    AudioSys.playPowerup();
  }
  updateHUD(true);
  if (player.hp <= 0) { player.hp = 0; if (typeof NeonChaos !== "undefined" && NeonChaos.tryRewind()) return "rewound"; triggerGameOver(); return "dead"; }
  return "hit";
}

function triggerGameOver() {
  if (window.NeonQualityPack) NeonQualityPack.telemetry.runEnd(wave, true);
  state = "GAMEOVER";
  syncBodyStateAttr();
  InputSys.reset();
  bankUnbankedCoins();
  const isEn = SaveSys.data.lang === "en";
  const title = document.getElementById("go-title");
  if (title) {
    title.removeAttribute?.("data-i18n");
    title.textContent = isEn ? "SYSTEM OFFLINE // DEFEAT" : "系統離線 // 戰敗";
    title.style.color = "var(--danger)";
  }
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
  if (typeof NeonChaos !== "undefined") NeonChaos.onKill(e);
  const realIdx = enemies.indexOf(e);
  if (realIdx >= 0) enemies.splice(realIdx, 1);

  addParticles(e.x, e.y, e.color, e.type === "BOSS" ? 18 : 6);
  const _combo = window.NeonQualityPack ? NeonQualityPack.telemetry.kill() : { count: 0, mult: 1 };
  score += Math.round(e.xpVal * 10 * _combo.mult);
  if (_combo.count === 10 || _combo.count === 25 || _combo.count === 50)
    addFloatText(e.x, e.y - 30, "COMBO x" + _combo.mult + "!", "#ffe94d");
  AchievementSys.unlock("first_blood");
  if (window.NeonQualityPack) {
    NeonQualityPack.feel(e.type === "BOSS" ? "boss" : e.elite ? "kill" : "kill");
  } else AudioSys.playExplosion();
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

  const greedMult = 1 + permDerived(permLevel(SaveSys.data)).greedLvl * 0.2;
  const coinDrop = Math.max(1, Math.round((e.type === "BOSS" ? 45 : e.elite ? 18 : 3) * greedMult * (player.fx?.coinMult || 1)));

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
        color: "#00ff9d", type: "MINI", planeModel: "nova", xpVal: 2, shootTick: 0, stunTick: 0, angle: 0,
        elite: false, flank: Math.random() < 0.5 ? -1 : 1,
        dodgeTick: 0, dodgeCdTick: 0, dodgeDir: 1, retreatTick: 0, retreatCdTick: 0
      });
    }
  }
}

// ============================================================
// Maps / mechanisms / events / synergies (SP side; MP mirrors
// this in server/sim.js). Static layout from MAPS[currentMapId].
// ============================================================
function setupMapForRun() {
  currentMapId = normalizeMapId(SaveSys?.data?.settings?.mapId);
  const def = mapDef(currentMapId);
  obstacles = def.obstacles.map(o => ({ ...o }));
  mapBarrels = def.barrels.map(b => ({
    x: b.x, y: b.y, r: b.r, hp: MECH.BARREL_HP, maxHp: MECH.BARREL_HP,
    alive: true, respawnTick: 0
  }));
  barrels = mapBarrels;
  activeEvent = null;
  coinMult = 1;
  eventTick = 0;
  nextEventTick = MECH.EVENT_FIRST_TICKS;
}
// Recompute synergy mask from pick-3 stacks; announce new ones.
function refreshSynergies(announce) {
  if (!player) return 0;
  const counts = buildCountsFromUpgrades(player.upgradeCounts);
  const mask = synergyMaskForCounts(counts);
  const fresh = mask & ~(player.synergyMask || 0);
  player.synergyMask = mask;
  player.synergies = SYNERGIES.filter((sg, i) => mask & (1 << i)).map(sg => sg.id);
  if (announce && fresh) {
    const isEn = SaveSys.data.lang === "en";
    SYNERGIES.forEach((sg, i) => {
      if (!(fresh & (1 << i))) return;
      const name = isEn ? sg.nameEn : sg.nameZh;
      addFloatText(player.x, player.y - 52, name, currentPlanePalette().light);
      if (typeof NeonUI !== "undefined" && NeonUI.toast) {
        NeonUI.toast(t("synergy_unlocked") + name, "gold");
      }
    });
    AudioSys.playPowerup();
  }
  return mask;
}
// Bounce-lightning: arc from a ricochet point to nearest other foe.
function zapFromSP(x, y, exclude, dmg) {
  const next = findNearestEnemy(x, y, 300, exclude);
  if (!next || next.hp <= 0) return;
  const pal = currentPlanePalette();
  if (lightningBolts.length > 16) lightningBolts.splice(0, lightningBolts.length - 16);
  const pts = [];
  for (let sIdx = 0; sIdx <= 6; sIdx++) {
    const f = sIdx / 6;
    const j = (sIdx === 0 || sIdx === 6) ? 0 : (Math.random() - 0.5) * 30;
    pts.push({ x: x + (next.x - x) * f + j, y: y + (next.y - y) * f + j });
  }
  lightningBolts.push({ pts, life: 8, color: pal.primary });
  addFloatText(next.x, next.y - 14, String(Math.round(dmg)), pal.light);
  next.hp -= dmg;
  if (next.hp <= 0) handleEnemyDeath(next, enemies.indexOf(next));
}
function explodeBarrelSP(barrel, depth = 0) {
  if (!barrel.alive) return;
  barrel.alive = false; barrel.hp = 0;
  barrel.respawnTick = MECH.BARREL_RESPAWN_TICKS;
  screenShake = Math.max(screenShake, 8);
  AudioSys.playExplosion();
  shockwaves.push({ x: barrel.x, y: barrel.y, r: 10, maxR: MECH.BARREL_AOE, color: "#ff8a00", alpha: 0.95 });
  addParticles(barrel.x, barrel.y, "#ff8a00", 16);
  addParticles(barrel.x, barrel.y, "#ffee00", 8);
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (Math.hypot(e.x - barrel.x, e.y - barrel.y) <= MECH.BARREL_AOE + e.r) {
      e.hp -= 90;
      if (e.hp <= 0) handleEnemyDeath(e, i);
    }
  }
  if (player && Math.hypot(player.x - barrel.x, player.y - barrel.y) <= MECH.BARREL_AOE) {
    damagePlayer(30); // parry/dash/hurtCd still apply
  }
  if (depth < 4) {
    for (const other of mapBarrels) {
      if (other.alive && other !== barrel &&
          Math.hypot(other.x - barrel.x, other.y - barrel.y) <= MECH.BARREL_AOE) {
        explodeBarrelSP(other, depth + 1);
      }
    }
  }
}
function damageBarrelSP(barrel, dmg) {
  if (!barrel.alive) return;
  barrel.hp -= dmg;
  addParticles(barrel.x, barrel.y, "#ff8a00", 3);
  if (barrel.hp <= 0) explodeBarrelSP(barrel);
}
// Gravity wells (+ black-hole event) bend bullets, capped turn.
function bendBulletByWells(b) {
  const wells = mapDef(currentMapId).wells;
  for (const w of wells) {
    const dx = w.x - b.x, dy = w.y - b.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < w.r * w.r && d2 > 900) {
      const d = Math.sqrt(d2);
      let diff = Math.atan2(dy, dx) - b.baseAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = MECH.WELL_BULLET_TURN * w.strength * (1.25 - d / w.r);
      BulletSys.reanchor(b, b.baseAngle +
        Math.max(-maxTurn, Math.min(maxTurn, diff)), false);
    }
  }
  if (activeEvent?.type === "blackhole") {
    const dx = activeEvent.x - b.x, dy = activeEvent.y - b.y;
    const d = Math.hypot(dx, dy);
    if (d < 520 && d > 30) {
      let diff = Math.atan2(dy, dx) - b.baseAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = 0.05 * (1.25 - d / 520);
      BulletSys.reanchor(b, b.baseAngle +
        Math.max(-maxTurn, Math.min(maxTurn, diff)), false);
    }
  }
}
// Portals / boost pads / wells act on the player; barrel respawn.
function mechStepSP() {
  const def = mapDef(currentMapId);
  for (const barrel of mapBarrels) {
    if (!barrel.alive && barrel.respawnTick > 0 && --barrel.respawnTick <= 0) {
      barrel.alive = true; barrel.hp = MECH.BARREL_HP;
      addParticles(barrel.x, barrel.y, def.theme.barrel, 6);
    }
  }
  if (!player || player.hp <= 0) return;
  for (const w of def.wells) {
    const dx = w.x - player.x, dy = w.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < w.r && d > 24) {
      const pull = 1.55 * w.strength * (1 - d / w.r);
      player.x = clampToMap(player.x + (dx / d) * pull, player.r);
      player.y = clampToMap(player.y + (dy / d) * pull, player.r);
    }
  }
  for (const pad of def.boosts) {
    if (Math.hypot(player.x - pad.x, player.y - pad.y) < pad.r) {
      if (!(player.boostTick > 0)) {
        addParticles(player.x, player.y, def.theme.boost, 8);
        AudioSys.playDash();
      }
      player.boostTick = MECH.BOOST_TICKS;
      player.boostAngle = pad.angle;
      break;
    }
  }
  if (player.boostTick > 0) {
    player.boostTick--;
    player.x = clampToMap(player.x + Math.cos(player.boostAngle) * 5.2, player.r);
    player.y = clampToMap(player.y + Math.sin(player.boostAngle) * 5.2, player.r);
    collideObstacles(player, player.r);
    if (player.boostTick % 3 === 0) {
      afterimages.push({ x: player.x, y: player.y, angle: player.boostAngle, alpha: 0.5 });
    }
  }
  if (player.portalCdTick > 0) player.portalCdTick--;
  if (!(player.portalCdTick > 0)) {
    for (const portal of def.portals) {
      const dx = player.x - portal.x, dy = player.y - portal.y;
      if (dx * dx + dy * dy < portal.r * portal.r) {
        const dest = def.portals[portal.to];
        if (!dest) break;
        const d = Math.hypot(dx, dy);
        const ux = d > 1 ? dx / d : Math.cos(player.angle);
        const uy = d > 1 ? dy / d : Math.sin(player.angle);
        addParticles(portal.x, portal.y, def.theme.portal, 12);
        shockwaves.push({ x: portal.x, y: portal.y, r: 8, maxR: 90, color: def.theme.portal, alpha: 0.9 });
        player.x = clampToMap(dest.x + ux * (dest.r + 26), player.r);
        player.y = clampToMap(dest.y + uy * (dest.r + 26), player.r);
        player.portalCdTick = MECH.PORTAL_CD_TICKS;
        addParticles(dest.x, dest.y, def.theme.portal, 12);
        shockwaves.push({ x: dest.x, y: dest.y, r: 8, maxR: 90, color: def.theme.portal, alpha: 0.9 });
        AudioSys.playDash();
        collideObstacles(player, player.r);
        break;
      }
    }
  }
}
function freeSpotSP(minC, maxC) {
  for (let tries = 0; tries < 14; tries++) {
    const x = minC + Math.random() * (maxC - minC);
    const y = minC + Math.random() * (maxC - minC);
    if (!obstacles.some(o => Math.hypot(x - o.x, y - o.y) < o.r + 70)) return { x, y };
  }
  return { x: MAP_SIZE / 2, y: MAP_SIZE / 2 };
}
function startEventSP(forceType) {
  // Poison never starts during a boss wave (fairness).
  const pool = EVENT_DEFS.filter(d => !d.retired &&
    (d.id !== "poison" || !(typeof wave !== "undefined" && wave % 5 === 0)));
  const def = forceType
    ? EVENT_DEFS.find(d => d.id === forceType)
    : pool[Math.floor(Math.random() * pool.length)];
  if (!def) return null;
  const ev = { type: def.id, code: def.code, x: 0, y: 0,
               remainTicks: def.durationSec * 60,
               strikes: [], nextStrikeTick: eventTick + 30, nextDmgTick: 0 };
  if (def.id === "blackhole" || def.id === "chest") {
    const spot = freeSpotSP(700, MAP_SIZE - 700);
    ev.x = Math.round(spot.x); ev.y = Math.round(spot.y);
  }
  if (def.id === "poison") {
    // Centre biased reachable: within 900 of the player.
    const a = Math.random() * Math.PI * 2, d = Math.random() * 900;
    ev.x = Math.round(Math.max(700, Math.min(MAP_SIZE - 700, player.x + Math.cos(a) * d)));
    ev.y = Math.round(Math.max(700, Math.min(MAP_SIZE - 700, player.y + Math.sin(a) * d)));
    ev.radius = POISON_R0; ev.elapsedTicks = 0;
  }
  if (def.id === "elite") {
    for (let i = 0; i < 4; i++) spawnEnemy(false, { elite: true });
  }
  activeEvent = ev;
  coinMult = def.id === "coin2x" ? 2 : 1;
  const isEn = SaveSys.data.lang === "en";
  const name = isEn ? def.nameEn : def.nameZh;
  addFloatText(player.x, player.y - 64, name, "#ffee00");
  if (typeof NeonUI !== "undefined" && NeonUI.toast) NeonUI.toast(name, "gold");
  AudioSys.playPowerup();
  return ev;
}
function endEventSP() {
  activeEvent = null;
  coinMult = 1;
  nextEventTick = eventTick + MECH.EVENT_GAP_MIN_TICKS +
    Math.floor(Math.random() * (MECH.EVENT_GAP_MAX_TICKS - MECH.EVENT_GAP_MIN_TICKS));
}
function eventStepSP() {
  eventTick++;
  if (!activeEvent) {
    if (eventTick >= nextEventTick) startEventSP();
    return;
  }
  const ev = activeEvent;
  if (--ev.remainTicks <= 0) { endEventSP(); return; }
  ev.remainingSec = ev.remainTicks / 60;
  if (ev.type === "meteor") {
    if (eventTick >= ev.nextStrikeTick && ev.strikes.length < 3) {
      ev.nextStrikeTick = eventTick + 57;
      ev.strikes.push({
        x: Math.round(Math.max(80, Math.min(MAP_SIZE - 80,
          player.x + (Math.random() - 0.5) * 340))),
        y: Math.round(Math.max(80, Math.min(MAP_SIZE - 80,
          player.y + (Math.random() - 0.5) * 340))),
        r: 175, progress: 0,
        impactTick: eventTick + 57
      });
    }
    for (let i = ev.strikes.length - 1; i >= 0; i--) {
      const st = ev.strikes[i];
      st.progress = Math.max(0, Math.min(1, 1 - (st.impactTick - eventTick) / 57));
      if (eventTick < st.impactTick) continue;
      ev.strikes.splice(i, 1);
      screenShake = Math.max(screenShake, 7);
      AudioSys.playExplosion();
      shockwaves.push({ x: st.x, y: st.y, r: 12, maxR: 175, color: "#ff8a00", alpha: 0.95 });
      addParticles(st.x, st.y, "#ff8a00", 14);
      if (Math.hypot(player.x - st.x, player.y - st.y) <= 175) damagePlayer(30);
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (Math.hypot(e.x - st.x, e.y - st.y) <= 175 + e.r) {
          e.hp -= 90;
          if (e.hp <= 0) handleEnemyDeath(e, j);
        }
      }
      for (const barrel of mapBarrels) {
        if (barrel.alive && Math.hypot(barrel.x - st.x, barrel.y - st.y) <= 175) {
          explodeBarrelSP(barrel);
        }
      }
    }
  } else if (ev.type === "blackhole") {
    const R = 520;
    const dx = ev.x - player.x, dy = ev.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < R && d > 20) {
      const pull = 2.6 * (1 - d / R) + 0.5;
      player.x = clampToMap(player.x + (dx / d) * pull, player.r);
      player.y = clampToMap(player.y + (dy / d) * pull, player.r);
      collideObstacles(player, player.r);
    }
    for (const e of enemies) {
      const ex = ev.x - e.x, ey = ev.y - e.y;
      const ed = Math.hypot(ex, ey);
      if (ed < R && ed > 20) {
        const pull = 2.2 * (1 - ed / R) + 0.4;
        e.x = clampToMap(e.x + (ex / ed) * pull, e.r);
        e.y = clampToMap(e.y + (ey / ed) * pull, e.r);
      }
    }
    if (eventTick >= ev.nextDmgTick) {
      ev.nextDmgTick = eventTick + 30;
      if (d <= 160) damagePlayer(9);
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (Math.hypot(e.x - ev.x, e.y - ev.y) <= 160 + e.r) {
          e.hp -= 40;
          if (e.hp <= 0) handleEnemyDeath(e, j);
        }
      }
    }
  } else if (ev.type === "chest") {
    if (Math.hypot(player.x - ev.x, player.y - ev.y) < 58) {
      player.hp = Math.min(player.maxHp, player.hp + 40);
      const greedMult = 1 + permDerived(permLevel(SaveSys.data)).greedLvl * 0.2;
      for (let i = 0; i < 5; i++) {
        gems.push({ x: clampToMap(ev.x + (Math.random() - 0.5) * 90, 8),
                    y: clampToMap(ev.y + (Math.random() - 0.5) * 90, 8),
                    r: 6, type: "COIN", val: Math.round(24 * greedMult) });
      }
      for (let i = 0; i < 3; i++) {
        gems.push({ x: clampToMap(ev.x + (Math.random() - 0.5) * 90, 8),
                    y: clampToMap(ev.y + (Math.random() - 0.5) * 90, 8),
                    r: 5.5, type: "XP", val: 8 });
      }
      addFloatText(ev.x, ev.y - 30, "+40 HP", "#ffee00");
      addParticles(ev.x, ev.y, "#ffee00", 16);
      AudioSys.playPowerup();
      endEventSP();
    }
  } else if (ev.type === "elite") {
    if (!enemies.some(e => e.elite)) endEventSP();
  } else if (ev.type === "poison") {
    ev.elapsedTicks = (ev.elapsedTicks || 0) + 1;
    const elapsed = ev.elapsedTicks / 60;
    ev.radius = poisonRadiusAt(elapsed);
    const dps = poisonDpsAt(elapsed);
    if (dps > 0 && eventTick >= ev.nextDmgTick) {
      ev.nextDmgTick = eventTick + 30; // 0.5s ticks
      const half = dps / 2;
      if (Math.hypot(player.x - ev.x, player.y - ev.y) > ev.radius &&
          !GodMode.invincible) {
        // Shield first, bypasses parry/hurtCd (zone damage).
        let rem = half;
        if (player.shield > 0) {
          const ab = Math.min(player.shield, rem);
          player.shield -= ab; rem -= ab;
        }
        if (rem > 0) player.hp -= rem;
        player.shieldRegenTick = 0;
        addFloatText(player.x, player.y - 44, "毒圈!", "#39ff14");
      }
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (e.type === "BOSS") continue;
        if (Math.hypot(e.x - ev.x, e.y - ev.y) > ev.radius) {
          e.hp -= half * 3;
          if (e.hp <= 0) handleEnemyDeath(e, j);
        }
      }
    }
  }
  // coin2x passive via coinMult at gem pickup.
}

function stepSimulation() {
  if (!player) return;
  if (typeof MP !== "undefined" && MP.active) return;
  // Entity caps (oldest recycled): late waves must not O(n^2) the frame.
  if (bullets.length > 400) bullets.splice(0, bullets.length - 400);
  if (enemyBullets.length > 300) enemyBullets.splice(0, enemyBullets.length - 300);
  if (gems.length > 300) gems.splice(0, gems.length - 300);
  if (enemies.length > 140) {
    // uifix41: recycle oldest NON-boss first; splicing index 0
    // could silently delete the boss (no loot/win handling).
    let excess = enemies.length - 140;
    for (let i = 0; i < enemies.length && excess > 0;) {
      if (enemies[i].type !== "BOSS") { enemies.splice(i, 1); excess--; }
      else i++;
    }
    if (excess > 0) enemies.splice(0, excess); // all bosses: cap wins
  }

  // slowmoTick is decremented once per frame in main.js gameLoop only.
  const ts = Number.isFinite(timeScale) ? Math.min(1, Math.max(0.1, timeScale)) : 1;

  // Shared control intent — byte-identical logic to online mode.
  const wpAim = screenToWorld(InputSys.mouse.x, InputSys.mouse.y);
  const intent = InputSys.intent({
    mouseAngle: Math.atan2(wpAim.y - player.y, wpAim.x - player.x)
  });
  let mx = intent.mx, my = intent.my;

  if (mx === 0 && my === 0 && AfkSys.autoBattle &&
      activeEvent?.type === "poison" &&
      Math.hypot(player.x - activeEvent.x, player.y - activeEvent.y) >
        (activeEvent.radius || POISON_R1) * 0.92) {
    mx = activeEvent.x - player.x; my = activeEvent.y - player.y;
  } else if (mx === 0 && my === 0 && AfkSys.autoBattle) {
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
    // uifix76: damped heading (magnitude preserved, dash turns faster)
    const _mag = Math.min(1, len);
    const _wantA = Math.atan2(my, mx);
    if (!Number.isFinite(player._headA)) player._headA = _wantA;
    player._headA = steerDampAngle(player._headA, _wantA, 1/60,
      steerCapFor(player.skinId) * (player.dashActive > 0 ? 2.2 : 1));
    const normX = Math.cos(player._headA) * _mag;
    const normY = Math.sin(player._headA) * _mag;
    const _boost = (typeof NeonChaos !== "undefined" && NeonChaos.boostSpeed) ? NeonChaos.boostSpeed() : 1;
    const spd = player.speed * _boost * (player.dashActive > 0 ? 2.6 : 1); // god speed = sim rate (main.js), not player-only
    const _px = player.x, _py = player.y;
    // uifix57-test P0: sub-step fast movement so dash+boost cannot
    // tunnel through small obstacles in a single tick.
    const _maxStep = Math.max(8, player.r * 0.6);
    const _steps = Math.min(8, Math.max(1, Math.ceil(spd / _maxStep)));
    const _sx = (normX * spd) / _steps, _sy = (normY * spd) / _steps;
    for (let _s = 0; _s < _steps; _s++) {
      player.x = clampToMap(player.x + _sx, player.r);
      player.y = clampToMap(player.y + _sy, player.r);
      collideObstacles(player, player.r);
      // obstacle push-out near a wall must not leave the map
      player.x = clampToMap(player.x, player.r);
      player.y = clampToMap(player.y, player.r);
    }
    player.lastDirX = normX; player.lastDirY = normY;
    // uifix6 twin engine trail: speed fraction drives ribbon
    // length (decor) + particle emission below. uifix44: use
    // ACTUAL displacement (wall/obstacle-blocked = not moving,
    // plume fades) scaled by input magnitude.
    const _disp = spd > 0 ? Math.hypot(player.x - _px, player.y - _py) / spd : 0;
    player._moveSpeedFrac = Math.min(1, _disp) * // _disp already incl. analog len
      (player.dashActive > 0 ? 1.6 : _boost); // boost lengthens twin trails
    // uifix31: trail intensity follows boost + stacks so the
    // 加速帶 visibly flares while boosting.
    player._trailBoost = (typeof NeonChaos !== "undefined" && NeonChaos.boostTick > 0)
      ? Math.min(1, 0.55 + Math.min(20, NeonChaos.boostStacks || 0) * 0.025)
      : Math.max(0, (player._trailBoost || 0) - 0.04);
    const _tier = (typeof window !== "undefined" && window.__neonVfxTier) || 0;
    const _smooth = typeof SaveSys !== "undefined" &&
      false /* uifix7: HD forced, no smooth mode */;
    // uifix31: particle trail must not starve when the shared
    // particle pool is full (wave 12+ combat) — recycle the
    // oldest particle instead of skipping emission; tier 2
    // sheds to every 4th tick rather than nothing.
    if (!_smooth && _disp > 0.02 && ((player._trailTick = (player._trailTick || 0) + 1) %
        (_tier <= 1 ? 2 : 4) === 0)) { // uifix44 no trail particles when blocked/idle
      if (particles.length >= [150, 110, 80, 45][_tier]) particles.shift();
      // One particle per nozzle (always exactly two), plane
      // colour, longer-lived/bigger as engine level rises.
      const eLvl = Math.max(0, Math.min(10, player.engineLvl || 0));
      const ca = Math.cos(intent.angle), sa = Math.sin(intent.angle);
      // uifix26: darker trail colour, particles spawn BEHIND
      // the longer flame tip (plane -> flame -> trail).
      const _pal = currentPlanePalette();
      const col = _pal.trail || _pal.primary;
      const _nozzles = (typeof NeonDecor !== "undefined" && NeonDecor.engineNozzles)
        ? NeonDecor.engineNozzles(player.skinId) : [{ x: -0.55, y: -0.2 }, { x: -0.55, y: 0.2 }];
      const _stage = (typeof NeonDecor !== "undefined" && NeonDecor.growthStage)
        ? NeonDecor.growthStage(player) : 0;
      _nozzles.forEach((nz, ni) => {
        const org = (typeof NeonDecor !== "undefined" && NeonDecor.engineTrailOrigin)
          ? NeonDecor.engineTrailOrigin(player.skinId, player.r, _stage,
              eLvl, player._moveSpeedFrac, ni)
          : { x: nz.x * player.r, y: nz.y * player.r };
        particles.push({
          x: player.x + ca * org.x - sa * org.y * 0.86,
          y: player.y + sa * org.x + ca * org.y * 0.86,
          // uifix15: particles stream along each nozzle angle.
          // uifix28: particle trail travels farther than the
          // flame (faster + longer-lived, same caps/emission).
          vx: -(ca - sa * (nz.splay || 0)) * 1.6,
          vy: -(sa + ca * (nz.splay || 0)) * 1.6,
          life: 1, decay: 0.018 - eLvl * 0.0008,
          color: col, size: 2.5 + eLvl * 0.25, trail: true
        });
      });
    }
  } else {
    player._moveSpeedFrac = player.boostTick > 0 ? 1 : 0; // uifix44 smoothing fades plume; boost-pad launch keeps it
    player._trailBoost = Math.max(0, (player._trailBoost || 0) - 0.04); // uifix46 no stale long trail after idle
  }

  player.x = clampToMap(player.x, player.r);
  player.y = clampToMap(player.y, player.r);
  refreshSynergies(false);
  mechStepSP();
  eventStepSP();
  if (state !== "PLAY") { updateHUD(); return; } // event/barrel killed mid-step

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
  if (player._shieldFlash > 0) player._shieldFlash--;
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
    if (cfx.periodic === "void" && player.constTick >= 360) {
      player.constTick = 0;
      const tgt = findNearestEnemy(player.x, player.y, 700);
      const bx = tgt ? tgt.x : player.x, by = tgt ? tgt.y : player.y;
      addFloatText(bx, by - 40, "EVENT HORIZON", currentPlanePalette().light);
      constAoe(bx, by, 320, getEffectivePlayerDmg() * 1.6, currentPlanePalette().primary, { pull: true, slow: true });
    }
  }

  // uifix5 threshold mechanics.
  if (player.upgFx?.corePulse) {
    player.corePulseTick = (player.corePulseTick || 0) + 1;
    if (player.corePulseTick >= 300) {
      player.corePulseTick = 0;
      constAoe(player.x, player.y, 150, getEffectivePlayerDmg() * 1.2,
        currentPlanePalette().primary, {});
      addFloatText(player.x, player.y - 44, "◎ CORE PULSE", currentPlanePalette().light);
    }
  }
  if (player.upgFx?.afterburner && len > 0) {
    player.engineTrailTick = (player.engineTrailTick || 0) + 1;
    if (player.engineTrailTick >= 30) {
      player.engineTrailTick = 0;
      const bx = player.x - player.lastDirX * 34;
      const by = player.y - player.lastDirY * 34;
      constAoe(bx, by, 70, getEffectivePlayerDmg() * 0.35,
        currentPlanePalette().primary, {});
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
  // Manual aim/fire from shared intent. Only AFK auto-aims/fires.
  let firing = intent.firing;
  let _wantNose = intent.angle;
  if (AfkSys.autoBattle) {
    if (target) { _wantNose = Math.atan2(target.y - player.y, target.x - player.x); firing = true; }
    else { firing = false; if (len > 0) _wantNose = Math.atan2(player.lastDirY, player.lastDirX); }
  }
  // uifix76: nose damped too (faster than hull so aim stays usable)
  player.angle = steerDampAngle(player.angle, _wantNose, 1/60,
    steerCapFor(player.skinId) * 1.7);

  const effDelay = (player.overdriveBuffTick > 0 ? player.fireDelay * 0.55 : player.fireDelay) *
    ((player.synergyMask & 8) ? 0.92 : 1) *
    ((typeof NeonChaos !== "undefined" && NeonChaos.boostFire) ? NeonChaos.boostFire() : 1);
  const ramPlane = typeof NeonChaos !== "undefined" && NeonChaos.isRam();
  if (ramPlane) firing = false; // uifix53: ram planes fire no bullets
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
        dmg: getEffectivePlayerDmg() * idn.dmg * ((player.synergyMask & 1) ? 1.2 : 1),
        dmgMult: idn.dmg * (player.dmg / 22),
        pierce: player.pierce + ((player.synergyMask & 1) ? 1 : 0), ricochet: player.ricochet,
        pierce0: player.pierce + ((player.synergyMask & 1) ? 1 : 0), ricochet0: player.ricochet,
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
        // Per-enemy ICD: blades were ~290 DPS/target with no ICD
        // (4.6x main cannon). 18-tick ICD, bigger per-hit.
        if (Math.hypot(e.x - ox, e.y - oy) < e.r + 12 && !(e._orbitalCd > 0)) {
          e._orbitalCd = 18;
          e.flashTick = 5;
          e.hp -= effDmg * ((player.synergyMask & 4) ? 2.2 : 1.4);
          if (e.hp <= 0) { handleEnemyDeath(e, enemies.indexOf(e)); continue; }
          if (!(player._orbitalSparkCd[i] > 0)) {
            player._orbitalSparkCd[i] = 10; // spark throttle per blade
            if (i < 8) addParticles(ox, oy, currentPlanePalette().light, 1);
          }
        }
      }
    }
  }

  if (player.droneLvl > 0 && !ramPlane) { // ram: no drone bullets
    player.droneAngle += 0.05;
    player.droneTick++;
    if (player.droneTick > ((player.synergyMask & 4) ? 16 : 25) && target && (AfkSys.autoBattle || firing)) {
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
          dmg: effDmg * ((player.synergyMask & 4) ? 0.6 : 0.4), dmgMult: didn.dmg * (player.dmg / 22),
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
    bendBulletByWells(b);
    BulletSys.step(b);
    let barrelHit = false;
    for (const barrel of mapBarrels) {
      if (!barrel.alive) continue;
      const dx = b.x - barrel.x, dy = b.y - barrel.y, rr = barrel.r + b.r;
      if (dx * dx + dy * dy < rr * rr) {
        damageBarrelSP(barrel, b.dmg);
        barrelHit = true;
        break;
      }
    }
    if (barrelHit) { bullets.splice(i, 1); continue; }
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
    bendBulletByWells(b);
    BulletSys.step(b, ts * (typeof NeonChaos !== "undefined" ? NeonChaos.alarmBulletScale() : 1)); // chaos2 alarm freeze/burst
    let barrelHit = false;
    for (const barrel of mapBarrels) {
      if (!barrel.alive) continue;
      const dx = b.x - barrel.x, dy = b.y - barrel.y, rr = barrel.r + b.r;
      if (dx * dx + dy * dy < rr * rr) {
        damageBarrelSP(barrel, Number.isFinite(b.dmg) ? b.dmg : 8);
        barrelHit = true;
        break;
      }
    }
    if (barrelHit) { enemyBullets.splice(i, 1); continue; }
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
      // uifix70: squared-distance early-out before the _hitSet
      // lookup (400x140 cap bench 2.54 -> ~0.3ms/tick, same hits).
      // Negated form keeps NaN coords a miss, like hypot did.
      const _dx = b.x - e.x, _dy = b.y - e.y, _rr = b.r + e.r;
      if (!(_dx * _dx + _dy * _dy < _rr * _rr)) continue;
      if (b._hitSet && b._hitSet.has(e)) continue;
      {
        (b._hitSet || (b._hitSet = new Set())).add(e);
        const isCrit = b.forceCrit || Math.random() < player.critChance;
        let finalDmg = isCrit ? b.dmg * player.critMult : b.dmg;
        if (player.fx?.execute && e.maxHp && e.hp < e.maxHp * 0.3) finalDmg *= 1.5;
        e.hp -= finalDmg;
        e.flashTick = 5;
        hit = true;
        addParticles(b.x, b.y, b.color, 7);
        if (isCrit) addCritText(b.x, b.y);
        if (player.fx?.slowOnHit) e.slowUntil = performance.now() + 1600;
        const leechRate = (player.fx?.lifestealHit || 0) + ((player.synergyMask & 8) ? 0.02 : 0);
        if (leechRate > 0 && player.hp < player.maxHp) {
          const healed = Math.min(player.maxHp - player.hp, finalDmg * leechRate);
          if (healed > 0) {
            player.hp += healed;
            spawnVampMotes(e.x, e.y, healed);
          }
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
            addFloatText(nextC.x, nextC.y - 12, "CHAIN", currentPlanePalette().light);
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
          if (player.synergyMask & 2) zapFromSP(b.x, b.y, e, finalDmg * 0.5);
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
    const distP = Math.hypot(player.x - e.x, player.y - e.y);
    if (e.dodgeCdTick > 0) e.dodgeCdTick--;
    if (e.retreatCdTick > 0) e.retreatCdTick--;
    // Dodge: staggered aim check — sidestep when the player is
    // firing straight at this enemy (cooldown-gated).
    if ((eventTick + i) % 6 === 0 && !(e.dodgeCdTick > 0) && e.type !== "BOSS" &&
        firing && distP > 170 && distP < 640) {
      let diff = Math.atan2(e.y - player.y, e.x - player.x) - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < 0.13) {
        e.dodgeDir = (e.flank || 1) * (Math.random() < 0.5 ? 1 : -1);
        e.dodgeTick = 14;
        e.dodgeCdTick = e.type === "SPEEDER" ? 80 : 110 + Math.floor(Math.random() * 70);
      }
    }
    // Cover: badly hurt enemies break off to an obstacle's far
    // side (boss/tank keep pushing).
    if (e.hp < e.maxHp * 0.3 && e.type !== "BOSS" && e.type !== "TANK" &&
        !(e.retreatCdTick > 0) && !(e.retreatTick > 0)) {
      e.retreatTick = 150;
      e.retreatCdTick = 600;
    }
    let moveA = a;
    if (e.retreatTick > 0) {
      e.retreatTick--;
      let cover = null, coverD = 520;
      for (const o of obstacles) {
        const d = Math.hypot(e.x - o.x, e.y - o.y);
        if (d < coverD) { coverD = d; cover = o; }
      }
      if (cover) {
        const away = Math.atan2(cover.y - player.y, cover.x - player.x);
        moveA = Math.atan2(cover.y + Math.sin(away) * (cover.r + 36) - e.y,
                           cover.x + Math.cos(away) * (cover.r + 36) - e.x);
      } else moveA = a + Math.PI;
    } else if (e.type === "SNIPER") {
      // Keep firing band: back off close, strafe at range.
      if (distP < 360) moveA = a + Math.PI + (e.flank || 1) * 0.5;
      else if (distP > 560) moveA = a + (e.flank || 1) * 0.4;
      else moveA = a + (e.flank || 1) * Math.PI / 2;
    } else {
      // Flank: wing approach that converges as it closes in.
      const wingAmt = Math.max(0, Math.min(1, (distP - 240) / 520));
      moveA = a + (e.flank || 0) * 0.65 * wingAmt;
    }
    let mvx = Math.cos(moveA), mvy = Math.sin(moveA);
    if (e.retreatTick > 0) {
      // Steer tangentially around the cover obstacle instead of
      // grinding into its near face on the way to the far side.
      for (const o of obstacles) {
        const dx = e.x - o.x, dy = e.y - o.y;
        const d = Math.hypot(dx, dy);
        if (d < o.r + 70 && d > 0.01) {
          let txv = -dy / d, tyv = dx / d;
          if (txv * mvx + tyv * mvy < 0) { txv = -txv; tyv = -tyv; }
          mvx += txv * 1.3; mvy += tyv * 1.3;
        }
      }
      const ml = Math.hypot(mvx, mvy) || 1;
      mvx /= ml; mvy /= ml;
    }
    const chaosSpd = (typeof NeonChaos !== "undefined" && e.type !== "WEAKPOINT") ? NeonChaos.enemySpeedMult() : 1;
    let vx = mvx * e.speed * slowFactor * chaosSpd;
    let vy = mvy * e.speed * slowFactor * chaosSpd;
    if (e.dodgeTick > 0) {
      e.dodgeTick--;
      const pa = a + Math.PI / 2;
      vx += Math.cos(pa) * 3.4 * (e.dodgeDir || 1);
      vy += Math.sin(pa) * 3.4 * (e.dodgeDir || 1);
    }
    if (e.flashTick > 0) e.flashTick--;
    if (e._orbitalCd > 0) e._orbitalCd--;
    e.x = clampToMap(e.x + vx * ts, e.r);
    e.y = clampToMap(e.y + vy * ts, e.r);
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
      // uifix53: plane-plane collision damages BOTH, incl player.
      e.contactCd = 30;
      const ram = typeof NeonChaos !== "undefined" && NeonChaos.isRam();
      const kind = ram ? "ram" : e.type === "BOSS" ? "boss" : e.elite ? "elite" : "normal";
      const cd = typeof chaosCollisionDmg === "function"
        ? chaosCollisionDmg(kind, wave) : { toEnemy: 26, toPlayer: 12 };
      const outcome = e.type === "WEAKPOINT" ? "blocked" : damagePlayer(cd.toPlayer);
      if (enemies.indexOf(e) < 0) continue;
      if (outcome === "hit" || outcome === "dead" || outcome === "blocked" || outcome === "parried") {
        let dmg = cd.toEnemy * (ram ? getEffectivePlayerDmg() / 22 : 1) *
          ((typeof NeonChaos !== "undefined" && NeonChaos.collisionMult) ? NeonChaos.collisionMult() : 1); // uifix55 stack collision
        const mods = (typeof NeonChaos !== "undefined" && NeonChaos.spliceActive) || [];
        e.hp -= dmg; e.flashTick = 6;
        addParticles(e.x, e.y, e.color, ram ? 10 : 5);
        addFloatText(e.x, e.y - e.r - 8, Math.round(dmg) + "", ram ? "#ffe94d" : "#fff");
        if (ram && mods.includes("leech"))
          player.hp = Math.min(player.maxHp, player.hp + dmg * 0.06);
        if (ram && mods.includes("split"))
          constAoe(e.x, e.y, 90, dmg * 0.35, currentPlanePalette().primary, {});
        if (ram && mods.includes("chain")) {
          const nxt = findNearestEnemy(e.x, e.y, 260, e);
          if (nxt) { nxt.hp -= dmg * 0.5; nxt.flashTick = 6;
            if (nxt.hp <= 0) handleEnemyDeath(nxt, enemies.indexOf(nxt)); }
        }
        // Separation knockback (bounce mod = stronger); pierce ram passes through.
        if (!(ram && mods.includes("pierce"))) {
          const ka = Math.atan2(e.y - player.y, e.x - player.x);
          const kb = mods.includes("bounce") ? 46 : 26;
          e.x = clampToMap(e.x + Math.cos(ka) * kb, e.r);
          e.y = clampToMap(e.y + Math.sin(ka) * kb, e.r);
        }
        if (e.hp <= 0 && enemies.indexOf(e) >= 0) handleEnemyDeath(e, enemies.indexOf(e));
      }
    }
  }

  // uifix53: enemy plane vs enemy plane collision (both hurt).
  // Grid-free pair pass every 3rd tick, per-enemy cooldown.
  if ((eventTick % 3) === 0) {
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (!a || a.hp <= 0 || a.type === "WEAKPOINT") continue;
      if (a._planeCollCd > 0) { a._planeCollCd -= 3; continue; }
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        if (!b || b.hp <= 0 || b.type === "WEAKPOINT") continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const rr = a.r + b.r;
        if (dx * dx + dy * dy >= rr * rr) continue;
        const cd = chaosCollisionDmg("plane-plane", wave);
        a.hp -= cd.toEnemy; b.hp -= cd.toEnemy;
        a.flashTick = b.flashTick = 5;
        a._planeCollCd = b._planeCollCd = 36;
        const d = Math.hypot(dx, dy) || 1, push = (rr - d) / 2 + 4;
        a.x = clampToMap(a.x - dx / d * push, a.r);
        a.y = clampToMap(a.y - dy / d * push, a.r);
        b.x = clampToMap(b.x + dx / d * push, b.r);
        b.y = clampToMap(b.y + dy / d * push, b.r);
        addParticles((a.x + b.x) / 2, (a.y + b.y) / 2, "#ffd23c", 4);
        if (b.hp <= 0) handleEnemyDeath(b, enemies.indexOf(b));
        if (a.hp <= 0) { handleEnemyDeath(a, enemies.indexOf(a)); break; }
        break;
      }
    }
  }

  if (state !== "PLAY") { updateHUD(); return; } // died mid-step: stop simulating
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    const b = enemyBullets[i];
    const hitR = player.r + b.r;
    const bd = Math.hypot(player.x - b.x, player.y - b.y);
    if (bd < hitR) {
      damagePlayer(Number.isFinite(b.dmg) ? b.dmg : 8);
      if (enemyBullets[i] === b) enemyBullets.splice(i, 1);
      continue;
    }
    if (bd < hitR + ParrySys.GRAZE_BAND) ParrySys.onGraze(b);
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
            player.nextXp = Math.max(1, Math.floor(player.nextXp * 1.42)); // gentler curve: earlier build choices
            player.pendingUpgrades++;
          }
          if (player.pendingUpgrades > 0 && state === "PLAY") triggerLevelUp();
        } else {
          runCoins += Math.round(g.val * Math.min(10, coinMult * (typeof NeonChaos !== "undefined" ? NeonChaos.coinMult() : 1))); // chaos: total coin mult capped x10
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
  // Waves 1-2 slightly gentler onboarding ramp, same late game.
  const spawnRate = Math.max(20, (wave <= 2 ? 112 : 100) - wave * 5) / (GodMode.spawnMult || 1);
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

  if (typeof NeonChaos !== "undefined") NeonChaos.step();
  updateHUD();
}
