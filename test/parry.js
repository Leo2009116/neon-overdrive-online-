;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
// ============================================================
// NEON OVERDRIVE ONLINE // parry.js
// 完美格擋
// ============================================================

const ParrySys = {
  WINDOW: 12,
  CD: 96,
  GRAZE_BAND: 22,      // px beyond hit radius that counts as a near-miss
  GRAZE_REFUND: 10,    // ticks of parry CD refunded per graze
  GRAZE_GATE: 24,      // min ticks between graze refunds (anti-farm)
  grazeGate: 0,
  active: 0,
  cd: 0,
  perfectCount: 0,
  flashTick: 0,
  slowTick: 0,

  canStart() {
    const zeroCd = typeof GodMode !== "undefined" && GodMode.zeroCooldown;
    return this.active <= 0 && (this.cd <= 0 || zeroCd) && state === "PLAY" && !!player;
  },

  start() {
    if (!this.canStart()) { AudioSys.playHit(); return false; }
    this.active = Math.round(this.WINDOW * (player.fx?.parryWindowMult || 1));
    if (typeof NeonChaos !== "undefined") NeonChaos.onParryStart();
    this.cd = (typeof GodMode !== "undefined" && GodMode.zeroCooldown) ? 0 : this.CD;
    if (typeof updateSkillCdOverlays === "function") updateSkillCdOverlays();
    AudioSys.playParry();
    addFloatText(player.x, player.y - 26, "PARRY READY", planePalette(player.skinId).light);
    return true;
  },

  update() {
    if (this.active > 0) this.active--;
    if (this.cd > 0) this.cd--;
    if (this.grazeGate > 0) this.grazeGate--;
    if (this.flashTick > 0) this.flashTick--;
    if (this.slowTick > 0) this.slowTick--;
  },

  // Batch 1 graze: enemy bullet near-miss refunds parry CD.
  // Once per bullet (flag set only when paid), gated, and only while
  // CD is actually running so graze cannot bank a reset. Perfect
  // parry stays the only full reset.
  onGraze(b) {
    if (!b || b._grazed || this.cd <= 0 || this.grazeGate > 0) return false;
    if (this.active > 0 || !player || player.dashActive > 0 || player.hurtCd > 0) return false;
    b._grazed = true;
    this.grazeGate = this.GRAZE_GATE;
    this.cd = Math.max(0, this.cd - this.GRAZE_REFUND);
    if (typeof addParticles === "function" && player) {
      addParticles(b.x, b.y, planePalette(player.skinId).light, 3);
    }
    if (typeof updateSkillCdOverlays === "function") updateSkillCdOverlays();
    return true;
  },

  tryParry() {
    if (this.active <= 0 || !player || !Number.isFinite(player.x) || !Number.isFinite(player.y)) return false;

    this.active = 0;
    this.cd = 0;
    // Perfect parry/dodge is the ONLY thing that refreshes cooldowns:
    // parry CD and warp/dash CD both reset, immediately reusable.
    if (player) player.dashCd = 0;
    this.flashTick = 16;
    this.perfectCount++;
    this.slowTick = 42;
    slowmoTick = Math.min(60, Math.max(slowmoTick, 42));
    if (typeof slowmoUntil !== "undefined") slowmoUntil = performance.now() + 900;

    AudioSys.playParry();
    if (typeof NeonQualityPack !== "undefined" && NeonQualityPack.feel) NeonQualityPack.feel("parry");
    screenShake = 11;

    if (shockwaves.length > 24) shockwaves.splice(0, shockwaves.length - 24);
    const pal = planePalette(player.skinId);
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 420, color: pal.primary, alpha: 0.95 });
    shockwaves.push({ x: player.x, y: player.y, r: 10, maxR: 290, color: pal.light, alpha: 0.8 });
    addParticles(player.x, player.y, pal.primary, 14);
    addParticles(player.x, player.y, pal.light, 8);
    addFloatText(player.x, player.y - 34, "PERFECT PARRY // CD RESET", pal.light);

    let reflected = 0;
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) { enemyBullets.splice(i, 1); continue; }
      const d = Math.hypot(b.x - player.x, b.y - player.y);
      if (d < 480) {
        if (++reflected > 24) { enemyBullets.splice(i, 1); continue; }
        enemyBullets.splice(i, 1);
        const a = Math.atan2(b.y - player.y, b.x - player.x);
        const ridn = planeBulletIdentity(player.skinId);
        const rspd = 11 * ridn.speed * 1.25; // reflect: straight, speed x1.25
        bullets.push(BulletSys.init({
          x: player.x, y: player.y,
          vx: Math.cos(a) * rspd, vy: Math.sin(a) * rspd,
          baseAngle: a, speed: rspd, r: 5, visualR: bulletVisualR(ridn, "main"),
          dmg: getEffectivePlayerDmg() * 1.6 * (player.fx?.parryReflectMult || 1),
          dmgMult: ridn.dmg * (player.dmg / 22),
          pierce: 2, pierce0: 2, ricochet: 1, kind: "reflect",
          team: "player", ownerId: "player", skinId: player.skinId,
          color: planePalette(player.skinId).primary
        }, { identity: ridn, straight: true }));
      }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (!e || e.hp <= 0) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < 480) {
        e.hp -= getEffectivePlayerDmg() * 3 * (player.fx?.parryReflectMult || 1);
        addFloatText(e.x, e.y - 14, "REFLECT", planePalette(player.skinId).light);
      }
    }

    if (player.fx?.parryHeal > 0) {
      player.hp = Math.min(player.maxHp, player.hp + player.fx.parryHeal);
      addFloatText(player.x, player.y - 48, "+" + player.fx.parryHeal + " HP", planePalette(player.skinId).light);
    }
    if (player.fx?.parryChain > 0 && typeof constAoe === "function") {
      constAoe(player.x, player.y, 420, getEffectivePlayerDmg() * (player.fx.parryChain / 30), planePalette(player.skinId).primary);
    }
    if (typeof updateSkillCdOverlays === "function") updateSkillCdOverlays();
    if (typeof NeonChaos !== "undefined") NeonChaos.onPerfectParry();
    SaveSys.data.parryCount = (SaveSys.data.parryCount || 0) + 1;
    if (SaveSys.data.parryCount >= 20) AchievementSys.unlock("parry_master");
    SaveSys.save();

    return true;
  }
};