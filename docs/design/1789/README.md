# Crossing zero active lamps · #1789

[Measurements](measurements.json) compare cd3e5393c8 (hp) with the candidate
(new). Chromium 151, ANGLE D3D11 on RTX 4090, 960 × 720, DPR 1. Each row
starts a fresh browser with the #1788 synthetic floor, 40 catalog placements
and eight user-style plant GLBs. Same camera, geometry, masks and PBR.
The harness uses the production light field, atlas and model placement,
with the shared output's program retention policy. The first draw excludes
model parsing and environment setup. Timings are samples in ms with a
one-pixel readback, not a frame rate estimate. Each run switches four times.

| Starting state | First draw hp / new | First switch hp / new | Links hp / new |
| --- | --- | --- | --- |
| One lamp, night | 3374 / 3446 | 1569 / 5 | 9 / 0 |
| Dark, after idle on new | 1639 / 1626 | 3735 / 45 | 11 / 2 |
| Sun only | 3469 / 3533 | 39 / 55 | 0 / 0 |
| One lamp, startup preparation | 3577 / 3520 | 1568 / 6 | 9 / 0 |
| Dark, startup preparation and idle on new | 1625 / 1604 | 3386 / 46 | 11 / 2 |

The original GPU driver wait surfaced in getProgramInfoLog (1544 ms off,
3693 ms on). Compile and link calls submit work asynchronously, so the
status read includes their combined cost. On shutdown the original field
marked 110 materials dirty. It took 0.6 ms including clearing shadows,
with no mask reads. The candidate marks none, drops from 66 to 63
textures, clears the atlas and stays at 14 programs instead of 23.
When sunlight already casts shadows there is no variant change. The
five mask reads and depth updates still occur as the grid changes.

The common startup scene (pre=1) was compiled and retained before first
paint to give it the full benefit of a completed warmup. It misses the
actual receiver combinations, including physical GLBs. With a dark start
the idle pass submitted nine links in 7.7 ms and the driver finished by
887 ms, measured by polling KHR completion in the harness only. Programs
rose from 12 to 21, textures stayed at 63, geometries at 68. The first
light still creates the 1536-square atlas and two caster programs. Field
update with one mask read took 11.9 ms and depth preparation 17.1 ms.
The next on/off took 24.5 / 5.8 ms. No change to the 96-program limit.

A separate camera run submitted links and drew during compilation.
Across 31 moving frames the maximum synchronized draw was 4.5 ms.
Switching immediately after submission took 529 ms, after 20 frames
225 ms and after completion 35 ms. This optimization cannot guarantee a
warm first switch, particularly without KHR or idle callbacks. Software
WebGL checks submission explicitly when KHR is absent. The production
path there keeps first-on compilation on demand. No phone was measured.

The browser regression uses an actual Plan3dWorld and Plan3dViewport,
checks program reuse, exact pixels after off/on, sunlight preservation,
and released depth resources. In an extra hardware run the separate
six-light slot test differed by four pixels between cold and warm atlases,
also on cd3e5393c8 using the same readback backend. The existing strict
assertion is unchanged. The stock software-browser run passes.
