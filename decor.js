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
  function drawGrowth(ctx,model,accent,r,stage,now,lowGlow){
    if(stage<=0) return; const g=GROWTH[model]||GROWTH.vanguard;
    const s=1+stage*0.07;
    // engine trail flames
    ctx.save(); ctx.globalAlpha=.75; ctx.fillStyle=shieldColorFor(model);
    for(const side of[-1,1]){ ctx.beginPath();
      ctx.moveTo(-r*.7,side*r*.35); ctx.lineTo(-r*(1.1+stage*.28+Math.sin(now*.02+side)*.15),side*r*.12);
      ctx.lineTo(-r*.7,side*r*.05); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    // evolved wings per plane
    ctx.save(); ctx.strokeStyle=accent; ctx.lineWidth=2; ctx.shadowColor=accent; ctx.shadowBlur=lowGlow?0:8;
    for(const side of[-1,1]){ ctx.beginPath();
      if(g.wing==="bat"){ ctx.moveTo(0,side*r*.5); ctx.quadraticCurveTo(-r*.6,side*r*(1.2+stage*.18),-r*1.25,side*r*.75); ctx.quadraticCurveTo(-r*.7,side*r*.95,-r*.35,side*r*.55); }
      else if(g.wing==="shard"){ ctx.moveTo(r*.35,side*r*.45); ctx.lineTo(-r*.25,side*r*(1.05+stage*.14)); ctx.lineTo(-r*.75,side*r*.72); ctx.lineTo(-r*.95,side*r*1.12); ctx.lineTo(-r*.35,side*r*.42); }
      else if(g.wing==="bolt"){ ctx.moveTo(r*.2,side*r*.5); ctx.lineTo(-r*.5,side*r*(1.15+stage*.15)); ctx.lineTo(-r*.15,side*r*.8); ctx.lineTo(-r*1.05,side*r*1.05); }
      else if(g.wing==="crown"||g.wing==="star"){ for(let i=0;i<stage+1;i++){ const x=-r*.2-i*r*.28; ctx.moveTo(x,side*r*.55); ctx.lineTo(x-r*.18,side*r*(1.05+stage*.1)); ctx.lineTo(x-r*.36,side*r*.55);} }
      else { ctx.moveTo(r*.25,side*r*.45); ctx.lineTo(-r*(.75+stage*.14),side*r*(1.05+stage*.14)); ctx.lineTo(-r*.55,side*r*.4); }
      ctx.stroke(); }
    ctx.restore();
    if(stage>=3){ // angular evolution chevrons — deliberately no halo ring
      ctx.save(); ctx.strokeStyle=shieldColorFor(model); ctx.globalAlpha=.65; ctx.lineWidth=1.6;
      ctx.shadowColor=shieldColorFor(model); ctx.shadowBlur=lowGlow?0:6;
      for(const side of[-1,1]){ ctx.beginPath();
        ctx.moveTo(-r*.55,side*r*.62); ctx.lineTo(-r*1.05,side*r*(1.18+stage*.07));
        ctx.lineTo(-r*1.28,side*r*.88); ctx.stroke(); }
      ctx.restore(); }
    if(stage>=5){ // diamond sparks at wing tips, not orbiting dots
      ctx.save(); ctx.fillStyle="#fff"; ctx.shadowColor=accent; ctx.shadowBlur=lowGlow?0:14;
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
  function parseHex(color) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(color || ""));
    if (!m) return [0, 243, 255];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function toHex(rgb) {
    return "#" + rgb.map(v => Math.max(0, Math.min(255, Math.round(v)))
      .toString(16).padStart(2, "0")).join("");
  }
  function mixColor(a, b, t) {
    const A = parseHex(a), B = parseHex(b);
    return toHex(A.map((v, i) => v + (B[i] - v) * Math.max(0, Math.min(1, t))));
  }
  function withAlpha(color, alpha) {
    const [r, g, b] = parseHex(color);
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
  }
  // One identity palette per plane. The shield seed is distinct for
  // all nine hulls (unlike a few repeated hull colors), so every
  // skill can share the plane color and differ by shape/motion.
  const _paletteCache = new Map(); // bounded: bullet render calls this per bullet/frame
  function paletteFromColor(seed) {
    const key = String(seed || "");
    const hit = _paletteCache.get(key);
    if (hit) return hit;
    const primary = toHex(parseHex(seed));
    const pal = {
      primary,
      light: mixColor(primary, "#ffffff", 0.48),
      deep: mixColor(primary, "#02040a", 0.58),
      glow: withAlpha(primary, 0.34),
      faint: withAlpha(primary, 0.13),
      core: "#ffffff"
    };
    if (_paletteCache.size > 64) _paletteCache.clear();
    _paletteCache.set(key, pal);
    return pal;
  }
  function paletteFor(model) { return paletteFromColor(shieldColorFor(model)); }

  // Shield follows the plane silhouette: a scaled hull outline plus a
  // miniature hull-shaped core. No circular bubble/ring for any plane.
  // Inner outline = plane color; optional outer accent = team color
  // (multiplayer readability without hiding the plane's identity).
  function drawShieldOutline(ctx, model, r, color, alpha = 0.9, pulse = 0, teamColor = null, lowGlow = false) {
    const planeColor = color || shieldColorFor(model);
    ctx.save();
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = planeColor;
    ctx.shadowColor = planeColor; ctx.shadowBlur = lowGlow ? 0 : 14;
    ctx.lineWidth = 3;
    drawShipModel(ctx, model, planeColor, r * (1.28 + pulse));
    ctx.stroke();
    const outer = teamColor || planeColor;
    ctx.globalAlpha = alpha * (teamColor ? 0.5 : 0.6);
    ctx.strokeStyle = outer;
    ctx.shadowColor = outer; ctx.shadowBlur = lowGlow ? 0 : 10;
    ctx.lineWidth = 1.8;
    drawShipModel(ctx, model, outer, r * (1.48 + pulse));
    ctx.stroke();
    ctx.restore();
  }
  function drawPlaneCore(ctx, model, r, color, lowGlow = false) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = lowGlow ? 0 : 16;
    drawShipModel(ctx, model, color, r * 0.32);
    ctx.fill();
    ctx.fillStyle = "#fff";
    drawShipModel(ctx, model, "#fff", r * 0.13);
    ctx.fill();
    ctx.restore();
  }
  // Heavier hull: armor layers + spine + canopy + always-on engine
  // flames. Silhouette-following only — no ring around the plane.
  // lowGlow (VFX tier>=2 / glow off) skips flames' outer layer.
  function drawArmorLayers(ctx, model, accent, r, stage, lowGlow) {
    const pal = paletteFor(model);
    const now = performance.now();
    // Engine flames (flicker; longer with growth stage).
    ctx.save();
    for (const side of [-1, 1]) {
      const flick = Math.sin(now * 0.045 + side * 2.1) * 0.16;
      const len = r * (1.15 + stage * 0.16 + flick);
      ctx.globalAlpha = lowGlow ? 0.55 : 0.8;
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, side * r * 0.34);
      ctx.lineTo(-r * 0.55 - len, side * r * 0.1);
      ctx.lineTo(-r * 0.55, side * r * 0.02);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = pal.light;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, side * r * 0.24);
      ctx.lineTo(-r * 0.55 - len * 0.55, side * r * 0.1);
      ctx.lineTo(-r * 0.55, side * r * 0.05);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // Inner armor plate (scaled hull, deep fill + light edge).
    drawShipModel(ctx, model, accent, r * 0.68);
    ctx.fillStyle = pal.deep; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.light; ctx.lineWidth = 1.4; ctx.stroke();
    // Spine + canopy diamond + wing chevrons.
    ctx.save();
    ctx.strokeStyle = pal.light; ctx.lineWidth = 2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(r * 1.05, 0); ctx.lineTo(-r * 0.55, 0); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(r * 0.52, 0); ctx.lineTo(r * 0.18, -r * 0.2);
    ctx.lineTo(-r * 0.08, 0); ctx.lineTo(r * 0.18, r * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 2.2;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.1, side * r * 0.42);
      ctx.lineTo(-r * 0.62, side * r * 0.82);
      ctx.lineTo(-r * 0.78, side * r * 0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Enemy hull silhouette path (shared by renderEnemy + cast shadow).
  function enemyHullPath(ctx, e) {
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
      // Default grunt: dart hull with swept wings.
      ctx.moveTo(e.r * 1.25, 0);
      ctx.lineTo(-e.r * 0.35, -e.r * 0.55);
      ctx.lineTo(-e.r * 1.05, -e.r * 1.05);
      ctx.lineTo(-e.r * 0.7, 0);
      ctx.lineTo(-e.r * 1.05, e.r * 1.05);
      ctx.lineTo(-e.r * 0.35, e.r * 0.55);
      ctx.closePath();
    }
  }

  // Directional cast shadow for the fake-lighting layer: the hull
  // silhouette offset away from the map's key light, squashed onto
  // the ground plane. Two flat layers fake the penumbra — no blur,
  // no shadowBlur. kind: "ship" (model/skin) | "enemy" | "obstacle"
  // | "round" (barrels/chests). Caller gates on glow/quality.
  function drawCastShadow(ctx, kind, ent, dx, dy, alpha = 0.34) {
    if (!ent || !Number.isFinite(ent.x) || !Number.isFinite(ent.y)) return;
    const r = ent.r || ent.radius || 16;
    const path = scale => {
      if (kind === "ship") drawShipModel(ctx, ent.model || ent.skin || ent.skinId || "vanguard", "#000", r * scale);
      else if (kind === "enemy") enemyHullPath(ctx, { ...ent, r: r * scale });
      else if (kind === "obstacle") drawPoly(ctx, 6, r * scale, Math.PI / 6);
      else { ctx.beginPath(); ctx.arc(0, 0, r * scale, 0, Math.PI * 2); }
    };
    ctx.save();
    ctx.fillStyle = "#01030a";
    // Penumbra: larger, further, fainter.
    ctx.save();
    ctx.translate(ent.x + dx * 1.7, ent.y + dy * 1.7 + r * 0.34);
    ctx.rotate(ent.angle || 0); ctx.scale(1.08, 0.8);
    ctx.globalAlpha = alpha * 0.38;
    path(1.06); ctx.fill();
    ctx.restore();
    // Umbra: tight hull shape.
    ctx.translate(ent.x + dx, ent.y + dy + r * 0.3);
    ctx.rotate(ent.angle || 0); ctx.scale(1, 0.84);
    ctx.globalAlpha = alpha;
    path(1); ctx.fill();
    ctx.restore();
  }

  window.NeonDecor = {
    growthStage, GROWTH, SHIELD_COLORS, shieldColorFor, paletteFor, paletteFromColor, mixColor, withAlpha,
    drawShieldOutline, drawPlaneCore, drawShipModel, enemyHullPath, drawCastShadow,
    maxDpr: 2.5,
    bgColor: "#04060c",

    renderPlayerShip(ctx, player, skin, _legacy, lowGlow, isInvincible) {
      drawGroundShadow(ctx, player.x, player.y, player.r || 16, 0.32);
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.scale(1, 0.86);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const accent = isInvincible ? paletteFor(skin.model || skin.id).light : paletteFor(skin.model || skin.id || "vanguard").primary;
      const stage = growthStage(player);
      drawGrowth(ctx, skin.model || "vanguard", accent, player.r || 16, stage, performance.now(), lowGlow);
      ctx.scale(1 + stage * 0.05, 1 + stage * 0.05);
      drawShipModel(ctx, skin.model || "vanguard", accent, player.r || 16);
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawGlowStroke(ctx, accent, 3, 9, lowGlow);
      drawArmorLayers(ctx, skin.model || "vanguard", accent, player.r || 16, stage, lowGlow);
      const shieldCol = shieldColorFor(skin.model || skin.id || "vanguard");
      drawPlaneCore(ctx, skin.model || "vanguard", player.r || 16, shieldCol, lowGlow);
      if (player.shield > 0) {
        const pulse = Math.sin(performance.now() * 0.008) * 0.025;
        drawShieldOutline(ctx, skin.model || "vanguard",
          (player.r || 16) * (1 + stage * 0.05), shieldCol, 0.92, pulse, null, lowGlow);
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
      enemyHullPath(ctx, e);
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawGlowStroke(ctx, eCol, 2, 5, lowGlow);
      // Cockpit core so heading reads at a glance.
      ctx.beginPath(); ctx.arc(e.r * 0.25, 0, Math.max(2, e.r * 0.22), 0, Math.PI * 2);
      ctx.fillStyle = eCol; ctx.fill();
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
      const planeCol = paletteFor(p.skin || "vanguard").primary;
      const shieldCol = shieldColorFor(p.skin || "vanguard");
      const stage = growthStage(p);
      drawGrowth(ctx, p.skin || "vanguard", planeCol, 16, stage, performance.now(), lowGlow);
      ctx.scale(1 + stage * 0.05, 1 + stage * 0.05);
      drawShipModel(ctx, p.skin || "vanguard", planeCol, 16);
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawGlowStroke(ctx, planeCol, 3, 9, lowGlow);
      drawArmorLayers(ctx, p.skin || "vanguard", planeCol, 16, stage, lowGlow);
      drawPlaneCore(ctx, p.skin || "vanguard", 16, shieldCol, lowGlow);
      if (p.shield > 0) {
        const pulse = Math.sin(performance.now() * 0.008) * 0.025;
        drawShieldOutline(ctx, p.skin || "vanguard",
          16 * (1 + stage * 0.05), shieldCol, 0.92, pulse, teamCol, lowGlow);
      }
      ctx.restore();
      ctx.save();
      ctx.fillStyle = teamCol;
      ctx.font = "700 11px Orbitron, 'Noto Sans TC', sans-serif";
      ctx.shadowColor = teamCol; ctx.shadowBlur = lowGlow ? 0 : 8;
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

    renderObstacle(ctx, o, lowGlow, accent, fill) {
      const col = accent || "#ff80ff";
      drawGroundShadow(ctx, o.x, o.y, o.r, 0.4);
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.scale(1, 0.9);
      drawPoly(ctx, 6, o.r, Math.PI / 6);
      ctx.fillStyle = fill || "#0a1220";
      ctx.fill();
      drawGlowStroke(ctx, col, 2.5, 8, lowGlow);
      drawPoly(ctx, 6, o.r * 0.6, Math.PI / 6);
      ctx.strokeStyle = withAlpha(col, 0.35);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  };
})();