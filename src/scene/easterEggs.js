import * as THREE from 'three';

/**
 * Shared compass-bearing world placement helper (matches sky.js convention):
 *   bearingDeg = 0°   -> North (-Z)
 *   bearingDeg = 90°  -> East  (+X)
 *   bearingDeg = 180° -> South (+Z)
 *   bearingDeg = 270° -> West  (-X)
 */
export function bearingToWorld(bearingDeg, distance, elevation = 0) {
  const azRad = THREE.MathUtils.degToRad(bearingDeg);
  return new THREE.Vector3(
    distance * Math.sin(azRad),
    elevation,
    -distance * Math.cos(azRad)
  );
}

function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1.0 : 0.0;
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

function createSeededRandom(seed = 88421) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Helper to create a TRS Matrix4 cleanly.
 */
function makeTransform(pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  m.compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    q,
    new THREE.Vector3(scale[0], scale[1], scale[2])
  );
  return m;
}

/**
 * Merges an array of { geometry, matrix, color, glow } parts into a single
 * non-indexed BufferGeometry with position, normal, color, and aGlow attributes.
 */
function mergeSculptParts(parts) {
  const prepared = [];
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
    prepared.push({
      geom,
      color: new THREE.Color(part.color),
      glow: part.glow ?? 0.0,
      count,
    });
    part.geometry.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const glows = new Float32Array(totalVerts);

  let offset = 0;
  for (const item of prepared) {
    positions.set(item.geom.attributes.position.array, offset * 3);
    normals.set(item.geom.attributes.normal.array, offset * 3);
    const { r, g, b } = item.color;
    for (let i = 0; i < item.count; i++) {
      const idx = (offset + i) * 3;
      colors[idx] = r;
      colors[idx + 1] = g;
      colors[idx + 2] = b;
      glows[offset + i] = item.glow;
    }
    offset += item.count;
    item.geom.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  merged.setAttribute('aGlow', new THREE.BufferAttribute(glows, 1));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds a stylized procedural 3D hooded Dark Angels veteran silhouette (~2.25m tall).
 * Local +Z faces forward toward the campfire clearing. Merged into 1 draw call.
 */
function buildDarkAngelsGeometry() {
  const parts = [];
  const armorDark = 0x133824;
  const armorMid = 0x1b4b31;
  const armorTrim = 0xc5ba9a;
  const robeBone = 0xc2b89d;
  const cowlDark = 0x1e2c24;
  const shadowInner = 0x09110d;
  const emeraldGlow = 0x34d399;
  const swordSteel = 0x9aa8bc;
  const swordEdge = 0x5eead4;

  // Armored greaves & boots
  parts.push({
    geometry: new THREE.CylinderGeometry(0.14, 0.17, 0.82, 10),
    matrix: makeTransform([-0.21, 0.41, 0.02]),
    color: armorDark,
  });
  parts.push({
    geometry: new THREE.CylinderGeometry(0.14, 0.17, 0.82, 10),
    matrix: makeTransform([0.21, 0.41, 0.02]),
    color: armorDark,
  });
  // Knee guards
  parts.push({
    geometry: new THREE.SphereGeometry(0.13, 8, 8),
    matrix: makeTransform([-0.21, 0.62, 0.10], [0, 0, 0], [1, 1.1, 0.7]),
    color: armorMid,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.13, 8, 8),
    matrix: makeTransform([0.21, 0.62, 0.10], [0, 0, 0], [1, 1.1, 0.7]),
    color: armorMid,
  });

  // Monastic robe skirt & front tabard
  parts.push({
    geometry: new THREE.CylinderGeometry(0.36, 0.50, 1.02, 12),
    matrix: makeTransform([0, 0.56, -0.02]),
    color: robeBone,
    glow: 0.08,
  });
  parts.push({
    geometry: new THREE.BoxGeometry(0.30, 0.88, 0.10),
    matrix: makeTransform([0, 0.68, 0.24], [-0.06, 0, 0]),
    color: 0xd0c6ab,
    glow: 0.12,
  });

  // Broad Space Marine cuirass / torso
  parts.push({
    geometry: new THREE.CylinderGeometry(0.46, 0.35, 0.74, 12),
    matrix: makeTransform([0, 1.36, 0.0]),
    color: armorMid,
  });
  // Armored gorget / collar
  parts.push({
    geometry: new THREE.TorusGeometry(0.24, 0.06, 8, 14),
    matrix: makeTransform([0, 1.71, 0.04], [Math.PI * 0.5, 0, 0]),
    color: armorDark,
  });

  // Chest Winged-Sword heraldry (emblematic relief)
  parts.push({
    geometry: new THREE.BoxGeometry(0.05, 0.28, 0.04),
    matrix: makeTransform([0, 1.43, 0.38]),
    color: 0xe6dec7,
    glow: 0.72,
  });
  parts.push({
    geometry: new THREE.BoxGeometry(0.18, 0.035, 0.04),
    matrix: makeTransform([0, 1.50, 0.38]),
    color: armorTrim,
    glow: 0.65,
  });
  parts.push({
    geometry: new THREE.BoxGeometry(0.26, 0.08, 0.035),
    matrix: makeTransform([-0.15, 1.48, 0.36], [0, 0.22, 0.36]),
    color: 0xe2dac3,
    glow: 0.68,
  });
  parts.push({
    geometry: new THREE.BoxGeometry(0.26, 0.08, 0.035),
    matrix: makeTransform([0.15, 1.48, 0.36], [0, -0.22, -0.36]),
    color: 0xe2dac3,
    glow: 0.68,
  });

  // Massive rounded Astartes pauldrons + trim
  parts.push({
    geometry: new THREE.SphereGeometry(0.32, 12, 10),
    matrix: makeTransform([-0.55, 1.62, 0.02], [0, 0, 0.25], [1.05, 0.92, 1.0]),
    color: armorMid,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.32, 12, 10),
    matrix: makeTransform([0.55, 1.62, 0.02], [0, 0, -0.25], [1.05, 0.92, 1.0]),
    color: armorMid,
  });
  // Left pauldron winged-sword highlight
  parts.push({
    geometry: new THREE.BoxGeometry(0.05, 0.18, 0.20),
    matrix: makeTransform([-0.82, 1.62, 0.06], [0, 0, 0.2]),
    color: 0xe2dac3,
    glow: 0.62,
  });

  // Power backpack + twin exhaust vents behind shoulders
  parts.push({
    geometry: new THREE.BoxGeometry(0.54, 0.60, 0.30),
    matrix: makeTransform([0, 1.48, -0.36]),
    color: armorDark,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.13, 8, 8),
    matrix: makeTransform([-0.33, 1.84, -0.38]),
    color: armorMid,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.13, 8, 8),
    matrix: makeTransform([0.33, 1.84, -0.38]),
    color: armorMid,
  });

  // Deep monk cowl / hood draping over shoulders and head
  parts.push({
    geometry: new THREE.ConeGeometry(0.35, 0.56, 12),
    matrix: makeTransform([0, 1.98, -0.02], [-0.14, 0, 0]),
    color: cowlDark,
    glow: 0.05,
  });
  // Hood forward overhang shroud
  parts.push({
    geometry: new THREE.CylinderGeometry(0.24, 0.31, 0.34, 12, 1, false, -Math.PI * 0.65, Math.PI * 1.3),
    matrix: makeTransform([0, 1.87, 0.08], [0.18, Math.PI, 0]),
    color: cowlDark,
    glow: 0.06,
  });
  // Recessed dark shadow cavity & helm inside hood
  parts.push({
    geometry: new THREE.SphereGeometry(0.18, 10, 10),
    matrix: makeTransform([0, 1.84, 0.07], [0, 0, 0], [0.95, 1.05, 0.98]),
    color: shadowInner,
  });
  // Helm breathing grill / chin ridge
  parts.push({
    geometry: new THREE.BoxGeometry(0.14, 0.09, 0.12),
    matrix: makeTransform([0, 1.75, 0.20]),
    color: armorMid,
  });

  // Glowing emerald visor lenses deep under the cowl!
  parts.push({
    geometry: new THREE.BoxGeometry(0.085, 0.032, 0.04),
    matrix: makeTransform([-0.068, 1.86, 0.24], [0, 0.24, -0.16]),
    color: emeraldGlow,
    glow: 1.0,
  });
  parts.push({
    geometry: new THREE.BoxGeometry(0.085, 0.032, 0.04),
    matrix: makeTransform([0.068, 1.86, 0.24], [0, -0.24, 0.16]),
    color: emeraldGlow,
    glow: 1.0,
  });

  // Armored arms angled forward to rest gauntlets on upright Power Sword
  parts.push({
    geometry: new THREE.CylinderGeometry(0.13, 0.12, 0.62, 10),
    matrix: makeTransform([-0.42, 1.24, 0.22], [-0.45, 0, 0.35]),
    color: armorDark,
  });
  parts.push({
    geometry: new THREE.CylinderGeometry(0.13, 0.12, 0.62, 10),
    matrix: makeTransform([0.42, 1.24, 0.22], [-0.45, 0, -0.35]),
    color: armorDark,
  });

  // Upright Power Sword planted in ground directly before him (x = 0.0, z = 0.44)
  // Blade core
  parts.push({
    geometry: new THREE.BoxGeometry(0.08, 1.24, 0.025),
    matrix: makeTransform([0.0, 0.64, 0.44]),
    color: swordSteel,
    glow: 0.45,
  });
  // Luminous power-field center conduit & edges
  parts.push({
    geometry: new THREE.BoxGeometry(0.105, 1.18, 0.012),
    matrix: makeTransform([0.0, 0.64, 0.44]),
    color: swordEdge,
    glow: 0.85,
  });
  // Winged crossguard
  parts.push({
    geometry: new THREE.BoxGeometry(0.42, 0.065, 0.06),
    matrix: makeTransform([0.0, 1.27, 0.44]),
    color: armorTrim,
    glow: 0.45,
  });
  // Hilt grip & pommel
  parts.push({
    geometry: new THREE.CylinderGeometry(0.032, 0.032, 0.26, 8),
    matrix: makeTransform([0.0, 1.42, 0.44]),
    color: 0x3b2f26,
  });
  parts.push({
    geometry: new THREE.OctahedronGeometry(0.055, 0),
    matrix: makeTransform([0.0, 1.57, 0.44]),
    color: armorTrim,
    glow: 0.50,
  });

  return mergeSculptParts(parts);
}

