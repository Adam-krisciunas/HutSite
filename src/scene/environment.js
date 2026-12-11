import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCampTextures } from './textures.js';

function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function angularDiffDeg(a, b) {
  let d = ((a - b + 540) % 360) - 180;
  return Math.abs(d);
}

/**
 * Shared terrain height function:
 * - Perfectly level (y = 0) across the central camp clearing (r <= 5.0) so campfire & all 5 hero props sit flush.
 * - Gentle organic mossy bowl rising softly toward the pine treeline (r > 5.2).
 */
export function getTerrainHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r <= 5.0) return 0;

  const t = Math.min(1, (r - 5.0) / 22.0);
  const smooth = t * t * (3 - 2 * t);
  const bowl = smooth * 1.95;
  const undulation =
    (Math.sin(x * 0.22 + 0.6) * Math.cos(z * 0.19 - 0.4) * 0.34 +
      Math.sin(x * 0.47 - z * 0.38) * 0.14) *
    Math.min(1, (r - 5.0) / 7.5);
  return Math.max(-0.08, bowl + undulation);
}

/**
 * Normalizes a geometry for safe merging (non-indexed, position + normal + uv).
 */
function prepForMerge(geom) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Remove extraneous attributes if any so mergeGeometries never mismatches
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

// Each whorl has a drooping outer ring, a crown and a dark underside. Rotate
// successive rings so the branch tips do not line up into vertical columns.
function buildPineCanopy() {
  const positions = [];
  const colors = [];
  const indices = [];
  const tiers = [
    { y: 1.44, height: 2.65, radius: 1.85, tips: 10, color: 0x416656 },
    { y: 2.96, height: 2.61, radius: 1.50, tips: 10, color: 0x4a7464 },
    { y: 4.52, height: 2.51, radius: 1.11, tips: 9, color: 0x577e71 },
    { y: 6.05, height: 1.98, radius: 0.71, tips: 8, color: 0x5c8d7c },
  ];
  for (const [tier, { y, height, radius, tips, color }] of tiers.entries()) {
    const needle = new THREE.Color(color);
    const tip = positions.length / 3;
    positions.push(0.035 * tier, y + height, -0.025 * tier, 0, y + 0.20, 0);
    colors.push(needle.r, needle.g, needle.b, needle.r * 0.48, needle.g * 0.48, needle.b * 0.48);
    for (let i = 0; i < tips; i++) {
      const angle = (i / tips) * Math.PI * 2 + tier * 1.17;
      const reach = radius * (1 + 0.12 * Math.cos(angle * 3) + 0.08 * Math.sin(angle * 5));
      const droop = 0.16 * Math.cos(angle * 3 - tier);
      positions.push(reach * Math.cos(angle), y - droop, reach * Math.sin(angle));
      colors.push(needle.r * 0.81, needle.g * 0.82, needle.b * 0.78);
      // Cut deep notches between sprays instead of a continuous conical skirt.
      const notch = angle + Math.PI / tips;
      positions.push(reach * 0.60 * Math.cos(notch), y + 0.55 - droop, reach * 0.60 * Math.sin(notch));
      colors.push(needle.r * 0.61, needle.g * 0.67, needle.b * 0.73);
      const here = tip + 2 + i * 2;
      const next = tip + 2 + ((i + 1) % tips) * 2;
      indices.push(tip, here + 1, here, tip, next, here + 1);
      // Only the bottom skirt is visible from beneath the treeline.
      if (tier === 0) indices.push(tip + 1, here, here + 1, tip + 1, here + 1, next);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class CampEnvironment {
  constructor(scene, textures = null) {
    this.scene = scene;
    this._ownsTextures = !textures;
    this.textures = textures || createCampTextures();

    this.group = new THREE.Group();
    this.group.name = 'camp-environment';
    this.scene.add(this.group);

    this._disposables = [];
    this._fireflyBase = null;
    this._fireflySeeds = null;
    this._fireflyPoints = null;
    this._fireflyCount = 56;

    this._buildGround();
    this._buildForestPines();
    this._buildMountainRidge();
    this._buildScatteredRocks();
    this._buildFernTufts();
    this._buildGrass();
    this._buildFireflies();
  }

  _track(obj) {
    this._disposables.push(obj);
    return obj;
  }

  _buildGround() {
    // Subdivided ground so clearing edge rises smoothly with natural vertex coloring
    const radius = 40;
    const rings = 40;
    const segs = 48;
    const geom = new THREE.PlaneGeometry(radius * 2, radius * 2, segs, rings);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmpColor = new THREE.Color();
    const fireEarth = new THREE.Color(0xffd5a1);
    const clearingMoss = new THREE.Color(0xbcbca8);
    const deepForest = new THREE.Color(0x6b8081);

    for (let i = 0; i < pos.count; i++) {
      // Concentrate vertices around the props where contact shading matters.
      const x = pos.getX(i) * (0.28 + 0.72 * Math.abs(pos.getX(i)) / radius);
      const z = pos.getZ(i) * (0.28 + 0.72 * Math.abs(pos.getZ(i)) / radius);
      pos.setXYZ(i, x, getTerrainHeight(x, z), z);
      geom.attributes.uv.setXY(i, 0.5 + x / (2 * radius), 0.5 - z / (2 * radius));

      const r = Math.hypot(x, z);
      const noise = Math.sin(x * 0.65) * Math.cos(z * 0.55) * 0.5 + 0.5;

      if (r < 2.2) {
        tmpColor.copy(fireEarth).lerp(clearingMoss, Math.min(1, r / 2.2));
      } else if (r < 11.0) {
        const k = (r - 2.2) / 8.8;
        tmpColor.copy(clearingMoss).lerp(deepForest, k * 0.55 + noise * 0.14);
      } else {
        const k = Math.min(1, (r - 11.0) / 16.0);
        tmpColor.copy(deepForest).multiplyScalar(1.0 - k * 0.35 + noise * 0.08);
      }

      // Soft contact shading under the props also works with shadows disabled.
      const shade = (cx, cz, rx, rz) => Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));
      tmpColor.multiplyScalar(1 - 0.85 * Math.max(
        shade(-3.6, -2.2, 1.7, 1.6), shade(-2.1, 2.2, 1.5, 0.65),
        shade(2.45, 1.95, 0.8, 0.8), shade(3.3, -1.25, 1.2, 1.0)
      ));
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshLambertMaterial({
      map: this.textures.groundMap,
      vertexColors: true,
    });

    const ground = new THREE.Mesh(geom, mat);
    ground.name = 'clearing-ground';
    ground.receiveShadow = true;
    this.group.add(ground);

    this._track(geom);
    this._track(mat);
  }

  _buildForestPines() {
    // Bearings (0° = North = -Z, clockwise toward East = +X) where M3 places woods easter eggs.
    // Keep clean viewing corridors at r = 9.5..13.5 while flanking them naturally with pine trunks.
    const alcoveBearings = [
      { deg: 348, halfWidth: 7.5 }, // Dark Angels sentinel
      { deg: 22, halfWidth: 7.5 },  // Adeptus Custodes guardian
      { deg: 52, halfWidth: 6.0 },  // Barred owl
      { deg: 105, halfWidth: 6.5 }, // Black-tailed deer
      { deg: 162, halfWidth: 6.0 }, // Red fox
      { deg: 248, halfWidth: 6.5 }, // Coastal bobcat
      { deg: 280, halfWidth: 6.0 }, // Great horned owl
      { deg: 6, halfWidth: 4.5 },   // Foxfire north roots
      { deg: 84, halfWidth: 4.5 },  // Foxfire east hollow
      { deg: 215, halfWidth: 4.5 }, // Foxfire west fern
    ];

    const rng = createRng(409611);
    const placements = [];

    // 1. Deliberate framing trunks on both sides of the two hero sentinel alcoves (348° & 22°)
    const heroFraming = [
      { deg: 339.5, r: 10.6, scale: 1.16 },
      { deg: 356.5, r: 10.9, scale: 1.12 },
      { deg: 13.5, r: 10.8, scale: 1.18 },
      { deg: 30.5, r: 10.5, scale: 1.1 },
    ];
    for (const f of heroFraming) {
      const rad = THREE.MathUtils.degToRad(f.deg);
      const x = Math.sin(rad) * f.r;
      const z = -Math.cos(rad) * f.r;
      placements.push({
        x,
        z,
        y: getTerrainHeight(x, z),
        scaleXZ: f.scale * (0.94 + rng() * 0.12),
        scaleY: f.scale * (1.02 + rng() * 0.16),
        rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.04,
        tiltZ: (rng() - 0.5) * 0.04,
        shade: 0.85 + rng() * 0.25,
      });
    }

    // 2. Inner treeline ring + mid & outer forest depth (total 92 stylized pines)
    const targetTrees = 92;
    let attempts = 0;
    while (placements.length < targetTrees && attempts < 1400) {
      attempts++;
      const ringBias = rng();
      const r =
        ringBias < 0.34
          ? 9.6 + rng() * 4.2   // inner clearing perimeter
          : ringBias < 0.72
            ? 13.8 + rng() * 5.6 // mid forest belt
            : 19.4 + rng() * 6.8; // deep treeline silhouette

      const deg = rng() * 360;

      // Respect alcove sightlines along the inner perimeter so M3 easter eggs peek cleanly between trunks
      if (r < 14.2) {
        let blocked = false;
        for (const alc of alcoveBearings) {
          if (angularDiffDeg(deg, alc.deg) < alc.halfWidth) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
      }

      const rad = THREE.MathUtils.degToRad(deg);
      const x = Math.sin(rad) * r;
      const z = -Math.cos(rad) * r;

      // Minimum spacing between tree trunks so they never intersect awkwardly
      const minSpacing = r < 14 ? 2.45 : 2.15;
      let tooClose = false;
      for (const p of placements) {
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < minSpacing * minSpacing) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const baseScale = 0.84 + rng() * 0.58 + (r > 18 ? 0.18 : 0);
      placements.push({
        x,
        z,
        y: getTerrainHeight(x, z),
        scaleXZ: baseScale * (0.88 + rng() * 0.24),
        scaleY: baseScale * (0.94 + rng() * 0.32),
        rotY: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.055,
        tiltZ: (rng() - 0.5) * 0.055,
        shade: 0.78 + rng() * 0.36,
      });
    }

    const count = placements.length;

    // Geometry 1: Tapered cedar trunks
    const trunkGeom = new THREE.CylinderGeometry(0.11, 0.28, 4.4, 7, 1, true);
    trunkGeom.translate(0, 2.1, 0);
    const trunkMat = new THREE.MeshLambertMaterial({
      map: this.textures.barkMap,
      color: 0xffeddd,
    });

    const canopyGeom = buildPineCanopy();
    const canopyMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const trunkMesh = new THREE.InstancedMesh(trunkGeom, trunkMat, count);
    const canopyMesh = new THREE.InstancedMesh(canopyGeom, canopyMat, count);
    trunkMesh.name = 'forest-pine-trunks';
    canopyMesh.name = 'forest-pine-canopy';
    trunkMesh.receiveShadow = true;
    canopyMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y - 0.15, p.z);
      dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
      dummy.scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
      dummy.updateMatrix();

      trunkMesh.setMatrixAt(i, dummy.matrix);
      canopyMesh.setMatrixAt(i, dummy.matrix);

      // Subtle natural per-tree hue/value variation
      color.setHSL(0.07 + (rng() - 0.5) * 0.02, 0.24, 0.62 * p.shade);
      trunkMesh.setColorAt(i, color);

      color.setHSL(0.39 + (rng() - 0.5) * 0.04, 0.24 + rng() * 0.10, 0.57 * p.shade);
      canopyMesh.setColorAt(i, color);
    }

    this.group.add(trunkMesh, canopyMesh);
    this._track(trunkGeom);
    this._track(trunkMat);
    this._track(canopyGeom);
    this._track(canopyMat);
  }

  _buildMountainRidge() {
    // 360° distant Cascade mountain ridge silhouette around horizon (r = 52..60)
    const segs = 96;
    const radius = 55;
    const geom = new THREE.CylinderGeometry(radius, radius + 5, 18, segs, 3, true);
    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const lowCol = new THREE.Color(0x070c14);
    const peakCol = new THREE.Color(0x162236);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ang = Math.atan2(vz, vx);

      // Multi-octave jagged alpine silhouette along upper vertices
      const ridge =
        Math.sin(ang * 3 + 0.4) * 4.5 +
        Math.cos(ang * 7 - 1.1) * 2.8 +
        Math.sin(ang * 13 + 2.2) * 1.45 +
        Math.abs(Math.sin(ang * 5 - 0.3)) * 3.2;

      const normY = (vy + 9) / 18; // 0 at bottom, 1 at top
      const finalY = -1.5 + normY * (7.5 + ridge);
      const radPull = 1.0 + Math.sin(ang * 5) * 0.06;
      pos.setXYZ(i, vx * radPull, finalY, vz * radPull);

      tmp.copy(lowCol).lerp(peakCol, Math.pow(Math.max(0, normY), 1.35));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: true,
    });

    const ridge = new THREE.Mesh(geom, mat);
    ridge.name = 'distant-mountain-ridge';
    this.group.add(ridge);

    this._track(geom);
    this._track(mat);
  }

  _buildScatteredRocks() {
    const rng = createRng(519201);
    const rockGeom = new THREE.DodecahedronGeometry(0.42, 0);
    const pos = rockGeom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = 0.84 + 0.24 * Math.sin(x * 5.2 + y * 3.7) * Math.cos(z * 4.9);
      pos.setXYZ(i, x * n * 1.18, y * n * 0.68, z * n);
    }
    rockGeom.computeVertexNormals();

    const rockMat = new THREE.MeshLambertMaterial({
      map: this.textures.stoneMap,
      color: 0xdde7d9,
    });

    const count = 28;
    const rocks = new THREE.InstancedMesh(rockGeom, rockMat, count);
    rocks.name = 'clearing-mossy-rocks';
    rocks.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.3;
      const r = 5.4 + rng() * 6.6;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getTerrainHeight(x, z);
      const sx = 0.55 + rng() * 1.15;
      const sy = 0.45 + rng() * 0.85;
      const sz = 0.55 + rng() * 1.1;

      dummy.position.set(x, y + sy * 0.14, z);
      dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);

      const shade = 0.72 + rng() * 0.36;
      color.setRGB(shade * 0.94, shade * 1.0, shade * 0.94);
      rocks.setColorAt(i, color);
    }

    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;

    this.group.add(rocks);
    this._track(rockGeom);
    this._track(rockMat);
  }

  _buildFernTufts() {
    const rng = createRng(637189);
    // Build a 6-frond radial sword-fern tuft merged into a single geometry
    const fronds = [];
    const frondCount = 6;
    for (let f = 0; f < frondCount; f++) {
      const frond = new THREE.PlaneGeometry(0.18, 0.68, 1, 10);
      const pos = frond.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const t = Math.max(0, Math.min(1, (vy + 0.34) / 0.68)); // 0 at base, 1 at tip
        const taper = Math.sin(Math.pow(t, 0.75) * Math.PI);
        const archZ = t * 0.42;
        const archY = Math.sin(t * Math.PI * 0.68) * 0.46;
        pos.setXYZ(i, vx * (0.035 + taper * (Math.round(t * 10) % 2 ? 1.15 : 0.42)), archY, archZ);
      }
      frond.rotateY((f / frondCount) * Math.PI * 2 + (f % 2) * 0.18);
      frond.computeVertexNormals();
      fronds.push(prepForMerge(frond));
      frond.dispose();
    }

    const fernGeom = mergeGeometries(fronds, false);
    for (const f of fronds) f.dispose();

    const fernMat = new THREE.MeshLambertMaterial({
      color: 0x9db790,
      side: THREE.DoubleSide,
    });

    const count = 48;
    const ferns = new THREE.InstancedMesh(fernGeom, fernMat, count);
    ferns.name = 'clearing-fern-tufts';
    ferns.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const r = 5.2 + rng() * 7.8;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getTerrainHeight(x, z);
      const sc = 0.75 + rng() * 0.85;

      dummy.position.set(x, y - 0.03, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc * (0.85 + rng() * 0.35), sc);
      dummy.updateMatrix();
      ferns.setMatrixAt(i, dummy.matrix);

      color.setHSL(0.31 + (rng() - 0.5) * 0.05, 0.34 + rng() * 0.14, 0.2 + rng() * 0.12);
      ferns.setColorAt(i, color);
    }

    ferns.instanceMatrix.needsUpdate = true;
    if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;

    this.group.add(ferns);
    this._track(fernGeom);
    this._track(fernMat);
  }

  _buildGrass() {
    // Scattered fans of grass break up the boundary between moss and the fire pit.
    const random = createRng(7863);
    const positions = [], colors = [];
    for (let i = 0; i < 11; i++) {
      const angle = random() * 2 * Math.PI;
      const x = Math.cos(angle), z = Math.sin(angle);
      const reach = 0.08 + 0.16 * random();
      const height = 0.09 + 0.18 * random();
      positions.push(x * 0.08 - 0.018 * z, 0, z * 0.08 + 0.018 * x,
        x * reach, height, z * reach, x * 0.08 + 0.018 * z, 0, z * 0.08 - 0.018 * x);
      colors.push(0.08, 0.11, 0.03, 0.51, 0.55, 0.17, 0.12, 0.16, 0.04);
    }
    const geometry = this._track(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const material = this._track(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }));
    const meadow = new THREE.InstancedMesh(geometry, material, 225);
    meadow.name = 'clearing-grasses';
    const tuft = new THREE.Object3D();
    let visibleCount = 0;
    for (let i = 0; i < meadow.count; i++) {
      const a = random() * Math.PI * 2;
      const r = 2.3 + random() * 9.4;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      tuft.position.set(x, getTerrainHeight(x, z) - 0.018, z);
      tuft.rotation.y = random() * Math.PI * 2;
      tuft.scale.setScalar((0.6 + random()) * Math.min(1, r / 6));
      tuft.updateMatrix();
      if (Math.hypot(x + 3.6, z + 2.2) < 1.87) continue;
      meadow.setMatrixAt(visibleCount++, tuft.matrix);
    }
    meadow.count = visibleCount;
    this.group.add(meadow);
    this._track(meadow);
  }

  _buildFireflies() {
    const rng = createRng(774123);
    const count = this._fireflyCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);

    const warmGold = new THREE.Color(0xf6df82);
    const softLime = new THREE.Color(0xc8ec78);
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const r = 3.2 + rng() * 8.8;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getTerrainHeight(x, z) + 0.55 + rng() * 2.15;

      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      seeds[i * 4] = rng() * Math.PI * 2;     // phase
      seeds[i * 4 + 1] = 0.45 + rng() * 0.65; // drift speed
      seeds[i * 4 + 2] = 0.25 + rng() * 0.45; // orbit radius
      seeds[i * 4 + 3] = 0.7 + rng() * 1.4;   // blink speed

      tmp.copy(warmGold).lerp(softLime, rng() * 0.55);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: this.textures.glowSprite,
      size: 0.125,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geom, mat);
    points.name = 'clearing-fireflies';
    this.group.add(points);

    this._fireflyBase = base;
    this._fireflySeeds = seeds;
    this._fireflyPoints = points;
    this._track(geom);
    this._track(mat);
  }

  update(_dt, elapsed, quality = 'auto') {
    if (!this._fireflyPoints) return;

    const geom = this._fireflyPoints.geometry;
    const pos = geom.attributes.position;
    const col = geom.attributes.color;
    const activeCount = quality === 'eco' ? Math.floor(this._fireflyCount * 0.5) : this._fireflyCount;
    geom.setDrawRange(0, activeCount);

    for (let i = 0; i < activeCount; i++) {
      const bx = this._fireflyBase[i * 3];
      const by = this._fireflyBase[i * 3 + 1];
      const bz = this._fireflyBase[i * 3 + 2];

      const phase = this._fireflySeeds[i * 4];
      const speed = this._fireflySeeds[i * 4 + 1];
      const amp = this._fireflySeeds[i * 4 + 2];
      const blink = this._fireflySeeds[i * 4 + 3];

      const t = elapsed * speed + phase;
      pos.setXYZ(
        i,
        bx + Math.sin(t) * amp,
        by + Math.sin(t * 1.4 + phase) * 0.24,
        bz + Math.cos(t * 0.85) * amp
      );

      // Gentle breathing glow pulse
      const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * blink + phase * 2.1), 2.0);
      col.setXYZ(i, 0.94 * pulse, 0.88 * pulse, 0.46 * pulse);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.group);
    for (const item of this._disposables) {
      if (item && typeof item.dispose === 'function') {
        item.dispose();
      }
    }
    this._disposables.length = 0;
    if (this._ownsTextures && this.textures) {
      this.textures.dispose();
    }
  }
}
