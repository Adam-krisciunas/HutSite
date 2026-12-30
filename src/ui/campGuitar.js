import { piano } from './piano.js';
import { tuning } from '../interaction/guitarScore.js';
import { guitarStudio } from './guitarStudio.js';
import '../styles/guitar.css';
import '../styles/piano.css';

// String numbers here follow the displayed rows, from the thickest down.
const names = ['E', 'A', 'D', 'G', 'B', 'E'];
const tunes = [
  [1, 3, 4],
  [2, 4, 5, 4],
  [1, 3, 4, 5, 3],
  [3, 5, 6, 5, 4, 5],
  [2, 4, 5, 4, 3, 5, 4],
  [1, 3, 4, 5, 6, 5, 4, 3],
];

export function campGuitar(audio) {
  const dialog = document.createElement('dialog');
  dialog.className = 'guitar';
  dialog.setAttribute('aria-labelledby', 'guitar-title');
  dialog.innerHTML = `
    <header>
      <h2 id="guitar-title">Acoustic guitar</h2>
      <select data-voice aria-label="Studio instrument" hidden></select>
      <div role="tablist" aria-label="Instrument mode">
        <button role="tab" id="strings-tab" aria-controls="strings-panel" aria-selected="true">Guitar</button>
        <button role="tab" id="piano-tab" aria-controls="piano-panel" aria-selected="false" tabindex="-1">Piano</button>
        <button role="tab" id="studio-tab" aria-controls="studio-panel" aria-selected="false" tabindex="-1">Studio</button>
      </div>
      <button data-close aria-label="Close instruments" autofocus>×</button>
    </header>
    <div id="strings-panel" role="tabpanel" aria-labelledby="strings-tab">
    <div class="guitar-top">
      <strong data-phase></strong>
      <div data-steps aria-hidden="true"></div>
    </div>
    <div class="soundboard" role="group" aria-label="Guitar strings">
      <div class="rosette" aria-hidden="true"></div>
      <div class="fingerboard" aria-hidden="true"></div>
      <div class="bridge" aria-hidden="true"></div>
      ${names.map((name, i) => `
        <button data-string="${i+1}" aria-label="${['Low E','A','D','G','B','High E'][i]} · key ${i+1}"
          aria-keyshortcuts="${i+1}" style="--gauge:${3.6-i*.51}px">
          <kbd>${i+1}</kbd><i></i><b>${name}</b>
        </button>`).join('')}
    </div>
    <p data-prompt role="status"></p>
    <footer></footer>
    </div>
    <div id="piano-panel" role="tabpanel" aria-labelledby="piano-tab" hidden></div>
    <div id="studio-panel" role="tabpanel" aria-labelledby="studio-tab" hidden></div>`;
  document.body.append(dialog);

  const tabs = [...dialog.querySelectorAll('[role=tab]')];
  const panels = [...dialog.querySelectorAll('[role=tabpanel]')];
  const voice = dialog.querySelector('[data-voice]');
  const title = dialog.querySelector('h2');
  let studio, keys;
  const board = dialog.querySelector('.soundboard');
  const strings = [...board.querySelectorAll('button')];
  const phase = dialog.querySelector('[data-phase]');
  const prompt = dialog.querySelector('[data-prompt]');
  const steps = dialog.querySelector('[data-steps]');
  const actions = dialog.querySelector('footer');
  const flashes = new Map();
  let instrument, timer, mode, round, tune, matched;

  function progress(count) {
    steps.innerHTML = tune.map((note,i) =>
      `<span class="${i < count ? 'filled' : ''}">${i < count ? note : ''}</span>`).join('');
  }

  function buttons(markup) {
    const restore = actions.contains(document.activeElement);
    actions.innerHTML = markup;
    if (restore) {
      const target = actions.querySelector('button:last-child:enabled') || actions.firstElementChild;
      target.focus({ preventScroll: true });
    }
  }
  const back = '<button data-free>Free play</button>';
  const replay = '<button data-replay>Replay</button>';

  function free() {
    clearTimeout(timer);
    mode = 'free';
    round = 0;
    tune = [];
    phase.textContent = 'Free play';
    progress(0);
    prompt.textContent = 'Pluck a string, swipe to strum or use keys 1–6.';
    buttons('<button data-write>Make a tune</button><button data-match>Match a tune</button>');
  }

  function sound(note, wrong = false) {
    instrument ??= audio.openGuitar();
    instrument?.play(tuning[note-1]);
    if (!instrument && mode === 'free') prompt.textContent = 'Sound is unavailable in this browser.';
    const string = strings[note-1];
    clearTimeout(flashes.get(string));
    string.classList.toggle('wrong', wrong);
    string.classList.add('plucked');
    flashes.set(string, setTimeout(() => string.classList.remove('plucked','wrong'), 300));
  }

  function listen() {
    clearTimeout(timer);
    mode = 'listen';
    matched = 0;
    let i = 0;
    phase.textContent = round < 0 ? 'Your tune' : `Tune ${round+1} of ${tunes.length}`;
    // Unlock sound while the click is still a user gesture.
    instrument ??= audio.openGuitar();
    prompt.textContent = instrument ? 'Listen and watch the strings.' : 'Sound unavailable. Watch the strings.';
    buttons(back + '<button disabled>Listening…</button>');
    progress(0);
    function next() {
      if (!dialog.open) return;
      if (i < tune.length) {
        sound(tune[i++]);
        progress(i);
        timer = setTimeout(next, 555);
      } else {
        mode = 'repeat';
        progress(0);
        prompt.textContent = 'Your turn. Play the same notes at your own pace.';
        buttons(back + replay);
      }
    }
    timer = setTimeout(next, 350);
  }

  function play(note) {
    if (mode === 'listen' || !dialog.open) return;
    if (mode === 'write') {
      sound(note);
      tune.push(note);
      progress(tune.length);
      actions.querySelector('[data-replay]').disabled = tune.length < 2;
      if (tune.length === 8) listen();
      return;
    }
    if (mode !== 'repeat') return sound(note);
    if (note !== tune[matched]) {
      sound(note, true);
      prompt.textContent = `Try note ${matched+1} again, or replay the tune.`;
      return;
    }
    sound(note);
    progress(++matched);
    if (matched < tune.length) {
      prompt.textContent = `${matched} of ${tune.length} matched.`;
      return;
    }
    mode = 'won';
    const last = round === tunes.length-1;
    prompt.textContent = last ? 'All six tunes matched.' : 'Tune matched!';
    buttons(back + (round < 0 ? replay :
      `<button data-next>${last ? 'Play again' : 'Next tune'}</button>`));
  }

  actions.onclick = event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const d = button.dataset;
    if ('free' in d) return free();
    if ('write' in d) {
      mode = 'write';
      round = -1;
      phase.textContent = 'Make a tune';
      prompt.textContent = 'Play 2–8 notes, then try to match them.';
      buttons(back + '<button data-replay disabled>Match mine</button>');
      return;
    }
    if ('next' in d) round = (round+1) % tunes.length;
    if ('next' in d || 'match' in d) tune = tunes[round];
    listen();
  };

  // Pointer capture keeps a strum going between rows, even on touchscreens.
  const fingers = new Map();
  board.onpointerdown = event => {
    if (event.button !== 0) return;
    const note = Number(event.target.closest('button')?.dataset.string);
    if (!note) return;
    board.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, note);
    play(note);
  };
  board.onpointermove = event => {
    const previous = fingers.get(event.pointerId);
    if (!previous) return;
    const rect = board.getBoundingClientRect();
    const row = Math.floor(6 * (event.clientY - rect.top) / rect.height) + 1;
    const note = Math.max(1, Math.min(6, row));
    if (previous === note) return;
    // Include strings skipped between two fast pointer samples.
    const direction = Math.sign(note - previous);
    for (let i = previous; i !== note; i += direction) play(i + direction);
    fingers.set(event.pointerId, note);
  };
  board.onlostpointercapture = e => fingers.delete(e.pointerId);
  board.onclick = event => {
    const button = event.target.closest('button');
    if (button && event.detail === 0) play(Number(button.dataset.string));
  };
  function releaseStrings() {
    clearTimeout(timer);
    fingers.clear();
    flashes.forEach((id, el) => {
      clearTimeout(id);
      el.classList.remove('plucked','wrong');
    });
    flashes.clear();
    instrument?.close();
    instrument = null;
  }

  function switchTab(index) {
    if (!panels[index].hidden) return;
    if (!panels[0].hidden) releaseStrings();
    if (!panels[1].hidden) keys.stop();
    if (!panels[2].hidden) studio.stop();
    if (index === 0 && mode === 'listen') listen();
    if (index === 1) keys ??= piano(panels[1], audio);
    if (index === 2) studio ??= guitarStudio(panels[2], audio, voice);
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    title.hidden = index === 2;
    voice.hidden = index !== 2;
    title.textContent = ['Acoustic guitar', 'Grand piano', 'Camp studio'][index];
    dialog.classList.toggle('in-studio', index === 2);
    dialog.classList.toggle('in-piano', index === 1);
    tabs[index].focus({ preventScroll:true });
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => switchTab(i);
    tab.onkeydown = e => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault();
      const next = i + (e.key === 'ArrowLeft' ? -1 : 1);
      switchTab(e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length-1 : (next+tabs.length)%tabs.length);
    };
  });

  dialog.onkeydown = event => {
    event.stopPropagation();
    if (panels[0].hidden || event.altKey || event.ctrlKey || event.metaKey || !/^[1-6]$/.test(event.key)) return;
    event.preventDefault();
    if (!event.repeat) play(Number(event.key));
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      dialog.close();
  };
  dialog.onclose = () => {
    releaseStrings();
    studio?.stop();
    keys?.stop();
    tune = [];
  };
  return { dialog, open() {
    if (!dialog.open) {
      free();
      switchTab(0);
      dialog.showModal();
    }
    return true;
  } };
}
