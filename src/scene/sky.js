import { moonAt } from './moon.js';
import { weatherShader } from './weather.js';
import * as THREE from 'three';
import { SUN_DIRECTION, daylightShader } from './daylight.js';
import brightStars from '../content/brightStars.json';
import { createProjection, DEFAULT_OBSERVATION } from './astronomy.js';

export const SKY_DOME_RADIUS = 82;
export const SKY_STAR_RADIUS = 78;
const SHOOTING_STAR_RADIUS = 75;
const MAX_SHOOTING_STARS = 4;

/**
 * Shared compass-bearing spherical projection:
 *   azDeg = 0°   -> North (-Z)
 *   azDeg = 90°  -> East  (+X)
 *   azDeg = 180° -> South (+Z)
 *   azDeg = 270° -> West  (-X)
 *   elDeg = 0°   -> Horizon, 90° -> Zenith (+Y)
 *
 * Used identically for normal-mode stars, UV constellation LineSegments,
 * and constellation center queries.
 */
export function sphericalToWorld(azDeg, elDeg, radius = SKY_STAR_RADIUS) {
  const azRad = THREE.MathUtils.degToRad(azDeg);
  const elRad = THREE.MathUtils.degToRad(elDeg);
  const cosEl = Math.cos(elRad);
  return [
    radius * cosEl * Math.sin(azRad),
    radius * Math.sin(elRad),
    -radius * cosEl * Math.cos(azRad),
  ];
}

function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1.0 : 0.0;
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

/**
 * 3D Night Sky, Unified Starfield, UV-Revealed Constellations, and Random Shooting Stars.
 */
export class SkySystem {
  constructor(scene, constellationsData, uvUniforms, observation = DEFAULT_OBSERVATION) {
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

    const rawList = Array.isArray(constellationsData)
      ? constellationsData
      : (constellationsData && Array.isArray(constellationsData.constellations)
        ? constellationsData.constellations
        : []);

    this.group = new THREE.Group();
    this.group.name = 'night-sky-system';
    if (this.scene) {
      this.scene.add(this.group);
    }

    // Internal constellation registry & exact star coordinate lookup
    this._constellations = [];
    this._constellationCoords = new Map();
    this._constellationCenters = new Map();

    // Reusable scratch vectors
    this._tmpVec = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpHead = new THREE.Vector3();
    this._tmpTail = new THREE.Vector3();
    this._tmpTravel = new THREE.Vector3();
    this._tmpSide = new THREE.Vector3();
    this._tmpPos = new THREE.Vector3();

    this.project = createProjection(observation);
    const moon = moonAt(observation);
    this._buildSkyDome(moon);
    this._buildStarsAndConstellations(rawList, moon);
    this._buildShootingStars();
  }

