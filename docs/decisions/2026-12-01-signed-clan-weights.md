# Signed clan weights land through the engine; golden replay fixture regenerated (issue #264)

**Decision:**
1. `applyClanEffect` no longer discards negative clan weights: only a missing effect, an
   unknown clan, or `weight === 0` is "nothing lands". Negative and positive weights both
   reach `recordClanMemory`.
2. `recordClanMemory` clamps weight to `[-20, 20]` (was `[1, 20]`), so
   `feeling += MEMORY_FEELING[kind] * weight` keeps its sign (an insult of -10 moves
   feeling +10; a diverted gift of -5 moves feeling -5).
3. The golden replay fixture `tests/engine/__fixtures__/golden-hashes.json` was regenerated
   because the fix changes the deterministic trajectory of `favouriteBot:3` (a diverted gift
   now lands from turn 32 on). This is the "PR that intends to change gameplay or simulation
   mechanics" case that `tests/engine/golden.test.ts` calls out.

**Why:** The `Effects.clan` contract and `z.number().int()` schema permit negative weights,
and content ships them on divert outcomes, but the engine silently dropped them, so a parley
settled as though nothing happened. Issue #264.

**Balance:** `tests/engine/simulation.test.ts` bands are unchanged; the golden fixture is the
only replay artifact that moved.

**By:** Mahler fix agent (2026-12-01), issue #264.