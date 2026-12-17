# The settled era: state shape and the half-year calendar

**Decision:** The settled era (M4, DESIGN.md 7.15) is a real game state, not a new save version.
- `GameState.era` becomes `'chiefdom'` and a new optional `GameState.settlement?: { sinceTurn: number; placeId: string }` records when and where the band settled. It is absent in `'tribal'`, so old saves load unchanged (save version stays 3).
- `turn` keeps counting across the change. In `'chiefdom'` one turn is a **half-year beat**: `BEATS = ['Sowing', 'Harvest']`, two beats a year (docs/decisions/2026-11-30-settling-answers.md, point 2). Clocks, threads, ventures and every other turn counter count beats.
- Because one turn no longer always means one season, the calendar is read from the state, not the turn alone: `beatName(state)`, `yearOfState(state)` and `isHarvestBeat(state)` in `src/engine/log.ts` take `{ era, turn, settlement }`. In `'tribal'` they equal `SEASONS[seasonOf(turn)]`, `yearOf(turn)` and `seasonOf(turn) === 3`; `seasonOf` and `yearOf` stay as they are for the tribal game.
- Settled beats count from `settlement.sinceTurn`: the beat is `(turn - sinceTurn) % 2` (Sowing first), and the year is the year of settling (the next year if the band settled after spring) plus one for every two beats.
- The year-end work that ran in winter (the census, the chief's ageing, advisor memory decay) runs at the end of the Harvest beat in `'chiefdom'`.
- Production in `'chiefdom'` uses a placeholder two-beat table until fields and herds land (#403).
- A **"Begin at the settling"** start (`newGame(seed, { start: 'settling' })`) builds a deterministic settled state: four years on the clock (turn 16, a Sowing), settled where the band stands, all four tribal offices filled, nothing on the road (point 4).

**Why:** Mike chose half-year beats for the settled era; storing the settlement instead of rewriting `turn` keeps every existing turn counter (threads, ventures, memories, reigns) valid across the change and keeps the tribal game and its golden fixture byte-identical.

**Alternatives:** reset `turn` to 0 on settling (breaks every stored turn reference); store the beat as its own counter (two clocks to keep in step); a new save version (no need: the field is optional).

**By:** Claude (build agent, #399), within Mike's settling answers.
