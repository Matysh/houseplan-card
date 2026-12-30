# Repeated GLB placements · #1788

Chromium 151, Three r187, the synthetic #1786 four-room harness with 40
catalog placements, 8 custom GLBs and five lamps. Same geometry, lighting,
poses and native DPR 1. Compare 3beee975e8 (hp) with instancing (new).
Standalone render timings exclude the HA shell, network and model parsing.
No physical phone was available. SwiftShader is a software check only.

| View | Existing | Candidate |
| --- | --- | --- |
| Floor | ![Before](room-hp.png) | ![After](room-new.png) |
| Close | ![Before](detail-hp.png) | ![After](detail-new.png) |

At 960 × 720, 21 overview pixels and 3 detail pixels differ by more than
8/255 in any RGB channel. The mixed floor saves 26 calls (340 to 314),
including on the first frame with the shadow pass (1758 to 1732).
Triangles stay at 306344 and 820162 respectively. No geometry or texture
growth (78 and 66). One extra shader variant, 2304 bytes of matrices per
copy on CPU and GPU plus object overhead. Ten groups cover 36 meshes.

[Alternating runs](measurements.json) on RTX 4090, D3D11. Each cell below is the
median of three per-page medians in ms. CPU includes submission. GPU is
EXT_disjoint_timer_query_webgl2. Sync includes a one-pixel readback.
120 poses alternating overview and close, 120 brightness changes, four
rebuilds of the same placements per page.

| Scenario | CPU before / after | GPU before / after | Sync before / after |
| --- | --- | --- | --- |
| orbit | 2 / 1.4 | 1.983 / 2.495 | 5.4 / 5.8 |
| brightness | 1.8 / 1.6 | 1.995 / 1.332 | 5.7 / 4.5 |
| reentry | 118.8 / 123.9 | 82.262 / 86.825 | 124.3 / 137.4 |

The repeatable benefit is fewer submissions. GPU timings vary, and
rebuilding can cost more. The first pair in this series took 4348 / 4379
ms for first draw, subsequent pages 179–298 / 164–217 ms. The initial
single pair (gpu-hp and gpu-new, 64 samples, two rebuilds) had a larger cold
penalty, 4079 / 5624 ms. Do not infer a startup or universal FPS gain.
Software runs (software-hp and software-new, 480 × 360, 12 samples, two rebuilds)
also show mixed timings. Keep existing baking first and limit the extra
variant to repeated compatible parts that would still draw individually.
