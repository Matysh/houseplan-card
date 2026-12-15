# Furniture catalog v1

The official catalog lives on the [furniture-catalog branch](https://github.com/Matysh/houseplan-card/tree/furniture-catalog/v1).
Home Assistant reads `v1/latest-material-finishes.json` over HTTPS and falls back
to `v1/latest.json` if the detailed pointer has not been published. The pointer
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

For normalized integer `COLOR_0`, scale unit colors before rounding to bytes
(0–255) or unsigned shorts (0–65535). Both builds reject a primitive whose
RGB values peak at 1, or black RGB with alpha peaking at 1. Use float
colors for intentional near-black values in that range.

Publish the hashed objects, manifest and ZIP together with the license before
changing the corresponding pointer. Preserve existing hashes and retained
versions, including `latest.json` for older integrations.

For a House Plan release, the committed
`custom_components/houseplan/furniture_catalog_recommendation.json` keeps the
recommended pointer immutable. The standard release preparation preserves it
offline. When choosing a new compatible catalog, download the official pointer
and its already published `manifests/<sha256>.json` to the release checkout.
Provide their repository-relative paths as `furnitureCatalogPointer` and
`furnitureCatalogManifest` in the existing `release prepare` request. The
preparer checks the hash and version and writes the pin before the release
commit and tests. Hotfixes retain their stable's pin unless explicitly updated.
The integration ZIP ships this small pointer, not the models archive.
For later v1 packs, retain published IDs and aliases, using `hidden` to remove
an item from the picker. Add optional fields only. An incompatible schema
needs its own `/v2/` paths, with the v1 source still published.

For a detailed designer pack, point `build.py` to the owner ZIP and pass
`--detailed --license <license-file>`. The detailed build reads the authored GLBs
directly from the ZIP and validates the source SHA of each GLB. The
`normalized_glbs` positional argument is used by the legacy build only.

A detailed manifest advertises `material-finishes`. It can name per-part
finishes, matching recolor masks, a neutral preview, and all four handrail
variants of each catalog staircase. The detailed pack permits up to eight
packets, 12,000 triangles, and 512 Ki texels per GLB. A furniture-only floor
can use up to 384 draw packets across its selected objects while retaining the
existing aggregate triangle and texture limits.

The [designer handoff](https://github.com/Matysh/houseplan-card/issues/1714)
lists the six original sources of the 11 third-party holiday models. Keep their
attribution and distribution terms in the package license alongside those of
the original House Plan art.
