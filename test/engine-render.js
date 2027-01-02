;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
// ============================================================
// NEON OVERDRIVE ONLINE // engine-render.js
// 小地圖 + 主渲染，由 engine.js 拆出
// Draw order: world -> enemies/player -> player bullets -> VFX
// (particles/shockwaves/lightning/trails/motes/muzzle/orbitals/
// drones) -> enemyBullets (last, readable) -> floatTexts.
// ============================================================

// ============================================================
// NeonRender — map themes, mechanisms, random events and the
// fake ray-tracing lighting layer. Shared by SP (draw() below)
// and MP: multiplayer.js only needs three calls inside MP.draw()
// after ctx.translate(-camX,-camY):
//   NeonRender.beginWorld(ctx, view);       // ground+floor+lighting
//   NeonRender.drawWorldProps(ctx, view);   // barrels/portals/chests…
//   NeonRender.drawWorldOverlays(ctx, view);// elite markers
// plus, after ctx.restore(): NeonRender.drawEventBanner(ctx);
// With no scene argument it auto-reads MP.* when MP is active,
// otherwise the SP globals. All state reads are defensive: any
// missing MAPS/mechanisms/events simply renders nothing extra.
//
// Expected state format (gameplay/server side):
//   mapId: string, e.g. "neon-city" | "void-rift" | "solar-forge"
//     (read from scene/MP.mapId/window.NeonWorld.mapId/settings…)
//   MAPS: [{ id, theme:{ bg, zoneA, zoneB, zoneC|zones[], grid,
//     gridMajor, border, accent, accent2, light, lightAngle
//     (radians, direction TOWARD the key light), obstacle } }]
//     or an object keyed by id. Missing fields fall back to the
//     built-in preset for the id, then to the classic palette.
//   mechanisms: [{ id, type:"barrel"|"portal"|"boost"|"gravity-well",
//     x, y, r, angle, hp, maxHp, pairId (portal), w, h (boost),
//     pullRadius (well), color, active, state }]
//   events: [{ id, type:"meteor"|"black-hole"|"chest"|"double-coins"
//     |"elite", x, y, r, progress 0..1 / etaSec+durationSec
//     (meteor), pullRadius (black hole), opened (chest),
//     remainingSec / endsAt (double-coins), state }]
//   enemies may carry elite/isElite:true for the elite marker.
// ============================================================
const NeonRender = (() => {
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const num = (v, d) => (Number.isFinite(v) ? v : d);
  const TAU = Math.PI * 2;

  // --- colour parsing (gradient stops throw on bad colours) ---
  function parseColor(c, fallback) {
    if (Array.isArray(c) && c.length >= 3) return [c[0] | 0, c[1] | 0, c[2] | 0];
    const s = String(c || "").trim();
    let m = /^#([0-9a-f]{3})$/i.exec(s);
    if (m) return m[1].split("").map(ch => parseInt(ch + ch, 16));
    m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
    if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(s);
    if (m) return [+m[1], +m[2], +m[3]];
    return fallback ? parseColor(fallback, [0, 243, 255]) : [0, 243, 255];
  }
  const rgba = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${clamp01(a)})`;
  const mix = (A, B, t) => A.map((v, i) => Math.round(v + (B[i] - v) * clamp01(t)));
  const lum = rgb => (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;

  const PRESETS = {
    "default":     { bg: "#04060c", zoneA: "#060b18", zoneB: "#081020", zoneC: "#0a1230",
      grid: "#00f3ff", gridMajor: "#b829ff", border: "#ff0055", accent: "#00f3ff",
      accent2: "#b829ff", light: "#7dd3fc", lightAngle: -2.35, obstacle: "#ff80ff" },
    "neon-city":   { bg: "#05060f", zoneA: "#070b1e", zoneB: "#0b0824", zoneC: "#101038",
      grid: "#00e5ff", gridMajor: "#ff007f", border: "#ff007f", accent: "#00f3ff",
      accent2: "#ff007f", light: "#67e8f9", lightAngle: -2.2, obstacle: "#ff80ff" },
    "void-rift":   { bg: "#070410", zoneA: "#0d0620", zoneB: "#120830", zoneC: "#1a0b3d",
      grid: "#8b5cf6", gridMajor: "#d946ef", border: "#a855f7", accent: "#c084fc",
      accent2: "#22d3ee", light: "#c4b5fd", lightAngle: -1.9, obstacle: "#c084fc" },
    "solar-forge": { bg: "#0d0603", zoneA: "#170b04", zoneB: "#1f0e05", zoneC: "#2b1206",
      grid: "#f59e0b", gridMajor: "#ef4444", border: "#ff6a00", accent: "#ffb300",
      accent2: "#ff5722", light: "#fcd34d", lightAngle: -2.6, obstacle: "#fb923c" }
  };
  const normId = id => String(id || "").trim().toLowerCase().replace(/_/g, "-") || "default";

  function containers(scene) {
    const list = [scene];
    if (typeof window !== "undefined") list.push(window.NeonWorld, window.gameState, window.runState, window.__neonWorld);
    if (typeof MP !== "undefined" && MP && MP.active) list.push(MP, MP.state, MP.world);
    if (typeof state === "object" && state) list.push(state);
    return list.filter(o => o && typeof o === "object");
  }
  function firstField(scene, names) {
    for (const o of containers(scene))
      for (const n of names) if (o[n] !== undefined && o[n] !== null && o[n] !== "") return o[n];
    return undefined;
  }
  function resolveMapId(scene, opts) {
    let id = (opts && opts.mapId) ||
      (scene && typeof scene === "object" && (scene.mapId || scene.selectedMapId || scene.currentMapId));
    if (!id && typeof MP !== "undefined" && MP && MP.active) id = MP.mapId;
    if (!id && typeof window !== "undefined") id = window.__selectedMapId;
    if (!id && typeof SaveSys !== "undefined")
      id = SaveSys.data?.settings?.mapId || SaveSys.data?.settings?.selectedMap;
    if (!id) id = firstField(scene, ["mapId", "selectedMapId", "currentMapId"]);
    if (!id) {
      const m = firstField(scene, ["map", "currentMap", "selectedMap"]);
      id = m && typeof m === "object" ? (m.id || m.mapId) : m;
    }
    if (!id && typeof currentMapId !== "undefined") id = currentMapId;
    if (!id && typeof selectedMapId !== "undefined") id = selectedMapId;
    if (!id && typeof mapId !== "undefined") id = mapId;
    if (!id && typeof DEFAULT_MAP_ID !== "undefined") id = DEFAULT_MAP_ID;
    return normId(id);
  }
  function mapDefFor(id, scene, opts) {
    const direct = (opts && (opts.mapDef || opts.theme)) || firstField(scene, ["mapDef"]);
    if (direct && typeof direct === "object") return direct;
    const mapsDef = (typeof window !== "undefined" && window.MAPS) ||
      (typeof MAPS !== "undefined" ? MAPS : null);
    if (Array.isArray(mapsDef)) return mapsDef.find(d => d && normId(d.id || d.mapId) === id) || null;
    if (mapsDef && typeof mapsDef === "object")
      return mapsDef[id] || Object.values(mapsDef).find(d => d && normId(d.id || d.mapId) === id) || null;
    return null;
  }

  let _themeMemo = { src: null, id: "", theme: null };
  function resolveTheme(scene, opts) {
    const id = resolveMapId(scene, opts);
    const def = mapDefFor(id, scene, opts);
    if (_themeMemo.theme && _themeMemo.id === id && _themeMemo.src === def) return _themeMemo.theme;
    const preset = PRESETS[id] || PRESETS.default;
    const t = (def && (def.theme || def.colors || def.palette)) || def || {};
    const pick = (...names) => { for (const n of names) if (t[n]) return t[n]; return undefined; };
    let bg = parseColor(pick("bg", "background", "bgColor", "ground"), preset.bg);
    if (lum(bg) > 0.18) bg = mix(bg, [0, 0, 0], 0.78); // ground must stay dark/readable
    const zones = Array.isArray(t.zones) ? t.zones : [];
    // Zone fills are pulled toward bg so a bright theme colour can
    // never wash out bullets/ships, glow ON or OFF.
    const zone = (v, fb) => mix(parseColor(v, fb), bg, 0.55);
    let lightAngle = pick("lightAngle", "lightDir", "keyLightAngle");
    if (lightAngle && typeof lightAngle === "object")
      lightAngle = Math.atan2(num(lightAngle.y, -1), num(lightAngle.x, -1));
    lightAngle = num(lightAngle, preset.lightAngle);
    if (Math.abs(lightAngle) > TAU) lightAngle = lightAngle * Math.PI / 180; // degrees given
    const theme = {
      id,
      bg,
      zoneA: zone(pick("zoneA", "zone", "groundA", "floorA") || zones[0], preset.zoneA),
      zoneB: zone(pick("zoneB", "groundB", "floorB") || zones[1], preset.zoneB),
      zoneC: zone(pick("zoneC", "center", "groundC") || zones[2], preset.zoneC),
      grid: parseColor(pick("grid", "gridColor"), preset.grid),
      gridMajor: parseColor(pick("gridMajor", "majorGrid", "sector", "sectorColor") || t.accent2, preset.gridMajor),
      border: parseColor(pick("border", "borderColor", "wall") ||
        (PRESETS[id] ? preset.border : pick("accent2", "accent")), preset.border),
      accent: parseColor(pick("accent", "primary", "main"), preset.accent),
      accent2: parseColor(pick("accent2", "secondary"), preset.accent2),
      light: parseColor(pick("light", "lightColor", "keyLight") ||
        (PRESETS[id] ? preset.light : pick("accent")), preset.light),
      // gameplay theme: obstacle = dark fill, obstacleEdge = rim.
      obstacle: parseColor(pick("obstacleEdge", "edge", "obstacle"), preset.obstacle),
      obstacleFill: parseColor(pick("obstacleFill") || (t.obstacleEdge ? t.obstacle : undefined), "#0a1220"),
      barrel: parseColor(pick("barrel"), "#ff8a00"),
      portal: parseColor(pick("portal"), preset.accent2),
      boost: parseColor(pick("boost"), "#00ff9d"),
      well: parseColor(pick("well"), "#7c3aed"),
      lightAngle
    };
    theme.css = { obstacle: rgba(theme.obstacle, 1), obstacleFill: rgba(theme.obstacleFill, 1),
      accent: rgba(theme.accent, 1), accent2: rgba(theme.accent2, 1),
      border: rgba(theme.border, 1), barrel: rgba(theme.barrel, 1),
      portal: rgba(theme.portal, 1), boost: rgba(theme.boost, 1), well: rgba(theme.well, 1) };
    _themeMemo = { src: def, id, theme };
    return theme;
  }

  // --- world state collection (defensive, first non-empty wins) ---
  const asArray = v => Array.isArray(v) ? v : (v && typeof v === "object" ? Object.values(v) : []);
  function collectList(scene, opts, optKey, names, globalNames) {
    if (opts && Array.isArray(opts[optKey])) return opts[optKey];
    for (const o of containers(scene))
      for (const n of names) if (Array.isArray(o[n]) && o[n].length) return o[n];
    for (const g of globalNames) {
      const v = g === "mechanisms" && typeof mechanisms !== "undefined" ? mechanisms
        : g === "mapMechanisms" && typeof mapMechanisms !== "undefined" ? mapMechanisms
        : g === "randomEvents" && typeof randomEvents !== "undefined" ? randomEvents
        : g === "mapEvents" && typeof mapEvents !== "undefined" ? mapEvents
        : g === "activeEvents" && typeof activeEvents !== "undefined" ? activeEvents
        : undefined;
      if (Array.isArray(v) && v.length) return v;
    }
    return [];
  }
  function collectWorld(scene, opts) {
    if (scene && scene._isWorld) return scene;
    opts = opts || {};
    const mp = typeof MP !== "undefined" && MP && MP.active;
    const src = scene && typeof scene === "object" ? scene : {};
    let events = collectList(src, opts, "events",
      ["events", "randomEvents", "mapEvents", "activeEvents"],
      ["randomEvents", "mapEvents", "activeEvents"]);
    if (!events.length) {
      // Singular active-event object (server sim: this.event;
      // wire: ev [code,x,y,remainMs,aux] decoded by client glue).
      const single = firstField(src, ["event", "activeEvent", "currentEvent"]) ||
        (typeof activeEvent !== "undefined" ? activeEvent : undefined) ||
        (typeof currentEvent !== "undefined" ? currentEvent : undefined);
      if (single && typeof single === "object") events = [single];
    }
    events = events.flatMap(e => {
      if (!e || typeof e !== "object") return [];
      const type = e.type || e.id ||
        (Number.isFinite(e.code) && typeof EVENT_BY_CODE !== "undefined"
          ? EVENT_BY_CODE[e.code]?.id : undefined);
      const base = { ...e, type,
        remainingSec: num(e.remainingSec,
          Number.isFinite(e.remainMs) ? e.remainMs / 1000 : undefined) };
      const strikes = e.targets || e.strikes || e.meteors;
      if (Array.isArray(strikes) && strikes.length)
        return strikes.map(t => ({ ...base, type: "meteor",
          x: Array.isArray(t) ? t[0] : t.x, y: Array.isArray(t) ? t[1] : t.y,
          r: Array.isArray(t) ? t[2] : t.r, progress: Array.isArray(t) ? t[3] : t.progress }));
      return [base];
    });
    const theme = resolveTheme(src, opts);
    const def = mapDefFor(theme.id, src, opts);
    let mechanisms = collectList(src, opts, "mechanisms",
      ["mechanisms", "mapMechanisms", "devices", "props"], ["mechanisms", "mapMechanisms"]);
    if (!mechanisms.length && def) {
      // Static layout derives from mapId on every client (gameplay
      // architecture); only dynamic barrel state is synced.
      const dynBarrels = (opts.barrels) || firstField(src, ["barrels"]) ||
        (typeof barrels !== "undefined" ? barrels : []);
      const tiers = firstField(src, ["barrelTiers", "barrelTier"]) ||
        (typeof barrelTiers !== "undefined" ? barrelTiers : undefined);
      mechanisms = [
        ...(def.barrels || []).map((b, i) => {
          const dyn = Array.isArray(dynBarrels) ? dynBarrels[i] : undefined;
          const tier = Array.isArray(tiers) ? tiers[i] : undefined;
          // Tier assumption: 0 intact, 1 damaged, 2 critical, >=3 gone.
          const tierFrac = Number.isFinite(tier) ? [1, 0.66, 0.33, 0][Math.min(3, Math.max(0, tier | 0))] : undefined;
          return { type: "barrel", id: "barrel-" + i, x: b.x, y: b.y, r: b.r,
            hp: dyn && Number.isFinite(dyn.hp) ? dyn.hp
              : tierFrac !== undefined ? tierFrac * 100 : undefined,
            maxHp: dyn && Number.isFinite(dyn.maxHp) ? dyn.maxHp
              : tierFrac !== undefined ? 100 : undefined,
            active: dyn ? dyn.alive !== false && dyn.active !== false : tierFrac !== 0 };
        }),
        ...(def.portals || []).map((pt, i) => ({ type: "portal", id: "portal-" + i,
          x: pt.x, y: pt.y, r: pt.r, to: pt.to,
          pairId: Number.isFinite(pt.to) ? Math.min(i, pt.to) : i })),
        ...(def.boosts || []).map((b, i) => ({ type: "boost", id: "boost-" + i,
          x: b.x, y: b.y, r: b.r, angle: b.angle,
          w: b.r ? b.r * 2 : undefined, h: b.r ? b.r * 1.1 : undefined })),
        ...(def.wells || []).map((w, i) => ({ type: "gravity-well", id: "well-" + i,
          x: w.x, y: w.y, r: w.r, pullRadius: w.r, strength: w.strength }))
      ];
    }
    return {
      _isWorld: true,
      mapId: theme.id,
      mapDef: def,
      theme,
      mechanisms,
      events,
      players: src.players !== undefined ? asArray(src.players)
        : mp ? Object.values(MP.players || {}).filter(p => p && p.alive !== false)
        : (typeof player !== "undefined" && player ? [player] : []),
      enemies: src.enemies !== undefined ? asArray(src.enemies)
        : mp ? asArray(MP.enemies) : (typeof enemies !== "undefined" ? enemies : []),
      obstacles: src.obstacles !== undefined ? asArray(src.obstacles)
        : mp ? asArray(MP.obstacles) : (typeof obstacles !== "undefined" ? obstacles : []),
      bullets: src.bullets !== undefined ? asArray(src.bullets)
        : mp ? asArray(MP.bullets) : (typeof bullets !== "undefined" ? bullets : []),
      enemyBullets: src.enemyBullets !== undefined ? asArray(src.enemyBullets)
        : (!mp && typeof enemyBullets !== "undefined" ? enemyBullets : [])
    };
  }

  const normType = e => String((e && (e.type || e.kind)) || "").toLowerCase().replace(/_/g, "-");
  function mechKind(m) {
    const t = normType(m);
    if (/barrel|tnt|explosive|canister/.test(t)) return "barrel";
    if (/portal|teleport|wormhole|gate/.test(t)) return "portal";
    if (/boost|speed-pad|accelerat|dash-pad/.test(t)) return "boost";
    if (/gravity|grav|well|singularity/.test(t)) return "gravity-well";
    return t;
  }
  function eventKind(e) {
    const t = normType(e);
    if (/meteor/.test(t)) return "meteor";
    if (/black-?hole|singularity/.test(t)) return "black-hole";
    if (/chest|treasure|supply|crate/.test(t)) return "chest";
    if (/double|coin/.test(t)) return "double-coins";
    if (/elite/.test(t)) return "elite";
    if (/poison/.test(t)) return "poison";
    return t;
  }
  const isGone = e => !e || e.active === false || e.destroyed || e.dead ||
    ["destroyed", "expired", "done", "gone"].includes(String(e.state || "").toLowerCase()) ||
    (Number.isFinite(e.hp) && Number.isFinite(e.maxHp) && e.maxHp > 0 && e.hp <= 0);
  const radiusOf = (e, d) => Math.max(4, num(e.r, num(e.radius, num(e.size, d))));
  const normView = view => {
    if (view && Number.isFinite(view.x0)) return view;
    if (view && Number.isFinite(view.camX))
      return { x0: view.camX - 90, y0: view.camY - 90, x1: view.camX + (view.w || W) + 90, y1: view.camY + (view.h || H) + 90 };
    return { x0: -120, y0: -120, x1: MAP_SIZE + 120, y1: MAP_SIZE + 120 };
  };
  const inView = (v, x, y, m = 90) => x >= v.x0 - m && x <= v.x1 + m && y >= v.y0 - m && y <= v.y1 + m;
  const profileOf = opts => (opts && opts.profile) ||
    (typeof NeonQuality !== "undefined" ? NeonQuality.lighting()
      : { level: 0, pools: 0, eventLights: 0, reflections: false, shadows: false, directional: 0, poolAlpha: 0 });
  const glowSetting = () => typeof SaveSys !== "undefined" && !!(SaveSys.data?.settings?.neonGlow);

  // --- cached radial light sprites (no per-frame gradients/blur) ---
  const _sprites = new Map();
  function lightSprite(color) {
    const rgb = parseColor(color);
    const key = rgb.join(",");
    let spr = _sprites.get(key);
    if (spr) return spr;
    if (_sprites.size > 48) _sprites.clear();
    spr = document.createElement("canvas");
    spr.width = spr.height = 96;
    const g = spr.getContext("2d");
    const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, rgba(rgb, 0.85));
    grad.addColorStop(0.35, rgba(rgb, 0.38));
    grad.addColorStop(1, rgba(rgb, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    _sprites.set(key, spr);
    return spr;
  }
  function drawPool(c, x, y, r, color, alpha, squash = 1) {
    if (alpha <= 0.004 || r <= 0) return;
    c.save();
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = clamp01(alpha);
    if (squash !== 1) { c.translate(x, y); c.scale(1, squash); c.drawImage(lightSprite(color), -r, -r, r * 2, r * 2); }
    else c.drawImage(lightSprite(color), x - r, y - r, r * 2, r * 2);
    c.restore();
  }
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  const hashStr = s => { let h = 0; s = String(s ?? ""); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  const PORTAL_COLORS = ["#00f3ff", "#ff007f", "#ffee00", "#00ff9d", "#b829ff", "#ff6a00"];
  const portalColor = (m, theme) => m.color ||
    (theme ? [theme.css.portal, theme.css.accent2, "#ffee00", "#00ff9d"] : PORTAL_COLORS)
      [hashStr(m.pairId ?? m.pair ?? m.linkId ?? m.id) % 4];

  // --- themed ground (readable with glow OFF) ---
  function drawGround(c, view, theme) {
    const glow = glowSetting();
    const x0 = Math.max(0, view.x0), y0 = Math.max(0, view.y0);
    const x1 = Math.min(MAP_SIZE, view.x1), y1 = Math.min(MAP_SIZE, view.y1);
    if (x1 <= x0 || y1 <= y0) return;
    c.save();
    c.fillStyle = rgba(theme.bg, 1);
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    const cell = MAP_SIZE / GRID_DIV;
    const ci0 = Math.max(0, Math.floor(x0 / cell)), ci1 = Math.min(GRID_DIV - 1, Math.floor(x1 / cell));
    const cj0 = Math.max(0, Math.floor(y0 / cell)), cj1 = Math.min(GRID_DIV - 1, Math.floor(y1 / cell));
    for (let i = ci0; i <= ci1; i++) for (let j = cj0; j <= cj1; j++) {
      const center = GRID_DIV % 2 === 1 && i === (GRID_DIV - 1) / 2 && j === (GRID_DIV - 1) / 2;
      c.fillStyle = rgba(center ? theme.zoneC : (i + j) % 2 ? theme.zoneB : theme.zoneA, 1);
      c.fillRect(Math.max(x0, i * cell), Math.max(y0, j * cell),
        Math.min(x1, (i + 1) * cell) - Math.max(x0, i * cell),
        Math.min(y1, (j + 1) * cell) - Math.max(y0, j * cell));
    }
    const gridA = lum(theme.grid) < 0.25 ? (glow ? 0.62 : 0.5) : (glow ? 0.07 : 0.055);
    c.strokeStyle = rgba(theme.grid, gridA);
    c.lineWidth = 1;
    c.beginPath();
    for (let x = Math.max(0, Math.floor(x0 / 100) * 100); x <= x1; x += 100) { c.moveTo(x, y0); c.lineTo(x, y1); }
    for (let y = Math.max(0, Math.floor(y0 / 100) * 100); y <= y1; y += 100) { c.moveTo(x0, y); c.lineTo(x1, y); }
    c.stroke();
    c.strokeStyle = rgba(theme.gridMajor, glow ? 0.18 : 0.13);
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 1; i < GRID_DIV; i++) {
      c.moveTo(i * cell, y0); c.lineTo(i * cell, y1);
      c.moveTo(x0, i * cell); c.lineTo(x1, i * cell);
    }
    c.stroke();
    // uifix5 depth pass: deterministic star specks + grid node
    // dots (hash of cell, zero allocation). Shed first on high
    // VFX tiers / smooth so Smooth stays genuinely smooth.
    const tier = (typeof window !== "undefined" ? (window.__neonVfxTier || 0) : 0);
    const mode = (typeof NeonQuality !== "undefined" && NeonQuality.mode)
      ? NeonQuality.mode() : "auto";
    if (tier <= 1 && mode !== "smooth") {
      c.fillStyle = rgba(theme.accent, glow ? 0.35 : 0.22);
      const step = mode === "hd" && tier === 0 ? 100 : 200;
      for (let gx = Math.floor(x0 / step) * step; gx <= x1; gx += step)
        for (let gy = Math.floor(y0 / step) * step; gy <= y1; gy += step) {
          let h = (gx * 374761393 + gy * 668265263) | 0;
          h = ((h ^ (h >> 13)) * 1274126177) | 0;
          const sx = gx + ((h >>> 8) % 80) + 10;
          const sy = gy + ((h >>> 18) % 80) + 10;
          if (sx < x0 || sx > x1 || sy < y0 || sy > y1) continue;
          c.fillRect(sx, sy, (h & 3) === 0 ? 2.4 : 1.4, (h & 3) === 0 ? 2.4 : 1.4);
        }
      c.fillStyle = rgba(theme.gridMajor, glow ? 0.5 : 0.35);
      for (let gx = Math.ceil(x0 / 100) * 100; gx <= x1; gx += 100)
        for (let gy = Math.ceil(y0 / 100) * 100; gy <= y1; gy += 100) {
          c.beginPath(); c.arc(gx, gy, 1.8, 0, Math.PI * 2); c.fill();
        }
    }
    c.strokeStyle = rgba(theme.border, 0.95);
    c.lineWidth = 4;
    c.strokeRect(0, 0, MAP_SIZE, MAP_SIZE);
    c.strokeStyle = rgba(theme.accent, 0.8);
    c.lineWidth = 5;
    c.lineCap = "round";
    const L = 90;
    c.beginPath();
    for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [MAP_SIZE, 0, -1, 1], [0, MAP_SIZE, 1, -1], [MAP_SIZE, MAP_SIZE, -1, -1]]) {
      c.moveTo(cx + sx * L, cy); c.lineTo(cx, cy); c.lineTo(cx, cy + sy * L);
    }
    c.stroke();
    c.restore();
  }

  // Key-light wash: bright from the theme light direction, gentle
  // falloff to a darker opposite side. Under all entities.
  function drawDirectionalWash(c, view, theme, profile) {
    if (!profile.level || !profile.directional) return;
    const x0 = Math.max(0, view.x0), y0 = Math.max(0, view.y0);
    const x1 = Math.min(MAP_SIZE, view.x1), y1 = Math.min(MAP_SIZE, view.y1);
    if (x1 <= x0 || y1 <= y0) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const lx = Math.cos(theme.lightAngle), ly = Math.sin(theme.lightAngle);
    const half = Math.hypot(x1 - x0, y1 - y0) / 2;
    c.save();
    let grad = c.createLinearGradient(cx + lx * half, cy + ly * half, cx - lx * half, cy - ly * half);
    grad.addColorStop(0, rgba(theme.light, 0.11 * profile.directional));
    grad.addColorStop(0.55, rgba(theme.light, 0));
    grad.addColorStop(1, "rgba(0,0,0,0)");
    c.globalCompositeOperation = "lighter";
    c.fillStyle = grad;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    grad = c.createLinearGradient(cx - lx * half, cy - ly * half, cx + lx * half * 0.4, cy + ly * half * 0.4);
    grad.addColorStop(0, `rgba(1,2,8,${0.16 * profile.directional})`);
    grad.addColorStop(1, "rgba(1,2,8,0)");
    c.globalCompositeOperation = "source-over";
    c.fillStyle = grad;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.restore();
  }

  // --- floor mechanisms / warnings (under entities) ---
  function drawBoostPad(c, m, theme, now) {
    const w = num(m.w, num(m.width, 118)), h = num(m.h, num(m.height, 64));
    const angle = num(m.angle, num(m.dir, (Number.isFinite(m.dx) || Number.isFinite(m.dy)) ? Math.atan2(m.dy || 0, m.dx || 0) : 0));
    const col = m.color || theme.css.boost;
    const dim = m.active === false || m.disabled ? 0.35 : 1;
    c.save();
    c.translate(m.x, m.y); c.rotate(angle);
    rr(c, -w / 2, -h / 2, w, h, 12);
    c.fillStyle = rgba(parseColor(col), 0.1 * dim); c.fill();
    c.strokeStyle = rgba(parseColor(col), 0.6 * dim); c.lineWidth = 2; c.stroke();
    c.strokeStyle = rgba(parseColor(col), 0.35 * dim); c.lineWidth = 3; c.lineCap = "round";
    c.beginPath();
    c.moveTo(-w / 2 + 6, -h / 2 + 5); c.lineTo(w / 2 - 6, -h / 2 + 5);
    c.moveTo(-w / 2 + 6, h / 2 - 5); c.lineTo(w / 2 - 6, h / 2 - 5);
    c.stroke();
    const span = w - 34, flow = (now * 0.09) % 30;
    c.lineWidth = 5; c.lineJoin = "round";
    for (let k = -1; k < 5; k++) {
      const x = -w / 2 + 14 + ((k * 30 + flow) % span + span) % span;
      const fade = Math.sin(Math.PI * (x + w / 2) / w);
      c.strokeStyle = rgba(parseColor(col), (0.25 + 0.65 * fade) * dim);
      c.beginPath();
      c.moveTo(x - 8, -h * 0.26); c.lineTo(x + 6, 0); c.lineTo(x - 8, h * 0.26);
      c.stroke();
    }
    c.restore();
  }
  function drawPortalBase(c, m, theme, now) {
    const r = radiusOf(m, 34);
    const col = parseColor(portalColor(m, theme));
    const dim = m.disabled || (Number.isFinite(m.cooldown) && m.cooldown > 0) ? 0.4 : 1;
    c.save();
    c.translate(m.x, m.y);
    c.beginPath(); c.ellipse(0, r * 0.32, r * 1.05, r * 0.4, 0, 0, TAU);
    c.fillStyle = rgba(col, 0.13 * dim); c.fill();
    c.strokeStyle = rgba(col, 0.55 * dim); c.lineWidth = 2; c.stroke();
    c.restore();
  }
  function drawWellFloor(c, m, theme, now) {
    const rawR = radiusOf(m, 30);
    const pull = num(m.pullRadius, num(m.range, rawR > 90 ? rawR : Math.max(rawR * 3.2, 150)));
    const r = rawR > 90 ? Math.max(26, Math.min(44, pull * 0.15)) : rawR;
    const col = parseColor(m.color || theme.css.well);
    c.save();
    c.translate(m.x, m.y);
    c.strokeStyle = rgba(col, 0.1); c.lineWidth = 1.5;
    c.setLineDash([6, 10]); c.lineDashOffset = now * 0.02;
    c.beginPath(); c.arc(0, 0, pull, 0, TAU); c.stroke();
    c.setLineDash([]);
    for (let i = 0; i < 3; i++) {
      const squash = 0.55 + 0.18 * Math.sin(now * 0.003 + i * 1.7);
      c.save();
      c.rotate(now * 0.0009 * (i % 2 ? -1 : 1) + i);
      c.scale(1, squash);
      c.strokeStyle = rgba(i === 1 ? theme.accent2 : col, 0.4 - i * 0.09);
      c.lineWidth = 2.2 - i * 0.4;
      c.beginPath(); c.arc(0, 0, r * (1.25 + i * 0.6), 0, TAU); c.stroke();
      c.restore();
    }
    c.strokeStyle = rgba(col, 0.65); c.lineWidth = 3; c.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + now * 0.0012;
      const rrIn = pull * (0.62 + 0.08 * Math.sin(now * 0.005 + i));
      const x = Math.cos(a) * rrIn, y = Math.sin(a) * rrIn;
      c.beginPath();
      c.moveTo(x + Math.cos(a + 2.6) * 10, y + Math.sin(a + 2.6) * 10);
      c.lineTo(x - Math.cos(a) * 8, y - Math.sin(a) * 8);
      c.lineTo(x + Math.cos(a - 2.6) * 10, y + Math.sin(a - 2.6) * 10);
      c.stroke();
    }
    c.restore();
  }
  function meteorProgress(e, now) {
    if (Number.isFinite(e.progress)) return clamp01(e.progress);
    const eta = num(e.etaSec, num(e.eta, NaN));
    const dur = num(e.durationSec, num(e.duration, num(e.warnTime, NaN)));
    if (Number.isFinite(eta) && Number.isFinite(dur) && dur > 0) return clamp01(1 - eta / dur);
    if (Number.isFinite(e.impactAt)) {
      const start = num(e.startedAt, e.impactAt - 2500);
      return clamp01((now - start) / Math.max(1, e.impactAt - start));
    }
    return 0.5 + 0.5 * Math.sin(now * 0.004 + (e.x + e.y) * 0.01);
  }
  function drawMeteorWarning(c, e, now) {
    const r = radiusOf(e, 92);
    const prog = meteorProgress(e, now);
    const state = String(e.state || "").toLowerCase();
    c.save();
    c.translate(e.x, e.y);
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.012);
    c.beginPath(); c.arc(0, 0, r, 0, TAU);
    c.fillStyle = `rgba(255,45,45,${0.05 + 0.05 * pulse + 0.08 * prog})`; c.fill();
    c.strokeStyle = `rgba(255,70,50,${0.55 + 0.4 * pulse})`; c.lineWidth = 2.5;
    c.setLineDash([12, 8]); c.lineDashOffset = -now * 0.03;
    c.stroke(); c.setLineDash([]);
    c.strokeStyle = "rgba(255,180,60,.9)"; c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, Math.max(6, r * (1 - prog)), 0, TAU); c.stroke();
    c.strokeStyle = "rgba(255,90,60,.85)"; c.lineWidth = 2.5; c.lineCap = "round";
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      c.moveTo(Math.cos(a) * (r + 4), Math.sin(a) * (r + 4));
      c.lineTo(Math.cos(a) * (r + 16), Math.sin(a) * (r + 16));
    }
    c.stroke();
    c.fillStyle = "#ffb03c";
    c.beginPath(); c.arc(0, 0, 3.5 + pulse * 1.5, 0, TAU); c.fill();
    if (state === "falling" || prog > 0.82) {
      const k = state === "falling" ? prog : (prog - 0.82) / 0.18;
      const hx = -150 * (1 - k), hy = -190 * (1 - k);
      c.strokeStyle = "rgba(255,140,40,.75)"; c.lineWidth = 6;
      c.beginPath(); c.moveTo(hx - 70, hy - 88); c.lineTo(hx, hy); c.stroke();
      c.strokeStyle = "rgba(255,240,200,.95)"; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(hx - 46, hy - 58); c.lineTo(hx, hy); c.stroke();
      c.fillStyle = "#fff3d6";
      c.beginPath(); c.arc(hx, hy, 7, 0, TAU); c.fill();
    }
    c.restore();
  }

  // --- ground lighting: shadows, reflections, light pools ---
  function drawGroundLighting(c, view, world, profile, now) {
    if (!profile.level) return; // glow OFF / smooth / tier 3: zero cost
    const theme = world.theme;
    const sx = -Math.cos(theme.lightAngle), sy = -Math.sin(theme.lightAngle);
    if (profile.shadows && typeof window !== "undefined" && window.NeonDecor?.drawCastShadow) {
      const cast = (kind, ent, cap) => {
        let n = 0;
        for (const e of ent) {
          if (n >= cap || !e || !inView(view, e.x, e.y, 140)) continue;
          const r = radiusOf(e, 16);
          const d = 9 + r * 0.42;
          window.NeonDecor.drawCastShadow(c, kind, e, sx * d, sy * d, kind === "obstacle" ? 0.4 : 0.32);
          n++;
        }
      };
      cast("obstacle", world.obstacles, 40);
      cast("round", world.mechanisms.filter(m => mechKind(m) === "barrel" && !isGone(m)), 24);
      cast("enemy", world.enemies, profile.level >= 3 ? 70 : profile.level === 2 ? 45 : 28);
      cast("ship", world.players, 8);
    }
    if (profile.reflections) {
      for (const o of world.obstacles)
        if (inView(view, o.x, o.y, 160))
          drawPool(c, o.x, o.y + radiusOf(o, 30) * 0.85, radiusOf(o, 30) * 1.55, theme.css.obstacle, 0.1, 0.36);
      for (const p of world.players)
        if (p && inView(view, p.x, p.y, 140))
          drawPool(c, p.x, p.y + 20, 44, p.skinColor || p.color || theme.css.accent, 0.13, 0.36);
      for (const e of world.enemies)
        if (e && (e.type === "BOSS" || e.elite || e.isElite) && inView(view, e.x, e.y, 160))
          drawPool(c, e.x, e.y + radiusOf(e, 20) * 0.8, radiusOf(e, 20) * 1.7, e.color || "#ff0055", 0.11, 0.36);
    }
    // Bullet light pools: capped, density-shed, stride-sampled
    // (deterministic — no flicker as bullets enter/leave).
    if (profile.pools > 0) {
      const total = world.bullets.length + world.enemyBullets.length;
      let cap = profile.pools;
      if (total > 260) cap = Math.floor(cap * 0.35);
      else if (total > 150) cap = Math.floor(cap * 0.6);
      if (cap > 0) {
        const vis = [];
        for (const b of world.bullets) if (b && inView(view, b.x, b.y, 60)) vis.push([b, 1]);
        for (const b of world.enemyBullets) if (b && inView(view, b.x, b.y, 60)) vis.push([b, 0.5]);
        const stride = Math.max(1, Math.ceil(vis.length / cap));
        for (let i = 0; i < vis.length; i += stride) {
          const [b, mul] = vis[i];
          const r = Math.max(17, Math.min(46, (b.visualR || b.r || 5) * 4.2));
          drawPool(c, b.x, b.y + 4, r, b.color || theme.css.accent, profile.poolAlpha * mul);
        }
      }
    }
    // Mechanism / event lights, priority-ordered, capped.
    if (profile.eventLights > 0) {
      const lights = [];
      for (const e of world.events) {
        if (isGone(e) || !inView(view, e.x, e.y, 220)) continue;
        const k = eventKind(e);
        if (k === "black-hole") lights.push([e.x, e.y, radiusOf(e, 42) * 3, e.color || "#b829ff", 0.16]);
        else if (k === "chest" && !e.opened) lights.push([e.x, e.y, 64, "#ffee00", 0.15]);
        else if (k === "meteor") lights.push([e.x, e.y, radiusOf(e, 92) * 0.9, "#ff5a3c", 0.1]);
      }
      for (const m of world.mechanisms) {
        if (isGone(m) || !inView(view, m.x, m.y, 220)) continue;
        const k = mechKind(m);
        if (k === "portal") lights.push([m.x, m.y, radiusOf(m, 34) * 2.5, portalColor(m, world.theme), 0.19]);
        else if (k === "gravity-well") lights.push([m.x, m.y, radiusOf(m, 30) * 3, m.color || theme.css.well, 0.15]);
        else if (k === "boost") lights.push([m.x, m.y, 78, m.color || theme.css.boost, 0.1, 0.5]);
        else if (k === "barrel") {
          const hurt = Number.isFinite(m.hp) && Number.isFinite(m.maxHp) && m.hp < m.maxHp * 0.35;
          lights.push([m.x, m.y, 46, m.color || theme.css.barrel, hurt ? 0.13 + 0.07 * Math.sin(now * 0.02) : 0.07]);
        }
      }
      for (const [x, y, r, col, a, sq] of lights.slice(0, profile.eventLights))
        drawPool(c, x, y + 6, r, col, a, sq || 1);
    }
  }

  // --- props (above ground, below ships) ---
  function drawBarrel(c, m, theme, now) {
    const r = radiusOf(m, 20);
    const frac = Number.isFinite(m.hp) && Number.isFinite(m.maxHp) && m.maxHp > 0
      ? clamp01(m.hp / m.maxHp) : 1;
    c.save();
    c.translate(m.x, m.y);
    c.beginPath(); c.arc(0, 0, r, 0, TAU);
    c.fillStyle = "#1c0f06"; c.fill();
    c.strokeStyle = m.color || theme.css.barrel; c.lineWidth = 2.8; c.stroke();
    c.beginPath(); c.arc(0, 0, r * 0.72, 0, TAU);
    c.strokeStyle = "rgba(255,179,0,.75)"; c.lineWidth = 2; c.stroke();
    // Hazard cross + core.
    c.strokeStyle = "#ffb300"; c.lineWidth = 3.4; c.lineCap = "round";
    c.beginPath();
    c.moveTo(-r * 0.42, -r * 0.42); c.lineTo(r * 0.42, r * 0.42);
    c.moveTo(r * 0.42, -r * 0.42); c.lineTo(-r * 0.42, r * 0.42);
    c.stroke();
    const low = frac < 0.35;
    c.fillStyle = low && Math.sin(now * 0.02) > 0 ? "#ff2d2d" : "#ffee00";
    c.beginPath(); c.arc(0, 0, r * 0.2, 0, TAU); c.fill();
    // Damage cracks appear as HP drops.
    const cracks = frac >= 0.99 ? 0 : frac > 0.66 ? 2 : frac > 0.35 ? 4 : 6;
    if (cracks) {
      c.strokeStyle = "rgba(255,240,220,.8)"; c.lineWidth = 1.4;
      const seed = hashStr(m.id ?? (m.x + "," + m.y));
      c.beginPath();
      for (let i = 0; i < cracks; i++) {
        const a = ((seed >> (i * 3)) % 628) / 100;
        c.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
        c.lineTo(Math.cos(a + 0.35) * r * 0.62, Math.sin(a + 0.35) * r * 0.62);
        c.lineTo(Math.cos(a + 0.1) * r * 0.92, Math.sin(a + 0.1) * r * 0.92);
      }
      c.stroke();
    }
    if (low) {
      c.strokeStyle = `rgba(255,45,45,${0.45 + 0.4 * Math.sin(now * 0.02)})`;
      c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, r + 5 + Math.sin(now * 0.02) * 2, 0, TAU); c.stroke();
    }
    if (frac < 1) {
      c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(-r, -r - 11, r * 2, 4);
      c.fillStyle = frac > 0.35 ? "#ffb300" : "#ff2d2d";
      c.fillRect(-r, -r - 11, r * 2 * frac, 4);
    }
    c.restore();
  }
  function drawPortal(c, m, theme, now) {
    const r = radiusOf(m, 34);
    const col = parseColor(portalColor(m, theme));
    const dim = m.disabled || (Number.isFinite(m.cooldown) && m.cooldown > 0) ? 0.4 : 1;
    const dir = hashStr(m.pairId ?? m.id) % 2 ? 1 : -1;
    c.save();
    c.translate(m.x, m.y);
    c.lineCap = "round";
    for (let ring = 0; ring < 2; ring++) {
      const rad = r * (ring ? 0.7 : 1);
      const rot = now * 0.0022 * dir * (ring ? -1.6 : 1);
      c.strokeStyle = rgba(col, (ring ? 0.75 : 0.95) * dim);
      c.lineWidth = ring ? 2.4 : 3.6;
      for (let s = 0; s < 3; s++) {
        const a0 = rot + s * TAU / 3;
        c.beginPath(); c.arc(0, 0, rad, a0, a0 + TAU / 3 * 0.62); c.stroke();
      }
    }
    c.strokeStyle = rgba(col, 0.5 * dim); c.lineWidth = 1.6;
    c.setLineDash([4, 7]); c.lineDashOffset = now * 0.04 * dir;
    c.beginPath(); c.arc(0, 0, r * 0.46, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.fillStyle = rgba(col, 0.2 * dim);
    c.beginPath(); c.arc(0, 0, r * 0.42, 0, TAU); c.fill();
    c.fillStyle = `rgba(255,255,255,${0.85 * dim})`;
    c.beginPath(); c.arc(0, 0, 3.2, 0, TAU); c.fill();
    // Rising motes (deterministic phases, no state).
    c.fillStyle = rgba(col, 0.8 * dim);
    for (let i = 0; i < 3; i++) {
      const ph = ((now * 0.00045 + i / 3 + (hashStr(m.id) % 10) / 10) % 1);
      const a = ph * TAU * dir + i * 2.1;
      c.globalAlpha = (1 - ph) * dim;
      c.beginPath();
      c.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55 - ph * 26, 2.2, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
  }
  function drawWellCore(c, m, theme, now) {
    const rawR = radiusOf(m, 30);
    const r = rawR > 90 ? Math.max(26, Math.min(44, rawR * 0.15)) : rawR;
    const col = parseColor(m.color || theme.css.well);
    c.save();
    c.translate(m.x, m.y);
    c.save();
    c.rotate(-0.35); c.scale(1, 0.42);
    c.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      c.strokeStyle = rgba(i === 1 ? theme.accent2 : col, 0.75 - i * 0.18);
      c.lineWidth = 3.4 - i * 0.8;
      c.setLineDash([26, 14]); c.lineDashOffset = now * (0.05 + i * 0.02) * (i % 2 ? -1 : 1);
      c.beginPath(); c.arc(0, 0, r * (0.95 + i * 0.34), 0, TAU); c.stroke();
    }
    c.setLineDash([]);
    c.restore();
    c.beginPath(); c.arc(0, 0, r * 0.58, 0, TAU);
    c.fillStyle = "#02010a"; c.fill();
    c.strokeStyle = rgba(col, 0.95); c.lineWidth = 2.4; c.stroke();
    c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 1.2;
    c.beginPath(); c.arc(0, 0, r * 0.66, now * 0.004, now * 0.004 + 2.2); c.stroke();
    c.restore();
  }
  function drawChest(c, e, now) {
    const opened = !!e.opened || String(e.state || "").toLowerCase() === "opened";
    const bob = opened ? 0 : Math.sin(now * 0.004 + (e.x + e.y) * 0.01) * 3;
    c.save();
    c.translate(e.x, e.y + bob);
    c.globalAlpha = opened ? 0.55 : 1;
    // Body + lid.
    rr(c, -23, -6, 46, 26, 5);
    c.fillStyle = "#241304"; c.fill();
    c.strokeStyle = "#ffb300"; c.lineWidth = 2.6; c.stroke();
    c.save();
    if (opened) { c.translate(-23, -6); c.rotate(-0.7); c.translate(23, 6); }
    rr(c, -23, -20, 46, 16, 7);
    c.fillStyle = "#331b05"; c.fill();
    c.strokeStyle = "#ffee00"; c.lineWidth = 2.6; c.stroke();
    c.restore();
    // Bands + lock diamond + seam glow.
    c.strokeStyle = "rgba(255,179,0,.8)"; c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-13, -18); c.lineTo(-13, 18);
    c.moveTo(13, -18); c.lineTo(13, 18);
    c.stroke();
    if (!opened) {
      c.strokeStyle = `rgba(255,238,0,${0.55 + 0.35 * Math.sin(now * 0.008)})`;
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(-21, -5); c.lineTo(21, -5); c.stroke();
    }
    c.save();
    c.translate(0, -2); c.rotate(Math.PI / 4);
    c.fillStyle = "#ffee00"; c.fillRect(-5, -5, 10, 10);
    c.strokeStyle = "#7a4d00"; c.lineWidth = 1.6; c.strokeRect(-5, -5, 10, 10);
    c.restore();
    if (!opened) {
      c.fillStyle = "#fff6c9";
      for (let i = 0; i < 3; i++) {
        const ph = ((now * 0.0007 + i / 3) % 1);
        c.globalAlpha = Math.sin(ph * Math.PI);
        const x = Math.sin(i * 2.4 + e.x) * 26, y = -24 - ph * 22;
        c.beginPath();
        c.moveTo(x, y - 5); c.lineTo(x + 2, y); c.lineTo(x, y + 5); c.lineTo(x - 2, y);
        c.closePath(); c.fill();
      }
      c.globalAlpha = 1;
    }
    c.restore();
  }
  function drawBlackHole(c, e, theme, now) {
    const r = radiusOf(e, 42);
    const pull = num(e.pullRadius, num(e.range, r * 4));
    const col = parseColor(e.color || "#b829ff");
    c.save();
    c.translate(e.x, e.y);
    c.strokeStyle = rgba(col, 0.15); c.lineWidth = 1.5;
    c.setLineDash([7, 11]); c.lineDashOffset = now * 0.025;
    c.beginPath(); c.arc(0, 0, pull, 0, TAU); c.stroke();
    c.setLineDash([]);
    // Inward spiral motes.
    c.fillStyle = rgba(theme.accent2, 0.8);
    for (let i = 0; i < 8; i++) {
      const ph = ((now * 0.00035 + i / 8) % 1);
      const a = i * 0.9 + ph * 4.5;
      const rad = pull * (1 - ph * 0.82);
      c.globalAlpha = 0.25 + 0.65 * ph;
      c.beginPath(); c.arc(Math.cos(a) * rad, Math.sin(a) * rad, 1.6 + ph * 1.8, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    drawWellCore(c, { ...e, x: 0, y: 0, r }, theme, now);
    c.restore();
  }
  function drawEliteMarker(c, x, y, r, now) {
    const bob = Math.sin(now * 0.006 + x * 0.01) * 2.5;
    c.save();
    c.translate(x, y);
    c.strokeStyle = "rgba(255,210,60,.75)"; c.lineWidth = 2.2; c.lineCap = "round";
    const b = r + 7, L = 9;
    c.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      c.moveTo(sx * b, sy * b - sy * L); c.lineTo(sx * b, sy * b); c.lineTo(sx * b - sx * L, sy * b);
    }
    c.stroke();
    c.translate(0, -r - 17 + bob);
    c.rotate(Math.PI / 4);
    c.fillStyle = "#ffd23c"; c.fillRect(-5.5, -5.5, 11, 11);
    c.strokeStyle = "rgba(60,35,0,.9)"; c.lineWidth = 1.6; c.strokeRect(-5.5, -5.5, 11, 11);
    c.rotate(-Math.PI / 4);
    c.fillStyle = "#fff6c9";
    c.beginPath(); c.arc(0, 0, 2, 0, TAU); c.fill();
    c.restore();
  }

  // --- public draw entry points ---
  function beginWorld(c, view, scene, opts) {
    opts = opts || {};
    const v = normView(view);
    const world = collectWorld(scene, opts);
    const now = num(opts.now, performance.now());
    drawGround(c, v, world.theme);
    drawDirectionalWash(c, v, world.theme, profileOf(opts));
    // Portal pair link (only when both ends are reasonably near).
    const portals = world.mechanisms.filter(m => mechKind(m) === "portal" && !isGone(m));
    c.save();
    c.lineWidth = 1.6; c.setLineDash([5, 9]); c.lineDashOffset = -now * 0.03;
    for (let i = 0; i < portals.length; i++) for (let j = i + 1; j < portals.length; j++) {
      const a = portals[i], b = portals[j];
      const samePair = (a.pairId ?? a.pair ?? a.linkId) !== undefined &&
        (a.pairId ?? a.pair ?? a.linkId) === (b.pairId ?? b.pair ?? b.linkId);
      if (!samePair || Math.hypot(a.x - b.x, a.y - b.y) > 950) continue;
      c.strokeStyle = rgba(parseColor(portalColor(a, world.theme)), 0.16);
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    c.restore();
    for (const m of world.mechanisms) {
      if (isGone(m) || !inView(v, m.x, m.y, 260)) continue;
      const k = mechKind(m);
      if (k === "boost") drawBoostPad(c, m, world.theme, now);
      else if (k === "portal") drawPortalBase(c, m, world.theme, now);
      else if (k === "gravity-well") drawWellFloor(c, m, world.theme, now);
    }
    for (const e of world.events)
      if (!isGone(e) && eventKind(e) === "meteor" && inView(v, e.x, e.y, 320))
        drawMeteorWarning(c, e, now);
    drawGroundLighting(c, v, world, profileOf(opts), now);
    return world;
  }
  function drawWorldProps(c, view, scene, opts) {
    opts = opts || {};
    const v = normView(view);
    const world = collectWorld(scene, opts);
    const now = num(opts.now, performance.now());
    for (const m of world.mechanisms) {
      if (isGone(m) || !inView(v, m.x, m.y, 220)) continue;
      const k = mechKind(m);
      if (k === "barrel") drawBarrel(c, m, world.theme, now);
      else if (k === "portal") drawPortal(c, m, world.theme, now);
      else if (k === "gravity-well") drawWellCore(c, m, world.theme, now);
    }
    for (const e of world.events) {
      if (isGone(e) || (eventKind(e) !== "poison" && !inView(v, e.x, e.y, 320))) continue;
      const k = eventKind(e);
      if (k === "chest") drawChest(c, e, now);
      else if (k === "black-hole") drawBlackHole(c, e, world.theme, now);
      else if (k === "poison") {
        // Safe circle ring + green tint outside (even-odd hole).
        const R = e.radius || e.r || 650;
        c.save();
        c.beginPath();
        c.rect(v.x0 - 100, v.y0 - 100, (v.x1 - v.x0) + 200, (v.y1 - v.y0) + 200);
        c.arc(e.x, e.y, R, 0, TAU, true);
        c.fillStyle = "rgba(57,255,20,.13)";
        c.fill("evenodd");
        c.strokeStyle = `rgba(57,255,20,${0.75 + 0.25 * Math.sin(now * 0.01)})`;
        c.lineWidth = 4;
        c.beginPath(); c.arc(e.x, e.y, R, 0, TAU); c.stroke();
        c.restore();
      }
    }
    return world;
  }
  function drawWorldOverlays(c, view, scene, opts) {
    opts = opts || {};
    const v = normView(view);
    const world = collectWorld(scene, opts);
    const now = num(opts.now, performance.now());
    for (const e of world.enemies)
      if (e && (e.elite || e.isElite || e.eliteTier > 0) && inView(v, e.x, e.y, 140))
        drawEliteMarker(c, e.x, e.y, radiusOf(e, 18), now);
    for (const e of world.events)
      if (!isGone(e) && eventKind(e) === "elite" && inView(v, e.x, e.y, 140))
        drawEliteMarker(c, e.x, e.y, radiusOf(e, 20), now);
    return world;
  }
  // Screen-space: call after ctx.restore() (no camera transform).
  function drawEventBanner(c, scene, opts) {
    opts = opts || {};
    const world = collectWorld(scene, opts);
    const now = num(opts.now, performance.now());
    const ev = world.events.find(e => !isGone(e) && eventKind(e) === "double-coins");
    if (!ev) return;
    let remain = num(ev.remainingSec, NaN);
    if (!Number.isFinite(remain) && Number.isFinite(ev.remaining))
      remain = ev.remaining > 600 ? ev.remaining / 1000 : ev.remaining;
    if (!Number.isFinite(remain) && Number.isFinite(ev.endsAt)) {
      const clock = ev.endsAt > 1e12 ? Date.now() : now;
      remain = Math.max(0, (ev.endsAt - clock) / 1000);
    }
    const mult = num(ev.multiplier, 2);
    const label = `×${mult} COINS` + (Number.isFinite(remain) ? `  ${Math.ceil(remain)}s` : "");
    const w = 172, h = 27;
    const x = (num(opts.screenW, typeof W !== "undefined" ? W : 360) - w) / 2;
    const y = num(opts.y, 48);
    c.save();
    rr(c, x, y, w, h, 13);
    c.fillStyle = "rgba(24,16,2,.85)"; c.fill();
    c.strokeStyle = `rgba(255,210,60,${0.7 + 0.3 * Math.sin(now * 0.008)})`;
    c.lineWidth = 2; c.stroke();
    for (const cx of [x + 17, x + w - 17]) {
      c.fillStyle = "#ffd23c";
      c.beginPath(); c.arc(cx, y + h / 2, 7, 0, TAU); c.fill();
      c.strokeStyle = "#8a5d00"; c.lineWidth = 1.6; c.stroke();
      c.fillStyle = "#8a5d00";
      c.font = "900 9px Orbitron, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("$", cx, y + h / 2 + 0.5);
    }
    c.fillStyle = "#ffe98a";
    c.font = "800 13px Orbitron, 'Noto Sans TC', sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(label, x + w / 2, y + h / 2 + 0.5);
    c.restore();
  }
  function drawMinimapDots(c, x0, y0, size, scene, opts) {
    const world = collectWorld(scene, opts);
    const k = size / MAP_SIZE;
    const dot = (x, y, r, col) => {
      c.fillStyle = col;
      c.beginPath(); c.arc(x0 + x * k, y0 + y * k, r, 0, TAU); c.fill();
    };
    for (const m of world.mechanisms) {
      if (isGone(m)) continue;
      const kind = mechKind(m);
      if (kind === "barrel") dot(m.x, m.y, 2, "rgba(255,140,0,.9)");
      else if (kind === "portal") dot(m.x, m.y, 2.6, portalColor(m, world.theme));
      else if (kind === "gravity-well") dot(m.x, m.y, 3, "rgba(184,41,255,.95)");
      else if (kind === "boost") dot(m.x, m.y, 2, "rgba(0,243,255,.8)");
    }
    for (const e of world.events) {
      if (isGone(e)) continue;
      const kind = eventKind(e);
      if (kind === "chest" && !e.opened) dot(e.x, e.y, 3, "#ffee00");
      else if (kind === "black-hole") dot(e.x, e.y, 3.4, "#d946ef");
      else if (kind === "meteor") dot(e.x, e.y, 2.6, "rgba(255,80,50,.95)");
      else if (kind === "poison") {
        c.strokeStyle = "rgba(57,255,20,.95)"; c.lineWidth = 1.6;
        c.beginPath();
        c.arc(x0 + e.x * k, y0 + e.y * k, (e.radius || e.r || 650) * k, 0, TAU);
        c.stroke();
      }
    }
  }

  return { beginWorld, drawWorldProps, drawWorldOverlays, drawEventBanner,
    drawMinimapDots, collectWorld, resolveTheme, resolveMapId,
    drawGround, drawGroundLighting, mechKind, eventKind, PRESETS };
})();
if (typeof window !== "undefined") window.NeonRender = NeonRender;


function drawMinimap(world) {
  if (!player) return; // uifix7: radar minimap forced ON
  const size = Math.min(148, W * 0.22);
  // Circular minimap top-left, below the vitals panel on portrait.
  const x0 = 12, y0 = W < 600 ? 74 : 128;
  const k = size / MAP_SIZE;

  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.arc(x0 + size / 2, y0 + size / 2, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(4,6,12,${Math.max(0.05, Math.min(0.92, 0.34 * (window.__uiGlassScale || 1))).toFixed(3)})`; // uifix12 glass minimap follows transparency slider
  ctx.fill();
  ctx.clip();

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
  if (typeof NeonRender !== "undefined") NeonRender.drawMinimapDots(ctx, x0, y0, size, world);

  enemies.forEach(e => {
    ctx.fillStyle = e.elite || e.isElite ? "#ffd23c" : e.type === "BOSS" ? "#ff0055" : "rgba(255,0,127,.85)";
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
  ctx.save();
  ctx.strokeStyle = "rgba(190,240,255,.65)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x0 + size / 2, y0 + size / 2, size / 2, 0, Math.PI * 2);
  ctx.stroke();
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
    const shakeAmp = screenShake * (window.NeonQualityPack ? NeonQualityPack.shakeScale() : 1);
    camX += (Math.random() - 0.5) * shakeAmp;
    camY += (Math.random() - 0.5) * shakeAmp;
    screenShake = Math.max(0, screenShake - 0.55); // dt-ish decay, capped feel
  }
  ctx.translate(-camX, -camY);

  // Viewport culling (90px margin) for entities/particles/bullets.
  const inView = (x, y) =>
    x >= camX - 90 && x <= camX + W + 90 && y >= camY - 90 && y <= camY + H + 90;

  // Themed ground + floor mechanisms + meteor warnings + fake
  // ray-tracing ground lighting (zero cost when glow is OFF).
  const view = { x0: camX - 90, y0: camY - 90, x1: camX + W + 90, y1: camY + H + 90 };
  const nowMs = performance.now();
  const world = NeonRender.beginWorld(ctx, view,
    { players: [player], enemies, obstacles, bullets, enemyBullets }, { now: nowMs });

  gems.forEach(g => {
    if (!inView(g.x, g.y)) return;
    ctx.fillStyle = "rgba(0,0,0,.3)";
    ctx.beginPath();
    ctx.ellipse(g.x, g.y + g.r * 0.7, g.r * 0.9, g.r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = g.type === "XP" ? "#00f3ff" : "#ffee00";
    ctx.beginPath();
    ctx.moveTo(g.x, g.y - g.r * 1.25); ctx.lineTo(g.x + g.r * 0.8, g.y);
    ctx.lineTo(g.x, g.y + g.r * 1.25); ctx.lineTo(g.x - g.r * 0.8, g.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(4,6,12,.85)"; ctx.lineWidth = 1.2; ctx.stroke();
    if (glowOn) {
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r * 0.3, 0, Math.PI * 2); ctx.fill();
    }
  });

  obstacles.forEach(o => {
    if (!inView(o.x, o.y)) return;
    if (window.NeonDecor?.renderObstacle) {
      window.NeonDecor.renderObstacle(ctx, o, !glowOn, world.theme.css.obstacle, world.theme.css.obstacleFill);
    } else {
      ctx.fillStyle = "rgba(255,128,255,.35)";
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill();
    }
  });

  // Barrels / portals / gravity wells / chests / black holes.
  NeonRender.drawWorldProps(ctx, view, world, { now: nowMs });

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
    // Sniper/boss telegraph: dashed aim line ~0.4s before firing
    // (static line under reduced motion, never a strobe).
    if ((e.type === "SNIPER" || e.type === "BOSS") && e.shootTick !== undefined) {
      const period = e.type === "BOSS" ? 140 : 110;
      if (e.shootTick > period - 24 && Math.hypot(player.x - e.x, player.y - e.y) < 560) {
        ctx.save();
        ctx.strokeStyle = "rgba(255,0,85,.4)"; ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 7]);
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(player.x, player.y); ctx.stroke();
        ctx.restore();
      }
    }
    if (window.NeonDecor && window.NeonDecor.renderEnemy) {
      window.NeonDecor.renderEnemy(ctx, e, !glowOn);
    } else {
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
    }
    if (e.flashTick > 0) { // hit flash: white hull outline, render-only
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 2, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (e.hp < e.maxHp) {
      const bw = Math.max(24, Math.min(64, e.r * 1.6));
      ctx.fillStyle = "rgba(0,0,0,.65)";
      ctx.fillRect(e.x - bw / 2 - 1, e.y - e.r - 9, bw + 2, 5);
      ctx.fillStyle = "#ff0055";
      ctx.fillRect(e.x - bw / 2, e.y - e.r - 8, bw * Math.max(0, e.hp / e.maxHp), 3);
    }
  });

  NeonRender.drawWorldOverlays(ctx, view, world, { now: nowMs });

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
    bulletOpts.visualR = (b.visualR || b.r) * (0.55 + 0.45 * frac);
    renderBulletShape(ctx, b, bulletOpts);
    ctx.restore();
  });

  // --- VFX layer, all before enemy bullets ---
  for (let pi = Math.max(0, particles.length - [180,130,80,45][vfxTier]); pi < particles.length; pi++) { const p = particles[pi];
    if (!inView(p.x, p.y)) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    if (vfxTier <= 1 && (p.vx || p.vy)) {
      // Motion streaks read better than dots (HD/Auto only).
      ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(1, p.size * 0.8);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p.x - (p.vx || 0) * 2.2, p.y - (p.vy || 0) * 2.2);
      ctx.lineTo(p.x, p.y); ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (let si = Math.max(0, shockwaves.length - [18,14,9,5][vfxTier]); si < shockwaves.length; si++) { const s = shockwaves[si];
    if (!inView(s.x, s.y)) continue;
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
    if (glowOn && s.r > 26) {
      ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha)) * 0.45;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.78, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  drawLightningBolts(glowOn);
  drawTrailSegs(inView, glowOn);
  drawVampMotes(glowOn);
  drawMuzzleFlashes(glowOn);
  drawOrbitals(glowOn);
  drawDrones(glowOn);

  // Enemy bullets last among entities: dark outline + hot core so
  // they stay readable over every VFX layer.
  // Batch 1 readability tails: density hysteresis so tails do not
  // flicker as bullet count oscillates around the cap.
  if (draw._tailOn === undefined) draw._tailOn = true;
  if (enemyBullets.length > 180) draw._tailOn = false;
  else if (enemyBullets.length < 140) draw._tailOn = true;
  const tailsOn = draw._tailOn && vfxTier <= 1;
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
    // Velocity tail (visual only, never hitbox): direction reads at
    // a glance / after zoom-out; length clamped to the diamond size.
    if (tailsOn && (b.vx || b.vy)) {
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 0.5) {
        const tl = Math.min(er * 3.2, sp * 3);
        ctx.strokeStyle = b.color || "#ff0055";
        ctx.globalAlpha = 0.32 * (0.45 + 0.55 * efrac);
        ctx.lineWidth = Math.max(1.2, er * 0.55);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(b.x - (b.vx / sp) * tl, b.y - (b.vy / sp) * tl);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    // Diamond silhouette (shape, not just colour) so enemy rounds
    // read instantly against round player/gem shapes.
    ctx.fillStyle = b.color || "#ff0055";
    ctx.beginPath();
    ctx.moveTo(b.x, b.y - er * 1.25); ctx.lineTo(b.x + er, b.y);
    ctx.lineTo(b.x, b.y + er * 1.25); ctx.lineTo(b.x - er, b.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(4,6,12,.9)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(b.x, b.y, er * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });

  if (typeof NeonChaos !== "undefined") NeonChaos.drawWorld(ctx);
  if (floatTexts.length) {
    ctx.font = "700 12px 'Share Tech Mono', Orbitron, 'Noto Sans TC', monospace";
    ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(4,6,12,.85)"; ctx.lineWidth = 3;
  }
  floatTexts.forEach(f => {
    if (!inView(f.x, f.y)) return;
    ctx.fillStyle = f.color;
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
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

  // Cinematic vignette (uifix5): cached gradient, HD/Auto and
  // low VFX tier only; Smooth/tier>=2 skip it entirely.
  if (vfxTier <= 1 && true /* uifix7 HD forced */) {
    if (!draw._vig || draw._vigW !== W || draw._vigH !== H) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42,
        W / 2, H / 2, Math.max(W, H) * 0.78);
      g.addColorStop(0, "rgba(0,0,10,0)");
      g.addColorStop(1, "rgba(0,0,10,.34)");
      draw._vig = g; draw._vigW = W; draw._vigH = H;
    }
    ctx.fillStyle = draw._vig;
    ctx.fillRect(0, 0, W, H);
  }
  // Hurt flash (edge vignette, never full-screen white).
  const hurtA = window.NeonQualityPack ? NeonQualityPack.hurtFlashAlpha(nowMs) : 0;
  if (hurtA > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.72);
    grad.addColorStop(0, "rgba(255,0,85,0)");
    grad.addColorStop(1, `rgba(255,0,85,${hurtA})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  NeonRender.drawEventBanner(ctx, world, { now: nowMs });
  drawMinimap(world);
}
