# A detailed map, under a fog of knowledge

**Decision:** The map stops being a sketch of named nodes and becomes a detailed, rendered land
(relief, coast, rivers, forest, steppe), Civ-like in richness. What the chief may see of it is decided
per place by what the engine already knows the chief knows, in five layers:

| Knowledge (engine source) | Drawn as |
|---|---|
| Here, within the band's sight | Full colour, live |
| Seen with own eyes (`PlaceBelief.seenTurn`) | The land as remembered: colour drains with each season since |
| Reported (`reportedBy`, `reportedTurn`) | An ink sketch on parchment, with the reporter's seal and "Vith said so, 2 seasons ago" |
| Heard of (a belief with no report and no visit) | Only the name and a question mark |
| Never heard of (no belief) | Blank parchment |

Moving things (clans, herds, parties) follow Panzer General's rule: the land persists, units don't.
A clan is shown live only inside the band's sight; elsewhere it is a ghost at its last known place
(`ClanBelief.placeId`, `lastHeard`) with how long ago, or an ink mark when someone only told of it
(`reporterId`).

**Why:** Mike (2026-12-06) asked for graphics at least on par with freeciv / Civ3 and chose
"detailed" when asked whether the map should stay a map of reports. VISION.md says the map shows the
world as you have been told it; this keeps that promise by making the telling visible instead of
keeping the land crude. A lie now has a shape: a report drawn in ink that the chief's own eyes later
contradict. Truth still only appears where the design already allows it (own sight, the game-over
screen).

**What other games do (2026-12-06 survey):**
- Panzer General and its successors: the terrain is always fully visible; enemy units are hidden
  outside spotting range (recon sees farther, weather halves it, forest and cities hide units).
  Knowing the ground but not the enemy is the source of tension.
- Civilization: three states. Unexplored is black, explored-but-out-of-sight keeps the terrain and
  the last known cities, dimmed, and live sight shows units. Remembered information can be stale and
  mislead, which is the point.
- Advance Wars, Fire Emblem, Total War, Age of Empires: the same seen/remembered/unknown split with
  different art treatments.
- Stealth games popularised the "last known position" ghost marker, which this design borrows for clans.
- None of these draws *who told you*. Distinguishing the reporter's sketch from your own memory is
  this game's addition, because its fog is made of people, not distance.

**Alternatives considered:**
- Keep the map of reports as nodes and labels: honest to the fiction but crude, which is the complaint.
- Civ-style map with fog only (no reporter layer): simpler, but it throws away the game's central
  mechanic (advisors' reports can be wrong or lies).
- Hex grid: not needed. Places stay the unit of knowledge; the land between them is scenery.

**Open:**
- Art source for the land and the camp is undecided between prototypes A (vector), D (pre-rendered
  3D) and E (generated images); see `prototypes/art/README.md`. The fog layers work with any of them.
- Clans have no "seen with own eyes" flag; a clan seen in person and a clan reported look alike in
  `ClanBelief` except for `reporterId`. A real implementation may need a `seenTurn` there too.
- Whether a lie should be drawn as a convincing sketch (the player can't tell) or with a tell
  (the reporter's hand shakes) is a taste call for Mike.

**By:** Mike (detailed map, 2026-12-06); layer design proposed by the agent, prototyped in
`prototypes/art/map/`.
