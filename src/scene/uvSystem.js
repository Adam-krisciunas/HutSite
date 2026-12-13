import * as THREE from 'three';
import { createSurfaceMaterial } from './SceneManager.js';

const NORMAL_OUTER_DEG = 22;
const NORMAL_INNER_DEG = 10;
const NORMAL_COS_OUTER = Math.cos(THREE.MathUtils.degToRad(NORMAL_OUTER_DEG));
const NORMAL_COS_INNER = Math.cos(THREE.MathUtils.degToRad(NORMAL_INNER_DEG));

/**
 * Shared UV shader uniforms mutated in-place by UvSystem and consumed by
 * sky.js, easterEggs.js, and prop UV-ink shaders.
 */
export const uvUniforms = {
  uUvActive:   { value: 0.0 },
  uUvOrigin:   { value: new THREE.Vector3() },
  uUvDir:      { value: new THREE.Vector3(0, 0, -1) },
  uUvCosOuter: { value: NORMAL_COS_OUTER },
  uUvCosInner: { value: NORMAL_COS_INNER },
  uUvRange:    { value: 95.0 },
  uTime:       { value: 0.0 },
};

/**
 * Merge an array of { geometry, matrix, color } parts into a single
 * non-indexed BufferGeometry with vertex colors for minimal draw calls.
 */
