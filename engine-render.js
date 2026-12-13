// ============================================================
// NEON OVERDRIVE ONLINE // engine-render.js
// 小地圖 + 主渲染，由 engine.js 拆出
// Draw order: world -> enemies/player -> player bullets -> VFX
// (particles/shockwaves/lightning/trails/motes/muzzle/orbitals/
// drones) -> enemyBullets (last, readable) -> floatTexts.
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

// --- Combat VFX renderers (pools live in engine.js) ---
function drawTrailSegs(inView, glowOn) {
  if (typeof trailSegs === "undefined") return;
  ctx.save();
  ctx.lineCap = "round";
  for (const t of trailSegs) {
    if (!inView((t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2)) continue;
    const a = Math.max(0, Math.min(1, t.life));
    if (glowOn) {
      ctx.globalAlpha = a * 0.3;
      ctx.strokeStyle = t.color;
      ctx.lineWidth = (t.width || 2) * 2.6;
      ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke();
    }
    ctx.globalAlpha = a * 0.9;
    ctx.strokeStyle = t.color;
    ctx.lineWidth = t.width || 2;
    ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke();
  }
  ctx.restore();
}

function drawLightningBolts(glowOn) {
  if (typeof lightningBolts === "undefined") return;
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  for (const bolt of lightningBolts) {
    if (!bolt.pts || bolt.pts.length < 2) continue;
    const a = Math.max(0, Math.min(1, (bolt.life || 0) / 6));
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(bolt.pts[0].x, bolt.pts[0].y);
      for (let i = 1; i < bolt.pts.length; i++) ctx.lineTo(bolt.pts[i].x, bolt.pts[i].y);
    };
    if (glowOn) {
      ctx.globalAlpha = a * 0.22;
      ctx.strokeStyle = bolt.color || currentPlanePalette().primary;
      ctx.lineWidth = 4;
      path(); ctx.stroke();
    }
    ctx.globalAlpha = a;
    ctx.strokeStyle = bolt.color || currentPlanePalette().primary;
    ctx.lineWidth = 1.8;
    path(); ctx.stroke();
    ctx.globalAlpha = a * 0.95;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.1;
    path(); ctx.stroke();
  }
  ctx.restore();
}

