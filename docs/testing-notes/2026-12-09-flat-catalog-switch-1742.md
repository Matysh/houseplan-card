# #1742 — Flat floor switching in the 2.1.1 release line

The reported +9.5% change in the stable release account was not reproduced in
a controlled replay of its startup and floor-switch windows. The median switch
was 320.4 ms on 2.1.0 and 325.6 ms on 2.1.1 (+1.6%, +5.2 ms); the median first
stable frame was 856.6 vs 857.0 ms. These are diagnostic results, not a
replacement for either release's official performance report.

## What was measured

All six published tags were built from source, then run in Ubuntu WSL with the
same Chromium, 1440 × 1000 viewport, DPR 1 and reduced motion. The test reused
the release runner's `large-house-v1` fixture and its exact timing windows for
the first stable frame and the first switch to floor 2. Each row is the median
of seven measured probes after one warm-up. The diagnostic terminates after
the floor switch; the subsequent editor, input and timing diagnostics did not
run.

| Published source | First stable frame | Switch to floor 2 |
|---|---:|---:|
| 2.1.0 (`6c3148aa`) | 856.6 ms | 320.4 ms |
| 2.1.1-beta.1 (`d68ccd84`) | 830.8 ms | 317.1 ms |
| 2.1.1-beta.2 (`3028e2a2`) | 838.3 ms | 328.0 ms |
| 2.1.1-beta.3 (`c69101d6`) | 838.4 ms | 325.0 ms |
| 2.1.1-beta.4 (`7a29f2e3`) | 828.4 ms | 322.7 ms |
| 2.1.1 (`b6f8f1df`) | 857.0 ms | 325.6 ms |
| Same 2.1.1, catalog update disabled on the test card | 826.0 ms | 330.4 ms |

The release fixture has lines, rectangles and text but no catalog furniture
placements. None of the 42 unchanged-build probes entered the 3D host or fetched
catalog content during the switch window. Disabling the catalog client did not
improve the switch median. These checks do not attribute every millisecond of
the older release measurement, but do not support the proposed explanation.

## Flat switch with catalog furniture

The published 2.1.1 bundle was also exercised with 53 catalog placements and
the public catalog `2026.12.07.4`, in a separate two-floor browser fixture. On
first entering the second floor the browser requested exactly one previously
unused top-view WebP. Returning to the first floor and switching back to the
second floor requested no images. In all three windows there were zero
catalog API calls or model requests, zero new WebGL contexts (including
OffscreenCanvas) and no active 3D host. The cold WebP is expected: it is the
image Flat view uses to draw the furniture, not a 3D asset.

At the source level, the catalog model prefetch starts only for the 3D
projection. The Flat view uses the manifest, top-view WebP and optional
finish textures; it neither initializes nor warms the 3D renderer.

## Disposition

The controlled stable-to-stable difference falls below both 2% and 10 ms.
The owner accepted the cold top-view WebP request: Flat view may fetch an
uncached image it needs to draw the furniture, but must not prepare 3D models
or start WebGL for that switch. The warm switches made no requests.

There is no evidence for a catalog-induced Flat floor-switch regression on
these fixtures, so this issue does not change product behavior. The original
+9.5% remains an observation from its release run. If it recurs, capture
paired runs on the same host and harness, together with the affected scene and
a browser trace; the current evidence does not establish a different cause.
