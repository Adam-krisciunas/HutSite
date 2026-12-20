import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so procedural textures look consistent
 * across reloads and across desktop/mobile/headless environments.
 */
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

function makeCanvas(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      return { canvas, ctx, isDom: true };
    }
  }
  return { canvas: null, ctx: null, isDom: false };
}

function finalizeTexture(canvasObj, options = {}) {
  const {
    repeatX = 1,
    repeatY = 1,
    colorSpace = THREE.SRGBColorSpace,
    wrap = THREE.ClampToEdgeWrapping,
    fallbackColor = [128, 128, 128, 255],
    flipY = true,
  } = options;

  let tex;
  if (canvasObj.isDom && canvasObj.canvas) {
    tex = new THREE.CanvasTexture(canvasObj.canvas);
    tex.flipY = flipY;
  } else {
    const data = new Uint8Array(fallbackColor);
    tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
  }

  tex.colorSpace = colorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Forest floor: damp mossy loam, pine needles, small pebbles, organic humus.
 */
function buildGroundTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = createRng(104729);

  if (col.isDom && bump.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;

    // Base rich dark pine-forest loam
    ctx.fillStyle = '#585039';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#606060';
    bctx.fillRect(0, 0, size, size);

    // Broad organic moss and dirt mottling (tiled across edges)
    for (let i = 0; i < 160; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 18 + rng() * 68;
      const isMoss = rng() > 0.42;
      const hue = isMoss ? 95 + rng() * 34 : 26 + rng() * 18;
      const sat = isMoss ? 22 + rng() * 18 : 16 + rng() * 14;
      const lit = isMoss ? 19 + rng() * 13 : 17 + rng() * 10;

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const cx = x + ox * size;
          const cy = y + oy * size;
          if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
          const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
          grad.addColorStop(0, `hsla(${hue}, ${sat}%, ${lit}%, 0.42)`);
          grad.addColorStop(1, `hsla(${hue}, ${sat}%, ${lit}%, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();

          const bVal = isMoss ? 155 : 90;
          const bGrad = bctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
          bGrad.addColorStop(0, `rgba(${bVal}, ${bVal}, ${bVal}, 0.25)`);
          bGrad.addColorStop(1, `rgba(${bVal}, ${bVal}, ${bVal}, 0)`);
          bctx.fillStyle = bGrad;
          bctx.beginPath();
          bctx.arc(cx, cy, r, 0, Math.PI * 2);
          bctx.fill();
        }
      }
    }

    // Scattered fallen pine needles
    ctx.lineCap = 'round';
    bctx.lineCap = 'round';
    for (let i = 0; i < 950; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 5 + rng() * 13;
      const ang = rng() * Math.PI * 2;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const dry = rng() > 0.35;
      ctx.strokeStyle = dry
        ? `rgba(${78 + Math.floor(rng() * 38)}, ${54 + Math.floor(rng() * 24)}, ${32 + Math.floor(rng() * 16)}, ${0.32 + rng() * 0.35})`
        : `rgba(${42 + Math.floor(rng() * 25)}, ${66 + Math.floor(rng() * 28)}, ${34 + Math.floor(rng() * 16)}, ${0.28 + rng() * 0.3})`;
      ctx.lineWidth = 0.8 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();

      bctx.strokeStyle = `rgba(195, 195, 195, ${0.25 + rng() * 0.3})`;
      bctx.lineWidth = 1.0;
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.lineTo(x + dx, y + dy);
      bctx.stroke();
    }

    // Small humus grit & forest pebbles
    for (let i = 0; i < 260; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 1.0 + rng() * 2.8;
      const tone = 38 + Math.floor(rng() * 44);
      ctx.fillStyle = `rgba(${tone + 6}, ${tone + 4}, ${tone}, 0.5)`;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = 'rgba(220, 220, 220, 0.45)';
      bctx.beginPath();
      bctx.arc(x, y, rad, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  return {
    groundMap: finalizeTexture(col, {
      repeatX: 10,
      repeatY: 10,
      wrap: THREE.RepeatWrapping,
      fallbackColor: [30, 38, 28, 255],
    }),
    groundBump: finalizeTexture(bump, {
      repeatX: 10,
      repeatY: 10,
      wrap: THREE.RepeatWrapping,
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
  };
}

/**
 * Cedar bark: longitudinal fibrous ridges, deep crevices, occasional mossy streaks.
 */
function buildBarkTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = createRng(203941);

  if (col.isDom && bump.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;

    ctx.fillStyle = '#33241a';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#555555';
    bctx.fillRect(0, 0, size, size);

    // Longitudinal cedar bark fibers & fissures
    for (let i = 0; i < 240; i++) {
      const x = rng() * size;
      const w = 2 + rng() * 11;
      const isDark = rng() < 0.36;
      const r = isDark ? 24 + Math.floor(rng() * 18) : 58 + Math.floor(rng() * 34);
      const g = isDark ? 16 + Math.floor(rng() * 12) : 39 + Math.floor(rng() * 24);
      const b = isDark ? 12 + Math.floor(rng() * 10) : 26 + Math.floor(rng() * 16);

      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.45 + rng() * 0.42})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      let cx = x;
      for (let y = 0; y <= size; y += 32) {
        cx += (rng() - 0.5) * 6;
        ctx.lineTo(cx, y);
      }
      ctx.stroke();

      const bv = isDark ? 35 : 185 + Math.floor(rng() * 55);
      bctx.strokeStyle = `rgba(${bv}, ${bv}, ${bv}, 0.55)`;
      bctx.lineWidth = w * 0.85;
      bctx.beginPath();
      bctx.moveTo(x, 0);
      cx = x;
      for (let y = 0; y <= size; y += 32) {
        cx += (rng() - 0.5) * 6;
        bctx.lineTo(cx, y);
      }
      bctx.stroke();
    }

    // Subtle moss flecks nestled in bark grooves
    for (let i = 0; i < 42; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rx = 5 + rng() * 14;
      const ry = 12 + rng() * 32;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry));
      grad.addColorStop(0, 'rgba(54, 78, 42, 0.42)');
      grad.addColorStop(1, 'rgba(54, 78, 42, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    barkMap: finalizeTexture(col, {
      wrap: THREE.RepeatWrapping,
      fallbackColor: [56, 38, 26, 255],
    }),
    barkBump: finalizeTexture(bump, {
      wrap: THREE.RepeatWrapping,
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
  };
}

/**
 * Cut cedar wood grain (stump top & log ends): concentric growth rings & radial checks.
 */
function buildWoodRingTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = createRng(331817);

  if (col.isDom && bump.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;
    const cx = size * 0.5;
    const cy = size * 0.5;

    const baseGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, size * 0.5);
    baseGrad.addColorStop(0, '#6a462a');
    baseGrad.addColorStop(0.55, '#8a623f');
    baseGrad.addColorStop(0.86, '#a47d54');
    baseGrad.addColorStop(0.94, '#473020');
    baseGrad.addColorStop(1, '#2d1e14');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#909090';
    bctx.fillRect(0, 0, size, size);

    // Concentric wavy growth rings
    for (let r = 10; r < size * 0.46; r += 6 + rng() * 5) {
      ctx.strokeStyle = `rgba(54, 33, 19, ${0.26 + rng() * 0.28})`;
      ctx.lineWidth = 1.2 + rng() * 1.8;
      ctx.beginPath();
      bctx.strokeStyle = `rgba(170, 170, 170, ${0.28 + rng() * 0.22})`;
      bctx.lineWidth = 1.5;
      bctx.beginPath();

      const phase = rng() * Math.PI * 2;
      const amp = 1.5 + rng() * 3.5;
      for (let a = 0; a <= Math.PI * 2 + 0.08; a += 0.1) {
        const rr = r + Math.sin(a * 4 + phase) * amp + Math.cos(a * 7 - phase) * (amp * 0.5);
        const px = cx + Math.cos(a) * rr;
        const py = cy + Math.sin(a) * rr;
        if (a === 0) {
          ctx.moveTo(px, py);
          bctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
          bctx.lineTo(px, py);
        }
      }
      ctx.closePath();
      ctx.stroke();
      bctx.closePath();
      bctx.stroke();
    }

    // Radial seasoning cracks
    for (let i = 0; i < 8; i++) {
      const ang = rng() * Math.PI * 2;
      const startR = 6 + rng() * 40;
      const endR = startR + 60 + rng() * 145;
      ctx.strokeStyle = 'rgba(28, 17, 10, 0.72)';
      ctx.lineWidth = 1.5 + rng() * 2.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * startR, cy + Math.sin(ang) * startR);
      ctx.lineTo(cx + Math.cos(ang + 0.03) * endR, cy + Math.sin(ang + 0.03) * endR);
      ctx.stroke();

      bctx.strokeStyle = 'rgba(25, 25, 25, 0.85)';
      bctx.lineWidth = 2.4;
      bctx.beginPath();
      bctx.moveTo(cx + Math.cos(ang) * startR, cy + Math.sin(ang) * startR);
      bctx.lineTo(cx + Math.cos(ang + 0.03) * endR, cy + Math.sin(ang + 0.03) * endR);
      bctx.stroke();
    }
  }

  return {
    woodRingMap: finalizeTexture(col, { fallbackColor: [132, 92, 58, 255] }),
    woodRingBump: finalizeTexture(bump, {
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
  };
}

/**
 * Weathered canvas tent cloth: warm olive-khaki heavy duck weave with seam lines.
 */
function buildCanvasTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = createRng(418273);

  if (col.isDom && bump.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;

    ctx.fillStyle = '#af925f';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Soft weathering blotches
    for (let i = 0; i < 65; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 30 + rng() * 90;
      const dark = rng() > 0.5;
      const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
      grad.addColorStop(0, dark ? 'rgba(34, 34, 24, 0.22)' : 'rgba(138, 128, 98, 0.16)');
      grad.addColorStop(1, 'rgba(60, 56, 44, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Woven linen threads (horizontal & vertical)
    for (let y = 0; y < size; y += 3) {
      const alpha = 0.06 + rng() * 0.07;
      ctx.fillStyle = y % 6 === 0 ? `rgba(255, 244, 214, ${alpha})` : `rgba(24, 22, 16, ${alpha})`;
      ctx.fillRect(0, y, size, 1.4);
      bctx.fillStyle = y % 6 === 0 ? 'rgba(175, 175, 175, 0.25)' : 'rgba(95, 95, 95, 0.25)';
      bctx.fillRect(0, y, size, 1.4);
    }
    for (let x = 0; x < size; x += 3) {
      const alpha = 0.06 + rng() * 0.07;
      ctx.fillStyle = x % 6 === 0 ? `rgba(255, 244, 214, ${alpha})` : `rgba(24, 22, 16, ${alpha})`;
      ctx.fillRect(x, 0, 1.4, size);
      bctx.fillStyle = x % 6 === 0 ? 'rgba(175, 175, 175, 0.25)' : 'rgba(95, 95, 95, 0.25)';
      bctx.fillRect(x, 0, 1.4, size);
    }

    // Reinforced panel stitch seams
    for (const sx of [128, 384]) {
      ctx.strokeStyle = 'rgba(32, 29, 21, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, size);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(182, 168, 134, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(sx + 5, 0);
      ctx.lineTo(sx + 5, size);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  return {
    canvasMap: finalizeTexture(col, {
      repeatX: 2,
      repeatY: 2,
      wrap: THREE.RepeatWrapping,
      fallbackColor: [92, 88, 68, 255],
    }),
    canvasBump: finalizeTexture(bump, {
      repeatX: 2,
      repeatY: 2,
      wrap: THREE.RepeatWrapping,
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
  };
}

/**
 * Stitched dark-brown oiled leather (journal cover, dice tray, pouch accents).
 */
function buildLeatherTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = createRng(529103);

  if (col.isDom && bump.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;

    // Warm burnished saddle-brown base
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 24, size * 0.5, size * 0.5, size * 0.7);
    grad.addColorStop(0, '#5a3621');
    grad.addColorStop(0.7, '#422516');
    grad.addColorStop(1, '#2b170d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#7c7c7c';
    bctx.fillRect(0, 0, size, size);

    // Fine pebbled leather grain
    for (let i = 0; i < 3200; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 1.0 + rng() * 2.4;
      const light = rng() > 0.5;
      ctx.fillStyle = light ? 'rgba(122, 78, 46, 0.16)' : 'rgba(24, 12, 6, 0.2)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      const bv = light ? 168 : 88;
      bctx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.32)`;
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }

    // Subtle wear creases
    for (let i = 0; i < 24; i++) {
      const x = rng() * size;
      const y = rng() * size;
      ctx.strokeStyle = 'rgba(28, 14, 8, 0.25)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rng() - 0.5) * 90, y + (rng() - 0.5) * 90, x + (rng() - 0.5) * 140, y + (rng() - 0.5) * 140);
      ctx.stroke();
    }

    // Perimeter waxed-linen saddle stitch border
    const pad = 22;
    ctx.strokeStyle = '#c8a574';
    ctx.lineWidth = 3.2;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
    ctx.setLineDash([]);

    bctx.strokeStyle = '#e8e8e8';
    bctx.lineWidth = 3.8;
    bctx.setLineDash([12, 8]);
    bctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
    bctx.setLineDash([]);

    // Debossed subtle center border tooling
    ctx.strokeStyle = 'rgba(24, 12, 6, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(pad + 14, pad + 14, size - (pad + 14) * 2, size - (pad + 14) * 2);
  }

  return {
    leatherMap: finalizeTexture(col, { fallbackColor: [74, 42, 24, 255] }),
    leatherBump: finalizeTexture(bump, {
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
  };
}

/**
 * Aged cream parchment journal pages.
 */
function buildParchmentTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = createRng(613421);

  if (col.isDom && bump.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;

    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 40, size * 0.5, size * 0.5, size * 0.72);
    grad.addColorStop(0, '#dfd2b5');
    grad.addColorStop(0.75, '#cdb992');
    grad.addColorStop(1, '#ae946a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 600; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 1 + rng() * 3.5;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(130, 98, 62, 0.08)' : 'rgba(255, 248, 232, 0.09)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle field-journal ruled lines
    ctx.strokeStyle = 'rgba(92, 74, 54, 0.22)';
    ctx.lineWidth = 1.2;
    for (let y = 44; y < size - 32; y += 22) {
      ctx.beginPath();
      ctx.moveTo(32, y);
      ctx.lineTo(size - 32, y);
      ctx.stroke();
    }
  }

  return {
    parchmentMap: finalizeTexture(col, { fallbackColor: [214, 198, 165, 255] }),
    parchmentBump: finalizeTexture(bump, {
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
  };
}

/**
 * Topographical contour parchment map + subtle crease bump + matching UV-ink secret trail overlay.
 */
function buildTopoMapTextures() {
  const w = 1024;
  const h = 768;
  const col = makeCanvas(w, h);
  const bump = makeCanvas(w, h);
  const uv = makeCanvas(w, h);
  const rng = createRng(742087);

  if (col.isDom && bump.isDom && uv.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;
    const uctx = uv.ctx;

    // Warm weathered parchment base
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 80, w * 0.5, h * 0.5, w * 0.65);
    grad.addColorStop(0, '#e3d5b4');
    grad.addColorStop(0.72, '#cdb991');
    grad.addColorStop(1, '#a98f64');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, w, h);

    // Organic paper grain speckles
    for (let i = 0; i < 1200; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 1 + rng() * 3.2;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(112, 84, 52, 0.08)' : 'rgba(255, 248, 228, 0.1)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle UTM / coordinate grid
    ctx.strokeStyle = 'rgba(72, 62, 46, 0.16)';
    ctx.lineWidth = 1;
    for (let x = 64; x < w; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, 32);
      ctx.lineTo(x, h - 32);
      ctx.stroke();
    }
    for (let y = 64; y < h; y += 96) {
      ctx.beginPath();
      ctx.moveTo(32, y);
      ctx.lineTo(w - 32, y);
      ctx.stroke();
    }

    // Concentric organic elevation contours around 3 ridge peaks
    const peaks = [
      { x: 270, y: 265, rx: 1.25, ry: 0.92, rings: 9, label: '1680m' },
      { x: 690, y: 240, rx: 1.1, ry: 1.05, rings: 10, label: '1845m' },
      { x: 520, y: 540, rx: 1.4, ry: 0.85, rings: 7, label: '1420m' },
    ];
    for (const p of peaks) {
      for (let i = 1; i <= p.rings; i++) {
        const radius = i * 26;
        const isIndex = i % 3 === 0;
        ctx.strokeStyle = isIndex ? 'rgba(96, 66, 38, 0.56)' : 'rgba(118, 86, 52, 0.34)';
        ctx.lineWidth = isIndex ? 2.1 : 1.1;
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.12; a += 0.12) {
          const wobble =
            Math.sin(a * 3 + i * 0.45 + p.x * 0.01) * (6 + i * 1.4) +
            Math.cos(a * 5 - i * 0.3) * (3.5 + i * 0.6);
          const px = p.x + Math.cos(a) * (radius * p.rx + wobble);
          const py = p.y + Math.sin(a) * (radius * p.ry + wobble * 0.75);
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // Peak triangle & elevation text
      ctx.fillStyle = '#4a321e';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 7);
      ctx.lineTo(p.x - 6, p.y + 5);
      ctx.lineTo(p.x + 6, p.y + 5);
      ctx.closePath();
      ctx.fill();

      ctx.font = '600 16px Georgia, serif';
      ctx.fillStyle = 'rgba(66, 44, 24, 0.85)';
      ctx.fillText(p.label, p.x + 12, p.y + 5);
    }

    // Winding mountain creek / river
    ctx.strokeStyle = 'rgba(62, 102, 122, 0.78)';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(76, 670);
    ctx.bezierCurveTo(220, 560, 355, 450, 465, 380);
    ctx.bezierCurveTo(560, 320, 680, 445, 956, 372);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(138, 178, 194, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Dashed hiking trail across the saddle
    ctx.strokeStyle = 'rgba(140, 52, 34, 0.78)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 9]);
    ctx.beginPath();
    ctx.moveTo(118, 520);
    ctx.quadraticCurveTo(300, 370, 495, 355);
    ctx.quadraticCurveTo(640, 340, 825, 190);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ornate Compass Rose (lower-right)
    const rx = 865;
    const ry = 615;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.strokeStyle = 'rgba(54, 38, 22, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      const len = i % 2 === 0 ? 52 : 34;
      ctx.fillStyle = i === 0 ? '#7a2d1e' : '#3a291a';
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c8b288';
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(-7, 0);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillStyle = '#3a2415';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -64);
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText('S', 0, 74);
    ctx.fillText('E', 70, 5);
    ctx.fillText('W', -70, 5);
    ctx.restore();

    // Map border & title cartouche
    ctx.strokeStyle = 'rgba(58, 40, 22, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(32, 32, w - 64, h - 64);

    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillStyle = '#3c2817';
    ctx.fillText('CASCADE BASIN — SECTOR IV', 54, 72);
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillStyle = 'rgba(66, 46, 28, 0.8)';
    ctx.fillText('Scale 1 : 24,000 · Magnetic Declination 14° E', 54, 96);

    // Fold creases (both color shading and bump height!)
    for (const fx of [w * 0.33, w * 0.67]) {
      const fGrad = ctx.createLinearGradient(fx - 12, 0, fx + 12, 0);
      fGrad.addColorStop(0, 'rgba(40, 26, 12, 0)');
      fGrad.addColorStop(0.5, 'rgba(40, 26, 12, 0.24)');
      fGrad.addColorStop(1, 'rgba(255, 246, 224, 0.14)');
      ctx.fillStyle = fGrad;
      ctx.fillRect(fx - 12, 0, 24, h);

      bctx.strokeStyle = '#d4d4d4';
      bctx.lineWidth = 6;
      bctx.beginPath();
      bctx.moveTo(fx, 0);
      bctx.lineTo(fx, h);
      bctx.stroke();
    }
    const hGrad = ctx.createLinearGradient(0, h * 0.5 - 10, 0, h * 0.5 + 10);
    hGrad.addColorStop(0, 'rgba(40, 26, 12, 0)');
    hGrad.addColorStop(0.5, 'rgba(40, 26, 12, 0.2)');
    hGrad.addColorStop(1, 'rgba(255, 246, 224, 0.12)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, h * 0.5 - 10, w, 20);

    // UV-ink secret trail overlay (transparent background, luminescent cyan-violet markings)
    uctx.clearRect(0, 0, w, h);
    uctx.strokeStyle = 'rgba(130, 240, 255, 0.95)';
    uctx.shadowColor = 'rgba(154, 110, 255, 0.9)';
    uctx.shadowBlur = 10;
    uctx.lineWidth = 4;
    uctx.setLineDash([14, 10]);
    uctx.beginPath();
    uctx.moveTo(270, 265);
    uctx.quadraticCurveTo(465, 165, 690, 240);
    uctx.quadraticCurveTo(750, 415, 520, 540);
    uctx.quadraticCurveTo(330, 505, 270, 265);
    uctx.stroke();
    uctx.setLineDash([]);

    // UV waypoint rings & coordinates
    const uvWaypoints = [
      { x: 270, y: 265, tag: '348° · NORTH PINES' },
      { x: 690, y: 240, tag: '022° · CEDAR RIDGE' },
      { x: 520, y: 540, tag: 'BASE CAMP · 000' },
    ];
    for (const wp of uvWaypoints) {
      uctx.strokeStyle = 'rgba(178, 140, 255, 0.95)';
      uctx.lineWidth = 3;
      uctx.beginPath();
      uctx.arc(wp.x, wp.y, 24, 0, Math.PI * 2);
      uctx.stroke();
      uctx.beginPath();
      uctx.arc(wp.x, wp.y, 12, 0, Math.PI * 2);
      uctx.stroke();

      uctx.fillStyle = 'rgba(176, 248, 255, 0.96)';
      uctx.font = 'bold 18px monospace';
      uctx.fillText(wp.tag, wp.x + 30, wp.y - 10);
    }
  }

  return {
    topoMap: finalizeTexture(col, { fallbackColor: [218, 200, 166, 255] }),
    topoBump: finalizeTexture(bump, {
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
    uvMapInk: finalizeTexture(uv, { fallbackColor: [140, 230, 255, 0] }),
  };
}

/**
 * UV-ink trail rune / wayfarer compass mark for tent flank & journal cover.
 */
function buildUvMarkTexture() {
  const size = 512;
  const c = makeCanvas(size, size);
  if (c.isDom) {
    const ctx = c.ctx;
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;

    ctx.strokeStyle = 'rgba(148, 236, 255, 0.95)';
    ctx.shadowColor = 'rgba(146, 98, 255, 0.9)';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4;

    // Outer circle + dashed arc
    ctx.beginPath();
    ctx.arc(cx, cy, 148, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, 178, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Four-point wayfarer diamond
    ctx.beginPath();
    ctx.moveTo(cx, cy - 132);
    ctx.lineTo(cx + 38, cy - 38);
    ctx.lineTo(cx + 132, cy);
    ctx.lineTo(cx + 38, cy + 38);
    ctx.lineTo(cx, cy + 132);
    ctx.lineTo(cx - 38, cy + 38);
    ctx.lineTo(cx - 132, cy);
    ctx.lineTo(cx - 38, cy - 38);
    ctx.closePath();
    ctx.stroke();

    // Inner star dots
    ctx.fillStyle = 'rgba(205, 250, 255, 1)';
    for (const [dx, dy] of [
      [0, -132],
      [132, 0],
      [0, 132],
      [-132, 0],
      [0, 0],
    ]) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finalizeTexture(c, { fallbackColor: [148, 236, 255, 0] });
}

/**
 * River stone / mossy granite boulder texture.
 */
function buildStoneTextures() {
  const size = 512;
  const col = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rng = createRng(824911);

  if (col.isDom && bump.isDom) {
    const ctx = col.ctx;
    const bctx = bump.ctx;

    ctx.fillStyle = '#484d4b';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#7e7e7e';
    bctx.fillRect(0, 0, size, size);

    // Broad mineral patches
    for (let i = 0; i < 140; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 16 + rng() * 58;
      const tone = 44 + Math.floor(rng() * 58);
      const lichen = rng() < 0.14;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(
        0,
        lichen
          ? `rgba(${58 + Math.floor(rng() * 24)}, ${78 + Math.floor(rng() * 24)}, ${52 + Math.floor(rng() * 18)}, 0.42)`
          : `rgba(${tone}, ${tone + 3}, ${tone + 4}, 0.44)`
      );
      grad.addColorStop(1, 'rgba(72, 77, 75, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      const bv = 70 + Math.floor(rng() * 125);
      const bGrad = bctx.createRadialGradient(x, y, 2, x, y, r);
      bGrad.addColorStop(0, `rgba(${bv}, ${bv}, ${bv}, 0.35)`);
      bGrad.addColorStop(1, 'rgba(126, 126, 126, 0)');
      bctx.fillStyle = bGrad;
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }

    // Fine basalt speckles & micro-pits
    for (let i = 0; i < 1800; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 0.8 + rng() * 2.2;
      const bright = rng() > 0.55;
      ctx.fillStyle = bright ? 'rgba(164, 170, 166, 0.2)' : 'rgba(20, 22, 24, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = bright ? 'rgba(215, 215, 215, 0.3)' : 'rgba(35, 35, 35, 0.35)';
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  return {
    stoneMap: finalizeTexture(col, {
      wrap: THREE.RepeatWrapping,
      fallbackColor: [74, 78, 76, 255],
    }),
    stoneBump: finalizeTexture(bump, {
      wrap: THREE.RepeatWrapping,
      colorSpace: THREE.NoColorSpace,
      fallbackColor: [128, 128, 128, 255],
    }),
  };
}

/**
 * Radial soft-glow sprite for fire embers, drifting motes, lantern halo, and campfire core.
 */
function buildGlowSprite() {
  const size = 128;
  const c = makeCanvas(size, size);
  if (c.isDom) {
    const ctx = c.ctx;
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 246, 218, 0.85)');
    grad.addColorStop(0.55, 'rgba(255, 198, 120, 0.28)');
    grad.addColorStop(1.0, 'rgba(255, 140, 60, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return finalizeTexture(c, { fallbackColor: [255, 240, 200, 255] });
}

/**
 * Vintage brass pocket compass dial texture.
 */
function buildCompassDialTexture() {
  const size = 256;
  const c = makeCanvas(size, size);
  if (c.isDom) {
    const ctx = c.ctx;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.46;

    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
    grad.addColorStop(0, '#f2e8cf');
    grad.addColorStop(0.85, '#d8c59e');
    grad.addColorStop(1, '#9c8359');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Degree ticks
    ctx.strokeStyle = '#2c2115';
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 9 === 0;
      const inner = major ? r * 0.72 : i % 3 === 0 ? r * 0.8 : r * 0.86;
      ctx.lineWidth = major ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * (r * 0.94), cy + Math.sin(a) * (r * 0.94));
      ctx.stroke();
    }

    // Cardinal letters
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8b2419';
    ctx.fillText('N', cx, cy - r * 0.54);
    ctx.fillStyle = '#2c2115';
    ctx.fillText('S', cx, cy + r * 0.56);
    ctx.fillText('E', cx + r * 0.55, cy);
    ctx.fillText('W', cx - r * 0.55, cy);

    // Compass needle (red north, dark south)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.28);
    ctx.fillStyle = '#b42b1c';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.62);
    ctx.lineTo(8, 0);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#2a241f';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.62);
    ctx.lineTo(8, 0);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d4aa54';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return finalizeTexture(c, { fallbackColor: [230, 215, 180, 255] });
}

/**
 * Draw a single crisp D20 triangular face (1..20) onto a 2D context inside (x0, y0, cellW, cellH).
 * Deep dark emerald-obsidian stone face with brushed gold/ivory digits and 6/9 disambiguation dot.
 */
function drawD20Cell(ctx, bctx, num, x0, y0, cellW, cellH, rng) {
  const cx = x0 + cellW * 0.5;
  const cy = y0 + cellH * 0.54;
  const radius = Math.min(cellW, cellH) * 0.44;

  // Deep emerald-obsidian facet background
  const bg = ctx.createRadialGradient(cx, cy - radius * 0.12, 4, cx, cy, Math.max(cellW, cellH) * 0.65);
  bg.addColorStop(0, '#133229');
  bg.addColorStop(0.58, '#0b1e1a');
  bg.addColorStop(1, '#06110f');
  ctx.fillStyle = bg;
  ctx.fillRect(x0, y0, cellW, cellH);

  // Subtle emerald mineral flecks inside the resin/stone
  for (let i = 0; i < 22; i++) {
    const fx = x0 + rng() * cellW;
    const fy = y0 + rng() * cellH;
    const fr = 1.5 + rng() * 6;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(34, 98, 78, 0.22)' : 'rgba(184, 152, 76, 0.08)';
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Equilateral triangle vertices matching UV layout in props.js:
  // top: (0.5, 0.90), bottom-left: (0.10, 0.21), bottom-right: (0.90, 0.21) in UV (flipY=true => canvas y = 1 - v)
  const topX = x0 + cellW * 0.5;
  const topY = y0 + cellH * 0.1;
  const blX = x0 + cellW * 0.1;
  const blY = y0 + cellH * 0.79;
  const brX = x0 + cellW * 0.9;
  const brY = y0 + cellH * 0.79;

  // Subtle metallic bevel edge around the triangle
  ctx.strokeStyle = num === 20 ? 'rgba(244, 206, 114, 0.75)' : 'rgba(182, 154, 92, 0.42)';
  ctx.lineWidth = Math.max(2, cellW * 0.02);
  ctx.beginPath();
  ctx.moveTo(topX, topY);
  ctx.lineTo(blX, blY);
  ctx.lineTo(brX, brY);
  ctx.closePath();
  ctx.stroke();

  // Centroid of the equilateral triangle
  const tx = (topX + blX + brX) / 3;
  const ty = (topY + blY + brY) / 3 + cellH * 0.025;

  // High-contrast gold/ivory numeral
  const label = String(num);
  const fontSize = Math.round(cellW * (label.length > 1 ? 0.31 : 0.36));
  ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Dark engraved outline for crisp readability at any angle
  ctx.lineWidth = Math.max(2, cellW * 0.025);
  ctx.strokeStyle = 'rgba(4, 10, 8, 0.9)';
  ctx.strokeText(label, tx, ty);

  ctx.fillStyle = num === 20 ? '#ffe59c' : '#f1ddb0';
  ctx.fillText(label, tx, ty);

  // Underline / dot beneath 6 and 9 so they are never ambiguous
  if (num === 6 || num === 9) {
    const uy = ty + fontSize * 0.52;
    const uw = fontSize * 0.36;
    ctx.strokeStyle = '#f1ddb0';
    ctx.lineWidth = Math.max(2, cellW * 0.024);
    ctx.beginPath();
    ctx.moveTo(tx - uw, uy);
    ctx.lineTo(tx + uw, uy);
    ctx.stroke();
  }

  // Engraved bump map (darker numeral groove inside smooth polished stone face)
  if (bctx) {
    bctx.fillStyle = '#c0c0c0';
    bctx.fillRect(x0, y0, cellW, cellH);
    bctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillStyle = '#2a2a2a';
    bctx.fillText(label, tx, ty);
  }
}

/**
 * Builds the 5x4 D20 atlas texture (single draw call for all 20 faces) plus
 * individual numbered face textures (1..20) for direct inspection or UI reuse.
 */
function buildD20Textures() {
  const cols = 5;
  const rows = 4;
  const cellW = 204;
  const cellH = 204;
  const atlasW = cols * cellW;
  const atlasH = rows * cellH;

  const atlasCol = makeCanvas(atlasW, atlasH);
  const atlasBump = makeCanvas(atlasW, atlasH);
  const rng = createRng(991733);

  const d20FaceTextures = [];

  for (let num = 1; num <= 20; num++) {
    const idx = num - 1;
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    if (atlasCol.isDom && atlasBump.isDom) {
      drawD20Cell(atlasCol.ctx, atlasBump.ctx, num, c * cellW, r * cellH, cellW, cellH, rng);
    }
  }

  const d20AtlasMap = finalizeTexture(atlasCol, { fallbackColor: [16, 42, 34, 255] });
  const d20AtlasBump = finalizeTexture(atlasBump, {
    colorSpace: THREE.NoColorSpace,
    fallbackColor: [180, 180, 180, 255],
  });

  return {
    d20AtlasMap,
    d20AtlasBump,
    d20AtlasLayout: { cols, rows },
    d20FaceTextures,
  };
}

/**
 * Generates all procedural PBR canvas textures used across the 3D campfire clearing.
 * Returns texture handles plus a `dispose()` method for clean GPU resource teardown.
 */
// A single cutout per species serves the whole forest. The taper and
// attachment points are in texture space, so the same spray can bend in 3D.
function buildFoliageTexture(fern) {
  const surface = makeCanvas(512, 512);
  const { ctx } = surface;
  if (!ctx) return finalizeTexture(surface);
  const rng = createRng(fern ? 271 : 357);
  function line(x, y, u, v, width, color) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  const count = fern ? 24 : 29;
  line(256, 512, 256, 14, fern ? 10 : 14, fern ? '#8d9a47' : '#594831');
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.4 * rng()) / count;
      const y = 487 - 451 * t;
      const length = Math.sin(Math.PI * (0.21 + 0.79 * t)) ** 0.79;
      const dx = side * length * (fern ? 227 : 124 + 95 * rng());
      const dy = -length * (fern ? 49 : 77 + rng() * 91);
      if (fern) {
        ctx.beginPath();
        ctx.moveTo(256, y);
        ctx.quadraticCurveTo(256 + dx * 0.54, y - 10, 256 + dx, y + dy);
        ctx.quadraticCurveTo(256 + dx * 0.52, y - 35, 256, y - 10);
        ctx.fillStyle = i % 3 ? '#9ec764' : '#76ab56';
        ctx.fill();
        line(256, y - 6, 256 + dx * 0.84, y + dy * 0.83, 1.6, '#c4d67a');
      } else {
        line(256, y, 256 + dx, y + dy, 5, '#54684c');
        for (let j = 0; j < 19; j++) {
          const s = j / 19;
          const x0 = 256 + dx * s, y0 = y + dy * s;
          const dir = Math.atan2(dy, dx) + (j % 2 ? 1 : -1) * (0.41 + rng() * 0.64);
          const reach = (1 - s * 0.66) * (29 + 41 * rng()) * length;
          const ox = Math.cos(dir) * reach, oy = Math.sin(dir) * reach;
          const ink = ['#365843', '#568064', '#739170', '#44654f'][Math.floor(rng() * 4)];
          line(x0, y0, x0 + ox, y0 + oy, 6, ink);
          for (let n = 0; n < 9; n++) {
            const px = x0 + ox * n / 9, py = y0 + oy * n / 9;
            const a = dir + (n % 2 ? 0.74 : -0.74);
            line(px, py, px + 15 * Math.cos(a), py + 15 * Math.sin(a), 3, ink);
          }
        }
      }
    }
  }
  return finalizeTexture(surface);
}

// A small, deterministic nap and a single running stitch around the octagonal insert.
function buildTrayFelt() {
  const surface = makeCanvas(384, 384);
  if (surface.isDom) {
    const { ctx } = surface;
    const rng = createRng(2417);
    const fibers = ctx.createImageData(384, 384);
    for (let i = 0; i < fibers.data.length; i += 4) {
      const light = (rng() + rng() - 1) * 19;
      fibers.data[i] = 30 + light;
      fibers.data[i + 1] = 67 + light;
      fibers.data[i + 2] = 57 + light;
      fibers.data[i + 3] = 255;
    }
    ctx.putImageData(fibers, 0, 0);
    const shade = ctx.createRadialGradient(192, 192, 110, 192, 192, 189);
    shade.addColorStop(0, '#03110e00');
    shade.addColorStop(1, '#03110ebe');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 384, 384);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.lineTo(192 + 165 * Math.cos(a), 192 + 165 * Math.sin(a));
    }
    ctx.closePath();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = '#d7bc8899';
    ctx.setLineDash([5, 4]);
    ctx.stroke();
  }
  return finalizeTexture(surface, { fallbackColor: [30, 67, 57, 255] });
}

export function createCampTextures() {
  const firSpray = buildFoliageTexture(false);
  const fernLeaf = buildFoliageTexture(true);
  const ground = buildGroundTextures();
  const bark = buildBarkTextures();
  const woodRing = buildWoodRingTextures();
  const canvasCloth = buildCanvasTextures();
  const leather = buildLeatherTextures();
  const parchment = buildParchmentTextures();
  const topo = buildTopoMapTextures();
  const stone = buildStoneTextures();
  const uvMarkInk = buildUvMarkTexture();
  const glowSprite = buildGlowSprite();
  const compassDialMap = buildCompassDialTexture();
  const d20 = buildD20Textures();
  const trayFelt = buildTrayFelt();

  const allTextures = [
    firSpray, fernLeaf, trayFelt,
    ground.groundMap,
    ground.groundBump,
    bark.barkMap,
    bark.barkBump,
    woodRing.woodRingMap,
    woodRing.woodRingBump,
    canvasCloth.canvasMap,
    canvasCloth.canvasBump,
    leather.leatherMap,
    leather.leatherBump,
    parchment.parchmentMap,
    parchment.parchmentBump,
    topo.topoMap,
    topo.topoBump,
    topo.uvMapInk,
    stone.stoneMap,
    stone.stoneBump,
    uvMarkInk,
    glowSprite,
    compassDialMap,
    d20.d20AtlasMap,
    d20.d20AtlasBump,
    ...d20.d20FaceTextures,
  ];

  let disposed = false;

  return {
    firSpray, fernLeaf, trayFelt,
    ...ground,
    ...bark,
    ...woodRing,
    ...canvasCloth,
    ...leather,
    ...parchment,
    ...topo,
    ...stone,
    uvMarkInk,
    glowSprite,
    compassDialMap,
    ...d20,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const tex of allTextures) {
        if (tex && typeof tex.dispose === 'function') {
          tex.dispose();
        }
      }
    },
  };
}
