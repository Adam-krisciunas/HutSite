import '../../styles/trailAtlas.css';
import { finderMarkup, mountFinder, enableHikeLink } from './trailFinder.js';
import { mountTrailPhoto } from '../trailPhoto.js';
import { attachImageFallbacks, escapeHtml, sanitizeUrl } from '../../content/markdown.js';
import {
  US_ATLAS_HEIGHT,
  US_ATLAS_WIDTH,
  US_STATES,
  US_STATE_BY_CODE,
  projectUsLatLon,
} from '../../data/usAtlas.js';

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

const HIKE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'done', label: 'Completed' },
  { id: 'wishlist', label: 'Planned' },
];

function computeStateViewBox(stateObj) {
  if (!stateObj || !Array.isArray(stateObj.bbox)) {
    return { x: 0, y: 0, w: US_ATLAS_WIDTH, h: US_ATLAS_HEIGHT };
  }

  let [minX, minY, maxX, maxY] = stateObj.bbox;

  // Keep Alaska focused cleanly on mainland + southeast panhandle rather than far Aleutian outliers
  if (stateObj.code === 'AK') {
    minX = 24;
    minY = 460;
    maxX = 208;
    maxY = 602;
  }

  const rawW = Math.max(26, maxX - minX);
  const rawH = Math.max(20, maxY - minY);
  const padX = Math.max(22, rawW * 0.34);
  const padY = Math.max(18, rawH * 0.34);

  let w = rawW + padX * 2;
  let h = rawH + padY * 2;

  const targetAspect = US_ATLAS_WIDTH / US_ATLAS_HEIGHT;
  if (w / h > targetAspect) {
    h = w / targetAspect;
  } else {
    w = h * targetAspect;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  let x = cx - w * 0.5;
  let y = cy - h * 0.5;

  // Keep viewBox inside reasonable bounds around the map
  x = Math.max(-24, Math.min(US_ATLAS_WIDTH - w + 24, x));
  y = Math.max(-20, Math.min(US_ATLAS_HEIGHT - h + 20, y));

  return { x, y, w, h };
}

function buildTopoSvgMarkup(uvLayerOn) {
  const uvOpacity = uvLayerOn ? '0.95' : '0';
  const gridStroke = uvLayerOn ? 'rgba(130,210,224,0.07)' : 'rgba(68,56,42,0.08)';
  const contourStroke = uvLayerOn ? 'rgba(148,176,204,0.2)' : 'rgba(148,108,66,0.44)';
  const creekStroke = uvLayerOn ? 'rgba(98,176,214,0.36)' : 'rgba(62,126,158,0.62)';
  const trailStroke = uvLayerOn ? 'rgba(214,132,72,0.42)' : 'rgba(166,64,34,0.72)';
  const compassStroke = uvLayerOn ? 'rgba(206,222,232,0.5)' : 'rgba(54,48,40,0.62)';
  const compassFill = uvLayerOn ? 'rgba(82,242,200,0.88)' : 'rgba(166,64,34,0.9)';
  const textFill = uvLayerOn ? 'rgba(176,204,212,0.72)' : 'rgba(64,56,46,0.74)';

  return `
    <svg class="topo-svg" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="topo-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${gridStroke}" stroke-width="0.75" />
        </pattern>
      </defs>
      <rect width="400" height="300" fill="url(#topo-grid)" />

      <!-- Stylized elevation contour rings -->
      <g fill="none" stroke="${contourStroke}" stroke-width="1.05">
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
        stroke="${creekStroke}"
        stroke-width="1.8"
      />

      <!-- Standard dotted hiking trail -->
      <path
        d="M 80 78 Q 145 70, 184 66 T 296 90 Q 250 155, 200 156 T 88 198 Q 160 232, 256 228 T 320 186"
        fill="none"
        stroke="${trailStroke}"
        stroke-width="1.6"
        stroke-dasharray="4 4"
      />

      <!-- Ultraviolet hidden ink spur trail -->
      <path
        class="topo-uv-trail"
        d="M 128 120 Q 170 112, 200 156 T 264 138 Q 290 110, 244 82"
        fill="none"
        stroke="rgba(82,242,200,0.94)"
        stroke-width="2.1"
        stroke-dasharray="5 3"
        opacity="${uvOpacity}"
      />

      <!-- Compass rose & elevation legend -->
      <g transform="translate(362, 36)" stroke="${compassStroke}" stroke-width="1" fill="none">
        <circle r="15" />
        <line x1="0" y1="-19" x2="0" y2="19" />
        <line x1="-19" y1="0" x2="19" y2="0" />
        <polygon points="0,-16 3,-4 -3,-4" fill="${compassFill}" stroke="none" />
        <text x="0" y="-21" text-anchor="middle" fill="${textFill}" font-size="8" font-family="monospace" stroke="none">N</text>
      </g>
      <text x="14" y="288" fill="${textFill}" font-size="8" font-family="monospace">CAMP SKETCH · NOT TO SCALE</text>
    </svg>
  `;
}

function normalizeHikes(hikesData) {
  const raw = Array.isArray(hikesData?.hikes) ? hikesData.hikes : [];
  return raw
    .map((h, idx) => {
      if (!h || typeof h.title !== 'string') return null;
      const state = String(h.state || '').trim().toUpperCase();
      const stateObj = US_STATE_BY_CODE.get(state) || null;
      if (!stateObj) return null;
      const lat = h.lat == null || String(h.lat).trim() === '' ? NaN : Number(h.lat);
      const lon = h.lon == null || String(h.lon).trim() === '' ? NaN : Number(h.lon);
      const coordinates = Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
      const projected = coordinates ? projectUsLatLon(lat, lon) : stateObj.labelPos;
      return {
        ...h,
        id: String(h.id || `hike-${idx + 1}`),
        state,
        stateName: stateObj.name,
        lat, lon,
        coordinatesText: coordinates
          ? ` · ${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`
          : '',
        area: String(h.area || h.title || 'Trail Area').trim(),
        status: h.status === 'wishlist' ? 'wishlist' : 'done',
        x: projected[0],
        y: projected[1],
      };
    })
    .filter(Boolean);
}

/**
 * Render the Map panel with two tabs:
 *  - US Trail Atlas (default): 50-state Albers USA SVG map with State -> Area -> Hike drill-down
 *  - Camp Topo: interactive clearing contour map with projects, trails, curiosities & UV ink layer
 */
export function renderMapPanel(
  container,
  { projects, hikes, initialView = 'atlas', initialHikeId = null, initialUvOn = false,
    uvAvailable = true, onNavigateHash, onViewChange, onTrailSky }
) {
  if (!container) return;

  const topoData = projects || {};
  const allTopoPins = (Array.isArray(topoData.pins) ? topoData.pins : []).filter(pin => uvAvailable || !pin.uvOnly);

  const waypointNumber = (pin) => String(allTopoPins.indexOf(pin) + 1).padStart(2, '0');
  const atlasData = hikes || {};
  const allHikes = normalizeHikes(atlasData);

  // View state
  function selectView(btn) {
    activeView = btn.dataset.mapView === 'topo' ? 'topo' : 'atlas';
    onViewChange?.(activeView, activeView === 'atlas' ? selectedHikeId : null);
    render();
    container.querySelector('[data-map-view][aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  let activeView = initialView === 'topo' ? 'topo' : 'atlas';
  let uvLayerOn = uvAvailable && Boolean(initialUvOn);

  // Camp Topo state
  let activeCategory = 'all';
  let selectedPinId = null;

  // US Trail Atlas state
  let hikeStatusFilter = 'all'; // 'all' | 'done' | 'wishlist'
  let selectedStateCode = null;
  let selectedAreaName = null;
  let selectedHikeId = null;
  const search = { active:false, query:'' };
  let returnQuery = null;

  const getVisibleTopoPins = () =>
    allTopoPins.filter((pin) => {
      if (pin.uvOnly && !uvLayerOn) return false;
      if (activeCategory !== 'all' && pin.type !== activeCategory) return false;
      return true;
    });

  const getVisibleHikes = () =>
    allHikes.filter((h) => {
      if (hikeStatusFilter !== 'all' && h.status !== hikeStatusFilter) return false;
      return true;
    });

  const groupAreasInState = (stateHikes) => {
    const map = new Map();
    for (const h of stateHikes) {
      const key = h.area;
      if (!map.has(key)) {
        map.set(key, {
          name: key,
          hikes: [],
          doneCount: 0,
          wishlistCount: 0,
          x: 0,
          y: 0,
        });
      }
      const grp = map.get(key);
      grp.hikes.push(h);
      if (h.status === 'done') grp.doneCount += 1;
      else grp.wishlistCount += 1;
      grp.x += h.x;
      grp.y += h.y;
    }
    const list = Array.from(map.values()).map((g) => ({
      ...g,
      x: g.x / g.hikes.length,
      y: g.y / g.hikes.length,
    }));
    list.sort((a, b) => b.doneCount - a.doneCount || a.name.localeCompare(b.name));
    return list;
  };

  /* ------------------------------------------------------------------------
   * US Trail Atlas rendering
   * ---------------------------------------------------------------------- */
  const buildUsAtlasSvg = (visibleHikes, searching = false) => {
    const stateObj = !searching && selectedStateCode ? US_STATE_BY_CODE.get(selectedStateCode) : null;
    const vb = computeStateViewBox(stateObj);
    const zoomRatio = vb.w / US_ATLAS_WIDTH; // 1.0 at full US, ~0.18..0.35 when zoomed into a state
    const isZoomed = Boolean(stateObj);

    // Aggregate per-state counts for styling
    const stateStats = new Map();
    for (const h of visibleHikes) {
      const cur = stateStats.get(h.state) || { done: 0, wishlist: 0, total: 0 };
      cur.total += 1;
      if (h.status === 'done') cur.done += 1;
      else cur.wishlist += 1;
      stateStats.set(h.state, cur);
    }

    const strokeW = (isZoomed ? 1.15 : 0.95) * zoomRatio;
    const selectedStrokeW = 2.1 * zoomRatio;

    const statesPaths = US_STATES.map((st) => {
      const stats = stateStats.get(st.code);
      const isSelected = st.code === stateObj?.code;
      const classes = ['us-state'];
      if (stats?.done > 0) classes.push('has-done');
      if (stats?.wishlist > 0) classes.push('has-wishlist');
      if (isSelected) classes.push('is-selected');
      if (isZoomed && !isSelected) classes.push('is-dimmed');

      const summaryLabel = stats
        ? `${st.name} (${stats.done} completed${stats.wishlist ? `, ${stats.wishlist} want to do` : ''})`
        : `${st.name} (no hikes logged yet)`;

      return `
        <path
          class="${classes.join(' ')}"
          d="${st.d}"
          data-us-state="${st.code}"
          tabindex="${isSelected || (!isZoomed && st === US_STATES[0]) ? 0 : -1}"
          role="button"
          aria-label="${escapeHtml(summaryLabel)}"
          aria-pressed="${isSelected}"
          stroke-width="${(isSelected ? selectedStrokeW : strokeW).toFixed(2)}"
        >
          <title>${escapeHtml(summaryLabel)}</title>
        </path>
      `;
    }).join('');

    // Subtle state code labels (for active states in US view, or selected state in zoom view)
    const stateLabels = US_STATES.filter((st) =>
      isZoomed ? st.code === selectedStateCode : stateStats.has(st.code)
    )
      .map((st) => {
        const fontSize = (isZoomed ? 17 : 14) * zoomRatio;
        const [lx, ly] = st.labelPos;
        return `
          <text
            class="us-state-label${isZoomed ? ' is-zoomed' : ''}"
            x="${lx.toFixed(1)}"
            y="${ly.toFixed(1)}"
            font-size="${fontSize.toFixed(2)}"
            text-anchor="middle"
            dominant-baseline="central"
            pointer-events="none"
          >${escapeHtml(isZoomed ? st.name.toUpperCase() : st.code)}</text>
        `;
      })
      .join('');

    // Render pins: in US view show all visible hikes; in State view show pins for selected state with crisp area labels
    const pinsToPlot = isZoomed
      ? visibleHikes.filter((h) => h.state === selectedStateCode)
      : visibleHikes;

    const pinR = (isZoomed ? 7.2 : 6.4) * zoomRatio;
    const hitR = (isZoomed ? 16 : 13) * zoomRatio;
    const labelFontSize = 19 * zoomRatio;
    const labelOffsetX = 14 * zoomRatio;

    // Compute clean non-overlapping label positions for zoomed state pins
    const labelMetaById = new Map();
    if (isZoomed && pinsToPlot.length > 0) {
      const sorted = [...pinsToPlot].sort((a, b) => a.y - b.y || a.x - b.x);
      const minGapY = 25 * zoomRatio;
      const placed = [];
      for (const h of sorted) {
        // Prefer placing label to the left if pin is in right third OR has another pin just to its right
        const hasRightNeighbor = sorted.some(
          (o) => o.id !== h.id && o.x > h.x && o.x - h.x < 115 * zoomRatio && Math.abs(o.y - h.y) < 30 * zoomRatio
        );
        const placeLeft = h.x > vb.x + vb.w * 0.50 || hasRightNeighbor;
        let ly = h.y + 0.8 * zoomRatio;
        for (const p of placed) {
          if (p.placeLeft === placeLeft && Math.abs(ly - p.ly) < minGapY && Math.abs(h.x - p.x) < 110 * zoomRatio) {
            ly = p.ly + minGapY;
          }
        }
        placed.push({ x: h.x, ly, placeLeft });
        labelMetaById.set(h.id, {
          textAnchor: placeLeft ? 'end' : 'start',
          lx: placeLeft ? h.x - labelOffsetX : h.x + labelOffsetX,
          ly,
        });
      }
    }

    const pinsMarkup = pinsToPlot
      .map((h) => {
        const isDone = h.status === 'done';
        const isSelected = !searching && (selectedHikeId ? h.id === selectedHikeId : h.area === selectedAreaName);
        const cls = [
          'us-pin',
          isDone ? 'us-pin--done' : 'us-pin--wishlist',
          isSelected ? 'is-selected' : '',
        ]
          .filter(Boolean)
          .join(' ');

        // The full park name remains in the trail log and accessible pin label.
        const pinLabel = h.area.replace(/ National Park$/, ' NP');
        const lm = labelMetaById.get(h.id) || {
          textAnchor: 'start',
          lx: h.x + labelOffsetX,
          ly: h.y + 0.8 * zoomRatio,
        };

        return `
          <g
            class="${cls}"
            data-us-hike="${escapeHtml(h.id)}"
            data-us-hike-state="${escapeHtml(h.state)}"
            data-us-hike-area="${escapeHtml(h.area)}"
            tabindex="${h === pinsToPlot[0] ? 0 : -1}"
            role="button"
            aria-label="${escapeHtml(`${h.area} — ${h.title} (${isDone ? 'Completed' : 'Planned'})`)}"
          >
            <title>${escapeHtml(`${h.area} (${h.state}) · ${isDone ? 'Completed' : 'Planned'}`)}</title>
            <circle class="us-pin-hit" cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="${hitR.toFixed(2)}" fill="transparent" />
            <circle
              class="us-pin-halo"
              cx="${h.x.toFixed(1)}"
              cy="${h.y.toFixed(1)}"
              r="${(pinR * 1.85).toFixed(2)}"
            />
            <circle
              class="us-pin-dot"
              cx="${h.x.toFixed(1)}"
              cy="${h.y.toFixed(1)}"
              r="${pinR.toFixed(2)}"
              stroke-width="${(1.8 * zoomRatio).toFixed(2)}"
            />
            ${
              isZoomed
                ? `<text
                    class="us-pin-label"
                    x="${lm.lx.toFixed(1)}"
                    y="${lm.ly.toFixed(1)}"
                    font-size="${labelFontSize.toFixed(2)}"
                    text-anchor="${lm.textAnchor}"
                    dominant-baseline="central"
                    stroke-width="${(3.2 * zoomRatio).toFixed(2)}"
                  >${escapeHtml(pinLabel)}</text>`
                : ''
            }
          </g>
        `;
      })
      .join('');

    const gridStep = (isZoomed ? 24 : 56);
    const atlasGridStroke = uvLayerOn ? 'rgba(120,210,224,0.08)' : 'rgba(42,64,76,0.12)';

    return `
      <svg
        class="us-atlas-svg${isZoomed ? ' is-zoomed' : ''}"
        viewBox="${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}"
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="${escapeHtml(stateObj ? `${stateObj.name} trail map` : 'United States interactive trail map')}"
      >
        <defs>
          <pattern id="us-topo-grid" width="${gridStep}" height="${gridStep}" patternUnits="userSpaceOnUse">
            <path d="M ${gridStep} 0 L 0 0 0 ${gridStep}" fill="none" stroke="${atlasGridStroke}" stroke-width="${(0.8 * zoomRatio).toFixed(2)}" />
          </pattern>
        </defs>
        <rect x="${(vb.x - 40).toFixed(1)}" y="${(vb.y - 40).toFixed(1)}" width="${(vb.w + 80).toFixed(1)}" height="${(vb.h + 80).toFixed(1)}" fill="url(#us-topo-grid)" />
        <g class="us-states-layer">${statesPaths}</g>
        <g class="us-labels-layer">${stateLabels}</g>
        <g class="us-pins-layer">${pinsMarkup}</g>
      </svg>
    `;
  };

  const renderUsAtlasSidebar = (visibleHikes) => {
    const stateObj = selectedStateCode ? US_STATE_BY_CODE.get(selectedStateCode) : null;
    const totalDone = allHikes.filter((h) => h.status === 'done').length;
    const totalWishlist = allHikes.filter((h) => h.status === 'wishlist').length;
    const completedStatesCount = new Set(
      allHikes.filter((h) => h.status === 'done').map((h) => h.state)
    ).size;

    // Level 3: Specific hike selected
    const selectedHike = selectedHikeId
      ? visibleHikes.find((h) => h.id === selectedHikeId) || null
      : null;

    if (selectedHike && stateObj) {
      const isDone = selectedHike.status === 'done';
      const stateHikes = visibleHikes.filter((h) => h.state === stateObj.code);
      const areaHikes = stateHikes.filter((h) => h.area === selectedHike.area);
      const otherAreas = groupAreasInState(stateHikes).filter((a) => a.name !== selectedHike.area);
      const imgSrc = sanitizeUrl(selectedHike.image, { allowMailto: false });
      const highlights = Array.isArray(selectedHike.highlights) ? selectedHike.highlights : [];
      const tags = Array.isArray(selectedHike.tags) ? selectedHike.tags : [];
      const showUvNote = Boolean(selectedHike.uvNote && uvLayerOn);

      return `
        <aside class="pin-detail us-sidebar" data-selected-hike="${escapeHtml(selectedHike.id)}" aria-live="polite">
          <div class="us-breadcrumb hike-links">
            ${returnQuery !== null
              ? '<button type="button" data-atlas-back>← Results</button>'
              : '<button type="button" data-us-reset>All US</button>'}
            <span class="us-crumb-sep" aria-hidden="true">/</span>
            <button type="button" data-us-select-state="${escapeHtml(stateObj.code)}">${escapeHtml(stateObj.name)}</button>
            <button type="button" data-hike-copy aria-live="polite">Copy link</button>
          </div>
          <input type="text" readonly data-hike-url aria-label="Link to this hike" hidden>

          <div class="resume-item-head" style="margin-bottom: 8px; align-items:center;">
            <span class="us-status-badge ${isDone ? 'is-done' : 'is-wishlist'}">
              ${isDone ? 'Completed' : 'Planned'}
            </span>
            ${onTrailSky && selectedHike.coordinatesText ? `
              <button type="button" data-hike-sky title="See the sky at this hike at 10 pm local solar time">
                <svg class="camp-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 16a9 9 0 0 1-11-12A9 9 0 1 0 19 16ZM17 2l1.4 4.6L23 8l-4.6 1.4L17 14l-1.4-4.6L11 8l4.6-1.4Z"/></svg>
                Night sky here
              </button>` : ''}
          </div>

          <h3 class="resume-headline" style="margin-bottom:4px;">${escapeHtml(selectedHike.title)}</h3>
          <div class="resume-meta" style="margin-bottom:12px;">
            <span>${escapeHtml(selectedHike.area)}</span>
            ${selectedHike.elevation ? ` · <span>${escapeHtml(selectedHike.elevation)}</span>` : ''}
            ${selectedHike.distance ? ` · <span>${escapeHtml(selectedHike.distance)}</span>` : ''}
            ${selectedHike.coordinatesText ? `<br>${escapeHtml(selectedHike.state)}${selectedHike.coordinatesText}` : ''}
          </div>

          <div class="trail-photo" data-trail-photo data-cover="${escapeHtml(imgSrc || '')}"></div>
          <p class="interest-detail" style="color:var(--text-bone); margin-bottom:12px;">${escapeHtml(selectedHike.summary || '')}</p>

          ${
            highlights.length
              ? `<ul class="resume-points" style="margin-bottom:12px;">${highlights.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('')}</ul>`
              : ''
          }

          ${
            tags.length
              ? `<div class="chip-row" style="margin-bottom:12px;">${tags.map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join('')}</div>`
              : ''
          }

          ${
            showUvNote
              ? `<div class="pin-uv-note" style="margin-bottom:12px;"><strong>In the margins ·</strong> ${escapeHtml(selectedHike.uvNote)}</div>`
              : ''
          }

          ${
            areaHikes.length > 1
              ? `
                <div class="us-sublist">
                  <span class="panel-kicker">MORE TRAILS IN ${escapeHtml(selectedHike.area.toUpperCase())}</span>
                  <div class="map-waypoint-list">
                    ${areaHikes
                      .map(
                        (ah) => `
                          <button class="btn-ghost us-list-btn${ah.id === selectedHike.id ? ' is-current' : ''}" type="button" data-us-open-hike="${escapeHtml(ah.id)}">
                            <span>${escapeHtml(ah.title)}</span>
                            <span class="us-mini-dot ${ah.status === 'done' ? 'is-done' : 'is-wishlist'}"></span>
                          </button>
                        `
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }

          ${
            otherAreas.length > 0
              ? `
                <div class="us-sublist">
                  <span class="panel-kicker">OTHER AREAS IN ${escapeHtml(stateObj.name.toUpperCase())}</span>
                  <div class="map-waypoint-list">
                    ${otherAreas
                      .map(
                        (a) => `
                          <button class="btn-ghost us-list-btn" type="button" data-us-open-area="${escapeHtml(a.name)}">
                            <span>${escapeHtml(a.name)}</span>
                            <span class="resume-meta">${a.hikes.length} ${a.hikes.length === 1 ? 'pin' : 'pins'}</span>
                          </button>
                        `
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }
        </aside>
      `;
    }

    // Level 2: State selected (showing Areas inside this state, or Area drill-down if multi-hike area selected)
    if (stateObj) {
      const stateHikes = visibleHikes.filter((h) => h.state === stateObj.code);
      const areas = groupAreasInState(stateHikes);

      if (selectedAreaName) {
        const areaHikes = stateHikes.filter((h) => h.area === selectedAreaName);
        if (areaHikes.length > 0) {
          return `
            <aside class="pin-detail us-sidebar" aria-live="polite">
              <div class="us-breadcrumb">
                <button class="us-crumb-btn" type="button" data-us-reset>All US</button>
                <span class="us-crumb-sep" aria-hidden="true">/</span>
                <button class="us-crumb-btn" type="button" data-us-select-state="${escapeHtml(stateObj.code)}">${escapeHtml(stateObj.name)}</button>
                <span class="us-crumb-sep" aria-hidden="true">/</span>
                <span class="us-crumb-current">${escapeHtml(selectedAreaName)}</span>
              </div>
              <span class="panel-kicker">${escapeHtml(stateObj.name.toUpperCase())} AREA</span>
              <h3 class="resume-headline" style="margin-top:4px;">${escapeHtml(selectedAreaName)}</h3>
              <div class="map-waypoint-list" style="margin-top:12px;">
                ${areaHikes
                  .map(
                    (h) => `
                      <button class="btn-ghost us-list-btn" type="button" data-us-open-hike="${escapeHtml(h.id)}">
                        <span>${escapeHtml(h.title)}</span>
                        <span class="us-status-pill ${h.status === 'done' ? 'is-done' : 'is-wishlist'}">${h.status === 'done' ? 'Done' : 'Wishlist'}</span>
                      </button>
                    `
                  )
                  .join('')}
              </div>
            </aside>
          `;
        }
      }

      const doneInState = stateHikes.filter((h) => h.status === 'done').length;
      const wishInState = stateHikes.filter((h) => h.status === 'wishlist').length;

      return `
        <aside class="pin-detail us-sidebar" data-selected-state="${escapeHtml(stateObj.code)}" aria-live="polite">
          <div class="us-breadcrumb">
            <button class="us-crumb-btn" type="button" data-us-reset>← All states</button>
            <span class="us-crumb-sep" aria-hidden="true">/</span>
            <span class="us-crumb-current">${escapeHtml(stateObj.name)}</span>
          </div>

          <span class="panel-kicker">STATE TRAIL LOG · ${escapeHtml(stateObj.code)}</span>
          <h3 class="resume-headline" style="margin-top:4px;">${escapeHtml(stateObj.name)}</h3>

          ${
            areas.length > 0
              ? `
                <div class="chip-row" style="margin-bottom:12px;">
                  ${doneInState ? `<span class="chip">${doneInState} completed</span>` : ''}
                  ${wishInState ? `<span class="chip">${wishInState} want to do</span>` : ''}
                  <span class="chip">${areas.length} ${areas.length === 1 ? 'area' : 'areas'}</span>
                </div>
                <p class="interest-detail" style="margin-bottom:10px;">Choose a park or trail to read the notes.</p>
                <div class="map-waypoint-list" style="margin-bottom:12px;">
                  ${areas
                    .map(
                      (a) => `
                        <button class="btn-ghost us-list-btn" type="button" data-us-open-area="${escapeHtml(a.name)}">
                          <span class="us-list-main">
                            <strong>${escapeHtml(a.name)}</strong>
                            ${a.hikes[0]?.elevation ? `<small>${escapeHtml(a.hikes[0].elevation)}</small>` : ''}
                          </span>
                          <span class="us-status-pill ${a.doneCount > 0 ? 'is-done' : 'is-wishlist'}">
                            ${a.doneCount > 0 && a.wishlistCount > 0 ? `${a.doneCount}✓ / ${a.wishlistCount}◎` : a.doneCount > 0 ? 'Done' : 'Want to Do'}
                          </span>
                        </button>
                      `
                    )
                    .join('')}
                </div>
              `
              : `
                <p class="interest-detail" style="margin:10px 0 14px;">
                  No ${hikeStatusFilter === 'all' ? '' : hikeStatusFilter === 'done' ? 'completed ' : 'wishlist '}trails logged in ${escapeHtml(stateObj.name)} yet.
                </p>
                <button class="btn-ghost" type="button" data-us-reset>← Back to the atlas</button>
              `
          }
        </aside>
      `;
    }

    // Level 1: National US Overview
    const byState = new Map();
    for (const h of visibleHikes) {
      if (!byState.has(h.state)) {
        byState.set(h.state, {
          code: h.state,
          name: h.stateName,
          areas: new Set(),
          done: 0,
          wishlist: 0,
        });
      }
      const entry = byState.get(h.state);
      entry.areas.add(h.area);
      if (h.status === 'done') entry.done += 1;
      else entry.wishlist += 1;
    }

    const activeStates = Array.from(byState.values()).sort(
      (a, b) => (b.done > 0) - (a.done > 0) || b.done - a.done || a.name.localeCompare(b.name)
    );

    return `
      <aside class="pin-detail us-sidebar" aria-live="polite">
        <div class="atlas-key">
          <h3 class="resume-headline">Trail log</h3>
          <span class="resume-meta">${completedStatesCount} states hiked</span>
        </div>
        <div class="us-legend">
          <span class="us-legend-item"><span class="us-mini-dot is-done"></span>${totalDone} completed</span>
          <span class="us-legend-item"><span class="us-mini-dot is-wishlist"></span>${totalWishlist} planned</span>
        </div>
        <div class="map-waypoint-list" style="margin-bottom:12px;">
          ${activeStates
            .map(
              (st) => `
                <button
                  class="btn-ghost us-list-btn"
                  type="button"
                  data-us-select-state="${escapeHtml(st.code)}"
                >
                  <span class="us-list-main">
                    <strong>${escapeHtml(st.name)}</strong>
                    <small>${escapeHtml(Array.from(st.areas).join(' · '))}</small>
                  </span>
                  <span class="us-status-pill ${st.done > 0 ? 'is-done' : 'is-wishlist'}">
                    ${st.done > 0 ? `${st.done} completed` : `${st.wishlist} planned`}
                  </span>
                </button>
              `
            )
            .join('')}
        </div>
      </aside>
    `;
  };

  /* ------------------------------------------------------------------------
   * Camp Topo rendering (existing clearing map with projects + UV layer)
   * ---------------------------------------------------------------------- */
  const renderTopoDetailHtml = () => {
    const visiblePins = getVisibleTopoPins();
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
              <span class="topo-waypoint-code">${waypointNumber(p)}</span>
            </button>
          `
        )
        .join('');

      return `
        <aside class="pin-detail" aria-live="polite">
          <h3 class="resume-headline" style="margin-top:4px;">${escapeHtml(topoData.mapTitle || 'Camp Topo Map')}</h3>
          <p class="interest-detail" style="margin-bottom:12px;">${escapeHtml((uvAvailable && topoData.mapSubtitle) || 'Select a pin to explore the clearing.')}</p>
          <div class="map-waypoint-list" style="display:flex; flex-direction:column; gap:6px; margin-bottom:12px;">
            ${waypointListHtml}
          </div>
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
            Waypoint ${waypointNumber(selected)} · ${escapeHtml(TYPE_LABELS[selected.type] || selected.type || '')}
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
            ? `<div class="pin-uv-note"><strong>In the margins ·</strong> ${escapeHtml(selected.uvNote)}</div>`
            : ''
        }
      </aside>
    `;
  };

  /* ------------------------------------------------------------------------
   * Main render & event wiring
   * ---------------------------------------------------------------------- */
  // A selection replaces the sidebar. Bring its new heading back into view,
  // especially when the visitor chose an item near the bottom of a phone.
  const showDetails = () => {
    render();
    const section = container.querySelector('.pin-detail');
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    const stacked = matchMedia('(max-width: 820px)').matches;
    const offset = section.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTop = stacked ? container.scrollTop + offset - 16 : 0;
  };

  function selectHike(id = null, { notify = true, fromSearch = false, keepSearch = false } = {}) {
    if (notify && selectedHikeId !== id) onViewChange?.('atlas', id);
    selectedHikeId = id;
    returnQuery = fromSearch ? search.query : null;
    if (!keepSearch) search.active = false;
  }

  const openState = (code) => {
    if (!US_STATE_BY_CODE.has(code)) return;
    selectedStateCode = code;
    selectedAreaName = null;
    selectHike();
    showDetails();
  };

  const openArea = (areaName) => {
    const visibleHikes = getVisibleHikes();
    const matches = visibleHikes.filter(
      (h) => (!selectedStateCode || h.state === selectedStateCode) && h.area === areaName
    );
    if (matches.length === 0) return;
    selectedStateCode = matches[0].state;
    selectedAreaName = areaName;
    selectHike(matches.length === 1 ? matches[0].id : null);
    showDetails();
  };

  const openHike = (hikeId, options) => {
    const target = getVisibleHikes().find((h) => h.id === hikeId);
    if (!target) return;
    selectedStateCode = target.state;
    selectedAreaName = target.area;
    selectHike(target.id, options);
    showDetails();
    return true;
  };

  const render = () => {
    const uvToggle = uvAvailable ? `
      <button type="button" class="btn-uv" data-map-uv-toggle aria-label="UV trail layer" aria-pressed="${uvLayerOn}">
        ${uvLayerOn ? 'UV on' : 'UV ink'}
      </button>` : '';
    const viewSwitcherHtml = `
      <div class="map-view-tabs" role="group" aria-label="Map view">
        <button
          class="map-view-tab${activeView === 'atlas' ? ' is-active' : ''}"
          type="button"
          data-map-view="atlas"
          aria-pressed="${activeView === 'atlas'}"
        >
          ${escapeHtml(atlasData.atlasTitle || 'Trail atlas')}
        </button>
        <button
          class="map-view-tab${activeView === 'topo' ? ' is-active' : ''}"
          type="button"
          data-map-view="topo"
          aria-pressed="${activeView === 'topo'}"
        >
          Camp map
        </button>
      </div>
    `;

    if (activeView === 'atlas') {
      const visibleHikes = getVisibleHikes();

      const doneCount = allHikes.filter((h) => h.status === 'done').length;
      const wishCount = allHikes.filter((h) => h.status === 'wishlist').length;

      const statusFiltersHtml = HIKE_FILTERS.map((f) => {
        const active = f.id === hikeStatusFilter;
        const count =
          f.id === 'all' ? allHikes.length : f.id === 'done' ? doneCount : wishCount;
        return `<button class="filter-pill${active ? ' is-active' : ''}" type="button" data-hike-filter="${f.id}" aria-pressed="${active}">${escapeHtml(f.label)} <span class="filter-count">(${count})</span></button>`;
      }).join('');

      container.innerHTML = `
        <div class="map-header-row">
          ${viewSwitcherHtml}
          ${uvToggle}
        </div>

        <div class="map-toolbar">
          <div class="filter-bar" role="group" aria-label="Filter hikes by completion status">
            ${statusFiltersHtml}
          </div>
        </div>

        <div class="map-layout map-layout--atlas">
          ${finderMarkup}
          <div class="topo-stage topo-stage--atlas${uvLayerOn ? ' is-uv-layer' : ''}" data-us-atlas-stage aria-description="${escapeHtml(atlasData.atlasSubtitle || '')} Use arrow keys to cycle states or trails." role="region" aria-label="Interactive United States trail map">
            ${selectedStateCode ? '<button class="atlas-reset" type="button" data-us-reset>← All states</button>' : ''}
            ${buildUsAtlasSvg(visibleHikes)}
            <div class="us-stage-caption">
              ${
                selectedStateCode
                  ? `${escapeHtml(US_STATE_BY_CODE.get(selectedStateCode)?.name || selectedStateCode)} · Choose a pin`
                  : 'Select a state or trail'
              }
            </div>
          </div>
          ${renderUsAtlasSidebar(visibleHikes)}
        </div>
      `;

      attachImageFallbacks(container);
      const slot = container.querySelector('[data-trail-photo]');
      if (slot) {
        const hike = visibleHikes.find(h => h.id === selectedHikeId);
        const nightSky = container.querySelector('[data-hike-sky]');
        if (nightSky) nightSky.onclick = () => onTrailSky(hike);
        mountTrailPhoto(slot, hike);
        enableHikeLink(container, selectedHikeId);
      }

      const atlasStage = container.querySelector('[data-us-atlas-stage]');
      mountFinder(container, {
        hikes: visibleHikes,
        state: search,
        onSelect: id => openHike(id, { fromSearch: true }),
        onModeChange: active => {
          if (!selectedStateCode) return;
          // A search always spans all states, even from a zoomed-in hike.
          atlasStage.querySelector('.us-atlas-svg').outerHTML = buildUsAtlasSvg(visibleHikes, active);
          atlasStage.querySelector('.us-stage-caption').hidden = active;
        },
      });
      const back = container.querySelector('[data-atlas-back]');
      if (back) back.onclick = () => {
        selectedStateCode = selectedAreaName = null;
        search.query = returnQuery;
        selectHike();
        search.active = true;
        render();
        container.querySelector('[data-atlas-browse]').focus();
      };

      container.querySelectorAll('[data-map-view]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectView(btn);
        });
      });

      container.querySelectorAll('[data-hike-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          hikeStatusFilter = btn.getAttribute('data-hike-filter') || 'all';
          selectedStateCode = null;
          selectedAreaName = null;
          selectHike(null, { keepSearch: true });
          render();
          container.querySelector('[data-hike-filter][aria-pressed="true"]').focus({ preventScroll: true });
        });
      });

      const uvBtn = container.querySelector('[data-map-uv-toggle]');
      if (uvBtn) {
        uvBtn.addEventListener('click', () => {
          uvLayerOn = !uvLayerOn;
          render();
          container.querySelector('[data-map-uv-toggle]').focus({ preventScroll: true });
        });
      }

      container.querySelectorAll('[data-us-reset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedStateCode = null;
          selectedAreaName = null;
          selectHike();
          render();
          container.scrollTop = 0;
          container.querySelector('[data-atlas-browse]').focus({ preventScroll: true });
        });
      });

      container.querySelectorAll('[data-us-select-state]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const code = btn.getAttribute('data-us-select-state');
          if (code) openState(code);
        });
      });

      container.querySelectorAll('[data-us-open-area]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const areaName = btn.getAttribute('data-us-open-area');
          if (areaName) openArea(areaName);
        });
      });

      container.querySelectorAll('[data-us-open-hike]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const hid = btn.getAttribute('data-us-open-hike');
          if (hid) openHike(hid);
        });
      });

      if (atlasStage) {
        const handleStageActivate = (target) => {
          const hikeEl = target?.closest?.('[data-us-hike]');
          if (hikeEl) {
            const hid = hikeEl.getAttribute('data-us-hike');
            if (hid) openHike(hid, { fromSearch: search.active });
            return;
          }
          const stateEl = target?.closest?.('[data-us-state]');
          if (stateEl) {
            const code = stateEl.getAttribute('data-us-state');
            if (code) openState(code);
          }
        };

        atlasStage.addEventListener('click', (e) => {
          handleStageActivate(e.target);
        });

        // One tab stop per SVG layer. Skip off-screen states when zoomed in.
        atlasStage.addEventListener('keydown', e => {
          if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          const item = e.target.closest('[data-us-hike], [data-us-state]');
          if (!item) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleStageActivate(item);
            return;
          }
          const step = { ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const group = [...item.parentNode.children].filter(el => !el.classList.contains('is-dimmed'));
          if (!group.length) return;
          const next = group[(group.indexOf(item) + step + group.length) % group.length];
          item.tabIndex = -1;
          next.tabIndex = 0;
          next.focus();
        });
      }

      return;
    }

    // Camp Topo tab
    const visiblePins = getVisibleTopoPins();
    if (selectedPinId && !visiblePins.some((p) => p.id === selectedPinId)) {
      selectedPinId = null;
    }

    const filtersHtml = MAP_CATEGORIES.map((cat) => {
      const active = cat.id === activeCategory;
      return `<button class="filter-pill${active ? ' is-active' : ''}" type="button" data-map-filter="${cat.id}" aria-pressed="${active}">${escapeHtml(cat.label)}</button>`;
    }).join('');

    const pinsHtml = allTopoPins
      .map((pin) => {
        const matchesCat = activeCategory === 'all' || pin.type === activeCategory;
        if (!matchesCat) return '';
        const isUvOnly = Boolean(pin.uvOnly);
        const isSelected = pin.id === selectedPinId;
        const x = Math.max(8, Math.min(92, Number(pin.mapPin?.x ?? 50)));
        const y = Math.max(10, Math.min(90, Number(pin.mapPin?.y ?? 50)));
        const shortNum = waypointNumber(pin);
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
      <div class="map-header-row">
        ${viewSwitcherHtml}
        ${uvToggle}
      </div>

      <div class="map-toolbar">
        <div class="filter-bar" role="group" aria-label="Filter map pins by category">
          ${filtersHtml}
        </div>
      </div>

      <div class="map-layout">
        <div class="topo-stage${uvLayerOn ? ' is-uv-layer' : ''}" data-topo-stage role="region" aria-label="Interactive topographic map">
          ${buildTopoSvgMarkup(uvLayerOn)}
          ${pinsHtml}
        </div>
        ${renderTopoDetailHtml()}
      </div>
    `;

    attachImageFallbacks(container);

    container.querySelectorAll('[data-map-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectView(btn);
      });
    });

    container.querySelectorAll('[data-map-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.getAttribute('data-map-filter') || 'all';
        render();
        container.querySelector('[data-map-filter][aria-pressed="true"]').focus({ preventScroll: true });
      });
    });

    const uvBtn = container.querySelector('[data-map-uv-toggle]');
    if (uvBtn) {
      uvBtn.addEventListener('click', () => {
        uvLayerOn = !uvLayerOn;
        render();
        container.querySelector('[data-map-uv-toggle]').focus({ preventScroll: true });
      });
    }

    const stage = container.querySelector('[data-topo-stage]');
    if (stage) {
      stage.addEventListener('click', (e) => {
        const pinBtn = e.target?.closest?.('[data-pin-id]');
        if (pinBtn) {
          const pinId = pinBtn.getAttribute('data-pin-id');
          selectedPinId = pinId;
          showDetails();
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
          showDetails();
        }
      });
    });

    const closePinBtn = container.querySelector('[data-pin-close]');
    if (closePinBtn) {
      closePinBtn.addEventListener('click', () => {
        selectedPinId = null;
        render();
        container.scrollTop = 0;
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

  if (activeView === 'atlas' && initialHikeId && openHike(initialHikeId, { notify: false })) return;
  render();
}