/**
 * Builds a stylized procedural 3D Adeptus Custodes guardian silhouette (~2.75m tall).
 * Towering nine-foot demigod proportions with conical crested auramite helm,
 * crimson plume, baroque pauldrons, and tall Guardian Spear. Merged into 1 draw call.
 */
function buildCustodesGeometry() {
  const parts = [];
  const auramite = 0xcfa03e;
  const auramiteBright = 0xebca6e;
  const auramiteDark = 0x8a6420;
  const crimson = 0xa31636;
  const crimsonDark = 0x630d22;
  const spearShaft = 0x3a342c;
  const bladeGlow = 0x9be7ff;
  const visorGlow = 0x7dd3fc;

  // Tall armored greaves
  parts.push({
    geometry: new THREE.CylinderGeometry(0.15, 0.18, 1.04, 10),
    matrix: makeTransform([-0.22, 0.52, 0.0]),
    color: auramite,
  });
  parts.push({
    geometry: new THREE.CylinderGeometry(0.15, 0.18, 1.04, 10),
    matrix: makeTransform([0.22, 0.52, 0.0]),
    color: auramite,
  });
  // Ornate knee eagles
  parts.push({
    geometry: new THREE.OctahedronGeometry(0.13, 0),
    matrix: makeTransform([-0.22, 0.78, 0.13], [0, 0, 0], [0.95, 1.15, 0.6]),
    color: auramiteBright,
    glow: 0.25,
  });
  parts.push({
    geometry: new THREE.OctahedronGeometry(0.13, 0),
    matrix: makeTransform([0.22, 0.78, 0.13], [0, 0, 0], [0.95, 1.15, 0.6]),
    color: auramiteBright,
    glow: 0.25,
  });

  // Crimson tabard & gilded pteruges
  parts.push({
    geometry: new THREE.CylinderGeometry(0.38, 0.44, 0.64, 12),
    matrix: makeTransform([0, 1.16, 0.0]),
    color: crimsonDark,
    glow: 0.10,
  });
  parts.push({
    geometry: new THREE.BoxGeometry(0.32, 0.72, 0.08),
    matrix: makeTransform([0, 0.96, 0.26], [-0.05, 0, 0]),
    color: crimson,
    glow: 0.20,
  });

  // Sweeping crimson cloak draped behind him
  parts.push({
    geometry: new THREE.BoxGeometry(0.92, 1.92, 0.08),
    matrix: makeTransform([0, 1.12, -0.34], [0.08, 0, 0]),
    color: crimsonDark,
    glow: 0.08,
  });

  // Baroque auramite cuirass
  parts.push({
    geometry: new THREE.CylinderGeometry(0.49, 0.36, 0.88, 12),
    matrix: makeTransform([0, 1.72, 0.0]),
    color: auramite,
    glow: 0.12,
  });
  // Raised gilded imperial eagle chest relief
  parts.push({
    geometry: new THREE.BoxGeometry(0.52, 0.16, 0.10),
    matrix: makeTransform([0, 1.84, 0.36]),
    color: auramiteBright,
    glow: 0.42,
  });

  // Multi-tiered Custodes ornate pauldrons
  parts.push({
    geometry: new THREE.SphereGeometry(0.34, 12, 10),
    matrix: makeTransform([-0.58, 2.00, 0.02], [0, 0, 0.30], [1.12, 0.95, 1.05]),
    color: auramiteBright,
    glow: 0.22,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.34, 12, 10),
    matrix: makeTransform([0.58, 2.00, 0.02], [0, 0, -0.30], [1.12, 0.95, 1.05]),
    color: auramiteBright,
    glow: 0.22,
  });
  // Raised shoulder blade-wings
  parts.push({
    geometry: new THREE.ConeGeometry(0.18, 0.36, 6),
    matrix: makeTransform([-0.68, 2.26, -0.04], [0, 0, 0.42]),
    color: auramiteBright,
    glow: 0.35,
  });
  parts.push({
    geometry: new THREE.ConeGeometry(0.18, 0.36, 6),
    matrix: makeTransform([0.68, 2.26, -0.04], [0, 0, -0.42]),
    color: auramiteBright,
    glow: 0.35,
  });

  // High armored gorget
  parts.push({
    geometry: new THREE.CylinderGeometry(0.28, 0.34, 0.20, 12),
    matrix: makeTransform([0, 2.18, 0.02]),
    color: auramiteDark,
  });

  // Iconic tall conical crested Custodes helm
  parts.push({
    geometry: new THREE.CylinderGeometry(0.16, 0.20, 0.30, 12),
    matrix: makeTransform([0, 2.34, 0.04]),
    color: auramite,
    glow: 0.18,
  });
  parts.push({
    geometry: new THREE.ConeGeometry(0.19, 0.48, 12),
    matrix: makeTransform([0, 2.66, 0.02], [-0.06, 0, 0]),
    color: auramiteBright,
    glow: 0.34,
  });
  // Crown crest ring
  parts.push({
    geometry: new THREE.TorusGeometry(0.17, 0.03, 6, 12),
    matrix: makeTransform([0, 2.48, 0.04], [Math.PI * 0.5, 0, 0]),
    color: auramiteBright,
    glow: 0.45,
  });

  // Glowing cyan-white visor slits
  parts.push({
    geometry: new THREE.BoxGeometry(0.08, 0.028, 0.05),
    matrix: makeTransform([-0.065, 2.36, 0.20], [0, 0.22, -0.10]),
    color: visorGlow,
    glow: 1.0,
  });
  parts.push({
    geometry: new THREE.BoxGeometry(0.08, 0.028, 0.05),
    matrix: makeTransform([0.065, 2.36, 0.20], [0, -0.22, 0.10]),
    color: visorGlow,
    glow: 1.0,
  });

  // Flowing crimson helm plume arcing back from conical crest
  parts.push({
    geometry: new THREE.ConeGeometry(0.12, 0.54, 8),
    matrix: makeTransform([0, 2.86, -0.12], [-0.85, 0, 0]),
    color: crimson,
    glow: 0.35,
  });
  parts.push({
    geometry: new THREE.ConeGeometry(0.14, 0.68, 8),
    matrix: makeTransform([0, 2.58, -0.34], [-2.55, 0, 0]),
    color: crimson,
    glow: 0.28,
  });

  // Arms: left resting at belt, right gripping Guardian Spear
  parts.push({
    geometry: new THREE.CylinderGeometry(0.13, 0.11, 0.72, 10),
    matrix: makeTransform([-0.50, 1.54, 0.08], [-0.15, 0, 0.18]),
    color: auramite,
  });
  parts.push({
    geometry: new THREE.CylinderGeometry(0.13, 0.11, 0.72, 10),
    matrix: makeTransform([0.50, 1.62, 0.18], [-0.55, 0, -0.14]),
    color: auramite,
  });

  // Tall Guardian Spear held upright on right side (x = 0.56, z = 0.30, height = 3.25m)
  parts.push({
    geometry: new THREE.CylinderGeometry(0.036, 0.036, 2.55, 8),
    matrix: makeTransform([0.56, 1.28, 0.30]),
    color: spearShaft,
  });
  // Ornate underslung bolter housing near spearhead
  parts.push({
    geometry: new THREE.BoxGeometry(0.12, 0.32, 0.22),
    matrix: makeTransform([0.56, 2.48, 0.36]),
    color: auramiteDark,
    glow: 0.25,
  });
  // Gilded blade collar
  parts.push({
    geometry: new THREE.BoxGeometry(0.24, 0.08, 0.10),
    matrix: makeTransform([0.56, 2.66, 0.30]),
    color: auramiteBright,
    glow: 0.45,
  });
  // Energized halberd power blade tip
  parts.push({
    geometry: new THREE.ConeGeometry(0.12, 0.72, 4),
    matrix: makeTransform([0.56, 3.04, 0.30], [0, Math.PI * 0.25, 0], [0.55, 1.0, 1.15]),
    color: bladeGlow,
    glow: 0.94,
  });

  return mergeSculptParts(parts);
}

