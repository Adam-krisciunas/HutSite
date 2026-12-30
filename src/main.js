import { initialSeason, seasonFor } from './scene/seasons.js';
import { Weather } from './scene/weather.js';
import { campControls } from './ui/campControls.js';
import './styles/tokens.css';
import './styles/base.css';
import './styles/hud.css';
import './styles/modals.css';
import './styles/themes.css';
import './styles/field-guide.css';
import './styles/camp.css';
import './styles/print.css';

import * as THREE from 'three';
import { loadSiteContent } from './content/contentLoader.js';
import { SceneManager } from './scene/SceneManager.js';
import { createCampTextures } from './scene/textures.js';
import { CampEnvironment } from './scene/environment.js';
import { CampfireSystem } from './scene/campfire.js';
import { CampProps } from './scene/props.js';
import { UvSystem, uvUniforms } from './scene/uvSystem.js';
import { initStarChart } from './ui/starChart.js';
import { SkyLabels } from './ui/skyLabels.js';
import { SkySystem } from './scene/sky.js';
import { EasterEggsSystem } from './scene/easterEggs.js';
import { loadCustomModels } from './scene/modelLoader.js';
import { CameraRig, vectorToAngles } from './interaction/CameraRig.js';
import { InputController } from './interaction/InputController.js';
import { CampAudio } from './interaction/audio.js';
import { HudController } from './ui/HudController.js';
import { ModalController } from './ui/ModalController.js';
import { renderJournalPanel } from './ui/panels/journalPanel.js';
import { renderPersonalPanel } from './ui/panels/personalPanel.js';
import { loadDailyRoll, renderDicePanel, saveDailyRoll } from './ui/panels/dicePanel.js';

const QUALITY_ORDER = ['auto', 'high', 'eco'];

const PROP_TO_PANEL = {
  tent: 'personal',
  journal: 'journal',
  map: 'map',
  dice: 'dice',
};

const PANEL_TO_PROP = {
  personal: 'tent',
  journal: 'journal',
  resume: 'journal',
  writings: 'journal',
  map: 'map',
  dice: 'dice',
};

const VALID_PANELS = new Set(['journal', 'writings', 'resume', 'personal', 'map', 'dice', 'secret']);

const FIRE_WHISPERS = {
  steady: 'Campfire settles into a steady cedar burn.',
  stoked: 'Sparks rise above the logs — campfire stoked bright.',
  smolder: 'Flames sink to deep glowing embers — the woods grow quieter.',
};

function isReducedMotionPreferred() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function projectWorldToViewport(worldPos, camera, canvas) {
  if (!worldPos || !camera) {
    return { x: 0, y: 0, visible: false };
  }
  camera.updateMatrixWorld(true);
  const v = worldPos.clone().project(camera);
  const rect =
    canvas && typeof canvas.getBoundingClientRect === 'function' && canvas.clientWidth > 0
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth || 1280, height: window.innerHeight || 720 };

  const x = rect.left + (v.x * 0.5 + 0.5) * rect.width;
  const y = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
  const inFront = v.z >= -1 && v.z <= 1;
  const visible =
    inFront &&
    x >= rect.left &&
    x <= rect.left + rect.width &&
    y >= rect.top &&
    y <= rect.top + rect.height;

  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    visible,
  };
}

function safeDecodeUriComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseRouteFromHash(rawHash) {
  const cleaned = String(rawHash || '').replace(/^#\/?/, '').trim();
  if (!cleaned) return null;

  const parts = cleaned.split('/').filter(Boolean);
  const head = (parts[0] || '').toLowerCase();

  if (head === 'journal') {
    const sub = parts[1] ? safeDecodeUriComponent(parts[1]) : null;
    if (!sub) return { panelId: 'journal', slug: null };
    if (sub.toLowerCase() === 'resume') return { panelId: 'resume', slug: null };
    if (sub.toLowerCase() === 'bookshelf') return { panelId: 'journal', slug: 'bookshelf' };
    if (sub.toLowerCase() === 'logbook') return { panelId: 'journal', slug: 'logbook' };
    return { panelId: 'writings', slug: sub };
  }
  if (head === 'logbook') {
    return { panelId: 'journal', slug: 'logbook' };
  }
  if (head === 'writings') {
    return { panelId: 'writings', slug: parts[1] ? safeDecodeUriComponent(parts[1]) : null };
  }
  if (head === 'map') {
    const sub = parts[1] ? safeDecodeUriComponent(parts[1]).toLowerCase() : null;
    const hike = sub === 'hike' && parts[2] ? safeDecodeUriComponent(parts[2]) : null;
    return { panelId: 'map', slug: sub === 'topo' ? 'topo' : hike ? 'hike/' + hike : null };
  }
  if (head === 'resume' || head === 'personal' || head === 'dice') {
    return { panelId: head, slug: null };
  }
  return null;
}

function setUrlHash(hashStr) {
  if (typeof window === 'undefined' || !window.history) return;
  try {
    if (!hashStr) {
      const depth = window.history.state?.campDepth;
      if (depth) {
        window.history.go(-depth);
      } else if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } else {
      const normalized = hashStr.startsWith('#') ? hashStr : `#${hashStr}`;
      if (window.location.hash !== normalized) {
        const depth = (window.history.state?.campDepth || 0) + 1;
        window.history.pushState({ campDepth: depth }, '', normalized);
      }
    }
  } catch {
    // Ignore history restrictions on opaque file:// origins
  }
}

async function bootstrapNightCamp() {
  const content = await loadSiteContent();
  const canvasEl = document.getElementById('camp-canvas');

  let ready = false;
  let activePanel = null;
  let activeWritingSlug = null;
  let panelRenderToken = 0;
  let dailyRoll = loadDailyRoll();
  let lastRoll = dailyRoll ? dailyRoll.roll : null;
  let rollHistory = dailyRoll ? [dailyRoll.roll] : [];
  let isRolling = false;
  let rollFallbackTimer = null;
  let dicePanelCtrl = null;
  let journalPanelCtrl = null;
  let fireStateFallback = 'steady';
  let elapsedRef = 0;
  let daylight = false;
  let weather, controls, fieldCamera, guitar;
  let savedSeason;
  try { savedSeason = localStorage.getItem('hutsite.season'); } catch { /* Session only */ }
  let seasonMode = initialSeason(location.search, savedSeason);

  const discoveredSet = new Set();
  const totalWoodsSecrets = Array.isArray(content.secrets?.woodsSecrets)
    ? content.secrets.woodsSecrets.length
    : 11;

  const audio = new CampAudio();
  const sceneManager = new SceneManager(canvasEl, {
    // The dice close-up and radio's live weather preview need the full scene.
    isObscured: () => (activePanel && activePanel !== 'dice') || guitar?.dialog.open || fieldCamera?.reviewing,
    onContextLost: () => {
      hud.setWhisper('WebGL context paused — waiting to restore the clearing…', 'ember');
    },
    onContextRestored: () => {
      hud.setWhisper('Clearing restored.', 'default');
    },
  });

  const webglAvailable = Boolean(sceneManager.webglAvailable);
  const cameraRig = new CameraRig(sceneManager.camera);

  let textures = null;
  let environment = null;
  let campfire = null;
  let props = null;
  let uvSystem = null;
  let sky = null;
  let easterEggs = null;
  let requestSecrets;
  const secretsRequested = new Promise(resolve => { requestSecrets = resolve; });
  let input = null;

  const hud = new HudController({
    onHome: () => {
      closePanel();
      resetCamera();
      hud.setWhisper('Returned to the campfire clearing.', 'default');
    },
    onOpenPanel: (panelId) => {
      const targetProp = PANEL_TO_PROP[panelId];
      if (targetProp && webglAvailable && props) {
        cameraRig.focusPreset(props.getPropFocusPreset(targetProp), targetProp);
      } else if (cameraRig.mode !== 'free') {
        cameraRig.resetCamera();
      }
      openPanel(panelId);
    },
    onToggleDaylight: () => {
      if (!webglAvailable || modal.isOpen()) return;
      setDaylight(!daylight);
      // A shared daylight link selects the initial view only.
      const url = new URL(location.href);
      if (url.searchParams.has('time')) {
        url.searchParams.delete('time');
        history.replaceState(history.state, '', url);
      }
      try { localStorage.setItem('hutsite.daylight', String(daylight)); } catch { /* Session only */ }
    },
    onToggleUv: () => {
      setUv(!(uvSystem ? uvSystem.isActive() : false));
    },
    onToggleAudio: () => {
      const enabled = audio.toggle();
      hud.setAudioEnabled(enabled);
      hud.setWhisper(
        enabled ? 'Wind and campfire crackle enabled.' : 'Camp audio muted.',
        enabled ? 'ember' : 'default'
      );
    },
    onCycleQuality: () => {
      const cur = sceneManager.getQuality();
      const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(cur) + 1) % QUALITY_ORDER.length];
      sceneManager.setQuality(next);
      hud.setQuality(next);
      hud.setWhisper(`Graphics quality set to ${next.toUpperCase()}.`, 'default');
    },
  });

  const modal = new ModalController({
    onClose: () => {
      closePanel();
    },
  });

  hud.hydrateBrand(content.site);
  hud.setQuality(sceneManager.getQuality());
  hud.setAudioEnabled(audio.isEnabled());
  if (content.site?.tagline) {
    hud.setWhisper(`${content.site.tagline} — Drag to look around or click any camp prop.`, 'default');
  }

  function disposePanelControllers() {
    dicePanelCtrl?.dispose?.();
    dicePanelCtrl = null;
    journalPanelCtrl?.dispose?.();
    journalPanelCtrl = null;
  }

  function closePanel({ preserveHash = false } = {}) {
    panelRenderToken += 1;
    if (!modal.isOpen() && activePanel === null) return;
    activePanel = null;
    activeWritingSlug = null;
    disposePanelControllers();
    modal.close();
    hud.setActiveNav(null);
    if (!preserveHash) {
      setUrlHash('');
    }
    if (cameraRig.mode !== 'free') {
      cameraRig.resetCamera();
    }
  }

  function openPanel(panelId, slug = null, { updateHash = true } = {}) {
    if (!VALID_PANELS.has(panelId)) return false;

    fieldCamera?.close();
    if (guitar?.dialog.open) guitar.dialog.close();
    const renderToken = ++panelRenderToken;
    const isStale = () => renderToken !== panelRenderToken;

    input?.clearHover();
    hud.updateHoverLabel(null);
    disposePanelControllers();

    if (panelId === 'journal' || panelId === 'writings' || panelId === 'resume') {
      let initialPage = 'toc';
      if (panelId === 'resume') {
        initialPage = 'resume';
        activePanel = 'resume';
        activeWritingSlug = null;
      } else if (panelId === 'writings' && slug) {
        initialPage = `writing:${slug}`;
        activePanel = 'writings';
        activeWritingSlug = slug;
      } else if (panelId === 'journal' && slug === 'bookshelf') {
        initialPage = 'bookshelf';
        activePanel = 'journal';
        activeWritingSlug = null;
      } else if (panelId === 'journal' && slug === 'logbook') {
        initialPage = 'logbook';
        activePanel = 'journal';
        activeWritingSlug = null;
      } else {
        initialPage = 'toc';
        activePanel = panelId === 'writings' ? 'writings' : 'journal';
        activeWritingSlug = null;
      }

      hud.setActiveNav('journal');
      const body = modal.open({
        panelId: 'journal',
        kicker: 'Contents',
        title: 'Field Journal',
      });

      if (updateHash) {
        if (initialPage === 'resume') setUrlHash('#resume');
        else if (initialPage === 'bookshelf') setUrlHash('#journal/bookshelf');
        else if (initialPage === 'logbook') setUrlHash('#journal/logbook');
        else if (initialPage.startsWith('writing:')) {
          setUrlHash(`#writings/${encodeURIComponent(slug)}`);
        } else {
          setUrlHash('#journal');
        }
      }

      journalPanelCtrl = renderJournalPanel(body, {
        resume: content.resume,
        site: content.site,
        writingsIndex: content.writingsIndex,
        initialPage,
        isStale,
        onPageChange: (page) => {
          if (isStale()) return;
          if (page.kind === 'resume') {
            activePanel = 'resume';
            activeWritingSlug = null;
            setUrlHash('#resume');
          } else if (page.kind === 'writing') {
            activePanel = 'writings';
            activeWritingSlug = page.slug;
            setUrlHash(`#writings/${encodeURIComponent(page.slug)}`);
          } else if (page.kind === 'bookshelf') {
            activePanel = 'journal';
            activeWritingSlug = null;
            setUrlHash('#journal/bookshelf');
          } else if (page.kind === 'logbook') {
            activePanel = 'journal';
            activeWritingSlug = null;
            setUrlHash('#journal/logbook');
          } else {
            activePanel = 'journal';
            activeWritingSlug = null;
            setUrlHash('#journal');
          }
        },
        onUpdateHeader: (hdr) => {
          if (isStale()) return;
          modal.setHeader(hdr);
        },
      });
      return true;
    }

    if (panelId === 'personal') {
      activePanel = 'personal';
      activeWritingSlug = null;
      hud.setActiveNav('personal');
      const body = modal.open({
        panelId: 'personal',
        kicker: 'Inside the tent',
        title: content.site?.name && content.site.name !== 'Your Name' ? content.site.name : 'Inside the Tent',
      });
      if (updateHash) setUrlHash('#personal');
      renderPersonalPanel(body, { site: content.site, onExplore: focusProp });
      return true;
    }

    if (panelId === 'map') {
      activePanel = 'map';
      activeWritingSlug = null;
      hud.setActiveNav('map');
      const body = modal.open({
        panelId: 'map',
        kicker: 'Field maps',
        title: 'Trails & camp',
      });
      const initialView = slug === 'topo' ? 'topo' : 'atlas';
      const initialHikeId = typeof slug === 'string' && slug.startsWith('hike/') ? slug.slice(5) : null;
      const mapRoute = (view, id) => view === 'topo' ? '#map/topo' :
        id ? '#map/hike/' + encodeURIComponent(id) : '#map';
      if (updateHash) setUrlHash(mapRoute(initialView, initialHikeId));
      // Fetch the atlas only when requested. A late import must never
      // overwrite another panel or reopen a map that has been closed.
      body.textContent = 'Loading map…';
      import('./ui/panels/mapPanel.js').then(({ renderMapPanel }) => {
        if (isStale()) return;
        renderMapPanel(body, {
          projects: content.projects,
          hikes: content.hikes,
          initialView,
          initialHikeId,
          onTrailSky: hike => {
            if (isStale()) return;
            closePanel();
            if (daylight) setDaylight(false); // Only for this visit. Keep the saved light preference.
            hud.setMenuOpen(true);
            chart.openAtTrail(hike);
          },
          uvAvailable: !daylight,
          initialUvOn: Boolean(uvSystem && uvSystem.isActive()),
          onViewChange: (view, id) => {
            if (!isStale()) setUrlHash(mapRoute(view, id));
          },
          onNavigateHash: (hash) => {
            const route = parseRouteFromHash(hash);
            if (route) {
              openPanel(route.panelId, route.slug, { updateHash: true });
            }
          },
        });
      }).catch(() => {
        if (isStale()) return;
        const reload = document.createElement('button');
        reload.className = 'btn-ghost';
        reload.textContent = 'Reload map';
        reload.onclick = () => location.reload();
        body.replaceChildren('Map unavailable. ', reload);
      });
      return true;
    }

    if (panelId === 'dice') {
      // A direct link to the tray should frame the physical die too.
      if (webglAvailable && props && cameraRig.mode === 'free') {
        cameraRig.focusPreset(props.getPropFocusPreset('dice'), 'dice');
      }
      activePanel = 'dice';
      activeWritingSlug = null;
      hud.setActiveNav('dice');
      const body = modal.open({
        panelId: 'dice',
        kicker: 'The dice tray',
        title: 'Campfire D20',
      });
      if (updateHash) setUrlHash('#dice');
      dicePanelCtrl = renderDicePanel(body, {
        diceData: content.dice,
        lastRoll,
        rollHistory,
        rolling: isRolling,
        dailyRoll,
        onRoll: () => rollD20(),
      });
      return true;
    }

    return false;
  }

  function openSecretPanel(secretData, specimen = null) {
    if (!secretData) return false;
    panelRenderToken += 1;
    input?.clearHover();
    hud.updateHoverLabel(null);
    disposePanelControllers();
    activePanel = 'secret';
    activeWritingSlug = null;
    hud.setActiveNav(null);

    const id = secretData.secretId || secretData.id;
    if (id) discoveredSet.add(id);

    const fullEntry =
      (content.secrets?.woodsSecrets || []).find((s) => s.id === id) || secretData;

    modal.renderSecretFieldNote(fullEntry, discoveredSet.size, totalWoodsSecrets, specimen ?? easterEggs?.createSpecimen(id));
    return true;
  }

  function setDaylight(day) {
    if (day) {
      if (uvSystem.isActive()) setUv(false);
      uvSystem.update(0, elapsedRef, sceneManager.camera);
      input.clearHover();
    }
    daylight = day;
    hud.setDaylight(day);
    hud.setWhisper(day ? 'Daylight in the clearing. UV discoveries return at night.' : 'Night has fallen. Pick up the UV flashlight to explore.', 'default');
    sky.setDaylight(day);
    environment.setDaylight(day);
    props.setDaylight(day);
    campfire.setDaylight(day);
    sceneManager.setDaylight(day, campfire.getState());
    sceneManager.markActive();
  }

  function setUv(activeBool) {
    const next = Boolean(activeBool);
    if (!uvSystem || daylight) {
      hud.setUvActive(false);
      return false;
    }
    if (next) requestSecrets();
    uvSystem.setActive(next);
    props?.setFlashlightOnLog(!next);
    cameraRig.setParallaxSuspended(next);
    hud.setUvActive(next, input?.isTouchMode() || false);
    audio.playFlashlight(next);
    uvSystem.update(0.016, elapsedRef, sceneManager.camera);
    if (!next) {
      // Snap treeline visibility and hitboxes off even if the next frame is delayed.
      easterEggs?.update(0, elapsedRef, uvUniforms, isReducedMotionPreferred());
    }

    if (next) {
      hud.setWhisper(
        'UV flashlight active — sweep the northern treeline and high stars (press U or Esc to holster).',
        'uv'
      );
    } else {
      hud.setWhisper('UV flashlight set back on the cedar log.', 'default');
    }
    return next;
  }

  function setFullUv(bool) {
    const next = Boolean(bool);
    if (!uvSystem || daylight) return false;
    if (next) requestSecrets();
    uvSystem.setFullUvMode(next);
    const active = uvSystem.isActive();
    props?.setFlashlightOnLog(!active);
    cameraRig.setParallaxSuspended(active);
    hud.setUvActive(active, input?.isTouchMode() || false);
    uvSystem.update(0.016, elapsedRef, sceneManager.camera);
    sky?.update(0.016, elapsedRef, uvUniforms, isReducedMotionPreferred());
    easterEggs?.update(0.016, elapsedRef, uvUniforms, isReducedMotionPreferred());

    if (next) {
      hud.setWhisper('Full UV accessibility mode active — all constellations and perimeter details illuminated.', 'uv');
    }
    return next;
  }

  function aimUv(ndcX, ndcY) {
    if (!uvSystem) return;
    uvSystem.aimAtNdc(ndcX, ndcY, sceneManager.camera);
    uvSystem.update(0.016, elapsedRef, sceneManager.camera);
  }

  function cycleFire() {
    let nextState = fireStateFallback;
    if (campfire) {
      nextState = campfire.cycleState();
    } else {
      const states = ['steady', 'stoked', 'smolder'];
      fireStateFallback = states[(states.indexOf(fireStateFallback) + 1) % states.length];
      nextState = fireStateFallback;
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.fireState = nextState;
    }
    audio.setFireState(nextState);
    audio.playFireStoke();
    hud.setWhisper(FIRE_WHISPERS[nextState] || `Campfire: ${nextState}.`, 'ember');
    return nextState;
  }

  function rollD20(forcedValue = null) {
    const hasForced =
      forcedValue !== null &&
      forcedValue !== undefined &&
      Number.isInteger(Number(forcedValue)) &&
      Number(forcedValue) >= 1 &&
      Number(forcedValue) <= 20;

    if (isRolling && !hasForced) {
      return false;
    }

    const finalVal = hasForced ? Number(forcedValue) : 1 + Math.floor(Math.random() * 20);
    const oracleEntry = (content.dice?.entries || []).find((e) => Number(e.roll) === finalVal);

    lastRoll = finalVal;
    audio.playDiceRoll();

    let settled = false;
    const commitRollResult = () => {
      if (settled) return;
      settled = true;
      rollHistory = [finalVal, ...rollHistory].slice(0, 12);
      if (!dailyRoll) {
        dailyRoll = saveDailyRoll(finalVal);
      }
    };

    const finishRollEffects = () => {
      isRolling = false;
      commitRollResult();
      if (finalVal === 20) {
        campfire?.triggerBurst(1.4);
        sky?.triggerShootingStar();
        audio.playCrit20();
      }
      if (activePanel === 'dice' && props && webglAvailable) {
        cameraRig.focusPreset(props.getPropFocusPreset('diceCloseup'), 'dice');
      }
      dicePanelCtrl?.update({ lastRoll, rollHistory, rolling: false, dailyRoll });
    };

    if (props && webglAvailable) {
      if (activePanel === 'dice') {
        cameraRig.focusPreset(props.getPropFocusPreset('dice'), 'dice');
      }
      const started = props.rollD20(finalVal, finishRollEffects);
      if (started) {
        isRolling = true;
        if (finalVal === 20) {
          campfire?.triggerBurst(1.25);
          sky?.triggerShootingStar();
        }
      } else {
        // Already mid-animation on a forced programmatic roll: keep state updated cleanly
        commitRollResult();
        if (finalVal === 20) {
          campfire?.triggerBurst(1.4);
          sky?.triggerShootingStar();
        }
      }
    } else {
      isRolling = true;
      if (rollFallbackTimer !== null) {
        window.clearTimeout(rollFallbackTimer);
      }
      rollFallbackTimer = window.setTimeout(() => {
        rollFallbackTimer = null;
        finishRollEffects();
      }, isReducedMotionPreferred() ? 160 : 820);
    }

    dicePanelCtrl?.update({ lastRoll, rollHistory, rolling: isRolling, dailyRoll });

    const whisperMsg = oracleEntry
      ? `D20 rolled ${finalVal} (${oracleEntry.tag}): ${oracleEntry.text}`
      : `D20 rolled ${finalVal}.`;
    hud.setWhisper(whisperMsg, finalVal === 20 ? 'ember' : 'default');

    return finalVal;
  }

  function busy() {
    return Boolean(modal.isOpen() || controls?.dialog.open || guitar?.dialog.open || fieldCamera?.open);
  }

  // Load each tool only when requested. A slower download must not take
  // focus back from a newer panel or another tool.
  async function openTool(kind) {
    if (busy()) return;
    const token = ++panelRenderToken;
    try {
      const tool = kind === 'camera' ? await import('./ui/fieldCamera.js') : await import('./ui/campGuitar.js');
      if (token !== panelRenderToken || busy()) return;
      input?.clearHover();
      document.querySelector('#star-chart').open = false;
      if (kind === 'camera') {
        fieldCamera ??= tool.createFieldCamera(sceneManager, cameraRig, weather, uvSystem, content.site.moniker);
        fieldCamera.show();
      } else {
        guitar ??= tool.campGuitar(audio);
        guitar.open();
      }
    } catch {
      if (token === panelRenderToken && !busy()) hud.showToast('Could not open ' + kind + '. Reload camp to try again.');
    }
  }

  function focusProp(propId) {
    if (typeof propId !== 'string') return false;
    const key = propId.toLowerCase();

    if (key === 'guitar') {
      openTool('instruments');
      return true;
    }
    if (key === 'radio' && controls) {
      controls.open();
      return true;
    }
    if (key === 'bookshelf') return openPanel('journal', 'bookshelf');
    if (key === 'pug') {
      const specimen = props?.createPugSpecimen();
      if (!specimen) return false;
      openSecretPanel({ type: 'companion', name: 'Pug' }, specimen);
      return true;
    }
    if (key === 'campfire') {
      cycleFire();
      return true;
    }
    if (key === 'flashlight') {
      if (daylight) return false;
      setUv(!(uvSystem ? uvSystem.isActive() : false));
      return true;
    }

    const panelId = PROP_TO_PANEL[key];
    if (!panelId) {
      return false;
    }

    if (webglAvailable && props) {
      cameraRig.focusPreset(props.getPropFocusPreset(key), key);
    }
    openPanel(panelId);
    return true;
  }

  function resetCamera() {
    cameraRig.resetCamera(false);
  }

  function setCameraAngles(yawDeg, pitchDeg) {
    const result = cameraRig.setCameraAngles(yawDeg, pitchDeg);
    if (uvSystem && uvSystem.isActive()) {
      uvSystem.update(0.016, elapsedRef, sceneManager.camera);
    }
    return result;
  }

  function sanitizeSceneGeometries(rootScene) {
    rootScene.traverse((obj) => {
      const posAttr = obj.geometry?.attributes?.position;
      if (!posAttr || !posAttr.array) return;
      const arr = posAttr.array;
      let fixed = false;
      for (let i = 0; i < arr.length; i += 1) {
        if (!Number.isFinite(arr[i])) {
          arr[i] = 0;
          fixed = true;
        }
      }
      if (fixed) {
        posAttr.needsUpdate = true;
        obj.geometry.computeVertexNormals();
        obj.geometry.computeBoundingSphere();
      }
    });
  }

  const chart = initStarChart(observation => {
    if (!sky) return;
    sky.dispose();
    sky = new SkySystem(sceneManager.scene, content.secrets.constellations, uvUniforms, observation);
    sky.group.position.copy(sceneManager.camera.position);
    sky.setDaylight(daylight);
    sceneManager.markActive();
  }, webglAvailable ? setCameraAngles : null);

  // Build 3D scene if WebGL is available, otherwise show accessible 2D overview fallback
  if (webglAvailable) {
    const renderOpts = { softwareRenderer: sceneManager.isSoftwareRenderer };
    textures = createCampTextures({ compact: sceneManager.compact });
    const season = seasonFor(seasonMode);
    environment = new CampEnvironment(sceneManager.scene, textures, content.secrets?.woodsSecrets, season);
    campfire = new CampfireSystem(sceneManager.scene, textures, renderOpts);
    props = new CampProps(sceneManager.scene, textures, renderOpts);
    uvSystem = new UvSystem(sceneManager.scene, sceneManager.camera, renderOpts);
    props.attachUvUniforms(uvUniforms);

    sky = new SkySystem(sceneManager.scene, content.secrets?.constellations || [], uvUniforms);
    const skyLabels = new SkyLabels(document.getElementById('sky-labels'));
    easterEggs = new EasterEggsSystem(
      sceneManager.scene,
      content.secrets?.woodsSecrets || [],
      uvUniforms
    );

    sanitizeSceneGeometries(sceneManager.scene);

    easterEggs.onDiscover((secret) => {
      if (!secret) return;
      discoveredSet.add(secret.id);
      audio.playDiscovery();
      if (secret.whisper) {
        hud.setWhisper(secret.whisper, 'uv');
      }
    });

    weather = new Weather(sceneManager.scene, season);
    const refreshSeason = () => {
      const next = seasonFor(seasonMode);
      if (next === weather.season) return;
      weather.season = next;
      environment.setSeason(next);
      sceneManager.renderer.shadowMap.needsUpdate = true;
      sceneManager.markActive();
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && seasonMode === 'Auto') refreshSeason();
    });
    controls = campControls(weather, audio, hud, sceneManager, focusProp, {
      get mode() { return seasonMode; },
      select(mode) {
        seasonMode = mode;
        refreshSeason();
        try { localStorage.setItem('hutsite.season', mode); } catch { /* Session only */ }
        const url = new URL(location.href);
        if (mode === 'Auto') url.searchParams.delete('season');
        else url.searchParams.set('season', mode.toLowerCase());
        history.replaceState(history.state, '', url);
      },
    });
    const cameraButton = document.querySelector('#camp-camera');
    cameraButton.hidden = false;
    const openCamera = () => openTool('camera');
    cameraButton.onclick = openCamera;
    input = new InputController({
      canvas: sceneManager.canvas,
      camera: sceneManager.camera,
      cameraRig,
      getInteractables: () => {
        const list = daylight
          ? props.interactables.filter(hit => hit.userData.propId !== 'flashlight')
          : [...props.interactables];
        const fireHit = campfire.getInteractable();
        if (fireHit) list.push(fireHit);
        const secretHits = easterEggs.getInteractables();
        if (secretHits && secretHits.length) {
          list.push(...secretHits);
        }
        return list;
      },
      isModalOpen: busy,
      onOpenCamera: openCamera,
      getActivePanel: () => activePanel,
      isUvActive: () => Boolean(uvSystem && uvSystem.isActive()),
      onHoverChange: (info) => {
        props.setHoveredProp(info?.propId || null);
        hud.updateHoverLabel(info);
      },
      onSelectProp: (propId) => {
        focusProp(propId);
      },
      onSelectSecret: (secretData) => {
        openSecretPanel(secretData);
      },
      onAimUv: (ndcX, ndcY) => {
        aimUv(ndcX, ndcY);
      },
      onCycleFire: () => {
        cycleFire();
      },
      onToggleUv: (explicit) => {
        if (typeof explicit === 'boolean') {
          setUv(explicit);
        } else {
          setUv(!uvSystem.isActive());
        }
      },
      onRollD20: () => {
        rollD20();
      },
      onCloseModal: () => {
        closePanel();
      },
      onResetCamera: () => {
        resetCamera();
      },
    });

    // Perform an initial deterministic frame update & render before starting RAF
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.fireState = campfire.getState();
    }

    const tickScene = (dt, elapsed) => {
      elapsedRef = elapsed;
      const reduced = isReducedMotionPreferred();
      input.update(dt);
      cameraRig.update(dt, elapsed);
      // Center the tray in the part of the canvas left clear by the dice panel.
      const camera = sceneManager.camera;
      if (activePanel === 'dice') {
        const portrait = innerWidth <= 768 && innerHeight > innerWidth;
        const x = portrait ? 0 : Math.min(innerWidth * 0.21, 190);
        const y = portrait ? innerHeight * 0.19 : 0;
        const view = camera.view;
        if (!view?.enabled || view.fullWidth !== innerWidth || view.fullHeight !== innerHeight) {
          camera.setViewOffset(innerWidth, innerHeight, x, y, innerWidth, innerHeight);
        }
      } else if (camera.view?.enabled) {
        camera.clearViewOffset();
      }
      hud.setHeading(cameraRig.yaw);
      if (fieldCamera?.open) fieldCamera.update();
      weather.update(dt, reduced, daylight, sky, sceneManager);
      audio.updateWeather(weather);
      environment.update(dt, elapsed, sceneManager.getQuality(), weather, camera);
      campfire.update(dt, elapsed, weather.wind);
      sceneManager.updateFireAtmosphere(campfire.getState(), dt);
      props.update(dt, elapsed, reduced);
      sky.group.position.copy(sceneManager.camera.position);
      if (daylight) {
        sky.updateDaylight(elapsed, reduced);
        return;
      }
      uvSystem.update(dt, elapsed, sceneManager.camera);
      sky.update(dt, elapsed, uvUniforms, reduced);
      if (!fieldCamera?.open) skyLabels.update(sky.constellations, sceneManager.camera);
      easterEggs.update(dt, elapsed, uvUniforms, reduced);
    };

    let startInDaylight = false;
    try { startInDaylight = localStorage.getItem('hutsite.daylight') === 'true'; } catch { /* Default to night */ }
    const time = new URLSearchParams(location.search).get('time');
    if (time === 'day' || (time !== 'night' && startInDaylight)) setDaylight(true);
    else hud.setDaylight(false);
    tickScene(0.016, 0);
    sceneManager.renderOnce();
    sceneManager.start(tickScene);

    // Optional drop-in GLB/GLTF 3D model overrides from public/content/models.json
    for (const button of document.querySelectorAll('#btn-uv, [data-dock-action="uv"]')) {
      button.addEventListener('pointerenter', () => requestSecrets(), { once: true });
      button.addEventListener('focus', () => requestSecrets(), { once: true });
    }
    loadCustomModels({
      scene: sceneManager.scene, easterEggs, secretsRequested,
      onPugLoaded(model, loadDetail) {
        props.attachPug(model, loadDetail);
        sceneManager.renderer.shadowMap.needsUpdate = true;
        sceneManager.markActive();
      },
    }).then((res) => {
      if (res?.loaded?.length) {
        sanitizeSceneGeometries(sceneManager.scene);
        sceneManager.markActive();
      }
    });
  } else {
    controls = campControls(null, audio, hud, sceneManager, focusProp);
    const radio = document.querySelector('#camp-radio');
    radio.textContent = 'Camp radio';
    document.querySelector('.fallback-actions').append(radio);
    hud.showWebglFallback(true);
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      if (e.code === 'KeyG' && !e.repeat && !modal.isOpen() &&
          !e.target.matches?.('input,select,textarea') && !e.target.isContentEditable) {
        e.preventDefault();
        openTool('instruments');
      }
      if (e.code === 'KeyR' && !e.repeat && activePanel === 'dice') {
        e.preventDefault();
        rollD20();
      }
      if (e.key === 'Escape' && modal.isOpen()) {
        e.preventDefault();
        closePanel();
      }
    });
  }

  // Handle initial URL hash deep link & future hashchange navigation
  const applyCurrentHash = () => {
    const route = parseRouteFromHash(window.location.hash);
    if (route) {
      openPanel(route.panelId, route.slug, { updateHash: false });
    } else if (modal.isOpen()) {
      closePanel({ preserveHash: true });
    }
  };
  // An external deep link has no previous campsite page to return to.
  if (parseRouteFromHash(window.location.hash) && !window.history.state?.campDepth) {
    const requested = window.location.hash;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setUrlHash(requested);
  }
  document.getElementById('panel-body').addEventListener('click', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const href = event.target.closest('a[href^="#"]')?.getAttribute('href');
    const route = parseRouteFromHash(href);
    if (route) {
      event.preventDefault();
      openPanel(route.panelId, route.slug);
    }
  });
  applyCurrentHash();
  window.addEventListener('hashchange', applyCurrentHash);

  // Public Runtime Inspection & Deterministic Control Hook (PROJECT.md § Interface Contracts #4)
  ready = true;

  window.__NIGHT_CAMP__ = {
    getState() {
      const cam = cameraRig.getState();
      return {
        ready,
        webglAvailable,
        mode: cam.mode,
        activePanel,
        activeWritingSlug,
        fireState: campfire ? campfire.getState() : fireStateFallback,
        daylight,
        season: weather?.season ?? null,
        seasonMode,
        weather: weather?.current ?? 'Clear',
        aurora: weather?.curtain ?? 0,
        station: audio.station,
        uvActive: uvSystem ? uvSystem.isActive() : false,
        fullUvMode: uvSystem ? uvSystem.isFullUvMode() : false,
        audioEnabled: audio.isEnabled(),
        quality: sceneManager.getQuality(),
        camera: {
          yawDeg: cam.yawDeg,
          pitchDeg: cam.pitchDeg,
          fov: cam.fov,
          position: cam.position,
          target: cam.target,
        },
        lastRoll,
        rollHistory: [...rollHistory],
        activeShootingStars: sky ? sky.getActiveShootingStarCount() : 0,
        constellations: sky ? sky.getConstellationRevealStates() : {},
        easterEggs: easterEggs ? easterEggs.getRevealStates() : {},
        discoveredIds: [...discoveredSet],
        stats: sceneManager.getStats(),
      };
    },

    focusProp(propId) {
      sceneManager.markActive();
      return focusProp(propId);
    },

    openPanel(panelId, slug = null) {
      sceneManager.markActive();
      return openPanel(panelId, slug, { updateHash: true });
    },

    closePanel() {
      sceneManager.markActive();
      closePanel();
    },

    resetCamera() {
      sceneManager.markActive();
      resetCamera();
    },

    setCameraAngles(yawDeg, pitchDeg) {
      sceneManager.markActive();
      return setCameraAngles(yawDeg, pitchDeg);
    },

    setUv(activeBool) {
      sceneManager.markActive();
      return setUv(activeBool);
    },

    setFullUv(bool) {
      sceneManager.markActive();
      return setFullUv(bool);
    },

    aimUv(ndcX, ndcY) {
      sceneManager.markActive();
      aimUv(ndcX, ndcY);
    },

    cycleFire() {
      sceneManager.markActive();
      return cycleFire();
    },

    rollD20(forcedValue = null) {
      sceneManager.markActive();
      return rollD20(forcedValue);
    },

    triggerShootingStar() {
      sceneManager.markActive();
      if (!sky) return false;
      return sky.triggerShootingStar();
    },

    getPropScreenPosition(propId) {
      if (!webglAvailable || !props) {
        return { x: 0, y: 0, visible: false };
      }
      const key = String(propId || '').toLowerCase();
      const validProps = new Set(['tent', 'journal', 'flashlight', 'dice', 'map', 'campfire', 'pug', 'radio', 'bookshelf', 'guitar']);
      if (!validProps.has(key) || (daylight && key === 'flashlight')) {
        return { x: 0, y: 0, visible: false };
      }
      const hitbox =
        key === 'campfire'
          ? campfire?.getInteractable()
          : props.interactables.find((m) => m.userData?.propId === key);
      if (key === 'pug' && !hitbox) return { x: 0, y: 0, visible: false };
      let worldPoint;
      if (hitbox) {
        hitbox.updateWorldMatrix(true, false);
        const box = new THREE.Box3().setFromObject(hitbox);
        worldPoint = box.isEmpty() ? props.getPropAnchorWorld(key) : box.getCenter(new THREE.Vector3());
      } else {
        worldPoint =
          key === 'campfire'
            ? new THREE.Vector3(0, 0.62, 0)
            : props.getPropAnchorWorld(key);
      }
      return projectWorldToViewport(worldPoint, sceneManager.camera, sceneManager.canvas);
    },

    getSkyTargetScreenPosition(constellationId) {
      if (!webglAvailable || !sky || daylight) {
        return { x: 0, y: 0, visible: false, yawDeg: 0, pitchDeg: 0 };
      }
      const center = sky.getConstellationCenter(constellationId);
      if (!center) {
        return { x: 0, y: 0, visible: false, yawDeg: 0, pitchDeg: 0 };
      }
      const screen = projectWorldToViewport(center, sceneManager.camera, sceneManager.canvas);
      const angles = vectorToAngles(sceneManager.camera.position, center);
      return {
        ...screen,
        yawDeg: Number(angles.yawDeg.toFixed(2)),
        pitchDeg: Number(angles.pitchDeg.toFixed(2)),
      };
    },

    getEasterEggScreenPosition(secretId) {
      if (!webglAvailable || !easterEggs || daylight) {
        return { x: 0, y: 0, visible: false, yawDeg: 0, pitchDeg: 0 };
      }
      const pos = easterEggs.getSecretWorldPosition(secretId);
      if (!pos) {
        return { x: 0, y: 0, visible: false, yawDeg: 0, pitchDeg: 0 };
      }
      const screen = projectWorldToViewport(pos, sceneManager.camera, sceneManager.canvas);
      const angles = vectorToAngles(sceneManager.camera.position, pos);
      return {
        ...screen,
        yawDeg: Number(angles.yawDeg.toFixed(2)),
        pitchDeg: Number(angles.pitchDeg.toFixed(2)),
      };
    },
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    bootstrapNightCamp().catch((err) => console.error('[night-camp] bootstrap error:', err));
  });
} else {
  bootstrapNightCamp().catch((err) => console.error('[night-camp] bootstrap error:', err));
}
