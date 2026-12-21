import { guitarGeometry, radioGeometry, shelfGeometry } from './campGear.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createCampTextures } from './textures.js';
import { createSurfaceMaterial } from './SceneManager.js';

const UP_VEC = new THREE.Vector3(0, 1, 0);

const PROP_FOCUS_PRESETS = {
  tent: {
    position: [-0.95, 1.45, -0.35],
    target: [-3.35, 0.82, -2.05],
  },
  journal: {
    position: [-1.78, 1.38, 3.22],
    target: [-2.55, 0.58, 2.15],
  },
  flashlight: {
    position: [-1.08, 1.26, 3.34],
    target: [-1.68, 0.56, 2.28],
  },
  dice: {
    position: [2.04, 1.24, 2.54],
    target: [2.38, 0.62, 1.99],
  },
  diceCloseup: {
    position: [2.32, 1.12, 2.08],
    target: [2.38, 0.65, 1.99],
  },
  map: {
    position: [2.05, 1.62, -0.18],
    target: [3.3, 0.6, -1.25],
  },
  campfire: {
    position: [0.0, 1.65, 3.15],
    target: [0.0, 0.55, 0.0],
  },
};

function prepForMerge(geom) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/**
 * Helper to create a cylinder segment connecting two 3D points (used for tent guy lines & poles).
 */
function makeSegmentCylinder(a, b, rTop, rBot, segs = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const cyl = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(UP_VEC, dir.normalize());
  cyl.applyQuaternion(quat);
  cyl.translate(mid.x, mid.y, mid.z);
  cyl.computeVertexNormals();
  const out = prepForMerge(cyl);
  cyl.dispose();
  return out;
}

const UV_INK_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const UV_INK_FRAG = /* glsl */ `
  uniform sampler2D uInkMap;
  uniform float uUvActive;
  uniform vec3 uUvOrigin;
  uniform vec3 uUvDir;
  uniform float uUvCosOuter;
  uniform float uUvCosInner;
  uniform float uUvRange;
  uniform float uTime;
  uniform float uBoost;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    if (uUvActive < 0.01) discard;

    vec4 ink = texture2D(uInkMap, vUv);
    if (ink.a < 0.03) discard;

    vec3 toFrag = vWorldPos - uUvOrigin;
    float dist = length(toFrag);
    vec3 dir = toFrag / max(dist, 0.0001);

    float cosAng = dot(dir, normalize(uUvDir));
    float cone = smoothstep(uUvCosOuter, uUvCosInner, cosAng);
    float rangeFade = 1.0 - smoothstep(uUvRange * 0.72, uUvRange, dist);

    float pulse = 0.88 + 0.12 * sin(uTime * 3.2 + vWorldPos.x * 4.0 + vWorldPos.z * 3.5);
    float reveal = clamp(uUvActive * cone * rangeFade, 0.0, 1.0);
    float alpha = ink.a * reveal * pulse;

    if (alpha < 0.015) discard;

    vec3 col = ink.rgb * (1.25 + uBoost * 0.45);
    gl_FragColor = vec4(col, alpha);
  }
`;

function createDefaultUvUniforms() {
  return {
    uUvActive: { value: 0.0 },
    uUvOrigin: { value: new THREE.Vector3() },
    uUvDir: { value: new THREE.Vector3(0, 0, -1) },
    uUvCosOuter: { value: Math.cos(THREE.MathUtils.degToRad(22)) },
    uUvCosInner: { value: Math.cos(THREE.MathUtils.degToRad(10)) },
    uUvRange: { value: 95.0 },
    uTime: { value: 0.0 },
  };
}

/**
 * Builds a single-draw-call numbered 3D icosahedron D20 mapped to the 5x4 atlas in textures.js
 * and returns `{ geometry, faceNormals, inradius }`.
 */
function buildNumberedD20Geometry(radius = 0.088, atlasLayout = { cols: 5, rows: 4 }) {
  const base = new THREE.IcosahedronGeometry(radius, 0);
  const geom = base.index ? base.toNonIndexed() : base;
  if (geom !== base) base.dispose();

  const pos = geom.attributes.position;
  const faceCount = Math.floor(pos.count / 3); // 20 triangular faces
  const uvs = new Float32Array(pos.count * 2);
  const faceNormals = new Map();
  const faceUpAxes = new Map();

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const upAxis = new THREE.Vector3();
  const rightAxis = new THREE.Vector3();
  const rel = new THREE.Vector3();

  let inradiusSum = 0;
  const cols = atlasLayout.cols || 5;
  const rows = atlasLayout.rows || 4;

  for (let f = 0; f < faceCount; f++) {
    const i0 = f * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;

    v0.fromBufferAttribute(pos, i0);
    v1.fromBufferAttribute(pos, i1);
    v2.fromBufferAttribute(pos, i2);

    centroid.copy(v0).add(v1).add(v2).divideScalar(3);
    inradiusSum += centroid.length();

    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    normal.crossVectors(e1, e2).normalize();
    if (normal.dot(centroid) < 0) {
      normal.negate();
    }

    const faceNumber = f + 1; // 1..20
    faceNormals.set(faceNumber, normal.clone());

    // Orthonormal 2D basis in face plane with v0 pointing straight up in atlas cell
    upAxis.subVectors(v0, centroid).normalize();
    faceUpAxes.set(faceNumber, upAxis.clone());
    rightAxis.crossVectors(upAxis, normal).normalize();

    const rVert = v0.distanceTo(centroid);
    const col = f % cols;
    const row = Math.floor(f / cols);
    const uBase = col / cols;
    const vBase = 1.0 - (row + 1) / rows; // flipY = true

    const verts = [v0, v1, v2];
    const indices = [i0, i1, i2];
    for (let k = 0; k < 3; k++) {
      rel.subVectors(verts[k], centroid);
      const px = rel.dot(rightAxis) / Math.max(0.0001, rVert);
      const py = rel.dot(upAxis) / Math.max(0.0001, rVert);

      // Matches drawD20Cell equilateral triangle in textures.js (centroid at 0.5, 0.44; apex offset 0.46)
      const localU = 0.5 + px * 0.46;
      const localV = 0.44 + py * 0.46;

      uvs[indices[k] * 2] = uBase + localU / cols;
      uvs[indices[k] * 2 + 1] = vBase + localV / rows;
    }
  }

  // Keep the original face normals and roll height, and cut a narrow bevel
  // around each number. Shared outer edges meet at the same reduced radius.
  const vertices = [], atlas = [];
  for (let i = 0; i < pos.count; i += 3) {
    const corners = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(pos, i + k));
    centroid.copy(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
    const inset = corners.map(c => c.clone().lerp(centroid, 0.072));
    function push(k, outer = false) {
      const v = outer ? corners[k].clone().multiplyScalar(0.984) : inset[k];
      vertices.push(v.x, v.y, v.z);
      atlas.push(uvs[(i + k) * 2], uvs[(i + k) * 2 + 1]);
    }
    push(0); push(1); push(2);
    for (let j = 0; j < 3; j++) {
      const next = (j + 1) % 3;
      push(j, true); push(next, true); push(j);
      push(j); push(next, true); push(next);
    }
  }
  geom.dispose();
  const beveled = new THREE.BufferGeometry();
  beveled.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  beveled.setAttribute('uv', new THREE.Float32BufferAttribute(atlas, 2));
  beveled.computeVertexNormals();

  return {
    geometry: beveled,
    faceNormals,
    faceUpAxes,
    inradius: inradiusSum / Math.max(1, faceCount),
  };
}

export class CampProps {
  constructor(scene, textures = null, options = {}) {
    this.scene = scene;
    this._ownsTextures = !textures;
    this.textures = textures || createCampTextures();
    this._isSoftware = Boolean(options.softwareRenderer);

    this.group = new THREE.Group();
    this.group.name = 'camp-props';
    this.scene.add(this.group);

    this.interactables = [];
    this._anchors = new Map();
    this._hoverTargets = new Map();
    this._hoveredPropId = null;
    this._uvMaterials = [];
    this._uvMeshes = [];
    this._uvUniforms = createDefaultUvUniforms();
    this._disposables = [];

    // D20 roll animation state
    this._d20Mesh = null;
    this._d20Normals = new Map();
    this._d20RestPos = new THREE.Vector3();
    this._d20Inradius = 0.07;
    this._d20CurrentValue = 20;
    this._d20Roll = {
      active: false,
      elapsed: 0,
      duration: 0.85,
      targetValue: 20,
      startQuat: new THREE.Quaternion(),
      endQuat: new THREE.Quaternion(),
      spinAxis: new THREE.Vector3(1, 0.3, 0.5).normalize(),
      spinSpeed: 18,
      hopDir: new THREE.Vector2(1, 0),
      onComplete: null,
    };

    // Flashlight resting-state refs
    this._flashlightMeshGroup = null;
    this._flashlightRestCue = null;
    this._flashlightOnLog = true;

    // Animated prop refs
    this._lanternLight = null;
    this._lanternGlassMat = null;
    this._journalVisualGroup = null;
    this._journalBaseY = 0;
    this._compassGroup = null;
    this._compassBaseY = 0;

    this._buildTent();
    this._buildCedarLogWithJournalAndFlashlight();
    this._buildDiceStump();
    this._buildTopoMapBoulder();
    this._addGear('guitar', 'Acoustic guitar', 'Play or match a tune', guitarGeometry(), [2.46,0,-.59], -.43, [.68,1.38,.58]);
    this._addGear('radio', 'Camp radio', 'Music and weather', radioGeometry(), [-1.05,.502,2.38], .13, [.56,.43,.28]);
    this._addGear('bookshelf', 'Camp bookshelf', '', shelfGeometry(), [-3.29,0,-.47], .39, [.87,.76,.62]);
  }

