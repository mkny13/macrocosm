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
  them). Poly Haven's textures are CC0: free for any use, no credit required (we credit them anyway).
- Map: `python map/build_map.py` (about 3 minutes).
- Screenshots: serve the repo (`python3 -m http.server 8765`), then
  `node prototypes/art/shot.cjs http://127.0.0.1:8765/prototypes/art/<page> out.png`.

## Not done here (would be needed for the real thing)

- Wiring any of this to `observe(state)`: the layouts are hard-coded examples of what the engine would
  decide (how many huts, baskets, people, where the band and clans are).
- Animation beyond fire, smoke and a breathing idle; walking figures for the season replay.
- Phone layout and performance testing on Android.
- Hand-made models: D's huts, people and trees are still built from primitives by the script. Free CC0
  model packs (Kenney, Quaternius, Poly Haven models) or a modeller would be the next step up.
- Later eras (the hall, the court, the desk) need their own sets in whichever style is chosen.
