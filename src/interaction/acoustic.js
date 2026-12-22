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

export function createPlucker(ctx, bus) {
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

  return function pluck(time, pitch, duration, level, slide) {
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
    const end = time + duration;
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(level, time + .003);
    env.gain.setValueAtTime(level, end - .06);
    env.gain.linearRampToValueAtTime(0, end);
    source.connect(env).connect(body);
    source.start(time);
    source.stop(end);
    return { source, gain: env.gain };
  };
}

// Stop a ringing string when it is picked again, even at a different fret.
// Both the live instrument and offline export use this same articulation.
export function createStrings(ctx, bus) {
  const pluck = createPlucker(ctx, bus);
  const voices = new Map();
  return (pitch, time = ctx.currentTime, string = pitch) => {
    const previous = voices.get(string);
    if (previous) {
      previous.gain.cancelScheduledValues(time);
      previous.gain.setTargetAtTime(0, time, .009);
      previous.source.stop(time + .05);
    }
    voices.set(string, pluck(time, pitch, 2.7, .135));
  };
}
