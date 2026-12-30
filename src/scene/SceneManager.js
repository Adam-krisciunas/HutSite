import * as THREE from 'three';
import { SUN_DIRECTION } from './daylight.js';

const VALID_QUALITIES = new Set(['auto', 'high', 'eco']);

function getViewportSize(canvas, container) {
  if (canvas && canvas.clientWidth > 0 && canvas.clientHeight > 0) {
    return { width: canvas.clientWidth, height: canvas.clientHeight };
  }
  if (container && container.clientWidth > 0 && container.clientHeight > 0) {
    return { width: container.clientWidth, height: container.clientHeight };
  }
  if (typeof window !== 'undefined') {
    return {
      width: Math.max(1, window.innerWidth || 1280),
      height: Math.max(1, window.innerHeight || 720),
    };
  }
  return { width: 1280, height: 720 };
}

function probeWebGLSupport(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    return { available: false, isSoftware: false };
  }
  try {
    // Probe on a disposable 1x1 scratch canvas so we do not lock WebGL context
    // creation attributes (like antialias:true) onto the primary display canvas.
    const probeCanvas =
      typeof document !== 'undefined' && typeof document.createElement === 'function'
        ? document.createElement('canvas')
        : canvas;
    if (probeCanvas !== canvas) {
      probeCanvas.width = 1;
      probeCanvas.height = 1;
    }
    const gl =
      probeCanvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' }) ||
      probeCanvas.getContext('webgl', { antialias: false, powerPreference: 'high-performance' }) ||
      probeCanvas.getContext('experimental-webgl');
    if (!gl) {
      return { available: false, isSoftware: false };
    }
    let rendererStr = '';
    try {
      rendererStr = String(gl.getParameter(gl.RENDERER) || '');
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        rendererStr += ' ' + String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
    } catch {
      // Ignore restricted renderer info
    }
    const isSoftware = /swiftshader|llvmpipe|software|basic render driver|mesa offscreen/i.test(rendererStr);
    if (probeCanvas !== canvas) {
      try {
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch {
        // Ignore cleanup errors
      }
    }
    return { available: true, isSoftware };
  } catch {
    return { available: false, isSoftware: false };
  }
}

/**
 * Create a surface material tuned to the active WebGL device:
 * - Hardware GPUs: full PBR MeshStandardMaterial (with bump/roughness maps)
 * - Software rasterizers (e.g., SwiftShader/llvmpipe): fast Lambert/Phong
 *   equivalents preserving diffuse maps, colors, emissive highlights, and specular sheen.
 */
export function createSurfaceMaterial(params = {}, isSoftware = false) {
  if (!isSoftware) {
    return new THREE.MeshStandardMaterial(params);
  }
  const base = {};
  const copyKeys = [
    'color',
    'map',
    'emissive',
    'emissiveIntensity',
    'side',
    'vertexColors',
    'flatShading',
    'transparent',
    'opacity',
    'depthWrite',
  ];
  for (const k of copyKeys) {
    if (params[k] !== undefined) base[k] = params[k];
  }
  const roughness = params.roughness !== undefined ? params.roughness : 0.85;
  const metalness = params.metalness !== undefined ? params.metalness : 0.05;
  if (roughness < 0.65 || metalness > 0.25) {
    base.shininess = Math.max(8, Math.round((1 - roughness) * 90));
    base.specular = new THREE.Color(metalness > 0.4 ? 0x8a7d62 : 0x444444);
    return new THREE.MeshPhongMaterial(base);
  }
  return new THREE.MeshLambertMaterial(base);
}