function drawVampMotes(glowOn) {
  if (typeof vampMotes === "undefined" || !player) return;
  ctx.save();
  for (const m of vampMotes) {
    const f = Math.max(0, Math.min(1, m.t / (m.dur || 1)));
    const e = f * f * (3 - 2 * f); // smoothstep ease
    // Quadratic Bezier: kill point -> bent midpoint -> player.
    const mx = (m.sx + player.x) / 2, my = (m.sy + player.y) / 2;
    const dx = player.x - m.sx, dy = player.y - m.sy;
    const len = Math.hypot(dx, dy) || 1;
    const cxp = mx + (-dy / len) * (m.bend || 0);
    const cyp = my + (dx / len) * (m.bend || 0);
    const at = tt => ({
      x: (1 - tt) * (1 - tt) * m.sx + 2 * (1 - tt) * tt * cxp + tt * tt * player.x,
      y: (1 - tt) * (1 - tt) * m.sy + 2 * (1 - tt) * tt * cyp + tt * tt * player.y
    });
    const pos = at(e);
    const prev = at(Math.max(0, e - 0.09));
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = m.color || currentPlanePalette().primary;
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(pos.x, pos.y); ctx.stroke();
    if (glowOn) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = m.color || currentPlanePalette().primary;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, (m.size || 3) * 2.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = m.color || currentPlanePalette().primary;
    ctx.beginPath(); ctx.arc(pos.x, pos.y, m.size || 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(pos.x, pos.y, (m.size || 3) * 0.42, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawMuzzleFlashes(glowOn) {
  if (typeof muzzleFlashes === "undefined") return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const m of muzzleFlashes) {
    const a = Math.max(0, Math.min(1, m.life));
    const sc = (m.scale || 1) * (1.05 + (1 - a) * 0.7);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle || 0);
    ctx.scale(sc, sc);
    for (let k = 0; k < 2; k++) {
      const ox = 4 + k * 7;
      const w = 9 - k * 2.5;
      if (glowOn) {
        ctx.globalAlpha = a * 0.22;
        ctx.strokeStyle = m.color || currentPlanePalette().primary;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(ox, -w); ctx.lineTo(ox + 9, 0); ctx.lineTo(ox, w);
        ctx.stroke();
      }
      ctx.globalAlpha = a;
      ctx.strokeStyle = k === 0 ? "#ffffff" : (m.color || currentPlanePalette().primary);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ox, -w); ctx.lineTo(ox + 9, 0); ctx.lineTo(ox, w);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawOrbitals(glowOn) {
  if (!player || !(player.orbitals > 0)) return;
  const pal = currentPlanePalette();
  const shown = Math.min(8, player.orbitals); // visual cap; damage still uses all stacks
  const R = 58;
  ctx.save();
  ctx.globalAlpha = glowOn ? 0.2 : 0.14;
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 10]);
  ctx.lineDashOffset = -performance.now() * 0.012;
  ctx.beginPath(); ctx.arc(player.x, player.y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  for (let i = 0; i < shown; i++) {
    const ang = player.orbitalAngle + (i * Math.PI * 2) / shown;
    const ox = player.x + Math.cos(ang) * R;
    const oy = player.y + Math.sin(ang) * R;
    const blade = Math.max(11, 16 - shown * 0.55);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(ang + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -blade);
    ctx.quadraticCurveTo(blade * 0.58, 0, 0, blade);
    ctx.quadraticCurveTo(blade * 0.14, 0, 0, -blade);
    ctx.closePath();
    ctx.fillStyle = pal.deep;
    ctx.fill();
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -blade * 0.72);
    ctx.quadraticCurveTo(blade * 0.3, 0, 0, blade * 0.72);
    ctx.strokeStyle = pal.light;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(blade * 0.16, 0, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawDrones(glowOn) {
  if (!player || !(player.droneLvl > 0)) return;
  const pal = currentPlanePalette();
  const shown = Math.min(4, player.droneLvl);
  const tierPips = Math.min(3, Math.ceil(player.droneLvl / 4));
  ctx.save();
  for (let dn = 0; dn < shown; dn++) {
    const da = player.droneAngle + (dn * Math.PI * 2) / shown;
    const dx = player.x + Math.cos(da) * 45;
    const dy = player.y + Math.sin(da) * 45;
    // Link line back to the ship.
    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(dx, dy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(da);
    // Hex mini-ship hull.
    drawPolygonPath(ctx, 6, 8.5, 0);
    ctx.fillStyle = "#060a14";
    ctx.fill();
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Nose + muzzle dot.
    ctx.beginPath();
    ctx.moveTo(11, 0); ctx.lineTo(2, -4.5); ctx.lineTo(2, 4.5);
    ctx.closePath();
    ctx.fillStyle = pal.primary;
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(11.5, 0, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Tier pips under the drone.
    ctx.fillStyle = pal.light;
    for (let p = 0; p < tierPips; p++) {
      ctx.beginPath();
      ctx.arc(dx + (p - (tierPips - 1) / 2) * 6, dy + 14, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function draw() {
  clearCanvasFrame(); // reset leaked state + full opaque clear
  if (state === "MENU" || !player) return;

  if (typeof MP !== "undefined" && MP.active) {
    MP.draw();
    return;
  }

  const vfxTier = typeof window !== "undefined" ? (window.__neonVfxTier || 0) : 0;
  const qualityLow = vfxTier >= 2;
  const glowOn = !!SaveSys.data.settings.neonGlow && vfxTier === 0;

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

  // Viewport culling (90px margin) for entities/particles/bullets.
  const inView = (x, y) =>
    x >= camX - 90 && x <= camX + W + 90 && y >= camY - 90 && y <= camY + H + 90;

  ctx.save();
  ctx.strokeStyle = glowOn ? "rgba(0,243,255,.05)" : "rgba(0,243,255,.03)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.max(0, Math.floor((camX - 90) / 100) * 100); x <= Math.min(MAP_SIZE, camX + W + 90); x += 100) { ctx.moveTo(x, Math.max(0, camY - 90)); ctx.lineTo(x, Math.min(MAP_SIZE, camY + H + 90)); }
  for (let y = Math.max(0, Math.floor((camY - 90) / 100) * 100); y <= Math.min(MAP_SIZE, camY + H + 90); y += 100) { ctx.moveTo(Math.max(0, camX - 90), y); ctx.lineTo(Math.min(MAP_SIZE, camX + W + 90), y); }
  ctx.stroke();
  ctx.strokeStyle = "#ff0055";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, MAP_SIZE, MAP_SIZE);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = glowOn ? "rgba(184,41,255,.16)" : "rgba(184,41,255,.08)";
  ctx.lineWidth = 2;
  const cell = MAP_SIZE / GRID_DIV;
  for (let i = 1; i < GRID_DIV; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, MAP_SIZE); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(MAP_SIZE, i * cell); ctx.stroke();
  }
  ctx.restore();

  gems.forEach(g => {
    if (!inView(g.x, g.y)) return;
    ctx.fillStyle = "rgba(0,0,0,.3)";
    ctx.beginPath();
    ctx.ellipse(g.x, g.y + g.r * 0.7, g.r * 0.9, g.r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = g.type === "XP" ? "#00f3ff" : "#ffee00";
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.fill();
  });

  obstacles.forEach(o => {
    if (!inView(o.x, o.y)) return;
    if (window.NeonDecor?.renderObstacle) {
      window.NeonDecor.renderObstacle(ctx, o, !glowOn);
    } else {
      ctx.fillStyle = "rgba(255,128,255,.35)";
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill();
    }
  });

  afterimages.forEach(a => {
    if (!inView(a.x, a.y)) return;
    ctx.save();
    ctx.translate(a.x, a.y); ctx.rotate(a.angle);
    ctx.globalAlpha = a.alpha;
    ctx.fillStyle = player.skinColor;
    if (window.NeonDecor?.drawShipModel) { window.NeonDecor.drawShipModel(ctx, getSelectedSkinObj().model || "vanguard", player.skinColor, player.r); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(player.r,0); ctx.lineTo(-player.r,player.r*.7); ctx.lineTo(-player.r,-player.r*.7); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  });

  enemies.forEach(e => {
    if (!inView(e.x, e.y)) return;
    if (window.NeonDecor && window.NeonDecor.renderEnemy) {
      window.NeonDecor.renderEnemy(ctx, e, !glowOn);
    } else {
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
    }
    if (e.hp < e.maxHp) {
      ctx.fillStyle = "rgba(0,0,0,.5)";
      ctx.fillRect(e.x - 10, e.y - e.r - 8, 20, 3);
      ctx.fillStyle = "#ff0055";
      ctx.fillRect(e.x - 10, e.y - e.r - 8, 20 * Math.max(0, e.hp / e.maxHp), 3);
    }
  });

  const currentSkin = getSelectedSkinObj();
  if (window.NeonDecor && window.NeonDecor.renderPlayerShip) {
    window.NeonDecor.renderPlayerShip(ctx, player, currentSkin, null, !glowOn, player.dashActive > 0);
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
      flash ? currentPlanePalette().light : currentPlanePalette().primary, flash ? ParrySys.flashTick / 16 : 0.9,
      flash ? 0.35 : 0.12 + Math.sin(performance.now() * 0.05) * 0.04, null, !glowOn);
    ctx.restore();
  }

  // Player bullets (trail/glow drop out on low quality / glow off).
  const bulletOpts = { lowGlow: !glowOn, glow: !!SaveSys.data.settings.neonGlow, quality: qualityLow ? "low" : "high",
    tier: vfxTier, density: bullets.length };
  bullets.forEach(b => {
    if (!inView(b.x, b.y)) return;
    const frac = b.power0 ? Math.max(0, Math.min(1, (b.cancelHp ?? b.power0) / b.power0)) : 1;
    ctx.save();
    ctx.globalAlpha = 0.45 + 0.55 * frac;
    renderBulletShape(ctx, { ...b, r: (b.visualR || b.r) * (0.55 + 0.45 * frac) }, bulletOpts);
    ctx.restore();
  });

  // --- VFX layer, all before enemy bullets ---
  particles.slice(-[180,130,80,45][vfxTier]).forEach(p => {
    if (!inView(p.x, p.y)) return;
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  });
  shockwaves.slice(-[18,14,9,5][vfxTier]).forEach(s => {
    if (!inView(s.x, s.y)) return;
    if (glowOn) {
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha)) * 0.3;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha));
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  });
  drawLightningBolts(glowOn);
  drawTrailSegs(inView, glowOn);
  drawVampMotes(glowOn);
  drawMuzzleFlashes(glowOn);
  drawOrbitals(glowOn);
  drawDrones(glowOn);

  // Enemy bullets last among entities: dark outline + hot core so
  // they stay readable over every VFX layer.
  enemyBullets.forEach(b => {
    if (!inView(b.x, b.y)) return;
    const efrac = b.power0 ? Math.max(0, Math.min(1, (b.cancelHp ?? b.power0) / b.power0)) : 1;
    ctx.save();
    ctx.globalAlpha = 0.45 + 0.55 * efrac;
    const er = b.r * (0.55 + 0.45 * efrac);
    if (glowOn) {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = b.color || "#ff0055";
      ctx.beginPath(); ctx.arc(b.x, b.y, er * 1.65, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = b.color || "#ff0055";
    ctx.beginPath(); ctx.arc(b.x, b.y, er, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(4,6,12,.85)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(b.x, b.y, er * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });

  floatTexts.forEach(f => {
    if (!inView(f.x, f.y)) return;
    ctx.fillStyle = f.color;
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.font = "700 12px 'Share Tech Mono', Orbitron, 'Noto Sans TC', monospace";
    ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(4,6,12,.85)"; ctx.lineWidth = 3;
    ctx.strokeText(f.txt, f.x, f.y);
    ctx.fillText(f.txt, f.x, f.y);
    ctx.globalAlpha = 1;
  });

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
