import { voices } from '../interaction/studioVoices.js';
import { tuning, steps, maxBars, maxFret, emptyBar, starter, validScore,
  startLoop, renderTake } from '../interaction/guitarScore.js';
import '../styles/guitarStudio.css';

const storageKey = 'hutsite.guitar.studio.v1';
const pitches = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const name = pitch => pitches[pitch % 12] + (Math.floor(pitch / 12) - 1);
const icon = d => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`;

export function guitarStudio(panel, audio, voice) {
  let score;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (validScore(saved)) score = saved;
  } catch { /* Storage is optional. */ }
  score ??= starter();
  score.voice ??= 'guitar';
  for (const [id, sound] of Object.entries(voices)) voice.add(new Option(sound.label, id));
  voice.value = score.voice;
  const pitchName = (row, offset) => name(tuning[row] + offset + voices[score.voice].shift);
  let bar = 0, instrument, cancelLoop, exporting = false, gesture;
  const history = [];
  panel.innerHTML = `
    <div class="studio-transport">
      <button data-loop aria-pressed="false"></button>
      <label>Tempo <input type="range" min="50" max="160" value="${score.bpm}" aria-label="Tempo in beats per minute">
        <span><output>${score.bpm}</output> BPM</span></label>
    </div>
    <div class="studio-tools">
      <div data-bars role="group" aria-label="Bars"></div>
      <label><span data-offset></span><select>
        ${Array.from({length:maxFret+1}, (_,i) => `<option value="${i}"></option>`).join('')}
      </select></label>
    </div>
    <div class="studio-roll" role="group">
      <span></span>${Array.from({length:steps}, (_,i) => `<span>${i%2 ? '&amp;' : i/2+1}</span>`).join('')}
      ${tuning.map((pitch, row) => `
        <button data-audition="${row}"></button>
        ${Array.from({length:steps}, (_,i) =>
          `<button class="${i % 2 ? '' : 'downbeat'}" data-cell="${row*steps+i}" tabindex="${row+i === 0 ? 0 : -1}"></button>`).join('')}`).join('')}
    </div>
    <div data-tip role="status"></div>
    <div class="studio-bottom">
      <button data-undo>${icon('M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2')}Undo</button>
      <button data-clear>Clear bar</button>
      <button data-export>${icon('M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5')}Save WAV</button>
    </div>`;
  const get = selector => panel.querySelector(selector);
  const grid = get('.studio-roll');
  const cells = [...grid.querySelectorAll('[data-cell]')];
  const strings = [...grid.querySelectorAll('[data-audition]')];
  const beats = [...grid.querySelectorAll('span')].slice(1);
  const loop = get('[data-loop]');
  const fret = get('select');
  const tempo = get('input');
  const bars = get('[data-bars]');
  const tip = get('[data-tip]');
  const clear = get('[data-clear]');
  const download = get('[data-export]');
  const help = 'Tap to add or remove notes. Stack them for chords.';
  tip.textContent = help;

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(score)); }
    catch { tip.textContent = 'Browser storage unavailable. Save a WAV before leaving.'; }
  }

  function remember() {
    history.push({ bar, bars: structuredClone(score.bars) });
    if (history.length > 40) history.shift();
    tip.textContent = help;
  }

  const hasNotes = measure => measure.some(column => column.some(n => n !== null));
  function controls() {
    const empty = !hasNotes(score.bars[bar]);
    clear.disabled = empty && score.bars.length === 1;
    clear.textContent = empty && score.bars.length > 1 ? 'Remove bar' : 'Clear bar';
    get('[data-undo]').disabled = !history.length;
    download.disabled = exporting || !score.bars.some(hasNotes);
  }

  function drawTransport() {
    loop.innerHTML = cancelLoop
      ? `${icon('M6 6h12v12H6z')}Stop` : `${icon('M6 4v16l13-8z')}Play loop`;
    loop.setAttribute('aria-pressed', String(Boolean(cancelLoop)));
  }

  function drawCell(i) {
    const row = Math.floor(i / steps);
    const beat = i % steps;
    const note = score.bars[bar][beat][row];
    const cell = cells[i];
    const pitch = pitchName(row, note ?? Number(fret.value));
    cell.textContent = note === null ? '' : pitch;
    cell.setAttribute('aria-pressed', String(note !== null));
    cell.setAttribute('aria-label', `Row ${row+1}, step ${beat+1}, ${pitch}`);
  }

  function drawBar() {
    if (bars.childElementCount !== score.bars.length+1) {
      bars.innerHTML = score.bars.map((_,i) =>
        `<button data-bar="${i}" aria-label="Bar ${i+1}">${i+1}</button>`).join('') +
        '<button data-add aria-label="Add bar" title="Add bar">+</button>';
      get('[data-add]').disabled = score.bars.length >= maxBars;
    }
    score.bars.forEach((_,i) => bars.children[i].setAttribute('aria-pressed', String(bar === i)));
    strings.forEach((key,i) => {
      key.textContent = pitchName(i, Number(fret.value));
      key.setAttribute('aria-label', `Preview ${key.textContent}`);
    });
    cells.forEach((_,i) => drawCell(i));
    controls();
  }

  function cursor(page, step) {
    if (page !== bar) {
      bar = page;
      drawBar();
    }
    beats.forEach((el,i) => el.classList.toggle('current', i === step));
    cells.forEach((el,i) => el.classList.toggle('current', i % steps === step));
  }

  function stop() {
    cancelLoop?.();
    cancelLoop = null;
    instrument?.close();
    instrument = null;
    cursor(bar, -1);
    drawTransport();
  }

  function ready() {
    instrument ??= audio.openGuitar(score);
    if (!instrument) tip.textContent = 'Sound is unavailable in this browser.';
    return Boolean(instrument);
  }

  loop.onclick = () => {
    if (cancelLoop) return stop();
    if (!ready()) return;
    cancelLoop = startLoop(instrument, score, cursor);
    drawTransport();
  };
  tempo.oninput = () => {
    score.bpm = Number(tempo.value);
    get('output').value = tempo.value;
    save();
  };
  function drawVoice() {
    const guitar = score.voice === 'guitar';
    get('[data-offset]').textContent = guitar ? 'Fret' : 'Shift';
    fret.setAttribute('aria-label', guitar ? 'Fret' : 'Shift in semitones');
    for (const option of fret.options) {
      option.textContent = guitar ? Number(option.value) || 'Open' : '+' + option.value;
    }
    grid.setAttribute('aria-label', voices[score.voice].label + ' notes');
    drawBar();
  }
  voice.onchange = () => {
    score.voice = voice.value;
    save();
    drawVoice();
    if (!cancelLoop) audition(2);
  };
  fret.onchange = drawBar;
  bars.onclick = e => {
    const target = e.target.closest('button');
    if (!target || target.disabled) return;
    stop();
    if (target.hasAttribute('data-add')) {
      remember();
      bar = score.bars.push(emptyBar()) - 1;
      save();
    } else bar = Number(target.dataset.bar);
    drawBar();
    bars.children[bar].focus({preventScroll:true});
  };

  get('[data-undo]').onclick = () => {
    stop();
    const previous = history.pop();
    score.bars = previous.bars;
    bar = previous.bar;
    save();
    drawBar();
  };
  clear.onclick = () => {
    stop();
    remember();
    if (hasNotes(score.bars[bar])) score.bars[bar] = emptyBar();
    else {
      score.bars.splice(bar, 1);
      bar = Math.min(bar, score.bars.length - 1);
    }
    save();
    drawBar();
  };

  function audition(row) {
    if (ready()) instrument.play(tuning[row] + Number(fret.value), undefined, row);
  }
  function paint(i, value) {
    const row = Math.floor(i / steps);
    score.bars[bar][i % steps][row] = value;
    if (!cancelLoop && value !== null) audition(row);
    drawCell(i);
    controls();
    save();
  }
  function toggle(i) {
    remember();
    const occupied = score.bars[bar][i % steps][Math.floor(i / steps)] !== null;
    const value = occupied ? null : Number(fret.value);
    paint(i, value);
    return value;
  }

  // A drag adds or erases in one undoable stroke.
  grid.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || !e.target.hasAttribute('data-cell')) return;
    const i = Number(e.target.dataset.cell);
    grid.querySelector('[data-cell][tabindex="0"]').tabIndex = -1;
    cells[i].tabIndex = 0;
    grid.setPointerCapture(e.pointerId);
    gesture = { id:e.pointerId, bar, value:toggle(i), seen:new Set([i]) };
  };
  grid.onpointermove = e => {
    if (gesture?.id !== e.pointerId || gesture.bar !== bar) return;
    const cell = document.elementFromPoint(e.clientX, e.clientY);
    const i = Number(cell?.dataset.cell);
    if (!cells[i] || gesture.seen.has(i)) return;
    gesture.seen.add(i);
    paint(i, gesture.value);
  };
  grid.onlostpointercapture = () => { gesture = null; };
  grid.onclick = e => {
    if (e.target.hasAttribute('data-audition')) audition(Number(e.target.dataset.audition));
    if (e.detail === 0 && e.target.hasAttribute('data-cell')) toggle(Number(e.target.dataset.cell));
  };
  grid.onkeydown = e => {
    const i = Number(e.target.dataset.cell);
    const delta = {ArrowRight:1,ArrowLeft:-1,ArrowDown:steps,ArrowUp:-steps}[e.key];
    if (!cells[i] || !delta) return;
    e.preventDefault();
    if (delta === 1 && i % steps === steps-1 || delta === -1 && i % steps === 0) return;
    const target = cells[i+delta];
    if (target) {
      cells[i].tabIndex = -1;
      target.tabIndex = 0;
      target.focus();
    }
  };

  download.onclick = async () => {
    exporting = true;
    controls();
    const sound = score.voice;
    tip.textContent = 'Rendering loop…';
    try {
      const file = await renderTake(score);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = sound === 'guitar' ? 'camp-guitar.wav'
        : 'camp-' + voices[sound].label.toLowerCase().replaceAll(' ', '-') + '.wav';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      tip.textContent = help;
    } catch {
      tip.textContent = 'This browser could not render the WAV.';
    } finally {
      exporting = false;
      controls();
    }
  };
  drawVoice();
  drawTransport();
  return { stop };
}
