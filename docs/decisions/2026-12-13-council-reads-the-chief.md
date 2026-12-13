# The council reads the chief: hidden habit counters (issue #413)

## Decision
- Add optional `GameState.habits?: { heeded: number; overruled: number; messengersPunished: number; initiativePraised: number }` (integers, defaulting to 0 when absent; optional in `saveSchema.ts`, no save-version bump).
- **How habits move:**
  - At season end when a chief's order resolves on a matter carrying second opinions (`honest` or `undercut`; `agenda` pushes do not count): if the chief's order matches any such opinion's option, `heeded += 1`; if every such opinion backed another option, `overruled += 1`.
  - On `rebuke`: if the rebuked advisor reported a bad outcome (`outcome !== 'success'`) honestly (`!lied`) in this season's or last season's resolutions (`turn >= state.turn - 1`), `messengersPunished += 1`.
  - On `praise`: if the praised advisor succeeded (`outcome === 'success'`) in this season's or last season's resolutions while diverting or acting outside their office, `initiativePraised += 1`.
  - At each winter census, every counter decays by a quarter (floored: `Math.floor((n * 3) / 4)`) so habits can be unlearned.
- **`candor(state)`:** an integer in `-30..+30`, computed as `clamp(3 * heeded + 4 * initiativePraised - 3 * overruled - 5 * messengersPunished, -30, 30)`.
- **Effects:**
  1. In `src/engine/opinions.ts`, `honest` and `undercut` second-opinion chances scale by `candor(state)` (`clamp(CHANCE[kind] + candor(state), 5, 95)`), using the existing private `Rng`. `agenda` opinions remain unchanged.
  2. In `src/llm/audience.ts` `buildBrief`, when a habit is strong (`candor` and dominant counter), add one plain-words line on how the council reads the chief, instructing the model to let it show in what advisors say and leave unsaid, never to name it.
- **Non-verbal clues only (Mike's Q6 answer, 2026-12-09):** `state.habits` is never shown as a fact or number and never read directly in `src/ui`. Instead, content data (`src/content/habits.ts`) provides:
  - Dossier demeanour lines when candor is low or high (`dossierOf` returns `demeanor` for living advisors).
  - At most one sentence per season in the season summary of what the chief sees at the fire when a habit is strong (`fireClue(state)`).
- Excluded from `hashState` (alongside `rein` and `pending.opinions`) so `golden.test.ts` and balance bands are untouched.

## Why
Single-act reactions (praise, rebuke) do not capture the leadership climate a chief builds over seasons. Psychological safety (Edmondson) and mission command trust determine whether advisors speak up with hard truths or become yes-men.

## By
Mahler build agent, 2026-12-13.

## Fixture and test changes
New `tests/engine/habits.test.ts`. `tests/engine/golden.test.ts` and `tests/engine/simulation.test.ts` remain unedited.