/**
 * Builds a perched 3D owl (Barred Owl or Great Horned Owl with ear tufts).
 * Origin (0,0,0) aligns directly with the owl's eye center so batched blinking eyes sit in the face.
 */
function buildOwlGeometry(hasHorns = false) {
  const parts = [];
  const plumageDark = 0x5c4b3c;
  const plumageMid = 0x826c56;
  const plumageLight = 0xbca98e;
  const beakCol = 0xd9a441;
  const branchCol = 0x3b2c22;

  // Plump feathered torso below eyes
  parts.push({
    geometry: new THREE.SphereGeometry(0.30, 12, 10),
    matrix: makeTransform([0, -0.36, -0.14], [0.12, 0, 0], [0.92, 1.32, 0.85]),
    color: plumageMid,
    glow: 0.14,
  });
  // Barred pale breast plumage
  parts.push({
    geometry: new THREE.SphereGeometry(0.24, 10, 8),
    matrix: makeTransform([0, -0.35, -0.02], [0.08, 0, 0], [0.85, 1.18, 0.55]),
    color: plumageLight,
    glow: 0.22,
  });
  // Folded wings flanking torso
  parts.push({
    geometry: new THREE.SphereGeometry(0.22, 10, 8),
    matrix: makeTransform([-0.24, -0.36, -0.16], [0.15, 0, 0.18], [0.55, 1.45, 0.85]),
    color: plumageDark,
    glow: 0.10,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.22, 10, 8),
    matrix: makeTransform([0.24, -0.36, -0.16], [0.15, 0, -0.18], [0.55, 1.45, 0.85]),
    color: plumageDark,
    glow: 0.10,
  });
  // Tail feathers dipping below perch
  parts.push({
    geometry: new THREE.ConeGeometry(0.14, 0.34, 6),
    matrix: makeTransform([0, -0.76, -0.26], [Math.PI + 0.25, 0, 0]),
    color: plumageDark,
  });
  // Rounded owl head + pale facial disc
  parts.push({
    geometry: new THREE.SphereGeometry(0.23, 12, 10),
    matrix: makeTransform([0, 0.0, -0.14], [0, 0, 0], [1.08, 0.96, 0.96]),
    color: plumageMid,
    glow: 0.18,
  });
  parts.push({
    geometry: new THREE.CylinderGeometry(0.21, 0.21, 0.05, 14),
    matrix: makeTransform([0, -0.01, -0.04], [Math.PI * 0.5, 0, 0]),
    color: plumageLight,
    glow: 0.28,
  });
  // Hooked beak between & slightly below eyes
  parts.push({
    geometry: new THREE.ConeGeometry(0.042, 0.11, 6),
    matrix: makeTransform([0, -0.06, 0.03], [Math.PI * 0.58, 0, 0]),
    color: beakCol,
    glow: 0.35,
  });
  // Prominent ear tufts for Great Horned Owl
  if (hasHorns) {
    parts.push({
      geometry: new THREE.ConeGeometry(0.055, 0.22, 6),
      matrix: makeTransform([-0.15, 0.22, -0.10], [0, 0, 0.42]),
      color: plumageDark,
      glow: 0.18,
    });
    parts.push({
      geometry: new THREE.ConeGeometry(0.055, 0.22, 6),
      matrix: makeTransform([0.15, 0.22, -0.10], [0, 0, -0.42]),
      color: plumageDark,
      glow: 0.18,
    });
  }
  // Mossy Douglas fir perch branch
  parts.push({
    geometry: new THREE.CylinderGeometry(0.065, 0.085, 1.35, 8),
    matrix: makeTransform([0.05, -0.72, -0.12], [0, 0, Math.PI * 0.48]),
    color: branchCol,
  });

  return mergeSculptParts(parts);
}

/**
 * Builds a 3D Black-Tailed Deer head, neck, shoulders & branching antlers peeking from ferns.
 * Origin (0,0,0) aligns with the deer's eye center.
 */
function buildDeerGeometry() {
  const parts = [];
  const coatWarm = 0x8f6b4b;
  const coatLight = 0xc9b497;
  const snoutDark = 0x2b221c;
  const antlerBone = 0xe5dcc8;

  // Shoulders & chest peeking above brush
  parts.push({
    geometry: new THREE.SphereGeometry(0.42, 12, 10),
    matrix: makeTransform([0, -0.78, -0.34], [0, 0, 0], [0.95, 1.08, 1.4]),
    color: coatWarm,
    glow: 0.14,
  });
  // White throat patch
  parts.push({
    geometry: new THREE.SphereGeometry(0.18, 10, 8),
    matrix: makeTransform([0, -0.42, -0.12], [0, 0, 0], [0.85, 1.4, 0.7]),
    color: coatLight,
    glow: 0.28,
  });
  // Graceful neck
  parts.push({
    geometry: new THREE.CylinderGeometry(0.16, 0.25, 0.72, 10),
    matrix: makeTransform([0, -0.38, -0.22], [0.22, 0, 0]),
    color: coatWarm,
    glow: 0.16,
  });
  // Sculpted head & tapering muzzle
  parts.push({
    geometry: new THREE.SphereGeometry(0.20, 10, 10),
    matrix: makeTransform([0, -0.02, -0.13], [0, 0, 0], [0.95, 0.92, 1.25]),
    color: coatWarm,
    glow: 0.20,
  });
  parts.push({
    geometry: new THREE.CylinderGeometry(0.08, 0.13, 0.30, 8),
    matrix: makeTransform([0, -0.11, 0.12], [Math.PI * 0.56, 0, 0]),
    color: coatLight,
    glow: 0.22,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.065, 8, 8),
    matrix: makeTransform([0, -0.14, 0.27]),
    color: snoutDark,
  });
  // Alert deer ears
  parts.push({
    geometry: new THREE.ConeGeometry(0.085, 0.30, 7),
    matrix: makeTransform([-0.24, 0.16, -0.18], [-0.15, 0, 0.68], [0.65, 1.0, 0.45]),
    color: coatLight,
    glow: 0.25,
  });
  parts.push({
    geometry: new THREE.ConeGeometry(0.085, 0.30, 7),
    matrix: makeTransform([0.24, 0.16, -0.18], [-0.15, 0, -0.68], [0.65, 1.0, 0.45]),
    color: coatLight,
    glow: 0.25,
  });
  // Branching antlers (main beams + brow tines + upper forks)
  for (const s of [-1, 1]) {
    parts.push({
      geometry: new THREE.CylinderGeometry(0.022, 0.036, 0.58, 7),
      matrix: makeTransform([s * 0.22, 0.36, -0.14], [-0.18, 0, -s * 0.46]),
      color: antlerBone,
      glow: 0.52,
    });
    parts.push({
      geometry: new THREE.CylinderGeometry(0.015, 0.024, 0.42, 7),
      matrix: makeTransform([s * 0.44, 0.68, -0.06], [0.22, 0, -s * 0.18]),
      color: antlerBone,
      glow: 0.58,
    });
    parts.push({
      geometry: new THREE.CylinderGeometry(0.012, 0.022, 0.26, 6),
      matrix: makeTransform([s * 0.32, 0.54, 0.04], [0.62, 0, -s * 0.12]),
      color: antlerBone,
      glow: 0.55,
    });
    parts.push({
      geometry: new THREE.CylinderGeometry(0.012, 0.020, 0.28, 6),
      matrix: makeTransform([s * 0.50, 0.72, -0.18], [-0.35, 0, -s * 0.42]),
      color: antlerBone,
      glow: 0.55,
    });
  }

  return mergeSculptParts(parts);
}

