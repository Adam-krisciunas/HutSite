/**
 * Embedded fallback data mirroring public/content/* 1:1.
 * Used when fetch() is unavailable (e.g., opening dist/index.html over file://)
 * or if a single runtime JSON/Markdown request fails.
 */
export const FALLBACK_DATA = {
  site: {
    title: 'After the Treeline — Personal Camp & Portfolio',
    moniker: 'AFTER THE TREELINE',
    name: 'Your Name',
    tagline: 'Software engineer, trail wanderer, and student of quiet systems.',
    location: 'Pacific Northwest · Elev. 1,420 ft',
    status: 'Open to thoughtful engineering work & interesting conversations',
    email: 'hello@yourdomain.com',
    links: [
      {
        label: 'GitHub',
        url: 'https://github.com',
        note: 'Open-source tools, spatial UI experiments, and production code',
      },
      {
        label: 'LinkedIn',
        url: 'https://linkedin.com',
        note: 'Career timeline, engineering roles, and recommendations',
      },
      {
        label: 'Email',
        url: 'mailto:hello@yourdomain.com',
        note: 'Best way to reach me about roles, projects, or trail recommendations',
      },
    ],
    bioParagraphs: [
      'I build resilient web software, hike steep coastal trails in bad weather, and keep field notes on engineering craft, philosophy, and stories that stay with me longer than they should.',
      'This clearing is my corner of the internet — part portfolio, part reading log, and part interactive workshop for ideas that deserve more texture than a static landing page.',
      'When I step away from the keyboard, you will usually find me planning an overnight ridge loop, slowly glazing a 28mm miniature at a quiet desk, or prepping a wilderness hex-crawl for Thursday night tabletop sessions.',
    ],
    interests: [
      {
        label: 'Trail Log',
        value: 'PNW Ridges & Alpine Loops',
        detail: 'Long switchbacks, mossy cedar basins, and thermos coffee above 4,000 ft in coastal mist.',
      },
      {
        label: 'Warhammer 40k',
        value: 'Miniature Painting & Lore',
        detail: 'Patient, high-detail painting sessions with rain at the window — soft spot for the First Legion and the Ten Thousand.',
      },
      {
        label: 'Tabletop RPGs',
        value: 'Wilderness Hex-Crawls & Worldbuilding',
        detail: 'Running grounded, player-driven D&D campaigns built around exploration, factions, and improvisation.',
      },
      {
        label: 'Quiet Animation',
        value: 'Mushishi · Frieren · Vinland Saga · Dungeon Meshi',
        detail: 'Stories that trust atmosphere, ecological detail, and unhurried pacing over constant spectacle.',
      },
      {
        label: 'Philosophy & Craft',
        value: 'Absurdism, Stoicism & Systems Design',
        detail: 'Reading Camus, Le Guin, and Marcus Aurelius alongside software architecture books.',
      },
    ],
    gallery: [
      {
        src: './images/gallery-cascade-ridge.svg',
        alt: 'Layered alpine ridge silhouettes emerging through morning mist above timberline',
        caption: 'Early climb above the marine layer — the switchbacks always make sense once the pines thin out.',
        location: 'North Cascades, WA · 5,140 ft',
      },
      {
        src: './images/gallery-starlight-camp.svg',
        alt: 'Warm canvas A-frame tent glowing beneath tall hemlocks and a starry night sky',
        caption: 'Camp pitched just past dusk with clear air, dry cedar kindling, and a Perseid streak overhead.',
        location: 'Cedar Basin Bivouac · 3,420 ft',
      },
      {
        src: './images/gallery-miniatures.svg',
        alt: 'Painted tabletop miniatures lit by a warm desk lamp on a dark wooden shelf',
        caption: 'Slow evening progress at the painting bench — two thin coats, steady breathing, zero rush.',
        location: 'Home Workbench',
      },
      {
        src: './images/gallery-foxfire-trail.svg',
        alt: 'Small bioluminescent forest mushrooms glowing softly along mossy cedar roots in the dark',
        caption: "Faint green foxfire glowing on damp cedar bark after an autumn storm — the seed idea for this site's UV flashlight.",
        location: 'Olympic Peninsula · 1,180 ft',
      },
    ],
  },

  resume: {
    headline: 'Software Engineer & Systems Builder',
    summary: 'Product-minded software engineer focused on resilient web architecture, interactive interfaces, and crisp developer tooling. Experienced taking ambiguous ideas from architecture sketches to fast, maintainable production systems.',
    location: 'Pacific Northwest (Open to Remote & Hybrid)',
    email: 'hello@yourdomain.com',
    experience: [
      {
        period: '2024 — Present',
        role: 'Software Engineer',
        org: 'Your Current Company / Studio',
        location: 'Seattle, WA',
        points: [
          'Architected core interactive web workflows and reduced median page load latency by 45% through bundle splitting and rendering optimizations.',
          'Led a shared design-system and accessibility overhaul across a team of 6 engineers, cutting UI regressions and improving keyboard navigation coverage.',
          'Built internal observability dashboards and rapid prototyping tools adopted across three product engineering squads.',
        ],
      },
      {
        period: '2022 — 2024',
        role: 'Full-Stack Developer',
        org: 'Previous Company / Engineering Team',
        location: 'Portland, OR',
        points: [
          'Designed and shipped offline-tolerant sync pipelines and real-time collaborative workspaces backed by PostgreSQL and WebSockets.',
          'Partnered closely with product designers to deliver responsive Canvas and SVG data visualizations running smoothly on mobile and desktop.',
          'Automated release verification and end-to-end smoke checks, cutting production hotfixes by more than half.',
        ],
      },
      {
        period: '2021 — 2022',
        role: 'Junior Systems & Web Engineer',
        org: 'Early-Stage Product Lab',
        location: 'Remote',
        points: [
          'Implemented modular API services in Node.js and Python with clear OpenAPI contracts and comprehensive integration tests.',
          'Maintained technical documentation, onboarding runbooks, and developer CLI utilities used daily by the engineering team.',
        ],
      },
    ],
    education: [
      {
        period: '2017 — 2021',
        degree: 'B.S. in Computer Science',
        school: 'Your University',
        details: 'Focus in Distributed Systems, Computer Graphics, and Human-Computer Interaction. Minor coursework in Philosophy.',
      },
    ],
    skills: [
      {
        group: 'Languages',
        items: ['TypeScript', 'JavaScript (ES2022+)', 'Python', 'Rust', 'SQL', 'HTML / CSS'],
      },
      {
        group: 'Web & Systems',
        items: ['Node.js', 'PostgreSQL', 'REST & WebSockets', 'Offline-First / IndexedDB', 'Performance Profiling', 'Accessibility (WCAG)'],
      },
      {
        group: 'Graphics & Tooling',
        items: ['Three.js / WebGL', 'GLSL Shaders', 'Canvas & SVG', 'Vite', 'Linux & Git', 'Playwright E2E'],
      },
    ],
    bookshelf: [
      {
        title: 'The Myth of Sisyphus',
        author: 'Albert Camus',
        category: 'Philosophy',
        note: 'A lucid case for creating your own meaning with calm persistence — unexpectedly practical when wrestling legacy systems.',
      },
      {
        title: 'Braiding Sweetgrass',
        author: 'Robin Wall Kimmerer',
        category: 'Nature',
        note: 'Botanical science woven with deep attention to moss, old-growth forests, and reciprocity.',
      },
      {
        title: 'Designing Data-Intensive Applications',
        author: 'Martin Kleppmann',
        category: 'Engineering',
        note: 'The clearest mental model of storage engines, replication, and distributed trade-offs on my shelf.',
      },
      {
        title: 'Helsreach',
        author: 'Aaron Dembski-Bowden',
        category: 'Warhammer 40k',
        note: "Sharp character study disguised as a siege novel; Grimaldus's arc stays with you.",
      },
      {
        title: 'The Left Hand of Darkness',
        author: 'Ursula K. Le Guin',
        category: 'Science Fiction',
        note: 'The crossing of the Gobrin Ice remains some of the finest endurance travel writing in any genre.',
      },
      {
        title: 'Meditations',
        author: 'Marcus Aurelius',
        category: 'Philosophy',
        note: 'Private evening reminders to stay steady, curious, and honest — best read a page at a time.',
      },
    ],
  },

  projects: {
    mapTitle: 'Cascade Clearing — Field & Project Topo',
    mapSubtitle: 'Explore engineering builds, favorite ridge routes, hobby curiosities, and unmarked UV-ink waypoints.',
    pins: [
      {
        id: 'trail-ledger',
        type: 'project',
        code: 'MAP-01',
        title: 'Wayfinder — Offline Topo Journal',
        year: '2026',
        elevation: '4,820 ft',
        role: 'Full-Stack & Spatial UI',
        mapPin: { x: 20, y: 26 },
        image: './images/project-wayfinder.svg',
        summary: 'A lightweight, offline-first hiking log that turns raw GPX tracks into clean elevation profiles, contour previews, and searchable field notes.',
        highlights: [
          'Parses 100k+ GPX track points locally in under 40ms with zero server round-trips',
          'Zero-dependency SVG contour renderer with crisp black-and-white print export',
          'Local IndexedDB storage with portable Markdown journal exports',
        ],
        tags: ['TypeScript', 'SVG', 'IndexedDB', 'GPX'],
        links: [
          { label: 'Source Code', url: 'https://github.com' },
          { label: 'Field Essay', url: '#writings/on-walking-in-the-dark' },
        ],
        uvNote: 'Built after losing signal at mile nine in sideways rain and deciding a hiking notebook should never require a cloud login.',
      },
      {
        id: 'lexicon-engine',
        type: 'project',
        code: 'MAP-02',
        title: 'Marginalia — Graph Reader for Dense Books',
        year: '2025',
        elevation: '3,190 ft',
        role: 'Design & Systems',
        mapPin: { x: 46, y: 22 },
        image: './images/project-marginalia.svg',
        summary: 'A distraction-free personal reading workspace for linking philosophical passages, footnotes, and recurring themes across books.',
        highlights: [
          'Full-text fuzzy search index compiled to WebAssembly under 180 KB',
          'Bidirectional citation graph with keyboard-first dark editorial typography',
          'Exports clean static Markdown dispatches directly to personal sites',
        ],
        tags: ['Rust', 'WebAssembly', 'SQLite', 'Typography'],
        links: [
          { label: 'Source Code', url: 'https://github.com' },
          { label: 'Reading Notes', url: '#writings' },
        ],
        uvNote: 'Currently connects Camus, Mushishi episodes, and Horus Heresy footnotes on one surprisingly coherent graph.',
      },
      {
        id: 'campaign-codex',
        type: 'project',
        code: 'MAP-03',
        title: 'Grimoire — Tabletop Campaign & Lore Engine',
        year: '2025',
        elevation: '2,640 ft',
        role: 'Creator & Engineer',
        mapPin: { x: 74, y: 30 },
        image: './images/project-grimoire.svg',
        summary: 'An interactive world-building toolkit for tabletop RPG groups featuring hex-crawl fog of war, faction clocks, and seeded weather tables.',
        highlights: [
          'Live fog-of-war canvas sync for player handout screens over local network',
          'Deterministic seeded encounter, rumor, and mountain weather generators',
          'Keyboard-first DM ledger designed to stay out of the way at the table',
        ],
        tags: ['Node.js', 'Canvas', 'Procedural Gen', 'Tabletop'],
        links: [{ label: 'Source Code', url: 'https://github.com' }],
        uvNote: 'Born the night my players bypassed twelve hours of dungeon prep to adopt a suspicious swamp frog and negotiate a river toll.',
      },
      {
        id: 'night-camp-3d',
        type: 'project',
        code: 'MAP-04',
        title: 'After the Treeline — Interactive 3D Camp',
        year: '2026',
        elevation: '1,420 ft',
        role: 'Design, 3D & Code',
        mapPin: { x: 50, y: 52 },
        image: './images/project-night-camp.svg',
        summary: 'This website: a fast, stylized Three.js campfire clearing with procedural PBR canvas textures, a spatial UV flashlight shader, and plain-text Markdown publishing.',
        highlights: [
          'Stays under 65 draw calls using instanced pines and procedural canvas textures',
          'Shared GLSL UV beam uniforms linking constellations, wildlife eyes, and treeline easter eggs',
          'Plain JSON and Markdown content layer with automatic writings indexing',
        ],
        tags: ['Three.js', 'GLSL', 'Vite', 'Web Audio'],
        links: [
          { label: 'Design Notes', url: '#writings/mushishi-and-quiet-worlds' },
          { label: 'Resume', url: '#resume' },
        ],
        uvNote: 'Click the flashlight on the cedar log and sweep both the high northern sky and the dark gaps between the pines.',
      },
      {
        id: 'cascade-ridge-loop',
        type: 'trail',
        code: 'TRL-01',
        title: 'Cascade Ridge Loop — Dusk Descent',
        year: '2026',
        elevation: '5,140 ft',
        role: '11.4 mi · +2,850 ft',
        mapPin: { x: 22, y: 66 },
        image: './images/gallery-cascade-ridge.svg',
        summary: 'A steep hemlock-to-granite loop that trades coastal fog for sweeping alpine views before dropping back into quiet old-growth timber.',
        highlights: [
          'Best hiked late afternoon into blue hour with a warm red-mode headlamp',
          'Reliable spring water near mile 6.2 just below the tarns',
          'Frequent barred owl calls along the lower cedar switchbacks',
        ],
        tags: ['Alpine Loop', 'Night Hike', 'PNW'],
        links: [{ label: 'Read Night-Walking Essay', url: '#writings/on-walking-in-the-dark' }],
        uvNote: 'Mile 8.4 rock cairn is the exact spot where a stubborn state-machine bug finally clicked into place.',
      },
      {
        id: 'cedar-basin-overlook',
        type: 'trail',
        code: 'TRL-02',
        title: 'Cedar Basin Overlook — Starlight Bivouac',
        year: '2025',
        elevation: '3,420 ft',
        role: '6.8 mi · Overnight',
        mapPin: { x: 80, y: 62 },
        image: './images/gallery-starlight-camp.svg',
        summary: 'A sheltered granite bench with an unobstructed northern sky window, zero cell service, and enough dry cedar for a steady cooking fire.',
        highlights: [
          'Bortle Class 3 dark sky — Milky Way core visible within 20 minutes of eye adaptation',
          'Protected from prevailing coastal wind by a natural basalt amphitheater',
          'Ideal spot for hot coffee and sketching contour maps at sunrise',
        ],
        tags: ['Bivouac', 'Stargazing', 'Dark Sky'],
        links: [{ label: 'Camp Gallery', url: '#personal' }],
      },
      {
        id: 'hobby-workbench',
        type: 'curiosity',
        code: 'CUR-01',
        title: 'The Painting Desk — Two Thin Coats',
        year: 'Ongoing',
        elevation: 'Desk Lamp',
        role: '28mm Miniatures',
        mapPin: { x: 36, y: 78 },
        image: './images/gallery-miniatures.svg',
        summary: 'A quiet corner for wet palettes, sable brushes, dark emerald robes, and auramite gold trim — slow craft that rewards steady hands.',
        highlights: [
          'Favorite palettes: deep Caliban green cloaks and weathered antique gold armor',
          'Rain soundscape + long-form history or philosophy audiobooks',
          'A practical cure for staring at glowing rectangles all week',
        ],
        tags: ['Warhammer 40k', 'Miniatures', 'Craft'],
        links: [{ label: 'Read Miniature Essay', url: '#writings/grimdark-and-absurdism' }],
      },
      {
        id: 'tabletop-sanctum',
        type: 'curiosity',
        code: 'CUR-02',
        title: 'Thursday Hex-Crawl Ledger',
        year: 'Ongoing',
        elevation: 'Table 01',
        role: 'Game Master',
        mapPin: { x: 64, y: 76 },
        image: './images/project-grimoire.svg',
        summary: 'Ongoing wilderness sandbox campaign tracked with hand-drawn hex maps, lingering faction clocks, and a battered set of polyhedral dice.',
        highlights: [
          '42 sessions deep in a misty northern borderlands setting',
          'Every session begins with a d20 weather and omen roll',
          'Zero railroad plots — players shape the map permanently',
        ],
        tags: ['D&D', 'Worldbuilding', 'Dice'],
        links: [{ label: 'Roll the Camp D20', url: '#dice' }],
      },
      {
        id: 'uv-caliban-cairn',
        type: 'curiosity',
        code: 'UV-01',
        title: 'Unmarked Cairn — The Northern Watch',
        year: 'Secret',
        elevation: 'Treeline N',
        role: 'UV Trail Note',
        mapPin: { x: 32, y: 40 },
        image: './images/gallery-miniatures.svg',
        summary: 'Inked in invisible ultraviolet pigment along the northern clearing edge: two legendary sentinels keep silent perimeter watch between the pines.',
        highlights: [
          'Bearing 348° NNW: hooded silhouette with emerald visor lenses and winged-sword sigil',
          'Bearing 022° NNE: tall crested golden helm and guardian spear in the cedar shadows',
          'Only visible when illuminated directly by the 365nm UV flashlight',
        ],
        tags: ['UV Secret', 'Dark Angels', 'Custodes'],
        links: [],
        uvOnly: true,
        uvNote: 'Sweep the UV flashlight slowly left and right across the dark northern treeline just past the firelight.',
      },
      {
        id: 'uv-foxfire-hollow',
        type: 'trail',
        code: 'UV-02',
        title: 'Foxfire Hollow — Bioluminescent Spur',
        year: 'Secret',
        elevation: 'Rootline',
        role: 'UV Spur Trail',
        mapPin: { x: 66, y: 46 },
        image: './images/gallery-foxfire-trail.svg',
        summary: 'An unmarked moss spur traced in pale cyan ink, marking clusters of glowing mycena fungi and nocturnal wildlife watching from the brush.',
        highlights: [
          'Three foxfire mushroom clusters tucked along damp cedar roots around camp',
          'Five pairs of nocturnal wildlife eyes — owls in the high canopy, deer and fox below',
          'Five hidden constellations aligned to the real stars overhead',
        ],
        tags: ['UV Secret', 'Foxfire', 'Constellations'],
        links: [],
        uvOnly: true,
        uvNote: 'Look up with the UV beam active to connect the five hidden constellations above the clearing.',
      },
    ],
  },

  dice: {
    entries: [
      { roll: 1, tag: 'CRITICAL FAIL', text: 'You bumped the paint pot with your elbow. Take a slow breath, grab a damp brush, and call it involuntary weathering.' },
      { roll: 2, tag: 'FIELD NOTE', text: 'A raven watches silently from a hemlock bough. It clearly knows you still have an open branch from three weeks ago.' },
      { roll: 3, tag: 'PHILOSOPHY', text: 'Diogenes tossed his wooden cup after seeing a child drink from cupped hands. Delete one unnecessary dependency today.' },
      { roll: 4, tag: 'WARHAMMER', text: 'Two thin coats solve more problems in miniature painting — and software architecture — than anyone likes to admit.' },
      { roll: 5, tag: 'TRAIL LORE', text: 'The steepest switchbacks always feel pointless until the exact bend where the timber opens to the ridge.' },
      { roll: 6, tag: 'NIGHT WOODS', text: 'Certain forest fungi emit faint green foxfire in the dark to draw nocturnal beetles that carry their spores across damp bark.' },
      { roll: 7, tag: 'D&D WISDOM', text: 'Never split the party — unless you are running git bisect, in which case split the party recursively.' },
      { roll: 8, tag: 'QUIET MEDIA', text: 'When the internet gets too loud, brew a mug of hot tea and revisit a single quiet episode of Mushishi.' },
      { roll: 9, tag: 'PARADOX', text: 'If you replace every module on your personal website over five years, is it still the same site? Ship of Theseus, cleaner CSS.' },
      { roll: 10, tag: 'CAMPFIRE', text: 'You shift a cedar log with a stick, sparks rise into the dark, and your shoulders drop an inch without being asked.' },
      { roll: 11, tag: 'PHILOSOPHY', text: 'Nietzsche walked six to eight hours a day through alpine valleys while drafting notebooks. Motion untangles what desks freeze.' },
      { roll: 12, tag: 'WORKBENCH', text: 'Painting the eyes on a 28mm miniature requires steady elbows, a sharp sable tip, and holding your breath like a watchmaker.' },
      { roll: 13, tag: 'TREELINE', text: 'Coastal mist settles between the trunks. Something with antlers — or a quiet barred owl — is watching from the dark.' },
      { roll: 14, tag: 'CRAFT', text: 'Fast, legible, and tactile outlasts noisy and bloated every single time.' },
      { roll: 15, tag: 'PERCEPTION', text: 'Perception check succeeded: pick up the UV flashlight resting on the cedar log and sweep slowly along the northern pines.' },
      { roll: 16, tag: 'PHILOSOPHY', text: '"Attention is the rarest and purest form of generosity." — Simone Weil' },
      { roll: 17, tag: 'TRAIL', text: 'Cold pine air and thermos coffee on a misty granite overlook beat almost any indoor venue on earth.' },
      { roll: 18, tag: 'NIGHT SKY', text: 'Raise the UV beam into the high stars — five constellations wait along the real starfield, and shooting stars cross on their own schedule.' },
      { roll: 19, tag: 'LORE', text: 'Old forest rumors say a hooded marine of the First Legion and a golden sentinel of the Ten Thousand both admire a quiet perimeter.' },
      { roll: 20, tag: 'NATURAL 20', text: 'Critical Success! The embers flare bright, a meteor cuts the ridge, and the next stubborn bug folds on the very first breakpoint.' },
    ],
  },

  secrets: {
    constellations: [
      {
        id: 'the-wayfarer',
        name: "The Wayfarer's Compass",
        subtitle: 'North-Northeast · Navigation',
        lore: 'A four-point trail diamond anchored by a bright northern guide star — the first pattern hikers pick out once camp settles down.',
        stars: [
          [22, 58, 1.1],
          [12, 46, 1.7],
          [22, 46, 1.4],
          [32, 46, 1.7],
          [22, 34, 1.5],
          [8, 52, 2.3],
          [36, 40, 2.2],
        ],
        edges: [
          [0, 1], [1, 4], [4, 3], [3, 0],
          [0, 2], [2, 4], [1, 2], [2, 3],
          [1, 5], [3, 6],
        ],
      },
      {
        id: 'the-winged-blade',
        name: 'The Winged Blade',
        subtitle: 'East-Southeast · Vigil',
        lore: 'An upright sword flanked by swept pinions in the eastern sky — an old heraldic silhouette remembered from forest worlds far beyond this ridge.',
        stars: [
          [104, 60, 1.2],
          [104, 48, 1.6],
          [104, 38, 1.3],
          [104, 28, 1.8],
          [94, 40, 1.9],
          [82, 47, 2.1],
          [88, 35, 2.4],
          [114, 40, 1.9],
          [126, 47, 2.1],
        ],
        edges: [
          [0, 1], [1, 2], [2, 3],
          [2, 4], [4, 5], [4, 6],
          [2, 7], [7, 8],
        ],
      },
      {
        id: 'the-icosahedron',
        name: 'The Twenty-Faced Crown',
        subtitle: 'South · Chance & Craft',
        lore: 'A crisp geometric hex enclosing an inner triad — the patron constellation of late-night tabletop campaigns and improbable natural twenties.',
        stars: [
          [180, 62, 1.3],
          [164, 53, 1.8],
          [164, 39, 1.9],
          [180, 32, 1.5],
          [196, 39, 1.9],
          [196, 53, 1.8],
          [173, 49, 1.6],
          [187, 49, 1.6],
          [180, 40, 1.4],
        ],
        edges: [
          [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0],
          [6, 7], [7, 8], [8, 6],
          [0, 6], [0, 7], [1, 6], [5, 7], [2, 8], [4, 8], [3, 8],
        ],
      },
      {
        id: 'the-night-owl',
        name: 'The Cedar Owl',
        subtitle: 'West-Southwest · Quiet Watch',
        lore: 'Two twin amber-bright stars set above broad silent wings — spotted whenever the valley wind drops to nothing.',
        stars: [
          [249, 54, 1.2],
          [256, 54, 1.2],
          [252, 47, 1.7],
          [242, 44, 1.8],
          [232, 35, 2.0],
          [262, 44, 1.8],
          [272, 35, 2.0],
          [252, 26, 1.9],
        ],
        edges: [
          [0, 1], [0, 2], [1, 2],
          [2, 3], [3, 4], [2, 5], [5, 6],
          [2, 7], [3, 7], [5, 7],
        ],
      },
      {
        id: 'the-lantern',
        name: 'The Ridge Lantern',
        subtitle: 'North-Northwest · Focus',
        lore: 'A hanging brass lantern framed around the brightest star in the northern clearing — a reminder to light the next six feet well.',
        stars: [
          [328, 64, 1.4],
          [321, 56, 1.8],
          [335, 56, 1.8],
          [315, 44, 1.6],
          [341, 44, 1.6],
          [328, 45, 1.0],
          [320, 32, 1.9],
          [336, 32, 1.9],
        ],
        edges: [
          [0, 1], [0, 2], [1, 2],
          [1, 3], [2, 4], [3, 6], [4, 7], [6, 7],
          [1, 5], [2, 5], [5, 6], [5, 7],
        ],
      },
    ],
    woodsSecrets: [
      {
        id: 'dark-angels-watcher',
        type: 'dark_angels',
        name: 'Dark Angels — Sentinel of the First Legion',
        bearingDeg: 348,
        distance: 11.8,
        elevation: 0.0,
        whisper: 'Emerald visor lenses glint between the northern pines. A hooded Dark Angels veteran holds silent vigil.',
        note: 'Caliban was a world of endless dark forests long before it was anything else. In the quiet beyond the firelight, a robed warrior of the First Legion watches the clearing — emerald lenses, winged-sword heraldry, and a power blade held at rest.',
      },
      {
        id: 'custodes-sentinel',
        type: 'custodes',
        name: 'Adeptus Custodes — Guardian of the Ten Thousand',
        bearingDeg: 22,
        distance: 12.0,
        elevation: 0.0,
        whisper: 'Auramite crest and guardian spear catch the UV beam. One of the Ten Thousand stands motionless in the cedars.',
        note: 'Nine feet of hand-forged auramite standing utterly still along an unmarked forest ridge. Whether this is a Blood Game infiltration drill or a routine perimeter check, the campfire appears to have passed inspection.',
      },
      {
        id: 'eyes-barred-owl',
        type: 'eyes',
        name: 'Barred Owl (High Bough)',
        bearingDeg: 52,
        distance: 11.4,
        elevation: 4.1,
        whisper: 'A slow, unhurried blink from a high Douglas fir bough — a barred owl surveying the clearing.',
        note: 'Perched forty feet up on a mossy lateral branch, tracking moths drawn toward the edge of the campfire glow.',
      },
      {
        id: 'eyes-blacktail-deer',
        type: 'eyes',
        name: 'Black-Tailed Deer',
        bearingDeg: 105,
        distance: 12.6,
        elevation: 1.45,
        whisper: 'Steady golden eyes pause amid the eastern ferns — a black-tailed deer listening to the crackle.',
        note: 'Curious enough to linger at the edge of the salal brush, calm enough not to bolt unless someone stokes the sparks too suddenly.',
      },
      {
        id: 'eyes-red-fox',
        type: 'eyes',
        name: 'Red Fox (Rootline)',
        bearingDeg: 162,
        distance: 10.8,
        elevation: 0.62,
        whisper: 'Low amber eyes flash near the mossy roots behind camp — a red fox checking the perimeter.',
        note: 'Compact, quick, and entirely convinced you left a trail snack unattended near the stump.',
      },
      {
        id: 'eyes-coastal-bobcat',
        type: 'eyes',
        name: 'Coastal Bobcat',
        bearingDeg: 248,
        distance: 12.2,
        elevation: 0.95,
        whisper: 'Bright pale-green eyes blink once from the western brush before settling back into stillness.',
        note: 'Quiet as mist on pine needles; most hikers pass within twenty yards of one without ever noticing.',
      },
      {
        id: 'eyes-great-horned-owl',
        type: 'eyes',
        name: 'Great Horned Owl (Canopy)',
        bearingDeg: 280,
        distance: 12.4,
        elevation: 4.4,
        whisper: 'Wide nocturnal eyes gleam high in the western cedar canopy.',
        note: 'Old-growth timber guardian keeping an unbothered watch over the entire basin.',
      },
      {
        id: 'foxfire-north-roots',
        type: 'foxfire',
        name: 'Foxfire Cluster — Cedar Roots',
        bearingDeg: 6,
        distance: 10.6,
        elevation: 0.15,
        whisper: 'Pale cyan mycena fungi glow along damp northern cedar roots under ultraviolet light.',
        note: 'Panellus stipticus and related coastal fungi emit faint bioluminescence on decaying hardwood and cedar bark.',
      },
      {
        id: 'foxfire-east-hollow',
        type: 'foxfire',
        name: 'Foxfire Cluster — Mossy Hollow',
        bearingDeg: 84,
        distance: 10.9,
        elevation: 0.2,
        whisper: 'A ring of tiny glowing caps lights up the damp nurse log beyond the map boulder.',
        note: "Nature's quietest trail markers — invisible at noon, unmistakable once the fire dims.",
      },
      {
        id: 'foxfire-west-fern',
        type: 'foxfire',
        name: 'Foxfire Cluster — Fern Bank',
        bearingDeg: 215,
        distance: 11.2,
        elevation: 0.18,
        whisper: 'Soft teal spores glimmer beneath sword ferns along the southwestern bank.',
        note: 'Damp Pacific Northwest autumn air keeps these colonies glowing for weeks after a steady rain.',
      },
    ],
  },

  hikes: {
    atlasTitle: 'US Trail Atlas',
    atlasSubtitle:
      'Click any state to zoom in by region and park, or filter between completed hikes and trails still on the wishlist.',
    hikes: [
      {
        id: 'philmont-baldy',
        state: 'NM',
        area: 'Philmont Scout Ranch',
        title: 'Philmont Backcountry & Baldy Mountain',
        status: 'done',
        lat: 36.6298,
        lon: -105.2136,
        elevation: '12,441 ft',
        distance: 'Backcountry Trek',
        region: 'Sangre de Cristo Mountains, NM',
        summary:
          "High-country trek through ponderosa pine valleys, alpine meadows, and up the treeless granite dome of Baldy Mountain — the highest peak on Philmont Scout Ranch.",
        highlights: [
          "Climbed above timberline to the broad, windswept summit of Baldy Mountain (12,441 ft)",
          'Campsites tucked under tall ponderosas with crisp high-desert night skies',
          "The inspiration for the lone distant peak rising past this site's campfire treeline",
        ],
        tags: ['Backcountry', 'High Country', '12er', 'Sangre de Cristo'],
        uvNote:
          "Look north through the clearing pines to spot Baldy Mountain's moonlit bald crown on the horizon.",
      },
      {
        id: 'zion-canyon',
        state: 'UT',
        area: 'Zion National Park',
        title: 'Zion Canyon & Sandstone Cliffs',
        status: 'done',
        lat: 37.2982,
        lon: -113.0263,
        elevation: '5,790 ft',
        distance: 'Canyon & Rim Trails',
        region: 'Southwestern Utah',
        summary:
          'Towering Navajo sandstone walls rising straight off the Virgin River floor, with steep switchbacks, narrow slot canyons, and sweeping canyon overlooks.',
        highlights: [
          'Dramatic vertical relief from cottonwood riverbanks to high red-rock slickrock ledges',
          'Switchbacks carved directly into sheer sandstone faces',
        ],
        tags: ['National Park', 'Red Rock', 'Canyon', 'Utah'],
      },
      {
        id: 'bryce-canyon-amphitheater',
        state: 'UT',
        area: 'Bryce Canyon National Park',
        title: 'Bryce Amphitheater & Hoodoo Trails',
        status: 'done',
        lat: 37.593,
        lon: -112.1871,
        elevation: '8,000+ ft',
        distance: 'Rim & Canyon Loop',
        region: 'Paunsaugunt Plateau, UT',
        summary:
          'High-elevation limestone amphitheaters packed with thousands of crimson and ochre hoodoo spires, framed by ponderosa pines along the rim.',
        highlights: [
          'Descended from the 8,000-ft pine rim straight into the labyrinth of hoodoos below',
          'One of the finest certified International Dark Sky parks in the American West',
        ],
        tags: ['National Park', 'Hoodoos', 'Dark Sky', 'Utah'],
      },
      {
        id: 'grand-canyon-rim',
        state: 'AZ',
        area: 'Grand Canyon National Park',
        title: 'Grand Canyon Rim & Inner Gorge Trails',
        status: 'done',
        lat: 36.1069,
        lon: -112.1129,
        elevation: '7,000 ft Rim',
        distance: 'Corridor & Rim Trails',
        region: 'Colorado Plateau, AZ',
        summary:
          'A mile-deep slice through two billion years of exposed geology where every switchback down changes the rock layer, temperature, and scale of the horizon.',
        highlights: [
          'Massive layered walls of Kaibab limestone, Coconino sandstone, and Redwall cliffs',
          'Reverse-mountain hiking where the toughest climb waits at the end of the day',
        ],
        tags: ['National Park', 'Canyon', 'Southwest', 'Arizona'],
      },
      {
        id: 'smoky-mountains-ridge',
        state: 'TN',
        area: 'Great Smoky Mountains National Park',
        title: 'Great Smoky Mountains Ridges & Valleys',
        status: 'done',
        lat: 35.6118,
        lon: -83.4895,
        elevation: '6,643 ft',
        distance: 'Appalachian Ridge Trails',
        region: 'Tennessee / North Carolina Border',
        summary:
          'Ancient blue-hazed Appalachian peaks draped in dense spruce-fir forests, cascading creeks, and mossy cove hardwoods.',
        highlights: [
          'Layered blue ridges rolling out in every direction from the high Appalachian crest',
          'Lush creek-side trails, old-growth hemlocks, and misty ridge-line weather',
        ],
        tags: ['National Park', 'Appalachians', 'Forest', 'Tennessee'],
      },
      {
        id: 'mammoth-cave-trails',
        state: 'KY',
        area: 'Mammoth Cave National Park',
        title: 'Mammoth Cave Passages & Green River Bluffs',
        status: 'done',
        lat: 37.187,
        lon: -86.1005,
        elevation: '740 ft',
        distance: 'Subterranean & Surface Trails',
        region: 'South-Central Kentucky',
        summary:
          "The world's longest known cave system paired with quiet karst woodlands, sinkholes, and forested bluffs winding above the Green River.",
        highlights: [
          'Explored vast limestone caverns, domes, and labyrinthine underground avenues',
          'Quiet surface loops through rolling oak-hickory hills and limestone springs',
        ],
        tags: ['National Park', 'Caves', 'Karst', 'Kentucky'],
      },
      {
        id: 'new-river-gorge-rim',
        state: 'WV',
        area: 'New River Gorge National Park',
        title: 'New River Gorge Overlooks & Sandstone Rim',
        status: 'done',
        lat: 38.0684,
        lon: -81.0825,
        elevation: '1,600 ft',
        distance: 'Gorge Rim & Endless Wall',
        region: 'Appalachian Plateau, WV',
        summary:
          'Rugged Nuttall sandstone cliffs carved by one of the oldest rivers in North America, lined with rhododendron tunnels and dramatic bridge-to-river overlooks.',
        highlights: [
          'Exposed sandstone rim trails looking straight down into the winding forested gorge',
          'Lush hemlock hollows, boulders, and sweeping views of the New River below',
        ],
        tags: ['National Park', 'Gorge', 'Appalachians', 'West Virginia'],
      },
    ],
  },

  writingsIndex: {
    posts: [
      {
        slug: 'on-walking-in-the-dark',
        title: 'On Walking After Dusk & The Architecture of Attention',
        date: '2026-11-18',
        category: 'Philosophy',
        readTime: '4 min',
        coverImage: './images/writing-walking-dark.svg',
        excerpt: 'When a trail loses its horizon, your world shrinks to the cone of your headlamp — and unexpectedly, your thinking gets clearer.',
      },
      {
        slug: 'grimdark-and-absurdism',
        title: 'Camus, Miniature Painting, and Why Grimdark Is Secretly Cozy',
        date: '2026-10-29',
        category: 'Lore & Craft',
        readTime: '5 min',
        coverImage: './images/writing-grimdark-desk.svg',
        excerpt: 'Spending a rainy evening glazing a 28mm cloak in a doomed universe turns out to be an unexpectedly practical lesson in absurdism.',
      },
      {
        slug: 'mushishi-and-quiet-worlds',
        title: 'Field Notes from Quiet Anime: Mushishi, Frieren, and Pacing',
        date: '2026-09-14',
        category: 'Readings',
        readTime: '4 min',
        coverImage: './images/writing-quiet-worlds.svg',
        excerpt: 'Why stories that leave room for wind, moss, and three seconds of silence stay with me ten times longer than constant spectacle.',
      },
    ],
  },

  writingBodies: {
    'on-walking-in-the-dark': `---
title: "On Walking After Dusk & The Architecture of Attention"
date: "2026-11-18"
category: "Philosophy"
readTime: "4 min"
coverImage: "./images/writing-walking-dark.svg"
excerpt: "When a trail loses its horizon, your world shrinks to the cone of your headlamp — and unexpectedly, your thinking gets clearer."
---

Daylight hiking invites panoramic ambition. You spot a false summit three miles ahead, estimate the elevation gain, and immediately start negotiating with distance. Night walking strips that distraction away. All that exists is the next six feet of wet roots, cold pine air in your lungs, and the steady cadence of your boots.

> "Attention is the rarest and purest form of generosity." — Simone Weil

Good software engineering — and honest thinking — works the same way. Most mental fatigue does not come from hard technical problems; it comes from staring at an unrendered horizon of fifty hypothetical tasks instead of illuminating the exact step beneath your feet.

## Shrinking the Lantern Radius

On a dark coastal ridge, widening your beam too far washes out depth perception. The roots flatten into grey glare. Narrowing the cone brings texture back: granite grit, damp cedar needles, the subtle turn of a switchback.

![Comparison between staring at an unrendered horizon of tasks and working inside a focused lantern radius](./images/diagram-lantern-radius.svg)

Whenever an engineering project starts sprawling into fog, I borrow the same habit:

- **One module**: pick the single boundary whose behavior is uncertain and read it end to end.
- **One question**: write down the concrete hypothesis before opening five tabs or refactoring adjacent files.
- **One verifiable step**: land a small change with a clear test (\`npm run build\` or a focused spec) before looking up at the next mile marker.

## Cadence Over Heroics

Night trails reward rhythm over speed. Pushing too hard on a climb drains your legs and fogs your glasses; walking at a sustainable pace gets you across the pass with enough clarity left to enjoy the stars at camp.

When I feel scattered at the desk, I shrink the lantern radius back down: one file, one question, one honest paragraph. The ridge will still be there when the sun comes up.
`,

    'grimdark-and-absurdism': `---
title: "Camus, Miniature Painting, and Why Grimdark Is Secretly Cozy"
date: "2026-10-29"
category: "Lore & Craft"
readTime: "5 min"
coverImage: "./images/writing-grimdark-desk.svg"
excerpt: "Spending a rainy evening glazing a 28mm cloak in a doomed universe turns out to be an unexpectedly practical lesson in absurdism."
---

People outside the hobby often assume Warhammer 40k is bleak because the setting is relentlessly apocalyptic. In practice, painting miniatures at a quiet wooden desk with rain tapping the window is one of the calmest rituals I know.

There is something genuinely Camusian about caring deeply about crisp edge highlights on a 28mm figure from a crumbling galaxy. Meaning is not handed down wholesale by the universe; it is built patiently in two thin coats.

> "The struggle itself toward the heights is enough to fill a man's heart." — Albert Camus

## The Discipline of Small Surfaces

You cannot rush a wet blend or brute-force a clean eye lens. Miniature painting enforces the exact traits that make complex engineering work enjoyable: preparation, patience, and honest lighting.

![Paint recipe swatches for Caliban dark green armor and weathered auramite gold trim](./images/sketch-paint-triad.svg)

A typical quiet-evening recipe on my bench stays deliberately simple:

\`\`\`text
Cloak & Armor (First Legion):
  Base   -> Caliban Green (2 thin coats, thinned 1:1 with water)
  Shade  -> Nuln Oil + Incubi Darkness in deep folds
  Edge   -> Warpstone Glow -> fine Moot Green dot highlights

Auramite Trim (Ten Thousand):
  Base   -> Retributor Armour over warm brown undercoat
  Wash   -> Reikland Fleshshade in panel recesses
  Edge   -> Liberator Gold + pinpoint silver on sharpest corners
\`\`\`

## Warm Communities in Dark Settings

Between miniature painting and long-running tabletop RPG campaigns, I have noticed a recurring pattern: the darkest fictional aesthetics often gather the warmest, most generous communities. Once nobody feels pressured to pretend everything is polished and effortless, conversations get refreshingly real.

If you ever walk past the northern pines of this clearing with the UV flashlight raised, you may notice a couple of familiar silhouettes keeping watch from the dark.
`,

    'mushishi-and-quiet-worlds': `---
title: "Field Notes from Quiet Anime: Mushishi, Frieren, and Pacing"
date: "2026-09-14"
category: "Readings"
readTime: "4 min"
coverImage: "./images/writing-quiet-worlds.svg"
excerpt: "Why stories that leave room for wind, moss, and three seconds of silence stay with me ten times longer than constant spectacle."
---

Most modern software interfaces — and plenty of modern media — seem terrified of three seconds of stillness. Everything competes for attention with badges, auto-playing banners, and loud climaxes.

Shows like *Mushishi* or the quieter travel episodes of *Frieren: Beyond Journey's End* trust atmosphere instead. The strange is rarely portrayed as melodramatic evil; it is simply older and more indifferent than human schedules, like lichen slowly reclaiming a stone lantern along a mountain pass.

> "The world is full of things that exist quietly beside us, asking only that we slow down enough to notice."

## Designing for Breath and Discovery

When a story pauses to let snow settle on a cedar branch, your attention deepens rather than drifts. The contrast makes the moments of wonder land harder.

![Editorial pacing comparison contrasting constant loud spectacle against unhurried silence and discovery](./images/sketch-pacing-curve.svg)

That principle directly shaped how I built this campfire clearing:

1. **Calm by default**: the landing view is just firelight, pine silhouettes, twinkling stars, and an occasional shooting star — no pop-up modals ambushing you on load.
2. **Tactile exploration**: props sit where they belong — a canvas tent for personal notes, a leather journal on the log for work experience, a topo map on the boulder for projects.
3. **Rewarding curiosity**: picking up the UV flashlight does not break the mood; it reveals quiet layers already present in the dark — constellations above and watchers among the trees.

Honorable mention also goes to *Dungeon Meshi* for proving that careful ecological curiosity ("how does this dungeon's food web actually work?") builds richer worlds than any lore dump.
`,
  },
};
