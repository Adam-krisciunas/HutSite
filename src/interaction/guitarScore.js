import { createPlayer, voices } from './studioVoices.js';

const pitches = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const noteName = pitch => pitches[pitch % 12] + (Math.floor(pitch / 12) - 1);

export const tuning = [40, 45, 50, 55, 59, 64];
export const steps = 8;
export const maxBars = 4;
export const maxFret = 12;
export const secondsPerStep = bpm => 30 / bpm;

// Store by time, then string. Zero is a sounding open string, null a rest.
export function emptyBar() {
  return Array.from({length: steps}, () => tuning.map(() => null));
}

export function starter() {
  const bar = emptyBar();
  bar[0][0] = 0;
  bar[0][3] = 0;
  bar[1][2] = 2;
  bar[2][4] = 0;
  bar[3][3] = 0;
  bar[4][1] = 2;
  bar[4][5] = 3;
  bar[6][5] = 2;
  bar[7][4] = 0;
  return { bpm: 84, bars: [bar] };
}

export function validScore(score) {
  const { bpm, bars } = score ?? {};
  return (score?.voice === undefined || (typeof score.voice === 'string' && Object.hasOwn(voices, score.voice))) &&
    Number.isInteger(bpm) && bpm >= 50 && bpm <= 160 &&
    Array.isArray(bars) && bars.length > 0 && bars.length <= maxBars &&
    bars.every(bar => Array.isArray(bar) && bar.length === steps &&
      bar.every(column => Array.isArray(column) && column.length === tuning.length &&
        column.every(f => f === null || (Number.isInteger(f) && f >= 0 && f <= maxFret))));
}

export function playColumn(column, time, pick) {
  column.forEach((fret, string) => {
    if (fret !== null) pick(tuning[string] + fret, time, string);
  });
}

// Schedule a little ahead of the speakers, independent of the 3D frame rate.
// Keep each unplayed step's timestamp for the visual cursor.
export function startLoop(instrument, score, onStep) {
  let next = instrument.now + .05;
  let index = 0;
  const pending = [];
  function tick() {
    const now = instrument.now;
    next = Math.max(next, now);
    while (next <= now + .12) {
      const bar = Math.floor(index / steps);
      const step = index % steps;
      playColumn(score.bars[bar][step], next, instrument.play);
      pending.push({ bar, step, time: next });
      index = (index + 1) % (score.bars.length * steps);
      next += secondsPerStep(score.bpm);
    }
    while (pending.length && pending[0].time <= now) {
      const { bar, step } = pending.shift();
      onStep(bar, step);
    }
  }
  tick();
  const timer = setInterval(tick, 25);
  return () => clearInterval(timer);
}

// Render enough preceding notes to carry string decay and room reflections
// across the loop boundary. Save only the final, beat-aligned pass.
export async function renderTake(score) {
  const rate = 44100;
  const interval = secondsPerStep(score.bpm);
  const columns = score.bars.flat();
  const frames = Math.round(columns.length * interval * rate);
  const lead = (score.voice === 'grand' ? 7.1 : 5) * rate;
  const ctx = new OfflineAudioContext(2, lead + frames, rate);
  const pick = createPlayer(ctx, ctx.destination, score);
  for (let i = -Math.floor(lead * columns.length / frames); i < columns.length; i++) {
    const index = ((i % columns.length) + columns.length) % columns.length;
    const frame = lead + Math.round(i * frames / columns.length);
    playColumn(columns[index], frame / rate, pick);
  }
  return encodeWav(await ctx.startRendering(), lead);
}

export function encodeWav(buffer, start = 0) {
  const frames = buffer.length - start;
  const bytes = frames * 4; // stereo, 16-bit PCM
  const data = new DataView(new ArrayBuffer(44 + bytes));
  function label(at, value) {
    for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i));
  }
  label(0, 'RIFF');
  data.setUint32(4, 36 + bytes, true);
  label(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 2, true);
  data.setUint32(24, buffer.sampleRate, true);
  data.setUint32(28, buffer.sampleRate * 4, true);
  data.setUint16(32, 4, true);
  data.setUint16(34, 16, true);
  label(36, 'data');
  data.setUint32(40, bytes, true);
  const left = buffer.getChannelData(0).subarray(start);
  const right = buffer.getChannelData(1).subarray(start);
  let peak = .001;
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const scale = 31000 / peak;
  for (let i = 0; i < frames; i++) {
    data.setInt16(44 + i * 4, Math.round(left[i] * scale), true);
    data.setInt16(46 + i * 4, Math.round(right[i] * scale), true);
  }
  return new Blob([data.buffer], {type: 'audio/wav'});
}
