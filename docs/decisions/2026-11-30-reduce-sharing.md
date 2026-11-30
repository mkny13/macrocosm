# reduce() shares history with the previous state instead of deep-cloning it (issue #175)

**Decision:** `reduce()` no longer starts with `structuredClone(prev)`. It builds a working copy (`workingCopy()` in `src/engine/game.ts`):

1. `log` and `resolutions` (about 92% of the state's JSON at season 80) are shared, not deep-copied. The `log` array is copied shallowly (its entries are shared with `prev`). Each resolution is copied one level deep (`{ ...r }`), because the census and scouting set `exposed` on old resolutions; their nested `trueEffects` / `reportedEffects` stay shared.
2. Everything else is deep-copied with `cloneData()`, a plain recursive copy of JSON data, which is several times faster than `structuredClone` on small trees.
3. Key order is preserved, so `hashState()` and the golden hashes do not move.
4. The action body moved to `applyAction(state, rng, action): boolean`; `false` means invalid and `reduce` returns the very same `prev`.

**The rule this adds for engine code:** never edit a log entry after it is pushed, and never edit a nested object inside an old resolution (top-level fields such as `exposed` are fine). Edit by replacing the entry if that is ever needed. Some new resolutions point straight at content objects (a standing directive's effects, a briefing's effects when not scaled), so such an edit would corrupt game content for every later game in the session, not just one state. `tests/engine/reduce-sharing.test.ts` deep-freezes every `prev` across seeded sensible, random and favourite bot games (plus judged, record, setMatterText and cancelOrder actions), so a write through to shared history throws and fails CI.

**Measured** (`npx vitest run tests/engine/simulation.test.ts -t "standing orders" --reporter=verbose`, median of 3, 4-core cloud container): 10.3 s before, 1.7 s after (about 6x). The whole simulation file went from about 79 s to about 14 s. Its 30 s timeout is removed.

**Why:** A profile of 50 seeded 80-season games showed 92% of the time in `structuredClone`, and the cost grows every season as the log and resolutions grow.

**Alternatives:**
- **Immer `produce()`** (the plan in #175). Built and measured first: 10.1 s to 7.5 s, only 1.3x. Engine helpers read the long `log` and `resolutions` arrays through draft proxies on every action (`lastSettledOf`, `living`, `eligible`), and every element read creates a proxy. It would also add a dependency. Rejected for missing the 3x bar.
- **Plain fast deep copy of everything** (`cloneData(prev)`, no sharing): 2.7x, no new rule for engine code. Rejected as just short of the bar and still growing with the log; it is the fallback if sharing ever causes trouble.
- **Hand-written copy-on-write at every write site:** most sharing, but every helper would need auditing. Rejected as too risky for the gain.

**By:** Claude (issue #175; Mike asked for it to be built directly).
