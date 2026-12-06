# Art direction: pre-rendered 3D sprites (prototype D)

**Decision:** The camp, and later the map and the other eras' scenes, are drawn from pre-rendered 3D
sprites, the way Civ3 drew its cities. A Blender script (run by Python's `bpy` module, with no
Blender app needed) models every object and renders it from one fixed isometric camera under one light, with its
own shadow. The browser places the sprites and draws them back to front, using an exported
world-to-screen projection. It adds only what must move live: fire glow, smoke, idle bobbing.
Surfaces use CC0 photo-scanned textures from Poly Haven. Each season is a full re-render with its own
ground, foliage, light and snow.

**Why:** Mike (2026-12-06) asked for graphics at least on par with freeciv / Civ3 and, after seeing
the three prototypes side by side (`prototypes/art/`, PR #371), chose D. It is the only option that
gives real light, volume and texture while an agent can still produce and change every asset with no
paid tool, account or key. One camera, one light and one material set keep hundreds of assets
consistent. Seasons, and later times of day, are re-renders rather than hand repaints.

**Alternatives considered:**
- A, illustrated vector (SVG in code): about 20 KB, free palette swaps for seasons and moods, but flat;
  reads as a board game rather than Civ3.
- E, generated images: potentially the richest look, but needs an image tool or API key (Mike wants to
  stay free), drifts in style across a set, and has unclear licence terms.
- D plus AI image-to-3D models (the "d4" idea): needs a Hugging Face account for GPU quota; dropped
  in favour of better script-built models and CC0 textures ("d5").

**Costs accepted:**
- About 7.5 MB of PNG per season, or about 0.7 MB as WebP. Shipping needs WebP (or AVIF) and lazy loading.
- Any change to a model or a season means a re-render: a few minutes per season on 4 CPU cores.
- Models are built from primitives by script: they read as good miniatures, not hand-modelled art.
  CC0 model packs or a modeller remain the step up.

**Follow-up choices (Mike, 2026-12-06):**
- Renders are committed to the repo as WebP; CI never needs Blender. The script stays the source,
  and whoever changes it re-renders and commits the images.
- The camp scene comes first; the map's land follows.
- Try CC0 models before hand-modelling: Poly Haven models for plants, rocks and props, and
  MakeHuman's CC0 base mesh for people (`prototypes/art/d-blender/mh.py`).

**Still open:** wiring to the engine. The scene must be laid out from `observe(state)` and beliefs,
never from truth.

**By:** Mike (chose D, 2026-12-06); pipeline built by the agent in `prototypes/art/d-blender/`.
