import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyBar, starter, validScore, playColumn, startLoop, encodeWav }
  from '../src/interaction/guitarScore.js';

test('saved patterns have complete, independent columns and playable frets', () => {
  const score = starter();
  assert.ok(validScore(score));
  const bar = emptyBar();
  bar[0][2] = 12;
  assert.equal(bar[1][2], null);
  assert.ok(validScore({ bpm: 160, bars: [bar] }));
  for (const invalid of [null, {}, { ...score, bpm: 0 }, { ...score, bars: [] },
    { ...score, bars: [bar.slice(1)] }, { ...score, bars: Array(5).fill(bar) }]) {
    assert.equal(validScore(invalid), false);
  }
  for (const bad of [-1, 13, '2', 2.5, false]) {
    bar[0][2] = bad;
    assert.equal(validScore({ bpm: 84, bars: [bar] }), false);
  }
});

test('old patterns and all Studio instruments load, unknown selections are rejected', () => {
  const score = starter();
  assert.ok(validScore(score));
  for (const voice of ['guitar', 'grand', 'piano', 'marimba', 'bass', 'box']) {
    assert.ok(validScore({...score, voice}));
  }
  for (const voice of ['other', 'constructor', '__proto__', null, ['box']]) {
    assert.equal(validScore({...score, voice}), false);
  }
});

test('a chord sounds open and fretted strings together, skipping rests', () => {
  const notes = [];
  playColumn([0, 2, null, null, 1, 12], 1.25, (...note) => notes.push(note));
  assert.deepEqual(notes, [[40, 1.25, 0], [47, 1.25, 1], [60, 1.25, 4], [76, 1.25, 5]]);
});

test('the loop schedules ahead of the cursor, follows live edits and wraps after the last bar', t => {
  let tick;
  t.mock.method(globalThis, 'setInterval', fn => { tick = fn; return 42; });
  const clear = t.mock.method(globalThis, 'clearInterval', () => {});
  const notes = [], cursor = [];
  const score = { bpm: 120, bars: [emptyBar(), emptyBar()] };
  score.bars[0][0][0] = 0;
  const instrument = { now: 0, play: (...note) => notes.push(note) };
  const stop = startLoop(instrument, score, (...step) => cursor.push(step));
  assert.deepEqual(cursor, []);
  assert.deepEqual(notes, [[40, .05, 0]]);
  score.bars[1][0][1] = 2;
  for (let i = 1; i <= 164; i++) {
    instrument.now = i / 40;
    tick();
  }
  assert.deepEqual(cursor[8], [1, 0]);
  assert.deepEqual(cursor[16], [0, 0]);
  assert.deepEqual(notes, [[40, .05, 0], [47, 2.05, 1], [40, 4.05, 0]]);
  stop();
  assert.deepEqual(clear.mock.calls[0].arguments, [42]);
});

test('WAV skips the warm-up and interleaves normalized stereo PCM', async () => {
  const wav = await encodeWav({
    length: 3, sampleRate: 44100,
    getChannelData: ch => Float32Array.from(ch ? [1, -.25, 0] : [1, .5, .25]),
  }, 1).arrayBuffer();
  const data = Buffer.from(wav);
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WAVE');
  assert.equal(data.readUInt32LE(4), data.length - 8);
  assert.equal(data.readUInt16LE(22), 2);
  assert.equal(data.readUInt32LE(24), 44100);
  assert.equal(data.readUInt32LE(40), 8);
  assert.deepEqual([44, 46, 48, 50].map(i => data.readInt16LE(i)), [31000, -15500, 15500, 0]);
});