export class SceneManager {
  constructor(containerEl, options = {}) {
    this.options = options;
    this.webglAvailable = false;
    this.isSoftwareRenderer = false;
    this.daylight = false;
    this.cloud = this.haze = this.flash = 0;
    this.renderer = null;
    this.canvas = null;
    this.container = null;
    this._createdCanvas = false;

    this.quality = VALID_QUALITIES.has(options.quality) ? options.quality : 'auto';
    this.compact = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches &&
      Math.min(window.innerWidth, window.innerHeight) <= 768;
    this._autoScaleDpr = this.compact ? 1.25 : 1.5;
    this._running = false;
    this._contextLost = false;
    this._rafId = null;
    this._onTick = null;
    this._lastFrameMs = 0;
    this._elapsed = 0;
    this._fps = 60;
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    this._slowFrames = 0;
    this._nextTickMs = 0;
    this._tickInterval = 0;
    this._lens = 1;
    this._shadowFrameCounter = 0;
    this._lastDrawCalls = 0;
    this._lastTriangles = 0;
    this._disposed = false;

    // Resolve canvas vs container element
    if (containerEl && containerEl.tagName === 'CANVAS') {
      this.canvas = containerEl;
      this.container = containerEl.parentElement || null;
    } else if (containerEl && typeof document !== 'undefined') {
      this.container = containerEl;
      const existing =
        typeof containerEl.querySelector === 'function'
          ? containerEl.querySelector('canvas')
          : null;
      if (existing) {
        this.canvas = existing;
      } else {
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'camp-canvas';
        containerEl.appendChild(this.canvas);
        this._createdCanvas = true;
      }
    }

    // Core Three.js scene & camera (initialized even when WebGL is unavailable so callers don't crash)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1120);
    this.scene.fog = new THREE.FogExp2(0x263e55, 0.029);

    const { width, height } = getViewportSize(this.canvas, this.container);
    this.camera = new THREE.PerspectiveCamera(48, width / Math.max(1, height), 0.1, 160);
    this.camera.position.set(0, 2.25, 6.2);
    this.camera.lookAt(0, 0.85, -1.2);

    // Two-tone nocturnal moonlight lighting
    this.hemiLight = new THREE.HemisphereLight(0x99bce0, 0x625951, 1.52);
    this.hemiLight.position.set(0, 28, 0);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0xaac8f0, 1.35);
    this.moonLight.position.set(-14, 22, -18);
    this.moonLight.castShadow = false;
    this.scene.add(this.moonLight);

    // Initialize WebGLRenderer gracefully
    const probe = this.canvas ? probeWebGLSupport(this.canvas) : { available: false, isSoftware: false };
    this.isSoftwareRenderer = probe.isSoftware;
    if (this.isSoftwareRenderer) {
      this._autoScaleDpr = 0.75;
    }

    if (this.canvas && probe.available) {
      try {
        this.renderer = new THREE.WebGLRenderer({
          canvas: this.canvas,
          antialias: options.antialias !== undefined ? options.antialias : !this.isSoftwareRenderer,
          powerPreference: 'high-performance',
          alpha: false,
        });
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = options.exposure ?? 1.28;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.shadowMap.enabled = !this.isSoftwareRenderer;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = true;
        this.webglAvailable = true;
      } catch {
        this.renderer = null;
        this.webglAvailable = false;
      }
    }

    // Bind lifecycle & thermal activity handlers
    const nowInit = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._lastActivityMs = nowInit;
    this._lastRenderMs = 0;
    this._dirtyRender = true;