/**
 * Builds a crouched 3D Red Fox with pointed snout, tall dark-tipped ears & bushy white-tipped tail.
 * Origin (0,0,0) aligns with the fox's eye center.
 */
function buildFoxGeometry() {
  const parts = [];
  const russet = 0xc95b26;
  const russetDark = 0x8f3914;
  const cream = 0xefe7d8;
  const earTip = 0x1c1715;

  // Compact crouched torso
  parts.push({
    geometry: new THREE.SphereGeometry(0.24, 10, 8),
    matrix: makeTransform([0, -0.26, -0.34], [0, 0, 0], [0.95, 0.85, 1.65]),
    color: russet,
    glow: 0.22,
  });
  // White chest bib
  parts.push({
    geometry: new THREE.SphereGeometry(0.16, 10, 8),
    matrix: makeTransform([0, -0.24, -0.06], [0, 0, 0], [0.92, 1.05, 0.65]),
    color: cream,
    glow: 0.34,
  });
  // Fox head & pointed muzzle
  parts.push({
    geometry: new THREE.SphereGeometry(0.15, 10, 8),
    matrix: makeTransform([0, -0.01, -0.10], [0, 0, 0], [1.12, 0.88, 1.05]),
    color: russet,
    glow: 0.26,
  });
  parts.push({
    geometry: new THREE.ConeGeometry(0.085, 0.24, 8),
    matrix: makeTransform([0, -0.06, 0.11], [Math.PI * 0.54, 0, 0]),
    color: cream,
    glow: 0.28,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.032, 6, 6),
    matrix: makeTransform([0, -0.07, 0.23]),
    color: earTip,
  });
  // Tall triangular fox ears with dark tips
  for (const s of [-1, 1]) {
    parts.push({
      geometry: new THREE.ConeGeometry(0.068, 0.22, 6),
      matrix: makeTransform([s * 0.11, 0.17, -0.10], [0.05, 0, -s * 0.22]),
      color: russetDark,
      glow: 0.24,
    });
    parts.push({
      geometry: new THREE.ConeGeometry(0.038, 0.10, 6),
      matrix: makeTransform([s * 0.13, 0.25, -0.10], [0.05, 0, -s * 0.22]),
      color: earTip,
    });
  }
  // Curled bushy tail peeking out to the right with white tip
  parts.push({
    geometry: new THREE.SphereGeometry(0.13, 10, 8),
    matrix: makeTransform([0.28, -0.34, -0.42], [0, 0.55, 0], [1.9, 0.82, 0.82]),
    color: russet,
    glow: 0.24,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.10, 8, 8),
    matrix: makeTransform([0.48, -0.33, -0.30], [0, 0.4, 0], [1.15, 0.78, 0.78]),
    color: cream,
    glow: 0.42,
  });

  return mergeSculptParts(parts);
}

/**
 * Builds a crouched 3D Coastal Bobcat with ruffed cheeks, tufted ears & athletic shoulders.
 * Origin (0,0,0) aligns with the bobcat's eye center.
 */
function buildBobcatGeometry() {
  const parts = [];
  const coatTan = 0xa89275;
  const coatShadow = 0x6b5c4a;
  const ruffLight = 0xd6cab6;
  const earBlack = 0x1b1917;

  // Low muscular crouched body
  parts.push({
    geometry: new THREE.SphereGeometry(0.28, 10, 8),
    matrix: makeTransform([0, -0.34, -0.36], [0, 0, 0], [1.0, 0.92, 1.55]),
    color: coatTan,
    glow: 0.18,
  });
  // Front haunches/shoulders
  parts.push({
    geometry: new THREE.SphereGeometry(0.20, 10, 8),
    matrix: makeTransform([-0.18, -0.32, -0.14], [0, 0, 0], [0.78, 1.15, 0.85]),
    color: coatShadow,
    glow: 0.16,
  });
  parts.push({
    geometry: new THREE.SphereGeometry(0.20, 10, 8),
    matrix: makeTransform([0.18, -0.32, -0.14], [0, 0, 0], [0.78, 1.15, 0.85]),
    color: coatShadow,
    glow: 0.16,
  });
  // Broad feline head + distinctive lynx/bobcat cheek ruffs
  parts.push({
    geometry: new THREE.SphereGeometry(0.17, 10, 10),
    matrix: makeTransform([0, -0.01, -0.11], [0, 0, 0], [1.15, 0.96, 1.0]),
    color: coatTan,
    glow: 0.24,
  });
  parts.push({
    geometry: new THREE.ConeGeometry(0.09, 0.18, 6),
    matrix: makeTransform([-0.19, -0.08, -0.06], [0, 0, 1.2]),
    color: ruffLight,
    glow: 0.30,
  });
  parts.push({
    geometry: new THREE.ConeGeometry(0.09, 0.18, 6),
    matrix: makeTransform([0.19, -0.08, -0.06], [0, 0, -1.2]),
    color: ruffLight,
    glow: 0.30,
  });
  // Short feline muzzle
  parts.push({
    geometry: new THREE.SphereGeometry(0.085, 8, 8),
    matrix: makeTransform([0, -0.06, 0.04], [0, 0, 0], [1.1, 0.82, 0.9]),
    color: ruffLight,
    glow: 0.26,
  });
  // Pointed tufted ears
  for (const s of [-1, 1]) {
    parts.push({
      geometry: new THREE.ConeGeometry(0.062, 0.18, 6),
      matrix: makeTransform([s * 0.12, 0.16, -0.10], [0, 0, -s * 0.26]),
      color: coatShadow,
      glow: 0.22,
    });
    parts.push({
      geometry: new THREE.ConeGeometry(0.022, 0.08, 5),
      matrix: makeTransform([s * 0.15, 0.25, -0.10], [0, 0, -s * 0.26]),
      color: earBlack,
    });
  }

  return mergeSculptParts(parts);
}

function buildCritterGeometryForItem(item) {
  const key = `${item.id || ''} ${item.name || ''}`.toLowerCase();
  if (key.includes('horned') && key.includes('owl')) return buildOwlGeometry(true);
  if (key.includes('owl')) return buildOwlGeometry(false);
  if (key.includes('deer') || key.includes('stag')) return buildDeerGeometry();
  if (key.includes('fox')) return buildFoxGeometry();
  if (key.includes('bobcat') || key.includes('cat') || key.includes('lynx')) return buildBobcatGeometry();
  return buildOwlGeometry(false);
}

