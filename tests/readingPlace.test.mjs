import assert from 'node:assert/strict';
import test from 'node:test';
import { capturePlace, readPlace, restorePlace, resumeLabel } from '../src/ui/panels/readingPlace.js';

test('bookmarks track the same part of a paragraph across different screen sizes', () => {
  const place = capturePlace(350, 1000, [120, 300, 500, 1000]);
  assert.equal(restorePlace(place, 1000, [120, 300, 500, 1000]), 350);
  assert.equal(restorePlace(place, 800, [100, 200, 600, 900]), 300);
  assert.equal(restorePlace(place, 800, [100]), 280, 'removed paragraph falls back to scroll ratio');
  assert.equal(restorePlace(place, 120, [100, 200, 600, 900]), 120);
});

test('beginning, end and short pages stay in bounds after reflow', () => {
  for (const [y, length, expected] of [[-9, 100, 0], [100, 100, 150], [105, 100, 150], [0, 0, 0]]) {
    const place = capturePlace(y, length, [0, 120, 200]);
    assert.equal(restorePlace(place, 150, [40, 200, 360]), expected);
  }
});

test('malformed or unavailable bookmark storage leaves the journal usable', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let value;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem() {
      if (value === undefined) throw new Error('Storage blocked');
      return value;
    },
  }});
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  for (value of [undefined, null, '{', 'null', '{"ratio":2,"part":0,"block":1}',
    '{"ratio":0.25,"part":0,"block":"0"}', '{"ratio":0.25,"part":1.1,"block":0}']) {
    assert.equal(readPlace('entry'), null);
    assert.equal(resumeLabel('entry'), '');
  }
  value = JSON.stringify(capturePlace(375, 1000, [100, 300, 600]));
  assert.match(resumeLabel('entry'), /Resume · 38%/);
});
