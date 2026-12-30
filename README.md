# After the Treeline — Interactive 3D Night Camp

An interactive 3D campsite built with **Three.js**, **Vite**, **Marked**, and modular Vanilla CSS. Explore a 360° pine clearing by firelight, read the field journal, follow hikes on the US trail atlas, roll the D20, or pick up the UV flashlight on the cedar log to reveal sky constellations, wildlife eyes, and Warhammer easter eggs along the treeline.

Site copy, essays, default photos, map pins, dice entries, and secrets live as plain JSON, Markdown, and image files under `public/` so you can keep the site your own without touching the 3D engine.

---

## Quick Start

Requires **Node.js `>= 20.19.0`**.

```bash
# 1. Install dependencies
npm install

# 2. Start local dev server (automatically runs `npm run sync` first)
npm run dev

# 3. Build production static bundle into dist/ (automatically runs `npm run sync` first)
npm run build

# 4. Preview the production dist/ bundle locally
npm run preview

# Manually re-index public/content/writings/*.md -> public/content/writings/index.json
npm run sync
```

---

## Checks

Run `node --test tests/astronomy.test.mjs` for reference star bearings. With Python Playwright and Chrome or Chromium installed, run `python3 tests/e2e/run_e2e.py --filter '^T1_F0(6_5|7_|8_|9_1)|^T2_F14_3$'` after building. Set `CHROME_EXECUTABLE` if the browser is outside PATH.

## Project Layout

```text
night-camp/
├── CUSTOMIZATION_GUIDE.md        # Step-by-step plain-English guide to make this site yours
├── index.html                    # Semantic HTML5 shell & HUD landmarks
├── package.json                  # Scripts & dependencies (Three.js, Marked, Vite)
├── vite.config.js                # Relative-base static build config (base: './')
├── scripts/
│   └── sync-writings.mjs         # Generates public/content/writings/index.json newest-first
├── public/                       # <-- OWNER-EDITABLE CONTENT (copied verbatim to dist/)
│   ├── content/
│   │   ├── site.json             # Site title, moniker, bio, interests, photo gallery, links
│   │   ├── resume.json           # Recruiter-ready resume, education, skills, bookshelf
│   │   ├── projects.json         # Interactive topo map pins (projects, trails, curiosities, UV)
│   │   ├── dice.json             # 20 d20 Campfire Oracle entries (rolls 1..20)
│   │   ├── secrets.json          # 5 UV constellations + treeline easter eggs & wildlife eyes
│   │   └── writings/
│   │       ├── index.json        # Auto-generated list of writings (via `npm run sync`)
│   │       ├── on-walking-in-the-dark.md
│   │       ├── grimdark-and-absurdism.md
│   │       └── mushishi-and-quiet-worlds.md
│   └── images/                   # Starter SVG artwork & your uploaded photos (.webp/.jpg/.png/.svg)
└── src/                          # Application engine & styles
    ├── content/                  # Runtime JSON/MD loader, strict XSS Markdown renderer, offline fallback
    ├── styles/                   # Modular Vanilla CSS (tokens, base, hud, modals, print)
    ├── scene/                    # Three.js world, campfire, props, sky, UV beam, treeline easter eggs
    ├── interaction/              # Camera rig, mouse/touch/keyboard input, procedural Web Audio
    ├── ui/                       # HUD, accessible modal controller, and 5 content panels
    └── main.js                   # Application entry point
```

---

## Controls & Keyboard Shortcuts

