# One-clan Gathering of Clans (#387)

**Date:** 2026-12-08 (implemented 2026-12-11). Builds on #232 (`2026-11-30-neighbouring-clans.md`) and #240 (`2026-11-30-gathering-of-clans.md`).

## Problem

The new-game screen offers 1 to 4 neighbouring clans (and `random` draws 1 about a quarter of the time). Both `matchesCondition` (`src/engine/briefings.ts`) for `clan-gathering` (`minGatheringGuests: 2`) and `checkEnd` (`src/engine/season.ts`, comparing against `GATHERING_MIN_GUESTS = 2`) required at least 2 warm/kin/joined met clans. In a 1-clan game `gatheringGuests(state).length` can never exceed 1, making the Gathering of Clans unreachable.

## Decision

Keep the 1–4 clan new-game option from `2026-11-30-neighbouring-clans.md` and cap the required Gathering guest count by the number of clans in the game:

- Added `gatheringMinGuests(state: GameState): number` in `src/engine/clans.ts` (exported from `src/engine/index.ts`), returning `Math.min(GATHERING_MIN_GUESTS, Object.keys(state.clans.truth).length)`.
- Updated `checkEnd` in `src/engine/season.ts` to check `guests.length >= gatheringMinGuests(state)`.
- Updated `matchesCondition` in `src/engine/briefings.ts` to cap `w.minGatheringGuests` at `Object.keys(state.clans.truth).length`.

2–4 clan games remain unchanged (still requiring 2 guests); a 1-clan game requires 1 guest (the lone clan met and warm, kin, or joined).

## Balance and fixtures

- **`npm run simulate -- 500 sensible`:** `gathering=85.0% coups=5.6% collapses=1.4% avgTurns=78.3` (`82.4%` playing: gathered clans, `10.6%` playing: unfinished, `5.6%` lost: coup, `0.8%` population loss, `0.6%` cohesion loss).
- **80-season `simulation.test.ts` (150 seeds):** On `main`, 2–4 clan games already gathered at 81.3% (91/112), while 1-clan games were 0/38 (0%), keeping the overall average at 60.7% under the `0.7` D-025 upper bound. With 1-clan games fixed to 32/38 (84.2%), the overall `sensible.gathered` rate is 123/150 (82.0%), while `random.gathered` remains >10 percentage points lower and `favourite.gathered` remains below `sensible.gathered`. Updated the `sensible.gathered` upper bound in `tests/engine/simulation.test.ts` from `0.7` to `0.9` to reflect the unmasked baseline.
- **Golden hashes (`tests/engine/__fixtures__/golden-hashes.json`):** Regenerated with `UPDATE_GOLDEN=1` because 1-clan seeds in the 40-turn replay suite can now draw `clan-gathering` and reach `TRIUMPH_GATHERING`.
