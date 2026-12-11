# AGENTS.md — Handover & Architecture Guide for AI Agents (Codex / Antigravity / etc.)

Welcome to **HutSite** (*After the Treeline*), an interactive 3D night campfire personal website (portfolio, writings blog, resume, topo map, d20 oracle, and 3D UV flashlight easter-egg playground) built with **Vite + Three.js + Vanilla CSS + Marked**.

---

## 1. Creative Direction & Non-Negotiable Vibe Rules
- **Reference & Feel:** Inspired by `felixrieseberg.com` — explore a 3D night clearing by dragging (mouse or touch), click physical 3D props to focus and open panels, and discover hidden details.
- **User Interests:** Hiking/PNW nature, Warhammer 40k (Dark Angels, Adeptus Custodes), D&D, quiet anime (*Mushishi*, *Frieren*, *Vinland Saga*, *Dungeon Meshi*), and philosophy.
- **Anti-Cringe Rule (STRICT):** Never add edgy/cringe self-deprecating tropes like *"goblin mode"*, *"brooding guy"*, *"moody facade"*, or `.uv-swap` strike-through gimmicks. Keep the tone grounded, warm, sharp, and recruiter-ready. The UV flashlight is for **fun atmospheric easter eggs** (constellations, woodland critters, foxfire mushrooms, Dark Angels & Custodes sentinels peeking in the pines), not edgy persona jokes.
- **Zero External CDN Runtime Dependencies:** Everything runs cleanly offline/self-hosted with zero runtime CDN fetches.

---

## 2. Quick Commands
```bash
npm install                        # Install vite, three, marked
npm run sync                       # Rebuild public/content/writings/index.json from public/content/writings/*.md
npm run dev                        # Local Vite dev server (auto-runs sync)
npm run build                      # Production static build -> dist/ (auto-runs sync)
npm run preview                    # Serve dist/ locally
python3 tests/e2e/run_e2e.py --tier 4   # Run 11 end-to-end Playwright WebGL2 journeys (full 257-test suite: omit --tier)
```

---

## 3. Architecture Map

### Editable Content & Assets (No Code Edits Needed)
- `public/content/site.json` — Brand moniker, name, bio, links, interests, and Tent photo gallery.
- `public/content/resume.json` — Work experience, education, skills, and bookshelf (opened via the **Leather Journal**).
- `public/content/projects.json` — Interactive **Topo Map** pins (currently starter examples; easily repurposed to hikes, finds, or projects).
- `public/content/dice.json` — 20 entries for the **3D d20 Campfire Oracle** (`roll` 1–20).
- `public/content/secrets.json` — 5 UV sky constellations + 11 treeline UV secrets (Dark Angels, Custodes, 6 woodland critters, 3 foxfire clusters).
- `public/content/models.json` + `public/models/` — Optional drop-in `.glb` / `.gltf` 3D model override manifest (empty URLs fall back cleanly to procedural Three.js models).
- `public/content/writings/*.md` — Markdown essays with YAML frontmatter; run `npm run sync` to update `index.json`.
- `public/images/` — Local SVG/image assets referenced via `./images/<filename>`.

### 3D Engine (`src/scene/`)
- `src/scene/SceneManager.js` — WebGLRenderer, adaptive quality (`auto`/`high`/`eco`), software-WebGL fallback/pacing, and `updateFireAtmosphere(fireState, dt)` (dramatically shifts moonlight, hemisphere light, fog density, and exposure between `stoked`, `steady`, and `smolder`).
- `src/scene/campfire.js` — 3D stone ring, charred logs, animated GLSL flames, glowing coal bed, embers, smoke wisps, and dynamic point lights (`steady` / `stoked` / `smolder`).
- `src/scene/props.js` — Clickable 3D props: A-frame **Tent** (`prop-tent`), cedar log (`prop-cedar-log`), **Leather Journal** (`prop-journal`), resting **UV Flashlight** (`flashlight-mesh-group`), cedar stump with leather **Dice Tray & numbered 3D d20** (`prop-dice`), and boulder with folded **Topo Map & compass** (`prop-map`).
- `src/scene/uvSystem.js` — Handheld camera-mounted 3D UV flashlight, `12.5m` volumetric beam cone, high-power dual-ring UV `SpotLight`s (wide spill + tight core hotspot), and shared `uvUniforms`.
- `src/scene/sky.js` — observer-relative Hipparcos stars, UV-connected constellations, and randomized shooting stars.
- `src/scene/easterEggs.js` — Sculpted 3D **Dark Angels Veteran**, **Adeptus Custodes Guardian**, sculpted 3D **woodland critters** (Barred Owl, Great Horned Owl, antlered Black-Tailed Deer, Red Fox, Coastal Bobcat, Northern Pacific Rattlesnake) with species-specific eyes, and foxfire mushroom clusters. Uses flashlight-aligned UV reveal shader + `attachCustomModel()` hook.
- `src/scene/modelLoader.js` — Three.js `GLTFLoader` pipeline reading `public/content/models.json` to swap procedural meshes for custom `.glb` models while preserving hitboxes, flames, and UV reveals.
- `src/scene/environment.js` & `src/scene/textures.js` — Clearing terrain, pine treeline, ferns, fireflies, and procedural canvas textures.

### Interaction, Content & UI (`src/interaction/`, `src/content/`, `src/ui/`, `src/styles/`)
- `src/interaction/CameraRig.js` — Mouse/touch 360° look-around, scroll/pinch dolly zoom, and smooth prop focus presets.
- `src/interaction/InputController.js` — Pointer drag vs click disambiguation, 3D raycasting, UV aiming, and keyboard shortcuts (`U` UV flashlight, `F` campfire state, `R` roll d20, `Esc` close/holster).
- `src/interaction/audio.js` — Procedural Web Audio wind + campfire crackle + UI SFX (muted by default).
- `src/content/{contentLoader,markdown,fallbackData}.js` — Runtime JSON/Markdown loader with XSS sanitization and `file://` fallback.
- `src/ui/{HudController,ModalController}.js` & `src/ui/panels/` — Top nav (`Writings` highlighted), hover labels, mobile dock, and accessible modals (`writingsPanel`, `resumePanel`, `personalPanel`, `mapPanel`, `dicePanel`).
- `src/main.js` — App orchestrator, safe URL hash routing, monotonic async render guards, and `window.__NIGHT_CAMP__` runtime inspection/control API.

---

## 4. Invariants to Preserve When Making Changes
1. **Keep `hitbox-*` names & `CampProps.interactables` intact** when upgrading 3D models or wiring `.glb` files so clicking/tapping props never breaks.
2. **Keep `uvUniforms` wired** into any custom UV shaders (`uUvActive`, `uUvOrigin`, `uUvDir`, `uUvCosOuter`, `uUvCosInner`, `uUvRange`, `uTime`).
3. **Keep `window.__NIGHT_CAMP__` API intact** — the 257-test Playwright E2E suite in `tests/e2e/` uses it for deterministic checks.
4. **Update `CUSTOMIZATION_GUIDE.md`** if you add new editable JSON fields or model slots.
5. **Run `npm run sync && npm run build`** after edits to confirm a clean production build with zero errors.
