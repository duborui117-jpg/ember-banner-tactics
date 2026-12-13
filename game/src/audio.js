// Ember Banner — Synthesized WebAudio sound effects (zero external assets)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.muted = false;
  }

  unlock() {
    if (this.unlocked) return;
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.unlocked = true;
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, duration, type = 'triangle', gainPeak = 0.08, delay = 0, endFreq = null) {
    if (this.muted || !this.unlocked || !this.ctx) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore audio scheduling errors in restricted contexts
    }
  }

  play(event) {
    if (this.muted || !this.unlocked || !this.ctx) return;
    switch (event) {
      case 'select':
        this.tone(520, 0.07, 'triangle', 0.06, 0, 680);
        break;
      case 'move':
        this.tone(240, 0.06, 'sine', 0.05, 0, 190);
        this.tone(290, 0.06, 'sine', 0.04, 0.06, 220);
        break;
      case 'hit':
        this.tone(180, 0.12, 'sawtooth', 0.09, 0, 75);
        this.tone(110, 0.14, 'square', 0.06, 0.02, 55);
        break;
      case 'charge':
        this.tone(260, 0.1, 'sawtooth', 0.09, 0, 440);
        this.tone(160, 0.18, 'square', 0.09, 0.06, 65);
        break;
      case 'splash':
        this.tone(360, 0.16, 'sawtooth', 0.07, 0, 110);
        this.tone(220, 0.2, 'triangle', 0.07, 0.05, 80);
        break;
      case 'miss':
        this.tone(420, 0.11, 'sine', 0.05, 0, 260);
        break;
      case 'heal':
        this.tone(440, 0.12, 'sine', 0.06, 0, 554);
        this.tone(554, 0.14, 'sine', 0.06, 0.09, 659);
        this.tone(659, 0.18, 'triangle', 0.06, 0.18, 880);
        break;
      case 'death':
        this.tone(240, 0.16, 'sawtooth', 0.08, 0, 110);
        this.tone(140, 0.28, 'sawtooth', 0.08, 0.1, 48);
        break;
      case 'victory':
        this.tone(392, 0.14, 'triangle', 0.08, 0);
        this.tone(494, 0.14, 'triangle', 0.08, 0.13);
        this.tone(587, 0.16, 'triangle', 0.08, 0.26);
        this.tone(784, 0.36, 'triangle', 0.1, 0.4);
        break;
      case 'defeat':
        this.tone(330, 0.18, 'sawtooth', 0.06, 0, 294);
        this.tone(277, 0.22, 'sawtooth', 0.06, 0.18, 220);
        this.tone(196, 0.38, 'sawtooth', 0.07, 0.38, 146);
        break;
      default:
        break;
    }
  }
}

export const sound = new SoundEngine();
