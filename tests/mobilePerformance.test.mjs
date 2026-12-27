import test from 'node:test';
import assert from 'node:assert/strict';
import { SceneManager } from '../src/scene/SceneManager.js';

test('phone auto quality paces idle frames, wakes on input and scales after sustained slow frames', t => {
  let loop, frames = 0, ratio = 1;
  globalThis.requestAnimationFrame = fn => { loop = fn; return 1; };
  globalThis.window = {
    devicePixelRatio: 3, innerWidth: 390, innerHeight: 844,
    matchMedia: () => ({matches:true}), addEventListener() {}, removeEventListener() {},
  };
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.window;
  });
  const manager = new SceneManager(null);
  manager.webglAvailable = true;
  manager.renderer = {
    getPixelRatio: () => ratio, setPixelRatio: value => { ratio = value; },
    getSize: v => v.set(390,844),
    info: {render: {calls: 1, triangles: 1}},
    shadowMap: {enabled:false}, render() { frames++; },
  };
  manager.setQuality('auto');
  assert.equal(ratio, 1.25);
  assert.equal(manager.renderer.shadowMap.enabled, false);
  manager.start(() => {});
  let clock = manager._lastFrameMs;
  const advance = (count, hz) => {
    const start = frames;
    for (let i=0; i<count; i++) loop(clock += 1000/hz);
    return frames - start;
  };
  assert.equal(advance(120,120), 60);
  advance(120,120);
  assert.equal(advance(120,120), 30);
  manager._lastActivityMs = clock;
  assert.equal(advance(1,120), 1);
  advance(8,15);
  assert.equal(ratio, 1.25);
  advance(60,15);
  assert.equal(ratio, .8);
  manager.setQuality('high');
  assert.equal(ratio, 2);
  assert.equal(manager.renderer.shadowMap.enabled, true);
  manager.setQuality('eco');
  assert.equal(advance(120,120), 30);
  manager.stop();
});
