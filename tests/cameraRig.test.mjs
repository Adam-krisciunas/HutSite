import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { CameraRig } from '../src/interaction/CameraRig.js';

test('wheel zoom keeps the viewpoint and sightline fixed in every direction', () => {
  const camera = new PerspectiveCamera(52, 16/9);
  const rig = new CameraRig(camera);
  const eye = camera.position.clone();
  for (const [yaw, pitch] of [[0, -14], [90, 0], [180, 35], [270, 72]]) {
    rig.setCameraAngles(yaw, pitch);
    const direction = camera.getWorldDirection(new Vector3());
    // Near and distant points on the same ray must stay aligned on screen.
    const ray = new Vector3(.2, .1, -1).applyQuaternion(camera.quaternion);
    const near = eye.clone().addScaledVector(ray, 2);
    const far = eye.clone().addScaledVector(ray, 12);
    const originalX = near.clone().project(camera).x;
    for (const delta of [-350, 350]) {
      for (let i=0; i<12; i++) rig.zoomBy(delta);
      for (let i=0; i<30; i++) {
        rig.update(.05);
        assert.deepEqual(camera.position, eye);
        assert.ok(camera.getWorldDirection(new Vector3()).distanceTo(direction) < 1e-10);
        const a = near.clone().project(camera), b = far.clone().project(camera);
        assert.ok(Math.hypot(a.x-b.x, a.y-b.y) < 1e-10);
      }
      assert.equal(rig.getState().fov, delta < 0 ? 34 : 56);
      assert.equal(near.clone().project(camera).x > originalX, delta < 0);
    }
    rig.resetCamera(true);
  }
});

test('zoom resets at home and a deliberate prop close-up still moves the camera', () => {
  const camera = new PerspectiveCamera(52, 16/9);
  const rig = new CameraRig(camera);
  const home = rig.getState();
  const settle = () => { for (let i=0; i<30; i++) rig.update(.05); };
  rig.zoomBy(-240);
  settle();
  rig.resetCamera();
  settle();
  assert.deepEqual(rig.getState(), home);

  const preset = {position:[1, 2, 3], target:[1, 1, 0]};
  rig.focusPreset(preset, 'map');
  settle();
  rig.zoomBy(-240);
  settle();
  assert.deepEqual(camera.position.toArray(), preset.position);
  assert.ok(camera.fov < home.fov);
  rig.resetCamera();
  settle();
  assert.deepEqual(rig.getState(), home);
});
