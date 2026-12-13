// ============================================================
// NEON OVERDRIVE ONLINE // server/sim.js
// Server-authoritative match simulation (pure JS, no Cloudflare
// globals — unit-testable in Node via server/test.mjs).
//
// Ported from the old host-authoritative simulation in
// multiplayer.js + MP_CONFIG/HULL_SKINS in data.js +
// ConstellationSys.effects() in constellation.js. The server
// derives ALL stats from skin id + constellation level (clamped
// 0-6); client-reported position/HP/damage are never read.
// Hull spdBonus/dmgBonus ARE applied too (own-plane identity),
// on top of the constellation effects table below.
//
// Time model: every entry point takes `now` (wall-clock ms).
// tick(now) advances exactly one fixed 1/60s step. This makes
// the sim deterministic under test with a fake clock + seeded rng.
// ============================================================

export const CONFIG = {
  MAP_SIZE: 3600,
  MAX_PLAYERS: 6,
  TEAM_MAX: 3,
  TICK_RATE: 60,
  PLAYER_HP: 100,
  PLAYER_RADIUS: 16,
  PLAYER_SPEED: 4.3,          // px per 60fps frame -> 258 px/s
  FIRE_DELAY_MS: 12 * (1000 / 60), // 200ms
  BULLET_SPEED: 12,           // px per 60fps frame -> 720 px/s
  BULLET_DMG: 15,
  BULLET_RADIUS: 5 + 3,       // host used BULLET_RADIUS + 3
  MATCH_DURATION_MS: 300000,  // 5:00, most kills wins, no early win
  RESPAWN_MS: 3000,
  OBSTACLE_COUNT: 60,         // hostStartMatch generated 60
  ENEMY_CAP: 30,
  ENEMY_SPAWN_TICKS: 123,     // 2.05s at 60Hz (was 41 ticks at 20Hz)
  INPUT_EXPIRE_MS: 600        // held input older than this = released
};

export const SKILL = {
  PARRY_CD: 1600, PARRY_WINDOW: 480,
  NOVA_CD: 7000, NOVA_R: 330, NOVA_DMG: 45,
  WARP_CD: 5000, WARP_DIST: 300
};

export const SKINS = [
  "vanguard", "phantom", "crimson", "gold", "emerald",
  "starlight", "void", "tempest", "nova"
];
const SKIN_SET = new Set(SKINS);
export const BOT_NAMES = ["VEX", "JUNO", "ORION", "NOVA-7", "KAIRO", "LYRA",
  "ZEPHYR", "ONYX", "RUNE", "SABLE", "ECHO", "VOLT"];

// ---- Constellation effects (verbatim port of constellation.js) ----
export function clampCons(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(6, n)) : 0;
}

// Hull identity bonuses (mirror HULL_SKINS in data.js): bringing
// your own plane into MP includes its speed/damage character.
export const HULL_BONUS = {
  vanguard: [0, 0], phantom: [0.15, 0], crimson: [0, 0.20],
  gold: [0.12, 0.15], emerald: [0.22, 0.10], starlight: [0.18, 0.22],
  void: [0.25, 0.18], tempest: [0.20, 0.15], nova: [0.15, 0.25]
};

export function constellationEffects(skinId, level) {
  const L = clampCons(level);
  const e = {
    level: L, dmgMult: 1, speedMult: 1, hpBonus: 0, shieldBonus: 0,
    critAdd: 0, critMultAdd: 0, fireDelayMult: 1, pierceAdd: 0, ricochetAdd: 0,
    magnetAdd: 0, coinMult: 1, lifestealKill: 0, lifestealHit: 0, regen: 0,
    shieldRegenMult: 1, parryWindowMult: 1, parryReflectMult: 1, parryHeal: 0, parryChain: 0,
    novaDmgMult: 1, novaRadiusMult: 1, novaCdMult: 1, novaHeal: 0, novaShield: 0,
    novaEcho: 0, novaPull: false, novaSlow: false, novaChain: false, novaBurn: false,
    warpCdMult: 1, warpBomb: 0, warpHeal: 0, warpPull: false, warpResetParry: false,
    afterWarpDmg: 1, droneAdd: 0, splitChance: 0, homing: 0, slowAura: 0, slowAuraR: 260,
    chainChance: 0, critBoom: 0, execute: false, critEvery5: false, aegis: false,
    shieldDmg: 1, slowOnHit: false, periodic: null
  };
  const [spdBonus, dmgBonus] = HULL_BONUS[skinId] || [0, 0];
  e.speedMult *= 1 + spdBonus;
  e.dmgMult *= 1 + dmgBonus;
  if (L <= 0) return e;
  const at = n => L >= n;
  switch (skinId) {
    case "vanguard":
      if (at(1)) e.shieldBonus += 25;
      if (at(2)) { e.parryWindowMult = 1.4; e.parryReflectMult = 1.5; }
      if (at(3)) { e.hpBonus += 20; e.shieldRegenMult = 2; }
      if (at(4)) e.novaShield = 25;
      if (at(5)) e.shieldDmg = 1.12;
      if (at(6)) e.aegis = true;
      break;
    case "phantom":
      if (at(1)) e.speedMult *= 1.08;
      if (at(2)) e.warpCdMult *= 0.7;
      if (at(3)) e.critAdd += 0.10;
      if (at(4)) e.warpBomb = Math.max(e.warpBomb, 60);
      if (at(5)) e.afterWarpDmg = 1.25;
      if (at(6)) { e.warpCdMult *= 0.75; e.warpResetParry = true; e.speedMult *= 1.04; }
      break;
    case "crimson":
      if (at(1)) e.dmgMult *= 1.10;
      if (at(2)) e.critMultAdd += 0.6;
      if (at(3)) e.lifestealKill = 3;
      if (at(4)) e.critBoom = 40;
      if (at(5)) e.execute = true;
      if (at(6)) { e.critEvery5 = true; e.lifestealHit = 0.02; }
      break;
    case "gold":
      if (at(1)) { e.coinMult *= 1.25; e.magnetAdd += 80; }
      if (at(2)) e.droneAdd += 1;
      if (at(3)) { e.magnetAdd += 170; e.coinMult *= 1.15; }
      if (at(4)) e.droneAdd += 1;
      if (at(5)) e.novaHeal = Math.max(e.novaHeal, 15);
      if (at(6)) e.periodic = "gold";
      break;
    case "emerald":
      if (at(1)) e.regen += 0.6;
      if (at(2)) e.slowAura = 0.35;
      if (at(3)) { e.speedMult *= 1.08; e.fireDelayMult *= 0.9; }
      if (at(4)) { e.warpHeal = 12; e.parryHeal = 10; }
      if (at(5)) { e.regen += 0.6; e.shieldBonus += 20; }
      if (at(6)) { e.novaHeal = Math.max(e.novaHeal, 30); e.novaSlow = true; }
      break;
    case "starlight":
      if (at(1)) e.pierceAdd += 1;
      if (at(2)) e.splitChance = 0.35;
      if (at(3)) e.dmgMult *= 1.12;
      if (at(4)) e.homing = 0.07;
      if (at(5)) { e.parryReflectMult = 2; e.parryChain = 60; }
      if (at(6)) { e.novaEcho = Math.max(e.novaEcho, 0.6); e.pierceAdd += 1; }
      break;
    case "void":
      if (at(1)) { e.magnetAdd += 100; e.slowAura = Math.max(e.slowAura, 0.15); }
      if (at(2)) e.slowOnHit = true;
      if (at(3)) { e.warpBomb = Math.max(e.warpBomb, 40); e.warpPull = true; }
      if (at(4)) { e.novaPull = true; e.novaDmgMult *= 1.2; }
      if (at(5)) { e.shieldBonus += 25; e.lifestealHit = Math.max(e.lifestealHit, 0.03); }
      if (at(6)) e.periodic = "void";
      break;
    case "tempest":
      if (at(1)) e.ricochetAdd += 1;
      if (at(2)) e.chainChance = 0.3;
      if (at(3)) e.fireDelayMult *= 0.85;
      if (at(4)) e.parryChain = Math.max(e.parryChain, 70);
      if (at(5)) e.novaChain = true;
      if (at(6)) { e.chainChance = 0.55; e.critAdd += 0.10; }
      break;
    case "nova":
      if (at(1)) e.novaCdMult *= 0.8;
      if (at(2)) { e.novaDmgMult *= 1.35; e.novaRadiusMult *= 1.2; }
      if (at(3)) e.novaHeal = Math.max(e.novaHeal, 18);
      if (at(4)) e.novaEcho = Math.max(e.novaEcho, 0.5);
      if (at(5)) e.warpBomb = Math.max(e.warpBomb, 50);
      if (at(6)) { e.novaDmgMult *= 1.3; e.novaRadiusMult *= 1.25; e.novaBurn = true; }
      break;
  }
  e.dmgMult = Math.min(e.dmgMult, 1.65);
  e.speedMult = Math.min(e.speedMult, 1.45);
  e.critAdd = Math.min(e.critAdd, 0.25);
  e.novaDmgMult = Math.min(e.novaDmgMult, 1.9);
  e.novaRadiusMult = Math.min(e.novaRadiusMult, 1.6);
  return e;
}

