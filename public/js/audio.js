class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone({ freq = 440, endFreq = 220, duration = 0.14, type = 'sine', gain = 0.15, delay = 0 }) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playSwing(heavy = false) {
    this.playTone({
      freq: heavy ? 220 : 380,
      endFreq: heavy ? 70 : 140,
      duration: heavy ? 0.18 : 0.09,
      type: 'triangle',
      gain: heavy ? 0.14 : 0.09
    });
  }

  playHit(kind = 'light', blocked = false) {
    if (blocked) {
      this.playTone({ freq: 720, endFreq: 420, duration: 0.1, type: 'square', gain: 0.09 });
      return;
    }
    if (kind === 'special') {
      this.playTone({ freq: 180, endFreq: 38, duration: 0.35, type: 'sawtooth', gain: 0.22 });
      this.playTone({ freq: 520, endFreq: 110, duration: 0.25, type: 'triangle', gain: 0.14 });
    } else if (kind === 'heavy') {
      this.playTone({ freq: 160, endFreq: 45, duration: 0.22, type: 'sawtooth', gain: 0.18 });
    } else {
      this.playTone({ freq: 240, endFreq: 75, duration: 0.11, type: 'square', gain: 0.12 });
    }
  }

  playSpecial(fighterId) {
    if (fighterId === 'frostyy') {
      this.playTone({ freq: 920, endFreq: 1480, duration: 0.3, type: 'sine', gain: 0.14 });
      this.playTone({ freq: 620, endFreq: 240, duration: 0.35, type: 'triangle', gain: 0.14, delay: 0.06 });
    } else if (fighterId === 'arnav') {
      this.playTone({ freq: 340, endFreq: 880, duration: 0.26, type: 'sawtooth', gain: 0.14 });
      this.playTone({ freq: 680, endFreq: 220, duration: 0.28, type: 'triangle', gain: 0.14, delay: 0.08 });
    } else {
      this.playTone({ freq: 150, endFreq: 48, duration: 0.42, type: 'sawtooth', gain: 0.2 });
      this.playTone({ freq: 320, endFreq: 90, duration: 0.32, type: 'square', gain: 0.12, delay: 0.05 });
    }
  }

  playJump() {
    this.playTone({ freq: 240, endFreq: 520, duration: 0.12, type: 'sine', gain: 0.08 });
  }

  playDash() {
    this.playTone({ freq: 520, endFreq: 180, duration: 0.11, type: 'triangle', gain: 0.08 });
  }

  playOrbPickup() {
    this.playTone({ freq: 523.25, endFreq: 523.25, duration: 0.09, type: 'sine', gain: 0.12, delay: 0 });
    this.playTone({ freq: 659.25, endFreq: 659.25, duration: 0.09, type: 'sine', gain: 0.12, delay: 0.07 });
    this.playTone({ freq: 783.99, endFreq: 1046.5, duration: 0.18, type: 'sine', gain: 0.14, delay: 0.14 });
  }

  playKO() {
    this.playTone({ freq: 210, endFreq: 42, duration: 0.55, type: 'sawtooth', gain: 0.22 });
    this.playTone({ freq: 420, endFreq: 95, duration: 0.4, type: 'triangle', gain: 0.15, delay: 0.08 });
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        endFreq: n,
        duration: idx === notes.length - 1 ? 0.45 : 0.15,
        type: 'triangle',
        gain: 0.13,
        delay: idx * 0.11
      });
    });
  }
}

export const soundFX = new SoundManager();
