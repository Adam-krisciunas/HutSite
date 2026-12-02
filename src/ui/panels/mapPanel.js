import { attachImageFallbacks, escapeHtml, sanitizeUrl } from '../../content/markdown.js';

const MAP_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'project', label: 'Projects' },
  { id: 'trail', label: 'Trails' },
  { id: 'curiosity', label: 'Curiosities' },
];

const TYPE_LABELS = {
  project: 'Project',
  trail: 'Trail',
  curiosity: 'Curiosity',
};

function buildTopoSvgMarkup(uvLayerOn) {
  const uvOpacity = uvLayerOn ? '0.92' : '0';
  return `
    <svg class="topo-svg" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="topo-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(234,226,213,0.05)" stroke-width="0.7" />
        </pattern>
      </defs>
      <rect width="400" height="300" fill="url(#topo-grid)" />

      <!-- Stylized elevation contour rings -->
      <g fill="none" stroke="rgba(218,199,165,0.22)" stroke-width="1">
        <path d="M 28 74 C 58 24, 152 16, 198 54 C 242 90, 224 148, 174 166 C 122 184, 52 156, 30 116 C 18 96, 18 86, 28 74 Z" />
        <path d="M 54 78 C 78 42, 146 38, 176 66 C 204 92, 190 132, 154 144 C 116 156, 66 138, 52 108 C 44 92, 46 88, 54 78 Z" />
        <path d="M 80 86 C 98 62, 140 60, 156 78 C 172 96, 160 118, 134 124 C 106 130, 74 114, 74 96 Z" />

        <path d="M 224 58 C 266 24, 344 34, 372 86 C 394 128, 372 204, 322 226 C 272 248, 220 220, 206 172 C 194 132, 198 78, 224 58 Z" />
        <path d="M 248 76 C 280 50, 332 58, 348 96 C 364 132, 348 184, 310 200 C 272 216, 236 194, 228 158 C 220 124, 228 92, 248 76 Z" />
        <path d="M 274 98 C 296 82, 326 90, 332 114 C 338 140, 324 168, 298 176 C 274 182, 254 162, 254 136 C 254 116, 260 106, 274 98 Z" />

        <path d="M 48 188 C 94 166, 172 178, 204 218 C 232 254, 196 286, 132 288 C 72 290, 24 264, 24 226 C 24 206, 32 196, 48 188 Z" />
        <path d="M 78 206 C 110 192, 158 202, 176 228 C 192 250, 168 268, 126 268 C 88 268, 56 250, 58 228 C 60 216, 66 212, 78 206 Z" />
      </g>

      <!-- Creek / drainage contour -->
      <path
        d="M 18 154 C 76 144, 138 164, 196 148 C 252 132, 314 146, 386 122"
        fill="none"
        stroke="rgba(125,180,210,0.28)"
        stroke-width="1.6"
      />

      <!-- Standard dotted hiking trail -->
      <path
        d="M 80 78 Q 145 70, 184 66 T 296 90 Q 250 155, 200 156 T 88 198 Q 160 232, 256 228 T 320 186"
        fill="none"
        stroke="rgba(224,122,56,0.48)"
        stroke-width="1.5"
        stroke-dasharray="4 4"
      />

      <!-- Ultraviolet hidden ink spur trail -->
      <path
        class="topo-uv-trail"
        d="M 128 120 Q 170 112, 200 156 T 264 138 Q 290 110, 244 82"
        fill="none"
        stroke="rgba(82,242,200,0.9)"
        stroke-width="2"
        stroke-dasharray="5 3"
        opacity="${uvOpacity}"
      />

      <!-- Compass rose & elevation legend -->
      <g transform="translate(362, 36)" stroke="rgba(234,226,213,0.42)" stroke-width="1" fill="none">
        <circle r="15" />
        <line x1="0" y1="-19" x2="0" y2="19" />
        <line x1="-19" y1="0" x2="19" y2="0" />
        <polygon points="0,-16 3,-4 -3,-4" fill="rgba(244,174,100,0.85)" stroke="none" />
        <text x="0" y="-21" text-anchor="middle" fill="rgba(234,226,213,0.75)" font-size="8" font-family="monospace" stroke="none">N</text>
      </g>
      <text x="14" y="288" fill="rgba(182,175,162,0.58)" font-size="8" font-family="monospace">CONTOUR INT. 80 FT · MAG N</text>
    </svg>
  `;
}

/**
 * Render the Interactive Topographical Map panel (from flat boulder topo map prop).
 */
