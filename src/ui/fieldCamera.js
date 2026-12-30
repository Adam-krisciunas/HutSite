import { bearing, drawPrint } from './campPrint.js';
import '../styles/camera.css';

const svg = d => `<svg class="camp-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`;

export function createFieldCamera(manager, rig, weather, uv, title) {
  const dialog = document.createElement('dialog');
  dialog.className = 'field-camera';
  dialog.setAttribute('aria-label', 'Field camera');
  dialog.innerHTML = `
    <div class="finder" aria-hidden="true"><i></i></div>
    <header>
      <h2>Field camera</h2>
      <span data-bearing></span>
      <button data-grid aria-pressed="false" aria-label="Grid" title="Grid">
        ${svg('M8 3v18m8-18v18M3 8h18M3 16h18')}
      </button>
      <button data-close aria-label="Close camera" title="Close (Esc)">
        ${svg('M5 5l14 14M19 5 5 19')}
      </button>
    </header>
    <div class="camera-controls">
      <div class="lenses" role="group" aria-label="Magnification">
        ${[1,2,3].map(x => `<button data-zoom="${x}" aria-label="${x}× zoom">${x}×</button>`).join('')}
      </div>
      <button data-shutter aria-label="Take photo" title="Take photo (C)" aria-keyshortcuts="C" autofocus></button>
      <span>Drag to aim</span>
    </div>
    <div class="camera-proof" hidden>
      <canvas role="img" aria-label="Preview of your camp photo"></canvas>
      <div class="proof-tools">
        <button data-retake>${svg('M3 5v6h6M3 11a9 9 0 1 1 3 8')}Retake</button>
        <button data-frame aria-pressed="true">${svg('M3 3h18v18H3zM6 6h12v9H6z')}Frame</button>
        <button data-save>${svg('M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5')}Save JPG</button>
      </div>
    </div>
    <p role="status" hidden></p>`;
  document.body.append(dialog);
  const get = name => dialog.querySelector(name);
  const finder = get('.finder'), review = get('.camera-proof');
  const print = get('canvas'), shutter = get('[data-shutter]'), grid = get('[data-grid]');
  const frame = get('[data-frame]'), save = get('[data-save]'), status = get('[role=status]');
  const lenses = [...dialog.querySelectorAll('[data-zoom]')];
  const heading = get('[data-bearing]');
  let shot, metadata, pointer, zoom, showFrame = true, lastBearing;

  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }

  function setZoom(value) {
    zoom = value;
    manager.setLens(zoom);
    for (const button of lenses)
      button.setAttribute('aria-pressed', String(Number(button.dataset.zoom) === zoom));
  }

  function clearShot() {
    shot = null;
    pointer = null;
    print.width = print.height = 0;
    save.disabled = false;
    review.hidden = true;
    dialog.classList.remove('reviewing');
    message('');
  }

  function close() {
    if (!dialog.open) return;
    clearShot();
    setZoom(1);
    rig.setParallaxSuspended(uv.isActive());
    document.body.classList.remove('taking-photo');
    dialog.close();
  }

  function preview() {
    drawPrint(print, shot, metadata, showFrame);
    frame.setAttribute('aria-pressed', String(showFrame));
  }

  function capture() {
    try {
      pointer = null;
      shot = manager.captureScene();
      metadata = { title, yaw:rig.yaw, season:weather.season, weather:weather.current,
        light:manager.daylight ? 'Day' : 'Night' };
      preview();
      message('');
      review.hidden = false;
      dialog.classList.add('reviewing');
      save.focus({ preventScroll:true });
    } catch {
      clearShot();
      message('Could not capture this view. Try again.');
    }
  }

  save.onclick = () => {
    const source = shot;
    save.disabled = true;
    message('');
    try {
      print.toBlob(blob => {
        if (shot !== source) return;
        save.disabled = false;
        if (!blob) return message('Image unavailable. Try another photo.');
        const link = document.createElement('a');
        link.download = 'camp-' + metadata.season.toLowerCase() + '-' + metadata.light.toLowerCase() + '.jpg';
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }, 'image/jpeg', .95);
    } catch {
      save.disabled = false;
      message('Could not save this image.');
    }
  };
  frame.onclick = () => { showFrame = !showFrame; preview(); };
  get('[data-retake]').onclick = () => {
    clearShot();
    manager.markActive();
    shutter.focus({ preventScroll:true });
  };
  get('[data-close]').onclick = close;
  dialog.oncancel = e => { e.preventDefault(); close(); };
  shutter.onclick = capture;
  for (const button of lenses) button.onclick = () => setZoom(Number(button.dataset.zoom));
  grid.onclick = () => grid.setAttribute('aria-pressed', String(finder.classList.toggle('grid-on')));

  finder.onpointerdown = e => {
    if (pointer || e.button !== 0) return;
    finder.setPointerCapture(e.pointerId);
    pointer = {id:e.pointerId, x:e.clientX, y:e.clientY};
  };
  finder.onpointermove = e => {
    if (e.pointerId !== pointer?.id) return;
    const scale = 68 / (Math.min(innerWidth,innerHeight)*zoom);
    rig.panBy((pointer.x-e.clientX)*scale,(e.clientY-pointer.y)*scale);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  };
  finder.onlostpointercapture = () => { pointer = null; };
  dialog.onkeydown = e => {
    e.stopPropagation();
    if (e.repeat && (e.code === 'Enter' || e.code === 'Space')) e.preventDefault();
    if (e.altKey || e.ctrlKey || e.metaKey || shot) return;
    const { code } = e;
    const dx = Number(code === 'ArrowRight') - Number(code === 'ArrowLeft');
    const dy = Number(code === 'ArrowUp') - Number(code === 'ArrowDown');
    if (dx || dy) {
      e.preventDefault();
      rig.panBy(dx*4/zoom,dy*4/zoom);
    } else if (/^Digit[123]$/.test(code)) {
      setZoom(Number(code.slice(-1)));
    } else if (code === 'KeyC' && !e.repeat) {
      capture();
    }
  };
  return {
    get open() { return dialog.open; },
    get reviewing() { return Boolean(shot); },
    update() {
      const direction = Math.round(rig.yaw);
      if (lastBearing !== direction) {
        heading.textContent = bearing(direction);
        lastBearing = direction;
      }
    },
    show() {
      setZoom(1);
      rig.setParallaxSuspended(true);
      if (uv.isActive()) uv.aimAtNdc(0, 0, manager.camera);
      this.update();
      dialog.showModal();
      document.body.classList.add('taking-photo');
    },
    close,
  };
}
