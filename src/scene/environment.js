import { VisibleInstances } from './visibleInstances.js';
import { SeasonalDetails } from './seasonalDetails.js';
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

// A spiral of paired branch planes. One instance per tree, with a folded
// cross-section so the needled sprays still read when seen from underneath.
function buildPineCanopy() {
  const rng = createRng(7317);
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i < 55; i++) {
    const t = i / 55;
    const h = 2.44 + 5.42 * t;
    const a = i * 2.39996 + rng() * 0.36;
    const length = (0.22 + 1.88 * (1 - t ** 1.48)) * (0.79 + 0.36 * rng());
    const droop = -0.55 + t * 0.89 + rng() * 0.29;
    const roll = (rng() - 0.5) * 1.05;
    const start = positions.length / 3;
    for (const k of [-1, 0, 1]) {
      const side = k * length * 0.38;
      for (const end of [0, 1]) {
        const radius = length * end;
        const y = h + droop * end + side * roll - Math.abs(side) * 0.61;
        positions.push(radius * Math.cos(a) - side * Math.sin(a), y, radius * Math.sin(a) + side * Math.cos(a));
        uvs.push((k + 1) * 0.5, end);
      }
    }
    for (const j of [start, start + 2]) indices.push(j, j + 2, j + 1, j + 2, j + 3, j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class CampEnvironment {
  constructor(scene, textures = null, secrets = [], season = 'Summer') {
    this.scene = scene;
    this._ownsTextures = !textures;
    this.textures = textures || createCampTextures();

    this.group = new THREE.Group();
    this.group.name = 'camp-environment';
    this.scene.add(this.group);

    this._disposables = [];
    this._moteBase = null;
    this._moteSeeds = null;
    this._motePoints = null;
    this._moteCount = 56;

    this._snowCover = { value: 0 };
    this._buildGround();
    this._buildForestPines(secrets);
    this._buildMountainRidge();
    this._distanceHaze = { value: 0 };
    for (const name of ['distant-mountain-ridge', 'valley-firs', 'baldy-mountain-peak']) {
      this._applyDistanceHaze(this.group.getObjectByName(name).material);
    }
    this._buildScatteredRocks();
    this._buildFernTufts(secrets);
    this._buildGrass();
    this._buildMotes();
    this.details = this._track(new SeasonalDetails(this.group, getTerrainHeight, createRng(4931)));
    this.view = new THREE.Matrix4();
    this.previousView = new THREE.Matrix4();
    this.frustum = new THREE.Frustum();
    this.staticBatches = [
      ...this.details.staticBatches,
      ...['forest-pine-trunks', 'forest-pine-canopy', 'clearing-fern-tufts',
        'clearing-mossy-rocks', 'clearing-grasses'].map(name =>
        new VisibleInstances(this.group.getObjectByName(name), name === 'forest-pine-canopy' ? .6 : 0)),
    ];
    this.setSeason(season);
  }

  _track(obj) {
    this._disposables.push(obj);
    return obj;
  }

  _buildGround() {
    // Subdivided ground so clearing edge rises smoothly with natural vertex coloring
    const radius = 40;
    const rings = 56;
    const segs = 64;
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

    // Mix before vertex colours so the shadows beneath gear survive snow.
    // Use world positions so the melt line stays put when texture tiling changes.
    mat.onBeforeCompile = shader => {
      shader.uniforms.snowCover = this._snowCover;
      shader.vertexShader = 'varying vec2 groundXZ;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n groundXZ = position.xz;'
      );
      shader.fragmentShader = 'uniform float snowCover; varying vec2 groundXZ;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>', `#include <map_fragment>
        if (snowCover > .001) {
          float grain = clamp(dot(diffuseColor.rgb,vec3(1.5,2.,.8)),0.,1.);
          float drift = sin(groundXZ.x*3.1+sin(groundXZ.y*2.3))*.14 + grain*.64;
          float ripple = sin(groundXZ.x*8.+sin(groundXZ.y*11.))*sin(groundXZ.y*7.);
          float edge = length(groundXZ)+drift + .063*ripple;
          float melt = smoothstep(1.55,2.55,edge);
          float cover = smoothstep(.46,.85,snowCover + drift*.55);
          vec3 ice = vec3(.63,.76,.91)*(.76+.42*grain+.04*ripple);
          diffuseColor.rgb = mix(diffuseColor.rgb, ice, melt*cover);
        }`
      );
    };
    const ground = new THREE.Mesh(geom, mat);
    ground.name = 'clearing-ground';
    ground.receiveShadow = true;
    this.group.add(ground);

    this._track(geom);
    this._track(mat);
  }

  setSeason(season) {
    this.season = season;
    this.details.setSeason(season);
    this._snowCover.value = season === 'Winter' ? .71 : 0;
    this.setDaylight(this.daylight ?? false);
  }

  setDaylight(day) {
    this.daylight = day;
    this.viewDirty = true;
    const winter = this.season === 'Winter', autumn = this.season === 'Autumn';
    const summer = this.season === 'Summer';
    this._motePoints.visible = !day && !winter;
    const motes = this._motePoints.geometry.attributes.color;
    motes.array.set(this._moteColors);
    motes.needsUpdate = true;
    this._motePoints.material.size = summer ? .176 : .075;
    this._motePoints.material.color.setHex(summer ? 0xffee64 : 0xffffff);
    this.textures.groundMap.repeat.setScalar(day ? 18 : 10);
    const grass = this.group.getObjectByName('clearing-grasses');
    grass.visible = !winter;
    grass.material.color.setHex(autumn ? 0xffad52 : day ? 0xb7cd82 : 0xffffff);
    this.group.getObjectByName('clearing-fern-tufts').visible = !winter;
    for (const name of ['forest-pine-canopy', 'forest-pine-trunks', 'clearing-mossy-rocks']) {
      this.group.getObjectByName(name).castShadow = day;
    }
    const needles = this.group.getObjectByName('forest-pine-canopy').material;
    needles.alphaTest = day ? 0.47 : 0.28;
    needles.color.setRGB(...(day ? [1.08, 1.04, 0.84] : [1, 1, 1]));
    const ground = this.group.getObjectByName('clearing-ground').material.color;
    ground.setRGB(...(day ? [1.78, 1.94, 1.63] : [1, 1, 1]));
    if (autumn) ground.multiply(new THREE.Color(1.7,.79,.54));
    if (winter && day) ground.setRGB(.73,.82,.97);
    if (this.season === 'Spring') ground.multiply(new THREE.Color(.92,1.32,1.04));

    // Extend the far treeline around the clearing where daytime haze
    // would otherwise expose the edge of the terrain.
    if (day && !this._farWoods) this._buildFarWoods();
    if (this._farWoods) this._farWoods.visible = day;
    if (day && !this._contacts) this._buildDayContacts();
    if (this._contacts) this._contacts.visible = day;

    // The distant landscape is painted directly into the geometry, so it
    // needs its own atmospheric perspective beyond the lit forest.
    for (const name of ['distant-mountain-ridge', 'valley-firs', 'baldy-mountain-peak']) {
      const { geometry, userData } = this.group.getObjectByName(name);
      const { color, position } = geometry.attributes;
      userData.nightColors ??= color.array.slice();
      color.array.set(userData.nightColors);
      if (day) {
        const base = new THREE.Color(), tone = new THREE.Color();
        const granite = new THREE.Color(0xffdfb7), slope = new THREE.Color(0x658491);
        for (let i = 0; i < color.count; i++) {
          tone.fromBufferAttribute(color, i);
          if (name === 'baldy-mountain-peak') {
            const timber = THREE.MathUtils.smoothstep(position.getY(i), 2, 18);
            base.setHex(0x385567).lerp(slope, timber);
            base.lerp(granite, Math.min(1, tone.r * 1.98));
          } else if (name === 'valley-firs') {
            base.setHex(position.getZ(i) < -35 ? 0x507181 : 0x254950).multiplyScalar(0.79 + tone.g * 6);
          } else {
            base.setHex(0x83a6b8).multiplyScalar(0.81 + tone.g * 11);
          }
          color.setXYZ(i, base.r, base.g, base.b);
        }
      }
      if (name === 'baldy-mountain-peak' && (winter || this.season === 'Spring')) {
        const snow = new THREE.Color(day ? 0xd4e3fb : 0x7896bd);
        const line = winter ? 8 : 19;
        const tint = new THREE.Color();
        for (let i=0; i<color.count; i++) {
          const h = position.getY(i) + 2*Math.sin(position.getX(i)*1.9);
          tint.fromBufferAttribute(color,i).lerp(snow, .41*THREE.MathUtils.smoothstep(h,line,line+8));
          color.setXYZ(i,tint.r,tint.g,tint.b);
        }
      }
      color.needsUpdate = true;
    }
  }

  _buildDayContacts() {
    // Contact shade under the ring and woodpile, including on Eco where
    // the sun's shadow map is disabled. All sit on the flat part of camp.
    const spots = [
      [0, 0, 3.7, 3.7],
      [-1.69, -0.32, 1.2, 1.9],
      [-2.12, 2.22, 4.6, 1.17, -0.15],
      [2.45, 1.95, 2.45, 2.45],
      [3.3, -1.25, 3.48, 2.87],
    ];
    for (let i = 0; i < 13; i++) {
      const angle = i * 2 * Math.PI / 13;
      spots.push([0.78 * Math.cos(angle), 0.78 * Math.sin(angle), 0.85, 0.85]);
    }
    const plane = this._track(new THREE.PlaneGeometry().rotateX(-Math.PI / 2));
    const shade = this._track(new THREE.MeshBasicMaterial({
      map: this.textures.glowSprite, color: 0x150c06, transparent: true, opacity: 0.78, depthWrite: false,
    }));
    this._contacts = this._track(new THREE.InstancedMesh(plane, shade, spots.length));
    const stamp = new THREE.Object3D();
    spots.forEach(([x, z, width, depth, yaw = 0], index) => {
      stamp.position.set(x, 0.005, z);
      stamp.scale.set(width, 1, depth);
      stamp.rotation.y = yaw;
      stamp.updateMatrix();
      this._contacts.setMatrixAt(index, stamp.matrix);
    });
    this._contacts.renderOrder = -1;
    this.group.add(this._contacts);
  }

  _buildFarWoods() {
    const rng = createRng(3719);
    const positions = [], colors = [];
    const tint = new THREE.Color();
    // One batch, three receding layers. Leave the original vista open to the north.
    for (let layer = 0; layer < 3; layer++) {
      const r = 29 + layer * 5;
      for (let i = 0; i < 620; i++) {
        const a = (i + rng()) / 620 * Math.PI * 2;
        const rise = THREE.MathUtils.smoothstep(1 - Math.cos(a), 0.035, 0.36);
        const h = (5.5 + layer * 2 + 1.3 * Math.sin(a * 9) + 3 * rng()) * rise;
        if (h < 1.8) continue;
        const x = r * Math.sin(a), z = -r * Math.cos(a);
        tint.setHex([0x305050, 0x496768, 0x638189][layer]).multiplyScalar(0.77 + 0.4 * rng());
        for (let j = 0; j < 3; j++) {
          const top = h * (1 - j * 0.16);
          const foot = j === 2 ? 0 : top - h * 0.4;
          const w = (0.046 + j * 0.027) * h;
          const dx = w * Math.cos(a), dz = w * Math.sin(a);
          positions.push(x-dx, foot, z-dz, x+dx, foot, z+dz, x, top, z);
          for (let v = 0; v < 3; v++) colors.push(tint.r, tint.g, tint.b);
        }
      }
    }
    const geometry = this._track(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = this._track(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    this._applyDistanceHaze(material);
    this._farWoods = new THREE.Mesh(geometry, material);
    this.group.add(this._farWoods);
  }

  _buildForestPines(secrets) {
    // Bearings (0° = North = -Z, clockwise toward East = +X) where M3 places woods easter eggs.
    // Keep clean viewing corridors at r = 9.5..13.5 while flanking them naturally with pine trunks.
    const alcoveBearings = secrets.map(({ type, bearingDeg }) => ({
      deg: Number(bearingDeg),
      halfWidth: type === 'foxfire' ? 4.5 : type === 'eyes' ? 6.5 : 7.5,
    }));

    const rng = createRng(409611);
    const placements = [];

    // 1. Deliberate framing trunks on both sides of the two hero sentinel alcoves (348° & 22°)
    const heroFraming = [
      { deg: 339.5, r: 10.6, scale: 1.16 },
      { deg: 326, r: 11.2, scale: 1.02 },
      { deg: 41, r: 11.2, scale: 1.14 },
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

      // Keep a clear northern valley vista framed by pines so distant Baldy Mountain is unmistakable
      if (angularDiffDeg(deg, 2) < 24) continue;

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
    const trunkGeom = new THREE.CylinderGeometry(0.026, 0.29, 7.96, 9, 1, true);
    trunkGeom.translate(0, 3.83, 0);
    const trunkMat = new THREE.MeshLambertMaterial({
      map: this.textures.barkMap,
      color: 0xffeddd,
    });

    const canopyGeom = buildPineCanopy();
    const canopyMat = new THREE.MeshLambertMaterial({
      map: this.textures.firSpray, side: THREE.DoubleSide, alphaTest: 0.28,
    });
    const trunkMesh = new THREE.InstancedMesh(trunkGeom, trunkMat, count);
    this.breeze = { value: 0 };
    this.breezeClock = { value: 0 };
    canopyMat.onBeforeCompile = shader => {
      shader.uniforms.snowCover = this._snowCover;
      shader.fragmentShader = 'uniform float snowCover;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `#include <color_fragment>
        float frost = smoothstep(.12,.89,snowCover) * smoothstep(.032,.22,diffuseColor.g);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.51,.64,.79),frost*.85);`
      );
      shader.uniforms.breeze = this.breeze;
      shader.uniforms.clock = this.breezeClock;
      shader.vertexShader = 'uniform float breeze, clock;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = dot(instanceMatrix[3].xz,vec2(.41,.57));
        float limb = smoothstep(.3, 1.6, length(position.xz));
        transformed.x += breeze * (.04*position.y + .10*limb) * sin(phase+clock*1.6);
        transformed.y += .063*breeze*limb*sin(clock*2.3 + phase + position.y*2.);
        `
      );
    };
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

      color.setHSL(0.39 + (rng() - 0.5) * 0.04, 0.24 + rng() * 0.10, 0.46 * p.shade);
      canopyMesh.setColorAt(i, color);
    }

    this.group.add(trunkMesh, canopyMesh);
    this._track(trunkGeom);
    this._track(trunkMat);
    this._track(canopyGeom);
    this._track(canopyMat);
  }

  // Keep the painted clear-weather palette. When fog rolls in, soften
  // the horizon with the same colour as the trees in front of it.
  _applyDistanceHaze(material) {
    material.fog = true;
    material.onBeforeCompile = shader => {
      shader.uniforms.distanceHaze = this._distanceHaze;
      shader.fragmentShader = 'uniform float distanceHaze;\n' + shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, distanceHaze);
        #endif`
      );
    };
  }

  _buildMountainRidge() {
    // 360° distant Cascade mountain ridge silhouette around horizon (r = 52..60)
    const segs = 256;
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
      const valley = THREE.MathUtils.smoothstep(Math.abs(ang + Math.PI / 2), 0.04, 0.62);
      const finalY = -1.5 + normY * (5.2 + Math.max(0, ridge) * valley + Math.sin(ang * 72) * 0.24);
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
      fog: false,
    });

    const ridge = new THREE.Mesh(geom, mat);
    ridge.name = 'distant-mountain-ridge';
    this.group.add(ridge);

    this._track(geom);
    this._track(mat);

    this._buildBaldyMountain();
    this._buildValley();
  }

  // Two overlapping bands of fir silhouettes, batched into one draw.
  _buildValley() {
    const rng = createRng(4419);
    const positions = [], colors = [];
    for (const layer of [0, 1]) {
      const base = new THREE.Color(layer ? 0x0c1720 : 0x1d3244);
      for (let i = 0; i < 220; i++) {
        const x = (i + rng()) * 0.23 - 25;
        const z = -43 + layer * 12 + rng() * 1.5;
        const h = 3.4 - layer + Math.abs(x) * 0.16 + 0.52 * Math.sin(x * 0.52 + layer * 3) + 2.1 * rng();
        const color = base.clone().multiplyScalar(0.68 + rng() * 0.48);
        for (let j = 0; j < 4; j++) {
          const y = h - j * 0.53, w = 0.24 + j * 0.14;
          const foot = j === 3 ? 0 : y - 1.1;
          positions.push(x - w, foot, z, x + w, foot, z, x, y, z);
          for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const trees = new THREE.Mesh(geometry, material);
    trees.name = 'valley-firs';
    this.group.add(trees);
    this._track(geometry);
    this._track(material);
  }

  _buildBaldyMountain() {
    // Iconic distant Baldy Mountain (Philmont, Sangre de Cristo Range, NM)
    // Broad Sangre de Cristo massif rising cleanly above the northern pine treeline
    // with dark forested lower slopes and a distinct moonlit treeless ("bald") granite crown.
    const cols = 120;
    const rows = 34;
    const width = 68;
    const depth = 22;
    const geom = new THREE.PlaneGeometry(width, depth, cols, rows);
    geom.rotateX(-Math.PI / 2);

    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const baseCol = new THREE.Color(0x09111e);
    const timberCol = new THREE.Color(0x263e57);
    const screeShadowCol = new THREE.Color(0x1f2e44);
    const baldMoonCol = new THREE.Color(0x89a3be);
    const summitRimCol = new THREE.Color(0x9db4cc);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i); // -34..+34
      const z = pos.getZ(i); // -11..+11

      const nx = x / (width * 0.5); // -1..1
      const nz = z / (depth * 0.5); // -1..1

      // Broad iconic Baldy dome centered over the northern clearing,
      // flanked by sweeping Sangre de Cristo ridges tapering into the distant treeline.
      const dMain = Math.hypot((nx + 0.02) * 1.4, nz * 1.25);
      const mainDome = Math.pow(Math.max(0, 1 - dMain), 1.42) * 33.0;
      // Gently round the upper crest so it reads as Baldy's broad bare summit dome
      const cappedMain = mainDome > 26.0 ? 26.0 + (mainDome - 26.0) * 0.56 : mainDome;

      const dShoulderE = Math.hypot((nx - 0.48) * 1.85, (nz - 0.06) * 1.5);
      const shoulderE = Math.pow(Math.max(0, 1 - dShoulderE), 1.6) * 19.5;

      const dShoulderW = Math.hypot((nx + 0.52) * 1.95, (nz + 0.04) * 1.55);
      const shoulderW = Math.pow(Math.max(0, 1 - dShoulderW), 1.65) * 17.5;

      // Natural alpine gullies & rocky ribs along the mountain face
      const ridgeNoise =
        (Math.sin(x * 0.34 + z * 0.28) * 0.85 +
          Math.cos(x * 0.72 - z * 0.54) * 0.4) *
        Math.max(0, 1 - dMain * 0.85);

      const edgeFade = Math.max(0, 1 - Math.pow(Math.max(Math.abs(nx), Math.abs(nz)), 3.2));
      const h = Math.max(0, (Math.max(cappedMain, shoulderE, shoulderW) + ridgeNoise) * edgeFade);
      const finalY = -1.5 + h + edgeFade * (Math.sin(3.2 * x + z) + Math.cos(1.7 * x - z)) * 0.55;

      pos.setXYZ(i, x, finalY, z);

      // Timberline transition (~y = 16.5 -> 22.5): dark pine flanks below, pale bare granite above
      const heightT = THREE.MathUtils.clamp((finalY + 1.0) / 30.0, 0, 1);
      const aboveTimber = THREE.MathUtils.smoothstep(finalY, 16.5, 22.5);

      // Soft western moonlight grazing the bare upper dome and front ridges
      const facets = Math.sin(2.6 * x - z * 1.2) * 0.26 + Math.cos(x * 6.1 + z * 3.3) * 0.2;
      const moonSide = THREE.MathUtils.clamp(0.4 - nx * 1.6 + nz * 0.26 + facets, 0, 1);

      tmp.copy(baseCol).lerp(timberCol, THREE.MathUtils.smoothstep(heightT, 0.08, 0.56));
      if (aboveTimber > 0) {
        const screeTone = screeShadowCol.clone().lerp(baldMoonCol, moonSide * 0.88);
        tmp.lerp(screeTone, aboveTimber);
        const crestRim = THREE.MathUtils.smoothstep(finalY, 24.0, 29.0) * (0.35 + moonSide * 0.65);
        tmp.lerp(summitRimCol, crestRim * 0.55);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: false,
    });

    const baldy = new THREE.Mesh(geom, mat);
    baldy.scale.y = 0.45;
    baldy.name = 'baldy-mountain-peak';
    const bearingRad = THREE.MathUtils.degToRad(4.5);
    const dist = 62.0;
    baldy.position.set(Math.sin(bearingRad) * dist, 0, -Math.cos(bearingRad) * dist);
    baldy.rotation.y = -bearingRad;
    this.group.add(baldy);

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

    rockMat.onBeforeCompile = shader => {
      shader.uniforms.snowCover = this._snowCover;
      shader.vertexShader = 'varying float top;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n top = normal.y + position.y;'
      );
      shader.fragmentShader = 'uniform float snowCover; varying float top;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `#include <color_fragment>
        float cap = smoothstep(.46,.68,top + snowCover*.6);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.64,.75,.82),cap*snowCover);`
      );
    };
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

  _buildFernTufts(secrets) {
    // Keep low ground cover around the animals' feet without masking their faces.
    const wildlife = secrets.filter(s => s.type === 'eyes' && s.elevation < 2).map(s => {
      const angle = THREE.MathUtils.degToRad(s.bearingDeg);
      return [s.distance * Math.sin(angle), -s.distance * Math.cos(angle)];
    });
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
        const taper = 0.92 + 0.08 * Math.cos(f * 7.9);
        const archZ = t * (0.415 + 0.096 * Math.sin(f * 7.9));
        const archY = Math.sin(t * Math.PI * (0.63 + 0.15 * Math.cos(f * 5.1))) * 0.47;
        pos.setXYZ(i, vx * taper, archY, archZ);
      }
      frond.rotateY((f / frondCount) * Math.PI * 2 + (f % 2) * 0.18);
      frond.computeVertexNormals();
      fronds.push(prepForMerge(frond));
      frond.dispose();
    }

    const fernGeom = mergeGeometries(fronds, false);
    for (const f of fronds) f.dispose();

    const fernMat = new THREE.MeshLambertMaterial({
      map: this.textures.fernLeaf, alphaTest: 0.33,
      color: 0xe1f1c5,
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
      const nearAnimal = wildlife.some(([ax, az]) => Math.hypot(x - ax, z - az) < 2.4);
      const sc = (0.75 + rng() * 0.85) * (nearAnimal ? 0.38 : 1);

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

  _buildMotes() {
    const rng = createRng(774123);
    const count = this._moteCount;
    const colors = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);

    const warmGold = new THREE.Color(0xf6df82);
    const moonlight = new THREE.Color(0xd3e5ff);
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

      seeds[i * 3] = rng() * Math.PI * 2;     // phase
      seeds[i * 3 + 1] = 0.16 + rng() * 0.28; // drift speed
      seeds[i * 3 + 2] = 0.25 + rng() * 0.45; // orbit radius

      tmp.copy(warmGold).lerp(moonlight, rng() * 0.55);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: this.textures.glowSprite,
      size: 0.083,
      transparent: true,
      opacity: 0.59,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geom, mat);
    points.name = 'clearing-motes';
    this.group.add(points);

    this._moteColors = colors.slice();
    this._moteBase = base;
    this._moteSeeds = seeds;
    this._motePoints = points;
    this._track(geom);
    this._track(mat);
  }

  update(dt, elapsed, quality = 'auto', weather, camera) {
    const { wind = 0, rain = 0, snow = 0, mist = 0 } = weather ?? {};
    this._distanceHaze.value = .66 * rain + .75 * snow + .89 * mist;
    // Repack static geometry only on camera, palette or shadow changes.
    if (camera) {
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (this.viewDirty || !this.previousView.equals(this.view)) {
        this.frustum.setFromProjectionMatrix(this.view);
        for (const batch of this.staticBatches) batch.update(this.frustum);
        this.previousView.copy(this.view);
        this.viewDirty = false;
      }
    }
    this.details.update(elapsed, wind, quality === 'eco');
    if (this.season === 'Winter') {
      this._snowCover.value = THREE.MathUtils.clamp(this._snowCover.value + dt*(.027*snow-.018*rain), .6, 1);
    }
    this.breeze.value = wind;
    this.breezeClock.value = elapsed;
    if (!this._motePoints?.visible) return;

    this._motePoints.material.opacity = (this.season === 'Summer' ? 1 : .52) * (1 - .94 * (rain + snow) - .45 * mist);
    const geom = this._motePoints.geometry;
    const pos = geom.attributes.position;
    const activeCount = quality === 'eco' ? Math.floor(this._moteCount * 0.5) : this._moteCount;
    geom.setDrawRange(0, activeCount);

    for (let i = 0; i < activeCount; i++) {
      const bx = this._moteBase[i * 3];
      const by = this._moteBase[i * 3 + 1];
      const bz = this._moteBase[i * 3 + 2];

      const phase = this._moteSeeds[i * 3];
      const speed = this._moteSeeds[i * 3 + 1];
      const amp = this._moteSeeds[i * 3 + 2];

      const t = (wind ? elapsed : 0) * speed + phase;
      if (this.season === 'Summer') {
        const pulse = wind ? .12 + .98*(.5+.5*Math.sin(6*t))**3 : .83;
        geom.attributes.color.setXYZ(i,pulse,pulse,.38*pulse);
      }
      pos.setXYZ(
        i,
        bx + Math.sin(t) * amp,
        by + Math.sin(t * 1.4 + phase) * 0.24,
        bz + Math.cos(t * 0.85) * amp
      );
    }

    pos.needsUpdate = true;
    if (this.season === 'Summer') geom.attributes.color.needsUpdate = true;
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