- **Look around**: Click-and-drag with a mouse, or 1-finger drag on mobile
- **Zoom**: Scroll wheel (clamped to keep the clearing framed)
- **Click / tap 3D props**:
  - **Canvas Tent** — Personal Stuff (bio, interests, photo gallery, links)
  - **Leather Journal (on cedar log)** — Read essays and select **Save place** to bookmark a paragraph in this browser. Return from Contents or use **Resume** on the essay. The back of the journal has a printable work history.
  - **Folded map (on boulder)** — Search for a hike, park, region, tag or state. Select **Copy link** on a hike to share it or **Night sky here** to see its stars. The camp topo has a hidden UV layer.
  - **Trail photos** — Choose a hike and attach a picture. It stays in this browser unless the owner explicitly publishes it. See [photo setup](CUSTOMIZATION_GUIDE.md#attaching-a-trail-photo) for Cloudflare.
  - **Books by the tent** — Open the reading list and follow a book to its essay.
  - **Radio on the log** — Also under **Menu → Radio & weather**. Choose camp sounds, plucked strings, ambient keys or [Guts’ Theme on guitar](CUSTOMIZATION_GUIDE.md#guitar-station). Music is generated locally and sound starts muted.
  - **Seasons** — Open **Menu → Radio & weather → Season**. Auto follows the calendar at camp. Pick spring wildflowers, summer fireflies, autumn aspens or winter snow. Share a view with `?season=autumn&time=day`.
  - **Weather and northern lights** — Auto cycles through seasonal weather. Manual choices work year-round. Wind moves the pines and smoke. Look north over Baldy on clear nights, or set Aurora to On after dark. The weather and lights are simulated. Reduced motion keeps weather still and allows manual changes.
  - **Acoustic guitar** — Select the guitar leaning against the map boulder, or choose **Radio & weather → Guitar & piano**. Tap the strings, swipe across them, or use keys 1–6. Match six short tunes or make one of your own. Choose [Piano](CUSTOMIZATION_GUIDE.md#play-the-grand-piano) for a playable grand with octave controls and sustain. In [Studio](CUSTOMIZATION_GUIDE.md#make-a-loop-in-studio), plot notes and chords, switch between guitar, grand piano, electric piano, marimba, bass and music box, loop up to four bars and save a WAV.
  - **Camp pug** — The pug notices the pointer, yawns and naps. Select the pug beside the cedar log in either light to rotate or zoom in.
  - **d20 (in leather tray on stump)** — Roll for a campfire note. Select a recent number to reread its note. The first roll of the day stays in this browser.
  - **UV Flashlight (on cedar log)** — Pick up & aim into the night sky and pines
  - **Campfire (center)** — Cycle fire intensity (`steady` → `stoked` → `smolder`)
- **Field camera** — Open **Menu → Camera** or press `C`. Drag or use the arrows to aim. Choose a lens with `1`, `2` or `3` and press the shutter or `C` to capture the scene. Toggle **Frame** for a postcard or plain photo. **Save JPG** downloads directly to your device.
- **Daylight** — Open **Menu** and choose the sun, or press `L`. The same clearing appears in morning light. Switch back with the moon to use the star chart, UV flashlight and map ink. Night is the default and this browser remembers the last choice. Share `?time=day` for a direct morning view. The sun is artistic and independent of the star chart.
- **Night and paper** — Use the sun or moon beside the close button to switch styles. The site remembers the choice in this browser. The journal, maps, tent and dice tray share it.
- **Navigation** — Journal, Trails, About and D20. On phones use the bottom dock. Audio starts muted.
- **Star chart** — Start at Baldy Mountain on a winter night. Select **My location now** for local bearings at the current UTC time, or set a city, coordinates and UTC manually. The compass shows the selected site or its coordinates. The chart shows the Moon’s phase, illuminated fraction and direction. **Next moonlit night** advances the chart to a night with a bright Moon above the horizon. Choose **Look at Moon** to point the camera there. The sky is a snapshot and the landscape stays in place.
- **Sharing** — Use `#journal`, `#journal/bookshelf`, `#writings/<slug>`, `#map`, `#map/hike/philmont-baldy`, `#map/topo`, `#personal`, `#resume`, or `#dice`. Browser Back retraces page turns. Close returns to camp.
- **Keyboard shortcuts**:
  - **Menu** in the upper left or `M` — Show or hide the navigation and camp controls. The clearing opens with both tucked away.
  - `L` — Switch between morning and night in the clearing
  - `U` — Pick up or holster the UV flashlight at night
  - `F` — Cycle campfire intensity
  - `C` — Open the field camera or take a photo
  - `G` — Open guitar, piano and Studio
  - `P` — Meet the camp pug
  - `R` — Roll the d20
  - `Esc` — Close open panel, holster UV flashlight, or reset camera view
  - `W A S D` or `Arrow Keys` — Pan camera view
  - `Tab` — Navigate interactive controls cleanly with visible focus rings

---

## Customizing Your Site

The [customization guide](CUSTOMIZATION_GUIDE.md) lists each editable file and the page where you can check your change.

- [Publish an essay](CUSTOMIZATION_GUIDE.md#1-publish-an-essay) or [link a book to an essay](CUSTOMIZATION_GUIDE.md#2-add-a-book)
- [Update the trail atlas and camp map](CUSTOMIZATION_GUIDE.md#3-update-the-maps) or [publish a hike photo](CUSTOMIZATION_GUIDE.md#attaching-a-trail-photo)
- [Edit the tent, gallery and work history](CUSTOMIZATION_GUIDE.md#4-edit-the-tent-and-work-history)
- [Update the d20 and logbook](CUSTOMIZATION_GUIDE.md#5-edit-the-d20-and-logbook)
- [Adjust the campsite](CUSTOMIZATION_GUIDE.md#6-adjust-the-campsite) or [replace a 3D model](CUSTOMIZATION_GUIDE.md#7-replace-a-3d-model)
- [Preview locally and check Cloudflare settings](CUSTOMIZATION_GUIDE.md#8-preview-and-publish)
