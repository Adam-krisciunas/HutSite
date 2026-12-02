DROP CUSTOM 3D MODELS (.glb / .gltf) HERE
=========================================

1. Export or download a 3D asset as a single self-contained `.glb` file (recommended: under 2 MB, < 15,000 triangles, 1 unit = 1 meter, +Y up, front facing +Z).
2. Save it in this folder (`public/models/`), e.g. `public/models/tent.glb`.
3. Open `public/content/models.json` and set the slot's `"url"` to `"./models/tent.glb"`.
4. Adjust `"scale"`, `"positionOffset": [x, y, z]`, and `"rotationDeg": [x, y, z]` as needed.

See CUSTOMIZATION_GUIDE.md § 8 ("Upgrading & Swapping 3D Models") for full details and ready-to-paste Codex/AI prompts.
