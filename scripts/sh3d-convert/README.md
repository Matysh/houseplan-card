# External plan converter

User-facing site: <https://houseplan.tech/convert/>. Canonical scope and acceptance:
[#937](https://github.com/Matysh/houseplan-card/issues/937), issue-body spec.
This directory is a separately deployed tool, not a card entry/chunk. It emits
export-v2 **space** documents with model11 exact plan graphs. Geometry always
uses the fixed House Plan coordinates (one plan unit is 240 cm). Downloads
default to the compatible variant for **1.84.0 or newer**. Choose **New
coordinates** only if the installed House Plan supports coordinate version 1.
This choice changes only the wire metadata, not measurements or preview.
Older readers reject new-coordinate SH3D/IFC plan-only files explicitly; use
the compatible variant on those readers for all formats.

## Boundaries

- IFC (#1458): local IFC2x3/IFC4 architectural profile, shared building frame,
  axis/layer or rectangular-body walls, simple room footprints and explicit
  void/fill wall hosts. A serializable pinned web-ifc ST factory is embedded
  once and reused by Node and the Blob Worker. Storeys, previews and losses
  are reviewed before download; no HA bindings are inferred. [RU/EN profile,
  export instructions and reproducible build](IFC.md). KOMPAS is separately
  unconfirmed. Ordinary builds verify the committed vendor digest without SDK.
- SH3D XML/archive parsing stays bounded and local. Physical centimetres are
  preserved, inner room faces aligned to wall axes and near vertices welded as
  before. Independent wall remainders and floors without rooms now survive.
  Furniture/materials/cameras are still outside the SH3D profile.
- Easy accepts one `custom:easy-floorplan-card` YAML/JSON object, never searches
  an entire dashboard. Nonempty `floors` wins over legacy arrays. A shared frame
  and cm/unit coefficient preserve offsets and proportions across floors.
- picture-elements (#1022) accepts one `type: picture-elements` card object:
  the `image` becomes the backdrop reference and `state-icon` / `icon` /
  `service-button` / `state-badge` / `state-label` become markers and live text
  at `left`/`top` percentages of the image. Positions need the image
  proportions: the caller supplies `imageWidth`/`imageHeight` (with
  `imageMeasured:true` only for actual file measurement), or `aspect`; nothing
  is guessed. No rooms or walls. The longer side of the image occupies one
  plan unit by default, without claiming physical calibration. Enter its
  measured length in centimetres before converting if known. Both paths
  preserve relative positions; text is sized proportionally to the image.
  Entityless
  icons/buttons are virtual. The native default is information even for lights.
  Own-entity Toggle retains the runtime secure lock/alarm no-op. Exact single
  automation.trigger / script.turn_on / scene.turn_on, and a named script
  service without payload, map to existing Run; confirmation applies to
  Toggle/Run, with custom text/exemptions reported as loss. The stored flag on
  info/none is inactive and explicitly reported. Legacy service-button reads only
  service/service_data. Unsupported/broad/payload/foreign actions become
  explicit none for virtual markers or info for bound ones, never new commands.
  `conditional`, every separate `image` (static or stateful), custom cards,
  missing/numeric/px/outside positions and unsupported CSS are reported.
  Literal text colours and px font sizes within model limits are retained.
  Per-element source indexes/available IDs, stable loss codes and
  transferred/partial/skipped counts appear before download. Pending image
  decodes check the page generation and always close their bitmap; conversion
  waits for the selected image, while manual edits and newer sources win.
  A committed measurement refreshes both visible fields, including a focused
  field left active during a drop. Repeated IDs keep deterministic names without repeated
  collision scans, including the 2000-element input boundary.
- Scale: median ordinary single-swing door -> 90 cm; otherwise median known
  furniture dimension ratios; otherwise 1 cm/unit. It is an estimate, not a
  physical measurement. If the estimate is off, set centimetres per Easy
  source unit before conversion and download again. Calibrating the image in
  House Plan does not resize geometry that has already been imported.
- `geometry-entry.ts` imports the canonical DOM-free wall writer, fixed-unit
  conversions, coordinate canonicalizer and furniture catalogue. `build-runtime.mjs` compiles and bundles
  them into `geometry-runtime.generated.mjs`. The readers use `modernDocument`:
  real wall segments, one wall ID per contour edge, exact compatibility `walls`
  projection required by the current backend, partitions and unambiguous hosts.
  Do not copy the algorithm or merely increase an output version constant.
- Easy is an **ordinary space**, not `plan_only`: explicit entity/Area links,
  marker/layout manifests, compatible tap/value/glow fields, LED geometry,
  furniture and live text are retained. Unknown furniture retains a rectangle
  footprint and label. Source positions are centres; HP decor boxes use top-left
  plus rotation about centre. Extra readings use live text, without executing
  templates/actions from the input.
- Theme/CSS expressions, service payloads, trackers, source-specific animations,
  conditional styles, door mechanisms and background image opacity are not
  silently copied. The report names omissions/approximations before download.
  Static braces become visible non-template braces. Safe `/local/` and HTTP(S)
  backdrop **references**, never credentials or bytes, are retained. A different
  HA must copy/replace the image; contain/cover becomes reported stretch because
  native image dimensions cannot be discovered without fetching the image.
  Query parameters are restricted to literal `v`/`version` (1–64 alphanumeric,
  dot, underscore, dash), `w`/`width`/`h`/`height` (1–10000), `q`/`quality`
  (1–100), `dpr` (1–4, up to two decimals), `format`
  (png/jpeg/jpg/webp/avif/gif/svg), and `fit` (contain/cover/fill/inside/outside).
  Unknown/duplicate names, invalid values and fragments omit the entire reference
  with `image_reference_skipped`; signed URLs are never stripped into broken ones.
- Eight MiB Easy input/export and two MiB config limits, YAML AST depth/node and
  geometry/object caps are enforced. Aliases/anchors/tags/directives, duplicate
  or prototype keys, non-finite numbers and ambiguous carriers fail closed.
  Existing HA preview/apply owns rights, duplicates and absent bindings; this
  tool performs no registry writes and sends no plan data over the network.
- The offline HTML bundles pinned `yaml` (ISC notice embedded), with no CDN or
  remote parser. Generation tokens invalidate old results/buttons on source,
  file or pasted-text changes, including delayed reads and errors.

## Build and verify

Target object-count/coordinate caps are generated from the trusted numeric
declarations in the real Python validators, not a second hand-maintained table.
The compiled-consumer unit reads the resulting space with the actual HP
lighting/compass/backdrop helpers, so an ignored forward-compatible field is
not mistaken for a working setting.

Easy vector walls and openings explicitly enable the shared borders display
setting, including when an image is used as their underlay (#1211). Image-only
spaces keep Houseplan's usual display defaults. For an older conversion already
imported with hidden walls/doors, enable borders in that space's settings; the
geometry and host data were retained and do not need to be drawn again.

This converter is an independent external product. Its task-specific checks
run when working on the converter; they do not become gates for unrelated
Houseplan tasks. Stable includes converter diagnostics, whose failure is
reported as a separate bug without blocking Houseplan. See
[PROCESS.md](../../PROCESS.md).

Run the relevant addressed checks from the repository root after preparing
dependencies with `npm ci --ignore-scripts`:

```sh
node scripts/sh3d-convert/build-page.mjs
node scripts/sh3d-convert/build-page.mjs --check
npx tsc -p tsconfig.test.json && node scripts/fix-test-build.mjs
node --test test/sh3d-convert*.test.mjs test/easy-floorplan-*.test.mjs test/picture-elements-*.test.mjs test/converter*.test.mjs test/ifc-convert.test.mjs
.venv-backend/bin/python -m pytest tests_backend/test_ifc_converter.py tests_backend/test_sh3d_convert.py tests_backend/test_easy_floorplan_convert.py tests_backend/test_picture_elements_convert.py tests_backend/test_sh3d_import_preview.py tests_backend/test_ha_easy_floorplan_convert.py tests_backend/test_ha_picture_elements_convert.py -q
node demo/smoke_plan_converter.mjs
node demo/smoke_ifc_converter.mjs
```

The browser smoke attests the actually launched pinned browser. It exercises
the real artifact via file URL with blocked network, not a development wrapper.
The old-format smoke covers SH3D, Easy and picture-elements; the IFC smoke covers the real embedded WASM/Worker, storeys, cancel/recovery and source races. Both cover downloads/CLI parity with the same
explicit clock metadata, manual/measured image proportions, delayed local image
completion and source/input races,
retained stale click closures, RU/EN and a 360px form. It does not claim a physical
GPU observation. Full HA apply/export runs in the Linux harness, not pure Python
or native Windows. Ordinary negative inputs are the cheap protective witnesses;
there is no claim of an executed mutant run.

CLI uses the same core. `--format easy|sh3d|picture|ifc` is explicit for picture-elements
(.ifc is also detected by extension):

```sh
node scripts/sh3d-convert/cli.mjs input.yaml --out /tmp/converted
node scripts/sh3d-convert/cli.mjs input.sh3d --out /tmp/converted
node scripts/sh3d-convert/cli.mjs input.ifc --target current --out /tmp/converted
node scripts/sh3d-convert/cli.mjs input.yaml --format easy --cm-per-source-unit 1.125 --out /tmp/converted
node scripts/sh3d-convert/cli.mjs --format picture --width 1600 --height 1000 --image-long-side-cm 720 card.yaml --out /tmp/converted
```

`--target compatible|current` is the same choice as on the website. The
compatible variant retains the constant physical scale but refuses coordinates
outside the old reader's supported range. The current variant has no such
compatibility restriction. `--now` pins envelope time (default epoch in CLI);
`--report` prints the report instead of the documents. Golden JSON is generated
by this CLI with `--target current` into `golden/`;
these are semantic import fixtures, **not** visual golden-image baselines.
`--aspect 1.6` is the alternative to `--width`/`--height`; neither mode fetches
the referenced image. Full/space JSON and full ZIP retain actions/fractional
positions; the existing plan-only privacy projection intentionally drops HA
bindings/actions/live reads. No import/transport protocol is changed.
The Node tests require output identity and the Python tests use the actual
schema/preview/apply/export, retaining independent physical/topology assertions.

### Масштаб и формат выгрузки

Для старых версий House Plan оставляйте «Совместимый файл». Формат «Новые
координаты» нужен только версии, которая их поддерживает. Размер плана от
этого выбора не меняется. Если оценка масштаба Easy неточная, перед скачиванием
задайте сантиметры на единицу исходного плана. Если известен физический размер
Picture Elements, задайте длину длинной стороны изображения в сантиметрах;
иначе сохраняются проценты и пропорции без физической калибровки.

## Deployment and rollback

Deploy only accepted code. Record the commit, module SHA256 and rendered RU/EN
HTTP identities in the deployment issue. The active branded PHP site (#1210)
is `/var/www/houseplansite-current`, a symlink to a versioned site release.
The old `/var/www/houseplan/convert/index.html` is no longer the served converter.
Do not touch Caddy configuration, HA, demo/dev seeds or services.

Preserve the existing PHP head/header/footer, counters and editable content;
do not overwrite the branded site with a plain offline artifact.
The tool's own processing makes no network requests; this does not claim that
the live site's analytics header makes none. No input or result is sent to it.
Read the actual `includes/converter.php` and resolved root before preparation.
`site-converter.mjs --template <snapshot.php> --artifact dist/index.html
--commit <accepted-sha> --out <directory>` prepares the shared template and an
immutable content-hashed JS asset. The module is byte-identical to the offline
artifact. The patch refuses unexpected structure and can update its own existing slots idempotently. It adds IFC/storey controls and retains picture size controls without changing editable content.
The site locale and editorial copy override only the matching runtime dictionary;
the standalone page retains its saved/browser-language behavior.

Upload these files, receipt.json and `deploy-site-converter.sh` to a private
staging directory on the authorized host. Run the accepted script with the
expected resolved site root, previous-template hash, new-template hash, asset
basename and module hash. It checks those identities, lints PHP, retains the
previous template outside the web root, installs the immutable asset first, then
atomically replaces only `includes/converter.php`. It checks the root and old
template again immediately before replacement. Never replace the site symlink.
Verify RU/EN format selection, size controls, downloads and native HA import.
Rollback checks that the installed template is still ours, then atomically
restores the backed-up template; its old assets remain untouched. No restart or
user-plan rewrite is needed.
Do not publish HACS tags/releases as part of an external-site deployment.

The historical standalone `site-page.mjs --previous <downloaded-live.html> --artifact <dist/index.html>
--commit <full-accepted-sha> --out <prepared.html>` is a local preparer, not a
publisher. It preserves the existing Google/Yandex wrapper byte-for-byte, refuses
missing/duplicate/unexpected wrappers, asserts exact executable module identity
and prints old/artifact/wrapper/page digests. Its output remains local until the
accepted-material deployment. It is not the publisher for the current PHP site.

## Public source fixture and license

`fixtures/easy-public-demo.json` is the card at
`views[0].sections[0].cards[0]`, mechanically extracted from
`docker/config/floorplan-demo.yaml` in
<https://github.com/nicosandller/easy-floorplan/tree/7a25bcfaa2cbf6dafcf013b71b7444c84bbd8f51>.
Source-file SHA256:
`bfb3fc347d5639e499774169fda2223c88e2fc5a0d059c5c628eaee357f76118`.
It contains public synthetic demo entity IDs, not a private HA installation.
The source snapshot, not a moving default branch, defines the supported profile.

MIT License — Copyright (c) 2026 Nicolas Sandller

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
