import * as THREE from 'three';

// Sweep a single narrowing body from the raised tail through two coils to the jaw.
// Orient each cross-section against gravity to keep the dorsal markings on top.
function coil() {
  const points = [[0.51, -0.236, 0.09], [0.49, -0.33, 0.12], [0.42, -0.415, 0.1]];
  for (let i = 0; i <= 28; i++) {
    const angle = i * Math.PI / 8;
    const rise = THREE.MathUtils.smoothstep(i, 9, 21);
    const radius = 0.385 - 0.146 * rise;
    points.push([Math.cos(angle) * radius, -0.42 + 0.128 * rise, -Math.sin(angle) * radius * 0.82]);
  }
  points.push([0.139, -0.257, 0.126], [0.16, -0.213, -0.043],
    [0.073, -0.133, -0.178], [-0.03, -0.055, -0.17], [0, -0.021, -0.062]);
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const segments = 206, sides = 22;
  const body = new THREE.BufferGeometry();
  const positions = [], colors = [], indices = [], scales = [];
  const tan = new THREE.Color(0x99754a);
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3(), right = new THREE.Vector3(), dorsal = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const center = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    right.crossVectors(up, tangent).normalize();
    dorsal.crossVectors(tangent, right);
    const width = 0.032 + 0.05 * THREE.MathUtils.smoothstep(t, 0, 0.22)
      - 0.032 * THREE.MathUtils.smoothstep(t, 0.78, 0.97);
    for (let j = 0; j < sides; j++) {
      const angle = 2 * Math.PI * j / sides;
      const h = Math.cos(angle);
      p.copy(center).addScaledVector(right, width * Math.sin(angle))
        .addScaledVector(dorsal, width * h * 0.89);
      positions.push(p.x, p.y, p.z);
      colors.push(tan.r, tan.g, tan.b);
      // Store a circular coordinate so scale rows wrap seamlessly.
      scales.push(t, Math.sin(angle), h);
      if (!i) continue;
      const a = (i - 1) * sides + j;
      const b = (i - 1) * sides + (j + 1) % sides;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  body.setIndex(indices);
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  body.setAttribute('aScales', new THREE.Float32BufferAttribute(scales, 3));
  body.computeVertexNormals();
  return body;
}

export function rattlesnake(model, pelt) {
  model.add(coil());
  const ochre = 0x946833, pale = 0xc7a66f, ink = 0x291f1c;
  model.add(pelt([
    [-0.122, -0.017, 0.046, 0.045], [-0.089, -0.01, 0.097, 0.052], [-0.065, -0.006, 0.117, 0.059],
    [-0.033, -0.005, 0.119, 0.062],
    [0.004, -0.009, 0.105, 0.063], [0.082, -0.015, 0.066, 0.044],
    [0.114, -0.02, 0.048, 0.031],
  ], ochre, pale, 24));
  model.oval([0, -0.045, 0.036], [0.082, 0.024, 0.09], pale);
  for (const side of [-1, 1]) {
    model.taper([side * 0.11, -0.016, -0.065], [side * 0.076, 0.001, 0.062], 0.018, 0.009, 0x583b22);
    model.oval([side * 0.081, 0.007, 0.047], [0.022, 0.022, 0.022], 0xf6b348);
    model.oval([side * 0.084, 0.009, 0.066], [0.005, 0.018, 0.005], ink);
    model.oval([side * 0.082, 0.03, 0.026], [0.027, 0.013, 0.051], ochre, side * 0.32);
    model.oval([side * 0.05, -0.013, 0.104], [0.009, 0.009, 0.008], ink);
  }
  for (const s of [-1, 1]) {
    model.oval([s * 0.052, 0.047, -0.022], [0.027, 0.006, 0.058], 0x513923, s * 0.36, -0.11);
    model.oval([s * 0.079, 0.015, 0.067], [0.004, 0.004, 0.003], 0xfff9d2);
    model.taper([s * 0.091, -0.031, 0.019], [s * 0.035, -0.035, 0.118], 0.004, 0.002, ink);
  }
  // Thin overlapping keratin segments and a terminal button.
  for (let i = 0; i < 7; i++) {
    const r = 0.035 - i * 0.0028;
    model.oval([0.51 + 0.010 * i, -0.23 + i * 0.028, 0.09],
      [r, 0.024, r * 0.77], i % 2 ? 0xc59853 : 0xf4d899, -0.35);
  }
  model.taper([0, -0.041, 0.11], [0, -0.049, 0.212], 0.007, 0.005, 0xca4750);
  for (const side of [-1, 1]) {
    model.taper([0, -0.049, 0.212], [0.031 * side, -0.038, 0.274], 0.005, 0.001, 0xff7673);
  }
  // Sun-warmed basalt shelf. Keep the underside embedded in the slope.
  const rock = new THREE.SphereGeometry(1, 40, 22);
  const pos = rock.attributes.position;
  const shades = [], basalt = new THREE.Color(), lichen = new THREE.Color(0x808555);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const fault = Math.sin(9 * x + 4 * z + 2 * y) + 0.38 * Math.sin(22 * z - 11 * y);
    const r = 1 + 0.069 * fault + 0.056 * Math.cos(15 * y + x * 5);
    // A shallow flat top rolls away into a broken, lichen-covered rim.
    const edge = THREE.MathUtils.smoothstep(y, 0.34, 0.58);
    pos.setXYZ(i, x * 0.675 * r, THREE.MathUtils.lerp(-0.646 + 0.187 * y + 0.029 * fault,
      -0.488 + 0.004 * fault, edge), z * 0.562 * r);
    const patches = Math.sin(19 * x + 14 * z) * Math.cos(27 * y + 13 * x);
    basalt.set(0x494847).lerp(lichen, THREE.MathUtils.smoothstep(patches, 0.47, 0.92));
    basalt.multiplyScalar(0.83 + 0.22 * fault + 0.2 * y);
    shades.push(basalt.r, basalt.g, basalt.b);
  }
  rock.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  rock.computeVertexNormals();
  model.add(rock);
  for (const part of model.parts) {
    if (!part.hasAttribute('aScales')) {
      part.setAttribute('aScales', new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3));
    }
  }
}
