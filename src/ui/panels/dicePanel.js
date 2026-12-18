import { escapeHtml } from '../../content/markdown.js';

const DAILY_ROLL_STORAGE_KEY = 'hutsite.dailyRoll.v1';

function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadDailyRoll() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DAILY_ROLL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.date === getTodayDateKey() &&
      Number.isInteger(parsed.roll) &&
      parsed.roll >= 1 &&
      parsed.roll <= 20
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveDailyRoll(rollValue) {
  const val = Number(rollValue);
  if (!Number.isInteger(val) || val < 1 || val > 20) return null;
  const record = { date: getTodayDateKey(), roll: val };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DAILY_ROLL_STORAGE_KEY, JSON.stringify(record));
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
  return record;
}

/**
 * Render the compact stitched-leather D20 Tray Card docked beside the live 3D leather dice tray.
 * Watching the real 3D icosahedron tumble across its edges & zooming onto the settled face happens
 * directly on the 3D stump canvas — no fake 2D number-flipping overlay.
 */
export function renderDicePanel(
  container,
  { diceData, lastRoll = null, rollHistory = [], rolling = false, dailyRoll = null, onRoll }
) {
  if (!container) return { update() {}, dispose() {} };

  const entries = Array.isArray(diceData?.entries) ? diceData.entries : [];
  const entryByRoll = new Map(entries.map((e) => [Number(e.roll), e]));

  let state = {
    lastRoll: lastRoll ?? dailyRoll?.roll ?? null,
    rollHistory: [...rollHistory],
    rolling: Boolean(rolling),
    dailyRoll: dailyRoll || loadDailyRoll(),
  };

  const render = () => {
    const face = state.lastRoll;
    const entry = !state.rolling && face ? entryByRoll.get(Number(face)) : null;
    const daily = state.dailyRoll;
    const previous = state.rollHistory.map((value) => `
      <button class="roll-pill${value === 20 ? ' is-crit-pill' : ''}" type="button" data-recall="${Number(value)}"
        aria-label="Read roll ${Number(value)}" ${state.rolling ? 'disabled' : ''}>${Number(value)}</button>
    `).join('');
    const restore = container.contains(document.activeElement);
    const reviewing = state.rollHistory.length && state.rollHistory[0] !== face;
    const label = state.rolling ? 'Rolling…' : face ? 'Roll again' : 'Roll the D20';
    container.innerHTML = `
      <div class="dice-dock-card">
        <div class="dice-dock-top">
          <div class="dice-stamp${face === 20 && entry ? ' is-crit-20' : ''}">
            <svg viewBox="0 0 72 76" fill="none" stroke="currentColor" aria-hidden="true">
              <path d="M36 2 69 20v36L36 74 3 56V20ZM3 20 36 13 69 20 58 53 36 74 14 53 3 20M14 53 36 13 58 53ZM36 2v11M3 56l11-3m44 0 11 3"/>
            </svg>
            <span class="dice-stamp-num" data-dice-value>${state.rolling || !face ? '·' : Number(face)}</span>
          </div>
          <div class="dice-dock-actions">
            <button class="btn-ember dice-roll-cta" type="button" data-roll-d20
              ${state.rolling ? 'aria-disabled="true" aria-busy="true"' : ''}>${label}</button>
            <span class="dice-tray-hint">Press R to roll</span>
          </div>
        </div>
        <div class="oracle-card" role="status">
          ${entry ? `<span class="panel-kicker" ${face === 20 ? 'data-crit-badge' : ''}>${reviewing ? 'Earlier roll · ' : ''}${escapeHtml(entry.tag)}</span>` : ''}
          <p class="resume-summary" data-oracle-text>${state.rolling ? 'The die is in the air…' : entry
            ? escapeHtml(entry.text) : 'Your first roll each day saves a note here. Roll again as often as you like.'}</p>
        </div>
        ${daily ? `<div class="daily-roll-banner">
          <span class="daily-roll-summary">Today’s roll · ${Number(daily.roll)}</span>
          ${face !== daily.roll && !state.rolling ? '<button class="btn-ghost" type="button" data-view-daily>Read again</button>' : ''}
        </div>` : ''}
        ${previous ? `<div class="roll-history" data-roll-history aria-label="Recent rolls">
          <span class="resume-meta">Recent</span>${previous}
        </div>` : ''}
      </div>
    `;

    const rollBtn = container.querySelector('[data-roll-d20]');
    if (rollBtn) {
      rollBtn.addEventListener('click', () => {
        if (state.rolling) return;
        onRoll?.();
      });
    }

    if (restore) {
      container.scrollTop = 0;
      rollBtn.focus({ preventScroll: true });
    }
    for (const btn of container.querySelectorAll('[data-recall]')) {
      btn.addEventListener('click', () => {
        state.lastRoll = Number(btn.dataset.recall);
        render();
      });
    }

    const viewDailyBtn = container.querySelector('[data-view-daily]');
    if (viewDailyBtn && daily) {
      viewDailyBtn.addEventListener('click', () => {
        state = { ...state, lastRoll: daily.roll };
        render();
      });
    }
  };

  render();

  return {
    update(nextState = {}) {
      state = {
        ...state,
        ...nextState,
        rolling: nextState.rolling !== undefined ? Boolean(nextState.rolling) : state.rolling,
        rollHistory: Array.isArray(nextState.rollHistory)
          ? [...nextState.rollHistory]
          : state.rollHistory,
        dailyRoll: nextState.dailyRoll !== undefined ? nextState.dailyRoll : state.dailyRoll,
      };
      render();
    },
    dispose() {},
  };
}
