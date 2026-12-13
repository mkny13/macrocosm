# Gathering balance pass: a failed Gathering is final (#450)

**Date:** 2026-12-13. Follows `2026-12-08-one-clan-gathering.md` (#387), which raised the `sensible.gathered` band from 0.7 to 0.9. Mike chose to keep the D-025 target of 20–70% and rebalance instead of raising the target.

## Where the drift came from

`npm run simulate -- 500 sensible`, run at each engine/content commit since #240:

| Commit | Gathering |
|---|---|
| #366 Gathering earned through clan relationships | 45.0% |
| #391 discoveries as advisor pitches | 56.6% |
| #404 organic growth discoveries | 64.2% |
| #447 (just before the one-clan fix) | 64.2% |
| #449 one-clan Gathering fix | 82.0% |

Discoveries made Oral Law and growth arrive sooner. The 1-clan games, which could never gather, hid the rise until #449.

## What did not work

- **Stricter guests** (warm threshold 20 → 35): about 81%. Nearly every guest is kin (a marriage memory), and most kin clans are also warm (feeling 30+). The sensible bot befriends everyone, so who counts as a guest is not the limit.
- **Higher population** (110 → 130): 82%. Bands that reach the Gathering are already far past it.
- **Rarer or harder briefing** (weight 7 → 2, host 55 → 65, demand 65 → 75): 67% at best. The Gathering comes back until it succeeds, and a failure only costs food. With a median triumph at turn 39 of 80, there is time for many tries.

## Decision

The clans come once in earnest. In `clan-gathering` (`src/content/tribal/briefings-camp-and-kin.ts`):

- A **failure** of either `host` or `demand` sets the flag `clans-spurned`. The briefing now has `forbidsFlags: ['clans-spurned']`, so it never returns. A **partial** result does not set the flag, so a near miss can be tried again.
- `host` difficulty rises from 55 to 62. The goodwill bonus (up to +30) still rewards warm guests.

This is data only: no engine branches.

## Balance

- `npm run simulate -- 500 sensible`: `gathering=57.6% coups=7.4% collapses=1.2%`.
- 80-season `simulation.test.ts` (150 seeds): sensible 52.0%, random 15.3%, favourite 6.7%, sensible coups 5.3%.
- The `sensible.gathered` upper bound goes back from `0.9` to the D-025 `0.7`.
- Regenerated `tests/engine/__fixtures__/golden-hashes.json` and the `TRIBAL_BRIEFINGS` length in `tests/__fixtures__/content-order.json` for the content change.

## Known gap

Nothing tells the player that a failed Gathering is final. They see the failure report, and the briefing never comes back. A line in the failure report (or a chronicle entry) would make the stakes readable.
