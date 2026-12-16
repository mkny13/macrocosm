# Correctness Scan 1/4: Engine Turn Loop, Dice, and Seasons

Part of #405 (via #427). Close reading of all 10 core engine modules in scope, with the confirmed defect proved by an `it.fails` test in `tests/engine/correctness-scan-core.test.ts` and filed as a `type:bug` issue. No files under `src/` were modified.

Open issues checked before filing (`gh issue list -R mkny13/macrocosm --state open --limit 200`), plus known #387, #388, #389, #406, #407, #408: none matched the defect below.

## Scope Summary

| File | Verdict | Note |
|---|---|---|
| `src/engine/game.ts` | clean | `reduce` validates intents, shares append-only histories safely, and blocks non-crisis actions during crises/succession |
| `src/engine/season.ts` | clean | `endSeason` pipeline order, upkeep integer math, winter census sync/exposure, and terminal halt hold |
| `src/engine/resolve.ts` | clean | Delegation odds clamping, 1-option `understand = 100` guard, talent reveal, and lying/diversion reporting hold |
| `src/engine/rng.ts` | clean | `Rng` range bounds, `chance` clamping, empty `pick` guard, and zero/empty `weighted` handling hold |
| `src/engine/lifecycle.ts` | clean | `removeCharacter`, `reassignDeadBackers`, `createAppointmentPending`, and `appointCandidate` maintain backer/office integrity |
| `src/engine/crisis.ts` | clean | `startCrisis`, `fightOdds`, `bargain`, and `answerCrisis` handle plotter/turned/loyal state cleanly |
| `src/engine/judged.ts` | defect #514 | `settledOnlyByOptions` omits `b.joinRequest`, allowing `applyJudged` to drop `clan-join-request` without accepting or refusing |
| `src/engine/observation.ts` | clean | `observe()` and `bandOf()` are pure, monotonic, and handle zero/out-of-range values cleanly |
| `src/engine/court.ts` | clean | Fatigue/burnout, strain breaking points, memory decay, plotting, whispers, and coup checks hold |
| `src/engine/characters.ts` | clean | `makeCharacter`, `createCharacter`, `generateCandidates`, and `effectiveCompetence` penalties/clamping hold |

## Confirmed Defects

### #514 — `settledOnlyByOptions` allows settling `clan-join-request` via own-way judged order, dropping join/refuse
- **Location:** `src/engine/judged.ts:69-71, 169-175`
- **Repro:** Create a game with a pending `clan-join-request` matter (`briefingId: 'clan-join-request'`, `joinRequest: { clanId }`) and call `settledOnlyByOptions(getBriefing('clan-join-request'))` or `reduce(state, { type: 'judged', characterId, matterId: p.instanceId, outcome: 'success', report: '...' })`.
- **Expected vs Actual:** Expected `settledOnlyByOptions` to return `true` (because `clan-join-request` drives engine join/refuse machinery via `handleJoinRequest` in `src/engine/season.ts:141-149`) and `applyJudged` to refuse settling it via `matterId` (returning `prev` unchanged). Actual: `settledOnlyByOptions` checks only `b.routeOptions || b.scoutOptions || b.appointment` (omitting `b.joinRequest`), returning `false`, and `applyJudged` removes the pending item from `state.pending` without calling `acceptJoin` or `refuseJoin`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/514
- **Test:** `settledOnlyByOptions and applyJudged should refuse settling a clan-join-request matter via own-way judged order (#514)`
