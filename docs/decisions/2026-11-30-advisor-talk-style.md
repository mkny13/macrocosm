# Advisors talk shorter and plainer (issue #165)

**Decision:** In `src/llm`, each advisor gets a fixed talkativeness (terse, plain, expansive) next to their manner; default length follows it and stretches when the question truly needs it. Habits are rationed in code: `voiceOf` leaves the tic out unless `habitAllowed` says so, which is about one turn in five, decided by a hash of seed, advisor and how many lines of theirs are in the transcript (no `Math.random`). Each manner carries an inspiration note and one or two short example exchanges, put in the brief. A per-advisor avoid list (habit phrases used, word pairs repeated across their last four lines) is computed from the transcript. The brief adds: addressed advisor answers first with at most one cut-in, unaddressed questions get one or two voices, direct questions get direct answers first, and advisors say only what the brief tells them (unsure is fine). "Poetic" is capped at one image per speech; "slow to come to the point" became "comes to the point after one saying".

**Why:** Playtest 2026-11-28: advisors averaged 54-69 words against the chief's 15, catchphrases in most lines, a probing advisor dodged four direct questions, stacked river and heron images. Few-shot examples help far more than rules in the Deflanderization paper (arXiv:2510.13586).

**Alternatives:** Matching the chief's length (rejected by Mike, 2026-11-29: variety is good); a prose-only "use habits rarely" rule (already ignored by the model).

**By:** Mike (issue #165, owner comments 2026-11-29). No engine, state or save changes.
