const QUALITY_LABELS = {
  auto: 'Auto',
  high: 'High',
  eco: 'Eco',
};

const NAV_ID_BY_PANEL = {
  journal: 'nav-journal',
  personal: 'nav-personal',
  map: 'nav-map',
  dice: 'nav-dice',
};

export class HudController {
  constructor({
    onHome,
    onOpenPanel,
    onToggleUv,
    onToggleDaylight,
    onToggleAudio,
    onCycleQuality,
  }) {
    this._onHome = onHome || (() => {});
    this._onOpenPanel = onOpenPanel || (() => {});
    this._onToggleDaylight = onToggleDaylight;
    this._onToggleUv = onToggleUv || (() => {});
    this._onToggleAudio = onToggleAudio || (() => {});
    this._onCycleQuality = onCycleQuality || (() => {});

    this.heading = document.getElementById('heading');
    this.needle = document.getElementById('north-needle');
    this.menuToggle = document.getElementById('menu-toggle');
    this.navHome = document.getElementById('nav-home');
    this.daylight = document.getElementById('btn-daylight');
    this.btnUv = document.getElementById('btn-uv');
    this.btnAudio = document.getElementById('btn-audio');
    this.btnQuality = document.getElementById('btn-quality');
    this.hoverLabel = document.getElementById('hover-label');
    this.hoverTitle = this.hoverLabel?.querySelector('.hover-title') || null;
    this.hoverSub = this.hoverLabel?.querySelector('.hover-sub') || null;
    this.uvReticle = document.getElementById('uv-reticle');
    this.whisperBar = document.getElementById('whisper-bar');
    this.toastEl = document.getElementById('camp-toast');
    this.mobileDock = document.getElementById('mobile-dock');
    this.webglFallback = document.getElementById('webgl-fallback');
    this.canvas = document.getElementById('camp-canvas');

    this._toastTimer = null;
    this._listeners = [];

    this._bindEvents();
  }

  _listen(el, event, handler) {
    if (!el) return;
    el.addEventListener(event, handler);
    this._listeners.push(() => el.removeEventListener(event, handler));
  }

  _toggleMenu() {
    this.setMenuOpen(document.body.classList.contains('camp-quiet'));
  }

  setMenuOpen(open) {
    document.body.classList.toggle('camp-quiet', !open);
    const action = open ? 'Hide camp menu' : 'Show camp menu';
    this.menuToggle.setAttribute('aria-expanded', String(open));
    this.menuToggle.setAttribute('aria-label', action);
    this.menuToggle.title = action + ' (M)';
    if (!open) document.getElementById('star-chart').open = false;
    this.menuToggle.focus({ preventScroll: true });
  }

  _bindEvents() {
    this._listen(this.daylight, 'click', () => this._onToggleDaylight());
    this._listen(this.menuToggle, 'click', () => this._toggleMenu());
    this._listen(window, 'keydown', (event) => {
      if (!['KeyM', 'KeyL'].includes(event.code) || event.repeat || event.defaultPrevented ||
          event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
          event.target.isContentEditable || event.target.matches?.('input, select, textarea') ||
          this.menuToggle.closest('[inert]')) return;
      if (event.code === 'KeyL' && this.daylight.hidden) return;
      event.preventDefault();
      if (event.code === 'KeyL') this._onToggleDaylight();
      else this._toggleMenu();
    });
    this._listen(this.navHome, 'click', () => this._onHome());

    for (const [panelId, elId] of Object.entries(NAV_ID_BY_PANEL)) {
      const btn = document.getElementById(elId);
      this._listen(btn, 'click', () => this._onOpenPanel(panelId));
    }

    this._listen(this.btnUv, 'click', () => this._onToggleUv());
    this._listen(this.btnAudio, 'click', () => this._onToggleAudio());
    this._listen(this.btnQuality, 'click', () => this._onCycleQuality());

    if (this.mobileDock) {
      this._listen(this.mobileDock, 'click', (e) => {
        const btn = e.target?.closest?.('[data-dock-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-dock-action');
        if (action === 'uv') {
          this._onToggleUv();
        } else if (action) {
          this._onOpenPanel(action);
        }
      });
    }

    if (this.webglFallback) {
      this._listen(this.webglFallback, 'click', (e) => {
        const btn = e.target?.closest?.('[data-fallback-open]');
        if (!btn) return;
        const panelId = btn.getAttribute('data-fallback-open');
        if (panelId) {
          this._onOpenPanel(panelId);
        }
      });
    }
  }

  setHeading(yaw) {
    const degrees = (Math.round(yaw) + 360) % 360;
    if (this._heading === degrees) return;
    this._heading = degrees;
    const dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
    this.heading.textContent = String(degrees).padStart(3, '0') + '° ' + dir;
    this.needle.setAttribute('transform', 'rotate(' + (-degrees) + ' 26 26)');
  }

  hydrateBrand(site) {
    if (!site) return;
    const monikerEl = document.querySelector('#nav-home .brand-moniker');
    const subEl = document.querySelector('#nav-home .brand-sub');
    if (monikerEl && site.moniker) {
      monikerEl.textContent = site.moniker;
    }
    if (subEl && site.name) {
      subEl.textContent = `${site.name}`;
    }
    if (site.title) {
      document.title = site.title;
    }
  }

