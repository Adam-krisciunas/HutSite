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
    const isCrit20 = !state.rolling && face === 20;
    const isCrit1 = !state.rolling && face === 1;
    const daily = state.dailyRoll;
    const dailyEntry = daily ? entryByRoll.get(Number(daily.roll)) : null;
    const hasDailyToday = Boolean(daily && daily.date === getTodayDateKey());

    const historyHtml = state.rollHistory.length
      ? state.rollHistory
          .map(
            (val) =>
              `<span class="roll-pill${val === 20 ? ' is-crit-pill' : ''}">d20 → ${escapeHtml(String(val))}</span>`
          )
          .join('')
      : `<span class="resume-meta">Cast the die into the leather tray.</span>`;

    const buttonLabel = state.rolling
      ? 'Rolling in tray…'
      : hasDailyToday
        ? 'Roll Again'
        : 'Roll Daily D20';

    container.innerHTML = `
      <div class="dice-dock-card">
        <div class="dice-dock-top">
          <div class="dice-stamp${isCrit20 ? ' is-crit-20' : ''}${isCrit1 ? ' is-crit-1' : ''}" aria-live="polite">
            <span class="dice-stamp-label">${state.rolling ? 'IN PLAY' : 'FACE UP'}</span>
            <span class="dice-stamp-num" data-dice-value>${state.rolling ? '—' : face ? escapeHtml(String(face)) : '20'}</span>
          </div>

          <div class="dice-dock-actions">
            <button
              class="btn-ember dice-roll-cta"
              type="button"
              data-roll-d20
              ${state.rolling ? 'disabled aria-busy="true"' : ''}
            >
              ${buttonLabel}
            </button>
            <span class="dice-tray-hint">
              ${state.rolling ? 'Watch the 3D die tumble across the felt…' : 'Press R or click above to roll'}
            </span>
          </div>
        </div>

        ${
          hasDailyToday
            ? `
              <div class="daily-roll-banner">
                <div>
                  <span class="panel-kicker" style="margin:0;">DAILY ROLL · ${escapeHtml(daily.date)}</span>
                  <div class="daily-roll-summary">
                    <strong>d20 → ${escapeHtml(String(daily.roll))}</strong>
                    ${dailyEntry?.tag ? ` · <span>${escapeHtml(dailyEntry.tag)}</span>` : ''}
                  </div>
                </div>
                ${
                  face !== daily.roll && !state.rolling
                    ? `<button class="btn-ghost" type="button" data-view-daily style="min-height:30px; padding:3px 9px; font-size:0.72rem;">View Daily</button>`
                    : `<span class="chip">Logged</span>`
                }
              </div>
            `
            : `
              <div class="daily-roll-banner daily-roll-banner--ready">
                <span class="panel-kicker" style="margin:0;">DAILY ROLL READY</span>
                <span class="resume-meta">Your first roll today locks in your daily note.</span>
              </div>
            `
        }

        <div class="oracle-card">
          <div class="resume-item-head" style="margin-bottom:8px;">
            <span class="panel-kicker" style="margin:0;">
              ${state.rolling ? 'TUMBLING IN TRAY' : entry ? escapeHtml(entry.tag || 'FIELD ORACLE') : 'LEATHER TRAY ORACLE'}
            </span>
            ${
              isCrit20
                ? `<span class="chip" data-crit-badge>Natural 20</span>`
                : ''
            }
            ${
              isCrit1
                ? `<span class="chip">Natural 1</span>`
                : ''
            }
          </div>

          <p class="resume-summary" style="margin-bottom:14px;" data-oracle-text>
            ${
              state.rolling
                ? 'The twenty-sided die bounces across its edges inside the leather tray…'
                : entry
                  ? escapeHtml(entry.text)
                  : 'Roll the physical d20 in the stitched leather tray on the cedar stump for today’s campfire note.'
            }
          </p>

          <div class="panel-section-title" style="margin-bottom:6px;">Recent Rolls</div>
          <div class="roll-history" data-roll-history>
            ${historyHtml}
          </div>
        </div>
      </div>
    `;

    const rollBtn = container.querySelector('[data-roll-d20]');
    if (rollBtn) {
      rollBtn.addEventListener('click', () => {
        if (state.rolling) return;
        onRoll?.();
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