function mergeVertexColoredParts(parts) {
  const converted = [];
  let totalVerts = 0;

  for (const part of parts) {
    const geom = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (part.matrix) {
      geom.applyMatrix4(part.matrix);
    }
    if (!geom.attributes.normal) {
      geom.computeVertexNormals();
    }
    const count = geom.attributes.position.count;
    totalVerts += count;
    converted.push({ geom, color: new THREE.Color(part.color), count });
    part.geometry.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const item of converted) {
    const posArr = item.geom.attributes.position.array;
    const normArr = item.geom.attributes.normal.array;
    positions.set(posArr, offset * 3);
    normals.set(normArr, offset * 3);

    const { r, g, b } = item.color;
    for (let i = 0; i < item.count; i++) {
      const idx = (offset + i) * 3;
      colors[idx] = r;
      colors[idx + 1] = g;
      colors[idx + 2] = b;
    }
    offset += item.count;
    item.geom.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds the merged anodized handheld UV flashlight body geometry (1 draw call).
 * Oriented along local -Z with emitter head at z = -0.135.
 */
function createFlashlightBodyGeometry() {
  const parts = [];
  const rotX = new THREE.Matrix4().makeRotationX(Math.PI * 0.5);
  const makeCylMatrix = (zPos) => {
    const m = new THREE.Matrix4().makeTranslation(0, 0, zPos);
    m.multiply(rotX);
    return m;
  };

  // Main anodized aluminum body tube
  parts.push({
    geometry: new THREE.CylinderGeometry(0.021, 0.020, 0.16, 16),
    matrix: makeCylMatrix(0.01),
    color: 0x222633,
  });

  // Knurled grip rings along mid-barrel
  for (let i = 0; i < 5; i++) {
    parts.push({
      geometry: new THREE.CylinderGeometry(0.0228, 0.0228, 0.011, 16),
      matrix: makeCylMatrix(0.055 - i * 0.020),
      color: i % 2 === 0 ? 0x171a24 : 0x2a2f40,
    });
  }

  // Violet anodized accent collar ring near head
  parts.push({
    geometry: new THREE.CylinderGeometry(0.0245, 0.0235, 0.014, 18),
    matrix: makeCylMatrix(-0.072),
    color: 0x6d42c7,
  });

  // Flared beveled lens head
  parts.push({
    geometry: new THREE.CylinderGeometry(0.032, 0.024, 0.052, 20),
    matrix: makeCylMatrix(-0.105),
    color: 0x282d3d,
  });

  // Outer bezel rim lip
  parts.push({
    geometry: new THREE.TorusGeometry(0.0305, 0.0032, 8, 20),
    matrix: new THREE.Matrix4().makeTranslation(0, 0, -0.131),
    color: 0x3b4259,
  });

  // Recessed power switch nub on top of barrel
  parts.push({
    geometry: new THREE.CylinderGeometry(0.0055, 0.0065, 0.006, 10),
    matrix: new THREE.Matrix4().makeTranslation(0, 0.022, -0.048),
    color: 0x7c5ce6,
  });

  // Tailcap
  parts.push({
    geometry: new THREE.CylinderGeometry(0.0215, 0.0195, 0.022, 16),
    matrix: makeCylMatrix(0.098),
    color: 0x1b1e29,
  });

  return mergeVertexColoredParts(parts);
}

/**
 * Handheld 3D UV Flashlight system:
 * - Camera-attached flashlight mesh (raised/holstered animation)
 * - Glowing violet UV LED emitter disk
 * - Soft additive volumetric beam cone
 * - World-space violet SpotLight illuminating nearby camp props & pines
 * - Shared uvUniforms driver + Full UV accessibility mode
 */
export class UvSystem {
  constructor(scene, camera, options = {}) {
    this.scene = scene;
    this.camera = camera;
    this._isSoftware = Boolean(options.softwareRenderer);

    if (this.scene && this.camera && !this.camera.parent) {
      this.scene.add(this.camera);
    }

    this._active = false;
    this._fullUvMode = false;
    this._raiseProgress = 0.0;

    this._ndcTarget = new THREE.Vector2(0, 0);
    this._ndcCurrent = new THREE.Vector2(0, 0);

    // Reusable scratch objects (zero per-frame allocations)
    this._raycaster = new THREE.Raycaster();
    this._aimWorldPoint = new THREE.Vector3();
    this._lensWorldPos = new THREE.Vector3();
    this._spotTargetWorldPos = new THREE.Vector3();
    this._localConvergence = new THREE.Vector3();
    this._localAimDir = new THREE.Vector3();
    this._localNegZ = new THREE.Vector3(0, 0, -1);
    this._invCamMatrix = new THREE.Matrix4();

    // Rest & holstered positions in camera local space
    this._raisedLocalPos = new THREE.Vector3(0.30, -0.24, -0.52);
    this._holsteredLocalPos = new THREE.Vector3(0.42, -0.58, -0.36);

    // Root pivot attached to camera
    this.flashlightGroup = new THREE.Group();
    this.flashlightGroup.name = 'uv-flashlight-handheld';
    this.flashlightGroup.position.copy(this._holsteredLocalPos);
    this.flashlightGroup.visible = false;

    // 1. Merged anodized flashlight body (1 draw call when visible)
    this._bodyGeometry = createFlashlightBodyGeometry();
    this._bodyMaterial = createSurfaceMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.65,
      emissive: new THREE.Color(0x160b2e),
      emissiveIntensity: 0.35,
    }, this._isSoftware);
    this._bodyMesh = new THREE.Mesh(this._bodyGeometry, this._bodyMaterial);
    this._bodyMesh.castShadow = false;
    this._bodyMesh.receiveShadow = false;
    this._bodyMesh.frustumCulled = false;
    this.flashlightGroup.add(this._bodyMesh);

    // 2. Glowing UV emitter lens disk (1 draw call when visible)
    this._lensGeometry = new THREE.CircleGeometry(0.0275, 20);
    this._lensMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uIntensity: { value: 0.0 },
        uTime: uvUniforms.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float dist = length(vUv - vec2(0.5)) * 2.0;
          if (dist > 1.0) discard;
          float core = smoothstep(1.0, 0.0, dist);
          float pulse = 0.94 + 0.06 * sin(uTime * 4.5);
          vec3 col = mix(vec3(0.42, 0.18, 0.95), vec3(0.84, 0.72, 1.0), core * core);
          float alpha = core * uIntensity * pulse;
          gl_FragColor = vec4(col * alpha * 1.25, alpha);
        }
      `,
    });
    this._lensMesh = new THREE.Mesh(this._lensGeometry, this._lensMaterial);
    this._lensMesh.position.set(0, 0, -0.132);
    this._lensMesh.rotation.y = Math.PI; // face forward (-Z) and visible slightly from side
    this._lensMesh.material.side = THREE.DoubleSide;
    this._lensMesh.frustumCulled = false;
    this.flashlightGroup.add(this._lensMesh);

    // 3. Soft translucent volumetric UV beam cone (1 draw call when visible)
    const beamLength = 12.5;
    const beamGeom = new THREE.CylinderGeometry(0.028, 2.55, beamLength, 24, 1, true);
    // Align cylinder so narrow tip is at z = -0.132 and widens along -Z
    beamGeom.rotateX(Math.PI * 0.5);
    beamGeom.translate(0, 0, -0.132 - beamLength * 0.5);
    this._beamGeometry = beamGeom;

    this._beamMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uBeamOpacity: { value: 0.0 },
        uTime: uvUniforms.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uBeamOpacity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          // vUv.y: 1.0 at lens tip, 0.0 at far end of beam cone
          float along = clamp(1.0 - vUv.y, 0.0, 1.0);
          float nearFade = smoothstep(0.0, 0.05, along);
          float farFade = pow(max(1.0 - along, 0.0), 1.45);

          vec3 viewDir = normalize(vViewPos + vec3(0.0, 0.0, 1e-5));
          float facing = abs(dot(normalize(vNormalView + vec3(0.0, 0.0, 1e-5)), viewDir));
          float edgeSoft = pow(max(facing, 0.0), 1.25);

          float shimmer = 0.94 + 0.06 * sin(along * 12.0 - uTime * 2.4 + vUv.x * 6.2831);
          float alpha = nearFade * farFade * edgeSoft * uBeamOpacity * shimmer;
          if (alpha < 0.002) discard;

          vec3 innerCol = vec3(0.76, 0.58, 1.0);
          vec3 outerCol = vec3(0.44, 0.22, 0.96);
          vec3 col = mix(outerCol, innerCol, pow(facing, 0.8) * (1.0 - along * 0.4));
          gl_FragColor = vec4(col * alpha * 1.45, alpha);
        }
      `,
    });
    this._beamMesh = new THREE.Mesh(this._beamGeometry, this._beamMaterial);
    this._beamMesh.frustumCulled = false;
    this._beamMesh.renderOrder = 12;
    this.flashlightGroup.add(this._beamMesh);

    if (this.camera) {
      this.camera.add(this.flashlightGroup);
    }

    // High-power primary UV flashlight SpotLight (wide spill illuminating camp, trees & ground)
    this.spotLight = new THREE.SpotLight(
      0x9d74ff,
      0.0,
      46.0,
      THREE.MathUtils.degToRad(26),
      0.48,
      0.72
    );
    this.spotLight.castShadow = false;
    this.spotLight.visible = false;
    this.spotLightTarget = new THREE.Object3D();
    this.spotLightTarget.name = 'uv-spotlight-target';
    this.spotLight.target = this.spotLightTarget;

    // Tight high-intensity center hotspot SpotLight for realistic tactical flashlight throw
    this.coreSpotLight = new THREE.SpotLight(
      0xd8c8ff,
      0.0,
      38.0,
      THREE.MathUtils.degToRad(11),
      0.32,
      0.75
    );
    this.coreSpotLight.castShadow = false;
    this.coreSpotLight.visible = false;
    this.coreSpotLight.target = this.spotLightTarget;

    if (this.scene) {
      this.scene.add(this.spotLight);
      this.scene.add(this.coreSpotLight);
      this.scene.add(this.spotLightTarget);
    }

    // Initialize uniforms cleanly
    this._syncConeUniforms();
    if (this.camera) {
      this._computeAimRay(this.camera, this._ndcCurrent);
    }
  }

  _syncConeUniforms() {
    if (this._fullUvMode) {
      uvUniforms.uUvCosOuter.value = -1.0;
      uvUniforms.uUvCosInner.value = -1.0;
    } else {
      uvUniforms.uUvCosOuter.value = NORMAL_COS_OUTER;
      uvUniforms.uUvCosInner.value = NORMAL_COS_INNER;
    }
  }

  _computeAimRay(camera, ndcVec) {
    if (!camera) return;
    camera.updateMatrixWorld();
    this._raycaster.setFromCamera(ndcVec, camera);
    uvUniforms.uUvOrigin.value.copy(this._raycaster.ray.origin);
    uvUniforms.uUvDir.value.copy(this._raycaster.ray.direction).normalize();
  }

  setActive(bool) {
    const next = Boolean(bool);
    this._active = next;
    if (!next) {
      // Cut power immediately, independent of the hand lowering animation.
      uvUniforms.uUvActive.value = 0;
      this._fullUvMode = false;
      this._syncConeUniforms();
    }
  }

  isActive() {
    return this._active;
  }

  setFullUvMode(bool) {
    const next = Boolean(bool);
    this._fullUvMode = next;
    if (next) {
      this._active = true;
    }
    this._syncConeUniforms();
  }

  isFullUvMode() {
    return this._fullUvMode;
  }

  aimAtNdc(ndcX, ndcY, camera = this.camera) {
    const x = Number.isFinite(ndcX) ? THREE.MathUtils.clamp(ndcX, -1, 1) : 0;
    const y = Number.isFinite(ndcY) ? THREE.MathUtils.clamp(ndcY, -1, 1) : 0;
    this._ndcTarget.set(x, y);

    const cam = camera || this.camera;
    if (cam) {
      this._ndcCurrent.copy(this._ndcTarget);
      this._computeAimRay(cam, this._ndcCurrent);
    }
  }

  update(dt, elapsed, camera = this.camera) {
    const clampedDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    const time = Number.isFinite(elapsed) ? elapsed : uvUniforms.uTime.value + clampedDt;
    uvUniforms.uTime.value = time;

    // Smoothly track aim NDC
    const aimLerp = clampedDt > 0 ? 1 - Math.exp(-24 * clampedDt) : 1;
    this._ndcCurrent.lerp(this._ndcTarget, aimLerp);

    // Smoothly ramp uUvActive; snap cleanly to 0 when holstered so zero bleed lingers
    const targetActive = this._active ? 1.0 : 0.0;
    const activeRate = this._active ? 18.0 : 28.0;
    const activeLerp = clampedDt > 0 ? 1 - Math.exp(-activeRate * clampedDt) : 1;
    let uvActive = THREE.MathUtils.lerp(uvUniforms.uUvActive.value, targetActive, activeLerp);
    if (!this._active && uvActive < 0.01) {
      uvActive = 0.0;
    } else if (this._active && uvActive > 0.995) {
      uvActive = 1.0;
    }
    uvUniforms.uUvActive.value = uvActive;

    // Ensure cone uniforms match fullUvMode
    this._syncConeUniforms();

    // Smooth raise/lower animation for handheld flashlight
    const raiseRate = this._active ? 10.5 : 14.0;
    const raiseLerp = clampedDt > 0 ? 1 - Math.exp(-raiseRate * clampedDt) : 1;
    this._raiseProgress = THREE.MathUtils.lerp(this._raiseProgress, targetActive, raiseLerp);
    if (!this._active && this._raiseProgress < 0.008) {
      this._raiseProgress = 0.0;
    } else if (this._active && this._raiseProgress > 0.995) {
      this._raiseProgress = 1.0;
    }

    const cam = camera || this.camera;
    if (cam) {
      this._computeAimRay(cam, this._ndcCurrent);
    }

    const visible = this._raiseProgress > 0.008 || uvActive > 0.005;
    this.flashlightGroup.visible = visible;

    if (visible) {
      // Smooth cubic ease-out for raise position + subtle breathing sway
      const t = 1.0 - Math.pow(1.0 - this._raiseProgress, 3.0);
      const swayX = Math.sin(time * 1.4) * 0.0035 * t;
      const swayY = Math.cos(time * 2.1) * 0.0025 * t;

      this.flashlightGroup.position.lerpVectors(
        this._holsteredLocalPos,
        this._raisedLocalPos,
        t
      );
      this.flashlightGroup.position.x += swayX;
      this.flashlightGroup.position.y += swayY;

      // Orient flashlight barrel (-Z) toward convergence point 14m along aimed ray
      if (cam) {
        this._aimWorldPoint
          .copy(uvUniforms.uUvOrigin.value)
          .addScaledVector(uvUniforms.uUvDir.value, 14.0);
        this._invCamMatrix.copy(cam.matrixWorld).invert();
        this._localConvergence.copy(this._aimWorldPoint).applyMatrix4(this._invCamMatrix);
        this._localAimDir
          .copy(this._localConvergence)
          .sub(this.flashlightGroup.position);
        if (this._localAimDir.lengthSq() > 1e-6) {
          this._localAimDir.normalize();
          this.flashlightGroup.quaternion.setFromUnitVectors(
            this._localNegZ,
            this._localAimDir
          );
        }
      }

      this._lensMaterial.uniforms.uIntensity.value = uvActive * 1.45;
      const beamScale = this._fullUvMode ? 0.14 : 0.34;
      this._beamMaterial.uniforms.uBeamOpacity.value = uvActive * beamScale;
    }

    // Update world-space dual-ring UV flashlight SpotLights (wide spill + intense center hotspot)
    if (uvActive > 0.01 && cam) {
      this.spotLight.visible = true;
      this.coreSpotLight.visible = !this._fullUvMode;
      this.flashlightGroup.updateMatrixWorld();
      this._lensWorldPos.set(0, 0, -0.14).applyMatrix4(this.flashlightGroup.matrixWorld);
      this._spotTargetWorldPos
        .copy(uvUniforms.uUvOrigin.value)
        .addScaledVector(uvUniforms.uUvDir.value, 14.0);

      this.spotLight.position.copy(this._lensWorldPos);
      this.coreSpotLight.position.copy(this._lensWorldPos);
      this.spotLightTarget.position.copy(this._spotTargetWorldPos);
      this.spotLightTarget.updateMatrixWorld();

      this.spotLight.intensity = uvActive * (this._fullUvMode ? 12.0 : 38.0);
      this.spotLight.angle = this._fullUvMode
        ? THREE.MathUtils.degToRad(62)
        : THREE.MathUtils.degToRad(26);

      this.coreSpotLight.intensity = this._fullUvMode ? 0.0 : uvActive * 22.0;
    } else {
      this.spotLight.visible = false;
      this.spotLight.intensity = 0.0;
      this.coreSpotLight.visible = false;
      this.coreSpotLight.intensity = 0.0;
    }
  }

  dispose() {
    if (this.camera && this.flashlightGroup.parent === this.camera) {
      this.camera.remove(this.flashlightGroup);
    }
    if (this.scene) {
      if (this.spotLight.parent === this.scene) {
        this.scene.remove(this.spotLight);
      }
      if (this.coreSpotLight && this.coreSpotLight.parent === this.scene) {
        this.scene.remove(this.coreSpotLight);
      }
      if (this.spotLightTarget.parent === this.scene) {
        this.scene.remove(this.spotLightTarget);
      }
    }

    this._bodyGeometry.dispose();
    this._bodyMaterial.dispose();
    this._lensGeometry.dispose();
    this._lensMaterial.dispose();
    this._beamGeometry.dispose();
    this._beamMaterial.dispose();

    uvUniforms.uUvActive.value = 0.0;
    uvUniforms.uUvCosOuter.value = NORMAL_COS_OUTER;
    uvUniforms.uUvCosInner.value = NORMAL_COS_INNER;
  }
}
