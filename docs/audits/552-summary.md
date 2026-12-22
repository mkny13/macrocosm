# Fresh-eyes audit: summary

The wandering part of the game is in good shape, and saves held up in every test. The settled part is not ready to play: losing a council member blanks the screen, and your advisors do far worse at their jobs than they should. Most of this has one cause: settling renames the council's jobs, and much of the game still looks for the old names. Eleven issues are filed, and fixing the first four should make the settled game playable. The settled game also has very little to do in it, which is a choice for you below.

Part of #552, read at commit `4ce05aa`.

## Findings, most important first

1. #560: losing a council member after settling blanks the whole screen.
2. #563: settled council members are treated as if their jobs did not exist, so orders fail far more often.
3. #561: talking to any advisor fails while the settling decision is waiting.
4. #565: old move orders, journeys and dates carry on after the era changes.
5. #564: the settled harvest is counted twice, and the settled game has no balance tests.
6. #562: the AI still describes a settled people as foragers who do not farm.
7. #566: an heir who becomes chief stays on as their own advisor.
8. #567: the elders' veto can be clicked away for free.
9. #569: settled weather still follows the four-season clock.
10. #568: a regent never sows, and being regent can calm a plotter.
11. #570: remove code that nothing uses.

Do #563 before tuning the balance in #564, because it changes how often orders succeed.

## For the owner to decide

**Write settled-era events, or hold the settled era back?** All 81 council matters tied to an era belong to the wandering one. In 60 settled games, about one matter came up every three turns, and most were fevers or meetings with other clans. There are no standing orders, wars or big scenes after settling.

- Writing a first set of settled matters gives the new era something to play. It is a real piece of writing work, and it delays other features.
- Marking the settled start as unfinished costs little and avoids disappointment. Players who settle in a normal game would still reach the quiet part.

This depends on whether the settled era is what you want to play next. Fixing the faults above is worthwhile either way.

## Simpler designs worth having

- One function that says which seat an office is, and later one id per seat (`552-settled-era.md`).
- One step that owns every change of era (`552-settled-era.md`).
- One function that describes a matter, shared by the screen and the AI (`552-ui-and-ai-boundary.md`).
- One description of the saved game instead of two, when either file next changes (`552-core-and-saves.md`).

## Reports

- `552-settled-era.md`
- `552-core-and-saves.md`
- `552-clans-war-succession.md`
- `552-ui-and-ai-boundary.md`

## Limits

This was a code reading backed by scripts, not a playtest. `text.ts`, `compose.ts` and most screen components were only searched or read in part. Findings already filed (#554, #555, #556, #558) are not repeated.