/**
 * High-visibility UV Flashlight reveal ShaderMaterial for 3D treeline figures
 * (Dark Angels, Adeptus Custodes, and 3D woodland critters).
 * Illuminated directly from the active UV flashlight origin so figures read
 * crisply and vividly whenever swept by the beam.
 */
function createFigureShaderMaterial(rimColorHex, sharedUvUniforms = null) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uReveal: { value: 0.0 },
      uRimColor: { value: new THREE.Color(rimColorHex) },
      uTime: { value: 0.0 },
      uUvOrigin: sharedUvUniforms?.uUvOrigin || { value: new THREE.Vector3(0, 2, 6) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aGlow;

      varying vec3 vColor;
      varying float vGlow;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        vColor = aColor;
        vGlow = aGlow;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uReveal;
      uniform vec3 uRimColor;
      uniform float uTime;
      uniform vec3 uUvOrigin;

      varying vec3 vColor;
      varying float vGlow;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        if (uReveal < 0.005) discard;

        vec3 N = normalize(vNormalWorld + vec3(0.0, 1e-5, 0.0));
        vec3 V = normalize(cameraPosition - vWorldPos + vec3(0.0, 0.0, 1e-5));
        // Direct UV flashlight beam illumination from the handheld torch
        vec3 L = normalize(uUvOrigin - vWorldPos + vec3(0.0, 0.25, 1e-5));

        float ndl = max(dot(N, L), 0.0);
        float wrapLight = max(dot(N, L) * 0.65 + 0.35, 0.0);
        float hemi = 0.55 + 0.45 * (N.y * 0.5 + 0.5);
        float fresnel = pow(max(1.0 - max(dot(N, V), 0.0), 0.0), 2.1);

        float pulse = 0.94 + 0.06 * sin(uTime * 2.6);

        // Crisp UV-flashlight lit surface + cool UV tint + bright edge rim + glowing eyes/weapons/sigils
        vec3 baseLit = vColor * (0.58 * hemi + 1.38 * wrapLight + 0.55 * pow(ndl, 3.0));
        vec3 uvLit = mix(baseLit, baseLit * vec3(0.95, 0.92, 1.24), 0.28);
        vec3 rim = uRimColor * fresnel * 1.35;
        vec3 emissive = vColor * vGlow * 2.1 * pulse;

        vec3 finalCol = (uvLit + rim + emissive) * (0.52 + 0.58 * uReveal);
        float alpha = smoothstep(0.0, 0.65, uReveal);
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}

/**
 * Picks natural tapetum eye colors & spacing based on wildlife entry ID/name.
 */
function getEyeProfile(item, index) {
  const key = `${item.id || ''} ${item.name || ''}`.toLowerCase();
  if (key.includes('owl')) {
    return {
      color: new THREE.Color(0xfbbf24),
      spacing: 0.22,
      radiusX: 0.072,
      radiusY: 0.056,
      blinkPeriod: 4.6 + index * 0.65,
      blinkPhase: index * 1.9,
    };
  }
  if (key.includes('deer')) {
    return {
      color: new THREE.Color(0xfde047),
      spacing: 0.25,
      radiusX: 0.068,
      radiusY: 0.044,
      blinkPeriod: 5.4 + index * 0.55,
      blinkPhase: index * 2.3,
    };
  }
  if (key.includes('fox')) {
    return {
      color: new THREE.Color(0xf59e0b),
      spacing: 0.15,
      radiusX: 0.056,
      radiusY: 0.036,
      blinkPeriod: 3.7 + index * 0.45,
      blinkPhase: index * 1.5,
    };
  }
  if (key.includes('bobcat') || key.includes('cat')) {
    return {
      color: new THREE.Color(0x86efac),
      spacing: 0.17,
      radiusX: 0.060,
      radiusY: 0.040,
      blinkPeriod: 4.1 + index * 0.5,
      blinkPhase: index * 2.7,
    };
  }
  return {
    color: new THREE.Color(0xfcd34d),
    spacing: 0.19,
    radiusX: 0.062,
    radiusY: 0.042,
    blinkPeriod: 4.3 + index * 0.6,
    blinkPhase: index * 1.7,
  };
}

/**
 * Creates an almond-shaped single eye BufferGeometry centered at origin facing +Z.
 */
function createAlmondEyeGeometry(rx, ry) {
  const shape = new THREE.Shape();
  shape.moveTo(-rx, 0);
  shape.quadraticCurveTo(0, ry * 1.25, rx, 0);
  shape.quadraticCurveTo(0, -ry * 1.25, -rx, 0);
  const geom = new THREE.ShapeGeometry(shape, 8);
  return geom.index ? geom.toNonIndexed() : geom;
}

/**
 * UV-Revealed Woods Easter Eggs System:
 * - 5 pairs of asynchronously blinking wildlife eyes along the treeline
 * - Procedural 3D hooded Dark Angels sentinel peeking between northern pines
 * - Procedural 3D Adeptus Custodes guardian peeking from northeastern cedars
 * - 3 bioluminescent Foxfire mushroom clusters at mossy roots
 * - Raycastable hitboxes (active only when revealed > 0.35) & UV-only discovery events
 */
export class EasterEggsSystem {
  constructor(scene, woodsSecretsData, uvUniforms) {
    this.scene = scene;
    this.uvUniforms = uvUniforms || {
      uUvActive:   { value: 0.0 },
      uUvOrigin:   { value: new THREE.Vector3() },
      uUvDir:      { value: new THREE.Vector3(0, 0, -1) },
      uUvCosOuter: { value: Math.cos(THREE.MathUtils.degToRad(22)) },
      uUvCosInner: { value: Math.cos(THREE.MathUtils.degToRad(10)) },
      uUvRange:    { value: 95.0 },
      uTime:       { value: 0.0 },
    };

    const rawList = Array.isArray(woodsSecretsData)
      ? woodsSecretsData
      : (woodsSecretsData && Array.isArray(woodsSecretsData.woodsSecrets)
        ? woodsSecretsData.woodsSecrets
        : []);

    this.group = new THREE.Group();
    this.group.name = 'woods-easter-eggs';
    if (this.scene) {
      this.scene.add(this.group);
    }

    this._entries = [];
    this._entryById = new Map();
    this._discoverCallbacks = new Set();

    // Draw-call batched systems & individual sculpted figures
    this._figureMeshes = [];
    this._hitboxGeometries = [];
    this._hitboxMaterial = new THREE.MeshBasicMaterial({ visible: false });

    // Scratch vectors (zero per-frame allocations)
    this._tmpVec = new THREE.Vector3();
    this._tmpSample = new THREE.Vector3();

    this._buildAllSecrets(rawList);
  }

