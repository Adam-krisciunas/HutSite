import * as THREE from 'three';

const MIN_PITCH_DEG = -14;
const MAX_PITCH_DEG = 72;

const DEFAULT_FOV = 52;
const MIN_FOV = 34;
const MAX_FOV = 56;

const MIN_ZOOM_OFFSET = -2.1;
const MAX_ZOOM_OFFSET = 2.0;

const HOME_POS = new THREE.Vector3(0, 2.25, 6.75);
const HOME_PITCH_DEG = -6.2;
const LOOK_DISTANCE = 6.9;

const PARALLAX_MAX_YAW_DEG = 2.0;
const PARALLAX_MAX_PITCH_DEG = 1.1;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function normalizeYawDeg(deg) {
  const wrapped = ((deg % 360) + 360) % 360;
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

function shortestYawDelta(fromDeg, toDeg) {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

function isReducedMotionPreferred() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Compute compass-bearing unit direction vector from yawDeg & pitchDeg.
 * Convention (matches M3 sky.js & easterEggs.js):
 *   yawDeg = 0° -> North (-Z), +90° -> East (+X), 180° -> South (+Z), 270° -> West (-X)
 *   pitchDeg = +up, -down
 */
export function anglesToDirection(yawDeg, pitchDeg, out = new THREE.Vector3()) {
  const yawRad = THREE.MathUtils.degToRad(yawDeg);
  const pitchRad = THREE.MathUtils.degToRad(pitchDeg);
  const cosPitch = Math.cos(pitchRad);
  return out.set(
    cosPitch * Math.sin(yawRad),
    Math.sin(pitchRad),
    -cosPitch * Math.cos(yawRad)
  ).normalize();
}

/**
 * Compute compass-bearing yawDeg (0..360) and pitchDeg (-90..+90) from a world delta vector.
 */
export function vectorToAngles(fromPos, toTarget) {
  const dx = toTarget.x - fromPos.x;
  const dy = toTarget.y - fromPos.y;
  const dz = toTarget.z - fromPos.z;
  const horiz = Math.hypot(dx, dz);
  const yawDeg = horiz > 1e-6 ? normalizeYawDeg(THREE.MathUtils.radToDeg(Math.atan2(dx, -dz))) : 0;
  const pitchDeg = THREE.MathUtils.radToDeg(Math.atan2(dy, Math.max(1e-6, horiz)));
  return { yawDeg, pitchDeg };
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'free'; // 'free' | 'transitioning' | 'focused'
    this.focusedPropId = null;

    this._homePos = HOME_POS.clone();
    this._currentPos = HOME_POS.clone();
    this._currentTarget = new THREE.Vector3();

    this._yawDeg = this.homeYaw;
    this._pitchDeg = HOME_PITCH_DEG;
    this._targetYawDeg = this.homeYaw;
    this._targetPitchDeg = HOME_PITCH_DEG;

    this._fov = DEFAULT_FOV;
    this._targetFov = DEFAULT_FOV;
    this._zoomOffset = 0;
    this._targetZoomOffset = 0;

    this._idleNdcX = 0;
    this._idleNdcY = 0;
    this._parallaxYaw = 0;
    this._parallaxPitch = 0;
    this._parallaxSuspended = false;

    this._tween = null;

    this._tmpDir = new THREE.Vector3();
    this._tmpLook = new THREE.Vector3();
    this._tmpDesiredPos = new THREE.Vector3();

    this._applyFreeCameraImmediate();
  }

  get yaw() { return this._yawDeg; }

  // Include the tent to the left of the fire on portrait screens.
  get homeYaw() {
    return this.camera.aspect < 0.85 ? 350 : 0;
  }

  _computeFreePos(zoomOffset, out) {
    return out.set(
      this._homePos.x,
      this._homePos.y + zoomOffset * 0.16,
      this._homePos.z + zoomOffset
    );
  }

  _applyFreeCameraImmediate() {
    this._computeFreePos(this._zoomOffset, this._currentPos);
    anglesToDirection(this._yawDeg, this._pitchDeg, this._tmpDir);
    this._currentTarget.copy(this._currentPos).addScaledVector(this._tmpDir, LOOK_DISTANCE);

    this.camera.position.copy(this._currentPos);
    if (Math.abs(this.camera.fov - this._fov) > 0.001) {
      this.camera.fov = this._fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this._currentTarget);
    this.camera.updateMatrixWorld(true);
  }

  setParallaxSuspended(suspended) {
    this._parallaxSuspended = Boolean(suspended);
  }

  setIdlePointer(ndcX, ndcY) {
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return;
    this._idleNdcX = clamp(ndcX, -1, 1);
    this._idleNdcY = clamp(ndcY, -1, 1);
  }

  panBy(dYawDeg, dPitchDeg) {
    if (!Number.isFinite(dYawDeg) || !Number.isFinite(dPitchDeg)) return;

    if (this.mode !== 'free') {
      // Cancel focus/transition smoothly and resume free look from current orientation
      this._tween = null;
      this.mode = 'free';
      this.focusedPropId = null;
      this._targetYawDeg = this._yawDeg;
      this._targetPitchDeg = clamp(this._pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
    }

    this._targetYawDeg = normalizeYawDeg(this._targetYawDeg + dYawDeg);
    this._targetPitchDeg = clamp(this._targetPitchDeg + dPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
  }

  zoomBy(delta) {
    if (!Number.isFinite(delta)) return;
    const dollyStep = clamp(delta * 0.0022, -0.55, 0.55);
    this._targetZoomOffset = clamp(
      this._targetZoomOffset + dollyStep,
      MIN_ZOOM_OFFSET,
      MAX_ZOOM_OFFSET
    );
    const fovStep = clamp(delta * 0.015, -3.0, 3.0);
    this._targetFov = clamp(this._targetFov + fovStep, MIN_FOV, MAX_FOV);
  }

  setCameraAngles(yawDeg, pitchDeg) {
    const rawYaw = Number(yawDeg);
    const rawPitch = Number(pitchDeg);
    if (!Number.isFinite(rawYaw) || !Number.isFinite(rawPitch)) {
      return this.getState();
    }

    const safeYaw = normalizeYawDeg(rawYaw);
    const safePitch = clamp(rawPitch, MIN_PITCH_DEG, MAX_PITCH_DEG);

    this._tween = null;
    this.mode = 'free';
    this.focusedPropId = null;
    this._yawDeg = safeYaw;
    this._pitchDeg = safePitch;
    this._targetYawDeg = safeYaw;
    this._targetPitchDeg = safePitch;
    this._parallaxYaw = 0;
    this._parallaxPitch = 0;

    this._applyFreeCameraImmediate();
    return this.getState();
  }

  focusPreset(preset, propId = null) {
    if (!preset || !Array.isArray(preset.position) || !Array.isArray(preset.target)) {
      return false;
    }

    const [px, py, pz] = preset.position;
    const [tx, ty, tz] = preset.target;
    if (
      !Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) ||
      !Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz)
    ) {
      return false;
    }

    // The tray and its settled die use two framing distances on the same prop.
    const destination = this._tween?.endPos ?? this._currentPos;
    const sameView = destination.x === px && destination.y === py && destination.z === pz;
    if (sameView && propId && this.mode === 'focused' && this.focusedPropId === propId) {
      return true;
    }
    if (sameView && propId && this.mode === 'transitioning' && this._tween?.targetPropId === propId) {
      return true;
    }

    const endPos = new THREE.Vector3(px, py, pz);
    const endTarget = new THREE.Vector3(tx, ty, tz);
    const endAngles = vectorToAngles(endPos, endTarget);

    this._parallaxYaw = 0;
    this._parallaxPitch = 0;
    this._targetFov = DEFAULT_FOV;
    this._targetZoomOffset = 0;

    if (isReducedMotionPreferred()) {
      this._tween = null;
      this.mode = 'focused';
      this.focusedPropId = propId;
      this._currentPos.copy(endPos);
      this._currentTarget.copy(endTarget);
      this._yawDeg = endAngles.yawDeg;
      this._pitchDeg = clamp(endAngles.pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
      this._targetYawDeg = this._yawDeg;
      this._targetPitchDeg = this._pitchDeg;
      this._fov = DEFAULT_FOV;
      this._zoomOffset = 0;
      this.camera.fov = this._fov;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this._currentPos);
      this.camera.lookAt(this._currentTarget);
      this.camera.updateMatrixWorld(true);
      return true;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.mode = 'transitioning';
    this.focusedPropId = propId;
    this._tween = {
      type: 'focus',
      targetPropId: propId,
      elapsed: 0,
      startMs: nowMs,
      duration: 0.58,
      startPos: this._currentPos.clone(),
      endPos,
      startTarget: this._currentTarget.clone(),
      endTarget,
      startFov: this._fov,
      endFov: DEFAULT_FOV,
    };

    return true;
  }

  resetCamera(immediate = false) {
    const homeDir = anglesToDirection(this.homeYaw, HOME_PITCH_DEG, new THREE.Vector3());
    const homeTarget = this._homePos.clone().addScaledVector(homeDir, LOOK_DISTANCE);

    this._parallaxYaw = 0;
    this._parallaxPitch = 0;
    this._targetYawDeg = this.homeYaw;
    this._targetPitchDeg = HOME_PITCH_DEG;
    this._targetFov = DEFAULT_FOV;
    this._targetZoomOffset = 0;
    this.focusedPropId = null;

    if (immediate || isReducedMotionPreferred()) {
      this._tween = null;
      this.mode = 'free';
      this._yawDeg = this.homeYaw;
      this._pitchDeg = HOME_PITCH_DEG;
      this._fov = DEFAULT_FOV;
      this._zoomOffset = 0;
      this._applyFreeCameraImmediate();
      return;
    }

    // Only animate reset if camera has meaningfully moved away from home vantage
    const distFromHome = this._currentPos.distanceTo(this._homePos);
    const yawDiff = Math.abs(shortestYawDelta(this._yawDeg, this.homeYaw));
    const pitchDiff = Math.abs(this._pitchDeg - HOME_PITCH_DEG);
    if (
      distFromHome < 0.08 &&
      yawDiff < 2.0 &&
      pitchDiff < 2.0 &&
      Math.abs(this._zoomOffset) < 0.05
    ) {
      this._tween = null;
      this.mode = 'free';
      this._yawDeg = this.homeYaw;
      this._pitchDeg = HOME_PITCH_DEG;
      this._zoomOffset = 0;
      this._applyFreeCameraImmediate();
      return;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.mode = 'transitioning';
    this._tween = {
      type: 'reset',
      targetPropId: null,
      elapsed: 0,
      startMs: nowMs,
      duration: 0.52,
      startPos: this._currentPos.clone(),
      endPos: this._homePos.clone(),
      startTarget: this._currentTarget.clone(),
      endTarget: homeTarget,
      startFov: this._fov,
      endFov: DEFAULT_FOV,
    };
  }

  update(dt, _elapsed = 0) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
    const reduced = isReducedMotionPreferred();

    if (this._tween) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const wallElapsed = this._tween.startMs ? Math.max(0, (nowMs - this._tween.startMs) / 1000) : 0;
      this._tween.elapsed = Math.max(this._tween.elapsed + safeDt, wallElapsed);
      const t = this._tween.duration <= 0 ? 1 : clamp(this._tween.elapsed / this._tween.duration, 0, 1);
      // Cubic ease-out
      const ease = 1 - Math.pow(1 - t, 3);

      this._currentPos.lerpVectors(this._tween.startPos, this._tween.endPos, ease);
      this._currentTarget.lerpVectors(this._tween.startTarget, this._tween.endTarget, ease);
      this._fov = THREE.MathUtils.lerp(this._tween.startFov, this._tween.endFov, ease);

      const curAngles = vectorToAngles(this._currentPos, this._currentTarget);
      this._yawDeg = curAngles.yawDeg;
      this._pitchDeg = clamp(curAngles.pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);

      if (t >= 1) {
        const finishedType = this._tween.type;
        this._tween = null;
        if (finishedType === 'reset') {
          this.mode = 'free';
          this.focusedPropId = null;
          this._yawDeg = this.homeYaw;
          this._pitchDeg = HOME_PITCH_DEG;
          this._targetYawDeg = this.homeYaw;
          this._targetPitchDeg = HOME_PITCH_DEG;
          this._fov = DEFAULT_FOV;
          this._targetFov = DEFAULT_FOV;
          this._zoomOffset = 0;
          this._targetZoomOffset = 0;
        } else {
          this.mode = 'focused';
          this._targetYawDeg = this._yawDeg;
          this._targetPitchDeg = this._pitchDeg;
        }
      }

      this.camera.position.copy(this._currentPos);
      if (Math.abs(this.camera.fov - this._fov) > 0.01) {
        this.camera.fov = this._fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(this._currentTarget);
      this.camera.updateMatrixWorld(true);
      return;
    }

    if (this.mode === 'focused') {
      // Hold focused position & target steady; allow gentle FOV adjustment if needed
      const fovLerp = reduced ? 1 : 1 - Math.exp(-10 * safeDt);
      this._fov = THREE.MathUtils.lerp(this._fov, this._targetFov, fovLerp);
      if (Math.abs(this.camera.fov - this._fov) > 0.01) {
        this.camera.fov = this._fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this._currentPos);
      this.camera.lookAt(this._currentTarget);
      this.camera.updateMatrixWorld(true);
      return;
    }

    // Free look-around mode
    const damp = reduced ? 1 : 1 - Math.exp(-12 * safeDt);
    const posDamp = reduced ? 1 : 1 - Math.exp(-10 * safeDt);

    // Smoothly apply dolly zoom offset around home vantage
    this._zoomOffset = THREE.MathUtils.lerp(this._zoomOffset, this._targetZoomOffset, damp);
    this._computeFreePos(this._zoomOffset, this._tmpDesiredPos);
    this._currentPos.lerp(this._tmpDesiredPos, posDamp);

    const yawDelta = shortestYawDelta(this._yawDeg, this._targetYawDeg);
    this._yawDeg = normalizeYawDeg(this._yawDeg + yawDelta * damp);
    this._pitchDeg = clamp(
      THREE.MathUtils.lerp(this._pitchDeg, this._targetPitchDeg, damp),
      MIN_PITCH_DEG,
      MAX_PITCH_DEG
    );

    this._fov = THREE.MathUtils.lerp(this._fov, this._targetFov, damp);

    // Subtle idle parallax on desktop in free mode (disabled on reduced motion or UV active)
    const allowParallax = !reduced && !this._parallaxSuspended;
    const goalParYaw = allowParallax ? this._idleNdcX * PARALLAX_MAX_YAW_DEG : 0;
    const goalParPitch = allowParallax ? this._idleNdcY * PARALLAX_MAX_PITCH_DEG : 0;
    const parDamp = reduced ? 1 : 1 - Math.exp(-4.5 * safeDt);
    this._parallaxYaw = THREE.MathUtils.lerp(this._parallaxYaw, goalParYaw, parDamp);
    this._parallaxPitch = THREE.MathUtils.lerp(this._parallaxPitch, goalParPitch, parDamp);

    const effYaw = normalizeYawDeg(this._yawDeg + this._parallaxYaw);
    const effPitch = clamp(this._pitchDeg + this._parallaxPitch, MIN_PITCH_DEG, MAX_PITCH_DEG);

    anglesToDirection(effYaw, effPitch, this._tmpDir);
    this._currentTarget.copy(this._currentPos).addScaledVector(this._tmpDir, LOOK_DISTANCE);

    this.camera.position.copy(this._currentPos);
    if (Math.abs(this.camera.fov - this._fov) > 0.01) {
      this.camera.fov = this._fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this._currentTarget);
    this.camera.updateMatrixWorld(true);
  }

  getState() {
    return {
      mode: this.mode,
      focusedPropId: this.focusedPropId,
      yawDeg: Number(this._yawDeg.toFixed(2)),
      pitchDeg: Number(this._pitchDeg.toFixed(2)),
      fov: Number(this._fov.toFixed(2)),
      position: [
        Number(this._currentPos.x.toFixed(3)),
        Number(this._currentPos.y.toFixed(3)),
        Number(this._currentPos.z.toFixed(3)),
      ],
      target: [
        Number(this._currentTarget.x.toFixed(3)),
        Number(this._currentTarget.y.toFixed(3)),
        Number(this._currentTarget.z.toFixed(3)),
      ],
    };
  }
}
