import * as THREE from 'three';

// Cross sections follow a curved spine. Keep the dorsal side upright through
// turns so the newt's two rows of spots and monitor's bands follow the skin.
function spine(model, sections, monitor) {
  const curve = new THREE.CatmullRomCurve3(sections.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const steps = (sections.length - 1) * 12,
    sides = 40;
  const mesh = new THREE.TubeGeometry(curve, steps, 1, sides);
  const pos = mesh.attributes.position;
  const colors = [],
    color = new THREE.Color();
  const right = new THREE.Vector3(),
    up = new THREE.Vector3(),
    p = new THREE.Vector3();
  const back = new THREE.Color(monitor ? 0x3a3931 : 0xf16c16);
  const belly = new THREE.Color(monitor ? 0xc6ae7e : 0xffb342);
  const ink = new THREE.Color(monitor ? 0x201e1c : 0x662913);
  const spot = new THREE.Color(monitor ? 0xe0b852 : 0xe6300c);
  const smooth = THREE.MathUtils.smoothstep;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      row = i / 12;
    const k = Math.min(Math.floor(row), sections.length - 2);
    const radius = (axis) => THREE.MathUtils.lerp(sections[k][axis], sections[k + 1][axis], row - k);
    const center = curve.getPoint(t),
      tangent = curve.getTangent(t);
    right.set(tangent.z, 0, -tangent.x).normalize();
    up.crossVectors(tangent, right);
    for (let j = 0; j <= sides; j++) {
      const a = (2 * Math.PI * j) / sides,
        h = Math.cos(a);
      p.copy(center)
        .addScaledVector(right, radius(3) * Math.sin(a))
        .addScaledVector(up, radius(4) * h);
      pos.setXYZ(i * (sides + 1) + j, p.x, p.y, p.z);
      color.copy(back).lerp(belly, smooth(-h, 0.18, 0.87));
      if (monitor) {
        // Yellow ocelli on the flanks give way to narrow bands on the swimming tail.
        const rings = Math.sin(row * 8.5 + Math.sin(3 * a) * 0.47);
        const ocellus = Math.hypot(Math.sin(a * 5), Math.sin(row * 4.2 + 0.31 * Math.cos(a * 5)));
        const dots = (1 - smooth(ocellus, 0.46, 0.83)) * smooth(ocellus, 0.04, 0.39);
        color.lerp(
          spot,
          THREE.MathUtils.lerp(dots * smooth(h, -0.45, 0.12), smooth(rings, 0.13, 0.85), smooth(row, 5, 6)),
        );
      } else if (row > 1.3 && row < 6.9) {
        const d = Math.hypot((h - 0.59) * 4.5, (row - Math.round(row)) * 4.1);
        color.lerp(ink, 1 - smooth(d, 0.82, 1.1)).lerp(spot, 1 - smooth(d, 0.39, 0.73));
      }
      colors.push(color.r, color.g, color.b);
    }
  }
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.computeVertexNormals();
  model.add(mesh);
}