// ---- Sanitizers (server never trusts client fields) ----
export function sanitizeName(v) {
  const s = String(v ?? "").replace(/[<>&"'`\\]/g, "").replace(/[\u0000-\u001f\u007f]/g, "")
    .trim().slice(0, 12);
  return s || "Player";
}
export function sanitizeSkin(v) { return SKIN_SET.has(v) ? v : "vanguard"; }
export function normalizeAiCount(v) {
  if (v === "auto" || v === undefined || v === null) return "auto";
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : "auto";
}
export function normalizeMode(v) { return v === "pvp" ? "pvp" : "classic"; }

// Fixed bullet identity per hull (mirror HULL_SKINS.bullet in
// data.js). Shape/colour/trajectory/scale derive from the owner's
// plane only; legacy diy payload fields are ignored everywhere.
export const SKIN_BULLET = {
  vanguard:  { shape: "CIRCLE",  traj: "STRAIGHT", amp: 0,  period: 0,  phaseMode: "sync", scale: 1.10, speed: 1.00, dmg: 1.00, ttl: 150 },
  phantom:   { shape: "STAR",    traj: "WAVE",     amp: 18, period: 36, phaseMode: "alt",  scale: 0.90, speed: 1.12, dmg: 0.92, ttl: 120 },
  crimson:   { shape: "LASER",   traj: "STRAIGHT", amp: 0,  period: 0,  phaseMode: "sync", scale: 1.20, speed: 0.92, dmg: 1.08, ttl: 135 },
  gold:      { shape: "DIAMOND", traj: "WAVE",     amp: 36, period: 52, phaseMode: "sync", scale: 1.05, speed: 0.88, dmg: 0.95, ttl: 140 },
  emerald:   { shape: "DIAMOND", traj: "SPIRAL",   amp: 26, period: 24, phaseMode: "sync", scale: 0.92, speed: 1.02, dmg: 0.90, ttl: 115 },
  starlight: { shape: "STAR",    traj: "STRAIGHT", amp: 0,  period: 0,  phaseMode: "sync", scale: 0.95, speed: 1.08, dmg: 0.96, ttl: 155 },
  void:      { shape: "CIRCLE",  traj: "SPIRAL",   amp: 48, period: 34, phaseMode: "alt",  scale: 1.25, speed: 0.80, dmg: 1.02, ttl: 125 },
  tempest:   { shape: "LASER",   traj: "WAVE",     amp: 28, period: 38, phaseMode: "tri",  scale: 0.95, speed: 1.10, dmg: 0.94, ttl: 125 },
  nova:      { shape: "HEART",   traj: "SPIRAL",   amp: 38, period: 30, phaseMode: "alt",  scale: 1.15, speed: 0.90, dmg: 1.05, ttl: 120 }
};
export function bulletIdentity(skin) {
  return SKIN_BULLET[sanitizeSkin(skin)];
}
export function bulletPhaseFor(identity, seq) {
  const n = Math.abs(Math.floor(Number(seq) || 0));
  if (identity.phaseMode === "alt") return (n % 2) * Math.PI;
  if (identity.phaseMode === "tri") return (n % 3) * (Math.PI * 2 / 3);
  return 0;
}
export const BULLET_KINDS = ["main", "drone", "periodic", "split", "reflect", "missile"];
export const CANCEL_R = { main: 9, drone: 6, periodic: 8, split: 7, missile: 11, reflect: 9, enemy: 8, boss: 8 };
const POWER_KIND = { drone: 0.45, split: 0.60, periodic: 1.25, missile: 2.40, reflect: 1.50 };
export function bulletPower(b) {
  if (b.kind === "enemy") return 1.00;
  if (b.kind === "boss") return 1.30;
  const dm = Number.isFinite(b.dmgMult) ? b.dmgMult : 1;
  if (b.kind === "main" || !b.kind) {
    return Math.min(2.6, dm * (1 + 0.5 * Math.max(0, (b.pierce0 || 1) - 1)));
  }
  return (POWER_KIND[b.kind] ?? 1) * dm;
}
let _bulletSeq = 0;
// Normalise a freshly spawned bullet (anchor/traj/power fields).
export function initBullet(b, identity, opts = {}) {
  const idn = identity || bulletIdentity(b.skin);
  b.id = ++_bulletSeq;
  b.kind = b.kind || "main";
  b.shape = idn.shape;
  b.traj = opts.straight ? "STRAIGHT" : idn.traj;
  b.amp = b.traj === "STRAIGHT" ? 0 : idn.amp;
  b.period = b.traj === "STRAIGHT" ? 0 : idn.period;
  b.phase = b.traj === "STRAIGHT" ? 0 : bulletPhaseFor(idn, opts.seq || 0);
  b.phase0 = b.phase;
  b.baseAngle = Number.isFinite(b.baseAngle) ? b.baseAngle : Math.atan2(b.vy || 0, b.vx || 1);
  b.speed = Number.isFinite(b.speed) && b.speed > 0 ? b.speed
    : Math.hypot(b.vx || 0, b.vy || 0) || CONFIG.BULLET_SPEED;
  b.anchorX = b.x; b.anchorY = b.y; b.anchorAge = 0;
  b.age = 0; b.trajAge = 0;
  b.ttl = Number.isFinite(b.ttl) ? b.ttl : idn.ttl;
  b.pierce0 = b.pierce0 ?? b.pierce ?? 1;
  b.power0 = bulletPower(b);
  b.cancelHp = b.power0;
  const off = perpOffset(b, 0);
  b.x += off.x; b.y += off.y;
  b.px = b.x; b.py = b.y;
  b.vx = Math.cos(b.baseAngle) * b.speed;
  b.vy = Math.sin(b.baseAngle) * b.speed;
  return b;
}
function perpOffset(b, trajAge) {
  if (!b.amp || !b.period) return { x: 0, y: 0 };
  const s = b.amp * Math.sin((Math.PI * 2 * trajAge) / b.period + (b.phase || 0));
  return { x: -Math.sin(b.baseAngle) * s, y: Math.cos(b.baseAngle) * s };
}
// One tick: forward anchor + perpendicular sine; vx,vy = actual
// displacement this tick.
export function stepBullet(b) {
  b.px = b.x; b.py = b.y;
  b.age = (b.age || 0) + 1;
  b.trajAge = (b.trajAge || 0) + 1;
  if (b.traj === "STRAIGHT" || !b.amp) {
    b.x += Math.cos(b.baseAngle) * b.speed;
    b.y += Math.sin(b.baseAngle) * b.speed;
  } else {
    const fwd = (b.trajAge - (b.anchorAge || 0)) * b.speed;
    const off = perpOffset(b, b.trajAge);
    b.x = b.anchorX + Math.cos(b.baseAngle) * fwd + off.x;
    b.y = b.anchorY + Math.sin(b.baseAngle) * fwd + off.y;
  }
  b.vx = b.x - b.px; b.vy = b.y - b.py;
  return b;
}
// Homing keeps forward speed + traj age; ricochet resets both.
export function reanchorBullet(b, angle, resetTraj) {
  b.baseAngle = angle;
  if (resetTraj) { b.trajAge = 0; b.phase = b.phase0 || 0; }
  const off = perpOffset(b, b.trajAge || 0);
  b.anchorX = b.x - off.x; b.anchorY = b.y - off.y;
  b.anchorAge = b.trajAge || 0;
  return b;
}
function segDist(a, b) {
  const p1 = { x: a.px ?? a.x, y: a.py ?? a.y }, p2 = { x: a.x, y: a.y };
  const p3 = { x: b.px ?? b.x, y: b.py ?? b.y }, p4 = { x: b.x, y: b.y };
  const ptSeg = (p, s, e) => {
    const dx = e.x - s.x, dy = e.y - s.y;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((p.x - s.x) * dx + (p.y - s.y) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (s.x + dx * t), p.y - (s.y + dy * t));
  };
  const d1 = (p4.x - p3.x) * (p1.y - p3.y) - (p4.y - p3.y) * (p1.x - p3.x);
  const d2 = (p4.x - p3.x) * (p2.y - p3.y) - (p4.y - p3.y) * (p2.x - p3.x);
  const d3 = (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
  const d4 = (p2.x - p1.x) * (p4.y - p1.y) - (p2.y - p1.y) * (p4.x - p1.x);
  if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
  return Math.min(ptSeg(p1, p3, p4), ptSeg(p2, p3, p4),
                  ptSeg(p3, p1, p2), ptSeg(p4, p1, p2));
}
// Bullet cancel between opposing lists: grid cell 64, insert B,
// query A 3x3, pairs by distance + id. Marks _cancelDead.
export function cancelBullets(listA, listB, onClash) {
  if (!listA.length || !listB.length) return 0;
  const CELL = 64;
  const grid = new Map();
  for (const b of listB) {
    if (b._cancelDead) continue;
    const k = Math.floor(b.x / CELL) + "," + Math.floor(b.y / CELL);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(b);
  }
  const pairs = [];
  for (const a of listA) {
    if (a._cancelDead) continue;
    const cx = Math.floor(a.x / CELL), cy = Math.floor(a.y / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++)
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const cell = grid.get(gx + "," + gy);
        if (!cell) continue;
        for (const b of cell) {
          if (a === b) continue;
          if (a.team && b.team && a.team === b.team) continue;
          if (a.ownerId && b.ownerId && a.ownerId === b.ownerId) continue;
          if ((a.age || 0) < 3 || (b.age || 0) < 3) continue;
          const dist = segDist(a, b);
          const rr = (CANCEL_R[a.kind] ?? 9) + (CANCEL_R[b.kind] ?? 9);
          if (dist <= rr) pairs.push({ a, b, dist });
        }
      }
  }
  pairs.sort((p, q) => p.dist - q.dist ||
    (p.a.id || 0) - (q.a.id || 0) || (p.b.id || 0) - (q.b.id || 0));
  let clashes = 0;
  for (const { a, b } of pairs) {
    if (a._cancelDead || b._cancelDead) continue;
    for (const x of [a, b]) {
      if (x.power0 === undefined) { x.power0 = bulletPower(x); x.cancelHp = x.power0; }
    }
    const ex = Math.min(a.cancelHp, b.cancelHp);
    a.cancelHp -= ex; b.cancelHp -= ex;
    clashes++;
    if (onClash) onClash((a.x + b.x) / 2, (a.y + b.y) / 2, a, b);
    for (const x of [a, b]) {
      if (x.cancelHp <= 0.001) { x._cancelDead = true; x.alive = false; }
      else {
        const frac = Math.max(0.4, Math.min(1, x.cancelHp / x.power0));
        if (Number.isFinite(x.dmg)) x.dmg *= frac;
        if ((x.pierce || 0) > 1) x.pierce--;
      }
    }
  }
  return clashes;
}
const clampNum = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};

let _seq = 0;
export class Sim {
  // opts: { durationMs (test injection only, never client-set), rng }
  constructor(opts = {}) {
    this.durationMs = Number.isFinite(opts.durationMs) && opts.durationMs > 0
      ? opts.durationMs : CONFIG.MATCH_DURATION_MS;
    this.rng = typeof opts.rng === "function" ? opts.rng : Math.random;
    this.phase = "lobby"; // lobby | active | finished
    this.players = new Map(); // id -> player (humans + bots)
    this.ownerId = null;
    this.mode = "classic";
    this.aiCount = "auto";
    this.afkDisabled = false;
    this.allowGod = false;
    this.scores = { red: 0, blue: 0 };
    this.obstacles = [];
    this.bullets = [];
    this.enemies = [];
    this.fx = [];
    this.tickCount = 0;
    this.startSeq = 0;
    this.matchStart = 0;
    this.matchEnd = 0;
    this.finished = false;
    this.winner = null;
    this.result = null;
    this.now = 0;
    this._enemySpawnTimer = 0;
    this._botSeq = 0;
    this._joinSeq = 0;
    this._dmgDepth = 0;
  }

  // ---------- roster ----------
  humans() { return [...this.players.values()].filter(p => !p.bot); }
  teamCount(team) {
    let n = 0;
    for (const p of this.players.values()) if (p.team === team) n++;
    return n;
  }

  _newPlayer(fields) {
    const p = {
      id: fields.id, name: sanitizeName(fields.name),
      team: fields.team === "blue" ? "blue" : "red",
      skin: sanitizeSkin(fields.skin), cons: clampCons(fields.cons),
      bot: !!fields.bot, ready: fields.bot ? true : !!fields.ready,
      afk: false, connected: fields.connected !== false,
      x: CONFIG.MAP_SIZE / 2, y: CONFIG.MAP_SIZE / 2, angle: 0,
      hp: CONFIG.PLAYER_HP, maxHp: CONFIG.PLAYER_HP, shield: 0, maxShield: 0,
      alive: true, kills: 0, deaths: 0,
      god: false, godInv: false, godOhk: false, godCd: false,
      input: { mx: 0, my: 0, angle: 0, shoot: false }, lastInputAt: -1e9, lastSeq: null,
      fireReadyAt: 0, parryUntil: 0, parryCdUntil: 0, novaCdUntil: 0, warpCdUntil: 0,
      dashUntil: 0, slowUntil: 0, afterWarpUntil: 0, respawnAt: 0,
      aegisUsed: false, shotCount: 0, constTick: 0,
      aimErr: 0, aimErrAt: 0, strafeSeed: this.rng() * 10,
      joinedSeq: ++this._joinSeq, resumeToken: fields.resumeToken || null,
      disconnectedAt: 0
    };
    this._applyLoadout(p);
    p.hp = p.maxHp; p.shield = p.maxShield;
    return p;
  }

  _applyLoadout(p) {
    p.skin = sanitizeSkin(p.skin);
    p.cons = clampCons(p.cons);
    p.fx = constellationEffects(p.skin, p.cons);
    p.maxHp = CONFIG.PLAYER_HP + (p.fx.hpBonus || 0);
    p.maxShield = p.fx.shieldBonus || 0;
    if (p.shield > p.maxShield) p.shield = p.maxShield;
    if (p.hp > p.maxHp) p.hp = p.maxHp;
  }

  // Returns player, or {error: code}. teamPref honoured only if it
  // does not unbalance teams (prefCount <= otherCount and < TEAM_MAX).
  addHuman({ id, name, skin, cons, teamPref, resumeToken }) {
    if (this.players.has(id)) return { error: "duplicate" };
    if (this.humans().length >= CONFIG.MAX_PLAYERS) return { error: "room-full" };
    if (this.phase === "active") return { error: "mp_in_match" };
    // Post-match roster still holds bots: a fresh human replaces one
    // instead of being told the (bot-filled) room is full.
    if (this.players.size >= CONFIG.MAX_PLAYERS) {
      const bot = [...this.players.values()].filter(p => p.bot)
        .sort((x, y) => this.teamCount(y.team) - this.teamCount(x.team))[0];
      if (bot) this.players.delete(bot.id);
    }
    const red = this.teamCount("red"), blue = this.teamCount("blue");
    let team = blue < red ? "blue" : "red";
    if ((teamPref === "red" || teamPref === "blue") &&
        this.teamCount(teamPref) < CONFIG.TEAM_MAX &&
        this.teamCount(teamPref) <= this.teamCount(teamPref === "red" ? "blue" : "red")) {
      team = teamPref;
    }
    if (this.teamCount(team) >= CONFIG.TEAM_MAX) {
      team = team === "red" ? "blue" : "red";
      if (this.teamCount(team) >= CONFIG.TEAM_MAX) return { error: "room-full" };
    }
    const p = this._newPlayer({ id, name, skin, cons, team, resumeToken }); // fresh join: ready=false
    p.x = CONFIG.MAP_SIZE / 2 + (this.rng() - 0.5) * 400;
    p.y = CONFIG.MAP_SIZE / 2 + (this.rng() - 0.5) * 400;
    this.players.set(id, p);
    if (!this.ownerId) this.ownerId = id;
    return p;
  }

  removePlayer(id) {
    const existed = this.players.delete(id);
    if (existed && this.ownerId === id) this._transferOwner();
    return existed;
  }

  // Owner -> earliest connected human, else earliest human in
  // reconnect grace, else null. Non-owner god is re-gated.
  _transferOwner() {
    const hs = this.humans().sort((a, b) => a.joinedSeq - b.joinedSeq);
    const next = hs.find(p => p.connected) || hs[0] || null;
    this.ownerId = next ? next.id : null;
    this._regateGod();
    return this.ownerId;
  }

  _regateGod() {
    for (const p of this.players.values()) {
      if (p.id !== this.ownerId && !this.allowGod) {
        p.godInv = p.godOhk = p.godCd = p.god = false;
      }
    }
  }

  // ---------- settings / toggles (gates enforced here) ----------
  setSettings(byId, s) {
    if (byId !== this.ownerId) return false;
    if (this.phase === "active") return false; // lobby/finished only
    if (!s || typeof s !== "object") return false;
    const before = [this.mode, this.aiCount, this.afkDisabled, this.allowGod].join("|");
    if (s.mode !== undefined) this.mode = normalizeMode(s.mode);
    if (s.aiCount !== undefined) this.aiCount = normalizeAiCount(s.aiCount);
    if (s.afkDisabled !== undefined) {
      this.afkDisabled = !!s.afkDisabled;
      if (this.afkDisabled) for (const p of this.players.values()) p.afk = false;
    }
    if (s.allowGod !== undefined) {
      this.allowGod = !!s.allowGod;
      if (!this.allowGod) this._regateGod();
    }
    // Effective host-settings change: everyone must ready up again.
    if ([this.mode, this.aiCount, this.afkDisabled, this.allowGod].join("|") !== before) {
      this._resetReady();
    }
    return true;
  }

  // ---------- ready gate ----------
  _resetReady() {
    for (const p of this.players.values()) p.ready = !!p.bot;
  }
  setReady(id, on) {
    const p = this.players.get(id);
    if (!p || p.bot || this.phase !== "lobby") return false;
    p.ready = !!on;
    return true;
  }
  readySummary() {
    const hs = this.humans();
    const ready = hs.filter(p => p.connected && p.ready).length;
    return { ready, total: hs.length,
             allReady: hs.length > 0 && hs.every(p => p.connected && p.ready) };
  }
  canStart(byId) {
    if (this.phase !== "lobby") return { ok: false, error: "wrong-phase" };
    if (byId !== this.ownerId) return { ok: false, error: "not-owner" };
    if (!this.readySummary().allReady) return { ok: false, error: "not-ready" };
    return { ok: true, error: null };
  }
  // Two-stage rematch: finished -> lobby (clear bots/scores/ready),
  // then everyone readies up before the next start.
  reopenLobby(byId) {
    if (byId !== this.ownerId) return { ok: false, error: "not-owner" };
    if (this.phase !== "finished") return { ok: false, error: "wrong-phase" };
    this._removeBots();
    this.phase = "lobby";
    this.finished = false;
    this.winner = null;
    this.result = null;
    this.scores = { red: 0, blue: 0 };
    this.bullets = []; this.enemies = []; this.fx = [];
    this.matchStart = 0; this.matchEnd = 0;
    for (const p of this.players.values()) {
      p.kills = 0; p.deaths = 0; p.alive = true;
      this._applyLoadout(p);
      p.hp = p.maxHp; p.shield = p.maxShield;
      p.input = { mx: 0, my: 0, angle: p.angle, shoot: false };
    }
    this._resetReady();
    return { ok: true, error: null };
  }

  // Loadout wire is {skin, cons} only; legacy diy is ignored.
  // An effective skin/cons change resets only that player's ready.
  setLoadout(id, skin, cons) {
    const p = this.players.get(id);
    if (!p || p.bot || this.phase === "active") return false;
    const nextSkin = sanitizeSkin(skin);
    const nextCons = clampCons(cons);
    if (nextSkin !== p.skin || nextCons !== p.cons) p.ready = false;
    p.skin = nextSkin;
    p.cons = nextCons;
    this._applyLoadout(p);
    p.hp = p.maxHp; p.shield = p.maxShield;
    return true;
  }

  setAfk(id, on) {
    const p = this.players.get(id);
    if (!p || p.bot) return false;
    p.afk = this.afkDisabled ? false : !!on;
    if (p.afk) p.input.shoot = false;
    return p.afk;
  }

  // Owner may always use own GOD; non-owners only if allowGod.
  setGod(id, g) {
    const p = this.players.get(id);
    if (!p || p.bot || !g || typeof g !== "object") return false;
    const allowed = id === this.ownerId || this.allowGod;
    p.godInv = allowed && !!g.inv;
    p.godOhk = allowed && !!g.ohk;
    p.godCd = allowed && !!g.cd;
    p.god = p.godInv || p.godOhk || p.godCd;
    return p.god;
  }

  // ---------- input ----------
  // Only intent fields are read; forged x/y/hp/etc are ignored.
  applyInput(id, msg, now) {
    const p = this.players.get(id);
    if (!p || p.bot || this.phase !== "active" || this.finished) return false;
    if (!msg || typeof msg !== "object") return false;
    if (Number.isFinite(msg.seq)) {
      if (p.lastSeq !== null && msg.seq <= p.lastSeq && p.lastSeq - msg.seq < 10000) {
        return false; // stale/duplicate packet
      }
      p.lastSeq = msg.seq;
    }
    let mx = clampNum(msg.mx, -1, 1, 0);
    let my = clampNum(msg.my, -1, 1, 0);
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; } // magnitude clamp
    p.input.mx = mx; p.input.my = my;
    p.input.shoot = !!msg.shoot;
    if (Number.isFinite(msg.angle)) {
      p.input.angle = Math.max(-Math.PI * 4, Math.min(Math.PI * 4, msg.angle));
    }
    p.lastInputAt = now;
    if (msg.afk !== undefined) this.setAfk(id, msg.afk);
    if (msg.god && typeof msg.god === "object") this.setGod(id, msg.god);
    return true;
  }

  clearInput(id) {
    const p = this.players.get(id);
    if (p) { p.input = { mx: 0, my: 0, angle: p.angle, shoot: false }; p.lastSeq = null; }
  }

  // ---------- match lifecycle ----------
  _aiTargetCount(humanCount) {
    const room = Math.max(0, CONFIG.MAX_PLAYERS - humanCount);
    return this.aiCount === "auto" ? room : Math.min(normalizeAiCount(this.aiCount), room);
  }

  _removeBots() {
    for (const [id, p] of this.players) if (p.bot) this.players.delete(id);
  }

  _fillBots() {
    this._removeBots();
    const target = this._aiTargetCount(this.humans().length);
    const used = new Set([...this.players.values()].map(p => p.name));
    for (let i = 0; i < target; i++) {
      const red = this.teamCount("red"), blue = this.teamCount("blue");
      let team = blue < red ? "blue" : "red";
      if (team === "red" && red >= CONFIG.TEAM_MAX) team = "blue";
      if (team === "blue" && blue >= CONFIG.TEAM_MAX) team = "red";
      if (this.teamCount(team) >= CONFIG.TEAM_MAX) break;
      let name = BOT_NAMES[Math.floor(this.rng() * BOT_NAMES.length)];
      let guard = 0;
      while (used.has(name + " [AI]") && guard++ < 20) {
        name = BOT_NAMES[Math.floor(this.rng() * BOT_NAMES.length)];
      }
      used.add(name + " [AI]");
      const id = "bot-" + (++this._botSeq) + "-" + Math.floor(this.rng() * 1e6).toString(36);
      const bot = this._newPlayer({
        id, name: name + " [AI]", team, bot: true,
        skin: SKINS[Math.floor(this.rng() * SKINS.length)],
        cons: Math.floor(this.rng() * 3)
      });
      bot.angle = team === "red" ? 0 : Math.PI;
      this.players.set(id, bot);
    }
  }

  _genObstacles() {
    const obs = [];
    let attempts = 0;
    while (obs.length < CONFIG.OBSTACLE_COUNT && attempts < 2000) {
      attempts++;
      const r = 40 + this.rng() * 80;
      const x = 300 + this.rng() * (CONFIG.MAP_SIZE - 600);
      const y = 300 + this.rng() * (CONFIG.MAP_SIZE - 600);
      if (Math.hypot(x - CONFIG.MAP_SIZE / 2, y - CONFIG.MAP_SIZE / 2) < 400) continue;
      let overlap = false;
      for (const o of obs) {
        if (Math.hypot(x - o.x, y - o.y) < r + o.r + 30) { overlap = true; break; }
      }
      if (!overlap) obs.push({ x: Math.round(x), y: Math.round(y), r: Math.round(r) });
    }
    return obs;
  }

  // Owner-only start from lobby, gated on everyone ready.
  // Returns start message payload or null (see canStart for code).
  startMatch(byId, now) {
    if (!this.canStart(byId).ok) return null;
    this.now = now;
    this.obstacles = this._genObstacles();
    this._fillBots();
    let redIdx = 0, blueIdx = 0;
    for (const p of this.players.values()) {
      if (p.team === "red") { p.x = 400; p.y = CONFIG.MAP_SIZE / 2 + (redIdx - 1) * 160; redIdx++; }
      else { p.x = CONFIG.MAP_SIZE - 400; p.y = CONFIG.MAP_SIZE / 2 + (blueIdx - 1) * 160; blueIdx++; }
      p.angle = p.team === "red" ? 0 : Math.PI;
      p.alive = true; p.kills = 0; p.deaths = 0;
      p.parryUntil = p.parryCdUntil = p.novaCdUntil = p.warpCdUntil = 0;
      p.dashUntil = p.slowUntil = p.afterWarpUntil = p.respawnAt = 0;
      p.aegisUsed = false; p.shotCount = 0; p.constTick = 0; p.fireReadyAt = 0;
      if (this.afkDisabled) p.afk = false;
      this._applyLoadout(p);
      p.hp = p.maxHp; p.shield = p.maxShield;
      p.input = { mx: 0, my: 0, angle: p.angle, shoot: false };
      p.lastSeq = null; p.lastInputAt = -1e9;
      this._resolveCollision(p, CONFIG.PLAYER_RADIUS);
    }
    this._regateGod();
    this.scores = { red: 0, blue: 0 };
    this.bullets = []; this.enemies = []; this.fx = [];
    this._enemySpawnTimer = 0;
    this.tickCount = 0;
    this.matchStart = now;
    this.matchEnd = now + this.durationMs;
    this.finished = false; this.winner = null; this.result = null;
    this._resetReady(); // humans false, bots true
    this.phase = "active";
    this.startSeq++;
    return this.startMessage(now);
  }

  _finish(now) {
    this.finished = true;
    this.phase = "finished";
    this._resetReady();
    this.bullets = [];
    this.result = this._buildResult();
    this.winner = this.result.winner;
  }

  _buildResult() {
    const winner = this.scores.red > this.scores.blue ? "red"
      : this.scores.blue > this.scores.red ? "blue" : "draw";
    const players = [...this.players.values()].map(pl => ({
      id: pl.id, name: pl.name, team: pl.team, bot: !!pl.bot,
      skin: pl.skin, cons: pl.cons, ready: !!pl.ready,
      kills: pl.kills || 0, deaths: pl.deaths || 0
    })).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    return { winner, scores: { ...this.scores }, players,
             mvpId: players.length ? players[0].id : null };
  }

  _creditKill(team, ownerId) {
    if (this.finished || this.phase !== "active") return false;
    if (this.matchEnd && this.now >= this.matchEnd) return false;
    if (this.scores[team] === undefined) return false;
    this.scores[team]++;
    const owner = ownerId && this.players.get(ownerId);
    if (owner) owner.kills++;
    return true;
  }

  _addFx(k, x, y, team, id) {
    if (this.fx.length < 60) {
      this.fx.push({ k, x: Math.round(x), y: Math.round(y), team: team || "", id: id || "" });
    }
  }

  _resolveCollision(entity, radius) {
    for (const o of this.obstacles) {
      const d = Math.hypot(entity.x - o.x, entity.y - o.y);
      const minD = radius + o.r;
      if (d < minD) {
        const a = d > 0.01 ? Math.atan2(entity.y - o.y, entity.x - o.x) : 0;
        entity.x = o.x + Math.cos(a) * minD;
        entity.y = o.y + Math.sin(a) * minD;
      }
    }
    entity.x = Math.max(0, Math.min(CONFIG.MAP_SIZE, entity.x));
    entity.y = Math.max(0, Math.min(CONFIG.MAP_SIZE, entity.y));
  }

  // ---------- skills ----------
  applySkill(id, skill, angle, now) {
    const p = this.players.get(id);
    if (!p || !p.alive || this.phase !== "active" || this.finished) return false;
    this.now = now;
    const zeroCd = !!p.godCd;
    const fx = p.fx || {};
    if (skill === "parry") {
      if (!zeroCd && now < p.parryCdUntil) return false;
      p.parryUntil = now + SKILL.PARRY_WINDOW * (fx.parryWindowMult || 1);
      p.parryCdUntil = zeroCd ? 0 : now + SKILL.PARRY_CD;
      this._addFx("parry", p.x, p.y, p.team, id);
      return true;
    }
    if (skill === "nova") {
      if (!zeroCd && now < p.novaCdUntil) return false;
      p.novaCdUntil = zeroCd ? 0 : now + SKILL.NOVA_CD * (fx.novaCdMult || 1);
      this._addFx("nova", p.x, p.y, p.team, id);
      const R = SKILL.NOVA_R * (fx.novaRadiusMult || 1);
      const novaDmg = SKILL.NOVA_DMG * (fx.novaDmgMult || 1) * (fx.dmgMult || 1);
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= R + e.r) {
          e.hp -= p.godOhk ? 9999 : novaDmg;
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          e.x += Math.cos(a) * 90; e.y += Math.sin(a) * 90;
          this._resolveCollision(e, e.r);
          if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
        }
      }
      for (const [oid, o] of this.players) {
        if (oid === id || !o.alive || o.team === p.team) continue;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d <= R) {
          const a = Math.atan2(o.y - p.y, o.x - p.x);
          o.x += Math.cos(a) * 110; o.y += Math.sin(a) * 110;
          this._resolveCollision(o, CONFIG.PLAYER_RADIUS);
          this.damagePlayer(oid, p.godOhk ? 100 : novaDmg, id);
        }
      }
      if (fx.novaPull || fx.novaSlow || fx.novaBurn) {
        for (const o of this.players.values()) {
          if (!o.alive || o.team === p.team) continue;
          const d = Math.hypot(o.x - p.x, o.y - p.y);
          if (d > R * 1.2 || d < 1) continue;
          if (fx.novaPull) {
            o.x += ((p.x - o.x) / d) * 90; o.y += ((p.y - o.y) / d) * 90;
            this._resolveCollision(o, CONFIG.PLAYER_RADIUS);
          }
          if (fx.novaSlow) o.slowUntil = now + 2500;
        }
        for (const e of this.enemies) {
          if (Math.hypot(e.x - p.x, e.y - p.y) <= R * 1.2) {
            if (fx.novaSlow) e.slowUntil = now + 2500;
            if (fx.novaBurn) { e.burnTick = Math.round(1.8 * CONFIG.TICK_RATE); e.burnDmg = novaDmg * 0.02 * 20 / CONFIG.TICK_RATE; e._burnTeam = p.team; e._burnOwner = id; }
          }
        }
      }
      if (fx.novaEcho > 0) {
        const echoDmg = novaDmg * fx.novaEcho;
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= R * 0.85 + e.r) {
            e.hp -= p.godOhk ? 9999 : echoDmg;
            if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
          }
        }
        for (const [oid, o] of this.players) {
          if (oid === id || !o.alive || o.team === p.team) continue;
          if (Math.hypot(o.x - p.x, o.y - p.y) <= R * 0.85) {
            this.damagePlayer(oid, p.godOhk ? 100 : echoDmg, id);
          }
        }
        this._addFx("nova", p.x, p.y, p.team, id);
      }
      if (fx.novaChain) {
        [...this.players.entries()]
          .filter(([oid, o]) => oid !== id && o.alive && o.team !== p.team)
          .map(([oid, o]) => ({ oid, o, d: Math.hypot(o.x - p.x, o.y - p.y) }))
          .filter(e => e.d <= 420).sort((a, b) => a.d - b.d).slice(0, 4)
          .forEach(({ oid, o }) => {
            this._addFx("perfect", o.x, o.y, p.team, id);
            this.damagePlayer(oid, p.godOhk ? 100 : novaDmg * 0.35, id);
          });
      }
      if (fx.novaHeal > 0) p.hp = Math.min(p.maxHp, p.hp + fx.novaHeal);
      if (fx.novaShield > 0) p.shield = Math.min(p.maxShield, p.shield + fx.novaShield);
      return true;
    }
    if (skill === "warp") {
      if (!zeroCd && now < p.warpCdUntil) return false;
      p.warpCdUntil = zeroCd ? 0 : now + SKILL.WARP_CD * (fx.warpCdMult || 1);
      const a = Number.isFinite(angle) ? angle : (p.angle || 0);
      this._addFx("warp", p.x, p.y, p.team, id);
      if (fx.warpBomb > 0) {
        const bombDmg = CONFIG.BULLET_DMG * (fx.warpBomb / 30) * (fx.dmgMult || 1);
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d <= 190 + e.r) {
            if (fx.warpPull && d > 10) { e.x += ((p.x - e.x) / d) * 70; e.y += ((p.y - e.y) / d) * 70; }
            e.hp -= p.godOhk ? 9999 : bombDmg;
            if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
          }
        }
        for (const [oid, o] of this.players) {
          if (oid === id || !o.alive || o.team === p.team) continue;
          if (Math.hypot(o.x - p.x, o.y - p.y) <= 190) {
            this.damagePlayer(oid, p.godOhk ? 100 : bombDmg, id);
          }
        }
        this._addFx("nova", p.x, p.y, p.team, id);
      }
      if (fx.warpHeal > 0) p.hp = Math.min(p.maxHp, p.hp + fx.warpHeal);
      if (fx.warpResetParry) p.parryCdUntil = 0;
      p.afterWarpUntil = now + 2000;
      p.x += Math.cos(a) * SKILL.WARP_DIST;
      p.y += Math.sin(a) * SKILL.WARP_DIST;
      this._resolveCollision(p, CONFIG.PLAYER_RADIUS);
      p.dashUntil = now + 280;
      p.angle = a;
      this._addFx("warp", p.x, p.y, p.team, id);
      return true;
    }
    return false;
  }

  // Returns "parried" | "blocked" | "hit" | "dead" | "none".
  damagePlayer(id, dmg, attackerId) {
    const p = this.players.get(id);
    if (!p || !p.alive || this.finished || this.phase !== "active") return "none";
    if (!Number.isFinite(dmg) || this._dmgDepth > 4) return "none";
    if (this.matchEnd && this.now >= this.matchEnd) return "none";
    const now = this.now;
    this._dmgDepth++;
    try {
      if (now < p.parryUntil) {
        p.parryUntil = 0; p.parryCdUntil = 0; p.warpCdUntil = 0; // perfect parry refresh
        this._addFx("perfect", p.x, p.y, p.team, id);
        if (p.fx?.parryHeal > 0) p.hp = Math.min(p.maxHp, p.hp + p.fx.parryHeal);
        if (p.fx?.parryChain > 0) {
          const chainDmg = CONFIG.BULLET_DMG * (p.fx.parryChain / 30);
          for (const [oid, o] of this.players) {
            if (oid === id || !o.alive || o.team === p.team) continue;
            if (Math.hypot(o.x - p.x, o.y - p.y) <= 420) this.damagePlayer(oid, chainDmg, id);
          }
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j];
            if (Math.hypot(e.x - p.x, e.y - p.y) <= 420) {
              e.hp -= chainDmg;
              if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
            }
          }
        }
        return "parried";
      }
      if (now < p.dashUntil) return "blocked";
      if (p.godInv) { this._addFx("godblock", p.x, p.y, p.team, id); return "blocked"; }
      let remaining = Math.max(0, Math.min(100, dmg));
      if (p.shield > 0) {
        const absorbed = Math.min(p.shield, remaining);
        p.shield -= absorbed; remaining -= absorbed;
      }
      p.hp -= remaining;
      if (p.hp <= 0 && p.fx?.aegis && !p.aegisUsed) {
        p.aegisUsed = true;
        p.hp = Math.round(p.maxHp * 0.3);
        p.dashUntil = now + 900;
        this._addFx("godblock", p.x, p.y, p.team, id);
        return "blocked";
      }
      if (p.hp <= 0) {
        p.hp = 0; p.alive = false;
        p.deaths++;
        const atk = attackerId && this.players.get(attackerId);
        if (atk && atk.team !== p.team) this._creditKill(atk.team, attackerId);
        p.respawnAt = now + CONFIG.RESPAWN_MS;
        p.input.shoot = false;
        return "dead";
      }
      return "hit";
    } finally { this._dmgDepth--; }
  }

  // ---------- bullets ----------
  _spawnBullet(ownerId, p) {
    const ang = p.angle || 0;
    const fx = p.fx || {};
    p.shotCount++;
    let dmgMult = fx.dmgMult || 1;
    if (fx.shieldDmg > 1 && p.shield > 0) dmgMult *= fx.shieldDmg;
    if (fx.afterWarpDmg > 1 && this.now < p.afterWarpUntil) dmgMult *= fx.afterWarpDmg;
    const idn = bulletIdentity(p.skin);
    p.bulletSeq = (p.bulletSeq || 0) + 1;
    this.bullets.push(initBullet({
      x: p.x + Math.cos(ang) * 20, y: p.y + Math.sin(ang) * 20,
      vx: Math.cos(ang) * CONFIG.BULLET_SPEED * idn.speed,
      vy: Math.sin(ang) * CONFIG.BULLET_SPEED * idn.speed,
      baseAngle: ang, speed: CONFIG.BULLET_SPEED * idn.speed, skin: p.skin,
      ownerId, kind: "main", team: p.team, r: CONFIG.BULLET_RADIUS, alive: true,
      dmg: CONFIG.BULLET_DMG * Math.min(1.6, dmgMult) * idn.dmg,
      dmgMult: dmgMult * idn.dmg,
      pierce: 1 + (fx.pierceAdd || 0), pierce0: 1 + (fx.pierceAdd || 0),
      ricochet: fx.ricochetAdd || 0,
      homing: fx.homing || 0, splitChance: fx.splitChance || 0,
      chainChance: fx.chainChance || 0, critAdd: fx.critAdd || 0,
      critMult: 2.2 + (fx.critMultAdd || 0), critBoom: fx.critBoom || 0,
      execute: !!fx.execute, lifestealHit: fx.lifestealHit || 0,
      slowOnHit: !!fx.slowOnHit,
      forceCrit: !!(fx.critEvery5 && p.shotCount % 5 === 0),
      _hitIds: []
    }, idn, { seq: p.bulletSeq }));
    if ((fx.droneAdd || 0) > 0 && p.shotCount % 3 === 0) {
      for (let d = 0; d < fx.droneAdd; d++) {
        const da = this.now / 500 + d * Math.PI;
        this.bullets.push(initBullet({
          x: p.x + Math.cos(da) * 45, y: p.y + Math.sin(da) * 45,
          vx: Math.cos(ang) * CONFIG.BULLET_SPEED, vy: Math.sin(ang) * CONFIG.BULLET_SPEED,
          baseAngle: ang, speed: CONFIG.BULLET_SPEED, skin: p.skin, ttl: 100,
          ownerId, kind: "drone", team: p.team, r: CONFIG.BULLET_RADIUS, alive: true,
          dmg: CONFIG.BULLET_DMG * 0.4 * Math.min(1.6, dmgMult),
          dmgMult: dmgMult * idn.dmg,
          pierce: 1, ricochet: 0, homing: 0, splitChance: 0, chainChance: 0,
          critAdd: 0, critMult: 2, critBoom: 0, execute: false, lifestealHit: 0,
          slowOnHit: false, forceCrit: false, _hitIds: []
        }, idn, { straight: true }));
      }
    }
  }

  _bulletHitFx(b, target, isPlayerTarget) {
    const owner = this.players.get(b.ownerId);
    const isCrit = b.forceCrit || this.rng() < (0.05 + (b.critAdd || 0));
    let dmg = (b.dmg || CONFIG.BULLET_DMG) * (isCrit ? (b.critMult || 2.2) : 1);
    const tMax = isPlayerTarget ? (target.maxHp || CONFIG.PLAYER_HP) : (target.maxHp || 50);
    if (b.execute && target.hp < tMax * 0.3) dmg *= 1.5;
    if (owner?.godOhk) dmg = isPlayerTarget ? 100 : 9999;
    if (b.slowOnHit) target.slowUntil = this.now + 1600;
    if (owner && b.lifestealHit > 0 && owner.alive) {
      owner.hp = Math.min(owner.maxHp, owner.hp + dmg * b.lifestealHit);
    }
    if (isCrit && b.critBoom > 0) {
      const boom = CONFIG.BULLET_DMG * (b.critBoom / 40);
      for (const [oid, o] of this.players) {
        if (!o.alive || o.team === b.team || o === target) continue;
        if (Math.hypot(o.x - target.x, o.y - target.y) <= 130) this.damagePlayer(oid, boom, b.ownerId);
      }
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (e === target) continue;
        if (Math.hypot(e.x - target.x, e.y - target.y) <= 130) {
          e.hp -= boom;
          if (e.hp <= 0) { this._creditKill(b.team, b.ownerId); this.enemies.splice(j, 1); }
        }
      }
      this._addFx("nova", target.x, target.y, b.team, b.ownerId);
    }
    if (b.chainChance > 0 && this.rng() < b.chainChance) {
      let best = null, bestD = 320;
      for (const [oid, o] of this.players) {
        if (!o.alive || o.team === b.team || o === target) continue;
        const d = Math.hypot(o.x - target.x, o.y - target.y);
        if (d < bestD) { bestD = d; best = { id: oid, o }; }
      }
      if (best) {
        this._addFx("perfect", best.o.x, best.o.y, b.team, b.ownerId);
        this.damagePlayer(best.id, dmg * 0.55, b.ownerId);
      }
    }
    if (b.splitChance > 0 && !b._splitGen && this.rng() < b.splitChance) {
      const base = Math.atan2(b.vy, b.vx);
      for (const off of [-0.45, 0.45]) {
        const a = base + off;
        const ownerSkin = this.players.get(b.ownerId)?.skin || b.skin;
        this.bullets.push(initBullet({ ...b, kind: "split", x: target.x, y: target.y,
          vx: Math.cos(a) * CONFIG.BULLET_SPEED, vy: Math.sin(a) * CONFIG.BULLET_SPEED,
          baseAngle: a, speed: CONFIG.BULLET_SPEED, skin: ownerSkin,
          dmg: (b.dmg || CONFIG.BULLET_DMG) * 0.55, pierce: 1, pierce0: 1, ricochet: 0,
          splitChance: 0, _splitGen: 1, _hitIds: [], _cancelDead: false },
          bulletIdentity(ownerSkin), { straight: true }));
      }
    }
    return dmg;
  }

  _stepBullets(dt) {
    // Phase order: move -> obstacle -> cancel -> hit.
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (!Array.isArray(b._hitIds)) b._hitIds = [];
      if (b.homing > 0) {
        let tgt = null, bestD = 620;
        for (const o of this.players.values()) {
          if (!o.alive || o.team === b.team) continue;
          const d = Math.hypot(o.x - b.x, o.y - b.y);
          if (d < bestD) { bestD = d; tgt = o; }
        }
        for (const e of this.enemies) {
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (d < bestD) { bestD = d; tgt = e; }
        }
        if (tgt) {
          const cur = b.baseAngle ?? Math.atan2(b.vy, b.vx);
          let diff = Math.atan2(tgt.y - b.y, tgt.x - b.x) - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = b.homing * 20 * dt; // rad/20Hz-tick -> rad/sec
          // Homing keeps forward speed + traj age (no reset).
          reanchorBullet(b, cur + Math.max(-maxTurn, Math.min(maxTurn, diff)), false);
        }
      }
      stepBullet(b);
      let dead = b.age > (b.ttl || 360) ||
        b.x < 0 || b.x > CONFIG.MAP_SIZE || b.y < 0 || b.y > CONFIG.MAP_SIZE;
      if (!dead) {
        for (const o of this.obstacles) {
          const dx = b.x - o.x, dy = b.y - o.y, rr = o.r + b.r;
          if (dx * dx + dy * dy < rr * rr) { dead = true; break; }
        }
      }
      if (dead) this.bullets.splice(i, 1);
    }
    {
      let clashFx = 0;
      const red = this.bullets.filter(b => b.team === "red");
      const blue = this.bullets.filter(b => b.team === "blue");
      cancelBullets(red, blue, (x, y, a) => {
        if (++clashFx > 8) return; // fx cap 8/tick
        this._addFx("clash", x, y, a.team, a.ownerId);
      });
      if (clashFx) this.bullets = this.bullets.filter(b => !b._cancelDead);
    }
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      let hit = false;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (b._hitIds.includes(e)) continue;
        const edx = b.x - e.x, edy = b.y - e.y, err2 = e.r + b.r + 10;
        if (edx * edx + edy * edy < err2 * err2) {
          b._hitIds.push(e);
          e.hp -= this._bulletHitFx(b, e, false);
          if (e.hp <= 0) {
            this._creditKill(b.team, b.ownerId);
            this.enemies.splice(j, 1);
            const owner = this.players.get(b.ownerId);
            if (owner?.fx?.lifestealKill > 0 && owner.alive) {
              owner.hp = Math.min(owner.maxHp, owner.hp + owner.fx.lifestealKill);
            }
          }
          if (b.ricochet > 0) {
            b.ricochet--;
            let next = null, bestD = 360;
            for (const o2 of this.enemies) {
              if (b._hitIds.includes(o2)) continue;
              const d = Math.hypot(o2.x - b.x, o2.y - b.y);
              if (d < bestD) { bestD = d; next = o2; }
            }
            if (next) {
              reanchorBullet(b, Math.atan2(next.y - b.y, next.x - b.x), true);
            } else hit = true;
          } else if ((b.pierce = (b.pierce || 1) - 1) <= 0) hit = true;
          break;
        }
      }
      if (!hit) {
        for (const [id, p] of this.players) {
          if (!p.alive || p.team === b.team || b._hitIds.includes(id)) continue;
          const pdx = b.x - p.x, pdy = b.y - p.y;
          const prr = CONFIG.PLAYER_RADIUS + b.r + 35;
          if (pdx * pdx + pdy * pdy < prr * prr) {
            b._hitIds.push(id);
            const defended = this.now < p.parryUntil || this.now < p.dashUntil || p.godInv;
            const dmg = defended ? (b.dmg || CONFIG.BULLET_DMG) : this._bulletHitFx(b, p, true);
            const res = this.damagePlayer(id, dmg, b.ownerId);
            if (res === "parried") {
              // Reflect: straight, speed x1.25, owner/team/shape flip
              // to the defender's fixed identity.
              const a = Math.atan2(b.y - p.y, b.x - p.x);
              const ridn = bulletIdentity(p.skin);
              b.x = p.x + Math.cos(a) * 24; b.y = p.y + Math.sin(a) * 24;
              b.px = b.x; b.py = b.y;
              b.kind = "reflect";
              b.skin = p.skin;
              b.team = p.team; b.ownerId = id; b._hitIds = [id];
              b.dmg = (b.dmg || CONFIG.BULLET_DMG) * (p.fx?.parryReflectMult || 1);
              b.dmgMult = (p.fx?.dmgMult || 1) * ridn.dmg;
              b.speed = CONFIG.BULLET_SPEED * 1.25;
              b.ttl = ridn.ttl;
              b.age = 0;
              b.shape = ridn.shape;
              b.traj = "STRAIGHT"; b.amp = 0; b.period = 0;
              b.phase = 0; b.phase0 = 0;
              b.power0 = bulletPower(b);
              b.cancelHp = b.power0;
              reanchorBullet(b, a, true);
              b.vx = Math.cos(a) * b.speed;
              b.vy = Math.sin(a) * b.speed;
            } else if (b.ricochet > 0) {
              b.ricochet--;
              let next = null, bestD = 360;
              for (const [oid, o] of this.players) {
                if (!o.alive || o.team === b.team || b._hitIds.includes(oid)) continue;
                const d = Math.hypot(o.x - b.x, o.y - b.y);
                if (d < bestD) { bestD = d; next = o; }
              }
              if (next) {
                reanchorBullet(b, Math.atan2(next.y - b.y, next.x - b.x), true);
              } else hit = true;
            } else if ((b.pierce = (b.pierce || 1) - 1) <= 0) hit = true;
            break;
          }
        }
      }
      if (hit) this.bullets.splice(i, 1);
    }
  }

  // ---------- bot / AFK brain (shared, as in host sim) ----------
  _brainStep(id, p, dt, now) {
    if (!p.alive) return;
    let target = null, targetIsPlayer = false, bestD = 1e12;
    for (const [oid, o] of this.players) {
      if (oid === id || !o.alive || o.team === p.team) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < bestD) { bestD = d; target = o; targetIsPlayer = true; }
    }
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) { bestD = d; target = e; targetIsPlayer = false; }
    }
    const tx = target ? target.x : CONFIG.MAP_SIZE / 2;
    const ty = target ? target.y : CONFIG.MAP_SIZE / 2;
    const dist = Math.hypot(tx - p.x, ty - p.y);
    const want = targetIsPlayer ? 340 : 270;
    let mx = 0, my = 0;
    if (dist > 1) {
      const ux = (tx - p.x) / dist, uy = (ty - p.y) / dist;
      const radial = dist > want + 60 ? 1 : dist < want - 80 ? -0.8 : 0;
      const strafe = Math.sin(now / 950 + (p.strafeSeed || 0)) * 0.75;
      mx = ux * radial + -uy * strafe;
      my = uy * radial + ux * strafe;
    }
    for (const o of this.obstacles) {
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d < o.r + 90 && d > 0.01) {
        mx += ((p.x - o.x) / d) * 1.2;
        my += ((p.y - o.y) / d) * 1.2;
      }
    }
    const len = Math.hypot(mx, my);
    if (len > 0.05) {
      const spd = CONFIG.PLAYER_SPEED * 60 * dt * (p.bot ? 0.92 : 1) *
        (p.fx?.speedMult || 1) * (now < p.slowUntil ? 0.55 : 1);
      p.x += (mx / len) * spd; p.y += (my / len) * spd;
      this._resolveCollision(p, CONFIG.PLAYER_RADIUS);
    }
    if (target) {
      if (now - (p.aimErrAt || 0) > 420) {
        p.aimErrAt = now;
        p.aimErr = (this.rng() * 2 - 1) * (p.bot ? 0.15 : 0.06);
      }
      p.angle = Math.atan2(ty - p.y, tx - p.x) + (p.aimErr || 0);
      const fireCd = CONFIG.FIRE_DELAY_MS * (p.bot ? 1.45 : 1.05) * (p.fx?.fireDelayMult || 1);
      if (dist < 680 && now >= p.fireReadyAt) {
        this._spawnBullet(id, p);
        p.fireReadyAt = now + fireCd;
      }
      // Parry decision gated to 50ms: at 60Hz an every-tick RNG
      // roll would make bots parry-perfect (was 20Hz rolls).
      if (now >= (p.nextParryRollAt || 0)) {
        p.nextParryRollAt = now + 50;
        let incoming = false;
        for (const b of this.bullets) {
          if (b.team === p.team) continue;
          const dx = b.x - p.x, dy = b.y - p.y;
          if (dx * dx + dy * dy < 22500 && (b.vx * -dx + b.vy * -dy) > 0) {
            incoming = true; break;
          }
        }
        if (incoming && (!p.bot || this.rng() < 0.6)) this.applySkill(id, "parry", p.angle, now);
      }
      let foesNear = 0;
      for (const o of this.players.values()) {
        if (!o.alive || o.team === p.team) continue;
        const dx = o.x - p.x, dy = o.y - p.y;
        if (dx * dx + dy * dy < 90000) foesNear++;
      }
      for (const e of this.enemies) {
        const dx = e.x - p.x, dy = e.y - p.y;
        if (dx * dx + dy * dy < 90000) foesNear++;
      }
      if (foesNear >= 2) this.applySkill(id, "nova", p.angle, now);
      if (p.hp <= 30 && targetIsPlayer && dist < 380) {
        this.applySkill(id, "warp", Math.atan2(p.y - ty, p.x - tx), now);
      }
    }
  }

  _humanStep(id, p, dt, now) {
    if (!p.alive) return;
    const fresh = now - p.lastInputAt <= CONFIG.INPUT_EXPIRE_MS;
    const mx = fresh ? p.input.mx : 0;
    const my = fresh ? p.input.my : 0;
    const len = Math.hypot(mx, my);
    if (len > 0) {
      const spd = CONFIG.PLAYER_SPEED * 60 * dt * (p.fx?.speedMult || 1) *
        (now < p.slowUntil ? 0.55 : 1);
      // Analog magnitude is linear, exactly like SP/prediction:
      // half-tilt stick = half speed (was quadratic: quarter).
      p.x += (mx / Math.max(1, len)) * spd;
      p.y += (my / Math.max(1, len)) * spd;
      this._resolveCollision(p, CONFIG.PLAYER_RADIUS);
    }
    p.angle = p.input.angle;
    if (fresh && p.input.shoot && now >= p.fireReadyAt) {
      this._spawnBullet(id, p);
      p.fireReadyAt = now + CONFIG.FIRE_DELAY_MS * (p.fx?.fireDelayMult || 1);
    }
  }

  _periodic(id, p, now) {
    const fx = p.fx || {};
    if (!fx.periodic) return;
    p.constTick++;
    const period = (fx.periodic === "gold" ? 5 : 6) * CONFIG.TICK_RATE; // seconds
    if (p.constTick < period) return;
    p.constTick = 0;
    if (fx.periodic === "gold") {
      let tgt = null, bestD = 900;
      for (const o of this.players.values()) {
        if (!o.alive || o.team === p.team) continue;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d < bestD) { bestD = d; tgt = o; }
      }
      for (const e of this.enemies) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < bestD) { bestD = d; tgt = e; }
      }
      if (tgt) {
        const base = Math.atan2(tgt.y - p.y, tgt.x - p.x);
        for (let m = 0; m < 3; m++) {
          const a = base + (m - 1) * 0.3;
          const pidn = bulletIdentity(p.skin);
          this.bullets.push(initBullet({ x: p.x, y: p.y,
            vx: Math.cos(a) * CONFIG.BULLET_SPEED, vy: Math.sin(a) * CONFIG.BULLET_SPEED,
            baseAngle: a, speed: CONFIG.BULLET_SPEED, skin: p.skin,
            ownerId: id, kind: "periodic", team: p.team, r: CONFIG.BULLET_RADIUS, alive: true,
            dmg: CONFIG.BULLET_DMG * 1.2, dmgMult: (p.fx?.dmgMult || 1) * pidn.dmg,
            pierce: 1, ricochet: 0, homing: 0.09,
            splitChance: 0, chainChance: 0, critAdd: 0, critMult: 2, critBoom: 0,
            execute: false, lifestealHit: 0, slowOnHit: false, forceCrit: false, _hitIds: [] },
            pidn, { straight: true }));
        }
      }
    } else if (fx.periodic === "void") {
      this._addFx("nova", p.x, p.y, p.team, id);
      for (const [oid, o] of this.players) {
        if (!o.alive || o.team === p.team) continue;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d <= 320 && d > 10) {
          o.x += ((p.x - o.x) / d) * 60; o.y += ((p.y - o.y) / d) * 60;
          o.slowUntil = now + 2000;
          this.damagePlayer(oid, CONFIG.BULLET_DMG * 1.2, id);
        }
      }
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= 320) {
          if (d > 10) { e.x += ((p.x - e.x) / d) * 60; e.y += ((p.y - e.y) / d) * 60; }
          e.slowUntil = now + 2000;
          e.hp -= CONFIG.BULLET_DMG * 1.6;
          if (e.hp <= 0) { this._creditKill(p.team, id); this.enemies.splice(j, 1); }
        }
      }
    }
  }

  // ---------- main tick ----------
  tick(now) {
    this.now = now;
    if (this.phase !== "active") return false;
    if (this.matchEnd && now >= this.matchEnd) { this._finish(now); return true; }
    const dt = 1 / CONFIG.TICK_RATE;
    this.tickCount++;

    for (const [id, p] of this.players) {
      if (!p.alive) {
        if (p.respawnAt && now >= p.respawnAt) {
          p.hp = p.maxHp; p.shield = p.maxShield; p.aegisUsed = false;
          p.alive = true; p.respawnAt = 0;
          p.x = CONFIG.MAP_SIZE / 2 + (this.rng() - 0.5) * 400;
          p.y = CONFIG.MAP_SIZE / 2 + (this.rng() - 0.5) * 400;
          this._resolveCollision(p, CONFIG.PLAYER_RADIUS);
        }
        continue;
      }
      // Disconnected humans in grace: AFK brain if allowed, else idle.
      const brainDriven = p.bot || p.afk || (!p.connected && !this.afkDisabled);
      if (brainDriven) this._brainStep(id, p, dt, now);
      else if (p.connected) this._humanStep(id, p, dt, now);
      if (!p.alive) continue;
      const fx = p.fx || {};
      if (fx.regen > 0) p.hp = Math.min(p.maxHp, p.hp + fx.regen * dt);
      if (p.maxShield > 0 && p.shield < p.maxShield) {
        p.shield = Math.min(p.maxShield, p.shield + dt * 2.5 * (fx.shieldRegenMult || 1));
      }
      this._periodic(id, p, now);
    }

    this._stepBullets(dt);

    if (this.mode === "pvp") {
      if (this.enemies.length) this.enemies = [];
    } else {
      this._enemySpawnTimer++;
      if (this._enemySpawnTimer >= CONFIG.ENEMY_SPAWN_TICKS) {
        this._enemySpawnTimer = 0;
        if (this.enemies.length < CONFIG.ENEMY_CAP) {
          const ang = this.rng() * Math.PI * 2;
          const dist = 600 + this.rng() * 400;
          this.enemies.push({
            x: Math.max(50, Math.min(CONFIG.MAP_SIZE - 50, CONFIG.MAP_SIZE / 2 + Math.cos(ang) * dist)),
            y: Math.max(50, Math.min(CONFIG.MAP_SIZE - 50, CONFIG.MAP_SIZE / 2 + Math.sin(ang) * dist)),
            hp: 50, maxHp: 50, speed: 2.8, r: 18, angle: 0,
            hitCooldown: 0, slowUntil: 0, burnTick: 0, burnDmg: 0
          });
        }
      }
    }

    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j];
      let targetId = null, target = null, minD = 99999;
      for (const [id, p] of this.players) {
        if (!p.alive) continue;
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < minD) { minD = d; target = p; targetId = id; }
      }
      if (e.burnTick > 0) {
        e.burnTick--; e.hp -= e.burnDmg || 0.1; // fallback scaled to 60Hz
        if (e.hp <= 0) {
          if (e._burnTeam) this._creditKill(e._burnTeam, e._burnOwner);
          this.enemies.splice(j, 1); continue;
        }
      }
      if (target) {
        let slowFactor = 1;
        if (now < (e.slowUntil || 0)) slowFactor *= 0.55;
        for (const p of this.players.values()) {
          if (p.alive && p.fx?.slowAura > 0 &&
              Math.hypot(p.x - e.x, p.y - e.y) < (p.fx.slowAuraR || 260)) {
            slowFactor *= (1 - p.fx.slowAura);
          }
        }
        const a = Math.atan2(target.y - e.y, target.x - e.x);
        e.angle = a;
        e.x += Math.cos(a) * e.speed * 60 * dt * slowFactor;
        e.y += Math.sin(a) * e.speed * 60 * dt * slowFactor;
        this._resolveCollision(e, e.r);
        if (e.hitCooldown > 0) e.hitCooldown--;
        if (e.hitCooldown <= 0 &&
            Math.hypot(e.x - target.x, e.y - target.y) < e.r + CONFIG.PLAYER_RADIUS + 10) {
          e.hitCooldown = CONFIG.TICK_RATE; // at most 1 contact hit / second
          const res = this.damagePlayer(targetId, 20, null);
          e.hp -= res === "parried" ? 60 : 30;
          if (e.hp <= 0) { this._creditKill(target.team, targetId); this.enemies.splice(j, 1); }
        }
      }
    }
    return true;
  }

  // ---------- wire projections ----------
  _playerEntry(p, now) {
    return {
      id: p.id, x: Math.round(p.x), y: Math.round(p.y),
      hp: Math.round(p.hp), maxHp: p.maxHp, shield: Math.round(p.shield || 0),
      angle: Math.round((p.angle || 0) * 1000) / 1000,
      team: p.team, name: p.name, skin: p.skin, cons: p.cons,
      ready: !!p.ready,
      bot: !!p.bot, afk: !!p.afk, god: !!p.god, alive: !!p.alive,
      kills: p.kills || 0, deaths: p.deaths || 0,
      owner: p.id === this.ownerId, connected: p.bot ? true : !!p.connected,
      parry: now < p.parryUntil,
      slowMs: Math.max(0, Math.round((p.slowUntil || 0) - now)),
      cd: {
        parry: Math.max(0, Math.round(p.parryCdUntil - now)),
        nova: Math.max(0, Math.round(p.novaCdUntil - now)),
        warp: Math.max(0, Math.round(p.warpCdUntil - now))
      }
    };
  }

  lobbyMessage(now = this.now) {
    return {
      type: "lobby", auth: 2, phase: this.phase, ownerId: this.ownerId,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, team: p.team,
        hp: Math.round(p.hp), maxHp: p.maxHp, skin: p.skin, cons: p.cons,
        ready: !!p.ready,
        bot: !!p.bot, afk: !!p.afk, god: !!p.god,
        owner: p.id === this.ownerId, connected: p.bot ? true : !!p.connected,
        alive: !!p.alive, kills: p.kills || 0, deaths: p.deaths || 0
      })),
      scores: { ...this.scores },
      ...(() => { const r = this.readySummary();
        return { readyCount: r.ready, readyTotal: r.total, allReady: r.allReady }; })(),
      aiCount: this.aiCount, botsEnabled: this.aiCount !== 0,
      mode: this.mode, afkDisabled: this.afkDisabled, allowGod: this.allowGod
    };
  }

  startMessage(now = this.now) {
    const teams = {};
    const players = [...this.players.values()].map(p => {
      teams[p.id] = p.team;
      return this._playerEntry(p, now);
    });
    return {
      type: "start", auth: 2, seq: this.startSeq,
      obstacles: this.obstacles, players, teams,
      scores: { ...this.scores },
      matchStart: this.matchStart, matchEnd: this.matchEnd,
      remainMs: Math.max(0, this.matchEnd - now),
      mode: this.mode, aiCount: this.aiCount, botsEnabled: this.aiCount !== 0,
      afkDisabled: this.afkDisabled, allowGod: this.allowGod,
      ownerId: this.ownerId, phase: this.phase
    };
  }

  // Compact 60Hz snapshot. Static roster fields (name/team/skin/
  // cons/maxHp/bot identity) are sent in lobby/start; state carries
  // only dynamic fields as positional arrays:
  // player [id,x,y,hp,shield,angle,flags,kills,deaths,slowMs,
  //         parryCdMs,novaCdMs,warpCdMs]
  // flags: afk=1 god=2 alive=4 owner=8 connected=16 parry=32 bot=64
  // bullet [x,y,vx,vy,teamFlag,r,ownerIdx,kindCode,powerFrac100]
  // ownerIdx indexes this message's players array (-1 unknown),
  // kindCode 0 main / 1 drone / 2 periodic / 3 split / 4 reflect /
  // 5 missile, powerFrac100 = cancel power remaining x100.
  // enemy [x,y,hp,maxHp,r,angle]
  // fx [kind,x,y,team,id]
  stateMessage(now = this.now) {
    const fx = this.fx; this.fx = [];
    const roster = [...this.players.values()];
    const ownerIdx = new Map(roster.map((p, i) => [p.id, i]));
    const cdMs = until => Math.max(0, Math.round((until - now) / 10) * 10);
    return {
      type: "state", auth: 2, hz: CONFIG.TICK_RATE, compact: 1,
      tick: this.tickCount, serverNow: now, ownerId: this.ownerId,
      players: roster.map(p => [
        p.id, Math.round(p.x), Math.round(p.y), Math.round(p.hp),
        Math.round(p.shield || 0), Math.round((p.angle || 0) * 1000) / 1000,
        (p.afk ? 1 : 0) | (p.god ? 2 : 0) | (p.alive ? 4 : 0) |
          (p.id === this.ownerId ? 8 : 0) |
          ((p.bot || p.connected) ? 16 : 0) |
          (now < p.parryUntil ? 32 : 0) | (p.bot ? 64 : 0),
        p.kills || 0, p.deaths || 0,
        Math.max(0, Math.round(((p.slowUntil || 0) - now) / 10) * 10),
        cdMs(p.parryCdUntil), cdMs(p.novaCdUntil), cdMs(p.warpCdUntil),
        Math.max(0, SKINS.indexOf(p.skin)), p.cons || 0,
        p.team === "red" ? 0 : 1, Math.round(p.maxHp)
      ]),
      bullets: this.bullets.slice(0, 300).map(b => [
        Math.round(b.x), Math.round(b.y),
        Math.round(b.vx * 10) / 10, Math.round(b.vy * 10) / 10,
        b.team === "red" ? 0 : 1, b.r,
        ownerIdx.has(b.ownerId) ? ownerIdx.get(b.ownerId) : -1,
        Math.max(0, BULLET_KINDS.indexOf(b.kind)),
        Math.round(Math.max(0, Math.min(1,
          b.power0 ? (b.cancelHp ?? b.power0) / b.power0 : 1)) * 100)
      ]),
      enemies: this.enemies.slice(0, 64).map(e => [
        Math.round(e.x), Math.round(e.y), Math.round(e.hp), e.maxHp, e.r,
        Math.round((e.angle || 0) * 1000) / 1000
      ]),
      scores: { ...this.scores },
      finished: this.finished,
      ...(this.finished ? { winner: this.winner, result: this.result || null } : {}),
      remainMs: this.matchEnd ? Math.max(0, this.matchEnd - now) : null,
      fx: fx.slice(0, 40).map(f => [f.k, f.x, f.y, f.team, f.id])
    };
  }

  // ---------- persistence (hibernation / eviction recovery) ----------
  // Minimal snapshot: roster + settings + scores + obstacles.
  // Bullets/enemies/cooldowns are NOT persisted; a mid-match
  // eviction restores players at last-persisted hp/pos.
  serialize() {
    return {
      v: 2, phase: this.phase, ownerId: this.ownerId,
      mode: this.mode, aiCount: this.aiCount,
      afkDisabled: this.afkDisabled, allowGod: this.allowGod,
      scores: { ...this.scores }, obstacles: this.obstacles,
      matchStart: this.matchStart, matchEnd: this.matchEnd,
      startSeq: this.startSeq, tickCount: this.tickCount,
      finished: this.finished, winner: this.winner, result: this.result,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, team: p.team, skin: p.skin, cons: p.cons,
        ready: !!p.ready,
        bot: !!p.bot, afk: !!p.afk, x: p.x, y: p.y, angle: p.angle,
        hp: p.hp, alive: !!p.alive, kills: p.kills, deaths: p.deaths,
        joinedSeq: p.joinedSeq, resumeToken: p.resumeToken || null
      }))
    };
  }

  restore(data, now) {
    if (!data || typeof data !== "object" || !Array.isArray(data.players)) return false;
    this.mode = normalizeMode(data.mode);
    this.aiCount = normalizeAiCount(data.aiCount);
    this.afkDisabled = !!data.afkDisabled;
    this.allowGod = !!data.allowGod;
    this.scores = {
      red: Math.max(0, Math.round(Number(data.scores?.red) || 0)),
      blue: Math.max(0, Math.round(Number(data.scores?.blue) || 0))
    };
    this.obstacles = Array.isArray(data.obstacles)
      ? data.obstacles.filter(o => o && Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.r)).slice(0, 80)
      : [];
    this.matchStart = Number(data.matchStart) || 0;
    this.matchEnd = Number(data.matchEnd) || 0;
    this.startSeq = Number(data.startSeq) || 0;
    this.tickCount = Number(data.tickCount) || 0;
    this.players.clear();
    for (const sp of data.players.slice(0, CONFIG.MAX_PLAYERS)) {
      if (!sp || typeof sp.id !== "string") continue;
      const p = this._newPlayer({
        id: sp.id, name: sp.name, team: sp.team, skin: sp.skin, cons: sp.cons,
        // Ready persists only in lobby; non-lobby restore clears it.
        ready: data.phase === "lobby" ? !!sp.ready : false,
        bot: !!sp.bot, connected: false, resumeToken: sp.resumeToken || null
      });
      p.x = clampNum(sp.x, 0, CONFIG.MAP_SIZE, CONFIG.MAP_SIZE / 2);
      p.y = clampNum(sp.y, 0, CONFIG.MAP_SIZE, CONFIG.MAP_SIZE / 2);
      p.angle = clampNum(sp.angle, -Math.PI * 4, Math.PI * 4, 0);
      p.hp = clampNum(sp.hp, 0, p.maxHp, p.maxHp);
      p.alive = sp.alive !== false && p.hp > 0;
      if (!p.alive) p.respawnAt = now + CONFIG.RESPAWN_MS;
      p.kills = Math.max(0, Math.round(Number(sp.kills) || 0));
      p.deaths = Math.max(0, Math.round(Number(sp.deaths) || 0));
      p.afk = this.afkDisabled ? false : !!sp.afk;
      if (Number.isFinite(sp.joinedSeq)) p.joinedSeq = sp.joinedSeq;
      this._joinSeq = Math.max(this._joinSeq, p.joinedSeq);
      this.players.set(p.id, p);
    }
    this.ownerId = this.players.has(data.ownerId) ? data.ownerId : null;
    if (!this.ownerId && this.humans().length) this._transferOwner();
    // A match whose clock already ran out while evicted settles now.
    if (data.phase === "active" && this.matchEnd > now) {
      this.phase = "active"; this.finished = false;
    } else if (data.phase === "active" || data.phase === "finished") {
      this.phase = "finished";
      this.finished = true;
      this.result = (data.result && Array.isArray(data.result.players)) ? data.result : this._buildResult();
      this.winner = this.result.winner;
    } else {
      this.phase = "lobby"; this.finished = false;
    }
    this.now = now;
    return true;
  }
}

export function newResumeToken() {
  // crypto.getRandomValues exists in Workers and Node >= 19.
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += b.toString(16).padStart(2, "0");
  return s;
}
export function newPlayerId(prefix = "p-") {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += b.toString(16).padStart(2, "0");
  return prefix + s + (++_seq).toString(36);
}
