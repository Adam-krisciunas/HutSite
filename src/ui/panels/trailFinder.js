import { US_STATE_BY_CODE } from '../../data/usAtlas.js';
import { escapeHtml } from '../../content/markdown.js';

function words(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

// Match in any order across trail data. State codes are whole words, so
// searching for UT doesn't turn up every entry containing "south".
export function findTrails(hikes, query) {
  const terms = words(query);
  return hikes.filter(h => {
    const fields = [h.title, h.area, h.state, h.stateName, h.region, ...(Array.isArray(h.tags) ? h.tags : [])];
    const tokens = words(fields.join(' '));
    return terms.every(term => {
      const code = term.toUpperCase();
      // Keep “de” in “Sangre de Cristo” searchable alongside state codes.
      if (US_STATE_BY_CODE.has(code)) return h.state === code || (terms.length > 1 && tokens.includes(term));
      return tokens.some(word => word.startsWith(term));
    });
  }).sort((a,b) => a.stateName.localeCompare(b.stateName) || a.title.localeCompare(b.title));
}

export const finderMarkup = `
  <div class="atlas-finder" role="search" aria-label="Trail atlas">
    <div class="atlas-find-bar">
      <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
        <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
      </svg>
      <input type="search" data-atlas-search placeholder="Hike, park or state" aria-label="Search hikes" enterkeyhint="search" autocomplete="off" maxlength="100">
      <button type="button" data-atlas-browse aria-expanded="false" aria-controls="atlas-results">Browse</button>
    </div>
    <div id="atlas-results" hidden>
      <p role="status"></p>
      <div class="atlas-matches"></div>
    </div>
  </div>`;

export function mountFinder(container, { hikes, state, onSelect, onModeChange }) {
  const finder = container.querySelector('.atlas-finder');
  const field = finder.querySelector('input');
  const toggle = finder.querySelector('[data-atlas-browse]');
  const results = finder.querySelector('#atlas-results');
  const status = results.querySelector('[role=status]');
  const list = results.querySelector('.atlas-matches');
  const sidebar = container.querySelector('.us-sidebar');
  const stage = container.querySelector('[data-us-atlas-stage]');

  function show(active) {
    state.active = active;
    state.query = active ? field.value : '';
    field.value = state.query;
    toggle.setAttribute('aria-expanded', String(active));
    toggle.textContent = active ? 'Cancel' : 'Browse';
    results.hidden = !active;
    sidebar.hidden = active;
    if (active !== stage.classList.contains('is-searching')) {
      stage.classList.toggle('is-searching', active);
      onModeChange(active);
    }
    const matches = active ? findTrails(hikes, state.query) : [];
    status.textContent = matches.length ? `${matches.length} ${matches.length === 1 ? 'hike' : 'hikes'}` : 'No hikes found.';
    list.innerHTML = matches.map(h => `
      <button type="button" data-atlas-result="${escapeHtml(h.id)}">
        <span class="us-mini-dot ${h.status === 'done' ? 'is-done' : 'is-wishlist'}"></span>
        <span>${escapeHtml(h.title)}
          <small>${escapeHtml(h.area)} · ${escapeHtml(h.state)}<span class="sr-only"> · ${h.status === 'done' ? 'Completed' : 'Planned'}</span></small>
        </span>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>
      </button>`).join('');
    const ids = new Set(matches.map(h => h.id));
    const states = new Set(matches.map(h => h.state));
    for (const pin of stage.querySelectorAll('[data-us-hike]')) {
      pin.classList.toggle('is-muted', active && !ids.has(pin.dataset.usHike));
    }
    for (const path of stage.querySelectorAll('.has-done,.has-wishlist')) {
      path.classList.toggle('is-muted', active && !states.has(path.dataset.usState));
    }
  }

  function choose(button) {
    if (!button) return;
    onSelect(button.dataset.atlasResult);
  }

  field.oninput = () => show(true);
  toggle.onclick = () => show(!state.active);
  list.onclick = e => choose(e.target.closest('[data-atlas-result]'));
  finder.onkeydown = e => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Escape' && state.active) {
      e.stopPropagation();
      e.preventDefault();
      show(false);
      field.focus();
    } else if (e.key === 'Enter' && e.target === field) {
      e.preventDefault();
      if (state.active) choose(list.firstElementChild);
      else show(true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!state.active) show(true);
      const current = e.target.closest('[data-atlas-result]');
      const next = e.key === 'ArrowDown'
        ? (current ? current.nextElementSibling : list.firstElementChild)
        : (current ? current.previousElementSibling : list.lastElementChild);
      (next || field).focus();
    }
  };
  if (state.active) {
    field.value = state.query;
    show(true);
  }
}

export function enableHikeLink(container, id) {
  const copy = container.querySelector('[data-hike-copy]');
  const field = container.querySelector('[data-hike-url]');
  copy.onclick = async () => {
    // Only a public hike ID travels in the link. Drop transient query parameters.
    const link = location.origin + location.pathname + '#map/hike/' + encodeURIComponent(id);
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = 'Copied';
      setTimeout(() => { copy.textContent = 'Copy link'; }, 1800);
    } catch {
      field.hidden = false;
      field.value = link;
      field.focus();
      field.select();
    }
  };
}
