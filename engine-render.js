// ============================================================
// NEON OVERDRIVE ONLINE // engine-render.js
// 小地圖 + 主渲染，由 engine.js 拆出
// ============================================================

function drawMinimap() {
  if (!SaveSys.data.settings.showMinimap || !player) return;
  const size = Math.min(148, W * 0.22);
  const x0 = 12, y0 = 128;
  const k = size / MAP_SIZE;

  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = "rgba(4,6,12,.82)";
  ctx.fillRect(x0, y0, size, size);
  ctx.strokeStyle = "rgba(0,243,255,.6)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x0, y0, size, size);

  ctx.strokeStyle = "rgba(184,41,255,.35)";
  ctx.lineWidth = 1;
  for (let i = 1; i < GRID_DIV; i++) {
    const p = (size / GRID_DIV) * i;
    ctx.beginPath(); ctx.moveTo(x0 + p, y0); ctx.lineTo(x0 + p, y0 + size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, y0 + p); ctx.lineTo(x0 + size, y0 + p); ctx.stroke();
  }

  buildings.forEach(b => {
    ctx.fillStyle = getBuildingAccentColor(b.type, SaveSys.data.diy.turretColor);
    ctx.fillRect(x0 + b.x * k - 1.5, y0 + b.y * k - 1.5, 3, 3);
  });
  obstacles.forEach(o => {
    ctx.fillStyle = "rgba(255,128,255,.6)";
    ctx.beginPath();
    ctx.arc(x0 + o.x * k, y0 + o.y * k, Math.max(2, o.r * k), 0, Math.PI * 2);
    ctx.fill();
  });
  enemies.forEach(e => {
    ctx.fillStyle = e.type === "BOSS" ? "#ff0055" : "rgba(255,0,127,.85)";
    const r = e.type === "BOSS" ? 3 : 1.8;
    ctx.beginPath();
    ctx.arc(x0 + e.x * k, y0 + e.y * k, r, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = "#00f3ff";
  ctx.beginPath();
  ctx.arc(x0 + player.x * k, y0 + player.y * k, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function draw() {
  ctx.fillStyle = "#04060c";
  ctx.fillRect(0, 0, W, H);
  if (state === "MENU" || !player) return;

  if (typeof MP !== "undefined" && MP.active) {
    MP.draw();
    return;
  }

  ctx.save();

  const cam = getCameraPos();
  let camX = cam.x;
  let camY = cam.y;

  if (screenShake > 0) {
    camX += (Math.random() - 0.5) * screenShake;
    camY += (Math.random() - 0.5) * screenShake;
    screenShake--;
  }
  ctx.translate(-camX, -camY);

  ctx.save();
  ctx.strokeStyle = "rgba(0,243,255,.05)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= MAP_SIZE; x += 100) { ctx.moveTo(x, 0); ctx.lineTo(x, MAP_SIZE); }
  for (let y = 0; y <= MAP_SIZE; y += 100) { ctx.moveTo(0, y); ctx.lineTo(MAP_SIZE, y); }
  ctx.stroke();
  ctx.strokeStyle = "#ff0055";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, MAP_SIZE, MAP_SIZE);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(184,41,255,.16)";
  ctx.lineWidth = 2;
  const cell = MAP_SIZE / GRID_DIV;
  for (let i = 1; i < GRID_DIV; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, MAP_SIZE); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(MAP_SIZE, i * cell); ctx.stroke();
  }
  ctx.restore();

  gems.forEach(g => {
    ctx.fillStyle = "rgba(0,0,0,.3)";
    ctx.beginPath();
    ctx.ellipse(g.x, g.y + g.r * 0.7, g.r * 0.9, g.r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = g.type === "XP" ? "#00f3ff" : "#ffee00";
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.fill();
  });

  buildings.forEach(b => renderBuilding(ctx, b, SaveSys.data.diy.turretShape, SaveSys.data.diy.turretColor, !SaveSys.data.settings.neonGlow));
  bullets.forEach(b => renderBulletShape(ctx, b));

  enemyBullets.forEach(b => {
    ctx.fillStyle = b.color || "#ff0055";
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.4, 0, Math.PI * 2); ctx.fill();
  });

  enemies.forEach(e => {
    if (window.NeonDecor && window.NeonDecor.renderEnemy) {
      window.NeonDecor.renderEnemy(ctx, e, !SaveSys.data.settings.neonGlow);
    } else {
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
    }
    if (e.hp < e.maxHp) {
      ctx.fillStyle = "rgba(0,0,0,.5)";
      ctx.fillRect(e.x - 10, e.y - e.r - 8, 20, 3);
      ctx.fillStyle = "#ff0055";
      ctx.fillRect(e.x - 10, e.y - e.r - 8, 20 * (e.hp / e.maxHp), 3);
    }
  });

  afterimages.forEach(a => {
    ctx.save();
    ctx.translate(a.x, a.y); ctx.rotate(a.angle);
    ctx.globalAlpha = a.alpha;
    ctx.fillStyle = player.skinColor;
    if (window.NeonDecor?.drawShipModel) { window.NeonDecor.drawShipModel(ctx, getSelectedSkinObj().model || "vanguard", player.skinColor, player.r); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(player.r,0); ctx.lineTo(-player.r,player.r*.7); ctx.lineTo(-player.r,-player.r*.7); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  });

  const currentSkin = getSelectedSkinObj();
  if (window.NeonDecor && window.NeonDecor.renderPlayerShip) {
    window.NeonDecor.renderPlayerShip(ctx, player, currentSkin, SaveSys.data.diy, !SaveSys.data.settings.neonGlow, player.dashActive > 0);
  } else {
    ctx.save();
    ctx.translate(player.x, player.y); ctx.rotate(player.angle);
    ctx.fillStyle = player.skinColor;
    ctx.beginPath();
    ctx.moveTo(player.r, 0); ctx.lineTo(-player.r, player.r * 0.7); ctx.lineTo(-player.r, -player.r * 0.7);
    ctx.fill(); ctx.restore();
  }

  // Parry/shield outlines conform to the hull — no circle around the plane.
  // Shield itself is drawn inside NeonDecor.renderPlayerShip.
  if ((ParrySys.active > 0 || ParrySys.flashTick > 0) && window.NeonDecor?.drawShieldOutline) {
    ctx.save();
    ctx.translate(player.x, player.y); ctx.rotate(player.angle); ctx.scale(1, 0.86);
    const flash = ParrySys.flashTick > 0;
    window.NeonDecor.drawShieldOutline(ctx, currentSkin.model || "vanguard", player.r,
      flash ? "#00f3ff" : "#ffee00", flash ? ParrySys.flashTick / 16 : 0.9,
      flash ? 0.35 : 0.12 + Math.sin(performance.now() * 0.05) * 0.04);
    ctx.restore();
  }

  if (player.orbitals > 0) {
    for (let i = 0; i < player.orbitals; i++) {
      const ang = player.orbitalAngle + (i * Math.PI * 2) / player.orbitals;
      const ox = player.x + Math.cos(ang) * 62;
      const oy = player.y + Math.sin(ang) * 62;
      ctx.fillStyle = "#00ff9d";
      ctx.beginPath(); ctx.arc(ox, oy, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (player.droneLvl > 0) {
    const dx = player.x + Math.cos(player.droneAngle) * 45;
    const dy = player.y + Math.sin(player.droneAngle) * 45;
    ctx.fillStyle = "#ffee00";
    ctx.beginPath(); ctx.arc(dx, dy, 6, 0, Math.PI * 2); ctx.fill();
  }

  particles.forEach(p => {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = p.life;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  });
  shockwaves.forEach(s => {
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = s.alpha;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  });
  floatTexts.forEach(f => {
    ctx.fillStyle = f.color;
    ctx.globalAlpha = f.life;
    ctx.font = "700 13px 'Share Tech Mono', Orbitron, 'Noto Sans TC', monospace";
    ctx.textAlign = "center";
    ctx.shadowColor = f.color; ctx.shadowBlur = 9;
    ctx.fillText(f.txt, f.x, f.y);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  });

  if (isBuildUnlocked() && selectedBuildingType && mouseWorldPos.active && !touchJoy.active) {
    ctx.globalAlpha = 0.5;
    renderBuilding(ctx, {
      x: mouseWorldPos.x, y: mouseWorldPos.y, hp: 100, maxHp: 100, r: 20,
      type: selectedBuildingType, tick: 0, aimAngle: 0, hitFlash: 0
    }, SaveSys.data.diy.turretShape, SaveSys.data.diy.turretColor, true);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(0,255,157,.3)";
    ctx.beginPath();
    ctx.arc(mouseWorldPos.x, mouseWorldPos.y, getBuildingRange(selectedBuildingType), 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  if (slowmoTick > 0) {
    ctx.save();
    ctx.globalAlpha = 0.1 + Math.sin(performance.now() * 0.01) * 0.03;
    ctx.fillStyle = "#00f3ff";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  drawMinimap();
}