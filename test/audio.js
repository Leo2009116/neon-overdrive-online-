;(typeof window!=="undefined")&&(window.__NEON_ASSET_VERSION__="20261223-uifix54-test");
// ============================================================
// NEON OVERDRIVE ONLINE // audio.js
// 音效（WebAudio 合成），由 systems.js 拆出
// ============================================================

// ==================== 音效（WebAudio 合成） ====================
const AudioSys = {
  ctx: null,
  _voices: 0,
  init() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      // Browsers suspend AudioContext until a gesture / after app
      // switch; without resume() the game stays silent forever.
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    } catch (e) {}
  },
  playTone(freq, dur, type = "sine", vol = 0.12) {
    if (!SaveSys?.data?.settings?.sfx || !this.ctx) return;
    if (this._voices >= 24) return; // voice cap: no oscillator flood
    try {
      if (this.ctx.state === "suspended") this.ctx.resume();
      this._voices++;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.onended = () => { this._voices = Math.max(0, this._voices - 1); };
      o.start(); o.stop(this.ctx.currentTime + dur);
    } catch (e) { this._voices = Math.max(0, this._voices - 1); }
  },
  playShoot() { this.playTone(880, 0.06, "square", 0.05); },
  playHit() { this.playTone(180, 0.15, "sawtooth", 0.1); },
  playExplosion() { this.playTone(90, 0.25, "sawtooth", 0.15); },
  playCoin() { this.playTone(1200, 0.08, "sine", 0.08); },
  playPowerup() { this.playTone(660, 0.12, "triangle", 0.1); setTimeout(() => this.playTone(990, 0.12, "triangle", 0.1), 80); },
  playDash() { this.playTone(400, 0.15, "sawtooth", 0.08); },
  playParry() { this.playTone(1400, 0.1, "triangle", 0.14); },
  playNova() { this.playTone(200, 0.4, "sawtooth", 0.18); },
  // Layered, throttled feedback (voice cap in playTone still applies).
  _lastHurtAt: 0, _lastKillAt: 0,
  playHurt() {
    const now = performance.now();
    if (now - this._lastHurtAt < 140) return;
    this._lastHurtAt = now;
    this.playTone(140, 0.16, "sawtooth", 0.13);
    setTimeout(() => this.playTone(90, 0.2, "triangle", 0.1), 35);
  },
  playKill(big) {
    const now = performance.now();
    if (!big && now - this._lastKillAt < 90) return;
    this._lastKillAt = now;
    this.playTone(big ? 70 : 220, big ? 0.45 : 0.12, "sawtooth", big ? 0.18 : 0.07);
    if (big) setTimeout(() => this.playTone(440, 0.25, "triangle", 0.12), 90);
  }
};

