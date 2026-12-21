# Building the campsite sculpts

The site ships the finished GLBs. The authoring tools are optional. Run the examples from the repository root. The Blender files preserve separate parts, named collections, and editable modifiers. The five mammals come from a signed distance field, colored after smoothing and simplification.

| Sculpt | Triangles in camp | Triangles in a field note |
| --- | ---: | ---: |
| Inner Circle Companion | 19,903 | 85,182 |
| Custodian | 17,673 | 86,000 |
| Black-tailed deer | 10,735 | 39,780 |
| Mountain lion | 9,450 | 35,020 |
| Malayan tapir | 8,888 | 32,920 |
| Red fox | 9,448 | 35,020 |
| Camp pug | 13,870 | 51,372 |

## Rebuild

Use Blender 4.3, Python 3.12 in a virtual environment, and Node 24. The intermediate GLBs in `scripts/models/raw/` are ignored by Git. The packing command writes both versions to `public/models/`.

```sh
python -m pip install numpy scipy scikit-image trimesh fast-simplification
python scripts/models/sculpt_mammals.py
python -B scripts/models/sculpt_pug.py
blender -b assets/models/dark-angels-veteran.blend --python-exit-code 1 -P scripts/models/bake_figure.py
blender -b assets/models/custodes-guardian.blend --python-exit-code 1 -P scripts/models/bake_figure.py
npm install --prefix scripts/models --no-save --no-package-lock @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.2.0
node scripts/models/pack.mjs
```

To repack just one raw asset, pass its basename, for example `node scripts/models/pack.mjs dark-angels-veteran`. Keep the top-level empty and its direct children in the Blender sources. The bake joins those children in memory, simplifies them, and stores occlusion as vertex colors. The camp versions combine these colors with the material palette for one draw call each. Field notes preserve the separate metal, cloth, glass, and enamel finishes.

Verify with `npm run sync && npm run build`. In the UV beam, check the eyes from the front and side. In the field note, turn the model around, zoom, reset, and reopen it. The detail request should happen once per model per page. Blocking the detail request should leave the campsite sculpt usable.

## Visual references

These links document the shapes and markings studied for the designs. All geometry and textures are made for the site. No reference photographs are bundled.

- Games Workshop’s [Inner Circle Companions](https://www.warhammer.com/en-US/shop/dark-angels-inner-circle-companions-2024) and [Custodian Wardens](https://www.warhammer.com/en-US/shop/Adeptus-Custodes-Custodian-Wardens-2018) informed the robes, cowl, crest, trim, and posture. The Companion carries a lantern and a votive seal for this campsite.
- [Red fox](https://en.wikipedia.org/wiki/Red_fox), and [black-tailed deer](https://en.wikipedia.org/wiki/Black-tailed_deer) photographs guided the legs, tails, ear silhouettes, coats, and antlers.
- The snowy owl and two hawks share a perch. The orange salamander (a red eft) and Asian water monitor use curved spines with markings that follow each bend. The timber rattlesnake uses a separate coil shader. These six models live in `src/scene/` and need no GLB export.
- [Douglas fir](https://en.wikipedia.org/wiki/Pseudotsuga_menziesii), [western sword fern](https://en.wikipedia.org/wiki/Polystichum_munitum), [tent profiles](https://en.wikipedia.org/wiki/Tent), [lantern](https://en.wikipedia.org/wiki/Lantern), [flashlight](https://en.wikipedia.org/wiki/Flashlight), [bookbinding](https://en.wikipedia.org/wiki/Bookbinding), [compass](https://en.wikipedia.org/wiki/Compass), [topographic map](https://en.wikipedia.org/wiki/Topographic_map), [icosahedron](https://en.wikipedia.org/wiki/Icosahedron), [tree stump](https://en.wikipedia.org/wiki/Tree_stump), [firewood](https://en.wikipedia.org/wiki/Firewood) and [campfire](https://en.wikipedia.org/wiki/Campfire) guided the clearing.
