# Scene Sprite Renderer Benchmark

Measured with `npm run bench:scene` (`playwright.bench.config.ts`, `tests/bench/scene.bench.spec.ts`)
against `prototypes/art/bench/index.html` over 300 frames per run.

- **Date:** 2026-12-08
- **Viewport:** `390×844`, `deviceScaleFactor: 3` (`1170×2532` canvas pixels)
- **CPU throttling:** 4× via CDP (`Emulation.setCPUThrottlingRate`)
- **GL renderer (`WEBGL_debug_renderer_info`):** `ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)`

| Scenario | Static sprites | Moving sprites | Renderer | Median (ms) | p95 (ms) | Mean (ms) |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| Camp size | 200 | 30 | WebGL | 33.4 | 133.3 | 63.11 |
| Camp size | 200 | 30 | 2D canvas | 66.7 | 133.4 | 72.83 |
| 10× size | 2000 | 300 | WebGL | 66.6 | 133.4 | 70.89 |
| 10× size | 2000 | 300 | 2D canvas | 100.1 | 183.3 | 105.66 |

At camp size (200 static, 30 moving), WebGL median frame time (33.4 ms) is half of 2D canvas
(66.7 ms). At 10× size (2000 static, 300 moving), WebGL median frame time (66.6 ms) remains faster
than 2D canvas (100.1 ms) with a lower p95 tail (133.4 ms vs 183.3 ms).
