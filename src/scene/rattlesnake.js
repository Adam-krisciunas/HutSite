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
  const segments = 156, sides = 12;
  const body = new THREE.BufferGeometry();
  const positions = [], colors = [], indices = [];
  const tan = new THREE.Color(0xc79b61), cream = new THREE.Color(0xf2d499);
  const saddle = new THREE.Color(0x513323), pigment = new THREE.Color();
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
      const band = Math.abs((i % 6) - 3);
      const diamond = band + (1 - h) * 2.6;
      pigment.copy(tan);
      if (h < -0.35) pigment.copy(cream);
      else if (i < 16) pigment.copy(i % 4 < 2 ? saddle : cream);
      else if (diamond < 2.25 || (h < 0.25 && band === 3)) pigment.copy(saddle);
      else if (diamond < 3.2) pigment.copy(cream);
      colors.push(pigment.r, pigment.g, pigment.b);
      if (!i) continue;
      const a = (i - 1) * sides + j;
      const b = (i - 1) * sides + (j + 1) % sides;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  body.setIndex(indices);
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  body.computeVertexNormals();
  return body;
}

export function rattlesnake(model, pelt) {
  model.add(coil());
  const ochre = 0xbe8b4a, pale = 0xebce98, ink = 0x291f1c;
  model.add(pelt([
    [-0.122, -0.017, 0.046, 0.045], [-0.065, -0.006, 0.118, 0.061],
    [0.004, -0.009, 0.105, 0.063], [0.082, -0.015, 0.066, 0.044],
    [0.114, -0.02, 0.048, 0.031],
  ], ochre, pale));
  model.oval([0, -0.045, 0.036], [0.082, 0.024, 0.09], pale);
  for (const side of [-1, 1]) {
    model.taper([side * 0.11, -0.016, -0.065], [side * 0.076, 0.001, 0.062], 0.018, 0.009, 0x583b22);
    model.oval([side * 0.081, 0.007, 0.047], [0.022, 0.022, 0.022], 0xf6b348);
    model.oval([side * 0.084, 0.009, 0.066], [0.005, 0.018, 0.005], ink);
    model.oval([side * 0.082, 0.03, 0.026], [0.027, 0.013, 0.051], ochre, side * 0.32);
    model.oval([side * 0.05, -0.013, 0.104], [0.009, 0.009, 0.008], ink);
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
  const rock = new THREE.CylinderGeometry(0.60, 0.66, 0.205, 10, 2);
  const pos = rock.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const fracture = 1 + 0.08 * Math.sin(14 * x + 6 * y) * Math.cos(11 * z) + 0.05 * Math.sin(29 * y);
    const side = 1 + 0.11 * Math.cos(9 * z + 5 * x);
    pos.setXYZ(i, x * fracture * side, y - 0.5865, z * fracture * 0.79);
  }
  rock.computeVertexNormals();
  model.add(rock, 0x54504d);
  for (const [x, z, width] of [[-0.56, 0.26, 0.13], [-0.47, 0.36, 0.085], [0.52, -0.21, 0.15]]) {
    model.oval([x, -0.604, z], [width, 0.093, width * 0.92], 0x6d6253, x);
  }
}
