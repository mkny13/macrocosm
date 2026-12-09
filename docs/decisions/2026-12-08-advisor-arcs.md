# Advisor arcs: motives change at the winter census (part of #378, issue #380)

## Decision
- Arcs are checked once a year, at the winter census, after the count and before memory decay.
- Each living advisor changes motive at most once per census: the first matching arc in `src/content/arcs.ts` wins (table order, no RNG).
- An arc is data: `from`/`to` motivator, a memory condition (kinds plus minimum total weight), optional burnout/fatigue and favor bounds, and a hint with `{name}`.
- The new motivator stays hidden (it is not in `perceived`). The player sees only a plain-words hint in the log, in the dramatic voice of WRITING.md, never naming the motive or a number.
- No save-version bump: arcs read existing `memories`, `fatigue`/`burnout`, `favor` and `motivator`.

## Why
DESIGN §6 promises advisors have arcs. Motivator already drives temptation, standing orders and plots, so changing it changes behaviour with no new engine branches.

## By
Mahler build agent, 2026-12-08.

## Fixture and test changes
New `tests/engine/arcs.test.ts`. No existing test or balance band changed.
