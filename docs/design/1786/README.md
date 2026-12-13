# GLB lighting comparison · #1786

Chromium 151.0.7922.34, Three.js r187, RTX 4090 via ANGLE D3D11,
960 × 720, DPR 1. The #1785 synthetic harness loads the same GLBs through
GLTFLoader and uses the actual LabModelWorld placement, batching, ambient
pass and Plan3dLightField from each revision. The camera, furniture, lights
and shadow settings are fixed across variants. The harness excludes the HA
interface, network and asset validation. These are review frames, outside
the golden suite and release ZIP.

The close-ups use three GLBs with identical base color. Left to right,
roughness is 0.91, 0.23 and 0.22, with metalness 0, 0 and 0.94.
The metal reflects a studio panel. Its highlight moves as the camera turns.
The wide shots use plain non-GLB spheres as controls.

| Scene | Base | Physical GLB |
|---|---|---|
| Front | ![Before, Front](gloss-hp.jpg) | ![After, Front](gloss-new.jpg) |
| Oblique | ![Before, Oblique](angle-hp.jpg) | ![After, Oblique](angle-new.jpg) |
| Lamp | ![Before, Lamp](room-hp.jpg) | ![After, Lamp](room-new.jpg) |
| No lamps | ![Before, No lamps](off-hp.jpg) | ![After, No lamps](off-new.jpg) |
| Sun and lamp | ![Before, Sun and lamp](day-hp.jpg) | ![After, Sun and lamp](day-new.jpg) |
| Five lamps | ![Before, Five lamps](dense-hp.jpg) | ![After, Five lamps](dense-new.jpg) |

## Results

[Raw run summaries](measurements.json) compare 6e38fecbe4 (hp) with
fa65661ffc (new). Screenshots use the revised candidate after the shader
error guard and tangent fix. No screenshot is the input to a timing run.

Four rooms contain 40 stock placements and eight custom placements (two
plants per room). Each pair uses the same camera orbit, zoom and pan after
eight warmup frames. The table gives the median of three p95 values from
120 frames each. Order was base first, candidate first, base first.

| Measurement | Base | Physical GLB |
|---|---:|---:|
| Frame interval p95, 5 lights | 18.0 ms | 17.9 ms |
| Frame interval p95, 20 lights | 17.7 ms | 18.0 ms |
| GPU timer p95, 5 lights | 3.94 ms | 5.83 ms |
| GPU timer p95, 20 lights | 9.43 ms | 10.83 ms |
| Draw calls | 334 | 340 |
| Triangles | 306344 | 306344 |
| Resident programs | 14 | 13 |
| Geometries | 72 | 78 |
| Textures | 64 | 66 |

Preserving distinct surfaces increases stock groups from two to eight.
Resource counts come from renderer.info and do not measure bytes of VRAM.
GPU timers varied substantially. At 20 lights, individual p95 results
ranged from 8.43 to 12.17 ms for the base and 6.36 to 13.02 ms for the candidate.
The first render reached 3.2 seconds in both cold runs and includes shader
compilation. Avoid comparing a warm restart with a cold one.

The separate five-light stress runs use 11 groups of 14 frames with one
readback per group. Discarding the first two groups, the median of three
run medians was 0.92 vs 1.16 ms per completed frame. The stress arrays
are CPU submission, GPU timer and elapsed time through readback in ms.
Display cadence alone hides the extra work. Hardware follow-up is #1790.
