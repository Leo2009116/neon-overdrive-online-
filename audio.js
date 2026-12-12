// ============================================================
// NEON OVERDRIVE ONLINE // audio.js
// 音效（WebAudio 合成），由 systems.js 拆出
// ============================================================

// ==================== 音效（WebAudio 合成） ====================
const AudioSys = {
  ctx: null,
  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    } catch (e) {}
  },
  playTone(freq, dur, type = "sine", vol = 0.12) {
    if (!SaveSys?.data?.settings?.sfx || !this.ctx) return;
    try {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + dur);
    } catch (e) {}
  },
  playShoot() { this.playTone(880, 0.06, "square", 0.05); },
  playHit() { this.playTone(180, 0.15, "sawtooth", 0.1); },
  playExplosion() { this.playTone(90, 0.25, "sawtooth", 0.15); },
  playCoin() { this.playTone(1200, 0.08, "sine", 0.08); },
  playPowerup() { this.playTone(660, 0.12, "triangle", 0.1); setTimeout(() => this.playTone(990, 0.12, "triangle", 0.1), 80); },
  playDash() { this.playTone(400, 0.15, "sawtooth", 0.08); },
  playParry() { this.playTone(1400, 0.1, "triangle", 0.14); },
  playNova() { this.playTone(200, 0.4, "sawtooth", 0.18); }
};

