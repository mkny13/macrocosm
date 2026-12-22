# Fresh-eyes audit: clans, war, coups and succession

Part of #552. Read at commit `4ce05aa`: `clans.ts`, `parley.ts`, `trading.ts`, `threads.ts`, `interruption.ts`, `ventures.ts`, `scouting.ts`, `setpiece.ts`, `war.ts`, `crisis.ts`, `court.ts`, `succession.ts`, `lifecycle.ts` and `characters.ts`.

## Correctness

| Finding | Evidence | Issue |
|---|---|---|
| An heir who becomes chief stays on the council as their own advisor | Reproduced. The new leader was still a living advisor, could be banished, and was offered as a candidate at the next death. | #566 |
| A chief who dies on a journey leaves the successor "away" | Reproduced. | #565 |
| A clan joining a settled band opens a seat that is already full | Reproduced. `acceptJoin` (`clans.ts:906`) checks only tribal offices. | #563 |
| The envoy never brings clan news | Reproduced. News averaged 5.6 turns old when settled, 2.8 when wandering. | #563 |

No significant problem found in parleys, trading, threads, ventures, scouting, war or the coup itself during the wandering era. The faults from the earlier scan (#487 to #492) are closed.

## Design

The rules for clans are sound but spread out: `clans.ts` is 1,035 lines and mixes setup, movement, news, raiding, the Gathering and joining. Splitting it would make each change easier to review, but no fault found here comes from its size. Leave it until one of those parts next needs real work.

## What to delete

- `clansAt`, used only by its own test (#570).