  setActiveNav(panelId) {
    const normalized =
      panelId === 'writings' || panelId === 'resume' ? 'journal' : panelId;
    for (const [key, elId] of Object.entries(NAV_ID_BY_PANEL)) {
      const btn = document.getElementById(elId);
      if (!btn) continue;
      const active = key === normalized;
      btn.classList.toggle('is-active', active);
      if (active) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    }
  }

  setDaylight(day) {
    document.body.classList.toggle('is-day', day);
    this.daylight.hidden = false;
    this.daylight.setAttribute('aria-pressed', String(day));
    this.daylight.title = day ? 'Switch to night (L)' : 'Switch to daytime (L)';
    this.daylight.querySelector('span').textContent = day ? 'Night' : 'Day';
    const chart = document.getElementById('star-chart');
    if (day) chart.open = false;
    chart.hidden = day;
    this.btnUv.hidden = day;
    this.mobileDock.querySelector('[data-dock-action="uv"]').hidden = day;
    document.getElementById('sky-labels').hidden = day;
    this.canvas.setAttribute('aria-label', `Interactive 3D ${day ? 'daytime' : 'night'} campfire clearing. Drag to look around and click props to inspect. Press P to meet the camp pug, G for instruments or C for the camera.`);
  }

  setUvActive(active, isTouch = false) {
    const on = Boolean(active);
    if (this.btnUv) {
      this.btnUv.setAttribute('aria-pressed', String(on));
    }
    const dockUv = this.mobileDock?.querySelector('[data-dock-action="uv"]');
    if (dockUv) {
      dockUv.setAttribute('aria-pressed', String(on));
      dockUv.classList.toggle('is-uv-active', on);
    }
    if (this.canvas) {
      this.canvas.classList.toggle('is-uv-aim', on);
    }
    if (this.uvReticle) {
      const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 768;
      const showReticle = on && (isTouch || isNarrow);
      this.uvReticle.hidden = !showReticle;
      this.uvReticle.classList.toggle('is-active', showReticle);
    }
  }

  setAudioEnabled(enabled) {
    const on = Boolean(enabled);
    if (this.btnAudio) {
      this.btnAudio.setAttribute('aria-pressed', String(on));
      const lbl = this.btnAudio.querySelector('.ctrl-label');
      if (lbl) {
        lbl.textContent = on ? 'Audio On' : 'Audio';
      }
    }
  }

  setQuality(mode) {
    if (!this.btnQuality) return;
    this.btnQuality.setAttribute('data-quality', mode);
    const lbl = this.btnQuality.querySelector('.ctrl-label');
    if (lbl) {
      lbl.textContent = QUALITY_LABELS[mode] || 'Auto';
    }
  }

  setWhisper(text, tone = 'default') {
    if (!this.whisperBar || !text) return;
    this.whisperBar.textContent = text;
    if (tone === 'uv' || tone === 'ember') {
      this.whisperBar.setAttribute('data-tone', tone);
    } else {
      this.whisperBar.removeAttribute('data-tone');
    }
  }

  showToast(message) {
    if (!this.toastEl) return;
    clearTimeout(this._toastTimer);
    this.toastEl.hidden = false;
    this.toastEl.textContent = message;
    this._toastTimer = setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastEl.textContent = '';
      this._toastTimer = null;
    }, 6000);
  }

  updateHoverLabel(info) {
    if (!this.hoverLabel) return;
    if (!info || !info.visible) {
      this.hoverLabel.classList.remove('is-visible', 'is-uv');
      this.hoverLabel.hidden = true;
      return;
    }

    const changed = this.hoverLabel.hidden || this.hoverTitle.textContent !== info.title ||
      this.hoverSub.textContent !== info.subtitle;
    if (changed) {
      this.hoverTitle.textContent = info.title || '';
      this.hoverSub.textContent = info.subtitle || '';
      this.hoverLabel.hidden = false;
      this._labelWidth = this.hoverLabel.offsetWidth;
      this._labelHeight = this.hoverLabel.offsetHeight;
    }
    const padX = this._labelWidth / 2 + 12;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const clampedX = Math.max(padX, Math.min(vw - padX, info.x));
    const clampedY = Math.max(this._labelHeight + 24, Math.min(vh - 12, info.y));

    this.hoverLabel.style.left = `${Math.round(clampedX)}px`;
    this.hoverLabel.style.top = `${Math.round(clampedY)}px`;
    this.hoverLabel.classList.toggle('is-uv', Boolean(info.isUv));
    this.hoverLabel.classList.add('is-visible');
  }

  showWebglFallback(show) {
    const visible = Boolean(show);
    if (this.webglFallback) {
      this.webglFallback.hidden = !visible;
    }
    if (this.canvas) {
      this.canvas.hidden = visible;
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('webgl-fallback-active', visible);
    }
    if (visible) {
      this.updateHoverLabel(null);
      if (this.btnUv) this.btnUv.hidden = true;
      if (this.btnQuality) this.btnQuality.hidden = true;
    }
  }

  dispose() {
    if (this._toastTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    for (const off of this._listeners) {
      off();
    }
    this._listeners = [];
  }
}
