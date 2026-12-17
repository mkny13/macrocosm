# War by objective, commander and leash (part of #377, issue #392)

Date: 2026-12-09. Implements the M3 roadmap line "War by objective, commander and leash; in this era the chief can lead in person" (D-018, D-027, DESIGN.md §7.7 and "The leash is not a dial").

## Decision

- **Hidden rein.** `Character.rein?: number`, 0-100. Low is tight: the advisor waits for exact orders. High is loose: the advisor improvises. It is hidden truth like `traits`, never rendered, never set by the player. Absent reads as 50, so old saves load and `SAVE_VERSION` stays 3 (`saveSchema.ts` makes it optional).
- **Inferred, not set.** `nudgeRein(c, signal)` in `characters.ts` moves it by whole steps: praise +6, reward +4, rebuke -8, overrule -5, clamped to 0-100. Quirks scale the step (`proud` takes more rope from praise and reward and less from a rebuke; `cautious` is the reverse). No Rng is used.
- **Wired now:** the `praise`, `reward` and `rebuke` treatments in `game.ts`. **Overrule:** the engine has no hook today where an advisor's recommendation is overridden, so the `overrule` signal is exported for child 2 (the war set piece) to call.
- **Replay hash.** `hashState` blanks `rein`, because nothing reads it yet and the golden fixture must not move. The war child that makes `rein` change outcomes must drop that line and regenerate the fixture with a stated reason.
- **The war action.** `wageWar { clanId, objective: 'raid' | 'grounds' | 'break', commanderId | 'chief' }` opens a war set piece (child 2). Objectives: `raid` takes food and spoils, `grounds` takes the clan's hunting ground, `break` ends the clan as a threat.
- **Posture calls.** Under fog the chief calls `hold`, `feint` or `strike`. The commander may deviate from the call; the odds of deviation are set by `rein` (loose = more often, and for better or worse by their competence and honesty).
- **Commander or chief.** A commander is an advisor. The chief can lead in person, reusing the set piece's "lead personally" role: no deviation, but the chief carries the risk.
- **Outcomes** land only in shared currencies: clan feeling, size and memory; `rivalStrength`; warriors; food; cohesion; commander power and favor. A victorious commander gains power.
- **Children.** 1 this file plus `rein`; 2 the war set piece; 3 UI; 4 bots and balance.

## Balance and bots (#396)

`sensibleBot` wages war (`break`) against a raider when its believed warriors are within 4 of `rivalStrength` (with the War Leader commanding, or the chief when no healthy War Leader exists), occasionally raids (`raid`) a hostile met clan when believed food is under 40, answers the `war-party` set piece, and praises victorious or rebukes defeated commanders who deviated last season. `randomBot` tries legal `wageWar` actions at 15% per season.

Measured over 500-game 80-season simulations (`npm run simulate`):
- **Sensible (`npm run simulate -- 500 sensible`):** gathering 55.2%, coups 4.4%, collapses 3.4%, wars 31.2%, avgTurns 77.7; loss hazards (39 losses): raids 28.2%, starvation/drought 12.8%, scattering 2.6%, coups 56.4%.
- **Random (`npm run simulate -- 500 random`):** gathering 19.0%, coups 17.2%, collapses 17.6%, wars 87.2%, avgTurns 68.4; loss hazards (174 losses): raids 21.3%, starvation/drought 9.2%, scattering 20.1%, coups 49.4%.

All existing balance bands in `tests/engine/simulation.test.ts` (sensible gathering 20–70%, random gathering < sensible − 10%, coups 2–40%) held unchanged, and a 10% minimum war-share assertion was added for `sensibleBot`. `tests/engine/__fixtures__/golden-hashes.json` was regenerated because `sensibleBot` and `randomBot` now dispatch `wageWar` and react to war deviations.

## Why

The player rules through advisors who may misread them. How tightly the chief holds a commander should be felt in outcomes, not set in a menu.

## By

Mike (D-018, D-027), Mahler build agent (#392).
