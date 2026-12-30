import * as THREE from 'three';

const DRAG_THRESHOLD_PX = 8;
const KEY_PAN_SPEED_YAW = 58; // deg/sec
const KEY_PAN_SPEED_PITCH = 42; // deg/sec

function isEditableElement(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(el.isContentEditable);
}

export class InputController {
  constructor({
    canvas,
    camera,
    cameraRig,
    getInteractables,
    isModalOpen,
    getActivePanel,
    isUvActive,
    onHoverChange,
    onSelectProp,
    onSelectSecret,
    onAimUv,
    onCycleFire,
    onToggleUv,
    onRollD20,
    onCloseModal,
    onResetCamera,
    onOpenCamera,
  }) {
    this.canvas = canvas;
    this.camera = camera;
    this.cameraRig = cameraRig;
    this._getInteractables = getInteractables;
    this._isModalOpen = isModalOpen || (() => false);
    this._getActivePanel = getActivePanel || (() => null);
    this._isUvActive = isUvActive || (() => false);
    this._onHoverChange = onHoverChange || (() => {});
    this._onSelectProp = onSelectProp || (() => {});
    this._onSelectSecret = onSelectSecret || (() => {});
    this._onAimUv = onAimUv || (() => {});
    this._onCycleFire = onCycleFire || (() => {});
    this._onToggleUv = onToggleUv || (() => {});
    this._onRollD20 = onRollD20 || (() => {});
    this._onCloseModal = onCloseModal || (() => {});
    this._onOpenCamera = onOpenCamera;
    this._onResetCamera = onResetCamera || (() => {});

    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._projVec = new THREE.Vector3();

    this._activePointerId = null;
    this._pointerType = 'mouse';
    this._downX = 0;
    this._downY = 0;
    this._lastX = 0;
    this._lastY = 0;
    this._isDragging = false;
    this._lastHoverHit = null;
    this._lastTouchUsed = false;

    this._keysHeld = new Set();

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerCancel = this._handlePointerCancel.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this._handleBlur.bind(this);

    if (this.canvas) {
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointercancel', this._onPointerCancel);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
      this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
    }
  }

  isTouchMode() {
    return this._lastTouchUsed;
  }

  clearHover() {
    if (this._lastHoverHit !== null) {
      this._lastHoverHit = null;
      if (this.canvas) {
        this.canvas.classList.remove('is-hovering');
      }
      this._onHoverChange(null);
    }
  }

  _clientToNdc(clientX, clientY) {
    if (!this.canvas) return { x: 0, y: 0 };
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    return {
      x: ((clientX - rect.left) / w) * 2 - 1,
      y: -(((clientY - rect.top) / h) * 2 - 1),
    };
  }

  _projectWorldToScreen(worldPos) {
    if (!this.camera || !this.canvas || !worldPos) {
      return { x: 0, y: 0, visible: false };
    }
    const rect = this.canvas.getBoundingClientRect();
    this._projVec.copy(worldPos).project(this.camera);
    const inFront = this._projVec.z >= -1 && this._projVec.z <= 1;
    const x = rect.left + (this._projVec.x * 0.5 + 0.5) * rect.width;
    const y = rect.top + (-this._projVec.y * 0.5 + 0.5) * rect.height;
    const visible = inFront && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    return { x, y, visible };
  }

  _raycastAt(clientX, clientY) {
    if (!this.camera || !this._getInteractables) return null;
    const targets = this._getInteractables();
    if (!targets || targets.length === 0) return null;

    const { x, y } = this._clientToNdc(clientX, clientY);
    this._ndc.set(x, y);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const hits = this._raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;

    for (const hit of hits) {
      if (hit.object && hit.object.userData && (hit.object.userData.propId || hit.object.userData.secretId)) {
        return hit.object;
      }
    }
    return null;
  }

  _updateHoverAt(clientX, clientY) {
    if (this._isModalOpen() || this._isDragging || this._pointerType === 'touch') {
      this.clearHover();
      return;
    }

    const hitObj = this._raycastAt(clientX, clientY);
    if (!hitObj) {
      this.clearHover();
      return;
    }

    const ud = hitObj.userData || {};
    const anchor = ud.anchor || hitObj.position;
    const screen = this._projectWorldToScreen(anchor);
    const isSecret = Boolean(ud.secretId);

    this._lastHoverHit = hitObj;
    if (this.canvas) {
      this.canvas.classList.add('is-hovering');
    }

    this._onHoverChange({
      propId: isSecret ? null : ud.propId,
      secretId: isSecret ? ud.secretId : null,
      title: isSecret ? ud.name : ud.label || ud.propId,
      subtitle: isSecret ? 'UV Discovery · Click for field note' : ud.subtitle ?? 'Click to inspect',
      isUv: isSecret,
      x: screen.x,
      y: screen.y,
      visible: screen.visible,
    });
  }

