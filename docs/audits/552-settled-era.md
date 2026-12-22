# Fresh-eyes audit: settling, the settled economy, politics and journeys

Part of #552. Read at commit `4ce05aa`: `settling.ts`, `settlement.ts`, `polity.ts`, `journey.ts`, `season.ts`, `log.ts`, `environment.ts`, `briefings.ts`, `migration.ts` and their decision files. "Reproduced" means a throwaway script ran the real engine and showed it. The scripts are not committed.

## Correctness

| Finding | Evidence | Issue |
|---|---|---|
| Losing a settled council member crashes the screen | Reproduced in the app for the steward, and in the matter lookup for all four offices. `lifecycle.ts:94` builds `appoint-steward` and the like; content defines only the tribal four. | #560 |
| Settled officers count as outside their jobs | Reproduced. The main office counted as vacant for 100% of settled options (4% tribal). Best average success chance was 46% settled, 78% tribal. | #563 |
| Harvest surplus is counted twice | Reproduced. Produce 100, eat 40: food +60 and stores +30 before spoilage. `settlement.ts:296`, `season.ts:331`. | #564 |
| Era changes leave old plans running | Reproduced: a move order survives settling, a journey survives abandoning, and the year went from 15 back to 10. | #565 |
| The elders' veto can be retried for free | Reproduced. Of 99 elder-ruled games, 41 vetoed the first press and all gave way within four presses in one turn. | #567 |
| A regent never sows, and can lower an existing plot | Reproduced. No sowing in 284 turns away; plotting 9 became 5. | #568 |
| Weather still runs on four seasons | Reproduced. Spring thaw and Great Frost each come only every second settled year. | #569 |

Already filed and not repeated here: #554, #555, #556, #558.

## Design

**One seat, one id.** The offices have two sets of ids for the same four seats, plus a lookup between them. Most of the code forgets the lookup, which is the cause of #560 and #563. The simpler model keeps one id per seat and changes only the title shown. Moving costs a save upgrade and edits at about 20 places. The cheaper step is in #563: compare seats through one function. That removes the bug without touching saves, so do that first, and move to one id only if a third era adds a third set of names.

**One place for changing era.** Settling and abandoning are two long functions that each reset what their author remembered. #565 asks for a single transition step that owns the list of what must be cleared. The cost is small, and it matters more with each later era.

**One question for the calendar.** Code asks "what is turn modulo four?" in about ten places. #569 replaces that with a helper that takes the state.

## What to delete

- The regent's sowing branch and its report line, if #568 does not make it reachable.
- Every direct tribal-office comparison covered by #563.
