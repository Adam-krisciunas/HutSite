// Guts' Theme by Susumu Hirasawa. A two-part arrangement for the camp
// synthesizer, inspired by Max Backman's guitar cover. No recorded samples.
export const eighth = 60 / 70 / 2;

// Each slot lasts an eighth note. Zero lets the previous notes ring.
// MIDI note 40 is the open low E, 47 is B, 59 is the next B, 61 is C#.
const picking = [
  [40, 47, 59, 61, 0,  0,  0, 0],
  [40, 47, 59, 61, 0,  0, 56, 0],
  [40, 47, 59, 63, 0,  0, 59, 0],
  [40, 47, 59, 61, 0, 52, 56, 0],
];

// The second guitar answers the bass. Each entry gives the eighth-note
// offset within a phrase, pitch, length in eighths and optional slide from.
const answer = [
  [2,71,1], [3,73,4], [10,71,1], [11,73,3], [14,68,2],
  [18,71,1], [19,75,2.5], [21,73,1], [22,71,1.8], [24,68,4], [30,68,2],
];
const rise = [
  [0,66,.56], [.5,68,.55], [1,71,.62], [1.5,73,.54], [2,75,.64,73],
  [2.5,78,.64,75], [3,75,4], [8,68,2.2], [10,64,3,68], [14,68,2],
  [16,75,2.5,73], [18.5,76,.5], [19,78,.58], [19.5,76,.5],
  [20,75,.54], [20.5,76,.5], [21,75,.56], [21.5,73,.5], [22,71,4],
  [26,68,1.5], [27.5,64,3,68],
];
const refrain = [
  [0,66,1.5], [1.5,68,.54], [2,66,.5], [2.5,64,.5], [3,66,.56],
  [3.5,71,.5], [4,66,2.8,71], [7,71,1], [8,66,1.5,71],
  [9.5,63,1.4,61], [11,63,1], [12,61,1.4], [13.5,59,.54], [14,61,1.5], [15.5,59,1.6],
];

// Each row is four bars. The second pass through the refrain goes up
// an octave, then the last few bars leave space for the loop to restart.
const score = [
  { bars: [0,1,0,1] },
  { bars: [0,1,2,3], lead: answer },
  { bars: [0,1,2,3], lead: rise },
  { bars: [0,1,0,1], lead: [[3,73,3], [7,71,1.5], [11,68,3], [19,66,3], [23,68,4]] },
  { bars: [0,1,2,3], lead: answer },
  { bars: [0,1,2,3], lead: [...refrain, ...refrain.map(([t,...notes]) => [t+16,...notes])] },
  { bars: [0,1,2,3], lead: refrain, octave: 12 },
  { bars: [0,1,0,1], lead: [[2,71,1], [3,73,5], [10,71,1], [11,73,3], [14,68,3], [18,64,6]] },
];

// Karplus–Strong synthesis. Start with one period of a displaced string.
// Each round trip loses energy, with the brightest harmonics fading first.
function makeString(ctx, pitch) {
  const rate = 24000;
  const hz = 440 * 2 ** ((pitch - 69) / 12);
  const period = Math.round(rate / hz);
  const buffer = ctx.createBuffer(1, rate * 4, rate);
  const data = buffer.getChannelData(0);
  const pick = pitch < 55 ? .155 : .13;
  for (let n = 0; n < period; n++) {
    const x = n / period;
    const displacement = 2 * Math.min(x / pick, (1-x) / (1-pick)) - 1;
    // The pick releases the string with a short, brighter velocity pulse.
    const velocity = (x < pick ? 1 : 0) - pick;
    data[n] = .74 * displacement + 1.03 * velocity;
  }
  // A symmetric filter keeps the period exact. Compensate the remaining
  // fractional sample with playbackRate when playing this pitch.
  const loss = Math.exp(-1.08 / hz);
  for (let n = period; n < data.length; n++) {
    const i = n - period;
    data[n] = loss * (.932 * data[i] + .034 * (data[i+1] + data[i ? i-1 : period-1]));
  }
  return { buffer, rate: hz * period / rate };
}

export function createGuitar(ctx, bus) {
  const strings = new Map();
  const body = ctx.createBiquadFilter();
  body.type = 'highpass';
  body.frequency.value = 138;
  body.connect(bus);
  // A short stereo room tail generated once per tuning.
  const room = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 1.6), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const samples = impulse.getChannelData(ch);
    for (let i = 0; i < samples.length; i++)
      samples[i] = (2 * Math.random() - 1) * (1 - i / samples.length) ** 3;
  }
  room.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = .28;
  body.connect(room).connect(wet).connect(bus);
  // Two quiet reflections with different arrival times give the lead width.
  for (const [pan, seconds, level] of [[-.62, .16, .14], [.64, .32, .09]]) {
    const delay = ctx.createDelay();
    const echo = ctx.createGain();
    const stereo = ctx.createStereoPanner();
    delay.delayTime.value = seconds;
    echo.gain.value = level;
    stereo.pan.value = pan;
    body.connect(delay).connect(echo).connect(stereo).connect(bus);
  }

  function pluck(time, pitch, length, level, slide) {
    if (!strings.has(pitch)) strings.set(pitch, makeString(ctx, pitch));
    const { buffer, rate } = strings.get(pitch);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    if (slide) {
      source.detune.setValueAtTime((slide - pitch) * 100, time);
      source.detune.linearRampToValueAtTime(0, time + .09);
    }
    const env = ctx.createGain();
    const end = time + length * eighth;
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(level, time + .003);
    env.gain.setValueAtTime(level, end - .06);
    env.gain.linearRampToValueAtTime(0, end);
    source.connect(env).connect(body);
    source.start(time);
    source.stop(end);
  }

  return (beat, time) => {
    const { bars, lead = [], octave = 0 } = score[Math.floor(beat / 32) % score.length];
    const bar = bars[Math.floor(beat / 8) % 4];
    const pitch = picking[bar][beat % 8];
    if (pitch) pluck(time, pitch, pitch < 50 ? 8 : 5, octave ? .069 : .10);
    for (const [offset, note, length, from] of lead) {
      if (Math.floor(offset) !== beat % 32) continue;
      pluck(time + .012 + (offset % 1) * eighth, note + octave, length,
        octave ? .105 : .135, from && from + octave);
    }
  };
}
