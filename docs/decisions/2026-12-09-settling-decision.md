# Settling decision, council fight, and split roll (D-020, D-026, #401)

Date: 2026-12-09. Status: decided at planning; numbers and feel to be confirmed by Mike in play.

## Decision

1. **Conditions (`settlingConditions(state)`):**
   All numbers live in `src/content/settling.ts` (`SETTLING_CONFIG`), zod-validated in `src/content/schema.ts`:
   - `era === 'tribal'` and no settling matter already pending
   - In camp (`!state.world.travel`)
   - `resources.population >= 70`
   - At least 4 years on the road (`state.turn >= 16`, matching `SETTLING_TURN`)
   - Current place (`state.world.places[state.world.here]`) has good water and land: `water >= 60`, `game >= 50`, `shelter >= 40`, `danger <= 40`
   - Not on cooldown from recently dropping the matter (`settlingCooldownUntil === undefined || state.turn >= state.settlingCooldownUntil`, cooldown = 4 seasons)

2. **The council fight (`openSettlingMatter`):**
   When conditions hold at season start (and no crisis or succession blocks the council), an advisor pitches settling as a special matter (`Pending.settling`, `briefingId: 'settling-decision'`).
   - Each living advisor takes a stance (`'for'` or `'against'`) and a weight from their motivator (e.g. `hearth`, `wealth`, `faith`, `tradition` lean for; `glory`, `freedom` lean against), quirks (`cautious`, `greedy`, `proud`), and opinion of the chief (`loyalty`, `favor`, `fear`, and active grudges/debts).
   - The voices of the people (`state.voices`) add their weight to `forWeight` (when mood > 0) or `againstWeight` (when mood < 0).
   - The council vote (`passed`) is rolled with `Rng` from `forWeight` vs `againstWeight`, so the vote can pass or go against the chief.

3. **Chief's choice (`answerSettling`):**
   - If the vote **passed**: the chief may **Settle here** (`'settle'`) or **Let it rest** (`'drop'`).
   - If the vote **failed**: the chief may **Force it** (`'force'`) or **Let it rest** (`'drop'`).
   - Dropping sets a 4-season cooldown so the matter can be raised again later if conditions still hold.

4. **Forcing and coup risk:**
   Forcing (`'force'`) carries real cost:
   - Opposing advisors lose favour and loyalty, gain an `overruled` grudge memory, and if their motivator `canPlot`, their `plotting` rises by 2. Cohesion drops by 8.
   - An immediate coup-risk roll checks whether an opposing plotter strikes right away, using the existing `court.ts` attack-vs-defense odds (`plotter.power + (warleader ? 10 : 0)` vs `30 + floor(cohesion/4) + loyal power`), mapped to a bounded percent chance capped at 65%. If triggered, `startCrisis` opens the existing `coup-crisis` scene. A coup is never certain on settling.

5. **The split roll:**
   Settling (whether voted or forced) runs the split roll, shaped by `forced`, the vote margin, the voices' mood, and `resources.cohesion`:
   - `'none'`: everyone stays.
   - `'few'`: a few families leave (`clamp(round(pop * 0.08), 3, 10)`).
   - `'faction'`: a whole faction walks away (`clamp(round(pop * 0.20), 8, 20)`), cohesion -6, and an opposing advisor may leave with them (50% chance).
   - `'bitter'`: a bitter split (`clamp(round(pop * 0.33), 12, 30)`), a few warriors leave, cohesion -12, and an opposing advisor leaves if any opposed.
   When anyone leaves (`'few'`, `'faction'`, `'bitter'`), they become a met neighbouring clan (`addSplinterClan` in `src/engine/clans.ts`) with a grudge memory (`'refusal'`) and hostile/sour feeling.

6. **Transition to chiefdom:**
   `state.era = 'chiefdom'` and `state.settlement = { sinceTurn: state.turn, placeId: state.world.here }`, with an `'era'` log entry.

## Why

- Putting thresholds and prose in `src/content/settling.ts` keeps the engine data-driven and allows easy tuning after playtesting.
- Using `Rng` for both the council vote and the split roll keeps outcomes probabilistic and deterministic per seed.
- Capping immediate forced-settle coup probability ensures a coup is always a risk, never a scripted certainty (Mike, 2026-12-01).