export function groundWildlife(model, pelt, monitor) {
  const coat = monitor ? 0x484437 : 0xf07116,
    pale = monitor ? 0xd4ba83 : 0xffb94b;
  const ink = monitor ? 0x26241f : 0x87331c;
  const ground = monitor ? -0.37 : -0.2;
  const sections = monitor
    ? [
        [0, -0.023, -0.073, 0.071, 0.067],
        [-0.05, -0.081, -0.234, 0.078, 0.077],
        [-0.208, -0.183, -0.335, 0.114, 0.114],
        [-0.405, -0.207, -0.398, 0.16, 0.137],
        [-0.625, -0.222, -0.45, 0.174, 0.14],
        [-0.825, -0.232, -0.47, 0.135, 0.121],
        [-1.098, -0.266, -0.43, 0.079, 0.1],
        [-1.329, -0.292, -0.289, 0.059, 0.078],
        [-1.4, -0.307, -0.046, 0.041, 0.063],
        [-1.238, -0.321, 0.145, 0.032, 0.047],
        [-0.923, -0.341, 0.192, 0.021, 0.029],
        [-0.626, -0.361, 0.272, 0.003, 0.006],
      ]
    : [
        [0, -0.035, -0.057, 0.069, 0.061],
        [-0.031, -0.074, -0.14, 0.078, 0.067],
        [-0.131, -0.105, -0.205, 0.089, 0.076],
        [-0.252, -0.109, -0.219, 0.101, 0.085],
        [-0.376, -0.114, -0.244, 0.094, 0.081],
        [-0.5, -0.124, -0.288, 0.076, 0.064],
        [-0.609, -0.143, -0.304, 0.061, 0.056],
        [-0.763, -0.154, -0.28, 0.045, 0.044],
        [-0.876, -0.167, -0.154, 0.028, 0.034],
        [-0.862, -0.183, 0.025, 0.012, 0.017],
        [-0.779, -0.196, 0.108, 0.002, 0.003],
      ];
  spine(model, sections, monitor);
  model.add(
    pelt(
      monitor
        ? [
            [-0.15, -0.032, 0.073, 0.066],
            [-0.083, -0.021, 0.107, 0.079],
            [0, -0.025, 0.111, 0.081],
            [0.091, -0.038, 0.091, 0.067],
            [0.204, -0.048, 0.062, 0.045],
            [0.246, -0.049, 0.035, 0.03],
          ]
        : [
            [-0.105, -0.046, 0.062, 0.054],
            [-0.045, -0.035, 0.111, 0.073],
            [0.025, -0.032, 0.12, 0.071],
            [0.105, -0.041, 0.096, 0.053],
            [0.15, -0.046, 0.06, 0.036],
            [0.163, -0.046, 0.021, 0.02],
          ],
      coat,
      pale,
      28,
    ),
  );
  for (const side of [-1, 1]) {
    const x = side * (monitor ? 0.096 : 0.083);
    model.oval([x, 0, 0.042], [0.036, 0.036, 0.041], coat);
    model.oval([x, 0, 0.068], [0.026, 0.023, 0.018], 0x2d241c);
    model.oval([side * 0.041, -0.028, monitor ? 0.226 : 0.146], [0.007, 0.005, 0.009], ink);
    if (monitor) {
      model.taper([x, -0.014, 0.052], [side * 0.094, -0.037, -0.129], 0.009, 0.023, ink);
      model.taper([side * 0.095, -0.063, 0.045], [side * 0.027, -0.064, 0.246], 0.005, 0.002, ink);
      model.taper([0, -0.065, 0.329], [side * 0.029, -0.057, 0.407], 0.005, 0.001, 0x705482);
    }
    for (const hind of [false, true]) {
      const [cx, cy, cz, r] = sections[hind ? 5 : 2];
      const direction = hind ? -1 : 1;
      const hip = [cx, cy, cz + r * side * 0.55];
      const elbow = [cx - direction * r * 0.67, cy - 0.034, cz + side * r * 1.59];
      const foot = [cx + direction * r * 0.39, ground + 0.019, cz + side * r * 2.02];
      const size = monitor ? 0.057 : 0.031;
      model.taper(hip, elbow, size * 1.3, size, coat);
      model.oval(elbow, [size, size, size], coat);
      model.taper(elbow, foot, size, size * 0.53, coat);
      model.oval(foot, [size * 0.77, 0.02, size * 0.71], coat);
      const toes = monitor || hind ? 5 : 4;
      for (let j = 0; j < toes; j++) {
        const angle = (j - (toes - 1) / 2) * 0.49 + (hind ? 0.51 : 1.05);
        const reach = size * (2.27 + 0.55 * Math.sin(j * 0.85));
        const tip = [foot[0] + reach * Math.sin(angle), ground + 0.007, foot[2] + side * reach * Math.cos(angle)];
        model.taper(foot, tip, 0.013, 0.005, monitor ? coat : 0xfa8c2c);
        if (monitor) model.taper(tip, [tip[0] + 0.021, ground, tip[2] + side * 0.009], 0.007, 0.001, ink);
      }
    }
  }
  if (!monitor) nurseLog(model);
  if (monitor) model.taper([0, -0.064, 0.227], [0, -0.065, 0.331], 0.011, 0.006, 0x705482);
}

// A fallen trunk lifts the eft into the visitor's sightline. Flatten the crest
// just under its feet and split the ends into alternating ridges of bark.
function nurseLog(model) {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 64, 28);
  const { position, normal } = geometry.attributes;
  const colors = [],
    tint = new THREE.Color(),
    moss = new THREE.Color(0x69783a);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const a = Math.atan2(x, z);
    const groove = Math.sin(a * 23 + y * 3 + Math.sin(y * 13) * 0.42);
    const fault = Math.cos(a * 7 - y * 2);
    const r = 1 + 0.045 * groove + 0.033 * fault;
    if (normal.getY(i)) {
      tint.setHex(0x95704a);
    } else {
      const patches = Math.sin(21 * y + 3 * a) * Math.cos(11 * a + y * 4);
      tint.setHex(0x574130).lerp(moss, THREE.MathUtils.smoothstep(-x + 0.42 * patches, 0.07, 0.83));
      tint.multiplyScalar(0.88 + 0.23 * groove + 0.13 * fault + 0.13 * patches);
    }
    colors.push(tint.r, tint.g, tint.b);
    position.setXYZ(i, x * r * 0.29, y * 1.47 + y ** 5 * 1.32 * fault, z * r * 0.54);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.rotateZ(-Math.PI / 2).translate(-0.36, -0.435, -0.133);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > -0.211) p.setY(i, -0.202 + 0.006 * Math.sin(p.getX(i) * 19 + p.getZ(i) * 12));
  }
  geometry.computeVertexNormals();
  model.add(geometry);
}