  _handlePointerDown(e) {
    if (this._isModalOpen()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this._activePointerId !== null) return; // ignore multi-touch secondary fingers

    this._activePointerId = e.pointerId;
    this._pointerType = e.pointerType || 'mouse';
    this._lastTouchUsed = this._pointerType === 'touch';
    this._downX = e.clientX;
    this._downY = e.clientY;
    this._lastX = e.clientX;
    this._lastY = e.clientY;
    this._isDragging = false;

    if (this.canvas && typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events in tests may not support pointer capture
      }
    }
  }

  _handlePointerMove(e) {
    if (this._isModalOpen()) {
      this.clearHover();
      return;
    }

    const isTouch = e.pointerType === 'touch';
    if (isTouch) {
      this._lastTouchUsed = true;
    }

    const ndc = this._clientToNdc(e.clientX, e.clientY);

    // Desktop idle parallax & UV beam aiming
    if (!isTouch) {
      this.cameraRig?.setIdlePointer(ndc.x, ndc.y);
      if (this._isUvActive()) {
        this._onAimUv(ndc.x, ndc.y);
      }
    } else if (this._isUvActive()) {
      // Mobile keeps UV beam locked to camera-center reticle while dragging to look
      this._onAimUv(0, 0);
    }

    if (this._activePointerId === e.pointerId) {
      const totalDist = Math.hypot(e.clientX - this._downX, e.clientY - this._downY);
      if (!this._isDragging && totalDist >= DRAG_THRESHOLD_PX) {
        this._isDragging = true;
        this.clearHover();
        if (this.canvas) {
          this.canvas.classList.add('is-dragging');
        }
        this.cameraRig?.setParallaxSuspended(true);
      }

      if (this._isDragging) {
        const dx = e.clientX - this._lastX;
        const dy = e.clientY - this._lastY;
        const sens = isTouch ? 0.24 : 0.18;
        this.cameraRig?.panBy(-dx * sens, dy * sens * 0.85);
      }

      this._lastX = e.clientX;
      this._lastY = e.clientY;
      return;
    }

    if (!isTouch) {
      this._updateHoverAt(e.clientX, e.clientY);
    }
  }

  _handlePointerUp(e) {
    if (this._activePointerId !== e.pointerId) return;

    const wasDragging = this._isDragging;
    const totalDist = Math.hypot(e.clientX - this._downX, e.clientY - this._downY);

    this._activePointerId = null;
    this._isDragging = false;
    if (this.canvas) {
      this.canvas.classList.remove('is-dragging');
      if (typeof this.canvas.releasePointerCapture === 'function') {
        try {
          this.canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer release errors
        }
      }
    }
    this.cameraRig?.setParallaxSuspended(this._isUvActive());

    if (this._isModalOpen()) return;

    // Strict < 8px click-vs-drag threshold: never click a prop after a drag!
    if (!wasDragging && totalDist < DRAG_THRESHOLD_PX) {
      const hitObj = this._raycastAt(e.clientX, e.clientY);
      if (hitObj && hitObj.userData) {
        if (hitObj.userData.secretId) {
          this._onSelectSecret(hitObj.userData);
        } else if (hitObj.userData.propId) {
          this._onSelectProp(hitObj.userData.propId, hitObj.userData);
        }
      }
    }
  }

  _handlePointerCancel(e) {
    if (this._activePointerId !== e.pointerId) return;
    this._activePointerId = null;
    this._isDragging = false;
    if (this.canvas) {
      this.canvas.classList.remove('is-dragging');
    }
    this.cameraRig?.setParallaxSuspended(this._isUvActive());
  }

  _handlePointerLeave() {
    this.clearHover();
  }

  _handleWheel(e) {
    if (this._isModalOpen()) return;
    e.preventDefault();
    this.cameraRig?.zoomBy(e.deltaY);
  }

  _handleKeyDown(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;

    // Escape always handled with strict priority:
    // 1. Modal open -> close modal ONLY (never holster UV!)
    // 2. UV active -> holster UV
    // 3. Camera focused -> reset camera to free
    if (e.key === 'Escape') {
      if (this._isModalOpen()) {
        e.preventDefault();
        this._onCloseModal();
        return;
      }
      if (this._isUvActive()) {
        e.preventDefault();
        this._onToggleUv(false);
        return;
      }
      const camState = this.cameraRig?.getState();
      if (camState && camState.mode !== 'free') {
        e.preventDefault();
        this._onResetCamera();
      }
      return;
    }

    if (isEditableElement(e.target)) return;

    // Block all 3D scene keyboard shortcuts while a modal is open,
    // except 'R' inside the Dice panel itself so users can roll via keyboard.
    if (this._isModalOpen()) {
      if (e.code === 'KeyR' && !e.repeat && this._getActivePanel() === 'dice') {
        e.preventDefault();
        this._onRollD20();
      }
      return;
    }

    const code = e.code;
    if (
      code === 'ArrowLeft' || code === 'ArrowRight' ||
      code === 'ArrowUp' || code === 'ArrowDown' ||
      code === 'KeyA' || code === 'KeyD' ||
      code === 'KeyW' || code === 'KeyS'
    ) {
      e.preventDefault();
      this._keysHeld.add(code);
      // Immediate crisp step on initial press
      if (!e.repeat) {
        if (code === 'ArrowLeft' || code === 'KeyA') this.cameraRig?.panBy(-4.5, 0);
        if (code === 'ArrowRight' || code === 'KeyD') this.cameraRig?.panBy(4.5, 0);
        if (code === 'ArrowUp' || code === 'KeyW') this.cameraRig?.panBy(0, 3.5);
        if (code === 'ArrowDown' || code === 'KeyS') this.cameraRig?.panBy(0, -3.5);
      }
      return;
    }

    if (e.repeat) return;

    if (code === 'KeyF') {
      e.preventDefault();
      this._onCycleFire();
    } else if (code === 'KeyC') {
      e.preventDefault();
      this._onOpenCamera?.();
    } else if (code === 'KeyG') {
      e.preventDefault();
      this._onSelectProp('guitar');
    } else if (code === 'KeyP') {
      e.preventDefault();
      this._onSelectProp('pug');
    } else if (code === 'KeyU') {
      e.preventDefault();
      this._onToggleUv();
    } else if (code === 'KeyR') {
      e.preventDefault();
      this._onRollD20();
    }
  }

  _handleKeyUp(e) {
    this._keysHeld.delete(e.code);
  }

  _handleBlur() {
    this._keysHeld.clear();
    this.clearHover();
    if (this._isDragging) this.cameraRig?.setParallaxSuspended(this._isUvActive());
    this._activePointerId = null;
    this._isDragging = false;
    if (this.canvas) {
      this.canvas.classList.remove('is-dragging');
    }
  }

  update(dt) {
    if (this._isModalOpen()) {
      if (this._keysHeld.size > 0) this._keysHeld.clear();
      this.clearHover();
      return;
    }

    // Smooth continuous keyboard camera rotation
    if (this._keysHeld.size > 0 && this.cameraRig) {
      const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
      let dYaw = 0;
      let dPitch = 0;
      if (this._keysHeld.has('ArrowLeft') || this._keysHeld.has('KeyA')) dYaw -= KEY_PAN_SPEED_YAW * safeDt;
      if (this._keysHeld.has('ArrowRight') || this._keysHeld.has('KeyD')) dYaw += KEY_PAN_SPEED_YAW * safeDt;
      if (this._keysHeld.has('ArrowUp') || this._keysHeld.has('KeyW')) dPitch += KEY_PAN_SPEED_PITCH * safeDt;
      if (this._keysHeld.has('ArrowDown') || this._keysHeld.has('KeyS')) dPitch -= KEY_PAN_SPEED_PITCH * safeDt;

      if (dYaw !== 0 || dPitch !== 0) {
        this.cameraRig.panBy(dYaw, dPitch);
      }
    }

    // Keep hover label anchored to 3D prop as camera moves
    if (this._lastHoverHit && !this._isDragging) {
      const ud = this._lastHoverHit.userData || {};
      const anchor = ud.anchor || this._lastHoverHit.position;
      const screen = this._projectWorldToScreen(anchor);
      const isSecret = Boolean(ud.secretId);
      this._onHoverChange({
        propId: isSecret ? null : ud.propId,
        secretId: isSecret ? ud.secretId : null,
        title: isSecret ? ud.name : ud.label || ud.propId,
        subtitle: isSecret ? 'UV Discovery · Click for field note' : ud.subtitle ?? 'Click to inspect',
        isUv: isSecret,
        x: screen.x,
        y: screen.y,
        visible: screen.visible,
      });
    }
  }

  dispose() {
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointercancel', this._onPointerCancel);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
      this.canvas.removeEventListener('wheel', this._onWheel);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);
    }
    this._keysHeld.clear();
  }
}
