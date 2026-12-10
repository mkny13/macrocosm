# WebGL sprite renderer with 2D-canvas fallback

**Decision:** Build one shared sprite renderer (`src/ui/scene/spriteRenderer.ts`) behind a single
interface `createSpriteRenderer(canvas, { prefer })` returning `{ kind, setAtlas, setStatic,
drawFrame, resize, dispose }`. Use a hand-written WebGL quad batcher (WebGL2, falling back to
WebGL1) as the primary backend, and fall back to a 2D-canvas renderer when WebGL is unavailable,
when `?renderer=2d` is set in the URL, or when a WebGL context loss or shader failure occurs.

Details:
- **No external rendering library:** No PixiJS, three.js, or similar dependency. We only draw
  pre-rendered textured quads sorted back to front by `(depth, id)`. A hand-written batcher avoids
  hundreds of KB in the single-file playtest build (`npm run build:single`).
- **One texture atlas per draw call:** Atlases are capped at 4096×4096 pixels, which is the safe
  texture-size limit across phone GPUs. `setAtlas` rejects larger atlases.
- **Static layer caching:** Both backends cache `setStatic(sprites)` once and reuse it across
  frames—rendered into a framebuffer texture and blitted as one quad in WebGL, and painted onto an
  offscreen backdrop canvas with dirty-rect redraw of moving sprites and overlapping static sprites
  in 2D (matching `prototypes/art/d-blender/index.html`).
- **Session-level fallback:** Pick WebGL when `canvas.getContext('webgl2') ?? canvas.getContext('webgl')`
  succeeds (unless `prefer: '2d'` or `?renderer=2d` is active). On `webglcontextlost` or a failed
  shader compile/link, switch to the 2D backend for the rest of the session.

**Why:** Larger scenes (towns, crowds, the map's land) need smooth frame rates on phones at high
device-pixel ratios. The 2D-canvas prototype repaints dirty rectangles on the CPU each frame, which
scales poorly as moving sprite counts grow. A minimal WebGL quad batcher keeps draw calls to one
for the static backdrop plus one for moving sprites, while the 2D fallback guarantees every browser
and headless environment still renders identically.

**Alternatives considered:**
- **PixiJS / three.js:** Mature batching and fallback, but adds hundreds of KB to `dist-single/index.html`
  and brings scene-graph abstractions we do not need for pre-rendered 3D sprites.
- **2D canvas only:** Zero shader code, but CPU-bound when many sprites move or overlap on
  high-DPR phone screens.
- **WebGPU:** Not yet universally available on target Android/iOS browsers; can be added behind the
  same `SpriteRenderer` interface later if needed.

**By:** Planned in mkny13/macrocosm#383 (2026-12-08).
