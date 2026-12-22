# Fresh-eyes audit: turn loop, order resolution and saves

Part of #552. Read at commit `4ce05aa`: `game.ts`, `season.ts`, `resolve.ts`, `judged.ts`, `standing.ts`, `save.ts`, `saveSchema.ts`, `habits.ts`, `growth.ts`, `customs.ts`, `temper.ts`, `voices.ts`, `observation.ts`, and `src/ui/store.ts`.

## Correctness

No significant problem found in the core loop or saves on their own. The faults that touch these files come from the settled era and are in `552-settled-era.md`.

What was checked:

- 60 settled games of 40 turns each ran without an engine crash.
- Every state in those games came back identical after a save and upgrade. None was rejected.
- The engine files read use the seeded dice, and take no clock or outside randomness.
- The hidden numbers for temper, habits and people's moods stay out of what the player is told.

## Design

**The game state is described twice.** `types.ts` (1,013 lines) and `saveSchema.ts` (692 lines) list the same fields by hand, and nothing makes them agree. #541 was a fault of this kind. Deriving the types from the schema would leave one description. It means rewriting most of `types.ts`, so it is not worth doing alone. A cheap guard is a type-level test that the schema's output and `GameState` match. Add it when either file next changes.

**Balance tests cover only the wandering game.** `simulation.test.ts` never uses the settled start, which is why the halved success odds and the double harvest went unseen. #564 adds that group.

## What to delete

- The unused helpers listed in #570.
