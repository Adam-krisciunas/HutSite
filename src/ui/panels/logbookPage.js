import { escapeHtml } from '../../content/markdown.js';
import {
  fetchLogbook,
  formatLogbookDate,
  LOGBOOK_LIMITS,
  signLogbook,
} from '../../content/logbookClient.js';

function getModeMeta(mode) {
  if (mode === 'shared') {
    return {
      label: 'Shared Register · Live',
      cls: 'is-shared',
      hint: '',
    };
  }
  if (mode === 'local-dev') {
    return {
      label: 'Local Dev Register',
      cls: 'is-dev',
      hint: 'Running locally via Vite dev middleware (.vite/logbook-dev.json).',
    };
  }
  return {
    label: 'Local Preview',
    cls: 'is-local',
    hint: 'Saved in this browser only until LOGBOOK_KV is bound in Cloudflare Pages.',
  };
}

function renderEntriesHtml(entries, freshId = null) {
  if (!entries.length) {
    return `<p class="interest-detail">No signatures yet — be the first to sign the trail register.</p>`;
  }

  return entries
    .map((entry) => {
      const isFresh = freshId && entry.id === freshId;
      const dateStr = formatLogbookDate(entry.createdAt);
      const safeBody = escapeHtml(entry.message).replace(/\n/g, '<br>');
      return `
        <article class="logbook-entry${isFresh ? ' is-fresh' : ''}${entry.pinned ? ' is-pinned' : ''}">
          <header class="logbook-entry-head">
            <div class="logbook-entry-who">
              <strong class="logbook-entry-name">${escapeHtml(entry.name)}</strong>
              ${entry.from ? `<span class="logbook-entry-from">· ${escapeHtml(entry.from)}</span>` : ''}
            </div>
            <span class="logbook-entry-date">
              ${entry.pinned ? '<span class="logbook-host-tag">Camp Host</span> · ' : ''}${escapeHtml(dateStr)}
            </span>
          </header>
          <p class="logbook-entry-msg">${safeBody}</p>
        </article>
      `;
    })
    .join('');
}

/**
 * Render the Trail Logbook page inside the open Leather Field Journal.
 */
