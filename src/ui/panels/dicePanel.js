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

function buildD20SvgMarkup(displayText) {
  return `
    <svg class="d20-svg" viewBox="0 0 140 140" aria-hidden="true">
      <defs>
        <linearGradient id="d20-body-grad" x1="18%" y1="10%" x2="86%" y2="92%">
          <stop offset="0%" stop-color="#2b3d35" />
          <stop offset="52%" stop-color="#17241f" />
          <stop offset="100%" stop-color="#0b1310" />
        </linearGradient>
        <linearGradient id="d20-face-grad" x1="25%" y1="12%" x2="78%" y2="88%">
          <stop offset="0%" stop-color="#364a40" />
          <stop offset="100%" stop-color="#16221d" />
        </linearGradient>
        <linearGradient id="d20-crit-grad" x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stop-color="#5d3618" />
          <stop offset="55%" stop-color="#2f1c0e" />
          <stop offset="100%" stop-color="#160d07" />
        </linearGradient>
      </defs>

      <!-- Outer hexagon silhouette of icosahedron -->
      <polygon
        class="d20-shell"
        points="70,8 124,39 124,101 70,132 16,101 16,39"
        fill="url(#d20-body-grad)"
        stroke="rgba(244,174,100,0.68)"
        stroke-width="2.2"
        stroke-linejoin="round"
      />

      <!-- Facet ridges connecting outer vertices to central face -->
      <g class="d20-ridges" stroke="rgba(244,174,100,0.34)" stroke-width="1.35" fill="none" stroke-linejoin="round">
        <line x1="70" y1="8" x2="70" y2="33" />
        <line x1="70" y1="8" x2="36" y2="90" />
        <line x1="70" y1="8" x2="104" y2="90" />
        <line x1="124" y1="39" x2="70" y2="33" />
        <line x1="124" y1="39" x2="104" y2="90" />
        <line x1="16" y1="39" x2="70" y2="33" />
        <line x1="16" y1="39" x2="36" y2="90" />
        <line x1="124" y1="101" x2="104" y2="90" />
        <line x1="16" y1="101" x2="36" y2="90" />
        <line x1="70" y1="132" x2="36" y2="90" />
        <line x1="70" y1="132" x2="104" y2="90" />
      </g>

      <!-- Center front equilateral triangle face -->
      <polygon
        class="d20-center-face"
        points="70,33 104,90 36,90"
        fill="url(#d20-face-grad)"
        stroke="rgba(244,174,100,0.58)"
        stroke-width="1.6"
        stroke-linejoin="round"
      />

      <!-- Engraved numeral -->
      <text
        class="d20-numeral"
        data-dice-svg-value
        x="70"
        y="72"
        text-anchor="middle"
        dominant-baseline="central"
      >${escapeHtml(displayText)}</text>
    </svg>
  `;
}

/**
 * Render the D20 Campfire Oracle panel with animated tumbling SVG d20 and persistent Daily Roll.
 * Returns a controller with `update(nextState)` and `dispose()`.
 */
