# Late-game resource pressure: food carrying capacity and warrior recruitment (#441)

**Date:** 2026-12-10. Addresses #441.

## Problem

Past year ~10 (seasons 40–80), food piled into the thousands while warriors collapsed toward zero:
- Production grew with population while surplus spoilage was a flat `Math.floor((food - pop * 2) / 5)`, allowing stores to reach 2,400–4,900+.
- Warriors only suffered attrition (raids, events) with no scalable standing recruitment lever for the warleader, leaving `sensibleBot` with a median of 7 warriors (`0.8` per 100 people) at season 80.

## Decision

1. **Food carrying capacity and accelerated spoilage (`src/engine/season.ts`):**
   - Base carrying capacity is `population` (1 food per person), increased by 50% with `pottery` (`Math.floor((population * 3) / 2)`).
   - Food above carrying capacity spoils at `Math.floor(surplus / 2)` per season, plus the existing winter rot (`Math.floor(food / 8)`) when `pottery` is not known.

2. **Warrior recruitment standing order (`src/content/standing.ts`, `src/sim/bots.ts`):**
   - Added `recruit-warriors` ("Muster young warriors") for `warleader` (`difficulty: 40`, `loadCost: 1`, `success: { resources: { warriors: 2 } }`, `partial: { resources: { warriors: 1 } }`, `failure: { resources: { cohesion: -1 } }`).
   - Tuned `train-young-hunters` (`difficulty: 45 -> 40`, `success.resources.warriors: 1 -> 2`) so the huntmaster remains a viable alternative path.
   - Updated `sensibleBot` `STANDING_PLAN` to issue `recruit-warriors` when `believed.warriors < Math.max(8, Math.floor(believed.population / 15))`.

3. **Test fixtures and assertions:**
   - Added `tests/engine/season-pressure.test.ts` covering carrying-capacity spoilage, pottery capacity bonus, and `recruit-warriors`.
   - Updated directive count assertions in `tests/engine/content.test.ts` and `tests/engine/standing.test.ts` (7 → 8).
   - Regenerated `tests/engine/__fixtures__/golden-hashes.json`.

## Simulation results (500 games, season 80)

### Season-80 percentiles (still-playing games)

| Bot | Playing (before → after) | Pop p50 (p90) | Food p50 (p90) | Warriors p10 / p50 / p90 | Warriors / 100 (p50) |
|---|---|---|---|---|---|
| `sensible` | 459 → 456 | 855 (1451) → 744 (1325) | 2433 (4946) → 1247 (2603) | 0/7/59 → 3/35/72 | 0.8 → 5.7 |
| `random` | 325 → 315 | 731 (1354) → 580 (1226) | 1769 (3646) → 819 (2168) | 0/38/113 → 0/30/95 | 5.4 → 5.4 |
| `favourite` | 100 → 86 | 634 (1570) → 767 (1379) | 1378 (4122) → 1167 (2413) | 0/26/106 → 0/33/104 | 4.0 → 4.9 |

### `npm run simulate -- 500 <bot>`

- `sensible`: `gathering=53.8% coups=4.4% collapses=4.4% avgTurns=78.0` (raids=31.8%, starvation/drought=15.9%, scattering=2.3%, coups=50.0%)
- `random`: `gathering=18.4% coups=18.6% collapses=18.4% avgTurns=69.2`
- `favourite`: `gathering=5.0% coups=34.2% collapses=48.6% avgTurns=39.0`

All balance bands in `tests/engine/simulation.test.ts` remain green without loosening any thresholds.
