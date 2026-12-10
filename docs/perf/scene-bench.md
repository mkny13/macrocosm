# Scene Sprite Renderer Benchmark

Measured with `npm run bench:scene` (`playwright.bench.config.ts`, `tests/bench/scene.bench.spec.ts`)
against `prototypes/art/bench/index.html` over 300 frames per run. No Playwright browser is
installed on the build machine, so it ran with `PW_CHROMIUM_PATH` pointing at Google Chrome.

- **Date:** 2026-12-10
- **Viewport:** `390×844`, `deviceScaleFactor: 3` (`1170×2532` canvas pixels)
- **CPU throttling:** 4× via CDP (`Emulation.setCPUThrottlingRate`)
- **GL renderer (`WEBGL_debug_renderer_info`):** `ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)` (a real GPU, not SwiftShader/llvmpipe)

Two numbers per run:

- **Frame interval**: time between `requestAnimationFrame` callbacks. It is what the player feels,
  but it only comes in steps of the display refresh (16.7 ms), so on a busy machine it jumps between
  16.7, 33.3 and 50 ms from run to run.
- **`drawFrame` time**: time spent inside the renderer's `drawFrame` call (CPU side; GPU work is
  queued asynchronously). Not rounded to the refresh, so it separates the renderers reliably.

## Results (two back-to-back runs)

| Scenario | Static | Moving | Renderer | Frame median (ms) | Frame p95 (ms) | `drawFrame` median (ms) | `drawFrame` p95 (ms) |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| Camp size | 200 | 30 | WebGL | 33.3 / 33.3 | 66.7 / 66.7 | 0.1 / 0.0 | 0.3 / 0.2 |
| Camp size | 200 | 30 | 2D canvas | 33.4 / 33.4 | 66.7 / 66.7 | 0.2 / 0.2 | 2.9 / 2.8 |
| 10× size | 2000 | 300 | WebGL | 50.0 / 33.4 | 66.7 / 66.7 | 0.1 / 0.2 | 1.3 / 2.3 |
| 10× size | 2000 | 300 | 2D canvas | 33.4 / 50.0 | 83.4 / 83.4 | 8.3 / 11.1 | 14.9 / 26.2 |

At camp size the WebGL frame median (33.3 ms) is at or below 2D (33.4 ms), and its `drawFrame`
cost is lower (median 0.1 vs 0.2 ms, p95 0.3 vs 2.9 ms). At 10× size, 2D spends 8–11 ms per frame
redrawing dirty rectangles and WebGL stays near 0.2 ms; WebGL's p95 frame interval is lower too
(66.7 vs 83.4 ms).

## Caveats

- The build machine was shared with other agent sessions (load average 7–18 during the runs). In
  earlier runs on the same day, frame-interval medians swung both ways (for example, the camp-size 2D
  median came in at 16.7 ms one run and 50 ms another), so compare `drawFrame` time, not frame
  median, on this machine.
- A desktop M1 with throttled CPU is not a phone GPU. The real check is on an Android phone (see
  the human checklist on #383).
