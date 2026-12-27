import * as THREE from 'three';
import { getTerrainHeight } from './environment.js';
import { buildWildlifeGeometry, createWildlifeMaterial, EYE_LOCATIONS, wildlifeSpecies, WILDLIFE_SCALE } from './wildlife.js';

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
  const swordEdge = 0x9ae7c9;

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

// Fit the unit box in the animal's local frame before adding it to the scene.
// Refit when a GLB replaces the fallback, since the tail may face the other way.
function fitAnimalTarget(entry, bounds) {
  const { hitbox, basePos } = entry;
  bounds.getSize(hitbox.scale).addScalar(0.34);
  bounds.getCenter(hitbox.position).applyQuaternion(hitbox.quaternion).add(basePos);
  hitbox.updateMatrixWorld();
}

function getEyeProfile(item, index) {
  const species = wildlifeSpecies(item);
  const { x, z, radius } = EYE_LOCATIONS[species];
  const rhythms = {
    owl: [0xffcc16, 4.6, 0.65, 1.9],
    deer: [0x815436, 5.4, 0.55, 2.3],
    fox: [0xad6635, 3.7, 0.45, 1.5],
    lion: [0xb19856, 4.1, 0.15, 2.7],
    tapir: [0x864f2f, 3.9, 0.18, 2.2],
    hawk: [0xad6d28, 3.8, 0.13, 2.6],
    monitor: [0x986232, 5.3, 0.2, 2.1],
    salamander: [0xb98a4a, 6.1, 0.1, 1.8],
  };
  const [color, period, variation, phase] = rhythms[species];
  return {
    color: new THREE.Color(color),
    halfSpace: x * WILDLIFE_SCALE,
    forward: (z + (species === 'owl' ? 0.018 : 0.028)) * WILDLIFE_SCALE,
    radiusX: radius * WILDLIFE_SCALE * (species === 'owl' ? 1.06 : 1.00),
    radiusY: radius * WILDLIFE_SCALE * (species === 'owl' ? 1.03 : 0.77),
    blinkPeriod: period + index * variation,
    blinkPhase: index * phase,
  };
}

/**
 * Creates an almond-shaped single eye BufferGeometry centered at origin facing +Z.
 */
function createAlmondEyeGeometry(rx, ry) {
  const dome = new THREE.CircleGeometry(1, 24);
  dome.scale(rx, ry, 1);
  dome.attributes.position.setZ(0, rx * 0.11);
  const result = dome.toNonIndexed();
  dome.dispose();
  return result;
}

