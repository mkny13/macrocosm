# A successful coup is a crisis you play out (D-017, #259)

Date: 2026-12-01. Status: decided by the builder under D-017 (Mike's design interview).

## Decision

When a plotter's attack beats the court's defence, the game no longer ends. `court.ts` pushes a
pending matter with briefing id `coup-crisis` and the reign continues until the chief answers:
**fight, bargain or flee** (`answerCrisis`). No path in `court.ts` sets `lost` on a coup.
Time cannot advance (`endSeason`, orders, treatments, appointments) while the crisis stands.

The pending carries `crisis: { plotterId, plotIds, loyalIds, turnedId? }`, all fixed from true
state when the coup breaks. The UI shows only believed values; the betrayal reveal comes through
the log after the choice.

## The reveal (`turnedId`)

One advisor the chief trusted (perceived loyalty >= 50 or favour >= 20) who is truly not on the
chief's side: weight `plotting * 8 + (100 - true loyalty)` among trusted advisors who are either
plotting or have true loyalty < 50. Chosen with `Rng.weighted`. If they were not already a backer
they join the plotter's side for the odds. A `coup` log line names who betrayed whom.

## Odds (integers only)

- Fight: `ours = 20 + floor(cohesion/4) + floor(warriors/5) + sum over loyal (floor(power/2) + floor(loyalty/10))`;
  `theirs = plotter.power + sum over backers floor(power/2) + (warleader ? 10 : 0)`.
  Win if `ours + rng.int(0,20) > theirs + rng.int(0,20)`. Loyal = plotting 0 and loyalty >= 50 and
  not turned. Backers = other plotting advisors plus the turned one.
  Win: the plotter is removed (`removeCharacter ... 'coup'`), loyal advisors gain favour and loyalty,
  the turned advisor is shaken (favour down, fear up), cohesion drops by 8 (bloodshed).
  Loss: the reign ends, reason "... You fought for your seat and lost it. The coup is theirs."
- Bargain: the plotter's motivator sets the price (power/glory: standing, +10 more power; wealth:
  10 food from stores; others: a promise). Accept: chief keeps the seat, plotter power +10 (plus
  the price), plotting resets to 0, a `promised` debt memory is written on the plotter so the promise
  is remembered (#40). Refusal chance = `clamp(ambition/2 + 20 if proud + 15 if greedy + 10 if motivator is power or glory, 5, 85)`.
  **A refusal becomes the fight at worse odds** (theirs +10), rather than ending the reign:
  the chief tried to buy a man who wanted the seat itself and is still alive to defend it.
- Flee: the reign ends with a distinct "fled" ending. Succession (later M3) will change it.

Loss reasons contain "coup" (never "seized power") so `classifyLoss` still classifies them `coup`.

## Why

The old instant defeat was the sharpest hidden-truth moment and the player never got to play it. A
scene with three different tools (strength, a price, escape) lets earlier choices about who was
trusted pay off, and the loyal-versus-backer split is exactly what the hidden loyalty game builds.

## Alternatives rejected

- Refusal ends the reign: too harsh for a choice the chief made in good faith; a worse fight keeps
  agency and keeps bargain strictly different from flee.
- Deciding the turned advisor at answer time: storing it keeps the scene deterministic and lets later
  UI/trail work (#258) read it.

## Balance

Bands in `tests/engine/simulation.test.ts` are kept; the coup counter now uses `classifyLoss`.
See the numbers recorded in the PR.