export function renderLogbookPage(container, { isStale } = {}) {
  if (!container) return;

  container.innerHTML = `
    <div class="journal-logbook">
      <header class="logbook-header">
        <div>
          <span class="panel-kicker">TRAIL REGISTER // VISITOR LOGBOOK</span>
          <h3 class="resume-headline" style="margin:4px 0 4px;">Trail Logbook</h3>
          <p class="interest-detail" style="margin:0; max-width:56ch;">
            Passed through camp? Leave your name, where you're writing from, or a trail note for the next visitor.
          </p>
        </div>
        <span class="logbook-mode-badge" data-logbook-mode>Opening register…</span>
      </header>

      <form class="logbook-form" data-logbook-form novalidate>
        <div class="logbook-form-row">
          <label class="logbook-field">
            <span class="logbook-label">Name <span aria-hidden="true">*</span></span>
            <input
              class="logbook-input"
              type="text"
              name="name"
              maxlength="${LOGBOOK_LIMITS.name}"
              required
              autocomplete="name"
              placeholder="Your name or trail name"
            />
          </label>

          <label class="logbook-field">
            <span class="logbook-label">From <span class="logbook-optional">(optional)</span></span>
            <input
              class="logbook-input"
              type="text"
              name="from"
              maxlength="${LOGBOOK_LIMITS.from}"
              autocomplete="off"
              placeholder="City, state, or trailhead"
            />
          </label>
        </div>

        <label class="logbook-field">
          <span class="logbook-label">Field Note <span aria-hidden="true">*</span></span>
          <textarea
            class="logbook-textarea"
            name="message"
            rows="3"
            maxlength="${LOGBOOK_LIMITS.message}"
            required
            placeholder="Say hello, drop a hike recommendation, or leave a note by the fire…"
          ></textarea>
        </label>

        <input
          class="logbook-hp"
          type="text"
          name="website"
          tabindex="-1"
          autocomplete="off"
          aria-hidden="true"
        />

        <div class="logbook-form-footer">
          <div class="logbook-form-meta">
            <span class="logbook-char-count" data-logbook-count>0 / ${LOGBOOK_LIMITS.message}</span>
            <span class="logbook-feedback" data-logbook-feedback role="status" aria-live="polite"></span>
          </div>
          <button class="btn-ember logbook-submit" type="submit" data-logbook-submit>
            Sign Logbook
          </button>
        </div>
      </form>

      <p class="logbook-mode-hint" data-logbook-hint></p>

      <section class="logbook-entries-section" aria-label="Signed logbook notes">
        <div class="logbook-entries-bar">
          <h4 class="journal-toc-heading" style="margin:0;">
            Signed Entries <span class="logbook-entry-count" data-logbook-entry-count></span>
          </h4>
          <button class="logbook-refresh-btn" type="button" data-logbook-refresh>
            Refresh
          </button>
        </div>
        <div class="logbook-entries-list" data-logbook-list>
          <p class="interest-detail">Reading the register…</p>
        </div>
      </section>
    </div>
  `;

  const form = container.querySelector('[data-logbook-form]');
  const nameInput = form?.querySelector('input[name="name"]');
  const fromInput = form?.querySelector('input[name="from"]');
  const msgInput = form?.querySelector('textarea[name="message"]');
  const hpInput = form?.querySelector('input[name="website"]');
  const countEl = container.querySelector('[data-logbook-count]');
  const feedbackEl = container.querySelector('[data-logbook-feedback]');
  const submitBtn = container.querySelector('[data-logbook-submit]');
  const modeBadge = container.querySelector('[data-logbook-mode]');
  const modeHint = container.querySelector('[data-logbook-hint]');
  const countBadge = container.querySelector('[data-logbook-entry-count]');
  const listEl = container.querySelector('[data-logbook-list]');
  const refreshBtn = container.querySelector('[data-logbook-refresh]');

  let isSubmitting = false;

  const setFeedback = (text, kind = '') => {
    if (!feedbackEl) return;
    feedbackEl.textContent = text || '';
    feedbackEl.classList.remove('is-error', 'is-success');
    if (kind === 'error') feedbackEl.classList.add('is-error');
    if (kind === 'success') feedbackEl.classList.add('is-success');
  };

  const applyState = ({ mode, entries }, freshId = null) => {
    if (isStale?.()) return;
    const meta = getModeMeta(mode);
    if (modeBadge) {
      modeBadge.textContent = meta.label;
      modeBadge.classList.remove('is-shared', 'is-dev', 'is-local');
      modeBadge.classList.add(meta.cls);
    }
    if (modeHint) {
      modeHint.textContent = meta.hint;
      modeHint.hidden = !meta.hint;
    }
    if (countBadge) {
      countBadge.textContent = `(${entries.length})`;
    }
    if (listEl) {
      listEl.innerHTML = renderEntriesHtml(entries, freshId);
    }
  };

  const loadEntries = async ({ silent = false } = {}) => {
    if (!silent && listEl) {
      listEl.innerHTML = `<p class="interest-detail">Reading the register…</p>`;
    }
    if (refreshBtn) refreshBtn.disabled = true;
    try {
      const result = await fetchLogbook();
      applyState(result);
    } finally {
      if (!isStale?.() && refreshBtn) {
        refreshBtn.disabled = false;
      }
    }
  };

  const updateCharCount = () => {
    if (!countEl || !msgInput) return;
    const len = msgInput.value.length;
    countEl.textContent = `${len} / ${LOGBOOK_LIMITS.message}`;
  };

  msgInput?.addEventListener('input', () => {
    updateCharCount();
    if (feedbackEl?.classList.contains('is-error')) setFeedback('');
  });
  nameInput?.addEventListener('input', () => {
    if (feedbackEl?.classList.contains('is-error')) setFeedback('');
  });

  refreshBtn?.addEventListener('click', () => {
    loadEntries({ silent: true });
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const name = nameInput?.value?.trim() || '';
    const from = fromInput?.value?.trim() || '';
    const message = msgInput?.value?.trim() || '';
    const website = hpInput?.value || '';

    if (!name) {
      setFeedback('Please enter your name.', 'error');
      nameInput?.focus();
      return;
    }
    if (!message) {
      setFeedback('Please write a short note before signing.', 'error');
      msgInput?.focus();
      return;
    }

    isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing…';
    }
    setFeedback('');

    try {
      const res = await signLogbook({ name, from, message, website });
      if (isStale?.()) return;

      if (!res.ok) {
        setFeedback(res.error || 'Could not sign the logbook right now.', 'error');
        return;
      }

      applyState({ mode: res.mode, entries: res.entries }, res.entry?.id || null);
      if (msgInput) msgInput.value = '';
      if (nameInput) nameInput.value = '';
      if (fromInput) fromInput.value = '';
      updateCharCount();
      setFeedback(
        res.mode === 'local-only'
          ? 'Saved to this browser preview.'
          : 'Signed into the trail logbook.',
        'success'
      );
    } finally {
      isSubmitting = false;
      if (!isStale?.() && submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign Logbook';
      }
    }
  });

  loadEntries();
}
