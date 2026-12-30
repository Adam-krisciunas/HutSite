// A bookmark is written only on request. Keep it independent of the address
// so following a link always starts at the beginning of the essay.
const storageKey = slug => 'hutsite.reading.v1.' + slug;
const fraction = value => Number.isFinite(value) && value >= 0 && value <= 1;

export function readPlace(slug) {
  try {
    const place = JSON.parse(localStorage.getItem(storageKey(slug)));
    if (fraction(place?.ratio) && Number.isSafeInteger(place.block) &&
        place.block >= -1 && fraction(place.part)) return place;
  } catch { /* Storage may be blocked, or the entry may have been damaged. */ }
  return null;
}

// The paragraph and the fraction through it survive changes in wrapping,
// type size and cover art. Keep the scroll ratio for edits and the two ends.
export function capturePlace(y, length, starts) {
  const ratio = length > 0 ? Math.max(0, Math.min(1, y / length)) : 0;
  if (ratio > 0 && ratio < 1) {
    for (let i = 0; i < starts.length - 1; i++) {
      if (starts[i] <= y && starts[i + 1] > y) {
        return { ratio, block: i, part: (y - starts[i]) / (starts[i + 1] - starts[i]) };
      }
    }
  }
  return { ratio, block: -1, part: 0 };
}

export function restorePlace({ ratio, block, part }, length, starts) {
  if (block < 0 || block >= starts.length - 1) return length * ratio;
  const y = starts[block] + part * (starts[block + 1] - starts[block]);
  return Math.max(0, Math.min(length, y));
}

const ribbon = `<svg viewBox="0 0 16 20" aria-hidden="true" width="14" height="18">
  <path d="M2 2h12v16l-6-4-6 4Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
</svg>`;
const percent = place => Math.round(place.ratio * 100) + '%';

export function resumeLabel(slug) {
  const place = readPlace(slug);
  if (!place) return '';
  return `<span class="reading-resume no-print">${ribbon}${place.ratio ? 'Resume · ' + percent(place) : 'Bookmarked'}</span>`;
}

export function bindReadingPlace(container, slug, resume) {
  const bar = container.querySelector('.journal-folio-bar');
  const progress = bar.querySelector('.read-progress');
  const article = container.querySelector('.writing-article');
  const tools = document.createElement('div');
  tools.className = 'reading-tools';
  tools.innerHTML = `
    <button type="button" data-place>${ribbon}<span></span></button>
    <button type="button" data-clear-place aria-label="Clear bookmark" title="Clear bookmark" hidden>Clear</button>
    <span class="sr-only" role="status"></span>`;
  bar.append(tools);
  const save = tools.querySelector('[data-place]');
  const label = save.querySelector('span');
  const clear = tools.querySelector('[data-clear-place]');
  const status = tools.querySelector('[role=status]');
  let place = readPlace(slug);
  let length, target, atMark;

  // Read untransformed page coordinates, even during the page-turn animation.
  function blockStarts() {
    const prose = article.querySelector('.writing-prose');
    const inset = bar.offsetHeight;
    function start(el) {
      let top = -inset;
      for (; el && el !== container; el = el.offsetParent) top += el.offsetTop;
      return top;
    }
    return [...Array.from(prose.children, start), start(prose) + prose.offsetHeight];
  }

  function update() {
    const y = container.scrollTop;
    const ratio = length ? Math.min(1, Math.max(0, y / length)) : 1;
    progress.style.transform = `scaleX(${ratio})`;
    const here = !!place && Math.abs(y - target) < 2;
    if (here === atMark) return;
    atMark = here;
    save.setAttribute('aria-disabled', String(here));
    if (!place) {
      label.textContent = 'Save place';
      save.title = 'Bookmark this spot in this browser';
    } else if (here) {
      label.textContent = 'Saved';
      save.title = 'Bookmarked in this browser';
    } else {
      label.textContent = place.ratio ? 'Resume · ' + percent(place) : 'Go to start';
      save.title = 'Go to bookmark';
    }
  }

  function measure(restore = false) {
    length = Math.max(0, container.scrollHeight - container.clientHeight);
    clear.hidden = !place;
    if (place) {
      target = restorePlace(place, length, blockStarts());
      if (restore) container.scrollTop = target;
    }
    atMark = undefined;
    update();
  }

  function change(next) {
    try {
      if (next) localStorage.setItem(storageKey(slug), JSON.stringify(next));
      else localStorage.removeItem(storageKey(slug));
    } catch {
      label.textContent = next ? 'Save failed' : 'Clear failed';
      status.textContent = 'Browser storage unavailable.';
      return;
    }
    place = next;
    measure();
    status.textContent = next ? 'Place saved in this browser.' : 'Bookmark cleared.';
  }

  save.onclick = () => {
    if (!place) change(capturePlace(container.scrollTop, length, blockStarts()));
    else if (!atMark) {
      container.scrollTop = target;
      container.focus({ preventScroll: true });
      update();
    }
  };
  clear.onclick = () => {
    change(null);
    save.focus({ preventScroll: true });
  };

  measure(resume);
  container.addEventListener('scroll', update, { passive: true });
  // Images and fonts can finish loading after the visitor has opened the page.
  const resize = window.ResizeObserver && new ResizeObserver(() => measure(atMark));
  resize?.observe(article);
  resize?.observe(container);
  return () => {
    resize?.disconnect();
    container.removeEventListener('scroll', update);
  };
}