  _buildAllSecrets(items) {
    const eyeItems = [];
    const foxfireItems = [];

    for (const item of items) {
      if (!item || !item.id) continue;

      const bearingDeg = Number(item.bearingDeg) || 0;
      const distance = Number(item.distance) || 11.5;
      const elevation = Number(item.elevation) || 0;
      const basePos = bearingToWorld(bearingDeg, distance, elevation);
      const rotY = -THREE.MathUtils.degToRad(bearingDeg);

      // Compute focal world center (where beam & raycasting target)
      let focalY = elevation;
      let sampleSpanY = 0.0;
      let hitboxGeom;

      if (item.type === 'dark_angels') {
        focalY = elevation + 1.32;
        sampleSpanY = 0.65;
        hitboxGeom = new THREE.BoxGeometry(1.45, 2.35, 1.20);
      } else if (item.type === 'custodes') {
        focalY = elevation + 1.58;
        sampleSpanY = 0.85;
        hitboxGeom = new THREE.BoxGeometry(1.55, 2.95, 1.30);
      } else if (item.type === 'foxfire') {
        focalY = elevation + 0.25;
        sampleSpanY = 0.15;
        hitboxGeom = new THREE.SphereGeometry(0.75, 8, 6);
      } else {
        // eyes
        focalY = elevation;
        sampleSpanY = 0.0;
        hitboxGeom = new THREE.SphereGeometry(0.65, 8, 6);
      }

      const anchor = new THREE.Vector3(basePos.x, focalY, basePos.z);

      this._hitboxGeometries.push(hitboxGeom);
      const hitbox = new THREE.Mesh(hitboxGeom, this._hitboxMaterial);
      hitbox.name = `secret-hitbox-${item.id}`;
      hitbox.position.copy(anchor);
      hitbox.rotation.y = rotY;
      hitbox.userData = {
        secretId: item.id,
        propId: `secret:${item.id}`,
        type: item.type,
        name: item.name || item.id,
        whisper: item.whisper || '',
        note: item.note || '',
        anchor: anchor.clone(),
        revealed: false,
      };
      this.group.add(hitbox);

      const entry = {
        id: item.id,
        type: item.type,
        name: item.name || item.id,
        whisper: item.whisper || '',
        note: item.note || '',
        bearingDeg,
        distance,
        elevation,
        basePos,
        anchor,
        rotY,
        sampleSpanY,
        reveal: 0.0,
        discovered: false,
        hitbox,
        figureMesh: null,
        figureMaterial: null,
        vertexStart: 0,
        vertexCount: 0,
        blinkPeriod: 4.5,
        blinkPhase: 0.0,
      };

      this._entries.push(entry);
      this._entryById.set(entry.id, entry);

      if (item.type === 'dark_angels') {
        const geom = buildDarkAngelsGeometry();
        const mat = createFigureShaderMaterial(0x52e0a8, this.uvUniforms);
        const mesh = new THREE.Mesh(geom, mat);
        mesh.name = `easter-egg-${item.id}`;
        mesh.position.copy(basePos);
        mesh.scale.setScalar(1.12);
        // Slight natural cant as if peeking from behind pine trunks
        mesh.rotation.y = rotY + 0.12;
        mesh.visible = false;
        this.group.add(mesh);

        entry.figureMesh = mesh;
        entry.figureMaterial = mat;
        this._figureMeshes.push({ mesh, geom, mat });
      } else if (item.type === 'custodes') {
        const geom = buildCustodesGeometry();
        const mat = createFigureShaderMaterial(0xf5cb62, this.uvUniforms);
        const mesh = new THREE.Mesh(geom, mat);
        mesh.name = `easter-egg-${item.id}`;
        mesh.position.copy(basePos);
        mesh.scale.setScalar(1.10);
        mesh.rotation.y = rotY - 0.10;
        mesh.visible = false;
        this.group.add(mesh);

        entry.figureMesh = mesh;
        entry.figureMaterial = mat;
        this._figureMeshes.push({ mesh, geom, mat });
      } else if (item.type === 'eyes') {
        // Sculpted 3D woodland critter body positioned directly behind its blinking eyes
        const critterGeom = buildCritterGeometryForItem(item);
        const critterMat = createFigureShaderMaterial(0xb49cff, this.uvUniforms);
        const critterMesh = new THREE.Mesh(critterGeom, critterMat);
        critterMesh.name = `easter-egg-critter-${item.id}`;
        critterMesh.position.copy(basePos);
        critterMesh.rotation.y = rotY;
        critterMesh.scale.setScalar(1.15);
        critterMesh.visible = false;
        this.group.add(critterMesh);

        entry.figureMesh = critterMesh;
        entry.figureMaterial = critterMat;
        this._figureMeshes.push({ mesh: critterMesh, geom: critterGeom, mat: critterMat });
        eyeItems.push(entry);
      } else if (item.type === 'foxfire') {
        foxfireItems.push(entry);
      }
    }

    this._buildBatchedEyes(eyeItems);
    this._buildBatchedFoxfire(foxfireItems);
    this.group.updateMatrixWorld(true);
  }

  _buildBatchedEyes(eyeEntries) {
    this._eyeEntries = eyeEntries;
    if (eyeEntries.length === 0) {
      this._eyesMesh = null;
      return;
    }

    const partChunks = [];
    let totalVerts = 0;

    for (let idx = 0; idx < eyeEntries.length; idx++) {
      const entry = eyeEntries[idx];
      const profile = getEyeProfile(entry, idx);
      entry.blinkPeriod = profile.blinkPeriod;
      entry.blinkPhase = profile.blinkPhase;
      entry.vertexStart = totalVerts;

      const baseMatrix = new THREE.Matrix4()
        .makeTranslation(entry.basePos.x, entry.basePos.y, entry.basePos.z)
        .multiply(new THREE.Matrix4().makeRotationY(entry.rotY));

      const halfSpace = profile.spacing * 0.5;
      const sides = [-1, 1];

      for (const side of sides) {
        const eyeGeom = createAlmondEyeGeometry(profile.radiusX, profile.radiusY);
        const offsetMat = baseMatrix
          .clone()
          .multiply(new THREE.Matrix4().makeTranslation(side * halfSpace, 0, 0));
        eyeGeom.applyMatrix4(offsetMat);

        const count = eyeGeom.attributes.position.count;
        partChunks.push({
          geom: eyeGeom,
          color: profile.color,
          centerY: entry.basePos.y,
          count,
        });
        totalVerts += count;
      }

      entry.vertexCount = totalVerts - entry.vertexStart;
    }

    const positions = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);
    const centerYs = new Float32Array(totalVerts);
    const reveals = new Float32Array(totalVerts);
    const blinks = new Float32Array(totalVerts);

    let offset = 0;
    for (const chunk of partChunks) {
      positions.set(chunk.geom.attributes.position.array, offset * 3);
      const { r, g, b } = chunk.color;
      for (let i = 0; i < chunk.count; i++) {
        const idx3 = (offset + i) * 3;
        colors[idx3] = r;
        colors[idx3 + 1] = g;
        colors[idx3 + 2] = b;
        centerYs[offset + i] = chunk.centerY;
        reveals[offset + i] = 0.0;
        blinks[offset + i] = 1.0;
      }
      offset += chunk.count;
      chunk.geom.dispose();
    }

    this._eyesGeometry = new THREE.BufferGeometry();
    this._eyesGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this._eyesGeometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    this._eyesGeometry.setAttribute('aCenterY', new THREE.BufferAttribute(centerYs, 1));
    this._eyesRevealAttr = new THREE.BufferAttribute(reveals, 1);
    this._eyesRevealAttr.setUsage(THREE.DynamicDrawUsage);
    this._eyesBlinkAttr = new THREE.BufferAttribute(blinks, 1);
    this._eyesBlinkAttr.setUsage(THREE.DynamicDrawUsage);
    this._eyesGeometry.setAttribute('aReveal', this._eyesRevealAttr);
    this._eyesGeometry.setAttribute('aBlink', this._eyesBlinkAttr);

    this._eyesMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aCenterY;
        attribute float aReveal;
        attribute float aBlink;

        varying vec3 vColor;
        varying float vReveal;
        varying float vBlink;

