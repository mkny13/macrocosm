---
name: lesson-canvas-context-fallback
description: When implementing a WebGL-to-2D canvas fallback, replace a WebGL-locked <canvas> with a fresh element because HTMLCanvasElement.getContext('2d') permanently returns null after a WebGL context has been acquired on that element, and test with a per-canvas context-mode lock.
metadata:
  mahler-id: "383"
  created: "2026-12-09"
  updated: "2026-12-09"
  source: "mkny13/macrocosm#383"
---

# Canvas Context Mode Lock on WebGL-to-2D Fallback

Per the HTML Canvas specification, once `canvas.getContext('webgl2')` or `canvas.getContext('webgl')` returns a rendering context for a `<canvas>` element, that element's context mode is permanently locked to WebGL. Subsequent calls to `canvas.getContext('2d')` on the same element always return `null`.

## Rules

1. **Replace the canvas on post-WebGL fallback**: Both during runtime `webglcontextlost` recovery and when WebGL initialization fails after `getContext('webgl2'/'webgl')` succeeded (e.g., shader compilation or program link failure), check whether `getContext('2d')` is `null` and swap in a fresh `<canvas>` (`oldCanvas.replaceWith(fresh)`) copying dimensions and element attributes (`id`, `className`, inline `style.cssText`).
2. **Test the spec lock, not per-type mocks**: Do not mock `canvas.getContext` to return independent `'2d'` and `'webgl'` contexts on the same element. Use a `WeakMap<HTMLCanvasElement, '2d' | 'webgl'>` in unit tests so a second context type on the same canvas returns `null`, matching real browser behavior.
