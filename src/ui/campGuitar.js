// String numbers here follow the displayed rows, from the thickest down.
const tuning = [40, 45, 50, 55, 59, 64];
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
      <button data-close aria-label="Put guitar down" autofocus>×</button>
    </header>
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
    <footer></footer>`;
  document.body.append(dialog);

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
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.altKey || event.ctrlKey || event.metaKey || !/^[1-6]$/.test(event.key)) return;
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
    clearTimeout(timer);
    fingers.clear();
    flashes.forEach((id, el) => {
      clearTimeout(id);
      el.classList.remove('plucked','wrong');
    });
    flashes.clear();
    tune = [];
    instrument?.close();
    instrument = null;
  };
  return { dialog, open() {
    if (!dialog.open) {
      free();
      dialog.showModal();
    }
    return true;
  } };
}
