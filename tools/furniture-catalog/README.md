# Furniture catalog v1

The official catalog lives on the [furniture-catalog branch](https://github.com/Matysh/houseplan-card/tree/furniture-catalog/v1).
Home Assistant reads the published `v1/latest.json` over HTTPS. The pointer
contains `format`, `version`, `sha256` for the manifest, plus the archive's byte
count and SHA-256. Paths are derived from hashes. They are never supplied by a
plan or a catalog.

- `v1/manifests/<sha256>.json` contains `format`, `version`, `items`, `objects`
  and optional `aliases`. Each object names a MIME family (`glb`, `webp`,
  `png`) and byte count. GLB rows carry bounds in metres and the counts of
  rendering packets, triangles and decoded texels.
- `v1/objects/<sha256>.<type>` stores immutable objects. All public symbols carry
  RU and EN names, group, category, nominal width/depth/height/elevation in
  centimetres, centre-of-base anchor, +Z front, top-view WebP, GLB and one to
  sixteen bounded fallback boxes. Masks and hidden helper symbols are optional.
- `v1/packages/<sha256>.zip` contains the exact manifest, its objects and the
  license. It is also the archive accepted by the settings file picker.

Extract the GLB files referenced by the owner's `catalog.json` into one directory,
naming each file `<symbol>.glb`. Treat the owner ZIP as data. Run these commands
from the repository root:

```sh
npm ci --prefix tools/furniture-catalog
node tools/furniture-catalog/optimize.mjs input-glbs normalized-glbs
node tools/furniture-catalog/optimize.mjs input-glbs compact-glbs --compact
python tools/furniture-catalog/build.py owner.zip normalized-glbs output 2026.12.06.2 --compact compact-glbs
```

The optimizer prints the per-model budget. The builder checks matching stock
footprints and bounds with the package dimensions. It uses the denser mesh
when compaction changes any bound by more than 0.05 cm. Current limits are three
draw packets and 9,000 triangles per model. The first collection uses vertex
colors, without per-object textures, and keeps transparency in GLB materials.

Publish the hashed objects, manifest and ZIP together with the license before
changing `latest.json`. Preserve existing hashes and retained versions.
For later v1 packs, retain published IDs and aliases, using `hidden` to remove
an item from the picker. Add optional fields only. An incompatible schema
needs its own `/v2/` paths, with the v1 source still published.