    this._handleActivity = () => {
      this._lastActivityMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this._dirtyRender = true;
    };
    this._handleResize = () => {
      this._handleActivity();
      this.resize();
    };
    this._handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this._lastFrameMs = 0;
      } else {
        this._lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this._handleActivity();
      }
    };
    this._handleContextLost = (event) => {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      this._contextLost = true;
      if (typeof this.options.onContextLost === 'function') {
        this.options.onContextLost();
      }
    };
    this._handleContextRestored = () => {
      this._contextLost = false;
      this._lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this._handleActivity();
      this._applyQualitySettings();
      this.renderer.shadowMap.needsUpdate = true;
      this.resize();
      if (typeof this.options.onContextRestored === 'function') {
        this.options.onContextRestored();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._handleResize, { passive: true });
      window.addEventListener('pointerdown', this._handleActivity, { passive: true });
      window.addEventListener('pointermove', this._handleActivity, { passive: true });
      window.addEventListener('wheel', this._handleActivity, { passive: true });
      window.addEventListener('keydown', this._handleActivity, { passive: true });
      window.addEventListener('touchstart', this._handleActivity, { passive: true });
      window.addEventListener('touchmove', this._handleActivity, { passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._handleVisibilityChange);
    }
    if (this.canvas && typeof this.canvas.addEventListener === 'function') {
      this.canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
      this.canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);
    }

    this._applyQualitySettings();
    this.resize();
  }

  markActive() {
    this._lastActivityMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._dirtyRender = true;
  }

  setWeather(weather, overcast) {
    this.cloud = overcast;
    this.flash = weather.flash;
    this.haze = .069*weather.mist + .032*weather.rain + .046*weather.snow;
    if (this.daylight) {
      this.scene.fog.density = .029 + this.haze;
      this.moonLight.intensity = 7.5*(1 - overcast) + weather.flash*4;
      this.hemiLight.intensity = 2.99 - overcast*.95;
    }
  }

  setDaylight(day, fireState) {
    this.daylight = day;
    const key = this.moonLight;
    key.castShadow = day;
    if (day) {
      key.position.copy(SUN_DIRECTION).multiplyScalar(36);
      key.color.setHex(0xffdeaa);
      key.intensity = 7.5;
      const { shadow } = key;
      shadow.mapSize.set(1024, 1024);
      Object.assign(shadow.camera, { left: -12, right: 12, top: 10, bottom: -7, near: 1, far: 72 });
      shadow.camera.updateProjectionMatrix();
      shadow.bias = -0.00018;
      shadow.normalBias = 0.024;
      shadow.radius = 2;
      this.hemiLight.color.setHex(0xe0eeff);
      this.hemiLight.groundColor.setHex(0xdcb88e);
      this.hemiLight.intensity = 2.99;
      this.scene.fog.color.setHex(0xa9c6d2);
      this.scene.fog.density = 0.029;
      this.renderer.toneMappingExposure = 1.19;
    } else {
      key.position.set(-14, 22, -18);
      key.color.setHex(0xaac8f0);
      this.updateFireAtmosphere(fireState, 0, true);
    }
    this._applyQualitySettings();
    this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * Smoothly adapts clearing ambient lighting, fog density/color, and exposure
   * to the active campfire state ('steady' | 'stoked' | 'smolder').
   */
  updateFireAtmosphere(fireState = 'steady', dt = 0.016, snap = false) {
    if (this.daylight) return;
    const presets = {
      steady: {
        hemi: 1.52,
        hemiSky: 0x99bce0,
        hemiGround: 0x625951,
        moon: 1.35,
        fogDensity: 0.029,
        fogColor: 0x263e55,
        exposure: 1.24,
      },
      stoked: {
        hemi: 1.65,
        hemiSky: 0x9ab4de,
        hemiGround: 0x5c3c24,
        moon: 1.05,
        fogDensity: 0.022,
        fogColor: 0x253849,
        exposure: 1.44,
      },
      smolder: {
        hemi: 0.16,
        hemiSky: 0x304568,
        hemiGround: 0x0b120e,
        moon: 0.20,
        fogDensity: 0.042,
        fogColor: 0x050810,
        exposure: 0.80,
      },
    };

    const target = presets[fireState] || presets.steady;
    const blend = snap ? 1 : 1 - Math.exp(-Math.min(0.1, Math.max(0.001, dt)) * 4.5);

    if (!this._atmoColors) {
      this._atmoColors = {
        sky: new THREE.Color(),
        ground: new THREE.Color(),
        fog: new THREE.Color(),
      };
    }

    if (this.hemiLight) {
      this.hemiLight.intensity += (target.hemi - this.hemiLight.intensity) * blend;
      this.hemiLight.color.lerp(this._atmoColors.sky.setHex(target.hemiSky), blend);
      this.hemiLight.groundColor.lerp(this._atmoColors.ground.setHex(target.hemiGround), blend);
    }
    if (this.moonLight) {
      this.moonLight.intensity += (target.moon*(1-this.cloud*.6) + this.flash*7 - this.moonLight.intensity) * blend;
    }
    if (this.scene && this.scene.fog) {
      this.scene.fog.density += (target.fogDensity + this.haze - this.scene.fog.density) * blend;
      this.scene.fog.color.lerp(this._atmoColors.fog.setHex(target.fogColor), blend);
    }
    if (this.renderer) {
      this.renderer.toneMappingExposure += (target.exposure - this.renderer.toneMappingExposure) * blend;
    }
  }

  renderOnce() {
    if (!this.renderer || this._disposed || this._contextLost) return;
    this.renderer.render(this.scene, this.camera);
    this._lastRenderMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._dirtyRender = false;
    this._lastDrawCalls = this.renderer.info.render.calls;
    this._lastTriangles = this.renderer.info.render.triangles;
  }

  _applyQualitySettings() {
    if (!this.renderer) return;
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    let targetDpr = 1;
    let shadowsEnabled = true;

    if (this.quality === 'high') {
      targetDpr = Math.min(rawDpr, 2);
      shadowsEnabled = true;
    } else if (this.quality === 'eco') {
      targetDpr = Math.min(rawDpr, 1.0);
      shadowsEnabled = false;
    } else {
      // 'auto' mode: crisp up to 1.5x on hardware GPUs (never > 2x), thermal-safe 1.0x on software renderers
      targetDpr = Math.min(rawDpr, this._autoScaleDpr, 2);
      // Day shadows are cached. A point light at night needs six shadow passes.
      shadowsEnabled = this.daylight || (!this.compact && !this.isSoftwareRenderer && this._autoScaleDpr >= 1.1);
    }

    // Setting the same ratio still reallocates the canvas backing store.
    const ratio = Math.max(0.75, Math.min(2, targetDpr));
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    if (this.renderer.shadowMap.enabled !== shadowsEnabled) {
      this.renderer.shadowMap.enabled = shadowsEnabled;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  setQuality(mode) {
    if (!VALID_QUALITIES.has(mode)) {
      return this.quality;
    }
    this.quality = mode;
    if (mode === 'auto') {
      this._autoScaleDpr = this.isSoftwareRenderer ? 0.75 : this.compact ? 1.25 : 1.5;
      this._slowFrames = 0;
    }
    this._applyQualitySettings();
    this.resize();
    return this.quality;
  }

  getQuality() {
    return this.quality;
  }

  // The field camera changes the lens, never the viewer's position or normal FOV.
  setLens(magnification) {
    this._lens = magnification;
    this.resize();
    this.markActive();
  }

  captureScene() {
    const renderer = this.renderer;
    if (!renderer || this._contextLost || this._disposed) throw new Error('Renderer unavailable');
    const { x: width, y: height } = renderer.getSize(new THREE.Vector2());
    const dpr = renderer.getPixelRatio();
    // Bound the temporary drawing buffer even on a 4K display. Copy the
    // pixels synchronously so ordinary frames don't need preserveDrawingBuffer.
    const limit = this.isSoftwareRenderer ? 1280 : 1920;
    const ratio = Math.min(limit / Math.max(width, height), Math.sqrt(1_920_000 / (width * height)));
    const shot = document.createElement('canvas');
    try {
      if (ratio !== dpr) renderer.setDrawingBufferSize(width, height, ratio);
      renderer.render(this.scene, this.camera);
      shot.width = this.canvas.width;
      shot.height = this.canvas.height;
      shot.getContext('2d', { alpha: false }).drawImage(this.canvas, 0, 0);
      if (renderer.getContext().isContextLost()) throw new Error('Context lost during capture');
      return shot;
    } finally {
      if (ratio !== dpr) renderer.setDrawingBufferSize(width, height, dpr);
      this.markActive();
    }
  }

  resize() {
    if (this._disposed) return;
    const { width, height } = getViewportSize(this.canvas, this.container);
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));

    this.camera.aspect = safeW / safeH;
    // Widen the portrait view without changing the physical position of props.
    this.camera.zoom = this._lens * THREE.MathUtils.clamp(this.camera.aspect / 0.95, 0.56, 1);
    this.camera.updateProjectionMatrix();

    if (this.renderer) {
      const size = this.renderer.getSize(new THREE.Vector2());
      if (size.x !== safeW || size.y !== safeH) this.renderer.setSize(safeW, safeH, false);
    }
  }

  start(onTick) {
    if (this._disposed) return;
    this._onTick = typeof onTick === 'function' ? onTick : null;
    if (this._running) return;
    if (!this.webglAvailable || !this.renderer) return;
    if (typeof requestAnimationFrame !== 'function') return;

    this._running = true;
    this._lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const loop = (nowMs) => {
      if (!this._running || this._disposed) return;
      this._rafId = requestAnimationFrame(loop);

      // Pause updates & rendering cleanly when tab is hidden or WebGL context is lost
      if (this._contextLost || (typeof document !== 'undefined' && document.hidden)) {
        this._lastFrameMs = nowMs;
        return;
      }

      const obscured = this.options.isObscured?.();
      if (obscured || (this.compact && this.quality !== 'high' && !this.isSoftwareRenderer)) {
        // Cap idle animation and Eco at 30 Hz. Wake immediately on touch,
        // and carry timing overshoot across frames on 60/90/120 Hz displays.
        const idle = nowMs - this._lastActivityMs > 1200;
        // Keep the fire alive behind the pages without competing with
        // scrolling, the model inspector or the instrument's audio graph.
        const interval = 1000 / (obscured ? 12 : idle || this.quality === 'eco' ? 30 : 60);
        if (this._tickInterval !== interval) {
          this._tickInterval = interval;
          this._nextTickMs = nowMs;
        }
        if (nowMs + 1 < this._nextTickMs) return;
        this._nextTickMs = nowMs > this._nextTickMs + interval
          ? nowMs + interval : this._nextTickMs + interval;
      }

      if (!this._lastFrameMs) {
        this._lastFrameMs = nowMs;
      }
      const rawDt = Math.max(0, (nowMs - this._lastFrameMs) / 1000);
      this._lastFrameMs = nowMs;
      const dt = Math.min(rawDt, 0.1);
      this._elapsed += dt;

      // Track rolling FPS & auto quality adaptation
      this._fpsAccum += rawDt;
      this._fpsFrames += 1;
      if (this._fpsAccum >= 0.5) {
        this._fps = Math.round(this._fpsFrames / Math.max(0.001, this._fpsAccum));
        if (!obscured && this.quality === 'auto') {
          if (this._fps < 26) {
            this._slowFrames += 1;
            const floor = this.compact ? .8 : 1;
            if (this._slowFrames >= 3 && this._autoScaleDpr > floor) {
              this._autoScaleDpr = this._autoScaleDpr > 1 ? 1 : floor;
              this._slowFrames = 0;
              this._applyQualitySettings();
            }
          } else {
            this._slowFrames = 0;
          }
        }
        this._fpsAccum = 0;
        this._fpsFrames = 0;
      }

      if (this._onTick) {
        this._onTick(dt, this._elapsed);
      }

      // Thermal discipline on CPU software renderers: pace software rasterization so
      // we never flood the GPU command buffer with stacked frames while keeping
      // active interactions crisp and idle background tabs lightweight.
      if (this.isSoftwareRenderer) {
        const sinceRender = nowMs - this._lastRenderMs;
        const isIdle = obscured || nowMs - this._lastActivityMs > 900;
        const minInterval = isIdle ? 1200 : (this._dirtyRender ? 75 : 160);
        if (sinceRender < minInterval) {
          return;
        }
      }

      // Sun and shadow casters are fixed. Only the flickering fire needs periodic refreshes.
      if (this.renderer.shadowMap.enabled && !this.daylight) {
        this._shadowFrameCounter = (this._shadowFrameCounter + 1) % 6;
        if (this._shadowFrameCounter === 0) {
          this.renderer.shadowMap.needsUpdate = true;
        }
      }

      this.renderer.render(this.scene, this.camera);
      this._lastRenderMs = nowMs;
      this._dirtyRender = false;
      this._lastDrawCalls = this.renderer.info.render.calls;
      this._lastTriangles = this.renderer.info.render.triangles;
    };

    this._rafId = requestAnimationFrame(loop);
  }

  stop() {
    this._running = false;
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  getStats() {
    const calls = this.renderer ? this.renderer.info.render.calls || this._lastDrawCalls : 0;
    const tris = this.renderer ? this.renderer.info.render.triangles || this._lastTriangles : 0;
    return {
      drawCalls: calls,
      triangles: tris,
      fps: this.webglAvailable ? this._fps : 0,
      quality: this.quality,
      webglAvailable: this.webglAvailable,
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.stop();

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._handleResize);
      window.removeEventListener('pointerdown', this._handleActivity);
      window.removeEventListener('pointermove', this._handleActivity);
      window.removeEventListener('wheel', this._handleActivity);
      window.removeEventListener('keydown', this._handleActivity);
      window.removeEventListener('touchstart', this._handleActivity);
      window.removeEventListener('touchmove', this._handleActivity);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._handleVisibilityChange);
    }
    if (this.canvas && typeof this.canvas.removeEventListener === 'function') {
      this.canvas.removeEventListener('webglcontextlost', this._handleContextLost);
      this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored);
    }

    if (this.renderer) {
      this.moonLight.shadow.dispose();
      this.renderer.dispose();
      this.renderer = null;
    }

    if (this._createdCanvas && this.canvas && this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
  }
}
