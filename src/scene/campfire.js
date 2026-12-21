import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCampTextures } from './textures.js';
import { createSurfaceMaterial } from './SceneManager.js';

const FIRE_STATES = ['steady', 'stoked', 'smolder'];

const STATE_PRESETS = {
  steady: {
    flameScale: 1.0,
    flameAlpha: 0.96,
    coalGlow: 0.96,
    lightIntensity: 10.2,
    lightDistance: 22,
    bounceIntensity: 3.2,
    haloScale: 1.5,
    haloOpacity: 0.54,
    emberSpeed: 1.0,
    emberHeight: 2.45,
    smokeOpacity: 0.14,
    lightColor: new THREE.Color(0xff903d),
  },
  stoked: {
    flameScale: 1.82,
    flameAlpha: 1.38,
    coalGlow: 1.65,
    lightIntensity: 24.5,
    lightDistance: 36,
    bounceIntensity: 8.6,
    haloScale: 2.85,
    haloOpacity: 0.88,
    emberSpeed: 1.95,
    emberHeight: 5.4,
    smokeOpacity: 0.18,
    lightColor: new THREE.Color(0xffb454),
  },
  smolder: {
    flameScale: 0.22,
    flameAlpha: 0.22,
    coalGlow: 0.46,
    lightIntensity: 0.45,
    lightDistance: 6.2,
    bounceIntensity: 0.18,
    haloScale: 0.65,
    haloOpacity: 0.16,
    emberSpeed: 0.42,
    emberHeight: 1.35,
    smokeOpacity: 0.28,
    lightColor: new THREE.Color(0xc44114),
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

const COAL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vUv = uv;
    vDist = length(position.xz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uGlow;
  uniform float uBurst;
  varying vec2 vUv;
  varying float vDist;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    float n1 = noise(vUv * 12.0 + vec2(uTime * 0.12, -uTime * 0.08));
    float n2 = noise(vUv * 26.0 - vec2(uTime * 0.22, uTime * 0.16));
    float cracks = smoothstep(0.32, 0.78, n1 * 0.62 + n2 * 0.38);

    float radial = 1.0 - smoothstep(0.18, 0.68, vDist);
    float pulse = 0.84 + 0.16 * sin(uTime * 3.1 + n1 * 6.0);
    float heat = clamp(radial * cracks * (uGlow + uBurst * 0.65) * pulse, 0.0, 1.45);

    vec3 ashColor = vec3(0.08, 0.07, 0.07);
    vec3 emberRed = vec3(0.88, 0.18, 0.03);
    vec3 emberGold = vec3(1.0, 0.64, 0.16);

    vec3 col = mix(ashColor, emberRed, smoothstep(0.08, 0.55, heat));
    col = mix(col, emberGold, smoothstep(0.55, 1.15, heat));

    gl_FragColor = vec4(col, 1.0);
  }
`;

const FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform float uBurst;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 p = position;
    float h = clamp(uv.y, 0.0, 1.0);

    // Dynamic vertical stretch + flickering horizontal sway toward the flame tips
    float scaleY = max(0.22, uScale + uBurst * 0.45);
    float scaleXZ = 0.72 + scaleY * 0.28;
    p.x *= scaleXZ;
    p.z *= scaleXZ;
    float phase = position.x * 8.0 + position.z * 6.0;
    p.y *= scaleY * (1.0 + 0.16 * h * sin(uTime * 5.2 + phase));

    float swayX = sin(uTime * 5.6 + p.y * 4.5 + p.z * 3.0) * 0.14 * h * h;
    float swayZ = cos(uTime * 4.8 + p.y * 3.9 - p.x * 3.0) * 0.12 * h * h;
    p.x += swayX;
    p.z += swayZ;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform float uBurst;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    v += 0.55 * noise(p);
    v += 0.30 * noise(p * 2.13 + vec2(1.7, 3.1));
    v += 0.15 * noise(p * 4.35 - vec2(2.4, 1.2));
    return v;
  }

  void main() {
    float x = abs(vUv.x - 0.5) * 2.0;
    float y = clamp(vUv.y, 0.0, 1.0);

    // Rising animated turbulence
    float n = fbm(vec2(vUv.x * 3.4, y * 3.2 - uTime * 3.1));
    float taper = mix(0.95, 0.08, pow(y, 0.78));
    float shape = 1.0 - smoothstep(taper * 0.25, taper, x + (n - 0.5) * 0.42 * (0.3 + y));
    float baseFade = smoothstep(0.0, 0.14, y) * (1.0 - smoothstep(0.68, 1.0, y + (n - 0.5) * 0.28));

    float density = shape * baseFade * (0.8 + n * 0.55);
    float alpha = clamp(density * (uAlpha + uBurst * 0.35), 0.0, 1.0);

    if (alpha < 0.02) discard;

    vec3 crimson = vec3(0.88, 0.16, 0.03);
    vec3 amber = vec3(1.0, 0.48, 0.08);
    vec3 gold = vec3(1.0, 0.88, 0.48);
    vec3 whiteCore = vec3(1.0, 0.97, 0.86);

    float coreHeat = (1.0 - y * 0.72) * (1.0 - x * 0.8) + n * 0.25 + uBurst * 0.22;
    vec3 col = mix(crimson, amber, smoothstep(0.15, 0.52, coreHeat));
    col = mix(col, gold, smoothstep(0.52, 0.88, coreHeat));
    col = mix(col, whiteCore, smoothstep(0.88, 1.18, coreHeat));

    gl_FragColor = vec4(col * (1.05 + uBurst * 0.35), alpha * 0.68);
  }
`;

export class CampfireSystem {
  constructor(scene, textures = null, options = {}) {
    this.scene = scene;
    this._ownsTextures = !textures;
    this.textures = textures || createCampTextures();
    this._isSoftware = Boolean(options.softwareRenderer);

    this.state = 'steady';
    this._burst = 0;

    // Smoothed live parameters (lerped smoothly toward active state preset)
    this._cur = {
      flameScale: STATE_PRESETS.steady.flameScale,
      flameAlpha: STATE_PRESETS.steady.flameAlpha,
      coalGlow: STATE_PRESETS.steady.coalGlow,
      lightIntensity: STATE_PRESETS.steady.lightIntensity,
      lightDistance: STATE_PRESETS.steady.lightDistance,
      bounceIntensity: STATE_PRESETS.steady.bounceIntensity,
      haloScale: STATE_PRESETS.steady.haloScale,
      haloOpacity: STATE_PRESETS.steady.haloOpacity,
      emberSpeed: STATE_PRESETS.steady.emberSpeed,
      emberHeight: STATE_PRESETS.steady.emberHeight,
      smokeOpacity: STATE_PRESETS.steady.smokeOpacity,
      lightColor: STATE_PRESETS.steady.lightColor.clone(),
    };

    this.group = new THREE.Group();
    this.group.name = 'campfire-system';
    this.group.position.set(0, 0, 0);
    this.scene.add(this.group);

    this._disposables = [];

    this._buildStoneRing();
    this._buildCoalBed();
    this._buildLogs();
    this._buildFlames();
    this._buildCoreHalo();
    this._buildEmbers();
    this._buildSmoke();
    this._buildLights();
    this._buildHitbox();
  }

  _track(obj) {
    this._disposables.push(obj);
    return obj;
  }

  _buildStoneRing() {
    const stoneParts = [];
    const stoneCount = 13;
    const baseRadius = 0.78;

    for (let i = 0; i < stoneCount; i++) {
      const ang = (i / stoneCount) * Math.PI * 2 + Math.sin(i * 2.1) * 0.08;
      const r = baseRadius + Math.sin(i * 3.7) * 0.05;
      const stone = new THREE.DodecahedronGeometry(0.18 + (i % 3) * 0.032, 1);

      // Sculpt each stone slightly flatter & irregular
      const pos = stone.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vy = pos.getY(v);
        const vz = pos.getZ(v);
        const deform = 0.88 + 0.18 * Math.sin(vx * 8 + i) * Math.cos(vz * 7 - i);
        pos.setXYZ(v, vx * 1.18 * deform, vy * 0.68 * deform, vz * 0.96 * deform);
      }

      stone.rotateY(ang + (i % 2) * 0.45);
      stone.translate(Math.cos(ang) * r, 0.095, Math.sin(ang) * r);
      stone.computeVertexNormals();
      stoneParts.push(prepForMerge(stone));
      stone.dispose();
    }

    const ringGeom = mergeGeometries(stoneParts, false);
    for (const s of stoneParts) s.dispose();

    const ringMat = createSurfaceMaterial({
      map: this.textures.stoneMap,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.05,
      color: 0xe5dfd3,
    }, this._isSoftware);

    const ringMesh = new THREE.Mesh(ringGeom, ringMat);
    ringMesh.name = 'campfire-stone-ring';
    ringMesh.castShadow = false;
    ringMesh.receiveShadow = true;
    this.group.add(ringMesh);

    this._track(ringGeom);
    this._track(ringMat);
  }

  _buildCoalBed() {
    const geom = new THREE.CircleGeometry(0.68, 28);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const dome = Math.max(0, 1 - (r / 0.68) * (r / 0.68)) * 0.11;
      const bump = Math.sin(x * 16) * Math.cos(z * 16) * 0.015;
      pos.setY(i, 0.02 + dome + bump);
    }
    geom.computeVertexNormals();

    this._coalUniforms = {
      uTime: { value: 0 },
      uGlow: { value: this._cur.coalGlow },
      uBurst: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: COAL_VERT,
      fragmentShader: COAL_FRAG,
      uniforms: this._coalUniforms,
    });

    const coalMesh = new THREE.Mesh(geom, mat);
    coalMesh.name = 'campfire-coal-bed';
    this.group.add(coalMesh);

    this._track(geom);
    this._track(mat);
  }

  _buildLogs() {
    const logParts = [];
    const configs = [
      { ang: 0.15, tilt: 0.42, len: 0.94, rTop: 0.055, rBot: 0.082, dist: 0.24, y: 0.17 },
      { ang: 1.22, tilt: 0.46, len: 0.9, rTop: 0.05, rBot: 0.075, dist: 0.22, y: 0.16 },
      { ang: 2.38, tilt: 0.39, len: 0.98, rTop: 0.058, rBot: 0.085, dist: 0.25, y: 0.18 },
      { ang: 3.45, tilt: 0.48, len: 0.88, rTop: 0.052, rBot: 0.078, dist: 0.21, y: 0.17 },
      { ang: 4.55, tilt: 0.43, len: 0.92, rTop: 0.054, rBot: 0.08, dist: 0.23, y: 0.16 },
      { ang: 5.52, tilt: 0.36, len: 0.84, rTop: 0.048, rBot: 0.07, dist: 0.26, y: 0.14 },
    ];

    for (const c of configs) {
      const cyl = new THREE.CylinderGeometry(c.rTop, c.rBot, c.len, 14, 3);
      // Point log inward at a teepee pitch toward center
      cyl.rotateZ(Math.PI / 2 - c.tilt);
      cyl.rotateY(-c.ang);
      cyl.translate(Math.cos(c.ang) * c.dist, c.y, Math.sin(c.ang) * c.dist);
      cyl.computeVertexNormals();
      logParts.push(prepForMerge(cyl));
      cyl.dispose();
    }

    const logsGeom = mergeGeometries(logParts, false);
    for (const l of logParts) l.dispose();

    const logsMat = createSurfaceMaterial({
      map: this.textures.barkMap,
      bumpMap: this.textures.barkBump,
      bumpScale: 0.06,
      roughness: 0.92,
      metalness: 0.04,
      color: 0xb68c65,
      emissive: new THREE.Color(0x3a1204),
      emissiveIntensity: 0.55,
    }, this._isSoftware);

    this._logsMat = logsMat;
    const logsMesh = new THREE.Mesh(logsGeom, logsMat);
    logsMesh.name = 'campfire-logs';
    logsMesh.castShadow = false;
    logsMesh.receiveShadow = true;
    this.group.add(logsMesh);

    this._track(logsGeom);
    this._track(logsMat);
  }

  _buildFlames() {
    // Split the flame front into a hot core and tongues licking along the logs.
    const ribbons = [];
    const ribbonSpecs = [
      { rotY: 0, width: 0.68, height: 1.18, offsetX: 0, offsetZ: 0 },
      { rotY: Math.PI / 3, width: 0.62, height: 1.08, offsetX: 0.04, offsetZ: -0.02 },
      { rotY: (Math.PI * 2) / 3, width: 0.64, height: 1.12, offsetX: -0.03, offsetZ: 0.04 },
      { rotY: Math.PI / 6, width: 0.44, height: 0.92, offsetX: 0.02, offsetZ: 0.03 },
    ];

    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      ribbonSpecs.push({
        rotY: -angle + 0.35, width: 0.28 + 0.06 * (i % 3),
        height: 0.48 + 0.37 * Math.sin(i * 4.9) ** 2,
        offsetX: Math.cos(angle) * 0.27, offsetZ: Math.sin(angle) * 0.27,
      });
    }
    for (const spec of ribbonSpecs) {
      const plane = new THREE.PlaneGeometry(spec.width, spec.height, 2, 7);
      // Shift bottom to y = 0 and curve softly outward for volumetric presence
      const pos = plane.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i) + spec.height * 0.5;
        const t = vy / spec.height;
        const bulge = Math.sin(t * Math.PI) * 0.08 * (1 - Math.abs(vx) / (spec.width * 0.5));
        pos.setXYZ(i, vx, vy, bulge);
      }
      plane.rotateY(spec.rotY);
      plane.translate(spec.offsetX, 0.16, spec.offsetZ);
      plane.computeVertexNormals();
      ribbons.push(prepForMerge(plane));
      plane.dispose();
    }

    const flameGeom = mergeGeometries(ribbons, false);
    for (const r of ribbons) r.dispose();

    this._flameUniforms = {
      uTime: { value: 0 },
      uScale: { value: this._cur.flameScale },
      uAlpha: { value: this._cur.flameAlpha },
      uBurst: { value: 0 },
    };

    const flameMat = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERT,
      fragmentShader: FLAME_FRAG,
      uniforms: this._flameUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    flameMat.forceSinglePass = true;
    const flameMesh = new THREE.Mesh(flameGeom, flameMat);
    flameMesh.name = 'campfire-flames';
    this.group.add(flameMesh);

    this._track(flameGeom);
    this._track(flameMat);
  }

  _buildCoreHalo() {
    const mat = new THREE.SpriteMaterial({
      map: this.textures.glowSprite,
      color: 0xff8b2d,
      transparent: true,
      opacity: this._cur.haloOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.name = 'campfire-core-halo';
    sprite.position.set(0, 0.62, 0);
    sprite.scale.set(this._cur.haloScale, this._cur.haloScale, 1);
    this.group.add(sprite);

    this._haloSprite = sprite;
    this._track(mat);
  }

  _buildEmbers() {
    const count = 96;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const meta = new Float32Array(count * 4); // [phase, speed, radius, angle]

    for (let i = 0; i < count; i++) {
      const phase = (i / count) + ((i * 37) % 100) * 0.003;
      const speed = 0.24 + ((i * 53) % 100) * 0.0042;
      const rad = 0.08 + ((i * 71) % 100) * 0.0038;
      const ang = ((i * 19) % 628) * 0.01;

      meta[i * 4] = phase;
      meta[i * 4 + 1] = speed;
      meta[i * 4 + 2] = rad;
      meta[i * 4 + 3] = ang;

      positions[i * 3] = Math.cos(ang) * rad;
      positions[i * 3 + 1] = 0.25 + (phase % 1) * 2.5;
      positions[i * 3 + 2] = Math.sin(ang) * rad;

      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.62;
      colors[i * 3 + 2] = 0.18;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: this.textures.glowSprite,
      size: 0.11,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geom, mat);
    points.name = 'campfire-embers';
    this.group.add(points);

    this._emberCount = count;
    this._emberMeta = meta;
    this._emberPoints = points;
    this._track(geom);
    this._track(mat);
  }

  _buildSmoke() {
    const count = 20;
    const positions = new Float32Array(count * 3);
    const meta = new Float32Array(count * 3); // [phase, speed, angle]

    for (let i = 0; i < count; i++) {
      meta[i * 3] = i / count;
      meta[i * 3 + 1] = 0.14 + (i % 5) * 0.025;
      meta[i * 3 + 2] = i * 1.9;
      positions[i * 3] = 0;
      positions[i * 3 + 1] = 1.1 + (i / count) * 2.6;
      positions[i * 3 + 2] = 0;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      map: this.textures.glowSprite,
      color: 0x3b414c,
      size: 0.68,
      transparent: true,
      opacity: this._cur.smokeOpacity,
      depthWrite: false,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geom, mat);
    points.name = 'campfire-smoke';
    this.group.add(points);

    this._smokeCount = count;
    this._smokeMeta = meta;
    this._smokePoints = points;
    this._smokeMat = mat;
    this._track(geom);
    this._track(mat);
  }

  _buildLights() {
    // Primary warm flickering shadow-casting fire light
    this.fireLight = new THREE.PointLight(0xff8c38, this._cur.lightIntensity, this._cur.lightDistance, 1.45);
    this.fireLight.position.set(0, 1.08, 0);
    this.fireLight.castShadow = true;
    this.fireLight.shadow.mapSize.set(256, 256);
    this.fireLight.shadow.bias = -0.0015;
    this.fireLight.shadow.near = 0.25;
    this.fireLight.shadow.far = 18;
    this.group.add(this.fireLight);

    // Soft low bounce light so nearby stones, ground, log, tent & map receive warm underglow
    this.bounceLight = new THREE.PointLight(0xff6b24, this._cur.bounceIntensity, 10.5, 1.6);
    this.bounceLight.position.set(0, 0.36, 0);
    this.bounceLight.castShadow = false;
    this.group.add(this.bounceLight);
  }

  _buildHitbox() {
    const geom = new THREE.CylinderGeometry(0.92, 0.96, 1.3, 12);
    geom.translate(0, 0.62, 0);
    const mat = new THREE.MeshBasicMaterial({ visible: false, depthWrite: false });
    const hitbox = new THREE.Mesh(geom, mat);
    hitbox.name = 'hitbox-campfire';
    hitbox.userData = {
      propId: 'campfire',
      label: 'Campfire',
      subtitle: 'Stoke the fire',
      anchor: new THREE.Vector3(0, 0.75, 0),
    };
    this.group.add(hitbox);

    this._hitbox = hitbox;
    this._track(geom);
    this._track(mat);
  }

  getState() {
    return this.state;
  }

  setState(nextState) {
    if (!FIRE_STATES.includes(nextState)) {
      return this.state;
    }
    this.state = nextState;
    if (this._hitbox && this._hitbox.userData) {
      const subMap = {
        steady: 'Steady flame · Stoke the fire',
        stoked: 'High flame · Let it burn down',
        smolder: 'Low embers · Rekindle the fire',
      };
      this._hitbox.userData.subtitle = subMap[nextState] || 'Stoke the fire';
    }
    return this.state;
  }

  cycleState() {
    const idx = FIRE_STATES.indexOf(this.state);
    const next = FIRE_STATES[(idx + 1) % FIRE_STATES.length];
    return this.setState(next);
  }

  triggerBurst(strength = 1.0) {
    const clamped = Math.max(0.2, Math.min(2.5, Number(strength) || 1.0));
    this._burst = Math.min(2.2, Math.max(this._burst, clamped));
  }

  getInteractable() {
    return this._hitbox;
  }

  setDaylight(day) {
    this.daylight = day;
    this.fireLight.castShadow = !day;
    this.group.getObjectByName('campfire-stone-ring').castShadow = day;
    this.group.getObjectByName('campfire-logs').castShadow = day;
    this._smokeMat.color.setHex(day ? 0xc8c6ba : 0x3b414c);
  }

  update(dt, elapsed, wind = 0) {
    const target = STATE_PRESETS[this.state] || STATE_PRESETS.steady;
    const blend = 1 - Math.exp(-Math.min(0.1, dt) * 6.5);

    this._cur.flameScale += (target.flameScale - this._cur.flameScale) * blend;
    this._cur.flameAlpha += (target.flameAlpha - this._cur.flameAlpha) * blend;
    this._cur.coalGlow += (target.coalGlow - this._cur.coalGlow) * blend;
    this._cur.lightIntensity += (target.lightIntensity - this._cur.lightIntensity) * blend;
    this._cur.lightDistance += (target.lightDistance - this._cur.lightDistance) * blend;
    this._cur.bounceIntensity += (target.bounceIntensity - this._cur.bounceIntensity) * blend;
    this._cur.haloScale += (target.haloScale - this._cur.haloScale) * blend;
    this._cur.haloOpacity += (target.haloOpacity - this._cur.haloOpacity) * blend;
    this._cur.emberSpeed += (target.emberSpeed - this._cur.emberSpeed) * blend;
    this._cur.emberHeight += (target.emberHeight - this._cur.emberHeight) * blend;
    this._cur.smokeOpacity += (target.smokeOpacity - this._cur.smokeOpacity) * blend;
    this._cur.lightColor.lerp(target.lightColor, blend);

    // Decay natural-20 / stoke ember burst smoothly
    if (this._burst > 0.001) {
      this._burst = Math.max(0, this._burst * Math.exp(-dt * 1.85) - dt * 0.08);
    } else {
      this._burst = 0;
    }

    // Organic campfire flicker modulation
    const flicker =
      1.0 +
      Math.sin(elapsed * 7.3) * 0.08 +
      Math.sin(elapsed * 13.7 + 1.2) * 0.05 +
      Math.cos(elapsed * 21.1) * 0.03;

    // Update shaders
    this._coalUniforms.uTime.value = elapsed;
    this._coalUniforms.uGlow.value = this._cur.coalGlow;
    this._coalUniforms.uBurst.value = this._burst;

    this._flameUniforms.uTime.value = elapsed;
    this._flameUniforms.uScale.value = this._cur.flameScale;
    this._flameUniforms.uAlpha.value = this._cur.flameAlpha;
    this._flameUniforms.uBurst.value = this._burst;

    this._logsMat.emissiveIntensity = 0.25 + this._cur.coalGlow * 0.45 + this._burst * 0.35;

    // Update dynamic lights
    const burstLight = this._burst * 5.2;
    this.fireLight.intensity = (this._cur.lightIntensity + burstLight) * flicker;
    this.fireLight.distance = this._cur.lightDistance + this._burst * 4.0;
    this.fireLight.color.copy(this._cur.lightColor);
    this.fireLight.position.set(
      Math.sin(elapsed * 6.4) * 0.04,
      0.95 + this._cur.flameScale * 0.16 + Math.cos(elapsed * 8.1) * 0.03,
      Math.cos(elapsed * 5.9) * 0.04
    );

    this.bounceLight.intensity = (this._cur.bounceIntensity + this._burst * 1.4) * (0.94 + flicker * 0.06);

    // Update core halo sprite
    const hs = (this._cur.haloScale + this._burst * 0.85) * (0.95 + flicker * 0.05);
    this._haloSprite.scale.set(hs, hs, 1);
    this._haloSprite.material.opacity = Math.min(1, this._cur.haloOpacity + this._burst * 0.3);

    if (this.daylight) {
      this.fireLight.intensity *= 0.14;
      this.bounceLight.intensity *= 0.1;
      this._haloSprite.material.opacity *= 0.14;
    }

    // Update rising ember sparks
    const ePos = this._emberPoints.geometry.attributes.position;
    const eCol = this._emberPoints.geometry.attributes.color;
    const activeEmbers =
      this.state === 'smolder' && this._burst < 0.1
        ? Math.floor(this._emberCount * 0.35)
        : this._emberCount;
    this._emberPoints.geometry.setDrawRange(0, activeEmbers);

    const speedMult = this._cur.emberSpeed + this._burst * 1.65;
    const heightMax = this._cur.emberHeight + this._burst * 1.9;

    for (let i = 0; i < activeEmbers; i++) {
      const phase = this._emberMeta[i * 4];
      const baseSpd = this._emberMeta[i * 4 + 1];
      const rad = this._emberMeta[i * 4 + 2];
      const ang = this._emberMeta[i * 4 + 3];

      const life = (phase + elapsed * baseSpd * speedMult) % 1.0;
      const swirl = ang + life * 4.2 + Math.sin(elapsed * 1.8 + i) * 0.4;
      const spread = rad * (1.0 + life * (2.6 + this._burst * 2.4));
      const y = 0.2 + life * heightMax;

      ePos.setXYZ(i, Math.cos(swirl) * spread, y, Math.sin(swirl) * spread);

      const fade = Math.sin(Math.min(1, life) * Math.PI);
      const bright = fade * ((this.daylight ? 0.21 : 0.85) + this._burst * 0.55);
      eCol.setXYZ(i, bright, bright * (0.52 + (1 - life) * 0.38), bright * (0.12 + this._burst * 0.2));
    }
    ePos.needsUpdate = true;
    eCol.needsUpdate = true;

    // Update subtle rising smoke wisps
    const sPos = this._smokePoints.geometry.attributes.position;
    this._smokeMat.opacity = this._cur.smokeOpacity * (this.daylight ? 0.40 : 1);
    for (let i = 0; i < this._smokeCount; i++) {
      const phase = this._smokeMeta[i * 3];
      const spd = this._smokeMeta[i * 3 + 1];
      const ang = this._smokeMeta[i * 3 + 2];
      const life = (phase + elapsed * spd) % 1.0;
      const drift = 0.12 + life * 0.72;
      sPos.setXYZ(
        i,
        Math.cos(ang + elapsed * 0.35) * drift + wind*life*life*2.1,
        0.9 + life * 3.4,
        Math.sin(ang + elapsed * 0.28) * drift
      );
    }
    sPos.needsUpdate = true;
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
