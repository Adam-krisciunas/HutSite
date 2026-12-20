import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Reuse one small canvas. Draw only on opening, resizing or changing the view.
let renderer, studio;

function releaseCopy(root) {
  root.traverse(child => {
    if (!child.isMesh) return;
    if (child.userData.isBatchSlice) child.geometry.dispose();
    for (const material of [child.material].flat()) material.dispose();
  });
}

export function showSpecimen(container, specimen, name) {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Bake the studio lights once. Broad reflections define the relief in metal.
    const room = new RoomEnvironment();
    const generator = new THREE.PMREMGenerator(renderer);
    studio = generator.fromScene(room, 0, 0.1, 100, { size: 64 });
    generator.dispose();
    room.dispose();
  }
  const canvas = renderer.domElement;
  container.append(canvas);
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', name + '. Drag or use arrow keys to rotate. Pinch, scroll or use plus and minus to zoom.');
  const scene = new THREE.Scene();
  scene.environment = studio.texture;
  scene.environmentIntensity = 0.57;
  const pivot = new THREE.Group();
  const bounds = new THREE.Box3().setFromObject(specimen, true);
  const size = bounds.getSize(new THREE.Vector3());
  specimen.position.sub(bounds.getCenter(new THREE.Vector3()));
  pivot.add(specimen);
  scene.add(pivot);
  const key = new THREE.DirectionalLight(0xffe5d1, 2.28);
  key.position.set(-3, 4, 4);
  const rim = new THREE.DirectionalLight(0xa7d9ff, 3.6);
  rim.position.set(2, 3, -4);
  scene.add(key, rim, new THREE.HemisphereLight(0xfff3df, 0x8d9cab, 0.63));

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  camera.position.z = 12;
  const initialTilt = specimen.userData.initialTilt ?? 0.105;
  pivot.rotation.set(initialTilt, 0.17, 0, 'XYZ');
  const controls = document.createElement('div');
  controls.className = 'specimen-tools';
  container.append(controls);
  let zoom = 1;
  let frame = 0;
  function button(label, text, action) {
    const el = document.createElement('button');
    el.type = 'button';
    el.title = label;
    el.setAttribute('aria-label', label);
    el.textContent = text;
    el.onclick = action;
    controls.append(el);
    return el;
  }
  const minus = button('Zoom out', '−', () => magnify(1 / 1.4));
  const reset = button('Reset view', '1×', () => {
    pivot.rotation.set(initialTilt, 0.17, 0, 'XYZ');
    magnify(1 / zoom);
  });
  const plus = button('Zoom in', '+', () => magnify(1.4));
  function magnify(scale, x = 0, y = 0) {
    const next = THREE.MathUtils.clamp(zoom * scale, 1, 4);
    camera.position.x += x * camera.right * (1 - zoom / next);
    camera.position.y += y * camera.top * (1 - zoom / next);
    zoom = next;
    minus.disabled = zoom === 1;
    plus.disabled = zoom === 4;
    reset.textContent = Number(zoom.toFixed(1)) + '×';
    rotate(0, 0);
  }
  minus.disabled = true;
  function draw() {
    frame = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
    const ratio = w / h;
    const depth = size.z * Math.abs(Math.cos(pivot.rotation.y)) + size.x * Math.abs(Math.sin(pivot.rotation.y));
    const span = Math.max(size.y, Math.hypot(size.x, size.z) / ratio,
      depth * Math.abs(Math.sin(pivot.rotation.x)) + size.y * Math.cos(pivot.rotation.x));
    camera.top = 0.561 * span / zoom;
    camera.bottom = -camera.top;
    camera.right = camera.top * ratio;
    camera.left = -camera.right;
    const limit = (zoom - 1) * camera.top;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -limit * ratio, limit * ratio);
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, -limit, limit);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function rotate(dx, dy) {
    pivot.rotation.y += dx;
    pivot.rotation.x = THREE.MathUtils.clamp(pivot.rotation.x + dy, -0.55, 0.95);
    if (!frame) frame = requestAnimationFrame(draw);
  }
  canvas.onwheel = e => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * 0.0017), 2 * e.offsetX / canvas.clientWidth - 1,
      1 - 2 * e.offsetY / canvas.clientHeight);
  };
  canvas.ondblclick = e => magnify(zoom > 1 ? 1 / zoom : 2,
    2 * e.offsetX / canvas.clientWidth - 1, 1 - 2 * e.offsetY / canvas.clientHeight);
  const pointers = new Map();
  canvas.onlostpointercapture = e => pointers.delete(e.pointerId);
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  };
  canvas.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, e);
    const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
      const distance = p => Math.max(1, Math.hypot(other.clientX - p.clientX, other.clientY - p.clientY));
      magnify(distance(e) / distance(prev), (e.offsetX + other.offsetX) / canvas.clientWidth - 1,
        1 - (e.offsetY + other.offsetY) / canvas.clientHeight);
      camera.position.x -= dx * camera.right / canvas.clientWidth;
      camera.position.y += dy * camera.top / canvas.clientHeight;
    } else if (zoom > 1) {
      camera.position.y += 2 * dy * camera.top / canvas.clientHeight;
      if (e.shiftKey) camera.position.x -= 2 * dx * camera.right / canvas.clientWidth;
      rotate(e.shiftKey ? 0 : dx * 0.011, 0);
    } else rotate(dx * 0.014, dy * 0.01);
  };
  canvas.onkeydown = e => {
    const steps = { ArrowLeft: [-0.24, 0], ArrowRight: [0.24, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] };
    if (['+', '=', '-', '0'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === '0') reset.click();
      else magnify(e.key === '-' ? 1 / 1.4 : 1.4);
      return;
    }
    if (!steps[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    rotate(...steps[e.key]);
  };
  let closed = false;
  specimen.loadDetail?.().then(({ preview, detail }) => {
    if (closed) return releaseCopy(detail);
    specimen.remove(preview);
    releaseCopy(preview);
    specimen.add(detail);
    rotate(0, 0);
  }).catch(err => console.warn('Keeping campsite model for inspection', err));
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  return () => {
    closed = true;
    observer.disconnect();
    cancelAnimationFrame(frame);
    canvas.onpointerdown = canvas.onpointermove = canvas.onkeydown = null;
    canvas.onwheel = canvas.ondblclick = canvas.onlostpointercapture = null;
    controls.remove();
    canvas.remove();
    releaseCopy(specimen);
    renderer.renderLists.dispose();
  };
}
