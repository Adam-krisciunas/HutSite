import { createGrand } from './grandPiano.js';
import { createStrings } from './acoustic.js';

// Each partial is [frequency ratio, peak level, decay in seconds].
// The short, bright partials give way to a softer fundamental.
export const voices = {
  guitar: { label: 'Acoustic guitar', shift: 0 },
  grand: { label: 'Grand piano', shift: 0 },
  piano: { label: 'Electric piano', shift: 0, attack: .009,
    partials: [[1,.067,2.9], [1.004,.028,2.6], [2,.027,1.3], [7.01,.018,.31]] },
  marimba: { label: 'Marimba', shift: 0, attack: .002,
    partials: [[1,.118,1.05], [3.99,.047,.22], [10.1,.018,.064]] },
  bass: { label: 'Plucked bass', shift: -12, attack: .005,
    partials: [[1,.087,1.9], [2,.052,1.15], [3,.023,.72], [5,.017,.19]] },
  box: { label: 'Music box', shift: 12, attack: .002,
    partials: [[1,.064,2.4], [2.006,.026,1.25], [5.43,.016,.45], [8.94,.012,.08]] },
};

// Read the selection at each scheduled note so a change keeps the beat.
// Older scores and the Guitar tab use acoustic strings.
export function createPlayer(ctx, bus, score) {
  let strings, grand;
  const rows = new Map();
  return (pitch, time = ctx.currentTime, row = pitch, velocity) => {
    const voice = voices[score?.voice] ?? voices.guitar;
    const last = rows.get(row);
    if (last && last.end > time) {
      last.out.gain.setTargetAtTime(0, time, .006);
      for (const {osc, end} of last.tones) if (end > time + .035) osc.stop(time + .035);
    }
    rows.delete(row);
    if (voice === voices.grand) {
      grand ??= createGrand(ctx, bus);
      return grand(pitch, time, velocity);
    }
    if (!voice.partials) {
      strings ??= createStrings(ctx, bus);
      return strings(pitch, time, row);
    }

    const hz = 440 * 2 ** ((pitch + voice.shift - 69) / 12);
    const out = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = (row - 2.5) * .08;
    out.connect(pan).connect(bus);
    const tones = [];
    for (const [ratio, level, duration] of voice.partials) {
      if (hz * ratio >= ctx.sampleRate / 2) continue;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      const end = time + duration;
      osc.frequency.value = hz * ratio;
      env.gain.setValueAtTime(0, time);
      env.gain.linearRampToValueAtTime(level, time + voice.attack);
      env.gain.exponentialRampToValueAtTime(.00001, end);
      osc.connect(env).connect(out);
      osc.start(time);
      osc.stop(end);
      tones.push({osc, end});
    }
    rows.set(row, {out, tones, end: time + voice.partials[0][2]});
  };
}
