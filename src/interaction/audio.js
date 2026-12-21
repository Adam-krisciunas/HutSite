import { createPlucker } from './acoustic.js';
import { Receiver } from './radio.js';
/**
 * Procedural Web Audio Campfire & Pine Wind Soundscape + Foley.
 * Strictly muted by default (`enabled === false`) — AudioContext is never
 * constructed or resumed until the user explicitly enables audio.
 */

const FIRE_AUDIO_PRESETS = {
  steady: { hearthGain: 0.085, crackleProb: 0.36, crackleGain: 0.09 },
  stoked: { hearthGain: 0.14, crackleProb: 0.68, crackleGain: 0.15 },
  smolder: { hearthGain: 0.032, crackleProb: 0.12, crackleGain: 0.045 },
};

export class CampAudio {
  constructor() {
    this.enabled = false;
    this.station = 'camp';
    this.volume = .45;
    this._fireState = 'steady';
    this._ctx = null;
    this._masterGain = null;
    this._windGain = null;
    this._hearthGain = null;
    this._nodes = [];
    this._crackleTimer = null;
    this._disposed = false;
  }

  isEnabled() {
    return this.enabled;
  }

  _initContext() {
    if (this._ctx || this._disposed) return Boolean(this._ctx);
    if (typeof window === 'undefined') return false;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);

