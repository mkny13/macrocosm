# Committed Art Assets

Pre-rendered 3D sprites and terrain for Macrocosm, committed as WebP atlases so CI and builds never require Blender.

## Files

- `camp/<season>/atlas-0.webp` (and `atlas-1.webp`, ... if multiple pages are needed): WebP sprite atlases (≤ 4096×4096 per page, phone GPU limit) containing the season's `terrain`, all still sprites, and all animation frames.
- `camp/<season>/atlas.json`: maps each sprite/frame name to `{page, x, y, w, h, ax, ay}` (page index, crop rectangle in pixels, and anchor offset relative to the cropped frame).
- `camp/<season>/manifest.json`: world-to-screen projection, item slots, height grid, and original anchors copied from the Blender render.
- `map/terrain.webp`: top-down relief render of the Levant map (`2000×1240`).

## Seasons

`spring`, `autumn`, and `winter` have their own rendered sets. **Summer uses the `spring` set** (no separate summer render exists).

## Budgets & Caching

- Maximum atlas page size: **4096×4096** pixels.
- Per-season total (`camp/<season>/*`): **≤ 1.5 MB**.
- Map terrain (`map/terrain.webp`): **≤ 0.6 MB**.
- `vite.config.ts` excludes `art/**` from the PWA precache (`globIgnores`) and caches `/art/` at runtime with `CacheFirst`. The single-file build (`npm run build:single`) does not inline `public/art/`.

## Rebuilding

```bash
# Python 3.13 with bpy and pillow
pip install bpy pillow

# Render camp seasons (full quality)
python prototypes/art/d-blender/build.py --season spring
python prototypes/art/d-blender/build.py --season autumn
python prototypes/art/d-blender/build.py --season winter

# Pack each season into public/art/camp/<season>/
python prototypes/art/d-blender/pack.py --webp --out public/art/camp/spring spring
python prototypes/art/d-blender/pack.py --webp --out public/art/camp/autumn autumn
python prototypes/art/d-blender/pack.py --webp --out public/art/camp/winter winter

# Render and pack the map terrain
python prototypes/art/map/build_map.py
python prototypes/art/d-blender/pack.py --map
```
