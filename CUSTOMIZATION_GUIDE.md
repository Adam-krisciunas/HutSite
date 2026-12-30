# Customizing After the Treeline

Most changes start in [public/content](public/content/). Pick a row, edit the file, then open the address in the last column to check your change. Append the part starting with `#` to your local or preview URL.

| What you want to change | Where to edit | Where to check |
| --- | --- | --- |
| [Publish an essay](#1-publish-an-essay) | [writings](public/content/writings/) | `#journal` |
| [Add a book or link a review](#2-add-a-book) | [resume.json](public/content/resume.json) → `bookshelf` | `#journal/bookshelf` |
| [Record a hike](#3-update-the-maps) | [hikes.json](public/content/hikes.json) | `#map` |
| [Add or replace a trail photo](#attaching-a-trail-photo) | Select the hike in the atlas | `#map` |
| [Move a pin in the clearing](#camp-map) | [projects.json](public/content/projects.json) | `#map/topo` |
| [Edit the tent, links or gallery](#4-edit-the-tent-and-work-history) | [site.json](public/content/site.json) | `#personal` |
| [Update the résumé](#work-history) | [resume.json](public/content/resume.json) → `experience` | `#resume` |
| [Change a roll](#5-edit-the-d20-and-logbook) | [dice.json](public/content/dice.json) | `#dice` |
| [Change the host note](#logbook) | [logbook.json](public/content/logbook.json) | `#journal/logbook` |
| [Adjust the sky, weather or wildlife](#6-adjust-the-campsite) | [secrets.json](public/content/secrets.json) and scene settings | Night view |
| [Replace a model](#7-replace-a-3d-model) | [models.json](public/content/models.json) | Clearing and close-up |

**Editing on GitHub?** Open the linked file and use the pencil, or choose **Add file** in a folder. Commit to a branch and check the Cloudflare preview before merging into `main`. For a new essay, the build generates the index automatically. [Local setup and deployment](#8-preview-and-publish) are below.

**Everything committed here is public.** Keep drafts, original photos with private metadata and passwords elsewhere. In JSON, copy one object inside the relevant array, separate neighboring objects with a comma and leave the last one without a trailing comma. Each JSON example shows one entry. Keep the surrounding file intact.

## 1. Publish an essay

1. Create a file directly inside `public/content/writings/`. Use a short name such as `baldy-mountain.md`. The filename without `.md` is the **slug** used in links. Stick to letters, numbers and hyphens, up to 128 characters. Use lowercase for consistency.
2. Put the metadata at the very top, between the two `---` lines. Leave a blank line after the second line and write the essay in Markdown. Replace the sample values or remove optional lines.

```markdown
---
title: "Baldy Mountain"
date: 2026-12-11
category: "Field Notes"
coverImage: "./images/baldy-camp.jpg"
---

## Route
```

3. To add an image in the body, use `![Tent below Baldy Mountain](./images/baldy-camp.jpg)`. [Image paths](#images) work the same way across the site.
4. If the dev server is already running, run `npm run sync` in a second terminal and reload. Check `#journal` and `#writings/baldy-mountain`. Open the article to verify its title, cover and body.

[The indexer](scripts/sync-writings.mjs) rebuilds `posts` in `public/content/writings/index.json` on sync, dev startup and build. Manual changes to that file disappear on the next run. When working locally, include the regenerated index in your commit if it changed.

- A first-level `# Heading` can supply the title. The category defaults to `Field Notes`. The indexer estimates `readTime` and derives `excerpt` from the first suitable paragraph unless you supply them.
- Use `YYYY-MM-DD` for newest-first sorting. Undated pieces follow in slug order. **Future dates still publish immediately.**
- To retire a piece, remove its Markdown file and links to its slug, then sync again. Renaming a file also changes its address.

**Save place** records a reader’s position in the current browser, one bookmark per essay slug. Resume from Contents or from the essay itself. **Clear** removes that bookmark so the reader can save a different spot. A shared link always opens at the beginning. If you rename an essay, bookmarks under the previous slug will no longer appear.

## 2. Add a book

Open `public/content/resume.json` and find `bookshelf`. The shelf numbers entries in file order. Give each volume its own title and author. To check an entry, open `#journal/bookshelf` and search by title or author. Accents are optional. **With essays** shows only books linked to published writing.

```json
{
  "title": "The Sibyl",
  "author": "Pär Lagerkvist"
}
```

If you have a published essay, add `writing` to that same entry. The existing [Sibyl essay](public/content/writings/the-sibyl-par-lagerkvist.md) shows how the filename and link fit together.

```json
{
  "title": "The Sibyl",
  "author": "Pär Lagerkvist",
  "writing": "the-sibyl-par-lagerkvist"
}
```

Use one version per book. The title becomes a link only when `writing` exactly matches an indexed slug. Omit the extension and URL prefix. The shelf shows titles and authors without summaries. Setting `category: "Books"` in the essay also hides its excerpt in the journal contents.

## 3. Update the maps

### Trail atlas

In `public/content/hikes.json`, duplicate a nearby hike inside `hikes`. The first entry, `philmont-baldy`, is a complete example.

| Fields | What to enter |
| --- | --- |
| `id` | A unique, permanent key of 1–80 lowercase letters, digits or hyphens. Both local and published photos use it. |
| `state`, `area`, `title` | Two-letter US state code, park or area name, then the hike name. Use identical area spelling to group hikes together. |
| `lat`, `lon` | Decimal numbers without quotes. West longitudes are negative. |
| `status` | Use `wishlist` or `done`. To mark a hike complete, change only this field. |
| `region`, `distance`, `elevation`, `summary` | Text for the detail panel. Include units in your distance and elevation. |
| `highlights`, `tags` | Lists of strings. Use `[]` for an empty list. |
| `image`, `uvNote` | Optional default cover path and a note revealed with the UV layer. |

Open **Trails** and choose **Browse** or type a title, area, region, tag or state into the search field. The completion filters apply to search results too. Use **↑** and **↓** to move through results, **Enter** to open a hike and **Esc** to leave search.

Choose **Night sky here** to set the chart to the hike’s coordinates at 10 pm local solar time on the hike’s current date. The chart shows the corresponding UTC time. It uses longitude to estimate solar time, so it can differ from the local clock. This switches the clearing to night without changing the saved light preference or requesting the visitor’s location. Hikes without valid coordinates use the state label for the pin and omit this button.

Choose **Copy link** to share a specific hike. A link such as `#map/hike/philmont-baldy` uses the same permanent ID as the photos. It leaves out the search text, personal photos and display preferences. Changing the state or area can move an entry to another group without breaking that link.

### Attaching a trail photo

Choose the hike in the atlas. The atlas shows the first available image in the order below.

| Priority | How to set it | Who sees it | How to undo it |
| --- | --- | --- | --- |
| 1. Personal copy | **Add photo** or **Replace photo** | This browser profile on this site address | **Remove mine** |
| 2. Published photo | **Owner publishing → Publish photo** | Visitors to that environment without a personal copy | **Remove public photo** |
| 3. Default cover | Set the hike’s `image` to a path such as `./images/baldy-camp.jpg` and deploy | Anyone without either override | Change or remove `image` and deploy |

**To publish for everyone**, open the [production site](https://hutsite.agkrisciunas.workers.dev/#map), choose the hike, add a photo and expand **Owner publishing**. Enter the production owner key, select **Publish photo** and confirm. This replaces the shared image for that hike. Check in a private window after a minute. Your local copy can hide the result of publishing or deleting.

The picker accepts JPEG, PNG and WebP up to 20 MB. It resizes to a maximum of 1600 pixels on the long side and makes a JPEG without EXIF metadata. The result must fit in 2 MB. Keep your original elsewhere. Clearing browser storage removes personal copies. See [Cloudflare settings](#cloudflare-settings) if the publishing controls are missing.

### Camp map

The **Camp map** tab uses `public/content/projects.json`. Edit `mapTitle` and `mapSubtitle` for the heading and instructions. Copy an object in `pins`, give it a unique `id` and `code`, and choose `project`, `trail` or `curiosity` for `type`.

Here is the existing camp pin. Its `mapPin` uses percentages from the upper left. Increase `x` to move right and `y` to move down. The map limits `x` to 8–92 and `y` to 10–90.

```json
{
  "type": "project",
  "mapPin": { "x": 50, "y": 52 },
  "code": "MAP-04",
  "id": "night-camp-3d",
  "title": "After the Treeline",
  "summary": "The camp runs in your browser. I used Three.js to put my journal, hikes and a real star catalog in one clearing.",
  "links": [
    { "label": "See the source", "url": "https://github.com/Adam-krisciunas/HutSite" }
  ]
}
```

Set `uvOnly` to `true` for a hidden pin. Add a `uvNote` for extra text under UV. Test the map with the UV layer off and on at night. Anyone can read the underlying JSON.

## 4. Edit the tent and work history

Open `public/content/site.json`. The same file controls the tent and the site title.

| Change | Fields |
| --- | --- |
| Site identity | `title` sets the browser tab after loading. `moniker` and `name` label the site. Update [index.html](index.html) for the initial title, description, social sharing tags and fallback labels. |
| Introduction | `tagline` is the heading. Each string in `bioParagraphs` becomes one paragraph. |
| Interests | Each item in `interests` has `label`, `value` and `detail`. Optional `prop` adds a button for `map` or `dice`. |
| Contact cards | Each item in `links` takes `label`, `url` and an optional `note`. Use an HTTPS address, a `mailto:` link or a site route like `#resume`. |

When changing your email, check the `email` field in both site and résumé files and the tent’s separate email card. Its address and visible note are stored independently.

### Images

Upload a web-sized copy to [public/images/](public/images/). For example, `public/images/baldy-camp.jpg` becomes `./images/baldy-camp.jpg` in content. Keep spelling and capitalization identical. Files uploaded to the repository retain their metadata, so remove private location data first.

Copy an entry in `gallery` to add a tent photo. `alt` describes the image for screen readers. `caption` and `location` appear below it.

```json
{
  "src": "./images/baldy-camp.jpg",
  "alt": "A canvas tent lit by the campfire with Baldy Mountain between the pines",
  "caption": "The view from the fire",
  "location": "Baldy Mountain, New Mexico · 3D study"
}
```

### Work history

In [resume.json](public/content/resume.json), change `headline`, `location` and `email`. An empty `summary` hides the introduction. The email falls back to the site email.

- **Jobs** appear in `experience` order. Duplicate a role and update `period`, `role`, `org`, `location` and `points`. Each point is one bullet.
- **Skills** use a `group` heading and an `items` list in `skills`.
- **Education** accepts `degree`, `school`, `period` and optional `details`. Leave `education` as `[]` to hide the section.

Open `#resume` and select **Print / Save PDF**. Choose **Save as PDF** in the browser’s print dialog. Check page breaks and turn off browser headers and footers before saving.

## 5. Edit the d20 and logbook

In `public/content/dice.json`, find the object by `roll`. Edit its `tag` and `text`. Keep exactly 20 objects in `entries`, with each number from 1 through 20 appearing once. Here is roll 7 from the current file.

```json
{ "roll": 7, "tag": "D&D WISDOM", "text": "Always split the party, ball tf out and just 20-30 them." }
```

Open `#dice` and try a roll. The browser saves the number of the first roll each day.

### Logbook

[logbook.json](public/content/logbook.json) contains the built-in host entry. Edit `name`, `from` and `message` there. Keep its `id` stable. An empty list triggers the built-in fallback message.

Visitor notes live separately. Vite dev and preview share a local file under `.vite/`. The deployed Worker uses Cloudflare KV. If the API is unavailable the site can fall back to browser storage. Editing the host entry never deletes a visitor’s note. See [Cloudflare settings](#cloudflare-settings) for the shared logbook and moderation key.

## 6. Adjust the campsite

**To try a setting**, open **Menu** or press `M`. Press `L` to switch between day and night. A link ending in `?time=day` opens in daylight. The UV flashlight, map ink, star chart and aurora are night features.

| What to try | Where to change the defaults |
| --- | --- |
| **Radio & weather** → choose a station and select **Listen** if muted | [campControls.js](src/ui/campControls.js) holds station names. [audio.js](src/interaction/audio.js) mixes the campsite sounds. [radio.js](src/interaction/radio.js) schedules the music. |
| **Radio & weather → Season** | [seasons.js](src/scene/seasons.js) maps months to seasons. [seasonalDetails.js](src/scene/seasonalDetails.js) places the aspens, flowers and leaves. [environment.js](src/scene/environment.js) handles snow, the mountain and fireflies. |
| Choose Clear, Rain, Mist or Snow. Set **Aurora → On** and look north after dark. | [weather.js](src/scene/weather.js) controls simulated weather and northern lights. `fronts` sets the automatic sequence. |
| **Star chart → My location now**, or enter coordinates and a UTC time | [astronomy.js](src/scene/astronomy.js) holds `DEFAULT_OBSERVATION`. The initial sky uses a fixed winter observation at Baldy. Update the time for a current snapshot. |

### Photograph the clearing

Open **Menu → Camera** or press **C** in the 3D clearing. Drag or use the arrow keys, then choose **1×**, **2×** or **3×**. The grid helps with framing. Press the shutter or **C**, check the preview and select **Save JPG**. **Retake** keeps the lens and **Esc** returns to camp.

The postcard uses `moniker` from [site.json](public/content/site.json), the camp emblem, season, light, weather and compass bearing. [campPrint.js](src/ui/campPrint.js) draws the border and caption. Turn **Frame** off for the image alone. Both versions are created in the browser and omit the menus, grid, chart coordinates and panel text. Nothing is uploaded.

### Find the Moon

The opening sky uses a fixed time at Baldy Mountain when the Moon is below the horizon. In **Star chart**, choose a location and UTC time. The desktop compass shows the observing site and the direction you’re facing. **My location now** requires browser permission and takes a single location and time reading. The chart calculates the sky locally.

**Next moonlit night** advances the clock to a night with at least 99% illumination, the Moon 18° or more above the horizon and the Sun at least 6° below it. Use **Look at Moon** to turn toward the Moon when it’s above the horizon. Trees or weather can still obscure it.

[moon.js](src/scene/moon.js) estimates the position and lighting locally using the observer’s latitude, longitude and UTC. The calculation assumes sea level and ignores atmospheric refraction. [sky.js](src/scene/sky.js) gives the lunar disc a minimum radius of three pixels so it stays visible on small screens.

### Seasons

**Auto** follows the local calendar, with spring starting in March, summer in June, autumn in September and winter in December. A manual selection stays in the current browser. Choose **Auto** to follow the calendar again.

A shared link can override the saved season and light on arrival. Try `?season=spring&time=day`, `?season=summer&time=night`, `?season=autumn&time=day` or `?season=winter&time=night`. Opening the link leaves saved preferences intact. The sky chart keeps its own observing date.

Weather is a separate control. Automatic snowfall is limited to winter. Manual snow works year-round. In winter, snow builds up on the clearing, rocks and pines during snowfall, and rain thins it. Reduced motion keeps falling leaves and blinking fireflies still.

### Play the acoustic guitar

Select the guitar beside the map boulder, press **G**, or open **Menu → Radio & weather → Guitar & piano**. Pluck the strings with keys **1–6**, tap them or swipe across them. Playing lowers any music until you close the guitar.

- **Match a tune** plays a short pattern. Repeat the notes in order at your own pace. Use **Replay** to hear it again. A missed note lets you retry that step.
- **Make a tune** remembers 2–8 string choices. Tap **Match mine** to hear them at a steady tempo. Playback starts automatically at eight notes. The pattern stays in memory until you leave the exercise. No microphone is involved.

To change the six challenges, edit `tunes` in [campGuitar.js](src/ui/campGuitar.js). Each row is a sequence of string buttons, numbered 1 for low E through 6 for high E. The guitar and radio share the [plucked string sound](src/interaction/acoustic.js). The [3D guitar](src/scene/campGear.js) sits in the clearing at the coordinates in [props.js](src/scene/props.js).

### Play the grand piano

Press **G** and choose **Piano**. Play the keys with a mouse, several fingers or the computer keys shown on screen. Strike near the front edge of a key for a louder note. Hold **Space** or tap **Sustain** to let notes ring after you lift your fingers.

Use **−** and **+** to shift by an octave across the 88 keys from A0 to C8. Turn a phone sideways to see two octaves. Live playing leaves your saved loop untouched. To export a piano loop, choose **Grand piano** in Studio and place notes on the grid.

### Make a loop in Studio

Open the guitar and choose **Studio**. Use the instrument menu at the top left to switch the whole loop between acoustic guitar, grand piano, electric piano, marimba, plucked bass and music box. You can switch while playing. Bass sounds one octave lower and music box one octave higher. The grid shows the pitches you hear.

Press **Play loop** to hear the starter pattern or **Clear bar** to start blank.

- Each row is a string, from low E at the top to high E at the bottom. Each column lasts half a beat. Tap a square to add or remove a note, or drag across several. Stack notes in one column for a chord.
- Choose **Open** or a fret from 1 to 12. Tap the pitch at the left to hear it. On other instruments, **Shift** raises the pitch by the selected number of semitones. This only affects new notes. To change an existing note, tap it off and back on.
- Use **+** to add up to four bars total. **Clear bar** becomes **Remove bar** on an empty extra bar. **Undo** reverses the last edit, including a whole drag.
- Adjust **Tempo** while the loop plays. The browser remembers one pattern, its instrument and its tempo on this device. **Save WAV** downloads one pass at the selected tempo, ready to repeat in an audio editor.

To change the starting pattern, edit `starter()` in [guitarScore.js](src/interaction/guitarScore.js). For example, `bar[0][0] = 0` plays the low E string open on the first beat. Use `null` for a rest. Existing saved patterns take precedence.

### Guitar station

Select **Guts’ Theme** on the radio to hear the browser play a guitar arrangement of Susumu Hirasawa’s music. The link below the station mutes camp and opens Max Backman’s recording on Spotify.

In [gutsTheme.js](src/interaction/gutsTheme.js), the first row of `picking` starts with `40, 47, 59, 61`. These are note numbers for low E, B, the next B and C♯. Each slot lasts half a beat. Zero leaves space for the strings to ring. The synthesizer creates one short vibration for each pitch and repeats it a little softer each time. Change a number by 12 to move a note by one octave. Retune the station to hear the opening again.

### Constellations and wildlife

Edit `public/content/secrets.json` to change names or notes.

- In `constellations`, `stars` contains Hipparcos IDs from [brightStars.json](src/content/brightStars.json). Each pair in `edges` uses **zero-based positions** in that list. In the Little Dipper, `[0, 1]` joins HIP 11767 to HIP 85822. Keep the IDs in order when changing a label. Check the result at the intended place and time.
- In `woodsSecrets`, `whisper` is the short hint and `note` is the longer text. Keep `id` and `type` when revising text. `bearingDeg` runs clockwise from north, so 90 is east. `distance` places the object out from camp and `elevation` raises it. Check the sightline with the UV flashlight after moving it.
- The pug is a regular camp prop. Select it or press `P` in either light to inspect it.

## 7. Replace a 3D model

1. Use a new filename so you can switch back easily. Export a self-contained GLB from Blender with Y up. Put it in [public/models/](public/models/). If using glTF with separate textures and buffers, include those files at their relative paths.
2. In `public/content/models.json`, find the matching `props` slot or the `secrets` entry with the same ID as the discovery. Set `url` to the lightweight model used in the clearing. For example, `props.pug` uses `./models/pug-camp.glb`.
3. For the pug or a discovery with a close-up, set `detailUrl` to the detailed model, or remove that field to use one file. The pug uses `./models/pug.glb` for inspection. Its camp model needs the `listen`, `yawn` and `sleep` morph targets for animation.
4. Adjust `scale` uniformly. `positionOffset` takes `[x, y, z]` in local units and `rotationDeg` takes three angles in degrees. Start with the current settings. Check the base against the ground, then rotate the close-up and test clicking or tapping the model.

An empty `url` keeps the built-in tent, log, journal, flashlight, dice tray, map or fire. The pug requires a working model URL. To undo a replacement, restore its previous manifest entry and any overwritten assets.

For the original sculpts, follow the [model build instructions](assets/models/README.md). The [pug sculpt](scripts/models/sculpt_pug.py) controls its shape, collar and poses. [props.js](src/scene/props.js) controls the timing. Changing only the detailed file leaves the campsite pose unchanged.

## 8. Preview and publish

### Local setup

From the repository root with Node.js 20.19 or newer and the committed lockfile, run these commands. Run `npm ci` on first setup or after the dependencies change.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. To check the production build, stop the dev server with Ctrl+C and run the following.

```sh
npm run sync
npm run build
npm run preview
```

Check the route from the table above, then try it on a narrow screen and in both light modes. The build recreates `dist/` from the source files. Commit the edited files and assets. Leave the build output out of Git.

### Cloudflare settings

The [live site](https://hutsite.agkrisciunas.workers.dev/) runs on the **hutsite** Worker. For ordinary content changes, push a branch, review its preview in **Workers & Pages → hutsite → Builds**, then merge into `main`. Confirm the deployed commit under **Deployments**.

[wrangler.jsonc](wrangler.jsonc) binds `LOGBOOK_KV` to two separate stores. **Merging code does not copy preview photos or logbook entries into production.**

| Environment | Where to check the namespace | Expected ID ending |
| --- | --- | --- |
| Production | Top-level `kv_namespaces` | `b13e` |
| Branch previews | `previews.kv_namespaces` | `b818` |

The production build includes a snapshot of the site, résumé, projects, hikes, dice, secrets and writing index. Edit `public/content/` and rebuild to update it. The local dev server still reads those JSON files directly. The trail atlas loads the first time you open the map. Keep the entire `dist/assets/` directory with the matching build.

[The browser policy](public/_headers) permits local scripts and the WebAssembly model decoder. Host new images, fonts and models in this repository. Only files with build-generated names belong under `/assets/`, where the cache lifetime is one year.

Keep the binding name `LOGBOOK_KV`. Both features use it, with separate keys for `logbook:entries` and `photo:<hike-id>`. A namespace ID identifies storage. It cannot authorize photo uploads.

- **Build settings** use `main`, `npm run build` and `npx wrangler deploy` for production. The [Worker](worker/index.js) handles API requests and serves the built site from `dist/`.
- **Write limits** use the `WRITE_LIMITER` binding. Cloudflare allows 12 attempts per minute per IP and hostname at each edge location, with separate counts for logbook submissions and owner actions. This is a burst limit. The shared logbook also applies a 15-second cooldown per IP. Reads do not consume either budget.
- **Photo publishing** needs a Worker secret named `TRAIL_PHOTO_KEY`. Under **Settings → Variables and Secrets**, add it as a **Secret** and deploy. Use a random value saved in a password manager. Keep secrets out of Git, browser code and `VITE_` variables. Removing this secret disables edits but leaves existing public photos readable.
- **Preview publishing** uses a separate key. Sign in to Wrangler and confirm the preview name in Cloudflare. Replace `PREVIEW_NAME` in `npx wrangler@4 preview secret put TRAIL_PHOTO_KEY --worker-name hutsite --name PREVIEW_NAME` and type the preview key at the prompt. This creates a preview deployment.
- **Logbook moderation** uses a separate optional `LOGBOOK_ADMIN_KEY`. The [logbook handler](functions/api/logbook.js) checks the `X-Admin-Key` header on `DELETE /api/logbook?id=<entry-id>`. Check the environment and entry ID before removing a note.

To test publishing locally, build first, put a temporary `TRAIL_PHOTO_KEY` in the ignored file `.dev.vars` and run `npx wrangler@4 dev --local`. The regular Vite preview supports personal photos only.

**Custom domain.** The existing Workers address works without purchasing a domain. To use one you own, go to **Settings → Domains & Routes → Add → Custom Domain**. For a five-year budget, compare the first-year price plus four renewals. For example, $12/yr for five years totals $60 before fees. Browser-only photos stay on their original site address.

## Troubleshooting

| Symptom | First check |
| --- | --- |
| Essay missing or book title stays plain | Run `npm run sync`. Check the filename, lowercase `.md` extension and exact slug in `writings/index.json`. |
| Edits disappear or the build fails | Check commas, straight double quotes and matching brackets. Read the first error. Make changes in the source file and rebuild. |
| Broken image | Verify the file was committed and the `./images/` path matches its capitalization. Open the image URL directly. |
| A hike is missing | Clear the filters, check the two-letter state code and verify the hike has a unique ID. |
| **Owner publishing** is missing | Add a photo first. Use the Worker deployment for the intended environment. Check the response header below. |
| A visitor sees a different photo | Try **Remove mine** or a private window. Confirm the public image was published on the intended deployment. |
| A change only appears on a branch | Compare the deployed commit with `main`. Check that you opened the production address. |

These read-only checks use the production Worker. Substitute the preview address to check a branch.

```sh
curl -sS https://hutsite.agkrisciunas.workers.dev/api/logbook
curl -sS -D - -o /dev/null 'https://hutsite.agkrisciunas.workers.dev/api/trail-photo?id=philmont-baldy'
```

The logbook should report `mode` as `shared`. The photo endpoint returns HTTP 204 for an empty slot or 200 for a JPEG. `X-Trail-Publishing: on` means the Worker has both the KV binding and the photo secret. HTML or a 404 means the request missed the photo API.
