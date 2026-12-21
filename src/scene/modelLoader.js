import * as THREE from 'three';

const PROP_GROUP_NAMES = {
  tent: {
    groupName: 'prop-tent',
    hideNames: ['tent-canvas-shell', 'tent-poles-and-stakes', 'tent-interior-gear'],
  },
  cedarLog: {
    groupName: 'prop-cedar-log',
    hideNames: ['fallen-cedar-log', 'cedar-end-grain'],
  },
  journal: {
    groupName: 'prop-journal',
    hideNames: ['journal-leather-cover', 'journal-pages', 'journal-clasp-pen'],
  },
  flashlight: {
    groupName: 'flashlight-mesh-group',
    hideNames: ['flashlight-body', 'flashlight-uv-lens'],
  },
  dice: {
    groupName: 'prop-dice',
    hideNames: ['dice-stump-bark', 'dice-stump-top', 'dice-leather-tray-rim', 'dice-tray-felt', 'dice-suede-pouch'],
  },
  map: {
    groupName: 'prop-map',
    hideNames: ['map-mossy-boulder', 'map-topo-parchment', 'map-brass-compass'],
  },
  campfire: {
    groupName: 'campfire-system',
    hideNames: ['campfire-stone-ring', 'campfire-logs'],
  },
};

function applyTransformConfig(root, cfg) {
  const scale = Number(cfg.scale);
  if (Number.isFinite(scale) && scale > 0) {
    root.scale.setScalar(scale);
  }
  if (Array.isArray(cfg.positionOffset) && cfg.positionOffset.length === 3) {
    root.position.set(
      Number(cfg.positionOffset[0]) || 0,
      Number(cfg.positionOffset[1]) || 0,
      Number(cfg.positionOffset[2]) || 0
    );
  }
  if (Array.isArray(cfg.rotationDeg) && cfg.rotationDeg.length === 3) {
    root.rotation.set(
      THREE.MathUtils.degToRad(Number(cfg.rotationDeg[0]) || 0),
      THREE.MathUtils.degToRad(Number(cfg.rotationDeg[1]) || 0),
      THREE.MathUtils.degToRad(Number(cfg.rotationDeg[2]) || 0)
    );
  }
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Optionally loads custom GLTF/GLB overrides configured in `public/content/models.json`.
 * Slots with empty URLs are skipped cleanly with zero network requests for missing files.
 */
export async function loadCustomModels({
  scene,
  easterEggs,
  onPugLoaded,
  secretsRequested,
  manifestUrl = './content/models.json',
} = {}) {
  if (typeof fetch !== 'function' || !scene) return { loaded: [] };

  let manifest = null;
  try {
    const res = await fetch(manifestUrl, { cache: 'no-cache' });
    if (!res.ok) return { loaded: [] };
    const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return { loaded: [] };
    manifest = await res.json();
  } catch {
    return { loaded: [] };
  }

  if (!manifest || typeof manifest !== 'object') return { loaded: [] };

  const jobs = [];
  // Fetch the decoder only if a configured model is needed. All slots share it.
  let loaderPromise;
  const load = async (url) => {
    loaderPromise ??= Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ]).then(([{ GLTFLoader }, { MeshoptDecoder }]) =>
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    );
    return (await loaderPromise).loadAsync(url);
  };
  const loaded = [];

  const detailLoader = cfg => cfg.detailUrl ? async () => {
    const { scene: detail } = await load(cfg.detailUrl);
    applyTransformConfig(detail, cfg);
    return detail;
  } : null;

  // The companion sits in the clearing even when UV is off.
  const pug = manifest.props?.pug;
  if (pug?.url && onPugLoaded) {
    jobs.push(load(pug.url).then(({ scene: model }) => {
      applyTransformConfig(model, pug);
      onPugLoaded(model, detailLoader(pug));
      loaded.push('props.pug');
    }).catch(error => console.warn('Camp pug unavailable', error)));
  }

  // 1. Camp prop overrides
  if (manifest.props && typeof manifest.props === 'object') {
    for (const [slotKey, cfg] of Object.entries(manifest.props)) {
      const url = typeof cfg?.url === 'string' ? cfg.url.trim() : '';
      const spec = PROP_GROUP_NAMES[slotKey];
      if (!url || !spec) continue;

      jobs.push(
        load(url)
          .then((gltf) => {
            const targetGroup = scene.getObjectByName(spec.groupName);
            if (!targetGroup || !gltf?.scene) return;
            for (const hideName of spec.hideNames) {
              const oldMesh = targetGroup.getObjectByName(hideName);
              if (oldMesh) oldMesh.visible = false;
            }
            const customRoot = gltf.scene;
            customRoot.name = `custom-model-${slotKey}`;
            applyTransformConfig(customRoot, cfg);
            targetGroup.add(customRoot);
            loaded.push(`props.${slotKey}`);
          })
          .catch((err) => {
            console.warn(`[night-camp] Failed to load custom prop model "${slotKey}" from ${url}:`, err);
          })
      );
    }
  }

  // 2. Treeline secret / Warhammer / critter overrides
  if (manifest.secrets && typeof manifest.secrets === 'object' && easterEggs) {
    // Visible camp props can load immediately. Wait for flashlight intent for wildlife.
    if (secretsRequested) await secretsRequested;
    for (const [secretId, cfg] of Object.entries(manifest.secrets)) {
      const url = typeof cfg?.url === 'string' ? cfg.url.trim() : '';
      if (!url) continue;

      jobs.push(
        load(url)
          .then((gltf) => {
            if (!gltf?.scene) return;
            const customRoot = gltf.scene;
            customRoot.name = `custom-model-${secretId}`;
            applyTransformConfig(customRoot, cfg);
            if (easterEggs.attachCustomModel(secretId, customRoot, { useEyeBatch: cfg.useEyeBatch, loadDetail: detailLoader(cfg) })) {
              loaded.push(`secrets.${secretId}`);
            }
          })
          .catch((err) => {
            console.warn(`[night-camp] Failed to load custom secret model "${secretId}" from ${url}:`, err);
          })
      );
    }
  }

  await Promise.all(jobs);
  return { loaded };
}
