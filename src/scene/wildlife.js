import { rattlesnake } from './rattlesnake.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The eye line is the local origin. The head watches the clearing while the
// body angles into the brush, leaving the legs, haunch and tail visible.
export const WILDLIFE_SCALE = 1.15;
export const EYE_LOCATIONS = {
  owl: { x: 0.098, z: 0.125, radius: 0.043 },
  deer: { x: 0.131, z: 0.085, radius: 0.026 },
  fox: { x: 0.092, z: 0.090, radius: 0.025 },
  bobcat: { x: 0.103, z: 0.093, radius: 0.030 },
};

export function wildlifeSpecies(item) {
  const key = (item.id + ' ' + item.name).toLowerCase();
  if (key.includes('rattlesnake')) return 'rattlesnake';
  if (/deer|stag/.test(key)) return 'deer';
  if (key.includes('fox')) return 'fox';
  if (/bobcat|cat|lynx/.test(key)) return 'bobcat';
  return 'owl';
}

// Sections progress from tail to nose, each specifying depth, centre height,
// half-width and half-height. Interpolated ventral colour follows the surface.
function pelt(sections, coat, underside, sides = 14) {
  const positions = [], colors = [], indices = [];
  const top = new THREE.Color(coat);
  const belly = new THREE.Color(underside);
  const paint = new THREE.Color();
  for (const [row, [z, y, width, height]] of sections.entries()) {
    for (let j = 0; j < sides; j++) {
      const angle = j * 2 * Math.PI / sides;
      const h = Math.sin(angle);
      positions.push(width * Math.cos(angle), y + height * h, z);
      paint.copy(top).lerp(belly, THREE.MathUtils.smoothstep(-h, 0.12, 0.90));
      colors.push(paint.r, paint.g, paint.b);
      if (row > 0) {
        const a = (row - 1) * sides + j;
        const b = (row - 1) * sides + (j + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  const end = (sections.length - 1) * sides;
  for (let i = 1; i < sides - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  const g = new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function sculpt() {
  const parts = [];
  function add(g, color) {
    g.deleteAttribute('uv');
    if (color !== undefined) {
      const tint = new THREE.Color(color);
      const values = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < values.length; i += 3) tint.toArray(values, i);
      g.setAttribute('color', new THREE.BufferAttribute(values, 3));
    }
    parts.push(g);
    return g;
  }
  function oval(pos, scale, color, roll = 0, pitch = 0) {
    // Crests, markings and toes occupy only a few pixels at the treeline.
    const small = Math.max(...scale) < 0.15;
    const g = new THREE.SphereGeometry(1, small ? 12 : 24, small ? 8 : 16);
    g.scale(...scale).rotateZ(roll).rotateX(pitch).translate(...pos);
    return add(g, color);
  }
  function taper(from, to, base, tip, color, width = 1) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const axis = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(tip, base, axis.length(), 12);
    g.scale(width, 1, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()));
    g.translate(...a.add(b).multiplyScalar(0.5).toArray());
    return add(g, color);
  }
  function finish() {
    const g = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    return g;
  }
  return { parts, add, oval, taper, finish };
}

// A continuous contour from shoulder to pastern avoids seams at bent joints.
// Rotating a pelt section onto its end gives each joint an elliptical profile.
function leg(model, x, joints, coat, stocking) {
  const rings = joints.map(([y, z, width, depth]) => [-y, z, width, depth]);
  const sides = 10;
  const geometry = pelt(rings, coat, coat, sides);
  const colors = geometry.attributes.color;
  const upper = new THREE.Color(coat), lower = new THREE.Color(stocking);
  const tint = new THREE.Color();
  for (let row = 0; row < joints.length; row++) {
    tint.copy(upper).lerp(lower, THREE.MathUtils.smoothstep(row, 2, joints.length - 2));
    for (let i = 0; i < sides; i++) colors.setXYZ(row * sides + i, tint.r, tint.g, tint.b);
  }
  model.add(geometry.rotateX(Math.PI / 2).translate(x, 0, 0));
}

function eyes(model, species) {
  const { x, z, radius } = EYE_LOCATIONS[species];
  for (const side of [-1, 1]) {
    model.oval([side * x, 0, z - 0.010], [radius * 1.26, radius, 0.022], 0x2b211c);
  }
}

// Curved overlapping coverts. Each feather has a dark shaft and a pale
// terminal band. All plumage joins the same opaque geometry as the perch.
function feather(model, anchor, length, width, roll, pitch, base, tip) {
  const g = new THREE.PlaneGeometry(1, 1, 4, 7);
  const { position, uv } = g.attributes;
  const colors = [];
  const body = new THREE.Color(base), band = new THREE.Color(tip);
  const tint = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const s = uv.getX(i) * 2 - 1, t = 1 - uv.getY(i);
    const spread = Math.sqrt(Math.max(0, 1 - (t * 1.68 - 0.69) ** 2));
    position.setXYZ(i, s * width * spread, -t * length,
      width * (0.16 * Math.sin(t * Math.PI) - 0.19 * s * s + 0.04 * t));
    const bar = t > 0.77 || (t > 0.52 && t < 0.59);
    tint.copy(body).lerp(band, bar ? 0.93 : 0.32);
    tint.multiplyScalar(s === 0 ? 0.67 : 1);
    colors.push(tint.r, tint.g, tint.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  model.add(g.rotateX(pitch).rotateZ(roll).translate(...anchor));
}

function owl(model, horned) {
  const back = horned ? 0x714326 : 0x645447;
  const wheat = horned ? 0xd3a268 : 0xd2c5ac;
  const wing = horned ? 0x422f25 : 0x463a31;
  const cream = 0xe3dac6;
  model.oval([0, -0.29, -0.12], [0.226, 0.34, 0.206], wheat, 0, 0.13);
  model.oval([0, 0.013, -0.082], [0.239, 0.20, 0.194], back);
  // Follow the curved breast so the bars wrap around into the wings.
  for (let row = 0; row < 7; row++) {
    const t = (row - 2) * 0.19;
    const r = Math.sqrt(1 - t * t);
    for (let j = -4; j <= 4; j++) {
      const a = (j + (row % 2) * 0.38) * 0.273;
      const offset = 0.008 * Math.sin(j * 8 + row * 29);
      const y = -0.29 - 0.34 * t + offset - 0.031 * Math.cos(a * 1.6);
      feather(model, [0.215 * r * Math.sin(a), y, -0.094 + 0.203 * r * Math.cos(a) + (y + 0.29) * 0.13],
        0.104 + offset, 0.041, -a * 0.22 + offset * 5, t * 0.79 + 0.13, horned ? back : 0x867460, horned ? wheat : cream);
    }
  }
  for (const side of [-1, 1]) {
    const x = side * 0.099;
    model.oval([x, -0.006, 0.059], [0.126, 0.148, 0.060], wing, -side * 0.21);
    model.oval([x, -0.004, 0.072], [0.112, 0.132, 0.054], wheat, -side * 0.21);
    // Radial facial disc and dark, forward-facing sockets.
    for (let j = 0; j < 31; j++) {
      const a = j * Math.PI * 2 / 31;
      const offset = side * 0.084 * Math.cos(a);
      model.oval([x + offset, 0.097 * Math.sin(a), 0.102 - 0.009 * Math.abs(Math.sin(a))],
        [0.012, 0.026 + 0.004 * Math.sin(j), 0.008], j % 6 ? wheat : back, -side * (Math.PI / 2 - a));
    }
    model.oval([x, 0, 0.116], [0.077, 0.073, 0.022], wing);
    model.oval([x, 0.006, 0.123], [0.059, 0.053, 0.018], 0x211b18);
    model.oval([x, 0.068, 0.132], [0.102, 0.019, 0.021], cream, side * (horned ? 0.49 : 0.13));
    model.oval([side * 0.18, -0.31, -0.136], [0.086, 0.301, 0.157], wing, -side * 0.13, 0.23);
    for (let j = 0; j < 5; j++) {
      model.oval([side * (0.028 + j * 0.034), -0.55, -0.22 - j * 0.018],
        [0.037, 0.195 - 0.015 * j, 0.046], j % 2 ? back : wing, side * 0.11, 0.35);
      for (let k = 0; k < 4; k++) {
        feather(model, [side * (0.184 + k * 0.019), -0.148 - j * 0.068,
          0.044 - k * 0.023 - j * 0.015], 0.151, 0.036, -side * 0.105, 0.39, wing, wheat);
      }
    }
    if (horned) {
      for (let i = 0; i < 8; i++) {
        model.taper([side * (0.079 + i * 0.016), 0.1, -0.024],
          [side * (0.214 + i * 0.006), 0.298 - i * 0.011 + 0.017 * Math.sin(i * 5.1), -0.096 - i * 0.009],
          0.034, 0.001, i % 3 ? back : wing);
      }
    }
    for (let j = 0; j < 3; j++) {
      const toe = x + (j - 1) * 0.032;
      model.oval([toe, -0.569, 0.006], [0.016, 0.044, 0.022], 0xc6a578, 0, -0.56);
      model.taper([toe, -0.588, 0.025], [toe, -0.644, 0.017], 0.013, 0.002, 0x3b2e25);
    }
  }
  if (horned) model.oval([0, -0.168, 0.094], [0.111, 0.061, 0.03], cream);
  model.oval([0, -0.034, 0.128], [0.036, 0.05, 0.043], horned ? 0x514135 : 0xbd9444);
  model.taper([0, -0.043, 0.145], [0, -0.115, 0.16], 0.031, 0.003, horned ? 0x443629 : 0xaf7732);
  const bough = new THREE.CatmullRomCurve3([
    [-0.49, -0.67, -0.11], [-0.22, -0.62, -0.07], [0.19, -0.62, -0.057], [0.477, -0.56, -0.035],
  ].map(p => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(bough, 22, 0.061, 12);
  const bark = [], tone = new THREE.Color();
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = uv.getX(i), a = uv.getY(i) * Math.PI * 2;
    const p = new THREE.Vector3().fromBufferAttribute(position, i);
    const grain = Math.cos(a * 5 + Math.sin(t * 11));
    p.lerp(bough.getPointAt(t), t ** 3 * 0.64 - 0.13 * grain);
    position.setXYZ(i, p.x, p.y, p.z);
    tone.setHex(p.y > -0.59 && Math.sin(t * 47) > -0.35 ? 0x57613e : 0x5a4231).multiplyScalar(0.87 + 0.32 * grain);
    bark.push(tone.r, tone.g, tone.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(bark, 3));
  g.computeVertexNormals();
  model.add(g);
  model.taper([0.24, -0.612, -0.072], [0.42, -0.53, -0.26], 0.036, 0.008, 0x554739);
}

function deer(model, floor) {
  const coat = 0x956e4b, pale = 0xc8ad86, hoof = 0x39302b, bone = 0xaf9372;
  model.add(pelt([
    [-1.36, -0.57, 0.045, 0.09], [-1.23, -0.55, 0.225, 0.26],
    [-0.95, -0.53, 0.257, 0.29], [-0.66, -0.55, 0.230, 0.255],
    [-0.39, -0.52, 0.239, 0.30], [-0.21, -0.49, 0.155, 0.18],
  ], coat, pale));
  for (const side of [-1, 1]) {
    for (const hind of [false, true]) {
      const z = (hind ? -1.12 : -0.37) + side * 0.062;
      const hock = z - (hind ? 0.068 : 0.003);
      const x = side * 0.148;
      leg(model, x, [
        [-0.43, z, 0.069, 0.115], [-0.57, z, 0.102, hind ? 0.162 : 0.113],
        [-0.73, z + (hind ? 0.063 : 0), 0.077, 0.088],
        [-0.82, z + (hind ? 0.030 : -0.015), 0.053, 0.059],
        [floor + Math.min(0.21, (-0.82 - floor) * 0.55), hock, 0.039, 0.047], [floor + 0.065, hock + 0.028, 0.033, 0.035],
        [floor + 0.034, hock + 0.043, 0.036, 0.046],
      ], coat, pale);
      model.oval([x, floor + 0.038, hock + 0.059], [0.044, 0.040, 0.068], hoof);
    }
  }
  model.oval([0, -0.546, -1.34], [0.081, 0.143, 0.062], 0x453c34, 0, 0.28);
  for (const part of model.parts) part.rotateY(1.00);
  model.taper([-0.27, -0.52, -0.20], [0, -0.092, -0.11], 0.186, 0.111, coat);
  model.add(pelt([[-0.23, 0.001, 0.063, 0.080], [-0.105, -0.003, 0.154, 0.164],
    [0.041, -0.015, 0.141, 0.129], [0.153, -0.057, 0.096, 0.088], [0.269, -0.084, 0.063, 0.053]], coat, pale));
  model.oval([0, -0.082, 0.264], [0.062, 0.046, 0.033], hoof);
  for (const side of [-1, 1]) {
    model.oval([side * 0.205, 0.126, -0.123], [0.060, 0.158, 0.052], coat, -side * 0.92);
    model.oval([side * 0.217, 0.136, -0.083], [0.035, 0.106, 0.021], pale, -side * 0.92);
    model.oval([side * 0.123, 0.033, 0.067], [0.033, 0.013, 0.033], pale, side * 0.32);
    model.oval([side * 0.029, -0.066, 0.288], [0.013, 0.008, 0.006], 0x171718);
    const burr = [side * 0.093, 0.113, -0.129], fork = [side * 0.179, 0.326, -0.163];
    const bend = [side * 0.334, 0.488, -0.245], crown = [side * 0.388, 0.654, -0.237];
    model.taper(burr, fork, 0.037, 0.032, bone);
    model.taper(fork, bend, 0.033, 0.027, bone);
    model.taper(bend, crown, 0.027, 0.018, bone);
    model.taper(crown, [side * 0.41, 0.79, -0.18], 0.019, 0.002, bone);
    model.taper(fork, [side * 0.190, 0.46, -0.02], 0.025, 0.003, bone);
    model.taper(bend, [side * 0.29, 0.685, -0.12], 0.023, 0.002, bone);
  }
  eyes(model, 'deer');
}

function carnivore(model, fox, floor) {
  const coat = fox ? 0xc46836 : 0xab906f;
  const shadow = fox ? 0x523a31 : 0x705b47;
  const pale = fox ? 0xe3ceab : 0xd4c0a2;
  const length = fox ? 0.80 : 0.89;
  const hip = floor * 0.46;
  model.add(pelt([
    [-length, hip, 0.045, 0.060], [-length * 0.85, hip + 0.027, 0.154, 0.171],
    [-length * 0.57, hip + 0.035, 0.161, 0.141], [-0.256, hip + 0.06, 0.172, 0.185],
    [-0.125, hip + 0.094, 0.126, 0.155], [-0.087, -0.073, 0.082, 0.083],
  ], coat, pale));
  for (const side of [-1, 1]) {
    for (const hind of [false, true]) {
      const z = (hind ? -length * 0.80 : -0.202) + 0.043 * side;
      const x = side * 0.102;
      const ankle = z - (hind ? 0.048 : 0.020);
      leg(model, x, [
        [hip + 0.10, z, 0.058, 0.079], [hip + 0.022, z, 0.086, hind ? 0.126 : 0.087],
        [hip - 0.049, z + 0.015, 0.077, hind ? 0.104 : 0.073],
        [floor * 0.70, z + (hind ? 0.024 : -0.018), 0.045, 0.049],
        [floor + 0.096, ankle, 0.033, 0.038], [floor + 0.033, ankle + 0.012, 0.032, 0.040],
      ], coat, fox ? shadow : pale);
      model.oval([x, floor + 0.031, ankle + 0.032], [0.046, 0.034, 0.066], fox ? shadow : pale);
    }
    if (!fox) {
      for (let j = 0; j < 6; j++) {
        const z = -0.27 - 0.085 * j;
        model.oval([side * (j > 4 ? 0.142 : 0.153), hip + 0.05 + 0.035 * (j % 2), z],
          [0.015, 0.035, 0.022], shadow, 0, -0.35);
      }
    }
  }
  // From a thick brush at the rump to a contrasting tail tip.
  const tail = fox ? [
    [-0.85, hip + 0.09, 0.008, 0.013], [-0.71, hip + 0.015, 0.080, 0.103],
    [-0.62, hip - 0.013, 0.104, 0.126], [-0.44, hip - 0.022, 0.134, 0.149],
    [-0.22, hip + 0.006, 0.131, 0.121], [0, hip + 0.052, 0.051, 0.056],
  ] : [[-0.26, hip + 0.08, 0.030, 0.037], [-0.19, hip + 0.044, 0.069, 0.075],
    [-0.08, hip + 0.05, 0.065, 0.069], [0, hip + 0.068, 0.054, 0.054]];
  const tailMesh = pelt(tail, coat, pale);
  const fur = tailMesh.attributes.color, tip = new THREE.Color(fox ? pale : shadow);
  for (let i = 0; i < 28; i++) fur.setXYZ(i, tip.r, tip.g, tip.b);
  model.add(tailMesh.rotateY(fox ? -0.60 : 0.36).translate(0, 0, -length + 0.075));
  for (const part of model.parts) part.rotateY(fox ? -0.82 : 0.87);
  // Join the cheek ruff to the angled shoulders.
  model.oval([fox ? 0.113 : -0.113, -0.139, -0.089], [0.136, 0.187, 0.128], coat, fox ? 0.55 : -0.55);
  model.add(pelt([[-0.187, -0.017, 0.082, 0.085], [-0.093, 0.002, 0.152, 0.142],
    [0.029, -0.009, fox ? 0.120 : 0.149, 0.117], [0.115, -0.049, 0.093, 0.069],
    [fox ? 0.229 : 0.149, -0.061, 0.039, 0.037]], coat, pale));
  model.oval([0, -0.052, fox ? 0.224 : 0.152], [0.040, 0.030, 0.024], 0x372a25);
  for (const side of [-1, 1]) {
    const jawZ = fox ? 0.157 : 0.107;
    model.oval([side * 0.039, -0.078, jawZ], [0.043, 0.034, 0.052], pale);
    model.oval([side * 0.082, 0.039, 0.071], [0.037, 0.011, 0.018], pale, side * 0.32);
    if (!fox) {
      for (let j = 0; j < 3; j++) {
        model.taper([side * 0.095, 0.022 - j * 0.024, 0.073],
          [side * 0.143, 0.008 - j * 0.033, 0.029], 0.011, 0.004, shadow);
      }
    }
    const ear = [side * 0.151, fox ? 0.276 : 0.201, -0.086];
    model.taper([side * 0.094, 0.073, -0.071], ear, 0.074, 0.004, shadow);
    model.taper([side * 0.099, 0.094, -0.043], [ear[0], ear[1] - 0.037, ear[2] + 0.014], 0.041, 0.003, coat);
    if (!fox) {
      model.taper(ear, [side * 0.174, 0.266, -0.092], 0.016, 0.001, shadow);
      model.taper([side * 0.11, -0.008, 0.018], [side * 0.182, -0.116, -0.016], 0.066, 0.003, pale);
    }
  }
  eyes(model, fox ? 'fox' : 'bobcat');
}

export function buildWildlifeGeometry(item, localGround) {
  const species = wildlifeSpecies(item);
  const model = sculpt();
  if (species === 'rattlesnake') rattlesnake(model, pelt);
  else if (species === 'owl') owl(model, /horned/i.test(item.id + ' ' + item.name));
  else if (species === 'deer') deer(model, THREE.MathUtils.clamp(localGround, -1.52, -0.96));
  else carnivore(model, species === 'fox', THREE.MathUtils.clamp(localGround, -0.83, -0.42));
  return model.finish();
}

export function createWildlifeMaterial(uvOrigin, snake = false, owl = false) {
  return new THREE.ShaderMaterial({
    defines: snake ? { RATTLESNAKE: 1 } : owl ? { OWL: 1 } : {},
    vertexColors: true,
    transparent: true,
    uniforms: {
      uReveal: { value: 0 },
      uTime: { value: 0 },
      uUvOrigin: uvOrigin ?? { value: new THREE.Vector3(0, 2, 6) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vCoat;
      varying vec3 vSurface;
      varying vec3 vNormal;
      varying vec3 vToLamp;
      uniform vec3 uUvOrigin;
      uniform float uTime;
      #ifdef RATTLESNAKE
        attribute vec3 aScales;
        varying vec3 vScales;
      #endif
      void main() {
        vec3 p = position;
        #ifdef RATTLESNAKE
          vScales = aScales;
          if (p.x > 0.46 && p.y > -0.26) {
            float shake = smoothstep(0.15, 0.65, sin(uTime * 2.2));
            p.x += (p.y + 0.26) * 0.18 * shake * sin(uTime * 71.0);
          }
          if (p.z > 0.125 && p.y > -0.09) {
            float flick = smoothstep(0.64, 0.94, sin(uTime * 2.8));
            p.z = mix(0.116, p.z, flick);
            p.y += flick * 0.012 * sin(uTime * 36.0);
          }
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vNormal = normalMatrix * normal;
        vSurface = position;
        vCoat = color;
        vToLamp = (viewMatrix * vec4(uUvOrigin, 1.0)).xyz - mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uReveal;
      #ifdef RATTLESNAKE
        varying vec3 vScales;
        vec3 scales(vec3 coords, float grain, vec3 base) {
          vec3 ink = vec3(0.065, 0.037, 0.019);
          vec3 straw = vec3(0.65, 0.50, 0.31);
          float t = coords.x;
          float h = coords.z;
          float angle = atan(coords.y, h);
          float repeatAlong = t * 23.0 + 0.092 * sin(t * 37.0);
          float band = abs(fract(repeatAlong) - 0.5);
          float spot = length(vec2(band * 2.7, (1.0 - h) * 1.14)) + grain * 0.11;
          float fleck = length(vec2((0.5 - band) * 4.6, h * 2.9));
          float mark = min(spot, fleck);
          vec3 pigment = mix(ink, straw, smoothstep(0.85, 0.94, mark));
          pigment = mix(pigment, base, smoothstep(0.98, 1.09, mark));
          pigment = mix(pigment, straw, smoothstep(0.32, 0.66, -h));
          if (t < 0.103) pigment = mix(ink, straw, smoothstep(0.41, 0.49, fract(t * 41.0)));
          // Stagger keels, filtering them out below pixel size in the clearing.
          float row = angle * 3.819719;
          vec2 lattice = vec2(t * 216.0 + 0.5 * floor(row), row);
          vec2 q = fract(lattice) - 0.5;
          float relief = 0.12 - 0.38 * smoothstep(0.24, 0.56, length(q));
          return pigment * (1.0 + relief * (1.0 - smoothstep(0.22, 0.86, fwidth(t) * 216.0)));
        }
      #endif
      varying vec3 vCoat;
      varying vec3 vSurface;
      varying vec3 vNormal;
      varying vec3 vToLamp;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 key = normalize(normalize(vToLamp) + vec3(-0.80, 0.95, 0.0));
        float light = max(dot(n, key), 0.0);
        float edge = max(dot(n, normalize(vec3(0.78, 0.54, -0.64))), 0.0);
        // Pigment grain is locked to the sculpt as the viewer turns.
        vec3 cell = floor(vSurface * vec3(365.0, 247.0, 365.0));
        float grain = fract(sin(dot(cell, vec3(51.1, 91.3, 37.7))) * 4672.9);
        vec3 coat = vCoat;
        #ifdef RATTLESNAKE
          if (dot(vScales.yz, vScales.yz) > 0.5) coat = scales(vScales, grain, vCoat);
        #endif
        #ifdef OWL
          // Mottling continues around the crown and the folded back of the wings.
          float crest = smoothstep(0.075, 0.145, vSurface.y);
          float mantle = max(crest, smoothstep(-0.06, 0.13, -vSurface.z) * step(-0.54, vSurface.y));
          vec2 strokes = vSurface.xy * vec2(38., 22.) + vec2(vSurface.z * 23., 0.);
          strokes.x += floor(strokes.y) * 0.47;
          float fleck = length(fract(strokes) - 0.5);
          float mark = smoothstep(0.18, 0.36, fleck + grain * 0.18);
          coat = mix(coat, mix(vec3(0.46,0.33,0.21), coat * 0.78, mark), mantle);
        #endif
        vec3 fur = (0.85 + 0.30 * grain) * coat * (vec3(0.21, 0.24, 0.31) + light * vec3(1.06, 0.98, 0.88));
        gl_FragColor = vec4(fur + coat * edge * vec3(0.24, 0.29, 0.39),
          smoothstep(0.0, 0.65, uReveal));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