      // 3-second seamless brown-noise buffer for pine wind & hearth rumble
      const bufferSize = ctx.sampleRate * 3;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 3.2;
      }

      // Layer 1: Gentle pine wind with slow LFO filter sweep
      const windSource = ctx.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 0.85;

      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.11;
      const windLfoGain = ctx.createGain();
      windLfoGain.gain.value = 115;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windFilter.frequency);

      const windGain = ctx.createGain();
      windGain.gain.value = 0.055;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);

      // Layer 2: Low warm campfire hearth rumble
      const hearthSource = ctx.createBufferSource();
      hearthSource.buffer = noiseBuffer;
      hearthSource.loop = true;

      const hearthFilter = ctx.createBiquadFilter();
      hearthFilter.type = 'lowpass';
      hearthFilter.frequency.value = 165;

      const hearthGain = ctx.createGain();
      const preset = FIRE_AUDIO_PRESETS[this._fireState] || FIRE_AUDIO_PRESETS.steady;
      hearthGain.gain.value = preset.hearthGain;

      hearthSource.connect(hearthFilter);
      hearthFilter.connect(hearthGain);
      hearthGain.connect(master);

      windSource.start();
      windLfo.start();
      hearthSource.start();

      this._ctx = ctx;
      this._masterGain = master;
      this._windGain = windGain;
      this._hearthGain = hearthGain;
      this._nodes = [windSource, windLfo, hearthSource];

      this.receiver = new Receiver(ctx, master);
      this.receiver.setVolume(this.volume);
      const rain = ctx.createBufferSource();
      const hiss = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const samples = hiss.getChannelData(0);
      for (let i=0; i<samples.length; i++) samples[i] = Math.random()*2 - 1;
      rain.buffer = hiss;
      rain.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.frequency.value = 2400;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      rain.connect(rainFilter).connect(this.rainGain).connect(master);
      rain.start();
      this._nodes.push(rain);
      this._startCrackleLoop();
      return true;
    } catch {
      this._ctx = null;
      return false;
    }
  }

  _startCrackleLoop() {
    if (this._crackleTimer !== null || typeof window === 'undefined') return;
    this._crackleTimer = window.setInterval(() => {
      if (!this.enabled || !this._ctx || this._ctx.state !== 'running') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const preset = FIRE_AUDIO_PRESETS[this._fireState] || FIRE_AUDIO_PRESETS.steady;
      if (Math.random() < preset.crackleProb) {
        this._playCracklePop(preset.crackleGain * (0.55 + Math.random() * 0.7));
      }
    }, 260);
  }

  _playCracklePop(peakGain) {
    if (!this._ctx || !this._masterGain) return;
    try {
      const ctx = this._ctx;
      const now = ctx.currentTime;
      const dur = 0.018 + Math.random() * 0.025;
      const len = Math.max(32, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        const env = Math.pow(1 - i / len, 2.4);
        ch[i] = (Math.random() * 2 - 1) * env;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 1400 + Math.random() * 2600;
      hp.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(peakGain, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(this._masterGain);
      src.start(now);
    } catch {
      // Graceful audio fallback
    }
  }

  setEnabled(bool) {
    const next = Boolean(bool);
    if (next === this.enabled) return this.enabled;

    if (!next) {
      this.enabled = false;
      this.receiver?.stop();
      if (this._ctx && this._masterGain) {
        try {
          const now = this._ctx.currentTime;
          this._masterGain.gain.cancelScheduledValues(now);
          this._masterGain.gain.setTargetAtTime(0.0001, now, 0.06);
        } catch {
          // Ignore ramp errors
        }
      }
      return this.enabled;
    }

    // Explicit user opt-in: construct/resume AudioContext now
    const ok = this._initContext();
    if (!ok || !this._ctx) {
      this.enabled = false;
      return false;
    }

    this.enabled = true;
    this.receiver.tune(this.station);
    try {
      if (this._ctx.state === 'suspended' && typeof this._ctx.resume === 'function') {
        this._ctx.resume().catch(() => {});
      }
      const now = this._ctx.currentTime;
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setTargetAtTime(0.85, now, 0.14);
    } catch {
      // Keep running quietly if resume rejected
    }
    return this.enabled;
  }

  // A deliberate pluck works even with the campsite muted. Keep it on a
  // separate bus so closing the guitar restores the listener's exact mix.
  openGuitar() {
    if (!this._initContext()) return null;
    const ctx = this._ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const bus = ctx.createGain();
    bus.connect(ctx.destination);
    const pluck = createPlucker(ctx, bus);
    const voices = new Map();
    this.receiver.setVolume(this.volume * .08);
    return {
      play(pitch) {
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        const previous = voices.get(pitch);
        if (previous) {
          previous.gain.cancelScheduledValues(now);
          previous.gain.setTargetAtTime(0, now, .009);
          previous.source.stop(now + .05);
        }
        voices.set(pitch, pluck(now, pitch, 2.7, .135));
      },
      close: () => {
        this.receiver.setVolume(this.volume);
        bus.gain.setTargetAtTime(0, ctx.currentTime, .012);
        setTimeout(() => bus.disconnect(), 100);
      },
    };
  }

  tune(station) {
    this.station = station;
    if (this.enabled) this.receiver.tune(station);
    return this.setEnabled(true);
  }

  setVolume(volume) {
    this.volume = volume;
    this.receiver?.setVolume(volume);
  }

  updateWeather({rain, wind}) {
    if (!this.enabled) return;
    const now = this._ctx.currentTime;
    if (now < (this.nextMix || 0)) return;
    this.nextMix = now + .2;
    this.rainGain.gain.setTargetAtTime(.085*rain, now, .2);
    this._windGain.gain.setTargetAtTime(.055+.12*wind, now, .25);
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  setFireState(state) {
    if (!FIRE_AUDIO_PRESETS[state]) return;
    this._fireState = state;
    if (this._ctx && this._hearthGain) {
      try {
        const now = this._ctx.currentTime;
        this._hearthGain.gain.setTargetAtTime(FIRE_AUDIO_PRESETS[state].hearthGain, now, 0.25);
      } catch {
        // Ignore ramp errors
      }
    }
  }

  playFlashlight(on = true) {
    if (!this.enabled || !this._ctx || !this._masterGain) return;
    try {
      const ctx = this._ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(on ? 920 : 680, now);
      osc.frequency.exponentialRampToValueAtTime(on ? 1580 : 420, now + 0.032);

      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      osc.connect(gain);
      gain.connect(this._masterGain);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch {
      // No-op
    }
  }

  playDiceRoll() {
    if (!this.enabled || !this._ctx || !this._masterGain) return;
    try {
      const ctx = this._ctx;
      const offsets = [0, 0.09, 0.2, 0.34, 0.5];
      offsets.forEach((off, idx) => {
        const t = ctx.currentTime + off;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const baseFreq = 260 + (offsets.length - idx) * 45 + Math.random() * 40;
        osc.frequency.setValueAtTime(baseFreq, t);
        osc.frequency.exponentialRampToValueAtTime(110, t + 0.045);

        const vol = 0.085 * Math.pow(0.82, idx);
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

        osc.connect(gain);
        gain.connect(this._masterGain);
        osc.start(t);
        osc.stop(t + 0.06);
      });
    } catch {
      // No-op
    }
  }

  playCrit20() {
    if (!this.enabled || !this._ctx || !this._masterGain) return;
    try {
      const ctx = this._ctx;
      const freqs = [392.0, 493.88, 587.33, 783.99];
      freqs.forEach((freq, i) => {
        const t = ctx.currentTime + i * 0.06;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.065, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);

        osc.connect(gain);
        gain.connect(this._masterGain);
        osc.start(t);
        osc.stop(t + 0.75);
      });
    } catch {
      // No-op
    }
  }

  playDiscovery() {
    if (!this.enabled || !this._ctx || !this._masterGain) return;
    try {
      const ctx = this._ctx;
      const freqs = [523.25, 659.25, 987.77];
      freqs.forEach((freq, i) => {
        const t = ctx.currentTime + i * 0.075;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.05, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);

        osc.connect(gain);
        gain.connect(this._masterGain);
        osc.start(t);
        osc.stop(t + 0.7);
      });
    } catch {
      // No-op
    }
  }

  playFireStoke() {
    if (!this.enabled || !this._ctx || !this._masterGain) return;
    this._playCracklePop(0.14);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (this.enabled) this._playCracklePop(0.1);
      }, 90);
    }
  }

  dispose() {
    this._disposed = true;
    this.receiver?.stop();
    this.enabled = false;
    if (this._crackleTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this._crackleTimer);
      this._crackleTimer = null;
    }
    for (const node of this._nodes) {
      try {
        node.stop();
      } catch {
        // Ignore already stopped nodes
      }
    }
    this._nodes = [];
    if (this._ctx && typeof this._ctx.close === 'function') {
      this._ctx.close().catch(() => {});
    }
    this._ctx = null;
  }
}
