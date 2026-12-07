# Art prototypes (2026-12-06)

Throwaway exploration, not game code: nothing in `src/` imports this folder, and it is excluded from
lint. It answers "can the camp and map reach freeciv / Civ3 quality, and how?" by drawing the same camp
three ways, plus the detailed map Mike chose (see
`docs/decisions/2026-12-06-detailed-map-fog-of-knowledge.md`).

Open `index.html` for the side-by-side comparison (with `npm run dev`:
http://localhost:5173/prototypes/art/index.html). Screenshots are in `shots/`. The rendered images (`*/out/`) are not committed: about 20 MB, and the
scripts below rebuild them exactly. Until you run them, D and the map show nothing locally; the hosted copy
linked from the PR has everything.

| | A. Illustrated vector | D. Pre-rendered 3D | E. Generated images |
|---|---|---|---|
| Folder | `a-vector/` | `d-blender/` | `e-generated/` (slot, empty) |
| Made by | SVG written in code, drawn in the browser | Blender script models and renders sprites with CC0 photo textures; browser composites | An image model, guided by D's renders |
| Agent can do it alone | Yes | Yes (Blender's Python module installs here) | No: needs an image tool or API key |
| Look | Board game / storybook, flat | Civ3-like: light, volume, texture | Potentially richest, painterly |
| Consistency across hundreds of assets | Easy (same code) | Easy (same camera, light, materials) | Hard (style drift; mitigated by using D as structure) |
| Cost of a new season / time of day | Free (palette swap) | Re-render, a few minutes, automatic | Regenerate and re-curate the set |
| Size shipped | About 20 KB | About 7.5 MB per season as PNG, 0.7 MB as WebP | Similar to D |
| Licence risk | None | None | Depends on the tool's terms |

## Rebuilding

- D: `pip install bpy pillow` (Python 3.13), then `python d-blender/build.py --season spring` (also
  `autumn`, `winter`; `--fast` for a quick draft; `--terrain-only` re-renders just the ground). Around 4
  minutes per season as a draft and 10 to 15 at full quality on 4 CPU cores. The first run downloads about
  40 MB of textures from Poly Haven into `d-blender/cache/` (not committed; `d-blender/polyhaven.py` fetches
  them), plus about 200 MB of Poly Haven models (trees, shrubs, boulders, pebbles, baskets, brushwood) and the
  MakeHuman base mesh for people (`d-blender/mh.py` fetches it from the MakeHuman community's GitHub).
  Poly Haven's textures and models and MakeHuman's assets are CC0: free for any use, no credit required
  (we credit them anyway). `--only hut0,tree1` re-renders just those sprites; add `--sprites-only` to keep the
  last terrain render. A few people loop an activity (cooking, grinding, sharpening a stick, carrying water
  to and from the spring): `ANIM` in `build.py` lists them, and each is 16 frames (32 for the walker) posed
  by the same code as the still figures. Tools touch what they work on in every frame, and the walker
  moves exactly as far as the planted foot allows, so it steps instead of gliding, at an even pace, easing in
  and out, standing a while at each end and turning round on the spot. The page starts and stops each worker
  on its own irregular schedule, so different combinations are busy at different times. Three more people
  (`MOVERS`) come and go: each has a walk, a stand and a sit-down in 8 directions (168 frames). The camp has a
  mood: by day they run errands (woodpile, spring, baskets, rack, spears), call at other huts and go home a
  while, fading into the doorway; every minute or so the camp gathers and they come and sit at the fire, then
  drift off when it breaks up. Paths bend round the fire. Named advisors stay still so they are easy to click,
  and are dressed for their office (`dress_role` in `build.py`): the huntmaster in a spotted pelt with an ochre
  headband and feathers, the elder grey-haired in a long ochre robe with a staff and shells. The page paints the
  still scene once and each frame redraws only what moves and what stands in front of it.
  After a render, `python d-blender/pack.py spring autumn winter` packs each season's animation frames into one
  sprite sheet (`frames.png`), so the page loads one image instead of about 600.
- Map: `python map/build_map.py` (about 3 minutes).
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
