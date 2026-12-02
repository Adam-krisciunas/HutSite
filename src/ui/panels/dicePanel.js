import { escapeHtml } from '../../content/markdown.js';

/**
 * Render the D20 Campfire Oracle panel (from the 3D D20 in leather dice tray prop).
 * Returns a small update controller so external rolls (hotkey R / API) sync live.
 */
export function renderDicePanel(
  container,
  { diceData, lastRoll = null, rollHistory = [], rolling = false, onRoll }
) {
  if (!container) return { update() {} };

  const entries = Array.isArray(diceData?.entries) ? diceData.entries : [];
  const entryByRoll = new Map(entries.map((e) => [Number(e.roll), e]));

  let state = {
    lastRoll,
    rollHistory: [...rollHistory],
    rolling: Boolean(rolling),
  };

  const render = () => {
    const face = state.lastRoll;
    const entry = face ? entryByRoll.get(Number(face)) : null;
    const isCrit20 = face === 20;
    const isCrit1 = face === 1;

    const readoutClasses = [
      'dice-readout',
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
      : `<span class="resume-meta">No rolls logged yet — cast the die on the cedar stump.</span>`;

    container.innerHTML = `
      <div class="dice-panel-stage">
        <div style="display:flex; flex-direction:column; align-items:center; gap:16px;">
          <div class="${readoutClasses}" aria-live="polite">
            <span class="panel-kicker" style="margin-bottom:4px;">${state.rolling ? 'ROLLING' : 'RESULT'}</span>
            <span class="dice-value" data-dice-value>${face ? escapeHtml(String(face)) : 'D20'}</span>
          </div>
          <button
            class="btn-ember"
            type="button"
            data-roll-d20
            ${state.rolling ? 'disabled aria-busy="true"' : ''}
          >
            ${state.rolling ? 'Rolling…' : 'Roll D20'}
          </button>
        </div>

        <div class="oracle-card">
          <div class="resume-item-head" style="margin-bottom:8px;">
            <span class="panel-kicker" style="margin:0;">
              ${entry ? escapeHtml(entry.tag || 'CAMPFIRE ORACLE') : 'CAMPFIRE ORACLE'}
            </span>
            ${
              isCrit20
                ? `<span class="chip" data-crit-badge style="border-color:var(--border-warm-strong); color:var(--ember-bright);">Natural 20 · Ember Burst</span>`
                : ''
            }
          </div>
          <p class="resume-summary" style="margin-bottom:14px;" data-oracle-text>
            ${
              entry
                ? escapeHtml(entry.text)
                : 'Roll the twenty-sided die in the stitched leather tray for a field note, philosophy reminder, or quiet trail omen.'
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
  };

  render();

  return {
    update(nextState = {}) {
      state = {
        ...state,
        ...nextState,
        rollHistory: Array.isArray(nextState.rollHistory)
          ? [...nextState.rollHistory]
          : state.rollHistory,
      };
      render();
    },
  };
}
