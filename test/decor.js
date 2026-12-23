;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix53-test");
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
      case "manta": // very wide curved wing, short body
        ctx.moveTo(r * 0.95, 0); ctx.quadraticCurveTo(r * 0.2, -r * 0.55, -r * 0.35, -r * 1.45);
        ctx.quadraticCurveTo(-r * 0.85, -r * 0.75, -r * 0.8, 0);
        ctx.quadraticCurveTo(-r * 0.85, r * 0.75, -r * 0.35, r * 1.45);
        ctx.quadraticCurveTo(r * 0.2, r * 0.55, r * 0.95, 0);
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
    vanguard:{wing:"swept",trail:"#00f3ff"}, phantom:{wing:"bat",trail:"#b829ff"}, starlight:{wing:"star",trail:"#ffdd00"},
    void:{wing:"shard",trail:"#b829ff"},
    nova:{wing:"petal",trail:"#ff80bf"},
    manta:{wing:"leaf",trail:"#22d3ee"},
  };
  function growthStage(p){ const lvl=p.lvl||1, cons=p.cons||p.consLvl||0;
    return Math.max(0,Math.min(5,Math.floor((lvl-1)/3)+Math.ceil(cons/2))); }
  function drawGrowth(ctx,model,accent,r,stage,now,lowGlow){
    if(stage<=0) return; const g=GROWTH[model]||GROWTH.vanguard;
    const s=1+stage*0.07;
    // uifix45: growth trail-flames REMOVED — duplicate jet system
    // overlapping armor flame+trail (user circled two jets).
    // One coherent plume only: drawArmorLayers. Wings remain.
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
  // distinct per plane where base hull colors repeat (phantom/void).
  const SHIELD_COLORS = {
    vanguard: "#00f3ff", phantom: "#b829ff", starlight: "#fff3b0",
    void: "#7c3aed", nova: "#ff80bf", manta: "#22d3ee",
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
      // uifix26: trail colours deepened (same hue, lower
      // lightness) so the ribbon/particles read darker than
      // the bright flame core but stay visible on dark bg.
      trail: mixColor(primary, "#02040a", 0.42),
      trailDeep: mixColor(primary, "#02040a", 0.62),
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
  // uifix33: 護盾約隱約現 — faint breathing hex-segment shield,
  // alpha ~0.08-0.25 (was solid 0.92 double outline), broken
  // segments not a full ring; flashAlpha (hit absorb) brightens.
  function shieldBreathAlpha(now, flash = 0) {
    const breath = 0.165 + Math.sin((now || 0) * 0.004) * 0.085; // 0.08..0.25
    return Math.max(0.08, Math.min(0.85, breath + Math.max(0, flash || 0) * 0.6));
  }
  function drawShieldOutline(ctx, model, r, color, alpha = 0.9, pulse = 0, teamColor = null, lowGlow = false, flash = 0) {
    const planeColor = color || shieldColorFor(model);
    const now = performance.now();
    const a = shieldBreathAlpha(now, flash);
    ctx.save();
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.strokeStyle = planeColor;
    ctx.shadowColor = planeColor; ctx.shadowBlur = lowGlow ? 0 : 6 + flash * 14;
    ctx.lineWidth = 2;
    // Broken hex segments slowly rotating, gaps between them.
    const R = r * (1.55 + pulse), rot = now * 0.0006;
    for (let i = 0; i < 6; i++) {
      if (i % 2 === 1 && flash <= 0.05) continue; // 約隱約現 gaps
      const a0 = rot + i * Math.PI / 3 + 0.12, a1 = rot + (i + 1) * Math.PI / 3 - 0.12;
      ctx.globalAlpha = a * (i % 2 ? 0.55 : 1);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * R, Math.sin(a0) * R);
      ctx.lineTo(Math.cos(a1) * R, Math.sin(a1) * R);
      ctx.stroke();
    }
    // Faint hull echo underneath.
    ctx.globalAlpha = a * 0.5;
    ctx.lineWidth = 1.4;
    drawShipModel(ctx, model, planeColor, r * (1.3 + pulse));
    ctx.stroke();
    if (teamColor) { // MP team accent, equally faint
      ctx.globalAlpha = a * 0.7; ctx.strokeStyle = teamColor;
      ctx.shadowColor = teamColor;
      drawShipModel(ctx, model, teamColor, r * (1.72 + pulse));
      ctx.stroke();
    }
    ctx.restore();
  }
  // uifix5: core/engine follow the PLANE (colour + shape family
  // from the hull) and grow with that plane's upgrade levels.
  // No separately chosen pattern or colour anywhere.
  const CORE_SHAPE_BY_MODEL = {
    vanguard: "diamond", phantom: "eye", starlight: "star",
    void: "eye", nova: "star", manta: "hex",
  };
  function drawPlaneCore(ctx, model, r, color, lowGlow = false, coreLvl = 0) {
    const lvl = Math.max(0, Math.min(10, Math.floor(Number(coreLvl) || 0)));
    const pal = paletteFor(model);
    const col = color || pal.primary;
    const now = performance.now();
    const pulse = 1 + Math.sin(now * 0.006) * (0.05 + lvl * 0.008);
    const cr = r * (0.27 + lvl * 0.016) * pulse;
    ctx.save();
    ctx.fillStyle = col; ctx.strokeStyle = col;
    ctx.shadowColor = col; ctx.shadowBlur = lowGlow ? 0 : 6 + lvl;
    ctx.lineWidth = Math.max(1.6, r * 0.08);
    // Outer growth rings unlock with level (visual stage).
    const rings = lvl >= 10 ? 3 : lvl >= 6 ? 2 : lvl >= 3 ? 1 : 0;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < rings; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, cr * (1.45 + i * 0.42), now * 0.001 * (i % 2 ? -1 : 1),
        now * 0.001 * (i % 2 ? -1 : 1) + Math.PI * 1.55);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    switch (CORE_SHAPE_BY_MODEL[model] || "diamond") {
      case "ring":
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.9, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.3, 0, Math.PI * 2); ctx.fill();
        break;
      case "hex":
        drawPoly(ctx, 6, cr, now * 0.0012); ctx.stroke();
        drawPoly(ctx, 6, cr * 0.45, now * 0.0012); ctx.stroke();
        break;
      case "star":
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 - Math.PI / 2 + now * 0.0009;
          const rad = i % 2 === 0 ? cr * 1.15 : cr * 0.48;
          const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.22, 0, Math.PI * 2); ctx.fill();
        break;
      case "eye":
        ctx.beginPath(); ctx.ellipse(0, 0, cr * 1.2, cr * 0.66, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.4, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.14, 0, Math.PI * 2); ctx.fill();
        break;
      case "corona": {
        const rays = 6 + Math.floor(lvl / 2);
        ctx.lineCap = "round";
        for (let i = 0; i < rays; i++) {
          const a = (i * Math.PI * 2) / rays + now * 0.0016;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * cr * 0.55, Math.sin(a) * cr * 0.55);
          ctx.lineTo(Math.cos(a) * cr * 1.25, Math.sin(a) * cr * 1.25);
          ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.58, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.2, 0, Math.PI * 2); ctx.fill();
        break;
      }
      default:
        ctx.beginPath();
        ctx.moveTo(cr, 0); ctx.lineTo(0, -cr * 0.72);
        ctx.lineTo(-cr, 0); ctx.lineTo(0, cr * 0.72);
        ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, cr * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    // White-hot centre, brighter as the core grows.
    ctx.globalAlpha = 0.55 + lvl * 0.045;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(0, 0, Math.max(1.2, cr * 0.16), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // uifix6: ALWAYS exactly two engine nozzles, at every engine
  // level, every plane. Growth shows via flame + trail, never a
  // third nozzle.
  // uifix13: per-plane nozzle placement (x = back offset, y =
  // half-spacing, splay = outward flame angle), fitted to each
  // hull. ALWAYS exactly two.
  // uifix15: splay angles far more distinct per plane (flames
  // and trails emit along each nozzle's angle, ~atan(splay)):
  // vanguard 5deg, phantom 12deg, nova 8deg, manta 21deg,
  // starlight -6deg (inward), void 16deg. Still exactly two.
  // uifix45: twin plume must read as ONE thruster (user:
  // "This is two 噴射") — near-parallel, close, symmetric.
  // Old splay up to 0.38 + wide spacing made two diverging jets.
  const NOZZLE_BY_MODEL = {
    vanguard:  { x: -0.55, y: 0.18, splay: 0.02 },
    phantom:   { x: -0.62, y: 0.14, splay: 0.05 },
    nova:      { x: -0.50, y: 0.24, splay: 0.035 },
    manta:     { x: -0.42, y: 0.34, splay: 0.07 },
    starlight: { x: -0.58, y: 0.20, splay: -0.02 },
    void:      { x: -0.48, y: 0.28, splay: 0.06 }
  };
  function engineNozzlesFor(model) {
    const n = NOZZLE_BY_MODEL[model] || NOZZLE_BY_MODEL.vanguard;
    return [{ x: n.x, y: -n.y, splay: -n.splay },
            { x: n.x, y: n.y, splay: n.splay }];
  }
  const ENGINE_NOZZLES = [-0.2, 0.2]; // legacy spacing (vanguard)
  // uifix28: trail must be LONGER than the jet flame (user:
  // 「拖尾要比噴射長」). Defined off the flame length so the
  // ratio holds at every stage/engine level/speed: ~2.15x the
  // base flame (~1.95x even at max flicker), starting behind
  // the flame tip (uifix26 origin), darker colour kept.
  const TRAIL_FLAME_RATIO = 2.15;
  function engineTrailLen(r, stage, engineLvl, speedFrac) {
    return engineFlameLen(r, stage, engineLvl, speedFrac, 0) *
      TRAIL_FLAME_RATIO;
  }
  // uifix26: jet flames ~70% longer than uifix25 (same scaling
  // with stage/engine level/speed/boost via speedFrac, same
  // per-plane nozzle positions + splay angles, always two).
  const FLAME_LEN_MULT = 1.7;
  function engineFlameLen(r, stage, engineLvl, speedFrac, flick = 0) {
    const eLvl = Math.max(0, Math.min(10, Math.floor(Number(engineLvl) || 0)));
    const sf = Math.max(0, Math.min(1.6, Number.isFinite(speedFrac) ? speedFrac : 0.4)); // uifix44 idle sf=0 stays 0
    return r * (1.45 + (stage || 0) * 0.14 + eLvl * 0.14 + flick) *
      (0.85 + 0.3 * sf) * FLAME_LEN_MULT;
  }
  // Trail origin sits BEHIND the flame tip: rearward past the
  // longest flicker flame along the nozzle's splay angle, so
  // the visual order is plane -> flame -> trail with no trail
  // starting inside/overlapping the flame (uifix26).
  function engineTrailOrigin(model, r, stage, engineLvl, speedFrac, ni = 0) {
    const nz = engineNozzlesFor(model)[ni] || engineNozzlesFor(model)[0];
    const flameLen = engineFlameLen(r, stage, engineLvl, speedFrac, 0.14);
    const back = flameLen + r * 0.02; // uifix41: near-zero gap, trail touches flame tip
    return { x: nz.x * r - back, y: nz.y * r + nz.splay * back,
             flameLen, nozzle: nz };
  }
  // uifix44: jet plume visibility from speed (user: 噴射喺唔郁
  // 嘅時候消失). Smoothstep so slow drift fades in gently and
  // idle (speedFrac -> 0) fully hides flame + trails; lobby
  // hero passes 0.18 so its plume stays on.
  function jetVisibility(speedFrac) {
    const sf = Number.isFinite(speedFrac) ? speedFrac : 0.4;
    const t = Math.max(0, Math.min(1, (sf - 0.02) / 0.14));
    return t * t * (3 - 2 * t);
  }
  // Per-entity smoothing toward jetVisibility target: fade out
  // ~0.45s, fade in ~0.3s, no pop/flicker at the threshold.
  // First sight snaps to target (lobby recreates its object).
  function smoothJetVis(entity, speedFrac) {
    const target = jetVisibility(speedFrac);
    if (!entity || typeof entity !== "object") return target;
    const now = performance.now();
    if (!Number.isFinite(entity._plumeVis)) {
      entity._plumeVis = target; entity._plumeAt = now;
      return target;
    }
    const dt = Math.max(0, Math.min(0.05,
      (now - (entity._plumeAt || now)) / 1000));
    entity._plumeAt = now;
    const rate = target > entity._plumeVis ? 3.5 : 2.2;
    const step = rate * dt;
    entity._plumeVis = Math.abs(target - entity._plumeVis) <= step
      ? target
      : entity._plumeVis + Math.sign(target - entity._plumeVis) * step;
    return entity._plumeVis;
  }
  // Twin fading ribbon trail BEHIND the two jet flames, darker
  // plane colour only. Alpha stays low so bullets and enemies
  // remain clearer than the trail (uifix1 lesson).
  function drawEngineTrail(ctx, model, r, stage, lowGlow, engineLvl = 0,
      speedFrac = 0.4, trailScale = 1, boostFrac = 0, jetVis = 1) {
    const pal = paletteFor(model);
    const eLvl = Math.max(0, Math.min(10, Math.floor(Number(engineLvl) || 0)));
    // uifix31: boost visibly intensifies the trail (length,
    // width, alpha) on top of the speedFrac lengthening.
    const bf = Math.max(0, Math.min(1, Number(boostFrac) || 0));
    // uifix33 加速感: trail stretches much longer + thinner
    // while boosting (was +35% length +70% width = blob).
    // uifix46: long trail set ONLY during 狂熱加速 (user:
    // 長啲個套改為狂熱加速先有). Normal move = short basic
    // plume (25% trail), boost grows it to full + stretch.
    const len = engineTrailLen(r, stage, eLvl, speedFrac) *
      (Number.isFinite(trailScale) ? Math.max(0.2, Math.min(1, trailScale)) : 1) *
      (0.25 + 0.75 * bf) * (1 + 1.1 * bf);
    // uifix31 root cause: trail was r*0.15 wide (~2.4px) at
    // alpha ~0.11-0.19 in a darkened colour with glow OFF
    // (default) — effectively invisible in battle. Wider,
    // brighter layers + centre streak below; still darker
    // than the flame core.
    const wid = r * (0.30 + eLvl * 0.02) * (1 + 0.15 * bf);
    const baseAlpha = Math.min(1.2, 0.9 + eLvl * 0.04) * (1 + 0.45 * bf) *
      Math.max(0, Math.min(1, Number.isFinite(jetVis) ? jetVis : 1)) * (0.45 + 0.55 * bf); // uifix44 idle fade, uifix46 boost-only long trail
    ctx.save();
    const nozzles = engineNozzlesFor(model);
    for (let ni = 0; ni < nozzles.length; ni++) {
      const org = engineTrailOrigin(model, r, stage, eLvl, speedFrac, ni);
      const cy = org.y, nx = org.x; // behind flame tip (uifix26)
      const tipY = cy + nozzles[ni].splay * len;
      // uifix42 root cause of the detached look: the trail head
      // sat behind the MAX-flicker flame tip while the flame
      // itself tapers to a thin point and usually flickers
      // shorter, so a blunt thick ribbon floated behind a thin
      // spike with a visible gap. Fix: each trail layer grows a
      // tapered neck reaching 30% into the flame (drawn first,
      // flame renders on top), widening from inside the flame
      // to the full trail head — plane -> flame -> trail is one
      // connected plume at every flicker phase, SP and MP alike
      // (shared drawArmorLayers). Trail length/origin unchanged.
      const nz = nozzles[ni];
      const neckBack = org.flameLen * 0.3;
      const hx = nz.x * r - neckBack;
      const hy = nz.y * r + nz.splay * neckBack;
      // Three tapered layers = cheap fade, no gradient alloc.
      // Darker trail palette (uifix26); alpha nudged up a touch
      // so the deepened colour still reads on the dark bg.
      const layers = [[1, 1.15, 0.40], [0.68, 0.8, 0.52], [0.4, 0.5, 0.65]];
      for (let li = 0; li < layers.length; li++) {
        const L = len * layers[li][0], w = wid * layers[li][1];
        const hw = Math.min(w * 0.45, r * 0.19); // neck half-width, capped inside flame (double-debug)
        ctx.beginPath();
        ctx.moveTo(hx, hy - hw);
        ctx.quadraticCurveTo(hx + (nx - hx) * 0.55,
          (hy - hw) + ((cy - w) - (hy - hw)) * 0.55, nx, cy - w);
        ctx.quadraticCurveTo(nx - L * 0.55, cy - w * 0.3 + nozzles[ni].splay * L * 0.5,
          nx - L, tipY);
        ctx.quadraticCurveTo(nx - L * 0.55, cy + w * 0.3 + nozzles[ni].splay * L * 0.5,
          nx, cy + w);
        ctx.quadraticCurveTo(hx + (nx - hx) * 0.55,
          (hy + hw) + ((cy + w) - (hy + hw)) * 0.55, hx, hy + hw);
        ctx.closePath();
        ctx.globalAlpha = Math.min(1, layers[li][2] * baseAlpha);
        ctx.fillStyle = li === 0 ? pal.trailDeep : pal.trail;
        ctx.fill();
      }
      // Bright centre streak: reads even with Neon Glow OFF.
      // uifix42: streak also starts inside the flame (hx,hy).
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo((hx + nx) / 2, (hy + cy) / 2, nx, cy);
      ctx.quadraticCurveTo(nx - len * 0.55,
        cy + nozzles[ni].splay * len * 0.5, nx - len * 0.92, tipY);
      ctx.globalAlpha = Math.min(1, 0.55 * baseAlpha);
      ctx.strokeStyle = pal.primary;
      ctx.lineWidth = Math.max(1.6, wid * 0.42);
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.restore();
  }
  // Heavier hull: armor layers + spine + canopy + always-on engine
  // flames. Silhouette-following only — no ring around the plane.
  // lowGlow (VFX tier>=2 / glow off) skips flames' outer layer.
  function drawArmorLayers(ctx, model, accent, r, stage, lowGlow, engineLvl = 0,
      speedFrac = 0.4, trailScale = 1, boostFrac = 0, jetVis = 1) {
    const pal = paletteFor(model);
    const now = performance.now();
    // Engine flames: plane colour only; length/width/intensity
    // and the twin trail grow with THIS plane's engine level.
    // Nozzle count is fixed at two (uifix6).
    const eLvl = Math.max(0, Math.min(10, Math.floor(Number(engineLvl) || 0)));
    // uifix44: idle -> plume gone (flame, trail, rings); alpha
    // fade only, geometry untouched so uifix42 neck stays joined.
    const jv = Math.max(0, Math.min(1, Number.isFinite(jetVis) ? jetVis : 1));
    if (jv > 0.02)
      drawEngineTrail(ctx, model, r, stage, lowGlow, eLvl, speedFrac, trailScale, boostFrac, jv);
    const jetPal = pal;
    const k = Math.max(1, r / 28); // crisp lines at hero size
    ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
    const flame = (cx, cy, len, wid, col, alpha, splay = 0) => {
      // Layered flame: faint wash + outline + hot inner core.
      ctx.beginPath();
      const tipY = cy + splay * len;
      ctx.moveTo(cx, cy - wid);
      ctx.quadraticCurveTo(cx - len * 0.55, cy - wid * 0.35 + splay * len * 0.5, cx - len, tipY);
      ctx.quadraticCurveTo(cx - len * 0.55, cy + wid * 0.35 + splay * len * 0.5, cx, cy + wid);
      ctx.closePath();
      ctx.globalAlpha = alpha * 0.72; ctx.fillStyle = col; ctx.fill(); // uifix42 solid flame body meets trail neck
      ctx.globalAlpha = Math.min(1, alpha + 0.15 * jv); // uifix44 outline fades too
      ctx.strokeStyle = col; ctx.lineWidth = 1.8 * k; ctx.stroke();
      { // uifix32: flame hot core always (lobby parity)
        ctx.beginPath();
        ctx.moveTo(cx, cy - wid * 0.45);
        ctx.quadraticCurveTo(cx - len * 0.35, cy - wid * 0.18 + splay * len * 0.3, cx - len * 0.62, cy + splay * len * 0.62);
        ctx.quadraticCurveTo(cx - len * 0.35, cy + wid * 0.18 + splay * len * 0.3, cx, cy + wid * 0.45);
        ctx.closePath();
        ctx.globalAlpha = alpha * 0.5; ctx.fillStyle = "#ffffff"; ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const nozzles = engineNozzlesFor(model);
    for (let ni = 0; jv > 0.02 && ni < nozzles.length; ni++) {
      const nz = nozzles[ni];
      const flick = Math.sin(now * 0.045 + ni * 2.1) * 0.14;
      const len = engineFlameLen(r, stage, eLvl, speedFrac, flick) *
        (1 + 0.55 * Math.max(0, Math.min(1, Number(boostFrac) || 0))); // uifix33 flame surge
      const wid = r * (0.25 + eLvl * 0.012); // uifix42 flame base ~ trail width, no thin-spike gap
      flame(nz.x * r, nz.y * r, len, wid, jetPal.primary, 0.85 * jv, nz.splay); // uifix32 lobby parity
      flame(nz.x * r, nz.y * r, len * 0.55, wid * 0.5, jetPal.light, 0.95 * jv, nz.splay);
      ctx.globalAlpha = 0.8 * jv; ctx.strokeStyle = jetPal.light; ctx.lineWidth = 1.4 * k;
      ctx.beginPath();
      ctx.ellipse((nz.x - 0.03) * r, nz.y * r, r * 0.06, wid * 1.05, 0, 0, Math.PI * 2);
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (eLvl >= 10 && jv > 0.02) { // uifix32 exhaust rings; uifix44 idle hides
      // Max-engine exhaust rings: twin rings trailing behind
      // EACH of the two nozzles (never a centre/third nozzle).
      ctx.strokeStyle = jetPal.light; ctx.lineWidth = 1.5 * k;
      for (let ni = 0; ni < nozzles.length; ni++) {
        const nz = nozzles[ni];
        for (let i = 0; i < 2; i++) {
          // Rings trail behind the (longer) flame tip, along
          // each nozzle angle — never inside the flame.
          const back = engineFlameLen(r, stage, eLvl, speedFrac, 0.14) +
            r * (0.45 + i * 0.7);
          ctx.globalAlpha = (0.4 - i * 0.15) * jv;
          ctx.beginPath();
          ctx.ellipse(nz.x * r - back,
            nz.y * r + nz.splay * back,
            r * 0.07, r * (0.2 - i * 0.05), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Inner armor plate (scaled hull, deep fill + light edge).
    drawShipModel(ctx, model, accent, r * 0.68);
    ctx.strokeStyle = pal.light; ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.3 * k; ctx.stroke(); ctx.globalAlpha = 1;
    // Spine + canopy diamond + wing chevrons.
    ctx.save();
    ctx.strokeStyle = pal.light; ctx.lineWidth = 2 * k; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(r * 1.05, 0); ctx.lineTo(-r * 0.55, 0); ctx.stroke();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4 * k;
    ctx.beginPath();
    ctx.moveTo(r * 0.52, 0); ctx.lineTo(r * 0.18, -r * 0.2);
    ctx.lineTo(-r * 0.08, 0); ctx.lineTo(r * 0.18, r * 0.2);
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = accent; ctx.lineWidth = 2.2 * k;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.1, side * r * 0.42);
      ctx.lineTo(-r * 0.62, side * r * 0.82);
      ctx.lineTo(-r * 0.78, side * r * 0.5);
      ctx.stroke();
    }
    // Panel lines + canopy glass (graphics pass, line identity).
    { // uifix32: always, battle = lobby detail set
      ctx.strokeStyle = pal.light; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.1 * k;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(r * 0.72, side * r * 0.16);
        ctx.lineTo(-r * 0.18, side * r * 0.62);
        ctx.lineTo(-r * 0.52, side * r * 0.3);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.5; ctx.fillStyle = pal.light;
      ctx.beginPath();
      ctx.moveTo(r * 0.46, 0); ctx.lineTo(r * 0.16, -r * 0.14);
      ctx.lineTo(-r * 0.04, 0); ctx.lineTo(r * 0.16, r * 0.14);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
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


  // ===== Minimalist line art (uifix4) =====
  // Selection pics + skin identity: thin neon outline, dark
  // ground, ONE distinct silhouette per skin (like the
  // original drawShipModel line style). No photo/AI pics.
  // Hull paths are nose-+x in a -50..50 box; lineArtSVG
  // rotates them nose-up for selection cards.
  const HULL_LINE = {
    vanguard:  { d: "M44 0 L-28 -28 L-14 0 L-28 28 Z",
                 detail: "M44 0 L-14 0 M8 -11 L-8 0 L8 11" },
    phantom:   { d: "M46 0 L2 -36 L-32 0 L2 36 Z",
                 detail: "M20 0 L2 -16 L-14 0 L2 16 Z" },
    starlight: { d: "M46 0 L17 -10 L23 -40 L6 -18 L-14 -44 L-12 -16 L-42 -24 L-22 -4 L-44 10 L-16 12 L-20 42 L-2 20 L16 44 L14 14 Z",
                 detail: "M10 0 L0 -10 L-10 0 L0 10 Z" },
    void:      { d: "M46 0 L10 -26 L-20 -40 L-12 -10 L-38 0 L-12 10 L-20 40 L10 26 Z",
                 detail: "M20 0 L0 -14 L-20 0 L0 14 Z" },
    nova:      { d: "M48 0 L12 -12 L0 -42 L-12 -12 L-42 0 L-12 12 L0 42 L12 12 Z",
                 detail: "M14 0 L0 -14 L-14 0 L0 14 Z" },
    manta:     { d: "M34 0 Q8 -20 -14 -48 Q-34 -26 -30 0 Q-34 26 -14 48 Q8 20 34 0 Z",
                 detail: "M20 0 Q2 -12 -16 -30 M20 0 Q2 12 -16 30" },
  };
  function lineArtSVG(kind, id, color) {
    const col = /^#[0-9a-f]{6}$/i.test(String(color || "")) ? color : "#00f3ff";
    const open = '<svg class="skin-line-art" viewBox="-50 -50 100 100" ' +
      'fill="none" stroke="' + col + '" stroke-width="3" ' +
      'stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">';
    if (kind === "hull") {
      const h = HULL_LINE[id] || HULL_LINE.vanguard;
      return open + '<g transform="rotate(-90)">' +
        '<path d="' + h.d + '" fill="' + col + '" fill-opacity="0.08"/>' +
        '<path d="' + h.detail + '" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.6"/>' +
        '</g></svg>';
    }
    return open + '</svg>';
  }

  window.NeonDecor = {
    growthStage, GROWTH, SHIELD_COLORS, shieldColorFor, shieldBreathAlpha, paletteFor, paletteFromColor, mixColor, withAlpha,
    drawArmorLayers, drawEngineTrail, engineTrailLen, engineFlameLen, engineTrailOrigin, TRAIL_FLAME_RATIO,
    jetVisibility, smoothJetVis,
    engineNozzles: model => engineNozzlesFor(model),
    lineArtSVG, lineArtPaths: { hull: HULL_LINE },
    drawShieldOutline, drawPlaneCore, drawShipModel, enemyHullPath, drawCastShadow,
    maxDpr: 3,
    bgColor: "#04060c",

    _hullGradCache: new Map(),
    _hullGradient(ctx, model, r) {
      const key = model + ":" + Math.round(r);
      let g = this._hullGradCache.get(key);
      if (g) return g;
      const pal = paletteFor(model);
      g = ctx.createLinearGradient(r, -r, -r, r);
      g.addColorStop(0, pal.deep);
      g.addColorStop(0.55, "rgba(4,8,18,.72)");
      g.addColorStop(1, pal.faint);
      if (this._hullGradCache.size > 40) this._hullGradCache.clear();
      this._hullGradCache.set(key, g);
      return g;
    },
    renderPlayerShip(ctx, player, skin, _legacy, lowGlow, isInvincible) {
      drawGroundShadow(ctx, player.x, player.y, player.r || 16, 0.32);
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.scale(1, 0.86);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const accent = isInvincible ? paletteFor(skin.model || skin.id).light : paletteFor(skin.model || skin.id || "vanguard").primary;
      const stage = growthStage(player);
      // uifix32: battle plane must match lobby hero quality
      // (user: 選擇介面比戰鬥美). Same renderPlayerShip, but
      // lobby drew r=62 lowGlow=false while battle drew r=16
      // lowGlow=true (glow OFF default), shedding gradient/
      // flame core/panel lines. Visual radius x1.35 in battle
      // (hitbox player.r unchanged); detail layers always on,
      // lowGlow now only sheds shadowBlur.
      const _vr = (player.r || 16) * ((player.r || 16) <= 20 ? 1.35 : 1);
      const _sf = Number.isFinite(player._moveSpeedFrac) ? player._moveSpeedFrac : 0.4;
      const _jv = smoothJetVis(player, _sf); // uifix44 once per frame
      drawGrowth(ctx, skin.model || "vanguard", accent, _vr, stage, performance.now(), lowGlow);
      ctx.scale(1 + stage * 0.05, 1 + stage * 0.05);
      const _r = _vr;
      drawShipModel(ctx, skin.model || "vanguard", accent, _r);
      // Layered hull (uifix5 graphics): cached gradient wash in
      // the plane palette + crisp neon outline; bullets stay
      // readable because the fill stays dark.
      ctx.fillStyle = this._hullGradient(ctx, skin.model || "vanguard", _r);
      ctx.fill();
      drawShipModel(ctx, skin.model || "vanguard", accent, _r);
      drawGlowStroke(ctx, accent, Math.max(2.5, _r * 0.09), 7, lowGlow);
      drawArmorLayers(ctx, skin.model || "vanguard", accent, _r, stage, lowGlow,
        player.engineLvl || 0, _sf,
        player._trailScale || 1, player._trailBoost || 0, _jv);
      const shieldCol = shieldColorFor(skin.model || skin.id || "vanguard");
      drawPlaneCore(ctx, skin.model || "vanguard", _r, shieldCol, lowGlow,
        player.coreLvl || 0);
      if (player.shield > 0) {
        const pulse = Math.sin(performance.now() * 0.008) * 0.025;
        drawShieldOutline(ctx, skin.model || "vanguard",
          _r * (1 + stage * 0.05), shieldCol, 0.92, pulse, null, lowGlow,
          Math.max(0, Math.min(1, (player._shieldFlash || 0) / 18)));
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
      // uifix53: every enemy is a plane (hull model by type).
      const eModel = e.planeModel || { BOSS: "void", SPEEDER: "phantom",
        SPLITTER: "nova", MINI: "nova", SNIPER: "starlight",
        TANK: "manta" }[e.type] || "vanguard";
      drawShipModel(ctx, eModel, eCol, e.r * 1.25);
      ctx.fillStyle = "#060a14"; ctx.fill();
      drawShipModel(ctx, eModel, eCol, e.r * 1.25);
      drawGlowStroke(ctx, eCol, 2, 5, lowGlow);
      if (!lowGlow) {
        // Inner plate + spine detail (graphics pass).
        ctx.save(); ctx.scale(0.62, 0.62);
        drawShipModel(ctx, eModel, eCol, e.r * 1.25);
        ctx.strokeStyle = eCol; ctx.globalAlpha = 0.45; ctx.lineWidth = 2.4;
        ctx.stroke(); ctx.restore();
        ctx.strokeStyle = eCol; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(e.r * 0.85, 0); ctx.lineTo(-e.r * 0.6, 0); ctx.stroke();
        ctx.globalAlpha = 1;
        if (e.elite || e.type === "BOSS") {
          ctx.fillStyle = eCol;
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(-e.r * 0.2, side * e.r * 0.7);
            ctx.lineTo(-e.r * 0.75, side * e.r * 1.15);
            ctx.lineTo(-e.r * 0.85, side * e.r * 0.55);
            ctx.closePath(); ctx.fill();
          }
        }
      }
      // Cockpit core so heading reads at a glance.
      ctx.beginPath(); ctx.arc(e.r * 0.25, 0, Math.max(2, e.r * 0.22), 0, Math.PI * 2);
      ctx.fillStyle = eCol; ctx.fill();
      ctx.beginPath(); ctx.arc(e.r * 0.25, 0, Math.max(1, e.r * 0.09), 0, Math.PI * 2);
      ctx.fillStyle = "#fff"; ctx.fill();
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
      const _vr = 16 * 1.35; // uifix32 match local battle visual
      const _sf = Number.isFinite(p._moveSpeedFrac) ? p._moveSpeedFrac : 0.55;
      const _jv = smoothJetVis(p, _sf); // uifix44 once per frame
      drawGrowth(ctx, p.skin || "vanguard", planeCol, _vr, stage, performance.now(), lowGlow);
      ctx.scale(1 + stage * 0.05, 1 + stage * 0.05);
      drawShipModel(ctx, p.skin || "vanguard", planeCol, _vr);
      ctx.fillStyle = this._hullGradient(ctx, p.skin || "vanguard", _vr);
      ctx.fill();
      drawGlowStroke(ctx, planeCol, 2.5, 7, lowGlow);
      // MP: core/engine bonuses are disabled and levels are not
      // synced, so every MP ship renders base core/engine in its
      // own plane colour — never the local player's levels.
      drawArmorLayers(ctx, p.skin || "vanguard", planeCol, _vr, stage, lowGlow, 0, _sf, 1,
        p._trailBoost || 0, _jv);
      drawPlaneCore(ctx, p.skin || "vanguard", _vr, shieldCol, lowGlow, 0);
      if (p.shield > 0) {
        const pulse = Math.sin(performance.now() * 0.008) * 0.025;
        drawShieldOutline(ctx, p.skin || "vanguard",
          _vr * (1 + stage * 0.05), shieldCol, 0.92, pulse, teamCol, lowGlow,
          Math.max(0, Math.min(1, (p._shieldFlash || 0) / 18)));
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