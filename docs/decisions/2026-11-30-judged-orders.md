# Judged orders and matters as situations (issue #153, part of #151; the "D-046" the plan named, the number was taken by the layout entry)

**Decision:** Refines D-044. The chief may give an advisor an order in their own words (also one the advisor argued against), or settle a matter "their own way" with no option. At season end, a separate model call (`src/llm/judge.ts`) judges each pending free order and the page dispatches the verdicts as `judged` actions through `reduce`, then ends the season. The judge sees true traits, the objection and a fortune roll drawn on the page (never in the engine). The engine stays the authority on limits:
1. `JUDGED_CAP` bounds every number one verdict can move (food 20, people 4, fighters 3, cohesion 8, knowledge 4, rival 4, advisor loyalty/favor/power 10). Values are truncated to integers; non-numbers count as 0. True effects change the world, reported effects change belief only, and the advisor's report is logged (`judged: true`).
2. At most `JUDGED_PER_SEASON = 3` free verdicts per season. A verdict that settles a matter (`matterId`) closes that matter (and withdraws any option order on it), is one per matter, sits outside the 3-a-season cap, and may reach as far as that matter's own options do (`matterLimits`). Matters driven by engine machinery (route, scout, appointment: `settledOnlyByOptions`) refuse it. A dead advisor refuses it.
3. `cancelOrder` now refuses (returns the same state) when the matter has no order.
4. Bots never use `judged`, so balance bands hold. A save with judged actions replays from state, not from the seed. The browser keeps unjudged free orders in `macrocosm.freeorders.<seed>`. Optional log flags `judged` and `matter` leave `SAVE_VERSION` at 3.

**Why:** Mike's answer on #151: the judge may choose outcomes, only within the engine's caps. This keeps the rails (D-044) while letting orders no content offered have consequences.

**Alternatives:** Letting the model name effects uncapped (rejected: breaks the engine as authority); judging inside the engine (rejected: needs a model, breaks purity).

**By:** Mike (owner answer on #151), Claude. Ventures and the chronicle are out of scope here.

**Amendment (2026-12-09, issue #415):** Superseded in part by `docs/decisions/2026-12-09-research-answers.md` (Q1): instead of the page drawing `Math.random` and letting the judge pick the outcome, the judge rates plausibility (`PLAUSIBILITY`) and writes all three branches (`success`, `partial`, `failure`), and the engine's deterministic `judgedRoll(state, orderId)` + `tierFor(rating, roll)` picks the tier (with at most a ±1 step `fated` bend).
