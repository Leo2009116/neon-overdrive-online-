(function () {
  const style = document.createElement("style");
  style.id = "neon-decor-theme";
  style.textContent = `
    :root{
      --bg-main:#04060c; --bg-panel:rgba(6,10,20,.95); --bg-card:rgba(12,18,34,.9);
      --border-subtle:rgba(0,243,255,.35); --accent:#00f3ff;
      --neon-pink:#ff007f; --success:#00ff9d; --warning:#ffee00;
      --danger:#ff0055; --purple:#b829ff;
    }
  `;
  document.head.appendChild(style);

  function drawPoly(ctx, sides, radius, rot = 0) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * Math.PI * 2) / sides;
      const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawGroundShadow(ctx, x, y, r, alpha = 0.28) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.78, r * 0.92, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGlowStroke(ctx, color, width, glowWidth, lowGlow) {
    if (!lowGlow) {
      ctx.save();
      ctx.strokeStyle = color; ctx.globalAlpha = 0.22; ctx.lineWidth = glowWidth;
      ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }

  function drawShipModel(ctx, model, accent, r) {
    ctx.beginPath();
    switch (model) {
      case "starlight":
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6 - Math.PI / 2;
          const rad = i % 2 === 0 ? r * 1.25 : r * 0.55;
          const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); break;
      case "void":
        // Angular void shard hull — no circular ring silhouette.
        ctx.moveTo(r * 1.3, 0); ctx.lineTo(r * 0.25, -r * 0.72);
        ctx.lineTo(-r * 0.55, -r * 1.05); ctx.lineTo(-r * 0.35, -r * 0.28);
        ctx.lineTo(-r * 1.05, 0); ctx.lineTo(-r * 0.35, r * 0.28);
        ctx.lineTo(-r * 0.55, r * 1.05); ctx.lineTo(r * 0.25, r * 0.72);
        ctx.closePath();
        ctx.moveTo(r * 0.55, 0); ctx.lineTo(0, -r * 0.38);
        ctx.lineTo(-r * 0.55, 0); ctx.lineTo(0, r * 0.38);
        ctx.closePath(); break;
      case "tempest":
        ctx.moveTo(r * 1.3, 0); ctx.lineTo(-r * 0.3, -r * 0.9);
        ctx.lineTo(-r * 0.05, 0); ctx.lineTo(-r * 0.3, r * 0.9);
        ctx.closePath(); ctx.moveTo(-r * 0.95, 0); ctx.lineTo(r * 0.05, 0); break;
      case "nova":
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const rad = i % 2 === 0 ? r * 1.3 : r * 0.5;
          const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); break;
      case "phantom":
        ctx.moveTo(r * 1.25, 0); ctx.lineTo(0, -r * 0.95);
        ctx.lineTo(-r * 0.85, 0); ctx.lineTo(0, r * 0.95);
        ctx.closePath(); break;
      case "crimson":
        ctx.moveTo(r * 1.35, 0); ctx.lineTo(-r * 0.55, -r * 0.85);
        ctx.lineTo(-r * 0.2, 0); ctx.lineTo(-r * 0.55, r * 0.85);
        ctx.closePath(); break;
      case "gold": drawPoly(ctx, 6, r * 1.1, Math.PI / 6); break;
      case "emerald":
        ctx.moveTo(r * 1.1, 0); ctx.lineTo(-r * 0.2, -r * 0.95);
        ctx.lineTo(-r * 0.85, -r * 0.35); ctx.lineTo(-r * 0.45, 0);
        ctx.lineTo(-r * 0.85, r * 0.35); ctx.lineTo(-r * 0.2, r * 0.95);
        ctx.closePath(); break;
      default:
        ctx.moveTo(r * 1.25, 0); ctx.lineTo(-r * 0.75, -r * 0.75);
        ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r * 0.75, r * 0.75);
        ctx.closePath(); break;
    }
  }


  // Growth appearance: stage 0-5 from run level + constellation.
  // Each plane evolves differently: wing shape, halo, trail, decals.
  const GROWTH = {
    vanguard:{wing:"swept",trail:"#00f3ff"}, phantom:{wing:"bat",trail:"#b829ff"},
    crimson:{wing:"blade",trail:"#ff0055"}, gold:{wing:"crown",trail:"#ffee00"},
    emerald:{wing:"leaf",trail:"#00ff9d"}, starlight:{wing:"star",trail:"#ffdd00"},
    void:{wing:"shard",trail:"#b829ff"}, tempest:{wing:"bolt",trail:"#00f3ff"},
    nova:{wing:"petal",trail:"#ff80bf"}
  };
  function growthStage(p){ const lvl=p.lvl||1, cons=p.cons||p.consLvl||0;
    return Math.max(0,Math.min(5,Math.floor((lvl-1)/3)+Math.ceil(cons/2))); }
  function drawGrowth(ctx,model,accent,r,stage,now){
    if(stage<=0) return; const g=GROWTH[model]||GROWTH.vanguard;
    const s=1+stage*0.07;
    // engine trail flames
    ctx.save(); ctx.globalAlpha=.55; ctx.fillStyle=g.trail;
    for(const side of[-1,1]){ ctx.beginPath();
      ctx.moveTo(-r*.7,side*r*.35); ctx.lineTo(-r*(1.1+stage*.28+Math.sin(now*.02+side)*.15),side*r*.12);
      ctx.lineTo(-r*.7,side*r*.05); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    // evolved wings per plane
    ctx.save(); ctx.strokeStyle=accent; ctx.lineWidth=2; ctx.shadowColor=accent; ctx.shadowBlur=8;
    for(const side of[-1,1]){ ctx.beginPath();
      if(g.wing==="bat"){ ctx.moveTo(0,side*r*.5); ctx.quadraticCurveTo(-r*.6,side*r*(1.2+stage*.18),-r*1.25,side*r*.75); ctx.quadraticCurveTo(-r*.7,side*r*.95,-r*.35,side*r*.55); }
      else if(g.wing==="shard"){ ctx.moveTo(r*.35,side*r*.45); ctx.lineTo(-r*.25,side*r*(1.05+stage*.14)); ctx.lineTo(-r*.75,side*r*.72); ctx.lineTo(-r*.95,side*r*1.12); ctx.lineTo(-r*.35,side*r*.42); }
      else if(g.wing==="bolt"){ ctx.moveTo(r*.2,side*r*.5); ctx.lineTo(-r*.5,side*r*(1.15+stage*.15)); ctx.lineTo(-r*.15,side*r*.8); ctx.lineTo(-r*1.05,side*r*1.05); }
      else if(g.wing==="crown"||g.wing==="star"){ for(let i=0;i<stage+1;i++){ const x=-r*.2-i*r*.28; ctx.moveTo(x,side*r*.55); ctx.lineTo(x-r*.18,side*r*(1.05+stage*.1)); ctx.lineTo(x-r*.36,side*r*.55);} }
      else { ctx.moveTo(r*.25,side*r*.45); ctx.lineTo(-r*(.75+stage*.14),side*r*(1.05+stage*.14)); ctx.lineTo(-r*.55,side*r*.4); }
      ctx.stroke(); }
    ctx.restore();
    if(stage>=3){ // angular evolution chevrons — deliberately no halo ring
      ctx.save(); ctx.strokeStyle=g.trail; ctx.globalAlpha=.75; ctx.lineWidth=1.8;
      ctx.shadowColor=g.trail; ctx.shadowBlur=10;
      for(const side of[-1,1]){ ctx.beginPath();
        ctx.moveTo(-r*.55,side*r*.62); ctx.lineTo(-r*1.05,side*r*(1.18+stage*.07));
        ctx.lineTo(-r*1.28,side*r*.88); ctx.stroke(); }
      ctx.restore(); }
    if(stage>=5){ // diamond sparks at wing tips, not orbiting dots
      ctx.save(); ctx.fillStyle="#fff"; ctx.shadowColor=accent; ctx.shadowBlur=14;
      for(const side of[-1,1]){ const x=-r*1.18, y=side*r*1.18, d=3.2+Math.sin(now*.01+side)*.7;
        ctx.beginPath(); ctx.moveTo(x,y-d); ctx.lineTo(x+d,y); ctx.lineTo(x,y+d); ctx.lineTo(x-d,y);
        ctx.closePath(); ctx.fill(); } ctx.restore(); }
    return s;
  }


  // Shield color follows each plane's own palette. Variants are
  // distinct per plane where base hull colors repeat (phantom/void,
  // vanguard/tempest, gold/starlight).
  const SHIELD_COLORS = {
    vanguard: "#00f3ff", phantom: "#b829ff", crimson: "#ff0055",
    gold: "#ffee00", emerald: "#00ff9d", starlight: "#fff3b0",
    void: "#7c3aed", tempest: "#38bdf8", nova: "#ff80bf"
  };
  function shieldColorFor(model) {
    return SHIELD_COLORS[model] || SHIELD_COLORS.vanguard;
  }

  // Shield follows the plane silhouette: a scaled hull outline plus a
  // miniature hull-shaped core. No circular bubble/ring for any plane.
  // Inner outline = plane color; optional outer accent = team color
  // (multiplayer readability without hiding the plane's identity).
  function drawShieldOutline(ctx, model, r, color, alpha = 0.9, pulse = 0, teamColor = null) {
    const planeColor = color || shieldColorFor(model);
    ctx.save();
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = planeColor;
    ctx.shadowColor = planeColor; ctx.shadowBlur = 10;
    ctx.lineWidth = 2;
    drawShipModel(ctx, model, planeColor, r * (1.28 + pulse));
    ctx.stroke();
    const outer = teamColor || planeColor;
    ctx.globalAlpha = alpha * (teamColor ? 0.38 : 0.45);
    ctx.strokeStyle = outer;
    ctx.shadowColor = outer; ctx.shadowBlur = 8;
    ctx.lineWidth = 1.2;
    drawShipModel(ctx, model, outer, r * (1.48 + pulse));
    ctx.stroke();
    ctx.restore();
  }
  function drawPlaneCore(ctx, model, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = 10;
    drawShipModel(ctx, model, color, r * 0.24);
    ctx.fill();
    ctx.restore();
  }

  window.NeonDecor = {
    growthStage, GROWTH, SHIELD_COLORS, shieldColorFor,
    drawShieldOutline, drawPlaneCore, drawShipModel,
    maxDpr: 3,
    bgColor: "#04060c",
    buildingColors: { TURRET: "#ff0055", TESLA: "#00f3ff", HEAL: "#00ff9d", MINER: "#ffee00", WALL: "#38bdf8", VORTEX: "#b829ff" },

    renderPlayerShip(ctx, player, skin, diy, lowGlow, isInvincible) {
      drawGroundShadow(ctx, player.x, player.y, player.r || 16, 0.32);
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.scale(1, 0.86);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const accent = isInvincible ? "#ffee00" : (skin.color || player.skinColor || "#00f3ff");
      const stage = growthStage(player);
      drawGrowth(ctx, skin.model || "vanguard", accent, player.r || 16, stage, performance.now());
      ctx.scale(1 + stage * 0.05, 1 + stage * 0.05);
      drawShipModel(ctx, skin.model || "vanguard", accent, player.r || 16);
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawGlowStroke(ctx, accent, 2.2, 6, lowGlow);
      const shieldCol = shieldColorFor(skin.model || skin.id || "vanguard");
      drawPlaneCore(ctx, skin.model || "vanguard", player.r || 16, shieldCol);
      if (player.shield > 0) {
        const pulse = Math.sin(performance.now() * 0.008) * 0.025;
        drawShieldOutline(ctx, skin.model || "vanguard",
          (player.r || 16) * (1 + stage * 0.05), shieldCol, 0.92, pulse);
      }
      ctx.restore();
    },

    renderBuilding(ctx, b, diyShape = "HEX", diyTurretColor = "#00ff9d", lowGlow = false) {
      const accent = b.hitFlash > 0 ? "#fff"
        : (b.type === "TURRET" ? (diyTurretColor || "#ff0055") : (this.buildingColors[b.type] || "#00f3ff"));
      const sides = diyShape === "OCTA" ? 8 : diyShape === "TRI" ? 3 : 6;
      const baseRadius = b.r || 20;
      const timeSec = (b.tick || 0) * 0.05;
      const baseRot = sides === 3 ? -Math.PI / 2 : sides === 8 ? Math.PI / 8 : 0;

      drawGroundShadow(ctx, b.x, b.y, baseRadius, 0.3);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(1, 0.9);
      ctx.lineJoin = "round"; ctx.lineCap = "round";

      drawPoly(ctx, sides, baseRadius, baseRot);
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawGlowStroke(ctx, accent, 2, 5.5, lowGlow);

      if (b.type === "TURRET") {
        ctx.save();
        ctx.rotate(b.aimAngle || 0);
        const recoil = Math.max(0, b.recoil || 0) * 4;
        ctx.beginPath();
        ctx.moveTo(4 - recoil, 0); ctx.lineTo(baseRadius + 7 - recoil, 0);
        if (!lowGlow) {
          ctx.strokeStyle = accent; ctx.globalAlpha = 0.3; ctx.lineWidth = 7; ctx.stroke(); ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = "#060a14"; ctx.fill();
        ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      } else if (b.type === "TESLA") {
        ctx.beginPath(); ctx.arc(0, 0, 9 + Math.sin(timeSec * 3) * 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = accent; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = "#fff"; ctx.fill();
      } else if (b.type === "HEAL") {
        const s = 7.5;
        ctx.beginPath();
        ctx.moveTo(-s, 0); ctx.lineTo(s, 0);
        ctx.moveTo(0, -s); ctx.lineTo(0, s);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 3.2; ctx.stroke();
      } else if (b.type === "MINER") {
        ctx.save(); ctx.rotate(timeSec * 0.9);
        drawPoly(ctx, 4, 8.5, 0);
        ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      } else if (b.type === "WALL") {
        drawPoly(ctx, sides, baseRadius * 0.62, baseRot);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.stroke();
      } else if (b.type === "VORTEX") {
        ctx.save(); ctx.rotate(-timeSec * 2);
        for (let i = 0; i < 2; i++) {
          const a = i * Math.PI;
          ctx.beginPath(); ctx.arc(0, 0, 9.5, a, a + 1.8);
          ctx.strokeStyle = i === 0 ? accent : "#ff007f";
          ctx.lineWidth = 2.2; ctx.stroke();
        }
        ctx.restore();
      }

      if (b.hp < b.maxHp) {
        const barW = 26, barH = 3;
        const pct = Math.max(0, Math.min(1, b.hp / b.maxHp));
        ctx.fillStyle = "rgba(6,10,20,.9)";
        ctx.fillRect(-barW / 2, -baseRadius - 9, barW, barH);
        ctx.fillStyle = pct > 0.5 ? "#00ff9d" : pct > 0.25 ? "#ffee00" : "#ff0055";
        ctx.fillRect(-barW / 2, -baseRadius - 9, barW * pct, barH);
      }
      ctx.restore();
    },

    renderEnemy(ctx, e, lowGlow) {
      drawGroundShadow(ctx, e.x, e.y, e.r || 14, 0.26);
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.angle || 0);
      ctx.scale(1, 0.88);
      ctx.lineJoin = "round";
      const eCol = e.stunTick > 0 ? "#64748b" : (e.color || "#ff0055");
      ctx.beginPath();
      if (e.type === "BOSS") {
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          const rad = k % 2 === 0 ? e.r : e.r * 0.65;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
      } else if (e.type === "SPEEDER") {
        ctx.moveTo(e.r * 1.15, 0); ctx.lineTo(-e.r, -e.r * 0.8);
        ctx.lineTo(-e.r * 0.45, 0); ctx.lineTo(-e.r, e.r * 0.8);
        ctx.closePath();
      } else if (e.type === "TANK") {
        drawPoly(ctx, 6, e.r, 0);
      } else if (e.type === "SNIPER") {
        drawPoly(ctx, 4, e.r * 1.1, 0);
      } else {
        ctx.arc(0, 0, e.r, 0, Math.PI * 2);
      }
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawGlowStroke(ctx, eCol, 2, 5, lowGlow);
      ctx.restore();
    },

    renderRemotePlayer(ctx, p, lowGlow) {
      drawGroundShadow(ctx, p.x, p.y, MP_CONFIG.PLAYER_RADIUS, 0.32);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle || 0);
      ctx.scale(1, 0.86);
      ctx.lineJoin = "round";
      const teamCol = p.team === "red" ? "#ff0055" : "#00aaff";
      // Plane identity first: hull/core/shield in the plane's own
      // color; team stays readable via name/HP + shield outer accent.
      const planeCol = p.skinColor || shieldColorFor(p.skin || "vanguard");
      const shieldCol = shieldColorFor(p.skin || "vanguard");
      const stage = growthStage(p);
      drawGrowth(ctx, p.skin || "vanguard", planeCol, 16, stage, performance.now());
      ctx.scale(1 + stage * 0.05, 1 + stage * 0.05);
      drawShipModel(ctx, p.skin || "vanguard", planeCol, 16);
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawGlowStroke(ctx, planeCol, 2.2, 6, lowGlow);
      drawPlaneCore(ctx, p.skin || "vanguard", 16, shieldCol);
      if (p.shield > 0) {
        const pulse = Math.sin(performance.now() * 0.008) * 0.025;
        drawShieldOutline(ctx, p.skin || "vanguard",
          16 * (1 + stage * 0.05), shieldCol, 0.92, pulse, teamCol);
      }
      ctx.restore();
      ctx.save();
      ctx.fillStyle = teamCol;
      ctx.font = "700 11px Orbitron, 'Noto Sans TC', sans-serif";
      ctx.shadowColor = teamCol; ctx.shadowBlur = 8;
      ctx.textAlign = "center";
      ctx.fillText(p.name || "???", p.x, p.y - MP_CONFIG.PLAYER_RADIUS - 10);
      ctx.shadowBlur = 0;
      const maxHp = p.maxHp || MP_CONFIG.PLAYER_HP;
      if (p.hp < maxHp) {
        const bw = 34, bh = 4;
        ctx.fillStyle = "rgba(0,0,0,.7)";
        ctx.fillRect(p.x - bw / 2, p.y - MP_CONFIG.PLAYER_RADIUS - 7, bw, bh);
        ctx.fillStyle = teamCol;
        ctx.fillRect(p.x - bw / 2, p.y - MP_CONFIG.PLAYER_RADIUS - 7,
          bw * Math.max(0, Math.min(1, p.hp / maxHp)), bh);
      }
      ctx.restore();
    },

    renderObstacle(ctx, o, lowGlow) {
      drawGroundShadow(ctx, o.x, o.y, o.r, 0.4);
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.scale(1, 0.9);
      drawPoly(ctx, 6, o.r, Math.PI / 6);
      ctx.fillStyle = "#0a1220";
      ctx.fill();
      drawGlowStroke(ctx, "#ff80ff", 2.5, 8, lowGlow);
      drawPoly(ctx, 6, o.r * 0.6, Math.PI / 6);
      ctx.strokeStyle = "rgba(255,128,255,.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  };
})();