export function renderDicePanel(
  container,
  { diceData, lastRoll = null, rollHistory = [], rolling = false, dailyRoll = null, onRoll }
) {
  if (!container) return { update() {}, dispose() {} };

  const entries = Array.isArray(diceData?.entries) ? diceData.entries : [];
  const entryByRoll = new Map(entries.map((e) => [Number(e.roll), e]));

  let shuffleTimer = null;
  let justLanded = false;
  let disposed = false;

  const stopShuffle = () => {
    if (shuffleTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(shuffleTimer);
      shuffleTimer = null;
    }
  };

  let state = {
    lastRoll: lastRoll ?? dailyRoll?.roll ?? null,
    rollHistory: [...rollHistory],
    rolling: Boolean(rolling),
    dailyRoll: dailyRoll || loadDailyRoll(),
  };

  const startShuffle = () => {
    stopShuffle();
    if (typeof window === 'undefined') return;
    let tick = 0;
    shuffleTimer = window.setInterval(() => {
      if (disposed || !state.rolling) {
        stopShuffle();
        return;
      }
      tick += 1;
      const randFace = String(1 + Math.floor(Math.random() * 20));
      const svgVal = container.querySelector('[data-dice-svg-value]');
      const srVal = container.querySelector('[data-dice-value]');
      if (svgVal) svgVal.textContent = randFace;
      if (srVal) srVal.textContent = randFace;
      if (tick > 24) stopShuffle();
    }, 65);
  };

  const render = () => {
    if (disposed) return;

    const face = state.lastRoll;
    const entry = !state.rolling && face ? entryByRoll.get(Number(face)) : null;
    const isCrit20 = !state.rolling && face === 20;
    const isCrit1 = !state.rolling && face === 1;
    const daily = state.dailyRoll;
    const dailyEntry = daily ? entryByRoll.get(Number(daily.roll)) : null;
    const hasDailyToday = Boolean(daily && daily.date === getTodayDateKey());

    const dieClasses = [
      'd20-die-wrap',
      state.rolling ? 'is-rolling' : '',
      !state.rolling && justLanded ? 'is-settled' : '',
      isCrit20 ? 'is-crit-20' : '',
      isCrit1 ? 'is-crit-1' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const readoutClasses = [
      'dice-readout',
      'dice-readout--icosahedron',
      state.rolling ? 'is-rolling' : '',
      isCrit20 ? 'is-crit-20' : '',
      isCrit1 ? 'is-crit-1' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const historyHtml = state.rollHistory.length
      ? state.rollHistory
          .map(
            (val) =>
              `<span class="roll-pill"${val === 20 ? ' style="border-color:var(--border-warm); color:var(--ember-bright);"' : ''}>d20 → ${escapeHtml(String(val))}</span>`
          )
          .join('')
      : `<span class="resume-meta">No rolls yet — cast the die for your daily roll.</span>`;

    const displayFace = state.rolling
      ? String(1 + Math.floor(Math.random() * 20))
      : face
        ? String(face)
        : '20';

    const buttonLabel = state.rolling
      ? 'Rolling…'
      : hasDailyToday
        ? 'Roll Again'
        : 'Roll Daily D20';

    container.innerHTML = `
      <div class="dice-panel-stage">
        <div class="dice-tray-col">
          <div class="${readoutClasses}" aria-live="polite">
            <div class="d20-stage-arena">
              <div class="${dieClasses}">
                ${buildD20SvgMarkup(displayFace)}
              </div>
              <div class="d20-shadow${state.rolling ? ' is-rolling' : ''}" aria-hidden="true"></div>
            </div>
            <span class="dice-sr-value" data-dice-value>${face ? escapeHtml(String(face)) : 'D20'}</span>
            <span class="panel-kicker" style="margin:6px 0 0;">
              ${state.rolling ? 'TUMBLING…' : hasDailyToday && face === daily.roll ? 'TODAY’S DAILY ROLL' : face ? `ROLLED ${face}` : 'READY TO ROLL'}
            </span>
          </div>

          <button
            class="btn-ember"
            type="button"
            data-roll-d20
            ${state.rolling ? 'disabled aria-busy="true"' : ''}
          >
            ${buttonLabel}
          </button>
        </div>

        <div class="oracle-card">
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
                      ? `<button class="btn-ghost" type="button" data-view-daily style="min-height:32px; padding:4px 10px; font-size:0.74rem;">View Daily</button>`
                      : `<span class="chip" style="border-color:var(--border-warm); color:var(--ember-bright);">Logged Today</span>`
                  }
                </div>
              `
              : `
                <div class="daily-roll-banner daily-roll-banner--ready">
                  <span class="panel-kicker" style="margin:0; color:var(--ember-bright);">DAILY ROLL AVAILABLE</span>
                  <span class="resume-meta">Cast the d20 to lock in today’s campfire reading.</span>
                </div>
              `
          }

          <div class="resume-item-head" style="margin-bottom:8px;">
            <span class="panel-kicker" style="margin:0;">
              ${state.rolling ? 'CASTING THE DIE' : entry ? escapeHtml(entry.tag || 'CAMPFIRE ORACLE') : 'CAMPFIRE ORACLE'}
            </span>
            ${
              isCrit20
                ? `<span class="chip" data-crit-badge style="border-color:var(--border-warm-strong); color:var(--ember-bright);">Natural 20 · Ember Burst</span>`
                : ''
            }
            ${
              isCrit1
                ? `<span class="chip" style="border-color:var(--border-strong);">Natural 1 · Slow Down</span>`
                : ''
            }
          </div>

          <p class="resume-summary" style="margin-bottom:14px;" data-oracle-text>
            ${
              state.rolling
                ? 'The twenty-sided die bounces across the stitched leather tray…'
                : entry
                  ? escapeHtml(entry.text)
                  : 'Roll the twenty-sided die for your daily campfire reading — a field note, philosophy reminder, or quiet trail omen.'
            }
          </p>

          <div class="panel-section-title" style="margin-bottom:8px;">Recent Rolls</div>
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
        justLanded = false;
        state = { ...state, lastRoll: daily.roll };
        render();
      });
    }

    if (state.rolling) {
      startShuffle();
    } else {
      stopShuffle();
    }
  };

  render();

  return {
    update(nextState = {}) {
      const wasRolling = state.rolling;
      const nextRolling =
        nextState.rolling !== undefined ? Boolean(nextState.rolling) : state.rolling;
      justLanded = wasRolling && !nextRolling;

      state = {
        ...state,
        ...nextState,
        rolling: nextRolling,
        rollHistory: Array.isArray(nextState.rollHistory)
          ? [...nextState.rollHistory]
          : state.rollHistory,
        dailyRoll: nextState.dailyRoll !== undefined ? nextState.dailyRoll : state.dailyRoll,
      };
      render();
    },
    dispose() {
      disposed = true;
      stopShuffle();
    },
  };
}
