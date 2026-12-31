# Review guide

For any reviewer: Claude `/code-review`, a reviewer agent, Mahler's verify pass.
Report correctness and rule violations only. Skip style, naming and formatting (Biome and tsc cover them).
Pre-existing problems go in a separate "pre-existing" list, not the verdict.

## Review against the issue
- Read the issue's "Done when". Check each item is implemented and has a test that fails without the change.
- Flag requirements that were quietly dropped or reinterpreted, and work outside the issue's scope.

## Engine purity
- `src/engine`, `src/content`, `src/sim` must not use `Math.random`, `Date`, `performance`, DOM, React, `fetch` or storage. Randomness comes only from `Rng` (`src/engine/rng.ts`, state in `GameState.rng`).
- Integers only: flag floats, unrounded division, or `Math.round` on state values.
- Flag any weakening of `tests/purity.test.ts` (new allowlist entries, narrowed globs).
- Flag iteration over unordered data that could change the outcome (determinism and `tests/engine/golden.test.ts`).

## Hidden truth
- The player sees `believed`, `perceived` and `observed` only, never `resources` truth or `traits` (`src/engine/types.ts`). `observed` comes only from the engine's `observe()` and holds bands, never exact numbers; UI code must not band truth itself (docs/decisions/2026-12-01-eyes-and-growth.md).
- Check `src/ui`, `src/llm` and anything that builds text from state: no read of truth fields, and no wording that reveals them indirectly (exact numbers, a lie shown as fact).
- Exact truth may appear only on the game-over screen, via the winter census, and via an inspection the chief chose (going to look).
- Advisor reports must come from believed or perceived data, and a lying advisor must stay able to lie.

## State changes
- Every change goes through `reduce(state, action)` in `src/engine/game.ts`. It returns a new state; an invalid action returns the input unchanged.
- Flag mutation of `state` or its children, and UI code that writes state directly (`src/ui/store.ts` dispatches only).
- Saves: a change to the state shape needs a migration (`src/engine/save.ts`, `saveSchema.ts`) and a bumped save version.

## Tests
- Never edit an existing test to make it pass. Flag changed expected values, deleted or loosened assertions, new `.skip`/`.only`/`xit`, widened tolerances, new lint suppressions.
- A test edit is acceptable only if the PR body says why. A new test that passes before the fix proves nothing.
- Golden and fixture files (`tests/**/__fixtures__`) changing needs an explained reason.

## Balance
- `tests/engine/simulation.test.ts` asserts bot win and coup rates. If a change moves them, the change must fix it or update the band with a dated file in `docs/decisions/` saying why.
- Flag band edits with no decision file.

## Content
- Content is data in `src/content/*.ts`, validated by zod in `src/content/schema.ts`. Prefer data to new `if` branches in the engine.
- Flag content that skips the schema, duplicate ids, and text that ignores `docs/WRITING.md` (dramatic tone, no truth leaks).

## LLM layer
- LLM advisors phrase, they never decide (`docs/DESIGN.md`, "Natural language"). Flag any model output that changes state, picks an outcome, or is parsed into an action without engine validation.
- `src/llm` code must keep working with no provider. The engine gives the model a private brief with hidden truth so it can voice an advisor (D-044); flag anything that lets the player see that brief.

## Architecture
- Architecture-level choices need a dated file in `docs/decisions/` before the code.

## Skip
- Style, naming, formatting, import order, comment wording.
- Docs-only wording, unless it contradicts a rule above.
