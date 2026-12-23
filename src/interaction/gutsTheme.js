import { createPlucker } from './acoustic.js';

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

export function createGuitar(ctx, bus) {
  const pluck = createPlucker(ctx, bus);
  return (beat, time) => {
    const { bars, lead = [], octave = 0 } = score[Math.floor(beat / 32) % score.length];
    const bar = bars[Math.floor(beat / 8) % 4];
    const pitch = picking[bar][beat % 8];
    if (pitch) pluck(time, pitch, (pitch < 50 ? 8 : 5) * eighth, octave ? .069 : .10);
    for (const [offset, note, length, from] of lead) {
      if (Math.floor(offset) !== beat % 32) continue;
      pluck(time + .012 + (offset % 1) * eighth, note + octave, length * eighth,
        octave ? .105 : .135, from && from + octave);
    }
  };
}
