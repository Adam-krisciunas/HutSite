import { pianoSky } from './pianoSky.js';
import { noteName } from '../interaction/guitarScore.js';

const shortcutId = e => /^(Key[A-Z]|Digit[0-9])$/.test(e.code) ? e.code.slice(-1) : e.key.toUpperCase();
const shortcuts = 'ZSXDCVGBHNJMQ2W3ER5T6Y7UI';

export function piano(panel, audio) {
  panel.innerHTML = `
    <div class="piano-tools">
      <div>
        <button data-lower aria-label="Lower octave">−</button>
        <span data-range></span>
        <button data-higher aria-label="Higher octave">+</button>
      </div>
      <button data-pedal aria-pressed="false" title="Hold Space to sustain">Sustain</button>
    </div>
    <div class="piano-case">
      <canvas class="piano-sky" width="0" height="0" aria-hidden="true"></canvas>
      <div class="piano-keys" role="group" aria-label="Piano keys"></div>
    </div>
    <div class="piano-readout">
      <span data-notes aria-live="polite"></span>
      <span class="piano-hint">Hold Space to sustain</span>
    </div>`;
  const sky = pianoSky(panel.querySelector('.piano-sky'));
  const board = panel.querySelector('.piano-keys');
  const range = panel.querySelector('[data-range]');
  const pedal = panel.querySelector('[data-pedal]');
  const lower = panel.querySelector('[data-lower]');
  const higher = panel.querySelector('[data-higher]');
  const notes = panel.querySelector('[data-notes]');
  const narrow = matchMedia('(max-width: 530px)');
  const held = new Map(), ringing = new Map(), bindings = new Map();
  let instrument, whites, latched = false, space = false, middle = 60;

  function updateNotes() {
    notes.textContent = [...new Set(held.values())].map(key => key.getAttribute('aria-label')).join('  ·  ');
  }

  function lift(id) {
    const key = held.get(id);
    if (!key) return;
    held.delete(id);
    if ([...held.values()].includes(key)) return;
    key.classList.remove('pressed');
    sky?.release(key);
    if (!latched && !space) {
      ringing.get(key)?.();
      ringing.delete(key);
    }
    updateNotes();
  }

  function press(id, key, velocity) {
    if (held.get(id) === key) return;
    lift(id);
    if (!key) return;
    instrument ??= audio.openGuitar({voice:'grand'});
    if (!instrument) {
      notes.textContent = 'Sound unavailable';
      return;
    }
    const pitch = Number(key.dataset.pitch);
    held.set(id, key);
    key.classList.add('pressed');
    ringing.set(key, instrument.play(pitch, undefined, pitch, velocity));
    sky?.strike(key, Number(key.dataset.center) / whites);
    updateNotes();
  }

  function sustain() {
    pedal.setAttribute('aria-pressed', String(latched || space));
    if (latched || space) return;
    const down = new Set(held.values());
    for (const [key, release] of ringing) {
      if (!down.has(key)) {
        release();
        ringing.delete(key);
      }
    }
  }

  function reset() {
    sky?.reset();
    latched = space = false;
    for (const id of held.keys()) lift(id);
    sustain();
  }

  function draw() {
    reset();
    bindings.clear();
    const octaves = narrow.matches ? 1 : 2;
    middle = Math.max(24 + (octaves-1)*12, Math.min(middle, 96));
    const start = middle - (octaves-1)*12;
    const first = start === 24 ? 21 : start;
    const last = middle + 12;
    lower.disabled = first === 21;
    higher.disabled = last === 108;
    range.textContent = noteName(first) + ' – ' + noteName(last);
    board.replaceChildren();
    whites = 0;
    for (let pitch = first; pitch <= last; pitch++) {
      const key = document.createElement('button');
      const label = noteName(pitch);
      const black = label.includes('♯');
      const shortcut = shortcuts[pitch - middle + 12];
      key.dataset.pitch = pitch;
      key.setAttribute('aria-label', label);
      key.className = black ? 'ebony' : 'ivory';
      key.dataset.center = black ? whites : whites + .5;
      if (black) key.style.setProperty('--edge', whites);
      else whites++;
      if (shortcut) {
        bindings.set(shortcut, key);
        key.setAttribute('aria-keyshortcuts', shortcut);
      }
      key.innerHTML = `<span>${label}</span><kbd>${shortcut ?? ''}</kbd>`;
      board.append(key);
    }
    board.style.setProperty('--whites', whites);
  }

  lower.onclick = () => { middle -= 12; draw(); };
  higher.onclick = () => { middle += 12; draw(); };
  pedal.onclick = () => { latched = !latched; sustain(); };
  board.onpointerdown = e => {
    if (e.button !== 0) return;
    const key = e.target.closest('[data-pitch]');
    if (!key) return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    const rect = key.getBoundingClientRect();
    press(e.pointerId, key, .55 + .45 * (e.clientY - rect.top) / rect.height);
  };
  board.onpointermove = e => {
    if (!board.hasPointerCapture(e.pointerId)) return;
    const key = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pitch]');
    press(e.pointerId, key);
  };
  board.onlostpointercapture = board.onpointercancel = board.onpointerup = e => lift(e.pointerId);
  board.onclick = e => {
    const key = e.target.closest('[data-pitch]');
    if (e.detail === 0 && key) {
      press('access', key);
      setTimeout(() => lift('access'), 240);
    }
  };

  const dialog = panel.closest('dialog');
  dialog.addEventListener('keydown', e => {
    if (panel.hidden || e.ctrlKey || e.altKey || e.metaKey) return;
    const id = shortcutId(e);
    if (id !== ' ' && !bindings.has(id)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (id === ' ') {
      space = true;
      sustain();
    } else press(id, bindings.get(id));
  });
  dialog.addEventListener('keyup', e => {
    if (e.key === ' ') {
      space = false;
      sustain();
    } else lift(shortcutId(e));
  });
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  narrow.addEventListener('change', draw);
  draw();
  return { stop() {
    reset();
    instrument?.close();
    instrument = null;
  } };
}