  _buildSkyDome({ sight, light, lit, angularRadius }) {
    const pole = this.project(192.85948, 27.12825); // ICRS north galactic pole
    this._domeGeometry = new THREE.SphereGeometry(SKY_DOME_RADIUS, 32, 20);
    this._domeMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSun: { value: SUN_DIRECTION },
        // Map the observer's east/up/north frame to camp's +X/+Y/−Z.
        uMoon: { value: new THREE.Vector4(sight.east, sight.up, -sight.north, sight.up > 0 ? angularRadius : 0) },
        uMoonLight: { value: new THREE.Vector4(light.east, light.up, -light.north, lit) },
        uCloudTime: { value: 0 },
        uDay: { value: false },
        uClock: { value: 0 },
        uOvercast: { value: 0 },
        uFlash: { value: 0 },
        uCurtain: { value: 0 },
        uGalacticPole: { value: new THREE.Vector3(pole.east, pole.up, -pole.north) },
        uUvActive:   this.uvUniforms.uUvActive,
        uUvOrigin:   this.uvUniforms.uUvOrigin,
        uUvDir:      this.uvUniforms.uUvDir,
        uUvCosOuter: this.uvUniforms.uUvCosOuter,
        uUvCosInner: this.uvUniforms.uUvCosInner,
        uTime:       this.uvUniforms.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uGalacticPole;
        uniform vec4 uMoon;
        uniform vec4 uMoonLight;
        uniform float uUvActive;
        uniform vec3 uUvOrigin;
        uniform vec3 uUvDir;
        uniform float uUvCosOuter;
        uniform float uUvCosInner;
        uniform float uTime;

        varying vec3 vWorldPos;
        varying vec3 vDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        ${daylightShader}
        ${weatherShader}
        void main() {
          vec3 dir = normalize(vDir + vec3(0.0, 1e-5, 0.0));
          float h = clamp(dir.y, 0.0, 1.0);

          if (uDay) {
            gl_FragColor = vec4(weatherSky(morning(dir, h), dir, h), 1.0);
            return;
          }

          // Deep alpine horizon indigo -> mid slate -> zenith midnight
          vec3 horizonCol = vec3(0.32, 0.47, 0.61);
          vec3 midCol     = vec3(0.057, 0.114, 0.204);
          vec3 zenithCol  = vec3(0.015, 0.025, 0.058);

          vec3 skyCol = mix(horizonCol, midCol, smoothstep(0.01, 0.36, h));
          skyCol = mix(skyCol, zenithCol, smoothstep(0.28, 0.92, h));

          // Faint Milky Way dust band arching diagonally across the upper sky
          float mwDist = abs(dot(dir, uGalacticPole));
          float mwBand = exp(-mwDist * mwDist * 14.0) * smoothstep(0.06, 0.38, h);
          float mwRipple = 0.72 + 0.28 * sin(dir.x * 9.0 + dir.z * 7.0 + dir.y * 5.0);
          skyCol += vec3(0.032, 0.044, 0.082) * mwBand * mwRipple;

          // Subtle UV beam atmospheric scatter in the sky dome
          if (uUvActive > 0.01) {
            vec3 toSky = normalize(vWorldPos - uUvOrigin + vec3(0.0, 0.0, 1e-5));
            float spot = 1.0;
            if (uUvCosOuter > -0.99) {
              float c = dot(toSky, normalize(uUvDir + vec3(0.0, 0.0, 1e-5)));
              spot = smoothstep(uUvCosOuter - 0.04, uUvCosInner, c);
            } else {
              spot = 0.22;
            }
            skyCol += vec3(0.055, 0.025, 0.125) * spot * uUvActive * smoothstep(-0.02, 0.18, h);
          }

          // True angular radius with a three-pixel floor for low-resolution
          // displays. The centre normal of the visible face points toward us.
          if (uMoon.w > 0.0 && dot(dir, uMoon.xyz) > 0.992) {
            float radius = max(uMoon.w, 3.0*length(dFdy(dir)));
            vec3 offset = (dir-uMoon.xyz)/radius;
            float r = length(offset);
            float edge = clamp(0.5*fwidth(r), 0.03, 0.55);
            float halo = 0.23*exp(-r*0.32) + 0.07*exp(-r*0.15);
            skyCol += vec3(0.76,0.83,1.0) * halo*uMoonLight.w;
            if (r < 1.6) {
              vec3 n = offset-uMoon.xyz*sqrt(max(0.,1.-r*r));
              float lit = smoothstep(-0.04,0.07,dot(n,uMoonLight.xyz));
              vec3 disc = mix(skyCol*0.8, vec3(1.0,0.96,0.84), lit);
              skyCol = mix(skyCol,disc,1.-smoothstep(1.-edge,1.+edge,r));
            }
          }
          gl_FragColor = vec4(weatherSky(skyCol, dir, h), 1.0);
        }
      `,
    });

    this._domeMesh = new THREE.Mesh(this._domeGeometry, this._domeMaterial);
    this._domeMesh.name = 'night-sky-dome';
    this._domeMesh.frustumCulled = false;
    this._domeMesh.renderOrder = -10;
    this.group.add(this._domeMesh);
  }

  _buildStarsAndConstellations(constellationsList, { sight, angularRadius }) {
    const limb = Math.cos(angularRadius);
    // All visible stars share one buffer and one draw, including every figure endpoint.
    const members = new Set(constellationsList.flatMap(item => item.stars));
    const visibleMembers = new Map();
    const starPositions = [], starColors = [], starSizes = [], starPhases = [], starIsConstellation = [];
    const blue = new THREE.Color(0xbacfff), white = new THREE.Color(0xfffaf5);
    const orange = new THREE.Color(0xffbd87), color = new THREE.Color();

    for (const [hip, ra, dec, mag, bv] of brightStars) {
      const { east, north, up } = this.project(ra, dec);
      if (up <= 0) continue;
      const xyz = [east * SKY_STAR_RADIUS, up * SKY_STAR_RADIUS, -north * SKY_STAR_RADIUS];
      const member = members.has(hip);
      if (member) visibleMembers.set(hip, xyz);
      // Preserve constellation endpoints but hide stars behind the lunar disc.
      if (sight.up > 0 && sight.east*east + sight.north*north + sight.up*up > limb) continue;
      starPositions.push(...xyz);
      const index = bv ?? 0.55;
      if (index < 0.55) color.lerpColors(blue, white, THREE.MathUtils.clamp((index + 0.35) / 0.9, 0, 1));
      else color.lerpColors(white, orange, THREE.MathUtils.clamp((index - 0.55) / 1.25, 0, 1));
      // Compress visual magnitudes into the usable brightness range of a screen.
      const brightness = Math.min(1, 1.15 * Math.pow(10, -0.09 * mag));
      starColors.push(color.r * brightness, color.g * brightness, color.b * brightness);
      starSizes.push(2.2 + 5.8 * Math.pow(10, -0.16 * mag));
      starPhases.push(hip % 628 / 100);
      starIsConstellation.push(member ? 1 : 0);
    }

    let totalEdgeVerts = 0;
    for (const item of constellationsList) {
      const coords = item.stars.map(hip => visibleMembers.get(hip));
      const visible = coords.filter(Boolean);
      if (!visible.length) continue;
      const starVectors = visible.map(xyz => new THREE.Vector3(...xyz));
      const center = new THREE.Vector3();
      for (const vec of starVectors) center.add(vec);
      center.normalize().multiplyScalar(SKY_STAR_RADIUS);
      const edges = item.edges.filter(([a, b]) => coords[a] && coords[b]);
      this._constellations.push({
        ...item, coords, starVectors, center, edges, reveal: 0,
        edgeVertexStart: totalEdgeVerts, edgeVertexCount: edges.length * 2,
      });
      this._constellationCoords.set(item.id, visible);
      this._constellationCenters.set(item.id, center);
      totalEdgeVerts += edges.length * 2;
    }

    this._starGeometry = new THREE.BufferGeometry();
    this._starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    this._starGeometry.setAttribute('aColor', new THREE.Float32BufferAttribute(starColors, 3));
    this._starGeometry.setAttribute('aSize', new THREE.Float32BufferAttribute(starSizes, 1));
    this._starGeometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(starPhases, 1));
    this._starGeometry.setAttribute(
      'aIsConstellation',
      new THREE.Float32BufferAttribute(starIsConstellation, 1)
    );

    this._starMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCloud: this._domeMaterial.uniforms.uOvercast,
        uTime:       this.uvUniforms.uTime,
        uUvActive:   this.uvUniforms.uUvActive,
        uUvOrigin:   this.uvUniforms.uUvOrigin,
        uUvDir:      this.uvUniforms.uUvDir,
        uUvCosOuter: this.uvUniforms.uUvCosOuter,
        uUvCosInner: this.uvUniforms.uUvCosInner,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        attribute float aIsConstellation;
        uniform float uCloud;

        uniform float uTime;
        uniform float uUvActive;
        uniform vec3 uUvOrigin;
        uniform vec3 uUvDir;
        uniform float uUvCosOuter;
        uniform float uUvCosInner;

        varying vec3 vColor;
        varying float vAlpha;
        varying float vUvBoost;

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          float twinkle = 0.94 + 0.06 * sin(uTime * (1.3 + fract(aPhase) * 1.4) + aPhase);

          float uvBoost = 0.0;
          if (uUvActive > 0.01 && aIsConstellation > 0.5) {
            float spot = 1.0;
            if (uUvCosOuter > -0.99) {
              vec3 toStar = normalize(worldPos.xyz - uUvOrigin + vec3(0.0, 0.0, 1e-5));
              float c = dot(toStar, normalize(uUvDir + vec3(0.0, 0.0, 1e-5)));
              spot = smoothstep(uUvCosOuter, uUvCosInner, c);
            }
            uvBoost = spot * uUvActive;
          }

          vColor = mix(aColor, vec3(0.84, 0.76, 1.0), uvBoost * 0.55);
          vAlpha = clamp(twinkle + uvBoost * 0.35, 0.25, 1.0) * (1. - uCloud * (1.-uvBoost));
          vUvBoost = uvBoost;

          vec4 mvPos = viewMatrix * worldPos;
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp(aSize * (1.16 + uvBoost * 0.42), 2.1, 12.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vUvBoost;

        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float d = length(p) * 2.0;
          if (d > 1.0) discard;

          float core = exp(-d * d * 7.5);
          float halo = (1.0 - smoothstep(0.0, 1.0, d)) * (0.28 + vUvBoost * 0.35);
          float intensity = clamp(core + halo, 0.0, 1.0) * vAlpha;

          gl_FragColor = vec4(vColor, intensity);
        }
      `,
    });

    this._starPoints = new THREE.Points(this._starGeometry, this._starMaterial);
    this._starPoints.name = 'night-sky-starfield';
    this._starPoints.frustumCulled = false;
    this._starPoints.renderOrder = -5;
    this.group.add(this._starPoints);

    // 3. Build UV-revealed constellation LineSegments (1 draw call for all constellations)
    const linePositions = new Float32Array(Math.max(totalEdgeVerts, 2) * 3);
    const lineReveals = new Float32Array(Math.max(totalEdgeVerts, 2));
    const lineCoords = new Float32Array(Math.max(totalEdgeVerts, 2));

    let vCursor = 0;
    for (const c of this._constellations) {
      for (const [i, j] of c.edges) {
        const pA = c.coords[i];
        const pB = c.coords[j];

        linePositions[vCursor * 3] = pA[0];
        linePositions[vCursor * 3 + 1] = pA[1];
        linePositions[vCursor * 3 + 2] = pA[2];
        lineReveals[vCursor] = 0.0;
        lineCoords[vCursor] = 0.0;
        vCursor++;

        linePositions[vCursor * 3] = pB[0];
        linePositions[vCursor * 3 + 1] = pB[1];
        linePositions[vCursor * 3 + 2] = pB[2];
        lineReveals[vCursor] = 0.0;
        lineCoords[vCursor] = 1.0;
        vCursor++;
      }
    }

    this._lineGeometry = new THREE.BufferGeometry();
    this._lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    this._lineRevealAttr = new THREE.BufferAttribute(lineReveals, 1);
    this._lineRevealAttr.setUsage(THREE.DynamicDrawUsage);
    this._lineGeometry.setAttribute('aReveal', this._lineRevealAttr);
    this._lineGeometry.setAttribute('aLineCoord', new THREE.BufferAttribute(lineCoords, 1));
    this._lineGeometry.setDrawRange(0, totalEdgeVerts);

    this._lineMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime:       this.uvUniforms.uTime,
        uUvActive:   this.uvUniforms.uUvActive,
        uUvOrigin:   this.uvUniforms.uUvOrigin,
        uUvDir:      this.uvUniforms.uUvDir,
        uUvCosOuter: this.uvUniforms.uUvCosOuter,
        uUvCosInner: this.uvUniforms.uUvCosInner,
      },
      vertexShader: /* glsl */ `
        attribute float aReveal;
        attribute float aLineCoord;

        varying float vReveal;
        varying float vLineCoord;
        varying vec3 vWorldPos;

        void main() {
          vReveal = aReveal;
          vLineCoord = aLineCoord;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uUvActive;
        uniform vec3 uUvOrigin;
        uniform vec3 uUvDir;
        uniform float uUvCosOuter;
        uniform float uUvCosInner;

        varying float vReveal;
        varying float vLineCoord;
        varying vec3 vWorldPos;

        void main() {
          if (vReveal < 0.005) discard;

          // Subtle shimmer along the constellation line when directly under UV center
          float spotBoost = 0.0;
          if (uUvActive > 0.01) {
            if (uUvCosOuter <= -0.99) {
              spotBoost = 0.55 * uUvActive;
            } else {
              vec3 toPt = normalize(vWorldPos - uUvOrigin + vec3(0.0, 0.0, 1e-5));
              float c = dot(toPt, normalize(uUvDir + vec3(0.0, 0.0, 1e-5)));
              spotBoost = smoothstep(uUvCosOuter, uUvCosInner, c) * uUvActive;
            }
          }

          float pulse = 0.88 + 0.12 * sin(vLineCoord * 6.2831 - uTime * 2.4);
          vec3 baseCol = vec3(0.56, 0.44, 0.98);
          vec3 hotCol  = vec3(0.76, 0.86, 1.0);
          vec3 col = mix(baseCol, hotCol, spotBoost * 0.65);

          float alpha = clamp(vReveal * (0.72 + 0.28 * spotBoost) * pulse, 0.0, 0.95);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
    });

    this._constellationLines = new THREE.LineSegments(this._lineGeometry, this._lineMaterial);
    this._constellationLines.name = 'uv-constellation-lines';
    this._constellationLines.visible = false;
    this._constellationLines.frustumCulled = false;
    this._constellationLines.renderOrder = -3;
    this.group.add(this._constellationLines);
  }

  _buildShootingStars() {
    this._shootingStars = [];
    for (let i = 0; i < MAX_SHOOTING_STARS; i++) {
      this._shootingStars.push({
        active: false,
        age: 0,
        duration: 1.0,
        startPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
        width: 0.42,
        brightness: 1.0,
      });
    }

    this._nextAutoSpawnTimer = 60.0 + Math.random() * 240.0;
    this._reducedMotion = false;

    // 4 tapered quads = 16 vertices, 24 indices (1 draw call total when active)
    const vertCount = MAX_SHOOTING_STARS * 4;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const alphas = new Float32Array(vertCount);
    const indices = [];

    for (let i = 0; i < MAX_SHOOTING_STARS; i++) {
      const v0 = i * 4;
      // v0: tail-left, v1: tail-right, v2: head-left, v3: head-right
      uvs[(v0 + 0) * 2] = 0.0; uvs[(v0 + 0) * 2 + 1] = 0.0;
      uvs[(v0 + 1) * 2] = 0.0; uvs[(v0 + 1) * 2 + 1] = 1.0;
      uvs[(v0 + 2) * 2] = 1.0; uvs[(v0 + 2) * 2 + 1] = 0.0;
      uvs[(v0 + 3) * 2] = 1.0; uvs[(v0 + 3) * 2 + 1] = 1.0;

      indices.push(v0, v0 + 1, v0 + 2, v0 + 2, v0 + 1, v0 + 3);
    }

    this._meteorGeometry = new THREE.BufferGeometry();
    this._meteorPosAttr = new THREE.BufferAttribute(positions, 3);
    this._meteorPosAttr.setUsage(THREE.DynamicDrawUsage);
    this._meteorAlphaAttr = new THREE.BufferAttribute(alphas, 1);
    this._meteorAlphaAttr.setUsage(THREE.DynamicDrawUsage);

    this._meteorGeometry.setAttribute('position', this._meteorPosAttr);
    this._meteorGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this._meteorGeometry.setAttribute('aAlpha', this._meteorAlphaAttr);
    this._meteorGeometry.setIndex(indices);

    this._meteorMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = uv;
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.002) discard;

          // vUv.x: 0.0 = tail tip, 1.0 = bright meteor head
          // vUv.y: 0.0..1.0 across width
          float along = clamp(vUv.x, 0.0, 1.0);
          float across = abs(vUv.y - 0.5) * 2.0;

          // Taper ribbon width smoothly toward the tail
          float halfWidth = mix(0.18, 1.0, pow(along, 0.7));
          float widthMask = smoothstep(halfWidth, 0.0, across);

          float tailFade = pow(along, 2.2);
          float headGlow = exp(-pow((1.0 - along) * 7.0, 2.0)) * smoothstep(1.0, 0.0, across);

          vec3 tailCol = vec3(0.58, 0.74, 1.0);
          vec3 headCol = vec3(0.98, 0.99, 1.0);
          vec3 col = mix(tailCol, headCol, clamp(headGlow * 1.4 + along * 0.4, 0.0, 1.0));

          float intensity = clamp((tailFade * widthMask + headGlow * 0.9) * vAlpha, 0.0, 1.0);
          if (intensity < 0.003) discard;
          gl_FragColor = vec4(col * intensity * 1.25, intensity);
        }
      `,
    });

    this._meteorMesh = new THREE.Mesh(this._meteorGeometry, this._meteorMaterial);
    this._meteorMesh.name = 'night-sky-shooting-stars';
    this._meteorMesh.visible = false;
    this._meteorMesh.frustumCulled = false;
    this._meteorMesh.renderOrder = -1;
    this.group.add(this._meteorMesh);
  }

  /**
   * Spawns a shooting star immediately, strictly bounded by MAX_SHOOTING_STARS (4).
   */
  triggerShootingStar() {
    if (this.daylight) return false;
    const reduced =
      this._reducedMotion ||
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced) {
      this._reducedMotion = true;
      if (this.getActiveShootingStarCount() >= 1) {
        return false;
      }
    }

    let slot = this._shootingStars.find((m) => !m.active);
    if (!slot) {
      // Recycle oldest active meteor so pool size never exceeds MAX_SHOOTING_STARS
      slot = this._shootingStars.reduce((oldest, curr) =>
        curr.age > oldest.age ? curr : oldest
      );
    }

    const startAz = Math.random() * 360.0;
    const startEl = 30.0 + Math.random() * 36.0; // 30°..66° upper sky
    const sweepDir = Math.random() < 0.5 ? -1 : 1;
    const deltaAz = sweepDir * (this._reducedMotion ? 16.0 : 24.0 + Math.random() * 20.0);
    const deltaEl = -(this._reducedMotion ? 8.0 : 12.0 + Math.random() * 11.0);

    const endAz = startAz + deltaAz;
    const endEl = Math.max(12.0, startEl + deltaEl);

    const [sx, sy, sz] = sphericalToWorld(startAz, startEl, SHOOTING_STAR_RADIUS);
    const [ex, ey, ez] = sphericalToWorld(endAz, endEl, SHOOTING_STAR_RADIUS);

    slot.active = true;
    slot.age = 0.0;
    slot.duration = this._reducedMotion
      ? 0.72
      : 0.85 + Math.random() * 0.50; // 0.85s..1.35s
    slot.startPos.set(sx, sy, sz);
    slot.endPos.set(ex, ey, ez);
    slot.width = this._reducedMotion ? 0.34 : 0.42 + Math.random() * 0.20;
    slot.brightness = this._reducedMotion ? 0.65 : 0.88 + Math.random() * 0.22;

    this._syncShootingStarGeometry();
    return true;
  }

  _syncShootingStarGeometry() {
    const posArr = this._meteorPosAttr.array;
    const alphaArr = this._meteorAlphaAttr.array;
    let activeCount = 0;

    for (let i = 0; i < MAX_SHOOTING_STARS; i++) {
      const m = this._shootingStars[i];
      const v0 = i * 4;

      if (!m.active) {
        alphaArr[v0] = 0;
        alphaArr[v0 + 1] = 0;
        alphaArr[v0 + 2] = 0;
        alphaArr[v0 + 3] = 0;
        continue;
      }

      activeCount++;
      const progress = THREE.MathUtils.clamp(m.age / m.duration, 0.0, 1.0);
      const headT = Math.min(1.0, progress * 1.15);
      const tailLen = 0.30;
      const tailT = Math.max(0.0, headT - tailLen);

      // Compute head & tail along sky arc (re-projected onto SHOOTING_STAR_RADIUS)
      this._tmpHead.lerpVectors(m.startPos, m.endPos, headT)
        .normalize()
        .multiplyScalar(SHOOTING_STAR_RADIUS);
      this._tmpTail.lerpVectors(m.startPos, m.endPos, tailT)
        .normalize()
        .multiplyScalar(SHOOTING_STAR_RADIUS);

      this._tmpTravel.subVectors(this._tmpHead, this._tmpTail);
      if (this._tmpTravel.lengthSq() < 1e-5) {
        this._tmpTravel.subVectors(m.endPos, m.startPos);
      }
      this._tmpTravel.normalize();

      // View direction from viewer at origin to meteor head -> billboard perpendicular axis
      this._tmpSide.crossVectors(this._tmpHead, this._tmpTravel);
      if (this._tmpSide.lengthSq() < 1e-6) {
        this._tmpSide.set(0, 1, 0);
      } else {
        this._tmpSide.normalize();
      }

      const halfW = m.width * 0.5;
      const fadeIn = smoothstep(0.0, 0.14, progress);
      const fadeOut = 1.0 - smoothstep(0.62, 1.0, progress);
      const alpha = fadeIn * fadeOut * m.brightness;

      // Tail left & right
      posArr[(v0 + 0) * 3]     = this._tmpTail.x - this._tmpSide.x * halfW * 0.35;
      posArr[(v0 + 0) * 3 + 1] = this._tmpTail.y - this._tmpSide.y * halfW * 0.35;
      posArr[(v0 + 0) * 3 + 2] = this._tmpTail.z - this._tmpSide.z * halfW * 0.35;

      posArr[(v0 + 1) * 3]     = this._tmpTail.x + this._tmpSide.x * halfW * 0.35;
      posArr[(v0 + 1) * 3 + 1] = this._tmpTail.y + this._tmpSide.y * halfW * 0.35;
      posArr[(v0 + 1) * 3 + 2] = this._tmpTail.z + this._tmpSide.z * halfW * 0.35;

      // Head left & right
      posArr[(v0 + 2) * 3]     = this._tmpHead.x - this._tmpSide.x * halfW;
      posArr[(v0 + 2) * 3 + 1] = this._tmpHead.y - this._tmpSide.y * halfW;
      posArr[(v0 + 2) * 3 + 2] = this._tmpHead.z - this._tmpSide.z * halfW;

      posArr[(v0 + 3) * 3]     = this._tmpHead.x + this._tmpSide.x * halfW;
      posArr[(v0 + 3) * 3 + 1] = this._tmpHead.y + this._tmpSide.y * halfW;
      posArr[(v0 + 3) * 3 + 2] = this._tmpHead.z + this._tmpSide.z * halfW;

      alphaArr[v0] = alpha;
      alphaArr[v0 + 1] = alpha;
      alphaArr[v0 + 2] = alpha;
      alphaArr[v0 + 3] = alpha;
    }

    this._meteorPosAttr.needsUpdate = true;
    this._meteorAlphaAttr.needsUpdate = true;
    this._meteorMesh.visible = activeCount > 0;
  }

  setWeather(weather, overcast) {
    const u = this._domeMaterial.uniforms;
    u.uClock.value = weather.clock;
    u.uOvercast.value = overcast;
    u.uFlash.value = weather.flash;
    u.uCurtain.value = weather.curtain;
  }

  setDaylight(day) {
    this.daylight = day;
    this._domeMaterial.uniforms.uDay.value = day;
    // Render the day dome after opaque terrain so covered pixels skip the clouds.
    this._domeMesh.renderOrder = day ? 10 : -10;
    this._starPoints.visible = !day;
    if (!day) return;
    for (const meteor of this._shootingStars) meteor.active = false;
    this._meteorMesh.visible = false;
    for (const figure of this._constellations) figure.reveal = 0;
    this._lineRevealAttr.array.fill(0);
    this._lineRevealAttr.needsUpdate = true;
    this._constellationLines.visible = false;
  }

  updateDaylight(elapsed, reducedMotion) {
    this._domeMaterial.uniforms.uCloudTime.value = reducedMotion ? 0 : elapsed;
  }

  update(dt, elapsed, uvUniforms = this.uvUniforms, reducedMotion = false) {
    // Clamp dt so returning from document.hidden never causes a shooting-star burst
    const clampedDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    this._reducedMotion = Boolean(reducedMotion);

    const uniforms = uvUniforms || this.uvUniforms;
    const uvActive = uniforms?.uUvActive?.value ?? 0.0;
    const uvOrigin = uniforms?.uUvOrigin?.value;
    const uvDir = uniforms?.uUvDir?.value;
    const cosOuter = uniforms?.uUvCosOuter?.value ?? Math.cos(THREE.MathUtils.degToRad(22));
    const cosInner = uniforms?.uUvCosInner?.value ?? Math.cos(THREE.MathUtils.degToRad(10));
    const isFullUv = cosOuter <= -0.99;

    // 1. Update constellation reveal states
    const revealArr = this._lineRevealAttr.array;
    let maxReveal = 0.0;
    let revealsDirty = false;

    for (const c of this._constellations) {
      let targetReveal = 0.0;

      if (uvActive > 0.02) {
        if (isFullUv) {
          targetReveal = uvActive;
        } else if (uvOrigin && uvDir) {
          // Check centroid and member stars against UV beam cone
          this._tmpDir.copy(c.center).add(this.group.position).sub(uvOrigin).normalize();
          let bestDot = this._tmpDir.dot(uvDir);

          for (let i = 0; i < c.starVectors.length; i++) {
            this._tmpVec.copy(c.starVectors[i]).add(this.group.position).sub(uvOrigin).normalize();
            const d = this._tmpVec.dot(uvDir);
            if (d > bestDot) bestDot = d;
          }

          targetReveal = uvActive * smoothstep(cosOuter, cosInner, bestDot);
        }
      }

      const prevReveal = c.reveal;
      let rate;
      if (targetReveal > prevReveal) {
        rate = 9.5; // crisp smooth emergence under UV
      } else if (uvActive < 0.05) {
        rate = 11.0; // crisp fade to < 0.05 within ~0.27s (<= 0.45s) when UV turns off
      } else {
        rate = 7.8; // smooth phosphor linger fade to < 0.05 within ~0.38s (<= 0.45s)
      }

      const lerpFactor = clampedDt > 0 ? 1 - Math.exp(-rate * clampedDt) : 1;
      let nextReveal = THREE.MathUtils.lerp(prevReveal, targetReveal, lerpFactor);
      if (targetReveal <= 0.001 && nextReveal < 0.004) {
        nextReveal = 0.0;
      } else if (targetReveal >= 0.999 && nextReveal > 0.996) {
        nextReveal = 1.0;
      }

      c.reveal = nextReveal;
      if (nextReveal > maxReveal) maxReveal = nextReveal;

      if (Math.abs(nextReveal - prevReveal) > 1e-5) {
        revealsDirty = true;
        const end = c.edgeVertexStart + c.edgeVertexCount;
        for (let vi = c.edgeVertexStart; vi < end; vi++) {
          revealArr[vi] = nextReveal;
        }
      }
    }

    if (revealsDirty) {
      this._lineRevealAttr.needsUpdate = true;
    }
    this._constellationLines.visible = maxReveal > 0.004;

    // 2. Update shooting stars & ambient spawn schedule
    if (!this._reducedMotion) {
      this._nextAutoSpawnTimer -= clampedDt;
      if (this._nextAutoSpawnTimer <= 0) {
        this._nextAutoSpawnTimer = 60.0 + Math.random() * 240.0;
        if (this.getActiveShootingStarCount() < MAX_SHOOTING_STARS) {
          this.triggerShootingStar();
        }
      }
    }

    let anyActive = false;
    for (let i = 0; i < MAX_SHOOTING_STARS; i++) {
      const m = this._shootingStars[i];
      if (!m.active) continue;
      m.age += clampedDt;
      if (m.age >= m.duration) {
        m.active = false;
      } else {
        anyActive = true;
      }
    }

    if (anyActive || this._meteorMesh.visible) {
      this._syncShootingStarGeometry();
    }
  }

  get constellations() {
    return this._constellations;
  }

  getConstellationRevealStates() {
    const out = {};
    for (const c of this._constellations) {
      out[c.id] = Number(c.reveal.toFixed(4));
    }
    return out;
  }

  getActiveShootingStarCount() {
    let count = 0;
    for (let i = 0; i < MAX_SHOOTING_STARS; i++) {
      if (this._shootingStars[i].active) count++;
    }
    return count;
  }

  getStarCoordinates(constellationId) {
    const coords = this._constellationCoords.get(constellationId);
    if (!coords) return [];
    return coords.map((p) => [p[0], p[1], p[2]]);
  }

  getConstellationCenter(constellationId) {
    const center = this._constellationCenters.get(constellationId);
    return center ? center.clone().add(this.group.position) : null;
  }

  dispose() {
    if (this.scene && this.group.parent === this.scene) {
      this.scene.remove(this.group);
    }

    this._domeGeometry.dispose();
    this._domeMaterial.dispose();
    this._starGeometry.dispose();
    this._starMaterial.dispose();
    this._lineGeometry.dispose();
    this._lineMaterial.dispose();
    this._meteorGeometry.dispose();
    this._meteorMaterial.dispose();
  }
}
