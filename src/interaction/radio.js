import { createGuitar, eighth } from './gutsTheme.js';

// A slow eight-bar sequence. Schedule against the audio clock so rendering
// a frame late never changes the tempo. No stream or external music assets.
const chords = [
  [38, 50, 57, 61, 65, 69], [35, 50, 54, 57, 62, 66],
  [31, 47, 54, 57, 62, 67], [33, 49, 52, 59, 62, 64],
  [35, 47, 54, 62, 66, 69], [30, 45, 52, 57, 61, 66],
  [31, 47, 54, 59, 62, 69], [33, 45, 52, 57, 62, 64],
];

export class Receiver {
  constructor(ctx, master) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.connect(master);
    this.output.gain.value = .45;
  }

  setVolume(volume) {
    this.output.gain.setTargetAtTime(volume, this.ctx.currentTime, .04);
  }

  tune(station) {
    this.stop();
    if (station === 'camp') return;
    const ctx = this.ctx;
    const bus = this.bus = ctx.createGain();
    bus.connect(this.output);
    const drift = station === 'drift';
    const guitar = station === 'guts' ? createGuitar(ctx, bus) : null;
    const step = guitar ? eighth : drift ? .92 : .56;
    let next = ctx.currentTime + .05;
    let beat = 0;
    const note = (pitch, level, duration, attack) => {
      const osc = ctx.createOscillator(), env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 440 * 2 ** ((pitch - 69)/12);
      env.gain.setValueAtTime(.0001, next);
      env.gain.linearRampToValueAtTime(level, next + attack);
      env.gain.exponentialRampToValueAtTime(.0001, next + duration);
      osc.connect(env).connect(bus);
      osc.start(next);
      osc.stop(next + duration + .05);
    };
    const play = guitar ?? ((beat) => {
      const chord = chords[Math.floor(beat/8) % chords.length];
      const i = beat%8;
      if (drift) {
        if (i === 0) for (const p of chord.slice(0,4)) note(p, .062, 11, 2.7);
        if (i === 3 || i === 6) note(chord[i === 3 ? 4 : 5]+12, .03, 5, .7);
      } else {
        const tone = chord[[0, 2, 3, 4, 1, 3, 5, 2][i]];
        note(tone, i%4 ? .115 : .16, 3.3, .018);
        note(tone+12.02, .026, 1.35, .012);
        if (beat%16 === 10) note(chord[5]+12, .038, 3.6, .07);
      }
    });
    const queue = () => {
      next = Math.max(next, ctx.currentTime);
      while (next < ctx.currentTime + .9) {
        play(beat, next);
        next += step;
        beat++;
      }
    };
    queue();
    this.timer = setInterval(queue, 400);
  }

  stop() {
    clearInterval(this.timer);
    if (!this.bus) return;
    const old = this.bus;
    old.gain.setTargetAtTime(.0001, this.ctx.currentTime, .07);
    setTimeout(() => old.disconnect(), 550);
    this.bus = null;
  }
}
