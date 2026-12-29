# Paint editor verification

The frames show a fictional plan in the full Houseplan card. Run
HOUSEPLAN_PAINT_FRAMES=/tmp/paint-frames node demo/smoke_surface_finish_editor.mjs
after compiling the test sources and synchronizing the demo bundle. The
desktop scenario checks preview, cancellation, one revision-bound save and a
server conflict. The mobile scenario enters Paint from the flat view, reserves
a panel below the canvas and paints a floor by touch.

The benchmark in demo/perf_surface_finishes.mjs uses the same scene with and
without finishes. On Chromium 151 at 1280 × 900 with ANGLE SwiftShader, the
100-room, 220-wall scene had a median interval of 16.7 ms in both passes. The
median synchronous render went from 0.3 to 1.1 ms, and the renderer reported
7 and 228 draw calls respectively. Repainting an existing wall took 11.6 ms
after reusing the clipped surfaces. These are local software-renderer results.
