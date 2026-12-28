// A felt hammer excites several strings tuned a few cents apart. The bright
// modes decay first, leaving a quieter, beating pair of string fundamentals.
export function createGrand(ctx, bus) {
  const active = new Map();
  const waves = new Map();
  const hammer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .03), ctx.sampleRate);
  const noise = hammer.getChannelData(0);
  for (let i = 0; i < noise.length; i++) {
    noise[i] = (Math.random() * 2 - 1) * Math.exp(-6 * i / noise.length);
  }
  const soundboard = ctx.createGain();
  soundboard.connect(bus);
  for (const [seconds, side] of [[.037, -.7], [.061, .7]]) {
    const delay = ctx.createDelay(.1);
    const reflection = ctx.createGain();
    const pan = ctx.createStereoPanner();
    delay.delayTime.value = seconds;
    reflection.gain.value = .095;
    pan.pan.value = side;
    soundboard.connect(delay).connect(reflection).connect(pan).connect(bus);
  }

  function wave(register, bright) {
    const id = register * 2 + Number(bright);
    if (!waves.has(id)) {
      const harmonics = new Float32Array(24);
      for (let n = 1; n < harmonics.length; n++) {
        // Strike about one seventh of the way along the string. A shorter
        // treble string has fewer strong upper harmonics than a bass string.
        const rolloff = bright ? .085 : .48;
        harmonics[n] = Math.sin(n * Math.PI / 7) * Math.exp(-(n-1)*rolloff*(register+1)/5)
          / (bright ? Math.sqrt(n) : n);
      }
      waves.set(id, ctx.createPeriodicWave(new Float32Array(24), harmonics));
    }
    return waves.get(id);
  }

  return (pitch, time, velocity = .76) => {
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    const register = Math.floor(pitch / 12) - 1;
    const duration = Math.min(7, 4.2 * 2 ** ((60 - pitch) / 31));
    active.get(pitch)?.(time);
    // Bound the number of ringing strings during a long pedal-down slide.
    if (active.size >= 24) active.values().next().value(time);
    const damper = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = (pitch - 60) / 135;
    damper.connect(pan).connect(soundboard);
    const sources = [];
    function release(at = ctx.currentTime) {
      if (active.get(pitch) !== release) return;
      active.delete(pitch);
      const start = Math.max(at, time + .036);
      damper.gain.setTargetAtTime(0, start, .035);
      for (const [osc, end] of sources) if (end > start + .2) osc.stop(start + .2);
    }
    active.set(pitch, release);
    function string(cents, level, length, bright) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.setPeriodicWave(wave(register, bright));
      osc.frequency.value = hz;
      osc.detune.value = cents;
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(level * velocity, time + (bright ? .002 : .006));
      gain.gain.exponentialRampToValueAtTime(.00001, time + length);
      osc.connect(gain).connect(damper);
      osc.start(time);
      osc.stop(time + length);
      sources.push([osc, time + length]);
      return osc;
    }
    const main = string(0, .087, duration, false);
    main.onended = () => {
      if (active.get(pitch) === release) active.delete(pitch);
    };
    string(-2.2, .049, duration * .83, false);
    string(3.4, .063 * velocity, duration * .24, true);
    const knock = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    knock.buffer = hammer;
    filter.frequency.value = 650 + hz * 1.4;
    gain.gain.value = .028 * velocity * velocity;
    knock.connect(filter).connect(gain).connect(damper);
    knock.start(time);
    return release;
  };
}
