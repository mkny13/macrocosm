# The chief ages and dies; the band acclaims a successor (#395, part of #376)

Date: 2026-12-09. Status: decided by the planner under D-013, D-021 and DESIGN.md 7.3.

## Decision

The chief is the player, so there is no `Character` record. `GameState.chief` holds `{ age, health, reignStart, injuredAt? }`
(health 0-100 is truth and never shown exactly) and `GameState.reigns` lists every reign (`name`, `from`, `to?`, `cause?`).
`DeathCause = 'age' | 'illness' | 'wounds'`; the knife stays the coup's.

- New game: age `int(28,38)`, health `int(70,90)`. Old saves: age 34, health 75, one reign from turn 0, no rng draw (`save.ts` `migrateChief`).
- Winter census beat (once a year): age +1. After age 40, health drops by `int(0,3) + floor((age-40)/5)`.
- Every season: health +1 if below 60 and food above zero. A set-piece wound (`chiefInjured`) costs 20 health and stamps `injuredAt`.
- Death roll, at season end after the coup check, one `rng.int(0,999)` draw a season (drawn even when no death is possible, so the stream is stable):
  chance per mille = `max(0, age-45)*2 + max(0, 40-health)*3`. Skipped while a coup crisis stands.
  Cause: `wounds` if injured within 4 turns, else `age` if age >= 55, else `illness`.
- Death logs, closes the reign and pushes a pending `succession` (`src/engine/succession.ts`, lines in `src/content/succession.ts`) with
  2-3 candidates, each a new name promoted by a distinct living advisor (top by true power). With fewer than 2 advisors the elders put
  forward the rest (no backer). Everything is frozen from true state at death.
- While `succession` stands only `answerSuccession` and read-only actions are allowed (like `CRISIS_OK`); it is kept out of the briefing draw.
- `answerSuccession { instanceId, speakFor: number | null }`: the household speaks for one candidate or stands aside. The band acclaims by
  `Rng.weighted` with weight `10 + backer true power + (speakFor === i ? 25 : 0)`. You continue as that candidate: new `leaderName`,
  `chief` (age `int(20,32)`, health `int(80,95)`), new reign. `status` stays `playing`.
- Bots: sensible speaks for the candidate whose backer has the highest perceived loyalty (believed values only); random picks uniformly, including standing aside.

## Own random stream

Aging, the death roll and the acclamation draw from `chiefRng(seed, turn, salt)`, not `state.rng`, as the voices do, so the main stream and every existing seed-dependent test are untouched. The golden hashes changed only because the state now carries `chief` and `reigns`.

## Measured death rate

`npm run simulate -- 500 sensible` (80-season runs): the chief dies in **16.8%** of runs (target 10-35%); no run saw a second death.
Bands in `tests/engine/simulation.test.ts` are unchanged.

## Not here

Loyalty not carrying over to the successor and rival backers (#397), UI (#398), heirs (later eras, D-021).
