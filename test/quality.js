;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20270101-uifix76-test");
// ============================================================
// NEON OVERDRIVE ONLINE // quality.js
// Quality pack: frame diagnostics, game-feel feedback, adaptive
// MP interpolation delay, 30s onboarding, local-only playtest
// telemetry. No external tracking; nothing leaves the device.
// ============================================================
const NeonQualityPack = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  const reducedMotion = () => {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
    catch (e) { return false; }
  };

  // ---- Frame-time ring buffer (p95 / jank, not just average FPS) ----
  const FRAME_CAP = 240;
  const frames = [];
  let jankCount = 0, frameCount = 0, _statsCache = null, _statsAt = -99;
  function recordFrame(ms) {
    if (!Number.isFinite(ms) || ms <= 0 || ms > 1000) return null;
    frames.push(ms);
    if (frames.length > FRAME_CAP) frames.shift();
    frameCount++;
    if (ms > 34) jankCount++; // >2 missed 60Hz frames
    // uifix52 perf: sorting 240 frames every rAF was pure churn.
    // Recompute at most every 30 frames; governor reads p95 only.
    if (!_statsCache || frameCount - _statsAt >= 30) {
      _statsCache = frameStats(); _statsAt = frameCount;
    }
    return _statsCache;
  }
  function frameStats() {
    if (!frames.length) return { n: 0, avgMs: 16.7, p95Ms: 16.7, fps: 60, jank: 0, jankPct: 0 };
    const sorted = [...frames].sort((a, b) => a - b);
    const avg = frames.reduce((s, v) => s + v, 0) / frames.length;
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    return {
      n: frames.length, avgMs: Math.round(avg * 10) / 10,
      p95Ms: Math.round(p95 * 10) / 10,
      fps: Math.round(1000 / Math.max(1, avg)),
      jank: jankCount,
      jankPct: frameCount ? Math.round(jankCount / frameCount * 1000) / 10 : 0
    };
  }

  // ---- Adaptive interpolation delay from snapshot jitter ----
  // Stable link -> render closer to real time (45ms); jittery link
  // -> buffer more (up to 130ms) instead of rubber-banding.
  let jitterEma = 0, lastSnapAt = 0, snapGapEma = 16.7;
  function recordSnapshot(nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : performance.now();
    if (lastSnapAt) {
      const gap = now - lastSnapAt;
      if (gap > 0 && gap < 1000) {
        snapGapEma = snapGapEma * 0.9 + gap * 0.1;
        jitterEma = jitterEma * 0.9 + Math.abs(gap - 1000 / 60) * 0.1;
      }
    }
    lastSnapAt = now;
    return interpDelayMs();
  }
  function interpDelayMs() {
    return Math.round(clamp(45 + jitterEma * 2.2, 45, 130));
  }
  function netStats() {
    return {
      jitterMs: Math.round(jitterEma * 10) / 10,
      snapGapMs: Math.round(snapGapEma * 10) / 10,
      interpMs: interpDelayMs(),
      snapAgeMs: lastSnapAt ? Math.round(performance.now() - lastSnapAt) : null
    };
  }
  function resetNet() { jitterEma = 0; lastSnapAt = 0; snapGapEma = 16.7; }

  // ---- Game feel: hit-stop / shake / hurt flash / haptics ----
  let hitStopUntil = 0, hurtFlashUntil = 0, lastHapticAt = 0;
  // Batch 1 hit-stop gate: kill micro-freezes must not chain. Any
  // hit-stop start updates this, so a heavy stop (hurt/boss/parry)
  // also suppresses trailing kill freezes right after it.
  let lastHitStopStartAt = -1e9;
  function startHitStop(now, ms) {
    hitStopUntil = Math.max(hitStopUntil, now + ms);
    lastHitStopStartAt = now;
  }
  function haptic(pattern) {
    const now = performance.now();
    if (now - lastHapticAt < 90) return; // never buzz-spam
    lastHapticAt = now;
    try {
      if (typeof NeonHaptics !== "undefined") NeonHaptics.pulse(pattern);
      else if (navigator.vibrate && SaveSys?.data?.settings?.haptics !== false) navigator.vibrate(pattern);
    } catch (e) {}
  }
  // kind: "hurt" | "kill" | "boss" | "parry" | "nova"
  function feel(kind) {
    const rm = reducedMotion();
    const now = performance.now();
    if (kind === "hurt") {
      comboReset();
      hurtFlashUntil = now + 220;
      if (!rm) startHitStop(now, 45);
      haptic([18, 30, 18]);
      if (typeof AudioSys !== "undefined" && AudioSys.playHurt) AudioSys.playHurt();
    } else if (kind === "boss") {
      if (!rm) startHitStop(now, 90);
      haptic([30, 40, 60]);
      if (typeof AudioSys !== "undefined" && AudioSys.playKill) AudioSys.playKill(true);
    } else if (kind === "kill") {
      // Ungated this froze the sim 56-93% of the time in dense
      // waves (kill every 30-50ms). 20ms / 180ms gate caps the
      // frozen duty cycle near 11% while keeping the pop.
      if (!rm && now - lastHitStopStartAt >= 180) startHitStop(now, 20);
      if (typeof AudioSys !== "undefined" && AudioSys.playKill) AudioSys.playKill(false);
    } else if (kind === "parry") {
      // Perfect parry is the skill moment: 40ms = 2-3 frames.
      if (!rm) startHitStop(now, 40);
      haptic(24);
    } else if (kind === "nova") {
      if (!rm) startHitStop(now, 55);
      haptic([25, 35, 25]);
    }
    return { hitStopMs: Math.max(0, hitStopUntil - now), reducedMotion: rm };
  }
  // Main loop asks once per frame; hit-stop freezes sim briefly
  // (render continues) and can never exceed 120ms total.
  function consumeHitStop(nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : performance.now();
    if (hitStopUntil > now + 120) hitStopUntil = now + 120;
    return now < hitStopUntil;
  }
  function hurtFlashAlpha(nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : performance.now();
    if (now >= hurtFlashUntil) return 0;
    return Math.round(clamp((hurtFlashUntil - now) / 220, 0, 1) * 0.28 * 1000) / 1000;
  }
  function shakeScale() { return reducedMotion() ? 0 : 1; }

  // ---- uifix52 combo streak: kills within 3s chain up ----
  // Score multiplier tiers only (no power creep): x1 -> x1.5 @10
  // -> x2 @25 -> x3 @50. Hurt or timeout resets. Pure + testable.
  let comboCount = 0, comboBest = 0, comboLastAt = 0;
  const COMBO_WINDOW_MS = 3000;
  function comboMultFor(n) { return n >= 50 ? 3 : n >= 25 ? 2 : n >= 10 ? 1.5 : 1; }
  function comboKill(nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : performance.now();
    comboCount = (now - comboLastAt <= COMBO_WINDOW_MS) ? comboCount + 1 : 1;
    comboLastAt = now;
    comboBest = Math.max(comboBest, comboCount);
    return comboState(now);
  }
  function comboState(nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : performance.now();
    const alive = comboCount > 0 && now - comboLastAt <= COMBO_WINDOW_MS;
    const n = alive ? comboCount : 0;
    return { count: n, best: comboBest, mult: comboMultFor(n),
      remainMs: alive ? Math.max(0, COMBO_WINDOW_MS - (now - comboLastAt)) : 0 };
  }
  function comboReset() { comboCount = 0; comboLastAt = 0; }

  // ---- Local-only playtest telemetry (aggregate, on-device) ----
  const TEL_KEY = "neon_quality_telemetry_v1";
  const telBlank = () => ({ runs: 0, kills: 0, deaths: 0, bestWave: 0,
    totalWave: 0, damageTaken: 0, playSec: 0, mpMatches: 0, mpWins: 0 });
  let tel = telBlank(), runStartedAt = 0;
  try {
    const raw = localStorage.getItem(TEL_KEY);
    if (raw) tel = { ...telBlank(), ...JSON.parse(raw) };
  } catch (e) {}
  function telSave() {
    try { localStorage.setItem(TEL_KEY, JSON.stringify(tel)); } catch (e) {}
  }
  const telemetry = {
    summary() {
      return { ...tel,
        avgWave: tel.runs ? Math.round(tel.totalWave / tel.runs * 10) / 10 : 0,
        killsPerRun: tel.runs ? Math.round(tel.kills / tel.runs * 10) / 10 : 0 };
    },
    runStart() { runStartedAt = performance.now(); },
    runEnd(waveReached, died) { comboReset();
      tel.runs++;
      tel.totalWave += Math.max(0, Math.floor(waveReached) || 0);
      tel.bestWave = Math.max(tel.bestWave, Math.floor(waveReached) || 0);
      if (died) tel.deaths++;
      if (runStartedAt) tel.playSec += Math.round((performance.now() - runStartedAt) / 1000);
      runStartedAt = 0;
      telSave();
      return telemetry.summary();
    },
    kill() { tel.kills++; return comboKill(); },
    damage(amount) { if (Number.isFinite(amount) && amount > 0) tel.damageTaken += Math.round(amount); },
    mpEnd(won) { tel.mpMatches++; if (won) tel.mpWins++; telSave(); },
    reset() { tel = telBlank(); telSave(); }
  };

  // ---- 30-second onboarding tutorial (skippable / replayable) ----
  const TUTORIAL_STEPS = [
    { key: "tut_1", icon: "crosshair" },
    { key: "tut_2", icon: "sparkle" },
    { key: "tut_3", icon: "shield" },
    { key: "tut_4", icon: "hex" },
    { key: "tut_5", icon: "core" }
  ];
  let tutStep = -1, tutTimer = null;
  function tutorialDone() {
    return !!(typeof SaveSys !== "undefined" && SaveSys.data?.settings?.tutorialDone);
  }
  function markTutorialDone() {
    if (typeof SaveSys !== "undefined" && SaveSys.data?.settings) {
      SaveSys.data.settings.tutorialDone = true;
      if (SaveSys.save) SaveSys.save();
    }
  }
  function renderTutorial() {
    const box = document.getElementById("tutorial-overlay");
    if (!box) return;
    const step = TUTORIAL_STEPS[tutStep];
    if (!step) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    const txt = document.getElementById("tutorial-text");
    if (txt) txt.innerHTML = (typeof NeonIcon === "function" ? NeonIcon(step.icon) + " " : "") +
      (typeof t === "function" ? t(step.key) : step.key);
    const dots = document.getElementById("tutorial-dots");
    if (dots) dots.textContent = TUTORIAL_STEPS.map((_, i) => i === tutStep ? "◆" : "◇").join(" ");
    const next = document.getElementById("tutorial-next-btn");
    if (next) next.textContent = typeof t === "function"
      ? t(tutStep === TUTORIAL_STEPS.length - 1 ? "tut_start" : "tut_next") : "NEXT";
    const skip = document.getElementById("tutorial-skip-btn");
    if (skip) skip.textContent = typeof t === "function" ? t("tut_skip") : "SKIP";
    const title = document.getElementById("tutorial-title");
    if (title) title.textContent = typeof t === "function" ? t("tut_title") : "TUTORIAL";
  }
  function endTutorial() {
    tutStep = -1;
    if (tutTimer) { clearTimeout(tutTimer); tutTimer = null; }
    markTutorialDone();
    document.getElementById("tutorial-overlay")?.classList.add("hidden");
  }
  function startTutorial(force) {
    if (!force && tutorialDone()) return false;
    if (typeof state !== "undefined" && state !== "MENU") return false;
    tutStep = 0;
    renderTutorial();
    // Hard cap: onboarding never traps the player (~30s max).
    if (tutTimer) clearTimeout(tutTimer);
    tutTimer = setTimeout(endTutorial, 30000);
    return true;
  }
  function nextTutorial() {
    if (tutStep < 0) return false;
    tutStep++;
    if (tutStep >= TUTORIAL_STEPS.length) { endTutorial(); return true; }
    renderTutorial();
    return true;
  }
  function bindTutorial() {
    document.getElementById("tutorial-next-btn")?.addEventListener("click", nextTutorial);
    document.getElementById("tutorial-skip-btn")?.addEventListener("click", endTutorial);
    document.getElementById("tutorial-replay-btn")?.addEventListener("click", () => {
      document.getElementById("help-overlay")?.classList.add("hidden");
      startTutorial(true);
    });
  }

  return {
    reducedMotion, recordFrame, frameStats,
    recordSnapshot, interpDelayMs, netStats, resetNet,
    feel, consumeHitStop, comboKill, comboState, comboReset, comboMultFor, hurtFlashAlpha, shakeScale, haptic,
    telemetry, TUTORIAL_STEPS, tutorialDone, startTutorial,
    nextTutorial, endTutorial, bindTutorial,
    _tutStep: () => tutStep
  };
})();
window.NeonQualityPack = NeonQualityPack;