        void main() {
          vec3 pos = position;
          // Squash vertically around exact eye center for natural eyelid blink
          pos.y = aCenterY + (pos.y - aCenterY) * aBlink;
          vColor = aColor;
          vReveal = aReveal;
          vBlink = aBlink;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vColor;
        varying float vReveal;
        varying float vBlink;

        void main() {
          if (vReveal < 0.005 || vBlink < 0.05) discard;
          float shimmer = 0.90 + 0.10 * sin(uTime * 3.1);
          float alpha = clamp(vReveal * smoothstep(0.05, 0.35, vBlink), 0.0, 1.0);
          vec3 glow = mix(vColor, vec3(1.0, 0.99, 0.92), 0.35) * shimmer * 1.35;
          gl_FragColor = vec4(glow * alpha, alpha);
        }
      `,
    });

    this._eyesMesh = new THREE.Mesh(this._eyesGeometry, this._eyesMaterial);
    this._eyesMesh.name = 'woods-wildlife-eyes';
    this._eyesMesh.visible = false;
    this._eyesMesh.frustumCulled = false;
    this.group.add(this._eyesMesh);
  }

  _buildBatchedFoxfire(foxfireEntries) {
    this._foxfireEntries = foxfireEntries;
    if (foxfireEntries.length === 0) {
      this._foxfireMesh = null;
      return;
    }

    const rng = createSeededRandom(55109);
    const chunks = [];
    let totalVerts = 0;

    for (const entry of foxfireEntries) {
      entry.vertexStart = totalVerts;
      const basePos = entry.basePos;

      // Low mossy root mound under cluster
      const mound = new THREE.SphereGeometry(0.42, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
      const moundGeom = mound.index ? mound.toNonIndexed() : mound.clone();
      mound.dispose();
      moundGeom.applyMatrix4(
        makeTransform([basePos.x, basePos.y - 0.06, basePos.z], [0, rng() * Math.PI, 0], [1.2, 0.32, 0.9])
      );
      if (!moundGeom.attributes.normal) moundGeom.computeVertexNormals();
      chunks.push({
        geom: moundGeom,
        color: new THREE.Color(0x16383a),
        glow: 0.25,
        count: moundGeom.attributes.position.count,
      });
      totalVerts += moundGeom.attributes.position.count;

      // 7 varied bioluminescent mycena mushrooms per cluster
      const capCount = 7;
      for (let i = 0; i < capCount; i++) {
        const angle = (i / capCount) * Math.PI * 2 + rng() * 0.55;
        const rad = i === 0 ? 0.04 : 0.14 + rng() * 0.26;
        const height = 0.14 + rng() * 0.22;
        const capRad = 0.065 + rng() * 0.065;
        const leanX = (rng() - 0.5) * 0.35;
        const leanZ = (rng() - 0.5) * 0.35;

        const mx = basePos.x + Math.cos(angle) * rad;
        const mz = basePos.z + Math.sin(angle) * rad;
        const my = basePos.y;

        // Slender curved stalk
        const stemRaw = new THREE.CylinderGeometry(0.012, 0.020, height, 6);
        const stemGeom = stemRaw.index ? stemRaw.toNonIndexed() : stemRaw.clone();
        stemRaw.dispose();
        stemGeom.applyMatrix4(
          makeTransform([mx, my + height * 0.5, mz], [leanX, 0, leanZ])
        );
        if (!stemGeom.attributes.normal) stemGeom.computeVertexNormals();
        chunks.push({
          geom: stemGeom,
          color: new THREE.Color(0x5eead4),
          glow: 0.55,
          count: stemGeom.attributes.position.count,
        });
        totalVerts += stemGeom.attributes.position.count;

        // Fluted glowing umbrella cap
        const capRaw = new THREE.ConeGeometry(capRad, capRad * 0.72, 9);
        const capGeom = capRaw.index ? capRaw.toNonIndexed() : capRaw.clone();
        capRaw.dispose();
        capGeom.applyMatrix4(
          makeTransform(
            [mx + Math.sin(leanZ) * -height * 0.35, my + height + capRad * 0.18, mz + Math.sin(leanX) * height * 0.35],
            [leanX * 0.7, rng() * Math.PI, leanZ * 0.7]
          )
        );
        if (!capGeom.attributes.normal) capGeom.computeVertexNormals();
        const isVioletAccent = i % 3 === 0;
        chunks.push({
          geom: capGeom,
          color: new THREE.Color(isVioletAccent ? 0xa78bfa : 0x2dd4bf),
          glow: 0.96,
          count: capGeom.attributes.position.count,
        });
        totalVerts += capGeom.attributes.position.count;
      }

      entry.vertexCount = totalVerts - entry.vertexStart;
    }

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);
    const glows = new Float32Array(totalVerts);
    const reveals = new Float32Array(totalVerts);

    let offset = 0;
    for (const chunk of chunks) {
      positions.set(chunk.geom.attributes.position.array, offset * 3);
      normals.set(chunk.geom.attributes.normal.array, offset * 3);
      const { r, g, b } = chunk.color;
      for (let i = 0; i < chunk.count; i++) {
        const idx3 = (offset + i) * 3;
        colors[idx3] = r;
        colors[idx3 + 1] = g;
        colors[idx3 + 2] = b;
        glows[offset + i] = chunk.glow;
        reveals[offset + i] = 0.0;
      }
      offset += chunk.count;
      chunk.geom.dispose();
    }

    this._foxfireGeometry = new THREE.BufferGeometry();
    this._foxfireGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this._foxfireGeometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    this._foxfireGeometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    this._foxfireGeometry.setAttribute('aGlow', new THREE.BufferAttribute(glows, 1));
    this._foxfireRevealAttr = new THREE.BufferAttribute(reveals, 1);
    this._foxfireRevealAttr.setUsage(THREE.DynamicDrawUsage);
    this._foxfireGeometry.setAttribute('aReveal', this._foxfireRevealAttr);

    this._foxfireMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aGlow;
        attribute float aReveal;

        varying vec3 vColor;
        varying float vGlow;
        varying float vReveal;
        varying vec3 vNormalWorld;

        void main() {
          vColor = aColor;
          vGlow = aGlow;
          vReveal = aReveal;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vColor;
        varying float vGlow;
        varying float vReveal;
        varying vec3 vNormalWorld;

        void main() {
          if (vReveal < 0.005) discard;
          float breathe = 0.86 + 0.14 * sin(uTime * 2.1);
          float softShade = 0.65 + 0.35 * (vNormalWorld.y * 0.5 + 0.5);
          vec3 col = vColor * (0.4 + 0.9 * vGlow) * softShade * breathe;
          float alpha = clamp(vReveal * (0.45 + 0.55 * vGlow), 0.0, 0.95);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    });

    this._foxfireMesh = new THREE.Mesh(this._foxfireGeometry, this._foxfireMaterial);
    this._foxfireMesh.name = 'woods-foxfire-mushrooms';
    this._foxfireMesh.visible = false;
    this._foxfireMesh.frustumCulled = false;
    this.group.add(this._foxfireMesh);
  }

  /**
   * Computes smooth organic blink scale (0.06 = closed, 1.0 = open) for an eye pair.
   */
  _computeBlinkScale(time, period, phase) {
    const cycle = (time + phase) % period;
    const blinkDur = 0.22;
    if (cycle < blinkDur) {
      const t = cycle / blinkDur; // 0..1
      return 0.06 + 0.94 * Math.abs(Math.cos(t * Math.PI));
    }
    // Occasional gentle double-blink
    if (cycle > blinkDur + 0.14 && cycle < blinkDur * 2 + 0.14 && Math.sin(phase * 7.3) > 0.25) {
      const t = (cycle - (blinkDur + 0.14)) / blinkDur;
      return 0.08 + 0.92 * Math.abs(Math.cos(t * Math.PI));
    }
    return 1.0;
  }

  update(dt, elapsed, uvUniforms = this.uvUniforms) {
    const clampedDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    const uniforms = uvUniforms || this.uvUniforms;
    const time = Number.isFinite(elapsed) ? elapsed : uniforms?.uTime?.value ?? 0.0;

    const uvActive = uniforms?.uUvActive?.value ?? 0.0;
    const uvOrigin = uniforms?.uUvOrigin?.value;
    const uvDir = uniforms?.uUvDir?.value;
    const cosOuter = uniforms?.uUvCosOuter?.value ?? Math.cos(THREE.MathUtils.degToRad(22));
    const cosInner = uniforms?.uUvCosInner?.value ?? Math.cos(THREE.MathUtils.degToRad(10));
    const uvRange = uniforms?.uUvRange?.value ?? 95.0;
    const isFullUv = cosOuter <= -0.99;

    let maxEyeReveal = 0.0;
    let maxFoxfireReveal = 0.0;
    let eyesRevealDirty = false;
    let foxfireRevealDirty = false;

    const eyeRevealArr = this._eyesRevealAttr ? this._eyesRevealAttr.array : null;
    const eyeBlinkArr = this._eyesBlinkAttr ? this._eyesBlinkAttr.array : null;
    const foxRevealArr = this._foxfireRevealAttr ? this._foxfireRevealAttr.array : null;

    for (const entry of this._entries) {
      let targetReveal = 0.0;

      if (uvActive > 0.02) {
        if (isFullUv) {
          targetReveal = uvActive;
        } else if (uvOrigin && uvDir) {
          this._tmpVec.copy(entry.anchor).sub(uvOrigin);
          const dist = this._tmpVec.length();
          if (dist > 1e-4 && dist <= uvRange) {
            const rangeFactor = 1.0 - smoothstep(uvRange * 0.78, uvRange, dist);
            let bestDot = this._tmpVec.divideScalar(dist).dot(uvDir);

            // For tall figures, also sample upper/lower torso so aiming at helm or chest reveals cleanly
            if (entry.sampleSpanY > 0.01) {
              this._tmpSample.set(entry.anchor.x, entry.anchor.y + entry.sampleSpanY, entry.anchor.z)
                .sub(uvOrigin).normalize();
              const dTop = this._tmpSample.dot(uvDir);
              if (dTop > bestDot) bestDot = dTop;

              this._tmpSample.set(entry.anchor.x, entry.anchor.y - entry.sampleSpanY, entry.anchor.z)
                .sub(uvOrigin).normalize();
              const dBot = this._tmpSample.dot(uvDir);
              if (dBot > bestDot) bestDot = dBot;
            }

            targetReveal = uvActive * smoothstep(cosOuter, cosInner, bestDot) * rangeFactor;
          }
        }
      }

      const prevReveal = entry.reveal;
      let rate;
      if (targetReveal > prevReveal) {
        rate = 9.5;
      } else if (uvActive < 0.05) {
        rate = 11.5; // crisp fade to < 0.05 in ~0.26s (<= 0.45s) when UV turns off
      } else {
        rate = 8.2; // smooth fade to < 0.05 in ~0.36s (<= 0.45s) when beam moves away
      }

      const lerpFactor = clampedDt > 0 ? 1 - Math.exp(-rate * clampedDt) : 1;
      let nextReveal = THREE.MathUtils.lerp(prevReveal, targetReveal, lerpFactor);
      if (targetReveal <= 0.001 && nextReveal < 0.004) {
        nextReveal = 0.0;
      } else if (targetReveal >= 0.999 && nextReveal > 0.996) {
        nextReveal = 1.0;
      }

      entry.reveal = nextReveal;
      entry.hitbox.userData.revealed = nextReveal > 0.35;

      // Update visuals per type
      if (entry.customModel) {
        const show = nextReveal > 0.005;
        entry.customModel.visible = show;
        if (show) {
          entry.customModel.traverse((child) => {
            if (child.isMesh && child.material) {
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              for (const m of mats) {
                if ('opacity' in m) {
                  m.transparent = true;
                  m.opacity = THREE.MathUtils.smoothstep(nextReveal, 0.0, 0.65);
                }
              }
            }
          });
        }
      } else if (entry.figureMesh && entry.figureMaterial) {
        const show = nextReveal > 0.005;
        entry.figureMesh.visible = show;
        if (show) {
          entry.figureMaterial.uniforms.uReveal.value = nextReveal;
          entry.figureMaterial.uniforms.uTime.value = time;
        }
      }

      if (entry.type === 'eyes' && eyeRevealArr && eyeBlinkArr) {
        if (nextReveal > maxEyeReveal) maxEyeReveal = nextReveal;
        if (Math.abs(nextReveal - prevReveal) > 1e-5) {
          eyesRevealDirty = true;
          const end = entry.vertexStart + entry.vertexCount;
          for (let v = entry.vertexStart; v < end; v++) {
            eyeRevealArr[v] = nextReveal;
          }
        }
        if (nextReveal > 0.005) {
          const blink = this._computeBlinkScale(time, entry.blinkPeriod, entry.blinkPhase);
          const end = entry.vertexStart + entry.vertexCount;
          for (let v = entry.vertexStart; v < end; v++) {
            eyeBlinkArr[v] = blink;
          }
        }
      } else if (entry.type === 'foxfire' && foxRevealArr) {
        if (nextReveal > maxFoxfireReveal) maxFoxfireReveal = nextReveal;
        if (Math.abs(nextReveal - prevReveal) > 1e-5) {
          foxfireRevealDirty = true;
          const end = entry.vertexStart + entry.vertexCount;
          for (let v = entry.vertexStart; v < end; v++) {
            foxRevealArr[v] = nextReveal;
          }
        }
      }

      // Idempotent discovery tracking — STRICTLY UV-only (never triggers in normal light)
      if (uvActive > 0.5 && nextReveal > 0.45 && !entry.discovered) {
        entry.discovered = true;
        const payload = {
          id: entry.id,
          type: entry.type,
          name: entry.name,
          whisper: entry.whisper,
          note: entry.note,
          worldPosition: entry.anchor.clone(),
        };
        for (const cb of this._discoverCallbacks) {
          try {
            cb(payload);
          } catch (_err) {
            // Isolate consumer callback errors from the render loop
          }
        }
      }
    }

    if (this._eyesMesh) {
      const showEyes = maxEyeReveal > 0.005;
      this._eyesMesh.visible = showEyes;
      if (eyesRevealDirty) {
        this._eyesRevealAttr.needsUpdate = true;
      }
      if (showEyes) {
        this._eyesBlinkAttr.needsUpdate = true;
        this._eyesMaterial.uniforms.uTime.value = time;
      }
    }

    if (this._foxfireMesh) {
      const showFox = maxFoxfireReveal > 0.005;
      this._foxfireMesh.visible = showFox;
      if (foxfireRevealDirty) {
        this._foxfireRevealAttr.needsUpdate = true;
      }
      if (showFox) {
        this._foxfireMaterial.uniforms.uTime.value = time;
      }
    }
  }

  /**
   * Swaps a procedural treeline figure or critter for a loaded GLTF/GLB model while
   * preserving its compass placement, UV reveal behavior, and click hitbox.
   */
  attachCustomModel(secretId, modelRoot) {
    const entry = this._entryById.get(secretId);
    if (!entry || !modelRoot) return false;
    if (entry.figureMesh) {
      entry.figureMesh.visible = false;
    }
    const wrapper = new THREE.Group();
    wrapper.name = `custom-easter-egg-${secretId}`;
    wrapper.position.copy(entry.basePos);
    wrapper.rotation.y = entry.rotY;
    wrapper.visible = false;
    wrapper.add(modelRoot);
    this.group.add(wrapper);
    entry.customModel = wrapper;
    return true;
  }

  /**
   * Returns raycastable hitboxes ONLY for currently revealed secrets (reveal > 0.35),
   * ensuring hidden secrets are never clickable in normal light.
   */
  getInteractables() {
    const out = [];
    for (const entry of this._entries) {
      if (entry.reveal > 0.35) {
        out.push(entry.hitbox);
      }
    }
    return out;
  }

  getRevealStates() {
    const out = {};
    for (const entry of this._entries) {
      out[entry.id] = {
        reveal: Number(entry.reveal.toFixed(4)),
        discovered: entry.discovered,
        type: entry.type,
        name: entry.name,
        whisper: entry.whisper,
        note: entry.note,
      };
    }
    return out;
  }

  getSecretWorldPosition(id) {
    const entry = this._entryById.get(id);
    return entry ? entry.anchor.clone() : null;
  }

  onDiscover(callback) {
    if (typeof callback !== 'function') return () => {};
    this._discoverCallbacks.add(callback);
    return () => {
      this._discoverCallbacks.delete(callback);
    };
  }

  resetDiscoveries() {
    for (const entry of this._entries) {
      entry.discovered = false;
    }
  }

  dispose() {
    if (this.scene && this.group.parent === this.scene) {
      this.scene.remove(this.group);
    }

    for (const fig of this._figureMeshes) {
      fig.geom.dispose();
      fig.mat.dispose();
    }
    this._figureMeshes.length = 0;

    if (this._eyesGeometry) this._eyesGeometry.dispose();
    if (this._eyesMaterial) this._eyesMaterial.dispose();
    if (this._foxfireGeometry) this._foxfireGeometry.dispose();
    if (this._foxfireMaterial) this._foxfireMaterial.dispose();

    for (const g of this._hitboxGeometries) {
      g.dispose();
    }
    this._hitboxGeometries.length = 0;
    this._hitboxMaterial.dispose();
    this._discoverCallbacks.clear();
  }
}