  _track(obj) {
    this._disposables.push(obj);
    return obj;
  }

  _makeSurfaceMat(params) {
    return createSurfaceMaterial(params, this._isSoftware);
  }

  _makeUvInkMaterial(inkTexture, boost = 0.4) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: UV_INK_VERT,
      fragmentShader: UV_INK_FRAG,
      uniforms: {
        uInkMap: { value: inkTexture },
        uUvActive: this._uvUniforms.uUvActive,
        uUvOrigin: this._uvUniforms.uUvOrigin,
        uUvDir: this._uvUniforms.uUvDir,
        uUvCosOuter: this._uvUniforms.uUvCosOuter,
        uUvCosInner: this._uvUniforms.uUvCosInner,
        uUvRange: this._uvUniforms.uUvRange,
        uTime: this._uvUniforms.uTime,
        uBoost: { value: boost },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this._uvMaterials.push(mat);
    return this._track(mat);
  }

  _registerInteractable({ propId, label, subtitle, hitboxGeom, worldPos, anchorWorld, hoverMats = [] }) {
    const hitMat = this._track(new THREE.MeshBasicMaterial({ visible: false, depthWrite: false }));
    const hitbox = new THREE.Mesh(this._track(hitboxGeom), hitMat);
    hitbox.name = `hitbox-${propId}`;
    hitbox.position.copy(worldPos);
    hitbox.userData = {
      propId,
      label,
      subtitle,
      anchor: anchorWorld.clone(),
    };
    this.group.add(hitbox);
    this.interactables.push(hitbox);
    this._anchors.set(propId, anchorWorld.clone());
    this._hoverTargets.set(propId, {
      materials: hoverMats,
      level: 0,
    });
    return hitbox;
  }

