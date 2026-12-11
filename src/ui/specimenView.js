import * as THREE from 'three';

// Reuse one small canvas. Draw only on opening, resizing or changing the view.
let renderer;

export function showSpecimen(container, specimen, name) {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const canvas = renderer.domElement;
  container.append(canvas);
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', name + '. Drag or use arrow keys to rotate.');
  const scene = new THREE.Scene();
  const pivot = new THREE.Group();
  const bounds = new THREE.Box3().setFromObject(specimen, true);
  const size = bounds.getSize(new THREE.Vector3());
  specimen.position.sub(bounds.getCenter(new THREE.Vector3()));
  pivot.add(specimen);
  scene.add(pivot);
  const key = new THREE.DirectionalLight(0xffe3be, 2.8);
  key.position.set(-3, 4, 4);
  const rim = new THREE.DirectionalLight(0x9cd6ff, 3);
  rim.position.set(2, 3, -4);
  scene.add(key, rim, new THREE.HemisphereLight(0xfff3df, 0x8d9cab, 1.55));

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  camera.position.z = 12;
  pivot.rotation.set(0.20, 0.22, 0, 'XYZ');
  let frame = 0;
  function draw() {
    frame = 0;
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
    const ratio = w / h;
    const depth = size.z * Math.abs(Math.cos(pivot.rotation.y)) + size.x * Math.abs(Math.sin(pivot.rotation.y));
    const span = Math.max(size.y, Math.hypot(size.x, size.z) / ratio,
      depth * Math.abs(Math.sin(pivot.rotation.x)) + size.y * Math.cos(pivot.rotation.x));
    camera.top = 0.57 * span;
    camera.bottom = -camera.top;
    camera.right = camera.top * ratio;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function rotate(dx, dy) {
    pivot.rotation.y += dx;
    pivot.rotation.x = THREE.MathUtils.clamp(pivot.rotation.x + dy, -0.55, 0.95);
    if (!frame) frame = requestAnimationFrame(draw);
  }
  let lastX, lastY;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    lastX = e.clientX;
    lastY = e.clientY;
  };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    rotate((e.clientX - lastX) * 0.014, (e.clientY - lastY) * 0.01);
    lastX = e.clientX;
    lastY = e.clientY;
  };
  canvas.onkeydown = e => {
    const steps = { ArrowLeft: [-0.24, 0], ArrowRight: [0.24, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] };
    if (!steps[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    rotate(...steps[e.key]);
  };
  const observer = new ResizeObserver(draw);
  observer.observe(container);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    canvas.onpointerdown = canvas.onpointermove = canvas.onkeydown = null;
    canvas.remove();
    specimen.traverse(child => {
      if (!child.isMesh) return;
      if (child.userData.isBatchSlice) child.geometry.dispose();
      for (const material of [child.material].flat()) material.dispose();
    });
    renderer.renderLists.dispose();
  };
}