/**
 * UV-Revealed Woods Easter Eggs System:
 * - Shared blinking eyes for wildlife, except the rattlesnake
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
      const species = item.type === 'eyes' ? wildlifeSpecies(item) : null;
      const snake = species === 'rattlesnake';
      const rotY = item.type === 'eyes'
        ? Math.atan2(-basePos.x, 6.75 - basePos.z) + (snake ? -0.22 : 0.12)
        : -THREE.MathUtils.degToRad(bearingDeg);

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
        // Keep the eye line as the compass target, but let taps anywhere
        // on the body work, including when the animal is seen in profile.
        hitboxGeom = new THREE.BoxGeometry();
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

      // The GLB normally arrives before a guardian is revealed. Defer its
      // procedural fallback until the beam actually needs it.
      if (item.type === 'dark_angels') entry.buildGuardian = buildDarkAngelsGeometry;
      if (item.type === 'custodes') entry.buildGuardian = buildCustodesGeometry;
      if (item.type === 'eyes') {
        // Sculpted 3D woodland critter body positioned directly behind its blinking eyes
        const localGround = (getTerrainHeight(basePos.x, basePos.z) - basePos.y) / WILDLIFE_SCALE;
        const critterGeom = buildWildlifeGeometry(item, localGround);
        critterGeom.computeBoundingBox();
        const bounds = critterGeom.boundingBox.clone();
        bounds.min.multiplyScalar(WILDLIFE_SCALE);
        bounds.max.multiplyScalar(WILDLIFE_SCALE);
        fitAnimalTarget(entry, bounds);
        const critterMat = createWildlifeMaterial(
          this.uvUniforms.uUvOrigin, snake, species === 'owl'
        );
        const critterMesh = new THREE.Mesh(critterGeom, critterMat);
        critterMesh.name = `easter-egg-critter-${item.id}`;
        critterMesh.position.copy(basePos);
        critterMesh.rotation.y = rotY;
        critterMesh.scale.setScalar(WILDLIFE_SCALE);
        critterMesh.visible = false;
        this.group.add(critterMesh);

        entry.figureMesh = critterMesh;
        entry.figureMaterial = critterMat;
        // Snakes have clear eye scales and never blink.
        if (!snake) eyeItems.push(entry);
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

      const sides = [-1, 1];

      for (const side of sides) {
        const eyeGeom = createAlmondEyeGeometry(profile.radiusX, profile.radiusY);
        const offsetMat = baseMatrix
          .clone()
          .multiply(new THREE.Matrix4().makeTranslation(side * profile.halfSpace, 0, profile.forward));
        const eyePos = eyeGeom.attributes.position;
        const uv = eyeGeom.attributes.uv;
        for (let i = 0; i < eyePos.count; i++) {
          uv.setXY(i, eyePos.getX(i) / profile.radiusX, eyePos.getY(i) / profile.radiusY);
        }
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
    const eyeUVs = new Float32Array(totalVerts * 2);
    const centerYs = new Float32Array(totalVerts);
    const reveals = new Float32Array(totalVerts);
    const blinks = new Float32Array(totalVerts);

    let offset = 0;
    for (const chunk of partChunks) {
      eyeUVs.set(chunk.geom.attributes.uv.array, offset * 2);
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
    this._eyesGeometry.setAttribute('uv', new THREE.BufferAttribute(eyeUVs, 2));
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
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aCenterY;
        attribute float aReveal;
        attribute float aBlink;

        varying vec3 vColor;
        varying float vReveal;
        varying float vBlink;
        varying vec2 vIris;

        void main() {
          vec3 pos = position;
          // Squash vertically around exact eye center for natural eyelid blink
          pos.y = aCenterY + (pos.y - aCenterY) * aBlink;
          vColor = aColor;
          vReveal = aReveal;
          vBlink = aBlink;
          vIris = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vReveal;
        varying float vBlink;
        varying vec2 vIris;

        void main() {
          if (vReveal < 0.005 || vBlink < 0.05) discard;
          // A dark pupil, a little reflected sky and a warm crescent below
          // the pupil. Use ordinary alpha so a bright beam can't blow out the iris.
          float alpha = vReveal * smoothstep(0.05, 0.35, vBlink);
          float r = length(vIris);
          float iris = smoothstep(0.52, 0.85, length(vIris - vec2(0., 0.10)))
                     * (1.0 - smoothstep(0.76, 1.0, r));
          float lower = 1.0 - smoothstep(-0.8, 0.28, vIris.y);
          vec3 eye = vec3(0.012, 0.009, 0.008) + vColor * iris * (0.09 + 0.54 * lower);
          vec2 sky = (vIris - vec2(-0.07, 0.38)) * vec2(1.05, 1.9);
          eye += vec3(0.048, 0.066, 0.082) * (1.0 - smoothstep(0.0, 0.86, length(sky)));
          float glint = 1.0 - smoothstep(0.08, 0.25, length(vIris - vec2(-0.29, 0.31)));
          eye += vec3(1.0, 0.96, 0.88) * glint;
          gl_FragColor = vec4(eye, alpha * (1.0 - smoothstep(0.92, 1.0, r)));
          #include <colorspace_fragment>
        }
      `,
    });

    this._eyesMaterial.forceSinglePass = true;
    this._eyesMesh = new THREE.Mesh(this._eyesGeometry, this._eyesMaterial);
    this._eyesMesh.name = 'woods-wildlife-eyes';
    // Draw glints after the fading fur, retaining depth testing against the faces.
    this._eyesMesh.renderOrder = 1;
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
    const moss = createSeededRandom(712);
    const chunks = [];
    let totalVerts = 0;

    for (const entry of foxfireEntries) {
      entry.vertexStart = totalVerts;
      const basePos = entry.basePos;

      // Low mossy root mound under cluster
      const mound = new THREE.SphereGeometry(0.42, 36, 15);
      const substrate = mound.attributes.position;
      for (let i = 0; i < substrate.count; i++) {
        const x = substrate.getX(i), z = substrate.getZ(i);
        const ripple = Math.cos(x * 28 + z * 17) * Math.sin(z * 39 - x * 11);
        substrate.setY(i, substrate.getY(i) + ripple * 0.045);
      }
      mound.computeVertexNormals();
      const moundGeom = mound.index ? mound.toNonIndexed() : mound.clone();
      mound.dispose();
      moundGeom.applyMatrix4(
        makeTransform([basePos.x, basePos.y - 0.06, basePos.z], [0, rng() * Math.PI, 0], [1.2, 0.32, 0.9])
      );
      if (!moundGeom.attributes.normal) moundGeom.computeVertexNormals();
      chunks.push({
        geom: moundGeom,
        color: new THREE.Color(0x456441),
        glow: 0.25,
        count: moundGeom.attributes.position.count,
      });
      totalVerts += moundGeom.attributes.position.count;

      // Small moss sporophytes and curled leaves follow the domed substrate.
      // Keep them in the same reveal batch as the mushrooms.
      for (let i = 0; i < 95; i++) {
        const a = i * 2.39996, r = Math.sqrt(moss()) * 0.98;
        const x = 0.446 * Math.cos(a) * r, z = 0.354 * Math.sin(a) * r;
        const y = 0.126 * Math.sqrt(1 - r * r);
        const h = 0.016 + 0.025 * moss();
        const leaf = new THREE.TetrahedronGeometry(1);
        leaf.applyMatrix4(makeTransform(
          [basePos.x + x, basePos.y + y - 0.059, basePos.z + z],
          [moss() - 0.5, a, moss() - 0.5], [h * 0.42, h * 1.6, h * 0.67]
        ));
        const count = leaf.attributes.position.count;
        chunks.push({ geom: leaf, color: new THREE.Color(i % 3 ? 0x587542 : 0x899957), glow: 0.24, count });
        totalVerts += count;
      }

      // 7 varied bioluminescent mycena mushrooms per cluster
      const capCount = 7;
      for (let i = 0; i < capCount; i++) {
        const angle = (i / capCount) * Math.PI * 2 + rng() * 0.55;
        const rad = i === 0 ? 0.04 : 0.14 + rng() * 0.26;
        const height = 0.16 + rng() * 0.22 + (i === 0 ? 0.12 : 0);
        const capRad = 0.048 + rng() * 0.055;
        const leanX = (rng() - 0.5) * 0.35;
        const leanZ = (rng() - 0.5) * 0.35;

        const mx = basePos.x + Math.cos(angle) * rad;
        const mz = basePos.z + Math.sin(angle) * rad;
        const my = basePos.y;

        // Slender curved stalk
        const stemRaw = new THREE.CylinderGeometry(0.009, 0.017, height, 12, 8);
        const stem = stemRaw.attributes.position;
        for (let j = 0; j < stem.count; j++) {
          const bend = Math.cos(Math.PI * stem.getY(j) / height);
          stem.setX(j, stem.getX(j) + bend * 0.021 * Math.sin(angle));
          stem.setZ(j, stem.getZ(j) + bend * 0.021 * Math.cos(angle));
        }
        stemRaw.computeVertexNormals();
        const stemGeom = stemRaw.index ? stemRaw.toNonIndexed() : stemRaw.clone();
        stemRaw.dispose();
        stemGeom.applyMatrix4(
          makeTransform([mx, my + height * 0.5, mz], [leanX, 0, leanZ])
        );
        if (!stemGeom.attributes.normal) stemGeom.computeVertexNormals();
        chunks.push({
          geom: stemGeom,
          color: new THREE.Color(0x9ae7c9),
          glow: 0.55,
          count: stemGeom.attributes.position.count,
        });
        totalVerts += stemGeom.attributes.position.count;

        // Fluted glowing umbrella cap
        const profile = [[0, 0.24], [0.23, 0.18], [0.73, -0.06], [0.97, -0.18],
          [1, -0.135], [0.87, 0.21], [0.71, 0.47], [0.55, 0.66], [0.28, 0.79], [0, 0.835]];
        const capRaw = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 48);
        const surface = capRaw.attributes.position;
        for (let j = 0; j < surface.count; j++) {
          const a = capRaw.attributes.uv.getX(j) * Math.PI * 2;
          const r = Math.hypot(surface.getX(j), surface.getZ(j));
          const gill = Math.cos(a * 24) * (j % profile.length < 4 ? 0.056 : 0.016);
          surface.setY(j, surface.getY(j) + r * (gill - 0.073 * Math.sin(5 * a + i)));
        }
        capRaw.computeVertexNormals();
        capRaw.scale(capRad, capRad, capRad);
        const capGeom = capRaw.index ? capRaw.toNonIndexed() : capRaw.clone();
        capRaw.dispose();
        capGeom.applyMatrix4(
          makeTransform(
            [mx + Math.sin(leanZ) * -height * 0.5, my + height - capRad * 0.035, mz + Math.sin(leanX) * height * 0.5],
            [leanX * 0.7, rng() * Math.PI, leanZ * 0.7]
          )
        );
        if (!capGeom.attributes.normal) capGeom.computeVertexNormals();
        const isVioletAccent = i % 3 === 0;
        chunks.push({
          geom: capGeom,
          color: new THREE.Color(isVioletAccent ? 0x9e8eff : 0x37dcbc),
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
        varying vec3 vPosition;

        void main() {
          vColor = aColor;
          vGlow = aGlow;
          vReveal = aReveal;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vPosition = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vColor;
        varying float vGlow;
        varying float vReveal;
        varying vec3 vNormalWorld;
        varying vec3 vPosition;

        void main() {
          if (vReveal < 0.005) discard;
          float breathe = 0.86 + 0.14 * sin(uTime * 2.1);
          float diffuse = max(0., dot(vNormalWorld, normalize(vec3(-0.7, 0.65, 0.56))));
          float gills = vGlow > 0.9 ? smoothstep(0.0, 0.64, -vNormalWorld.y) : 0.0;
          float softShade = 0.29 + 0.79 * diffuse + gills;
          vec3 col = vColor * (0.54 + 0.62 * vGlow) * softShade * breathe;
          if (vGlow < 0.3) {
            vec3 p = vPosition * 87.0;
            float flecks = sin(p.x + cos(p.z)) * cos(p.y + p.z) * sin(p.z);
            float moss = fract(sin(dot(floor(p * 3.4), vec3(5.1, 61.3, 37.7))) * 4672.9);
            col *= 0.55 + 0.7 * moss + 0.63 * flecks;
          }
          col += 0.56 * gills * vec3(0.69, 1.0, 0.92);
          float alpha = clamp(vReveal * (0.45 + 0.55 * vGlow), 0.0, 0.95);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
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

  update(dt, elapsed, uvUniforms = this.uvUniforms, reducedMotion = false) {
    const clampedDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    const uniforms = uvUniforms || this.uvUniforms;
    const time = Number.isFinite(elapsed) ? elapsed : uniforms?.uTime?.value ?? 0.0;

    const uvActive = uniforms?.uUvActive?.value ?? 0.0;
    // Finish fading previously revealed animals before suspending per-animal work.
    if (uvActive <= .02 && this._uvSettled) return;
    this._uvSettled = uvActive <= .02;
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

      if (nextReveal > 0) this._uvSettled = false;
      entry.reveal = nextReveal;
      entry.hitbox.userData.revealed = nextReveal > 0.35;

      const show = nextReveal > 0.005;
      if (entry.customModel) {
        entry.customModel.visible = show;
        const opacity = THREE.MathUtils.smoothstep(nextReveal, 0.0, 0.65);
        if (show && opacity !== entry.customOpacity) {
          for (const material of entry.customMaterials) {
            material.opacity = opacity;
            if (material.uniforms?.uReveal) material.uniforms.uReveal.value = nextReveal;
          }
          entry.customOpacity = opacity;
        }
      } else {
        if (show && entry.buildGuardian && !entry.figureMesh) this._buildGuardian(entry);
        if (entry.figureMesh) entry.figureMesh.visible = show;
        if (show && entry.figureMaterial) {
          entry.figureMaterial.uniforms.uReveal.value = nextReveal;
          if (entry.figureMaterial.uniforms.uTime) entry.figureMaterial.uniforms.uTime.value = reducedMotion ? 0 : time;
        }
      }

      if (entry.type === 'eyes' && entry.vertexCount && eyeRevealArr && eyeBlinkArr
        && (!entry.customModel || entry.useEyeBatch)) {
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

  _buildGuardian(entry) {
    const veteran = entry.type === 'dark_angels';
    const material = createFigureShaderMaterial(veteran ? 0x52e0a8 : 0xf5cb62, this.uvUniforms);
    const mesh = new THREE.Mesh(entry.buildGuardian(), material);
    mesh.name = `easter-egg-${entry.id}`;
    mesh.position.copy(entry.basePos);
    mesh.scale.setScalar(veteran ? 1.12 : 1.10);
    mesh.rotation.y = entry.rotY + (veteran ? 0.12 : -0.10);
    this.group.add(mesh);
    entry.figureMesh = mesh;
    entry.figureMaterial = material;
  }

  /**
   * Swaps a procedural treeline figure or critter for a loaded GLTF/GLB model while
   * preserving its compass placement, UV reveal behavior, and click hitbox.
   */
  attachCustomModel(secretId, modelRoot, { useEyeBatch = false, loadDetail } = {}) {
    const entry = this._entryById.get(secretId);
    if (!entry || !modelRoot) return false;
    if (entry.figureMesh) {
      entry.figureMesh.removeFromParent();
      entry.figureMesh.geometry.dispose();
      entry.figureMaterial.dispose();
      entry.figureMesh = null;
      entry.figureMaterial = null;
    }
    const wrapper = new THREE.Group();
    wrapper.name = `custom-easter-egg-${secretId}`;
    wrapper.position.copy(entry.basePos);
    wrapper.rotation.y = entry.rotY;
    wrapper.visible = entry.reveal > 0.005;
    entry.customModel?.removeFromParent();
    entry.useEyeBatch = useEyeBatch && entry.type === 'eyes';
    const materials = new Set();
    modelRoot.traverse(child => {
      if (!child.isMesh) return;
      // Match the procedural animals' coat lighting. The scene's violet
      // spotlight overwhelms the warm tones of vertex-painted fur.
      if (entry.useEyeBatch && child.material.vertexColors && !child.material.map) {
        child.material.dispose();
        child.material = createWildlifeMaterial(this.uvUniforms.uUvOrigin);
        child.material.uniforms.uReveal.value = entry.reveal;
      }
      for (const m of Array.isArray(child.material) ? child.material : [child.material]) {
        if (m && 'opacity' in m) materials.add(m);
      }
    });
    if (!entry.useEyeBatch && entry.type === 'eyes' && entry.vertexCount) {
      this._eyesRevealAttr.array.fill(0, entry.vertexStart, entry.vertexStart + entry.vertexCount);
      this._eyesRevealAttr.needsUpdate = true;
    }
    entry.customMaterials = [...materials];
    entry.customOpacity = THREE.MathUtils.smoothstep(entry.reveal, 0.0, 0.65);
    for (const material of materials) {
      material.transparent = true;
      material.forceSinglePass = true;
      material.opacity = entry.customOpacity;
    }
    if (entry.type === 'eyes') {
      const bounds = new THREE.Box3().setFromObject(modelRoot);
      if (!bounds.isEmpty()) fitAnimalTarget(entry, bounds);
    }
    wrapper.add(modelRoot);
    this.group.add(wrapper);
    entry.loadDetail = loadDetail;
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

  // The inspection view shares the sculpt but owns its lighting and reveal state.
  createSpecimen(id) {
    const entry = this._entryById.get(id);
    if (!entry) return null;
    const specimen = new THREE.Group();
    // View the dorsal patterns and curled tails of low animals from above.
    if (['salamander', 'monitor', 'rattlesnake'].includes(wildlifeSpecies(entry))) {
      specimen.userData.initialTilt = 0.43;
    }
    const source = entry.customModel || entry.figureMesh;
    if (source) {
      const copy = source.clone();
      copy.visible = true;
      copy.position.set(0, 0, 0);
      copy.rotation.set(0, source.rotation.y - entry.rotY, 0);
      copy.traverse(child => {
        if (!child.isMesh) return;
        function inspectMaterial(original) {
          const material = original.clone();
          material.opacity = 1;
          if (entry.customModel) material.transparent = false;
          if (material.uniforms?.uReveal) material.uniforms.uReveal.value = 1;
          if (material.uniforms?.uUvOrigin) material.uniforms.uUvOrigin.value.set(0, 2, 9);
          return material;
        }
        child.material = Array.isArray(child.material)
          ? child.material.map(inspectMaterial) : inspectMaterial(child.material);
      });
      specimen.add(copy);
      if (entry.loadDetail) {
        // Reuse the decoded geometry across visits. Each field note owns its
        // material copies so closing the note cannot affect the UV scene.
        specimen.loadDetail = async () => {
          entry.detailPromise ??= entry.loadDetail().catch(error => {
            entry.detailPromise = null;
            throw error;
          });
          const detail = (await entry.detailPromise).clone();
          detail.traverse(child => {
            if (child.isMesh) child.material = Array.isArray(child.material)
              ? child.material.map(m => m.clone()) : child.material.clone();
          });
          return { preview: copy, detail };
        };
      }
    }
    if (entry.vertexCount && (!entry.customModel || entry.useEyeBatch)) {
      // Only copy this discovery's vertices from the shared eye or mushroom batch.
      const batch = entry.type === 'eyes' ? this._eyesMesh : this._foxfireMesh;
      const geometry = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(batch.geometry.attributes)) {
        const start = entry.vertexStart * attr.itemSize;
        const data = attr.array.slice(start, start + entry.vertexCount * attr.itemSize);
        if (name === 'aBlink' || name === 'aReveal') data.fill(1);
        if (name === 'aCenterY') data.fill(0);
        geometry.setAttribute(name, new THREE.BufferAttribute(data, attr.itemSize));
      }
      const { x, y, z } = entry.basePos;
      geometry.translate(-x, -y, -z).rotateY(-entry.rotY);
      const details = new THREE.Mesh(geometry, batch.material.clone());
      if (entry.type === 'foxfire') {
        details.material.blending = THREE.NormalBlending;
        details.material.depthWrite = true;
        details.material.transparent = false;
      }
      details.userData.isBatchSlice = true;
      details.renderOrder = 1;
      specimen.add(details);
    }
    return specimen.children.length ? specimen : null;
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

    for (const entry of this._entries) {
      entry.figureMesh?.geometry.dispose();
      entry.figureMaterial?.dispose();
      const release = root => root.traverse(child => {
        if (!child.isMesh) return;
        child.geometry.dispose();
        for (const material of [child.material].flat()) material.dispose();
      });
      if (entry.customModel) release(entry.customModel);
      entry.detailPromise?.then(release, () => {});
    }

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
