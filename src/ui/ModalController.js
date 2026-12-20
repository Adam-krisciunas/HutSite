import { showSpecimen } from './specimenView.js';
import { escapeHtml } from '../content/markdown.js';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const SECRET_TYPE_LABELS = {
  dark_angels: 'First Legion',
  custodes: 'The Ten Thousand',
  eyes: 'Night wildlife',
  companion: 'By the fire',
  foxfire: 'Bioluminescence',
};

export class ModalController {
  constructor({ onClose } = {}) {
    this._onClose = onClose || (() => {});
    this.background = document.querySelectorAll('#camp-canvas, #top-nav, .hud-bottom, #webgl-fallback, .skip-link');
    this.overlay = document.getElementById('panel-overlay');
    this.sheet = this.overlay?.querySelector('.panel-sheet') || null;
    this.kickerEl = document.getElementById('panel-kicker');
    this.titleEl = document.getElementById('panel-title');
    this.closeBtn = document.getElementById('panel-close');
    this.bodyEl = document.getElementById('panel-body');

    this._activePanel = null;
    this._previousFocus = null;
    this._listeners = [];

    this.editionBtn = document.getElementById('edition-toggle');
    let paper = false;
    try { paper = localStorage.getItem('hutsite.edition') === 'paper'; } catch { /* Private browsing */ }
    this._setEdition(paper);
    this._bindEvents();
  }

  _setEdition(paper) {
    document.body.dataset.edition = paper ? 'paper' : 'night';
    this.editionBtn.title = paper ? 'Switch to night' : 'Switch to paper';
    this.editionBtn.setAttribute('aria-label', this.editionBtn.title);
  }

  _bindEvents() {
    const changeEdition = () => {
      const body = this.bodyEl;
      const progress = body.scrollTop / Math.max(1, body.scrollHeight - body.clientHeight);
      this._setEdition(document.body.dataset.edition !== 'paper');
      body.scrollTop = progress * (body.scrollHeight - body.clientHeight);
      try { localStorage.setItem('hutsite.edition', document.body.dataset.edition); } catch { /* Session only */ }
    };
    this.editionBtn.addEventListener('click', changeEdition);
    this._listeners.push(() => this.editionBtn.removeEventListener('click', changeEdition));

    if (this.closeBtn) {
      const handleCloseClick = () => this._onClose();
      this.closeBtn.addEventListener('click', handleCloseClick);
      this._listeners.push(() => this.closeBtn.removeEventListener('click', handleCloseClick));
    }

    if (this.overlay) {
      const handleBackdropClick = (e) => {
        if (e.target === this.overlay) {
          this._onClose();
        }
      };
      this.overlay.addEventListener('click', handleBackdropClick);
      this._listeners.push(() => this.overlay.removeEventListener('click', handleBackdropClick));

      const handleTrapTab = (e) => {
        if (e.key !== 'Tab' || !this.isOpen() || !this.sheet) return;
        const focusables = [...this.sheet.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
          (el) => !el.hidden && el.offsetParent !== null
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      };
      this.overlay.addEventListener('keydown', handleTrapTab);
      this._listeners.push(() => this.overlay.removeEventListener('keydown', handleTrapTab));
    }
  }

  isOpen() {
    return Boolean(this._activePanel && this.overlay && !this.overlay.hidden);
  }

  getActivePanel() {
    return this._activePanel;
  }

  open({ panelId, kicker, title }) {
    if (!this.overlay || !this.bodyEl) return null;
    this._closeSpecimen?.();
    this._closeSpecimen = null;

    if (!this.isOpen()) {
      const active = document.activeElement;
      if (active && active instanceof HTMLElement && active !== document.body) {
        this._previousFocus = active;
      } else {
        this._previousFocus = null;
      }
    }

    for (const el of this.background) el.inert = true;
    this._activePanel = panelId;
    this.overlay.setAttribute('data-panel', panelId);
    if (this.kickerEl) this.kickerEl.textContent = kicker || 'NIGHT CAMP';
    if (this.titleEl) this.titleEl.textContent = title || 'Camp';
    this.bodyEl.innerHTML = '';
    this.overlay.hidden = false;
    this.bodyEl.scrollTop = 0;

    if (this.closeBtn && typeof this.closeBtn.focus === 'function') {
      try {
        this.closeBtn.focus({ preventScroll: true });
      } catch {
        this.closeBtn.focus();
      }
    }

    return this.bodyEl;
  }

  setHeader({ kicker, title }) {
    if (this.kickerEl && typeof kicker === 'string') {
      this.kickerEl.textContent = kicker;
    }
    if (this.titleEl && typeof title === 'string') {
      this.titleEl.textContent = title;
    }
  }

  close() {
    if (!this.overlay) return;
    this._activePanel = null;
    this._closeSpecimen?.();
    this._closeSpecimen = null;
    this.overlay.hidden = true;
    this.overlay.setAttribute('data-panel', '');
    if (this.bodyEl) {
      this.bodyEl.innerHTML = '';
    }

    for (const el of this.background) el.inert = false;
    const restore = this._previousFocus;
    this._previousFocus = null;
    if (restore && restore.isConnected && typeof restore.focus === 'function') {
      try {
        restore.focus({ preventScroll: true });
      } catch {
        restore.focus();
      }
    }
  }

  renderSecretFieldNote(secret, discoveredCount = 1, totalCount = 11, specimen = null) {
    if (!secret) return;
    const body = this.open({
      panelId: 'secret',
      kicker: SECRET_TYPE_LABELS[secret.type] || 'UV FIELD NOTE',
      title: secret.name || 'Treeline Discovery',
    });
    if (!body) return;

    const companion = secret.type === 'companion';
    const bearingText = Number.isFinite(secret.bearingDeg)
      ? `Bearing ${Math.round(secret.bearingDeg)}°`
      : 'Perimeter Treeline';

    body.innerHTML = `
      <article class="secret-field-note${companion ? ' camp-companion' : ''}">
        <div class="secret-meta-row">
          ${companion ? '<span>How PugHut got its name</span><span>D20 · 19</span>'
            : `<span>UV field note</span><span>${escapeHtml(bearingText)}</span>`}
        </div>
        ${specimen ? '<div class="specimen-view"><span>Drag to rotate</span></div>' : ''}
        ${secret.whisper ? `<blockquote class="secret-whisper">${escapeHtml(secret.whisper)}</blockquote>` : ''}
        <p class="secret-note">${escapeHtml(secret.note || (companion ? 'A warm spot by the fire.' : 'Observed along the dark perimeter under ultraviolet light.'))}</p>
        ${companion ? '' : `<span class="secret-progress">${escapeHtml(String(discoveredCount))} of ${escapeHtml(String(totalCount))} discoveries
          <progress value="${Number(discoveredCount)}" max="${Number(totalCount)}" aria-label="Discoveries"></progress></span>`}
      </article>
    `;
    if (specimen) {
      const slot = body.querySelector('.specimen-view');
      try {
        this._closeSpecimen = showSpecimen(slot, specimen, secret.name);
      } catch (err) {
        slot.remove();
        console.warn('Model inspection unavailable', err);
      }
    }
  }

  dispose() {
    for (const off of this._listeners) {
      off();
    }
    this._listeners = [];
  }
}