  /**
   * 1. Canvas A-frame tent at (-3.6, 0, -2.2) angled toward the campfire,
   *    with parted flaps, wooden ridge/stakes/guy lines, rolled sleeping pad, warm glowing brass lantern, and UV rune.
   */
  _buildTent() {
    const tentPos = new THREE.Vector3(-3.6, 0, -2.2);
    const tentYaw = 0.84; // Keep the entrance and lit canvas visible from the clearing.

    const tentGroup = new THREE.Group();
    tentGroup.name = 'prop-tent';
    tentGroup.position.copy(tentPos);
    tentGroup.rotation.y = tentYaw;
    this.group.add(tentGroup);

    const halfW = 1.12;
    const halfL = 1.28;
    const ridgeH = 1.56;
    // Sample both panels and the UV ink on the same pitched canvas. The ends
    // stay taut against the poles while the unsupported middle settles slightly.
    function roofHeight(x, z) {
      const run = Math.abs(x) / halfW;
      const slack = 1 - (z / halfL) ** 2;
      const tension = Math.sin(Math.PI * run);
      const gathers = Math.sin(17 * z + 6 * run) + 0.46 * Math.sin(29 * z - 8 * run);
      return ridgeH * (1 - run) - slack * (0.046 * (1 - run) + 0.094 * tension)
        + tension * Math.sqrt(Math.max(0, slack)) * (0.009 + 0.014 * run) * gathers;
    }

    const canvasParts = [];
    for (const side of [-1, 1]) {
      const slope = new THREE.PlaneGeometry(1, 1, 14, 32);
      const { position, uv } = slope.attributes;
      for (let i = 0; i < position.count; i++) {
        const x = (uv.getX(i) + (side < 0 ? -1 : 0)) * halfW;
        const z = (1 - 2 * uv.getY(i)) * halfL;
        position.setXYZ(i, x, roofHeight(x, z), z);
      }
      slope.computeVertexNormals();
      canvasParts.push(prepForMerge(slope));
      slope.dispose();
    }

    // Back closed triangle gable
    const backGable = new THREE.BufferGeometry();
    backGable.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          -halfW, 0, -halfL,
          0, ridgeH, -halfL,
          halfW, 0, -halfL,
        ]),
        3
      )
    );
    backGable.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 0.5, 1, 1, 0]), 2));
    backGable.computeVertexNormals();
    canvasParts.push(prepForMerge(backGable));
    backGable.dispose();

    // Parted front flaps pulled outward so warm lantern interior is clearly visible
    for (const side of [-1, 1]) {
      const flap = new THREE.PlaneGeometry(1, 1, 16, 18);
      const { position, uv } = flap.attributes;
      for (let i = 0; i < position.count; i++) {
        const drop = 1 - uv.getY(i);
        const across = side < 0 ? uv.getX(i) : 1 - uv.getX(i);
        const outer = halfW * drop;
        const tieback = Math.exp(-(((drop - 0.66) / 0.20) ** 2));
        const inner = outer * (0.51 + 0.33 * tieback);
        const x = side * THREE.MathUtils.lerp(outer, inner, across);
        const fold = (0.11 + (0.056 - 0.036 * tieback) * Math.sin(5 * Math.PI * across + 3 * drop)) * drop;
        position.setXYZ(i, x, ridgeH * (1 - drop) + 0.035 * across * drop,
          halfL + across * fold);
      }
      flap.computeVertexNormals();
      canvasParts.push(prepForMerge(flap));
      flap.dispose();
    }

    // Groundsheet floor inside tent
    const floor = new THREE.PlaneGeometry(halfW * 1.9, halfL * 1.92);
    floor.rotateX(-Math.PI / 2);
    floor.translate(0, 0.025, 0);
    canvasParts.push(prepForMerge(floor));
    floor.dispose();

    const tentCanvasGeom = mergeGeometries(canvasParts, false);
    for (const p of canvasParts) p.dispose();

    const tentCanvasMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.canvasMap,
        bumpMap: this.textures.canvasBump,
        bumpScale: 0.04,
        roughness: 0.9,
        metalness: 0.02,
        color: 0xf2dfbf,
        emissive: new THREE.Color(0xbc692e),
        emissiveIntensity: 0.24,
        side: THREE.DoubleSide,
      })
    );

    const tentCanvasMesh = new THREE.Mesh(this._track(tentCanvasGeom), tentCanvasMat);
    tentCanvasMesh.name = 'tent-canvas-shell';
    tentCanvasMesh.castShadow = true;
    tentCanvasMesh.receiveShadow = true;
    tentGroup.add(tentCanvasMesh);

    // Merged wooden ridge pole, upright poles, wooden stakes, and taut guy lines (1 draw call)
    const woodParts = [];
    woodParts.push(
      makeSegmentCylinder(
        new THREE.Vector3(0, ridgeH + 0.02, -halfL - 0.16),
        new THREE.Vector3(0, ridgeH + 0.02, halfL + 0.16),
        0.028,
        0.028,
        12
      )
    );
    // Reinforced end bindings, lower hems and two arched rain-fly seams.
    for (const side of [-1, 1]) {
      const eave = side * halfW;
      woodParts.push(makeSegmentCylinder(
        new THREE.Vector3(eave, 0.018, -halfL), new THREE.Vector3(eave, 0.018, halfL), 0.024, 0.024
      ));
      for (const z of [-halfL, -0.44, 0.44, halfL]) {
        const binding = Math.abs(z) === halfL ? 0.019 : 0.009;
        let last = new THREE.Vector3(0, roofHeight(0, z) + 0.005, z);
        for (let i = 1; i <= 10; i++) {
          const x = eave * i / 10;
          const point = new THREE.Vector3(x, roofHeight(x, z) + 0.005, z);
          woodParts.push(makeSegmentCylinder(last, point, binding, binding, 4));
          last = point;
        }
      }
    }
    // Front & rear vertical center poles
    woodParts.push(
      makeSegmentCylinder(
        new THREE.Vector3(0, 0, halfL + 0.02),
        new THREE.Vector3(0, ridgeH + 0.05, halfL + 0.02),
        0.024,
        0.028,
        12
      )
    );
    woodParts.push(
      makeSegmentCylinder(
        new THREE.Vector3(0, 0, -halfL - 0.02),
        new THREE.Vector3(0, ridgeH + 0.05, -halfL - 0.02),
        0.024,
        0.028,
        12
      )
    );
    // Corner stakes & guy lines
    const stakeCoords = [
      { sx: -halfW - 0.42, sz: halfL + 0.15, ex: -halfW, ey: 0.08, ez: halfL },
      { sx: halfW + 0.42, sz: halfL + 0.15, ex: halfW, ey: 0.08, ez: halfL },
      { sx: -halfW - 0.42, sz: -halfL - 0.15, ex: -halfW, ey: 0.08, ez: -halfL },
      { sx: halfW + 0.42, sz: -halfL - 0.15, ex: halfW, ey: 0.08, ez: -halfL },
      { sx: 0, sz: halfL + 0.72, ex: 0, ey: ridgeH + 0.02, ez: halfL + 0.12 },
      { sx: 0, sz: -halfL - 0.72, ex: 0, ey: ridgeH + 0.02, ez: -halfL - 0.12 },
    ];
    for (const st of stakeCoords) {
      woodParts.push(
        makeSegmentCylinder(
          new THREE.Vector3(st.sx, -0.02, st.sz),
          new THREE.Vector3(st.sx * 1.03, 0.2, st.sz * 1.03),
          0.015,
          0.018,
          5
        )
      );
      woodParts.push(
        makeSegmentCylinder(
          new THREE.Vector3(st.sx, 0.14, st.sz),
          new THREE.Vector3(st.ex, st.ey, st.ez),
          0.0045,
          0.0045,
          4
        )
      );
    }

    for (const side of [-1, 1]) {
      const tie = new THREE.TorusGeometry(0.074, 0.012, 6, 18);
      tie.rotateX(Math.PI / 2).translate(side * halfW * 0.61, 0.545, halfL + 0.046);
      woodParts.push(prepForMerge(tie));
      tie.dispose();
      const strap = new THREE.CylinderGeometry(0.149, 0.149, 0.043, 20, 1, true);
      strap.rotateZ(Math.PI / 2).translate(-0.22 + side * 0.21, 0.16, -0.35);
      woodParts.push(prepForMerge(strap));
      strap.dispose();
    }
    const tentWoodGeom = mergeGeometries(woodParts, false);
    for (const w of woodParts) w.dispose();

    const tentWoodMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.barkMap,
        roughness: 0.88,
        metalness: 0.04,
        color: 0xd1ad83,
      })
    );
    const tentWoodMesh = new THREE.Mesh(this._track(tentWoodGeom), tentWoodMat);
    tentWoodMesh.name = 'tent-poles-and-stakes';
    tentWoodMesh.castShadow = false;
    tentGroup.add(tentWoodMesh);

    // Interior rolled sleeping pad + brass lantern frame (merged into 1 draw call)
    const interiorParts = [];
    const pad = new THREE.CylinderGeometry(0.14, 0.14, 0.72, 22);
    pad.rotateZ(Math.PI / 2);
    pad.translate(-0.22, 0.16, -0.35);
    interiorParts.push(prepForMerge(pad));
    pad.dispose();

    // Brass lantern cap & base hanging near front ridge
    const lanternZ = halfL - 0.10;
    const lanCap = new THREE.ConeGeometry(0.11, 0.09, 24);
    lanCap.translate(0.14, 1.15, lanternZ);
    interiorParts.push(prepForMerge(lanCap));
    lanCap.dispose();

    const lanBase = new THREE.CylinderGeometry(0.085, 0.095, 0.06, 24);
    lanBase.translate(0.14, 0.88, lanternZ);
    interiorParts.push(prepForMerge(lanBase));
    lanBase.dispose();

    interiorParts.push(
      makeSegmentCylinder(
        new THREE.Vector3(0, ridgeH, lanternZ),
        new THREE.Vector3(0.14, 1.19, lanternZ),
        0.005,
        0.005,
        4
      )
    );

    for (const side of [-1, 1]) {
      const guard = new THREE.CylinderGeometry(0.008, 0.008, 0.24, 5);
      guard.translate(0.14 + side * 0.078, 1.01, lanternZ);
      interiorParts.push(prepForMerge(guard));
      guard.dispose();
    }
    for (const h of [0.928, 1.074, 1.106]) {
      const cage = new THREE.TorusGeometry(0.078, 0.006, 5, 22);
      cage.rotateX(Math.PI / 2).translate(0.14, h, lanternZ);
      interiorParts.push(prepForMerge(cage));
      cage.dispose();
    }
    const handle = new THREE.TorusGeometry(0.083, 0.006, 5, 18, Math.PI);
    handle.translate(0.14, 1.133, lanternZ);
    interiorParts.push(prepForMerge(handle));
    handle.dispose();
    const interiorGeom = mergeGeometries(interiorParts, false);
    for (const ip of interiorParts) ip.dispose();

    const gearColor = new THREE.Color();
    const gearTints = [];
    const gearPos = interiorGeom.attributes.position;
    for (let i = 0; i < gearPos.count; i++) {
      gearColor.setHex(gearPos.getY(i) > 0.5 ? 0xc99048 : 0x54766a);
      gearTints.push(gearColor.r, gearColor.g, gearColor.b);
    }
    interiorGeom.setAttribute('color', new THREE.Float32BufferAttribute(gearTints, 3));
    const interiorMat = this._track(
      this._makeSurfaceMat({
        vertexColors: true,
        roughness: 0.65,
        metalness: 0.28,
      })
    );
    const interiorMesh = new THREE.Mesh(this._track(interiorGeom), interiorMat);
    interiorMesh.name = 'tent-interior-gear';
    tentGroup.add(interiorMesh);

    // Glowing warm lantern glass core (1 draw call + warm interior PointLight)
    const lanGlassGeom = this._track(new THREE.CylinderGeometry(0.068, 0.062, 0.2, 24));
    const lanGlassMat = this._track(
      this._makeSurfaceMat({
        color: 0xffd584,
        emissive: new THREE.Color(0xff9d38),
        emissiveIntensity: 2.4,
        roughness: 0.2,
        metalness: 0.05,
      })
    );
    this._lanternGlassMat = lanGlassMat;
    const lanGlass = new THREE.Mesh(lanGlassGeom, lanGlassMat);
    lanGlass.name = 'tent-lantern-core';
    lanGlass.position.set(0.14, 1.01, lanternZ);
    tentGroup.add(lanGlass);

    const lanternLight = new THREE.PointLight(0xffa644, 2.25, 6.2, 1.65);
    lanternLight.position.set(0.12, 0.96, lanternZ - 0.08);
    lanternLight.castShadow = false;
    tentGroup.add(lanternLight);
    this._lanternLight = lanternLight;

    // Subtle UV-ink wayfarer rune on right canvas slope
    const uvPatchGeom = this._track(new THREE.PlaneGeometry(1, 1, 6, 6));
    const { position, uv } = uvPatchGeom.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = halfW * 0.5 + (uv.getX(i) - 0.5) * 0.36;
      const z = 0.28 + (0.5 - uv.getY(i)) * 0.62;
      position.setXYZ(i, x, roofHeight(x, z) + 0.008, z);
    }
    uvPatchGeom.computeVertexNormals();
    const uvPatchMat = this._makeUvInkMaterial(this.textures.uvMarkInk, 0.45);
    const uvPatch = new THREE.Mesh(uvPatchGeom, uvPatchMat);
    uvPatch.name = 'tent-uv-rune';
    uvPatch.visible = false;
    this._uvMeshes.push(uvPatch);
    tentGroup.add(uvPatch);

    // Raycast hitbox
    const hitGeom = new THREE.BoxGeometry(2.35, 1.7, 2.75);
    hitGeom.translate(0, 0.85, 0);
    hitGeom.rotateY(tentYaw);

    this._registerInteractable({
      propId: 'tent',
      label: 'Canvas Tent',
      subtitle: 'About Adam · Interests and contact',
      hitboxGeom: hitGeom,
      worldPos: tentPos,
      anchorWorld: new THREE.Vector3(-3.6, 1.55, -2.2),
      hoverMats: [tentCanvasMat],
    });
  }

  /**
   * 2 & 3. Fallen mossy cedar log around (-2.1, 0.28, 2.2) holding:
   *   - `journal` at (-2.55, 0.56, 2.15)
   *   - `flashlight` at (-1.68, 0.54, 2.28)
   */
  _buildCedarLogWithJournalAndFlashlight() {
    // Fallen cedar log aligned nicely along the journal -> flashlight vector
    const logCenter = new THREE.Vector3(-2.12, 0.26, 2.22);
    const logYaw = -0.15; // slight natural angle facing the campfire

    const logGroup = new THREE.Group();
    logGroup.name = 'prop-cedar-log';
    logGroup.position.copy(logCenter);
    logGroup.rotation.y = logYaw;
    this.group.add(logGroup);

    // Sculpted gnarled cedar log cylinder + root stub merged into 1 draw call
    const logParts = [];
    const mainLog = new THREE.CylinderGeometry(0.26, 0.32, 2.45, 32, 14, false);
    mainLog.rotateZ(Math.PI / 2);
    const lPos = mainLog.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      const vx = lPos.getX(i);
      const vy = lPos.getY(i);
      const vz = lPos.getZ(i);
      // Slight organic curve and gnarl while keeping top flat enough for journal/flashlight
      const bendZ = Math.sin(vx * 1.1) * 0.045;
      const angle = Math.atan2(vy, vz);
      const ridge = 1.0 + Math.sin(angle * 5 + vx * 2.2) * 0.04 + 0.018 * Math.cos(14 * angle + vx);
      const flatTop = vy > 0.22 ? 0.22 + (vy - 0.22) * 0.45 : vy;
      lPos.setXYZ(i, vx, flatTop * ridge, vz * ridge + bendZ);
    }
    mainLog.computeVertexNormals();
    logParts.push(prepForMerge(mainLog));
    mainLog.dispose();

    // Small broken side limb stub on the far-left end
    const stub = new THREE.CylinderGeometry(0.06, 0.11, 0.42, 8);
    stub.rotateZ(0.85);
    stub.rotateY(0.5);
    stub.translate(-0.96, 0.14, -0.22);
    logParts.push(prepForMerge(stub));
    stub.dispose();

    // A small stack of split rounds rests just outside the fire ring.
    // Both cut faces and bark share their respective batches with the cedar seat.
    const ends = [];
    function cutFace(radius, x, y, z, yaw) {
      const face = new THREE.CircleGeometry(radius, 24);
      face.rotateY(yaw).translate(x, y, z);
      ends.push(prepForMerge(face));
      face.dispose();
    }
    cutFace(0.248, 1.227, 0, 0.044, Math.PI / 2);
    cutFace(0.219, -1.227, 0, -0.044, -Math.PI / 2);
    const pile = logGroup.worldToLocal(new THREE.Vector3(-1.69, 0.096, -0.32));
    for (let row = 0; row < 3; row++) {
      for (let n = 0; n < 3 - row; n++) {
        const x = pile.x + (n - 1 + row * 0.5) * 0.187;
        const y = pile.y + row * 0.157;
        const z = pile.z + 0.044 * Math.sin(row * 3 + n);
        const length = 0.73 + 0.09 * Math.cos(n - row);
        const log = new THREE.CylinderGeometry(0.093, 0.096, length, 16, 1, true);
        log.rotateX(Math.PI / 2).translate(x, y, z);
        logParts.push(prepForMerge(log));
        log.dispose();
        cutFace(0.091, x, y, z + length / 2, 0);
        cutFace(0.093, x, y, z - length / 2, Math.PI);
      }
    }
    const endGrain = new THREE.Mesh(
      this._track(mergeGeometries(ends, false)),
      this._track(this._makeSurfaceMat({ map: this.textures.woodRingMap, roughness: 0.94 }))
    );
    endGrain.name = 'cedar-end-grain';
    logGroup.add(endGrain);
    for (const face of ends) face.dispose();

    const logGeom = mergeGeometries(logParts, false);
    for (const lp of logParts) lp.dispose();

    const logMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.barkMap,
        bumpMap: this.textures.barkBump,
        bumpScale: 0.07,
        roughness: 0.93,
        metalness: 0.02,
        color: 0xffe9d6,
      })
    );
    const logMesh = new THREE.Mesh(this._track(logGeom), logMat);
    logMesh.name = 'fallen-cedar-log';
    logMesh.castShadow = true;
    logMesh.receiveShadow = true;
    logGroup.add(logMesh);

    // ---- PROP 2: LEATHER FIELD JOURNAL at (-2.55, 0.56, 2.15) ----
    const journalPos = new THREE.Vector3(-2.55, 0.56, 2.15);
    const journalGroup = new THREE.Group();
    journalGroup.name = 'prop-journal';
    journalGroup.position.copy(journalPos);
    journalGroup.rotation.set(0.04, 0.48, -0.05);
    this.group.add(journalGroup);
    this._journalVisualGroup = journalGroup;
    this._journalBaseY = journalPos.y;

    // Merged stitched leather cover (top, bottom, rounded spine, strap, pen barrel)
    const leatherParts = [];
    const topCover = new RoundedBoxGeometry(0.36, 0.016, 0.48, 2, 0.007);
    topCover.translate(0, 0.036, 0);
    leatherParts.push(prepForMerge(topCover));
    topCover.dispose();

    const botCover = new RoundedBoxGeometry(0.36, 0.016, 0.48, 2, 0.007);
    botCover.translate(0, -0.024, 0);
    leatherParts.push(prepForMerge(botCover));
    botCover.dispose();

    const spine = new THREE.CylinderGeometry(0.038, 0.038, 0.48, 20, 1, false, Math.PI * 0.5, Math.PI);
    spine.rotateX(Math.PI / 2);
    spine.translate(-0.175, 0.006, 0);
    leatherParts.push(prepForMerge(spine));
    spine.dispose();

    const strap = new THREE.BoxGeometry(0.24, 0.009, 0.052);
    strap.translate(0.075, 0.047, 0.02);
    leatherParts.push(prepForMerge(strap));
    strap.dispose();

    const leatherGeom = mergeGeometries(leatherParts, false);
    for (const lp of leatherParts) lp.dispose();

    const journalLeatherMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.leatherMap,
        bumpMap: this.textures.leatherBump,
        bumpScale: 0.035,
        roughness: 0.72,
        metalness: 0.06,
        color: 0xffc893,
        emissive: new THREE.Color(0x000000),
      })
    );
    const journalLeatherMesh = new THREE.Mesh(this._track(leatherGeom), journalLeatherMat);
    journalLeatherMesh.name = 'journal-leather-cover';
    journalLeatherMesh.castShadow = false;
    journalLeatherMesh.receiveShadow = true;
    journalGroup.add(journalLeatherMesh);

    // Cream parchment page block
    const pagesGeom = this._track(new THREE.BoxGeometry(0.33, 0.046, 0.45));
    pagesGeom.translate(0.008, 0.006, 0);
    const pagesMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.parchmentMap,
        bumpMap: this.textures.parchmentBump,
        bumpScale: 0.015,
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    const pagesMesh = new THREE.Mesh(pagesGeom, pagesMat);
    pagesMesh.name = 'journal-pages';
    journalGroup.add(pagesMesh);

    // Brass clasp, ribbon bookmark & tucked brass-accent field pen (merged into 1 draw call)
    const accentParts = [];
    const clasp = new RoundedBoxGeometry(0.036, 0.018, 0.062, 2, 0.006);
    clasp.translate(0.178, 0.025, 0.02);
    accentParts.push(prepForMerge(clasp));
    clasp.dispose();

    const ribbon = new THREE.BoxGeometry(0.024, 0.004, 0.13);
    ribbon.rotateY(0.14);
    ribbon.translate(0.05, -0.018, 0.275);
    accentParts.push(prepForMerge(ribbon));
    ribbon.dispose();

    const penBody = new THREE.CylinderGeometry(0.011, 0.01, 0.32, 8);
    penBody.rotateX(Math.PI / 2);
    penBody.rotateY(0.08);
    penBody.translate(0.22, 0.012, 0.02);
    accentParts.push(prepForMerge(penBody));
    penBody.dispose();

    const penTip = new THREE.ConeGeometry(0.01, 0.04, 8);
    penTip.rotateX(Math.PI / 2);
    penTip.rotateY(0.08);
    penTip.translate(0.234, 0.012, 0.195);
    accentParts.push(prepForMerge(penTip));
    penTip.dispose();

    // Brass corner protectors set flush into the journal cover.
    for (const side of [-1, 1]) {
      for (const [x, z, width, depth] of [[0.15, 0.234, 0.06, 0.012], [0.174, 0.21, 0.012, 0.06]]) {
        const trim = new THREE.BoxGeometry(width, 0.018, depth);
        trim.translate(x, 0.037, side * z);
        accentParts.push(prepForMerge(trim));
        trim.dispose();
      }
    }
    for (const z of [-0.18, -0.125, 0.125, 0.18]) {
      const spineBand = new THREE.TorusGeometry(0.039, 0.0027, 5, 16, Math.PI);
      spineBand.rotateZ(Math.PI / 2).translate(-0.175, 0.006, z);
      accentParts.push(prepForMerge(spineBand));
      spineBand.dispose();
    }
    const accentGeom = mergeGeometries(accentParts, false);
    for (const ap of accentParts) ap.dispose();

    const accentMat = this._track(
      this._makeSurfaceMat({
        color: 0xc89a4a,
        roughness: 0.34,
        metalness: 0.78,
        emissive: new THREE.Color(0x000000),
      })
    );
    const accentMesh = new THREE.Mesh(this._track(accentGeom), accentMat);
    accentMesh.name = 'journal-clasp-pen';
    accentMesh.castShadow = false;
    journalGroup.add(accentMesh);

    // Subtle UV-ink margin mark on journal front cover
    const jUvGeom = this._track(new THREE.PlaneGeometry(0.22, 0.22));
    jUvGeom.rotateX(-Math.PI / 2);
    const jUvMat = this._makeUvInkMaterial(this.textures.uvMarkInk, 0.5);
    const jUv = new THREE.Mesh(jUvGeom, jUvMat);
    jUv.name = 'journal-uv-mark';
    jUv.position.set(-0.02, 0.047, -0.05);
    jUv.visible = false;
    this._uvMeshes.push(jUv);
    journalGroup.add(jUv);

    const jHitGeom = new THREE.BoxGeometry(0.68, 0.34, 0.72);
    this._registerInteractable({
      propId: 'journal',
      label: 'Field Journal',
      subtitle: 'Essays and work history',
      hitboxGeom: jHitGeom,
      worldPos: journalPos,
      anchorWorld: new THREE.Vector3(-2.55, 0.88, 2.15),
      hoverMats: [journalLeatherMat, accentMat],
    });

    // ---- PROP 3: UV FLASHLIGHT ON CEDAR LOG at (-1.68, 0.54, 2.28) ----
    const flashPos = new THREE.Vector3(-1.68, 0.54, 2.28);
    const flashRoot = new THREE.Group();
    flashRoot.name = 'prop-flashlight';
    flashRoot.position.copy(flashPos);
    flashRoot.rotation.set(0.03, -0.42, 0.04);
    this.group.add(flashRoot);

    const flashBodyGroup = new THREE.Group();
    flashBodyGroup.name = 'flashlight-mesh-group';
    flashRoot.add(flashBodyGroup);
    this._flashlightMeshGroup = flashBodyGroup;

    // Merged brushed dark-anodized metal cylinder, knurled grip rings, beveled head, tail switch
    const metalParts = [];
    const grip = new THREE.CylinderGeometry(0.028, 0.028, 0.24, 24);
    grip.rotateZ(Math.PI / 2);
    metalParts.push(prepForMerge(grip));
    grip.dispose();

    // Knurled tactile bands along barrel
    for (let k = -2; k <= 2; k++) {
      const band = new THREE.CylinderGeometry(0.031, 0.031, 0.014, 24);
      band.rotateZ(Math.PI / 2);
      band.translate(k * 0.034, 0, 0);
      metalParts.push(prepForMerge(band));
      band.dispose();
    }

    // Flared reflector head & bezel
    const headCone = new THREE.CylinderGeometry(0.045, 0.03, 0.065, 28);
    headCone.rotateZ(-Math.PI / 2);
    headCone.translate(0.145, 0, 0);
    metalParts.push(prepForMerge(headCone));
    headCone.dispose();

    const bezel = new THREE.CylinderGeometry(0.046, 0.046, 0.032, 28);
    bezel.rotateZ(Math.PI / 2);
    bezel.translate(0.19, 0, 0);
    metalParts.push(prepForMerge(bezel));
    bezel.dispose();

    for (const x of [0.15, 0.159, 0.168, 0.203]) {
      const fin = new THREE.TorusGeometry(x === 0.203 ? 0.046 : 0.042, 0.0032, 5, 24);
      fin.rotateY(Math.PI / 2).translate(x, 0, 0);
      metalParts.push(prepForMerge(fin));
      fin.dispose();
    }
    // Tail cap & click switch button
    const tailCap = new THREE.CylinderGeometry(0.031, 0.029, 0.036, 24);
    tailCap.rotateZ(Math.PI / 2);
    tailCap.translate(-0.132, 0, 0);
    metalParts.push(prepForMerge(tailCap));
    tailCap.dispose();

    const tailBtn = new THREE.CylinderGeometry(0.015, 0.017, 0.016, 10);
    tailBtn.rotateZ(Math.PI / 2);
    tailBtn.translate(-0.156, 0, 0);
    metalParts.push(prepForMerge(tailBtn));
    tailBtn.dispose();

    const flashMetalGeom = mergeGeometries(metalParts, false);
    for (const mp of metalParts) mp.dispose();

    const flashMetalMat = this._track(
      this._makeSurfaceMat({
        color: 0x485566,
        roughness: 0.36,
        metalness: 0.84,
        emissive: new THREE.Color(0x000000),
      })
    );
    const flashMetalMesh = new THREE.Mesh(this._track(flashMetalGeom), flashMetalMat);
    flashMetalMesh.name = 'flashlight-body';
    flashMetalMesh.castShadow = false;
    flashBodyGroup.add(flashMetalMesh);

    // Violet glass UV lens + subtle purple anodized indicator collar (merged 1 draw call)
    const uvLensParts = [];
    const lens = new THREE.CylinderGeometry(0.039, 0.039, 0.008, 28);
    lens.rotateZ(Math.PI / 2);
    lens.translate(0.206, 0, 0);
    uvLensParts.push(prepForMerge(lens));
    lens.dispose();

    const collar = new THREE.TorusGeometry(0.034, 0.0055, 8, 18);
    collar.rotateY(Math.PI / 2);
    collar.translate(0.112, 0, 0);
    uvLensParts.push(prepForMerge(collar));
    collar.dispose();

    const uvLensGeom = mergeGeometries(uvLensParts, false);
    for (const lp of uvLensParts) lp.dispose();

    const flashLensMat = this._track(
      this._makeSurfaceMat({
        color: 0x7c4dff,
        emissive: new THREE.Color(0x6d38f5),
        emissiveIntensity: 1.25,
        roughness: 0.18,
        metalness: 0.2,
      })
    );
    const flashLensMesh = new THREE.Mesh(this._track(uvLensGeom), flashLensMat);
    flashLensMesh.name = 'flashlight-uv-lens';
    flashBodyGroup.add(flashLensMesh);

    // Faint resting-spot cue ring on the log (visible ONLY when flashlight is picked up)
    const cueGeom = this._track(new THREE.RingGeometry(0.095, 0.135, 24));
    cueGeom.rotateX(-Math.PI / 2);
    const cueMat = this._track(
      new THREE.MeshBasicMaterial({
        color: 0x9b6eff,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    cueMat.forceSinglePass = true;
    const restCue = new THREE.Mesh(cueGeom, cueMat);
    restCue.name = 'flashlight-rest-cue';
    restCue.position.set(0.02, -0.015, 0);
    restCue.visible = false;
    flashRoot.add(restCue);
    this._flashlightRestCue = restCue;

    const fHitGeom = new THREE.BoxGeometry(0.56, 0.3, 0.42);
    this._registerInteractable({
      propId: 'flashlight',
      label: 'UV Flashlight',
      subtitle: 'Pick up to scan woods & sky',
      hitboxGeom: fHitGeom,
      worldPos: flashPos,
      anchorWorld: new THREE.Vector3(-1.68, 0.86, 2.28),
      hoverMats: [flashMetalMat, flashLensMat],
    });
  }

  /**
   * 4. Tree stump + stitched octagonal leather dice tray + cinched suede dice pouch + numbered 3D D20
   *    at (2.45, 0, 1.95).
   */
  _buildDiceStump() {
    const stumpPos = new THREE.Vector3(2.45, 0, 1.95);
    const stumpH = 0.56;

    const diceGroup = new THREE.Group();
    diceGroup.name = 'prop-dice';
    diceGroup.position.copy(stumpPos);
    this.group.add(diceGroup);

    // Weathered mossy tree stump bark body with flared roots
    const stumpBarkGeom = new THREE.CylinderGeometry(0.42, 0.54, stumpH, 40, 7, true);
    stumpBarkGeom.translate(0, stumpH * 0.5, 0);
    const sPos = stumpBarkGeom.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const vz = sPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const rootFlare = Math.pow(Math.max(0, 1 - vy / stumpH), 2.1);
      const rootLobes = 1.0 + 0.01 * Math.sin(ang * 15 + vy) + rootFlare * (0.18 * Math.sin(ang * 5 + 0.4) + 0.1 * Math.cos(ang * 3));
      sPos.setXYZ(i, vx * rootLobes, vy, vz * rootLobes);
    }
    stumpBarkGeom.computeVertexNormals();

    const stumpBarkMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.barkMap,
        bumpMap: this.textures.barkBump,
        bumpScale: 0.06,
        roughness: 0.92,
        metalness: 0.02,
        color: 0xf5dfc9,
      })
    );
    const stumpBarkMesh = new THREE.Mesh(this._track(stumpBarkGeom), stumpBarkMat);
    stumpBarkMesh.name = 'dice-stump-bark';
    stumpBarkMesh.castShadow = true;
    stumpBarkMesh.receiveShadow = true;
    diceGroup.add(stumpBarkMesh);

    // Cut cedar wood-ring stump top cap
    const stumpTopGeom = this._track(new THREE.CircleGeometry(0.425, 40));
    stumpTopGeom.rotateX(-Math.PI / 2);
    stumpTopGeom.translate(0, stumpH, 0);
    const stumpTopMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.woodRingMap,
        bumpMap: this.textures.woodRingBump,
        bumpScale: 0.03,
        roughness: 0.85,
        metalness: 0.02,
      })
    );
    const stumpTopMesh = new THREE.Mesh(stumpTopGeom, stumpTopMat);
    stumpTopMesh.name = 'dice-stump-top';
    stumpTopMesh.receiveShadow = true;
    diceGroup.add(stumpTopMesh);

    // Stitched octagonal leather dice tray resting on stump top (offset slightly left-front)
    const trayCenter = new THREE.Vector3(-0.07, stumpH, 0.04);
    const trayParts = [];
    const sides = 8;
    const outerR = 0.275;
    const wallH = 0.064;
    const wallThick = 0.034;

    // 8 beveled octagonal stitched leather walls
    const edgeLen = 2 * outerR * Math.sin(Math.PI / sides) + 0.014;
    const apothem = outerR * Math.cos(Math.PI / sides);
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2 + Math.PI / sides;
      const wall = new RoundedBoxGeometry(edgeLen, wallH, wallThick, 1, 0.008);
      wall.rotateX(-0.18); // slight outward flare like a snap-corner valet tray
      wall.rotateY(-ang + Math.PI / 2);
      wall.translate(
        trayCenter.x + Math.cos(ang) * apothem,
        trayCenter.y + wallH * 0.5,
        trayCenter.z + Math.sin(ang) * apothem
      );
      trayParts.push(prepForMerge(wall));
      wall.dispose();
    }
    // Thin leather underside base
    const trayBase = new THREE.CylinderGeometry(outerR * 0.98, outerR * 0.94, 0.016, sides);
    trayBase.translate(trayCenter.x, trayCenter.y + 0.008, trayCenter.z);
    trayParts.push(prepForMerge(trayBase));
    trayBase.dispose();

    const trayRimGeom = mergeGeometries(trayParts, false);
    for (const tp of trayParts) tp.dispose();

    const trayLeatherMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.leatherMap,
        bumpMap: this.textures.leatherBump,
        bumpScale: 0.035,
        roughness: 0.68,
        metalness: 0.08,
        color: 0xffc289,
        emissive: new THREE.Color(0x000000),
      })
    );
    const trayRimMesh = new THREE.Mesh(this._track(trayRimGeom), trayLeatherMat);
    trayRimMesh.name = 'dice-leather-tray-rim';
    trayRimMesh.castShadow = false;
    trayRimMesh.receiveShadow = true;
    diceGroup.add(trayRimMesh);

    // Recessed forest-emerald felt lining inside the octagonal tray
    const trayFloorY = trayCenter.y + 0.018;
    const feltGeom = this._track(new THREE.CylinderGeometry(outerR * 0.95, outerR * 0.95, 0.008, sides));
    feltGeom.translate(trayCenter.x, trayFloorY, trayCenter.z);
    const feltMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.trayFelt,
        roughness: 0.96,
        metalness: 0.02,
      })
    );
    const feltMesh = new THREE.Mesh(feltGeom, feltMat);
    feltMesh.name = 'dice-tray-felt';
    feltMesh.receiveShadow = true;
    diceGroup.add(feltMesh);

    // Reuse the fire's soft alpha mask for a contact shadow without a shadow map.
    this._dieShadow = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(0.28, 0.28)),
      this._track(new THREE.MeshBasicMaterial({
        map: this.textures.glowSprite, color: 0x010604, transparent: true,
        depthWrite: false, opacity: 0.9,
      }))
    );
    this._dieShadow.rotation.x = -Math.PI / 2;
    this._dieShadow.position.set(trayCenter.x + 0.014, trayFloorY + 0.005, trayCenter.z - 0.012);
    diceGroup.add(this._dieShadow);

    // Cinched suede leather dice pouch resting beside the tray on the stump
    const pouchPoints = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.095, 0.015),
      new THREE.Vector2(0.118, 0.065),
      new THREE.Vector2(0.096, 0.125),
      new THREE.Vector2(0.048, 0.165), // cinched neck
      new THREE.Vector2(0.072, 0.205), // flared top ruffle
      new THREE.Vector2(0.056, 0.212),
    ];
    const pouchGeom = new THREE.LatheGeometry(pouchPoints, 48);
    const pPos = pouchGeom.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const gather = 1.0 + Math.sin(ang * 7) * (vy > 0.1 ? 0.1 : 0.04);
      pPos.setXYZ(i, vx * gather, vy, vz * gather);
    }
    pouchGeom.computeVertexNormals();

    const pouchMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.leatherMap,
        bumpMap: this.textures.leatherBump,
        bumpScale: 0.025,
        roughness: 0.86,
        metalness: 0.04,
        color: 0xd9aa72,
        emissive: new THREE.Color(0x000000),
      })
    );
    const pouchMesh = new THREE.Mesh(this._track(pouchGeom), pouchMat);
    pouchMesh.name = 'dice-suede-pouch';
    pouchMesh.position.set(0.255, stumpH - 0.004, -0.145);
    pouchMesh.rotation.z = -0.14;
    pouchMesh.castShadow = false;
    pouchMesh.receiveShadow = true;
    diceGroup.add(pouchMesh);

    // Numbered 3D Icosahedron D20 inside the leather tray (1 draw call via 5x4 atlas!)
    const { geometry: d20Geom, faceNormals, faceUpAxes, inradius } = buildNumberedD20Geometry(
      0.092,
      this.textures.d20AtlasLayout
    );
    this._d20Normals = faceNormals;
    this._d20UpAxes = faceUpAxes;
    this._d20Inradius = inradius;

    const d20Mat = this._track(
      this._makeSurfaceMat({
        map: this.textures.d20AtlasMap,
        bumpMap: this.textures.d20AtlasBump,
        bumpScale: 0.015,
        roughness: 0.26,
        metalness: 0.3,
        emissive: new THREE.Color(0x000000),
      })
    );
    const d20Mesh = new THREE.Mesh(this._track(d20Geom), d20Mat);
    d20Mesh.name = 'dice-d20';
    this._d20RestPos.set(trayCenter.x, trayFloorY + 0.004 + inradius, trayCenter.z);
    d20Mesh.position.copy(this._d20RestPos);
    d20Mesh.castShadow = false;
    d20Mesh.receiveShadow = true;

    // Rest initially with Natural 20 facing upward and upright toward the tray camera
    d20Mesh.quaternion.copy(this._computeUprightFaceQuaternion(20));

    diceGroup.add(d20Mesh);
    this._d20Mesh = d20Mesh;

    // Subtle warm firelight fill above the dice tray so the engraved numeral is crisp on close-up
    const trayLight = new THREE.PointLight(0xffdfb0, 0.95, 1.85, 2.0);
    trayLight.position.set(trayCenter.x - 0.14, stumpH + 0.56, trayCenter.z + 0.12);
    diceGroup.add(trayLight);

    const dHitGeom = new THREE.CylinderGeometry(0.56, 0.58, 0.92, 12);
    dHitGeom.translate(0, 0.46, 0);
    this._registerInteractable({
      propId: 'dice',
      label: 'Leather Dice Tray & D20',
      subtitle: 'Open the dice tray',
      hitboxGeom: dHitGeom,
      worldPos: stumpPos,
      anchorWorld: new THREE.Vector3(2.45, 0.96, 1.95),
      hoverMats: [trayLeatherMat, d20Mat, pouchMat],
    });
  }

  /**
   * 5. Flat mossy boulder + slightly folded parchment topographical map + brass pocket compass + pebbles + UV ink trail
   *    at (3.3, 0, -1.25).
   */
  _buildTopoMapBoulder() {
    const boulderPos = new THREE.Vector3(3.3, 0, -1.25);
    const boulderYaw = -0.62; // gently angled toward the clearing center

    const mapGroup = new THREE.Group();
    mapGroup.name = 'prop-map';
    mapGroup.position.copy(boulderPos);
    mapGroup.rotation.y = boulderYaw;
    this.group.add(mapGroup);

    // Flat-topped sculpted mossy granite boulder + 2 corner weighing pebbles merged into 1 draw call
    const boulderParts = [];
    const boulderBase = new THREE.IcosahedronGeometry(0.86, 5);
    const bPos = boulderBase.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let vx = bPos.getX(i) * 1.12;
      let vy = bPos.getY(i) * 0.62;
      let vz = bPos.getZ(i) * 0.88;
      const noise = 1.0 + 0.08 * Math.sin(vx * 4.4 + vz * 3.1) * Math.cos(vy * 5.2);
      vx *= noise;
      vz *= noise;
      // Flatten top table surface cleanly around y = 0.28 (shifted up by 0.28 -> y = 0.56)
      if (vy > 0.26) {
        vy = 0.26 + (vy - 0.26) * 0.06;
      }
      if (vy < -0.28) {
        vy = -0.28;
      }
      bPos.setXYZ(i, vx, vy + 0.28, vz);
    }
    boulderBase.computeVertexNormals();
    boulderParts.push(prepForMerge(boulderBase));
    boulderBase.dispose();

    const p1 = new THREE.DodecahedronGeometry(0.055, 1);
    p1.scale(1.2, 0.55, 0.9);
    p1.translate(-0.42, 0.59, -0.28);
    boulderParts.push(prepForMerge(p1));
    p1.dispose();

    const p2 = new THREE.DodecahedronGeometry(0.044, 1);
    p2.scale(1.1, 0.5, 1.0);
    p2.translate(-0.44, 0.588, 0.27);
    boulderParts.push(prepForMerge(p2));
    p2.dispose();

    const boulderGeom = mergeGeometries(boulderParts, false);
    for (const bp of boulderParts) bp.dispose();

    const boulderMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.stoneMap,
        bumpMap: this.textures.stoneBump,
        bumpScale: 0.06,
        roughness: 0.9,
        metalness: 0.05,
        color: 0xe4eddf,
      })
    );
    const boulderMesh = new THREE.Mesh(this._track(boulderGeom), boulderMat);
    boulderMesh.name = 'map-mossy-boulder';
    boulderMesh.castShadow = true;
    boulderMesh.receiveShadow = true;
    mapGroup.add(boulderMesh);

    // Helper generating the exact gently-folded parchment map geometry (shared by parchment & UV-ink overlay)
    const mapW = 1.08;
    const mapH = 0.78;
    const buildFoldedMapGeometry = (yLift) => {
      const g = new THREE.PlaneGeometry(mapW, mapH, 32, 24);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const u = x / mapW + 0.5;
        const v = z / mapH + 0.5;

        // Two realistic vertical fold ridges & soft corner lift
        const fold1 = Math.exp(-Math.pow((u - 0.33) / 0.065, 2)) * 0.015;
        const fold2 = Math.exp(-Math.pow((u - 0.67) / 0.065, 2)) * 0.014;
        const foldH = Math.exp(-Math.pow((v - 0.5) / 0.08, 2)) * 0.008;
        const edgeCurl =
          Math.pow(Math.max(0, Math.abs(u - 0.5) - 0.35), 2) * 0.14 +
          Math.pow(Math.max(0, Math.abs(v - 0.5) - 0.35), 2) * 0.12;
        pos.setY(i, 0.562 + yLift + fold1 + fold2 + foldH + edgeCurl);
      }
      g.computeVertexNormals();
      return g;
    };

    const parchmentGeom = this._track(buildFoldedMapGeometry(0));
    const parchmentMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.topoMap,
        bumpMap: this.textures.topoBump,
        bumpScale: 0.018,
        roughness: 0.86,
        metalness: 0.02,
        emissive: new THREE.Color(0x000000),
        side: THREE.DoubleSide,
      })
    );
    const parchmentMesh = new THREE.Mesh(parchmentGeom, parchmentMat);
    parchmentMesh.name = 'map-topo-parchment';
    parchmentMesh.castShadow = false;
    parchmentMesh.receiveShadow = true;
    mapGroup.add(parchmentMesh);

    // UV-ink secret trail overlay matching the exact folded geometry (+0.005m)
    const mapUvGeom = this._track(buildFoldedMapGeometry(0.005));
    const mapUvMat = this._makeUvInkMaterial(this.textures.uvMapInk, 0.6);
    const mapUvMesh = new THREE.Mesh(mapUvGeom, mapUvMat);
    mapUvMesh.name = 'map-uv-secret-trail';
    mapUvMesh.visible = false;
    this._uvMeshes.push(mapUvMesh);
    mapGroup.add(mapUvMesh);

    // Gleaming brass pocket compass resting on corner of the map
    const compassGroup = new THREE.Group();
    compassGroup.name = 'map-brass-compass';
    compassGroup.position.set(0.32, 0.576, 0.19);
    mapGroup.add(compassGroup);
    this._compassGroup = compassGroup;
    this._compassBaseY = 0.576;

    const brassParts = [];
    const caseBody = new THREE.CylinderGeometry(0.095, 0.098, 0.028, 40);
    caseBody.translate(0, 0.014, 0);
    brassParts.push(prepForMerge(caseBody));
    caseBody.dispose();

    const bezelRing = new THREE.TorusGeometry(0.09, 0.011, 10, 40);
    bezelRing.rotateX(Math.PI / 2);
    bezelRing.translate(0, 0.028, 0);
    brassParts.push(prepForMerge(bezelRing));
    bezelRing.dispose();

    const bailRing = new THREE.TorusGeometry(0.024, 0.005, 6, 14);
    bailRing.rotateX(Math.PI / 2);
    bailRing.translate(0, 0.016, -0.115);
    brassParts.push(prepForMerge(bailRing));
    bailRing.dispose();

    const crown = new THREE.CylinderGeometry(0.012, 0.013, 0.028, 12);
    crown.rotateX(Math.PI / 2).translate(0, 0.015, -0.099);
    brassParts.push(prepForMerge(crown));
    crown.dispose();
    const pivot = new THREE.SphereGeometry(0.006, 12, 6);
    pivot.translate(0, 0.032, 0);
    brassParts.push(prepForMerge(pivot));
    pivot.dispose();
    const brassGeom = mergeGeometries(brassParts, false);
    for (const bp of brassParts) bp.dispose();

    const brassMat = this._track(
      this._makeSurfaceMat({
        color: 0xd4aa52,
        roughness: 0.28,
        metalness: 0.88,
        emissive: new THREE.Color(0x000000),
      })
    );
    const brassMesh = new THREE.Mesh(this._track(brassGeom), brassMat);
    brassMesh.name = 'map-compass-brass';
    brassMesh.castShadow = false;
    compassGroup.add(brassMesh);

    const dialGeom = this._track(new THREE.CircleGeometry(0.084, 40));
    dialGeom.rotateX(-Math.PI / 2);
    dialGeom.translate(0, 0.03, 0);
    const dialMat = this._track(
      this._makeSurfaceMat({
        map: this.textures.compassDialMap,
        roughness: 0.25,
        metalness: 0.12,
      })
    );
    const dialMesh = new THREE.Mesh(dialGeom, dialMat);
    dialMesh.name = 'map-compass-dial';
    compassGroup.add(dialMesh);

    const mHitGeom = new THREE.BoxGeometry(1.72, 0.92, 1.38);
    mHitGeom.translate(0, 0.46, 0);
    mHitGeom.rotateY(boulderYaw);
    this._registerInteractable({
      propId: 'map',
      label: 'Topographical Map',
      subtitle: 'Trail atlas and camp map',
      hitboxGeom: mHitGeom,
      worldPos: boulderPos,
      anchorWorld: new THREE.Vector3(3.3, 0.98, -1.25),
      hoverMats: [parchmentMat, brassMat],
    });
  }

  _addGear(propId, label, subtitle, geometry, position, yaw, size) {
    const material = this._track(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const mesh = new THREE.Mesh(this._track(geometry), material);
    mesh.name = 'prop-' + propId;
    mesh.position.fromArray(position);
    mesh.rotation.y = yaw;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const center = mesh.position.clone();
    center.y += size[1]/2;
    this._registerInteractable({
      propId, label, subtitle, worldPos: center, anchorWorld: center, hoverMats: [material],
      hitboxGeom: new THREE.BoxGeometry(...size).rotateY(yaw),
    });
  }

  attachPug(model, loadDetail) {
    const spot = new THREE.Group();
    spot.name = 'prop-pug';
    spot.position.set(-0.40, 0, 2.42);
    spot.add(model);
    this.group.add(spot);

    spot.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const mats = new Set();
    model.traverse(child => {
      if (!child.isMesh) return;
      this._track(child.geometry);
      for (const mat of [child.material].flat()) mats.add(mat);
    });
    this._registerInteractable({
      propId: 'pug', label: 'Pug', subtitle: '',
      hitboxGeom: new THREE.BoxGeometry(size.x, size.y, size.z),
      worldPos: center, anchorWorld: center, hoverMats: [...mats].map(m => this._track(m)),
    });

    const shade = new THREE.Mesh(
      this._track(new THREE.PlaneGeometry(size.x * 1.9, size.z * 2)),
      this._track(new THREE.MeshBasicMaterial({
        map: this.textures.glowSprite, color: 0x150c06, opacity: .93, transparent: true, depthWrite: false,
      }))
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(center.x, .006, center.z);
    this.group.add(shade);
    let rig;
    model.traverse(child => {
      const poses = child.morphTargetDictionary;
      if (poses && ['listen', 'yawn', 'sleep'].every(name => name in poses)) rig = child;
    });
    this._pug = { model, loadDetail, rig, spot, attention: 0 };
  }

  createPugSpecimen() {
    const pug = this._pug;
    if (!pug) return null;
    // Each viewer owns its materials, while the decoded mesh stays cached.
    const copy = source => {
      const clone = source.clone();
      // The viewer always starts upright, even during a nap.
      clone.traverse(child => child.morphTargetInfluences?.fill(0));
      clone.traverse(child => {
        if (!child.isMesh) return;
        child.material = Array.isArray(child.material)
          ? child.material.map(m => m.clone()) : child.material.clone();
        for (const mat of [child.material].flat()) mat.emissive?.setHex(0);
      });
      return clone;
    };
    const specimen = new THREE.Group();
    const preview = copy(pug.model);
    specimen.add(preview);
    if (pug.loadDetail) specimen.loadDetail = async () => {
      pug.detail ??= pug.loadDetail().catch(error => {
        pug.detail = null;
        throw error;
      });
      return { preview, detail: copy(await pug.detail) };
    };
    return specimen;
  }

  getPropFocusPreset(propId) {
    const preset = PROP_FOCUS_PRESETS[propId] || PROP_FOCUS_PRESETS.campfire;
    return {
      position: [...preset.position],
      target: [...preset.target],
    };
  }

  getPropAnchorWorld(propId) {
    const stored = this._anchors.get(propId);
    if (stored) {
      return stored.clone();
    }
    if (propId === 'campfire') {
      return new THREE.Vector3(0, 0.75, 0);
    }
    return new THREE.Vector3(0, 0.75, 0);
  }

  setHoveredProp(propId) {
    this._hoveredPropId = propId || null;
  }

  setDaylight(day) {
    this.daylight = day;
    this.group.getObjectByName('prop-flashlight').visible = !day;
    for (const name of ['prop-bookshelf', 'prop-radio', 'prop-guitar', 'tent-poles-and-stakes', 'journal-leather-cover', 'dice-suede-pouch', 'dice-leather-tray-rim']) {
      this.group.getObjectByName(name).castShadow = day;
    }
  }

  setFlashlightOnLog(visibleBool) {
    const onLog = Boolean(visibleBool);
    this._flashlightOnLog = onLog;
    if (this._flashlightMeshGroup) {
      this._flashlightMeshGroup.visible = onLog;
    }
    if (this._flashlightRestCue) {
      this._flashlightRestCue.visible = !onLog;
    }

    // Update hitbox subtitle so hovering the resting spot explains holstering cleanly
    const hit = this.interactables.find((m) => m.userData?.propId === 'flashlight');
    if (hit && hit.userData) {
      hit.userData.subtitle = onLog
        ? 'Pick up to scan woods & sky'
        : 'Click spot to set UV flashlight down';
    }
  }

  /**
   * Computes a quaternion that places `faceValue` (1..20) flat upward (+Y) AND rotates it around Y
   * so the engraved numeral faces upright toward the dice tray close-up camera.
   */
  _computeUprightFaceQuaternion(faceValue, jitterRad = 0) {
    const faceNormal = this._d20Normals?.get(faceValue) || UP_VEC;
    const qAlign = new THREE.Quaternion().setFromUnitVectors(faceNormal, UP_VEC);

    const rawUp = this._d20UpAxes?.get(faceValue);
    if (!rawUp) {
      return qAlign.normalize();
    }

    const rotatedUp = rawUp.clone().applyQuaternion(qAlign);
    rotatedUp.y = 0;
    if (rotatedUp.lengthSq() < 1e-6) {
      return qAlign.normalize();
    }
    rotatedUp.normalize();

    // Camera looks horizontally from (2.30, 2.21) toward (2.46, 1.98) -> desired screen-up on XZ plane
    const desiredUp = new THREE.Vector3(0.57, 0, -0.82).normalize();
    const curAng = Math.atan2(rotatedUp.x, rotatedUp.z);
    const tgtAng = Math.atan2(desiredUp.x, desiredUp.z) + jitterRad;
    const qYaw = new THREE.Quaternion().setFromAxisAngle(UP_VEC, tgtAng - curAng);
    return qYaw.multiply(qAlign).normalize();
  }

  /**
   * Animates the 3D D20 tumbling/bouncing across its edges inside the leather tray and settling
   * with `targetValue` (1..20) facing `+Y` upright toward the viewer.
   */
  rollD20(targetValue = null, onComplete = null) {
    if (!this._d20Mesh || this._d20Roll.active) {
      return false;
    }

    let finalValue = Number(targetValue);
    if (!Number.isInteger(finalValue) || finalValue < 1 || finalValue > 20) {
      finalValue = 1 + Math.floor(Math.random() * 20);
    }

    // Tiny natural resting angle variance (±10°) while keeping numeral cleanly upright & readable
    const jitter = (Math.random() - 0.5) * 0.34;
    const qEnd = this._computeUprightFaceQuaternion(finalValue, jitter);

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this._d20Roll.active = true;
    this._d20Roll.elapsed = 0;
    this._d20Roll.startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._d20Roll.duration = reducedMotion ? 0.16 : 1.25;
    this._d20Roll.targetValue = finalValue;
    this._d20Roll.startQuat.copy(this._d20Mesh.quaternion);
    this._d20Roll.endQuat.copy(qEnd);
    this._d20Roll.spinAxis
      .set(0.55 + Math.random() * 0.7, 0.22 + Math.random() * 0.45, 0.5 + Math.random() * 0.7)
      .normalize();
    this._d20Roll.spinSpeed = reducedMotion ? 4.0 : 19.5 + Math.random() * 5.5;
    const hopAng = Math.random() * Math.PI * 2;
    this._d20Roll.hopDir.set(Math.cos(hopAng), Math.sin(hopAng));
    this._d20Roll.onComplete = typeof onComplete === 'function' ? onComplete : null;

    return true;
  }

  /**
   * Binds shared `uvUniforms` from `src/scene/uvSystem.js` to all prop UV-ink overlays.
   */
  attachUvUniforms(uvUniforms) {
    if (!uvUniforms) return;
    this._uvUniforms = uvUniforms;

    const keys = [
      'uUvActive',
      'uUvOrigin',
      'uUvDir',
      'uUvCosOuter',
      'uUvCosInner',
      'uUvRange',
      'uTime',
    ];
    for (const mat of this._uvMaterials) {
      for (const k of keys) {
        if (uvUniforms[k]) {
          mat.uniforms[k] = uvUniforms[k];
        }
      }
      mat.uniformsNeedUpdate = true;
    }
    const uvOn = (this._uvUniforms.uUvActive?.value || 0) > 0.01;
    for (const mesh of this._uvMeshes) {
      mesh.visible = uvOn;
    }
  }

  _animatePug(dt, elapsed, reduced) {
    const pug = this._pug;
    if (!pug?.rig) return;
    const weights = pug.rig.morphTargetInfluences;
    const poses = pug.rig.morphTargetDictionary;
    if (reduced) {
      weights.fill(0);
      pug.spot.scale.y = 1;
      return;
    }
    // Overlapping smooth ramps keep the head's full range within the rig.
    const t = elapsed % 74;
    const ease = THREE.MathUtils.smoothstep;
    const attention = this._hoveredPropId === 'pug' ? 1 : 0;
    pug.attention = THREE.MathUtils.damp(pug.attention, attention, 4, dt);
    const nap = ease(t, 24, 26) - ease(t, 56, 57.6);
    const yawn = ease(t, 20, 21.2) - ease(t, 21.7, 22.6);
    const tilt = ease(t, 4, 4.55) - ease(t, 6.3, 7);
    weights[poses.sleep] = nap * (1 - pug.attention);
    weights[poses.yawn] = yawn * (1 - pug.attention);
    weights[poses.listen] = tilt + (1 - tilt) * pug.attention;
    pug.spot.scale.y = 1 + .012 * Math.sin(elapsed * 2.05);
  }

  update(dt, elapsed, reduced) {
    this._animatePug(dt, elapsed, reduced);
    // 0. Toggle UV ink overlay draw calls cleanly based on UV beam state
    const uvActive = (this._uvUniforms.uUvActive?.value || 0) > 0.01;
    for (const mesh of this._uvMeshes) {
      mesh.visible = uvActive;
    }

    // 1. Subtle breathing glow on tent lantern
    if (this._lanternLight && this._lanternGlassMat) {
      const tentHover = this._hoverTargets.get('tent')?.level || 0;
      const sway = 0.94 + 0.06 * Math.sin(elapsed * 2.7) + 0.03 * Math.cos(elapsed * 5.9);
      this._lanternLight.intensity = this.daylight ? 0 : (2.2 + tentHover * 0.85) * sway;
      this._lanternGlassMat.emissiveIntensity = this.daylight ? 0 : (2.3 + tentHover * 0.9) * sway;
    }

    // 2. Smooth hover highlight rim & subtle tactile lift cue
    const hoverRate = 1 - Math.exp(-Math.min(0.1, dt) * 10);
    const warmEmissive = new THREE.Color(0x523114);
    const uvHoverEmissive = new THREE.Color(0x3a2068);

    for (const [propId, entry] of this._hoverTargets.entries()) {
      const target = this._hoveredPropId === propId ? 1 : 0;
      entry.level += (target - entry.level) * hoverRate;

      const tint = propId === 'flashlight' ? uvHoverEmissive : warmEmissive;
      for (const mat of entry.materials) {
        if (mat && mat.emissive) {
          if (propId === 'tent') {
            mat.emissiveIntensity = (this.daylight ? 0 : 0.24) + entry.level * 0.48;
          } else if (propId === 'flashlight' && mat.color && mat.color.getHex() === 0x7c4dff) {
            mat.emissiveIntensity = 1.25 + entry.level * 0.95;
          } else {
            mat.emissive.copy(tint).multiplyScalar(entry.level * 0.65);
          }
        }
      }
    }

    if (this._journalVisualGroup) {
      const jl = this._hoverTargets.get('journal')?.level || 0;
      this._journalVisualGroup.position.y = this._journalBaseY + jl * 0.022;
    }

    if (this._compassGroup) {
      const ml = this._hoverTargets.get('map')?.level || 0;
      this._compassGroup.position.y = this._compassBaseY + ml * 0.012;
    }

    // Pulse resting spot cue ring when flashlight is held in hand
    if (this._flashlightRestCue && this._flashlightRestCue.visible) {
      const pulse = 0.32 + 0.24 * Math.sin(elapsed * 3.5);
      this._flashlightRestCue.material.opacity = pulse;
      const sc = 0.96 + 0.08 * Math.sin(elapsed * 3.5);
      this._flashlightRestCue.scale.set(sc, sc, 1);
    }

    // 3. Physical D20 edge-tumble, 3 diminishing bounces across the leather tray, and crisp settle
    if (this._d20Roll.active && this._d20Mesh) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const wallElapsed = this._d20Roll.startMs ? Math.max(0, (nowMs - this._d20Roll.startMs) / 1000) : 0;
      this._d20Roll.elapsed = Math.max(this._d20Roll.elapsed + dt, wallElapsed);
      const t = Math.min(1, this._d20Roll.elapsed / Math.max(0.05, this._d20Roll.duration));

      // Three damped parabolic bounces across the emerald felt
      let hopY = 0;
      if (t < 0.46) {
        const u = t / 0.46;
        hopY = Math.sin(u * Math.PI) * 0.22;
      } else if (t < 0.74) {
        const u = (t - 0.46) / 0.28;
        hopY = Math.sin(u * Math.PI) * 0.082;
      } else if (t < 0.91) {
        const u = (t - 0.74) / 0.17;
        hopY = Math.sin(u * Math.PI) * 0.026;
      } else {
        const u = (t - 0.91) / 0.09;
        hopY = Math.sin(u * Math.PI) * 0.006;
      }

      // Sweep across the tray from rim toward center so it physically rolls across the felt
      const decel = Math.pow(1 - t, 1.55);
      const lateral = Math.sin(t * Math.PI * 2.35) * decel * 0.115;
      const sideJitter = Math.sin(t * Math.PI * 2.1) * decel * 0.045;
      this._d20Mesh.position.set(
        this._d20RestPos.x + this._d20Roll.hopDir.x * lateral - this._d20Roll.hopDir.y * sideJitter,
        this._d20RestPos.y + hopY,
        this._d20RestPos.z + this._d20Roll.hopDir.y * lateral + this._d20Roll.hopDir.x * sideJitter
      );

      this._dieShadow.position.x = this._d20Mesh.position.x + 0.014;
      this._dieShadow.position.z = this._d20Mesh.position.z - 0.012;
      this._dieShadow.material.opacity = 0.9 / (1 + 22 * hopY);

      // Tumble energetically over edges first, shifting spin slightly on each bounce, then settle cleanly
      if (t < 0.62) {
        const dAngle = this._d20Roll.spinSpeed * dt * (1 - t * 0.48);
        const wobbleAxis = this._d20Roll.spinAxis.clone();
        wobbleAxis.x += Math.sin(t * 14.0) * 0.28;
        wobbleAxis.z += Math.cos(t * 11.0) * 0.28;
        wobbleAxis.normalize();
        const dq = new THREE.Quaternion().setFromAxisAngle(wobbleAxis, dAngle);
        this._d20Mesh.quaternion.premultiply(dq).normalize();
      } else {
        const settleT = (t - 0.62) / 0.38;
        const ease = 1 - Math.pow(1 - settleT, 3);
        this._d20Mesh.quaternion.slerp(this._d20Roll.endQuat, Math.min(1, ease * 0.48 + 0.14));
      }

      if (t >= 1) {
        this._d20Roll.active = false;
        this._d20Mesh.position.copy(this._d20RestPos);
        this._d20Mesh.quaternion.copy(this._d20Roll.endQuat);
        this._d20CurrentValue = this._d20Roll.targetValue;
        const cb = this._d20Roll.onComplete;
        this._d20Roll.onComplete = null;
        if (cb) {
          cb(this._d20CurrentValue);
        }
      }
    }
  }

  dispose() {
    this.scene.remove(this.group);
    for (const item of this._disposables) {
      if (item && typeof item.dispose === 'function') {
        item.dispose();
      }
    }
    this._disposables.length = 0;
    this.interactables.length = 0;
    this._anchors.clear();
    this._hoverTargets.clear();
    this._uvMaterials.length = 0;
    this._uvMeshes.length = 0;
    if (this._ownsTextures && this.textures) {
      this.textures.dispose();
    }
  }
}
