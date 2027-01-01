# Art prototypes (2026-12-06)

Throwaway exploration, not game code: nothing in `src/` imports this folder, and it is excluded from
lint. It answered "can the camp and map reach freeciv / Civ3 quality, and how?". Mike chose pre-rendered
3D sprites (`d-blender/`, `docs/decisions/2026-12-06-art-pre-rendered-3d.md`); the other two ways of
drawing the camp (illustrated vector, generated images) were dropped on 2026-12-07 and live on in git
history. `map/` is the detailed map Mike chose (`docs/decisions/2026-12-06-detailed-map-fog-of-knowledge.md`).

`index.html` opens the camp (with `npm run dev`: http://localhost:5173/prototypes/art/index.html). The
rendered images (`*/out/`) are not committed: about 20 MB, and the scripts below rebuild them exactly.
Until you run them, the camp and the map show nothing locally; the hosted copy linked from the PR has
everything.

## Rebuilding

- D: `pip install bpy pillow` (Python 3.13), then `python d-blender/build.py --season spring` (also
  `autumn`, `winter`; `--fast` for a quick draft; `--terrain-only` re-renders just the ground). A full
  season is 965 items (964 sprites, including 5 × 168 mover frames, plus 1 terrain): at ~18 frames/min full
  quality takes roughly 50+ minutes per season (well over two hours for all three), while `--fast` renders
  about 15 full-frame hut/prop sprites per minute and faster on bordered person frames. The first run downloads
  about 40 MB of textures from Poly Haven into `d-blender/cache/` (not committed; `d-blender/polyhaven.py`
  fetches them), plus about 200 MB of Poly Haven models (trees, shrubs, boulders, pebbles, baskets, brushwood)
  and the MakeHuman base mesh for people (`d-blender/mh.py` fetches it from the MakeHuman community's GitHub).
  Set `MACROCOSM_ART_OUT` (default `d-blender/out`) to write `$MACROCOSM_ART_OUT/<season>/` outside the
  checkout (respected by `build.py` and `pack.py`), and `MACROCOSM_ART_CACHE` (default `d-blender/cache`) to
  share downloaded textures, models, and `makehuman/base.obj` across checkouts (`polyhaven.py` and `mh.py`).
  Pass `--resume` to skip items already recorded in `resume.json` with a non-empty PNG when the fingerprint
  (`season`, `--fast`, `build.py`, `mh.py`, `polyhaven.py`) matches; changing any of those invalidates the
  fingerprint and re-renders cleanly. Pass `--minutes N` to stop between items once `N` minutes have elapsed,
  flush `resume.json`, and exit with code `2` ("more to do"; `0` on completion, `1` on error) while printing
  `<done>/<total> <season>` progress lines at least once a minute.
  Poly Haven's textures and models and MakeHuman's assets are CC0: free for any use, no credit required
  (we credit them anyway). `--only hut0,tree1` re-renders just those sprites; add `--sprites-only` to keep the
  last terrain render. A few people loop an activity (cooking, grinding, sharpening a stick, carrying water
  to and from the spring): `ANIM` in `build.py` lists them, and each is 16 frames (32 for the walker) posed
  by the same code as the still figures. Tools touch what they work on in every frame, and the walker
  moves exactly as far as the planted foot allows, so it steps instead of gliding, at an even pace, easing in
  and out, standing a while at each end and turning round on the spot. The page starts and stops each worker
  on its own irregular schedule, so different combinations are busy at different times. About two in five
  of the camp are children, of different ages (`CHILD_SIZE`). Five people (`MOVERS`, two adults and three
  children) come and go: each has a walk, a stand and a sit-down in 8 directions (168 frames). The camp has a
  mood: by day they run errands (woodpile, spring, baskets, rack, spears), call at other huts and go home a
  while, fading into the doorway; every minute or so the camp gathers and they come and sit at the fire, then
  drift off when it breaks up. Paths bend round the fire. Named advisors stay still so they are easy to click,
  and are dressed for their office (`dress_role` in `build.py`): the huntmaster in a spotted pelt with an ochre
  headband and feathers, the elder grey-haired in a long ochre robe with a staff and shells. The page paints the
  still scene once and each frame redraws only what moves and what stands in front of it.
  After a render, `python d-blender/pack.py spring autumn winter` packs each season's animation frames into one
  sprite sheet (`frames.png`), so the page loads one image instead of about 600.
- Map: `python map/build_map.py --season spring` (also `autumn`, `winter`; `--fast` for a draft). It reuses
  D's textures, trees and huts, and renders the whole land as a raised-relief model seen from the south at
  a tilt, in the same light as the camp, plus three small markers (the band's camp, a clan camp, a gazelle
  herd). The river runs to a salt lake through a small delta; the freshwater sea is a real lake at this
  scale. `out/<season>/manifest.json` carries the projection and a height grid, so the page can stand
  places, labels and fog on the land. The page (`map/index.html#autumn` etc.) masks the true render by
  what the chief knows: live in sight, faded where seen, an ink sketch where reported, a name where only
  heard of. The herd drifts and smoke rises inside sight.
- Screenshots: serve the repo (`python3 -m http.server 8765`), then
  `node prototypes/art/shot.cjs http://127.0.0.1:8765/prototypes/art/<page> out.png`.

## Not done here (would be needed for the real thing)

- Wiring any of this to `observe(state)`: the layouts are hard-coded examples of what the engine would
  decide (how many huts, baskets, people, where the band and clans are).
- Animation beyond fire, smoke, a breathing idle, three looping activities, a water carrier and three
  people coming and going; walking figures for the season replay. Movers walk through still figures rather
  than round them.
- Phone layout and performance testing on Android.
- Huts are still built from primitives by the script (no CC0 hut model fits the period). People are
  MakeHuman bodies posed by a few hand-placed bones in `d-blender/mh.py`, not a real rig, so hands and
  shoulders deform crudely up close.
- Later eras (the hall, the court, the desk) need their own sets in whichever style is chosen.
