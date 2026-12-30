import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CameraRig } from '../src/interaction/CameraRig.js';
import { SceneManager } from '../src/scene/SceneManager.js';
import { bearing } from '../src/ui/campPrint.js';

test('postcard bearings agree across the north wrap', () => {
  assert.equal(bearing(-9.6), '350° N');
  assert.equal(bearing(359.9), '000° N');
  assert.equal(bearing(405), '045° NE');
  assert.equal(bearing(224.83), '225° SW');
});

test('the 3× lens keeps the zenith visible, preserves position and resets on a portrait screen', () => {
  const scene = new SceneManager(null);
  const rig = new CameraRig(scene.camera);
  const { camera } = scene;
  const eye = camera.position.clone();
  rig.setCameraAngles(146, 90);
  scene.setLens(3);
  assert.ok(Math.abs(eye.clone().add(new Vector3(0, 1, 0)).project(camera).y) < 1);
  scene.canvas = { clientWidth: 390, clientHeight: 844 };
  scene.resize();
  const magnified = camera.zoom;
  scene.setLens(1);
  assert.equal(camera.zoom, .56);
  assert.equal(camera.zoom * 3, magnified);
  assert.deepEqual(camera.position, eye);
});

test('a photo uses a capped temporary buffer, then restores live resolution even on failure', t => {
  const manager = new SceneManager(null);
  let draws = 0;
  const canvas = manager.canvas = { width:7680, height:4320 };
  const renderer = manager.renderer = {
    getSize: v => v.set(3840, 2160),
    getPixelRatio: () => 2,
    getContext: () => ({ isContextLost: () => false }),
    setDrawingBufferSize(w,h,dpr) {
      canvas.width = Math.floor(w*dpr);
      canvas.height = Math.floor(h*dpr);
    },
    render() { draws++; },
  };
  globalThis.document = { createElement: () => ({
    getContext: () => ({ drawImage: source => assert.equal(source, canvas) }),
  }) };
  t.after(() => { delete globalThis.document; });
  const full = manager.captureScene();
  assert.ok(full.width <= 1920 && full.width * full.height <= 1920000);
  assert.ok(Math.abs(full.width/full.height - 16/9) < .002);
  assert.equal(canvas.width, 7680);
  manager.isSoftwareRenderer = true;
  assert.equal(manager.captureScene().width, 1280);
  assert.equal(draws, 2);
  renderer.render = () => { throw new Error('Render interrupted'); };
  assert.throws(() => manager.captureScene(), /interrupted/);
  assert.deepEqual(canvas, { width:7680, height:4320 });
  manager._contextLost = true;
  assert.throws(() => manager.captureScene(), /unavailable/);
});