export function renderMapPanel(
  container,
  { projects, initialUvOn = false, onNavigateHash }
) {
  if (!container) return;

  const data = projects || {};
  const allPins = Array.isArray(data.pins) ? data.pins : [];

  let activeCategory = 'all';
  let uvLayerOn = Boolean(initialUvOn);
  let selectedPinId = null;

  const getVisiblePins = () =>
    allPins.filter((pin) => {
      if (pin.uvOnly && !uvLayerOn) return false;
      if (activeCategory !== 'all' && pin.type !== activeCategory) return false;
      return true;
    });

  const renderDetailHtml = () => {
    const visiblePins = getVisiblePins();
    const selected = visiblePins.find((p) => p.id === selectedPinId) || null;

    if (!selected) {
      const waypointListHtml = visiblePins
        .map(
          (p) => `
            <button
              class="btn-ghost"
              type="button"
              data-waypoint-pin="${escapeHtml(p.id)}"
              style="width:100%; justify-content:space-between; text-align:left; padding:7px 10px; min-height:36px;"
            >
              <span>${escapeHtml(p.title || p.id)}</span>
              <span style="font-family:var(--font-mono); font-size:0.72rem; color:var(--ember-bright);">${escapeHtml(p.code || '')}</span>
            </button>
          `
        )
        .join('');

      return `
        <aside class="pin-detail" aria-live="polite">
          <span class="panel-kicker">TOPOGRAPHIC FIELD MAP</span>
          <h3 class="resume-headline" style="margin-top:4px;">${escapeHtml(data.mapTitle || 'Camp Topo Map')}</h3>
          <p class="interest-detail" style="margin-bottom:12px;">${escapeHtml(data.mapSubtitle || 'Select any contour pin to inspect projects, trails, and field curiosities.')}</p>
          <div class="chip-row" style="margin-bottom:12px;">
            <span class="chip">${visiblePins.length} pins visible</span>
            <span class="chip">${uvLayerOn ? 'UV ink layer active' : 'Standard ink layer'}</span>
          </div>
          <div class="map-waypoint-list" style="display:flex; flex-direction:column; gap:6px; margin-bottom:12px;">
            ${waypointListHtml}
          </div>
          <p class="resume-meta" style="margin:0;">
            Tip: Click any numbered waypoint pin on the map or list above, filter by category, or toggle the UV Trail layer.
          </p>
        </aside>
      `;
    }

    const imgSrc = sanitizeUrl(selected.image, { allowMailto: false });
    const highlights = Array.isArray(selected.highlights) ? selected.highlights : [];
    const tags = Array.isArray(selected.tags) ? selected.tags : [];
    const links = Array.isArray(selected.links) ? selected.links : [];

    const linksHtml = links
      .map((lnk) => {
        const rawUrl = String(lnk.url || '').trim();
        if (!rawUrl) return '';
        if (rawUrl.startsWith('#')) {
          return `<button class="btn-ghost" type="button" data-map-hash="${escapeHtml(rawUrl)}">${escapeHtml(lnk.label || rawUrl)}</button>`;
        }
        const safeHref = sanitizeUrl(rawUrl, { allowMailto: true });
        if (!safeHref) return '';
        const isExt = /^https?:\/\//i.test(safeHref);
        const attrs = isExt ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a class="btn-ghost" href="${escapeHtml(safeHref)}"${attrs}>${escapeHtml(lnk.label || safeHref)}</a>`;
      })
      .filter(Boolean)
      .join('');

    const showUvNote = Boolean(selected.uvNote && (uvLayerOn || selected.uvOnly));

    return `
      <aside class="pin-detail" data-selected-pin="${escapeHtml(selected.id)}" aria-live="polite">
        <div class="resume-item-head" style="margin-bottom: 10px;">
          <span class="panel-kicker" style="margin:0;">
            ${escapeHtml(selected.code || TYPE_LABELS[selected.type] || 'PIN')} · ${escapeHtml(TYPE_LABELS[selected.type] || selected.type || '')}
          </span>
          <button class="btn-ghost" type="button" data-pin-close aria-label="Close pin details" style="min-height:32px; padding:4px 10px;">
            Close
          </button>
        </div>
        ${
          imgSrc
            ? `<img class="pin-image" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(selected.title || 'Waypoint illustration')}" loading="lazy" decoding="async" />`
            : ''
        }
        <h3 class="resume-headline" style="margin-bottom:4px;">${escapeHtml(selected.title || '')}</h3>
        <div class="resume-meta" style="margin-bottom:12px;">
          ${selected.year ? `<span>${escapeHtml(selected.year)}</span>` : ''}
          ${selected.elevation ? ` · <span>${escapeHtml(selected.elevation)}</span>` : ''}
          ${selected.role ? ` · <span>${escapeHtml(selected.role)}</span>` : ''}
        </div>
        <p class="interest-detail" style="color:var(--text-bone); margin-bottom:12px;">${escapeHtml(selected.summary || '')}</p>
        ${
          highlights.length
            ? `<ul class="resume-points" style="margin-bottom:12px;">${highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>`
            : ''
        }
        ${
          tags.length
            ? `<div class="chip-row" style="margin-bottom:12px;">${tags.map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join('')}</div>`
            : ''
        }
        ${
          linksHtml
            ? `<div class="chip-row" style="gap:8px; margin-bottom:6px;">${linksHtml}</div>`
            : ''
        }
        ${
          showUvNote
            ? `<div class="pin-uv-note"><strong>UV Margin Note:</strong> ${escapeHtml(selected.uvNote)}</div>`
            : ''
        }
      </aside>
    `;
  };

  const render = () => {
    const visiblePins = getVisiblePins();
    if (selectedPinId && !visiblePins.some((p) => p.id === selectedPinId)) {
      selectedPinId = null;
    }

    const filtersHtml = MAP_CATEGORIES.map((cat) => {
      const active = cat.id === activeCategory;
      return `<button class="filter-pill${active ? ' is-active' : ''}" type="button" data-map-filter="${cat.id}" aria-pressed="${active}">${escapeHtml(cat.label)}</button>`;
    }).join('');

    const pinsHtml = allPins
      .map((pin) => {
        const matchesCat = activeCategory === 'all' || pin.type === activeCategory;
        if (!matchesCat) return '';
        const isUvOnly = Boolean(pin.uvOnly);
        const isSelected = pin.id === selectedPinId;
        const x = Math.max(8, Math.min(92, Number(pin.mapPin?.x ?? 50)));
        const y = Math.max(10, Math.min(90, Number(pin.mapPin?.y ?? 50)));
        const shortNum = (pin.code || '').split('-')[1] || '•';
        const classes = [
          'map-pin',
          `map-pin--${pin.type || 'project'}`,
          isUvOnly ? 'map-pin--uv' : '',
          isSelected ? 'is-selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const hiddenAttr = isUvOnly && !uvLayerOn ? ' tabindex="-1" aria-hidden="true"' : '';
        return `
          <button
            class="${classes}"
            type="button"
            style="left:${x}%; top:${y}%;"
            data-pin-id="${escapeHtml(pin.id)}"
            data-pin-type="${escapeHtml(pin.type || 'project')}"
            aria-label="${escapeHtml(pin.title || pin.id)}"
            aria-pressed="${isSelected}"
            title="${escapeHtml(pin.title || pin.id)}"${hiddenAttr}
          >
            ${escapeHtml(shortNum)}
          </button>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="map-toolbar">
        <div class="filter-bar" role="group" aria-label="Filter map pins by category">
          ${filtersHtml}
        </div>
        <button
          class="btn-uv"
          type="button"
          data-map-uv-toggle
          aria-pressed="${uvLayerOn}"
        >
          ${uvLayerOn ? 'UV Trail Layer: On' : 'UV Trail Layer'}
        </button>
      </div>

      <div class="map-layout">
        <div class="topo-stage${uvLayerOn ? ' is-uv-layer' : ''}" data-topo-stage role="region" aria-label="Interactive topographic map">
          ${buildTopoSvgMarkup(uvLayerOn)}
          ${pinsHtml}
        </div>
        ${renderDetailHtml()}
      </div>
    `;

    attachImageFallbacks(container);

    container.querySelectorAll('[data-map-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.getAttribute('data-map-filter') || 'all';
        render();
      });
    });

    const uvBtn = container.querySelector('[data-map-uv-toggle]');
    if (uvBtn) {
      uvBtn.addEventListener('click', () => {
        uvLayerOn = !uvLayerOn;
        render();
      });
    }

    const stage = container.querySelector('[data-topo-stage]');
    if (stage) {
      stage.addEventListener('click', (e) => {
        const pinBtn = e.target?.closest?.('[data-pin-id]');
        if (pinBtn) {
          const pinId = pinBtn.getAttribute('data-pin-id');
          selectedPinId = pinId;
          render();
          return;
        }
        // Dismiss selected pin on map background click
        if (selectedPinId !== null) {
          selectedPinId = null;
          render();
        }
      });
    }

    container.querySelectorAll('[data-waypoint-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pinId = btn.getAttribute('data-waypoint-pin');
        if (pinId) {
          selectedPinId = pinId;
          render();
        }
      });
    });

    const closePinBtn = container.querySelector('[data-pin-close]');
    if (closePinBtn) {
      closePinBtn.addEventListener('click', () => {
        selectedPinId = null;
        render();
      });
    }

    container.querySelectorAll('[data-map-hash]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hash = btn.getAttribute('data-map-hash');
        if (hash) {
          onNavigateHash?.(hash);
        }
      });
    });
  };

  render();
}
