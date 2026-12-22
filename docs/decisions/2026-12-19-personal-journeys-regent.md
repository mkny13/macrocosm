# Personal journeys with a regent and scribe channel (D-019, #551)

Date: 2026-12-19. Status: decided at implementation.

## Decision

1. **Availability & actions (`startJourney`, `returnHome`):**
   - Personal journeys are available only in `'chiefdom'` era (`state.era === 'chiefdom' && state.settlement`) when not already on a journey and when no coup/succession crisis is pending.
   - The chief chooses a destination (`{ kind: 'place'; placeId: string }` for any place other than `settlement.placeId`, or `{ kind: 'clan'; clanId: string }` for any living neighbouring clan) and a living council advisor as `regentId`.
   - Embarking costs `JOURNEY_FOOD_COST` (5 food) from `resources` and `believed`.
   - Duration: `1` beat for a neighbouring clan or an adjacent place (`getNeighbors(settlement.placeId)`), `2` beats for a farther place.
   - The chief may also dispatch `returnHome` while away to cut a journey short and return immediately.

2. **Destination truth revelation:**
   - Embarking reveals exact ground truth at the destination immediately:
     - For a place: `revealPlace(state, placeId, undefined, rng, true)` stamps `seenTurn` and exact traits, exposing any prior scout lie.
     - For a clan: marks the clan as met if needed, updates `state.clans.believed[clanId]` with exact `placeId`, `size`, `mood`, and `memories` (`reporterId: undefined`), and reveals the place where the clan camps.

3. **The scribe channel (`ScribeBias`, delayed and biased home sight):**
   - While `state.journey` is active, the chief is away from home, so `observe(state)` does **not** return direct ground-truth bands of home. Instead it returns `state.journey.scribeReport.observed`.
   - Scribe bias (`'flattering' | 'alarmist' | 'loyal'`) is determined from the regent's traits/quirks:
     - Low-honesty or ambitious/power-seeking regents (`honesty < 50` or `motivator === 'power'`) produce `'flattering'` scribe reports that shift food, cohesion, fields, herds, and stores bands upward (`+1` or `+2`), masking shortages and unrest.
     - Cautious or disgruntled regents (`quirks.includes('cautious')` or `favor < 0`) produce `'alarmist'` scribe reports that shift food, cohesion, warriors, and stores bands downward (`-1`).
     - Honest, loyal regents produce `'loyal'` reports that do not distort bands, only carrying the 1-beat delay.
   - At the end of each beat while away (`endSeason`), a pre-beat snapshot of home is captured before `upkeep`, `threats`, and `advanceSettlement` run; the scribe report delivered for the next beat is built from that delayed snapshot filtered through the scribe's bias (`asOfTurn` is 1 beat behind the new turn).

4. **Regent actions and ambition/coup risk:**
   - On the departure beat (`startedTurn === state.turn`), `beatsLeft` does not decrement so the chief spends at least one full turn away seeing delayed scribe reports; on subsequent beats `beatsLeft` ticks down and the chief returns automatically when `beatsLeft` reaches `0`.
   - Each beat away, the regent rules at home:
     - If Sowing beat fields were left unset, the regent sows a default share of fields.
     - The regent gains power (`+5`) and ambition (`+2`), and acts according to their nature: dishonest/greedy/power-motivated regents may skim stores/food or build personal standing; loyal/honest regents steady cohesion. Actions are recorded in `state.journey.regentActions`.
     - **Coup / usurpation risk:** Regents with high ambition (`>= 55`), low loyalty (`< 55`), or existing `plotting > 0` escalate `plotting` while holding the seat. If `plotting >= 2` or a deterministic regent-ambition roll succeeds, `startCrisis(state, rng, regent, living(state))` fires and the chief is forced home (`state.journey = undefined`) to face the coup crisis.

5. **Save compatibility:**
   - `GameState.journey` is optional and absent in `'tribal'` and idle `'chiefdom'` saves. `SAVE_VERSION` stays `3`; `saveSchema.ts` validates `journey` so `upgradeSave()` preserves active journeys.

## Why

- Separating `observe()` when away via `state.journey.scribeReport.observed` keeps the UI and bots reading one observation API without leaking home ground truth while the chief is absent.
- Using `startedTurn` so the departure beat does not decrement `beatsLeft` matches `migration.ts` and guarantees the player experiences at least one turn away with delayed scribe reports and regent actions before returning.
- Routing regent usurpation through existing `startCrisis()` reuses the coup crisis mechanics and hindsight trail cleanly.

## By

Antigravity (build agent, #551), within DESIGN 7.9 and D-019.
