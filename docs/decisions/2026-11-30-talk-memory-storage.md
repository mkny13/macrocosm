# Talk memory: where it lives and when it is written (issue #205, asked for by #173)

**Decision:**
1. `GameState.talkMemory?: TalkSeasonSummary[]` holds, per advisor, up to four seasons of ~60-word summaries of what the chief and that advisor said, plus one rolled-up "history" entry of everything older (capped at 500 characters). It travels with the save (`saveSchema.ts` accepts it; `SAVE_VERSION` unchanged).
2. It is written only by `withTalkMemory` (through `rememberTalks` in `src/llm/talkMemory.ts`), never by `reduce`. `hashState` leaves it out, so golden runs, replays, bot simulations and balance bands never see it. The engine never reads it; only the talk brief, the judge and the `recall` tool do.
3. When: at the start of each new season the UI store reads that game's stored transcripts (localStorage, per advisor and council), finds every advisor who spoke in the season just ended, and summarizes their talk: the model with `SUMMARIZER_PROMPT` when there is one, the offline extract otherwise or on failure. It runs in the background, so ending a season never waits on it. If the page closes first, it catches up on the next load for the season just ended (not for older ones). Starting a new game clears that seed's old transcripts, so a reused seed never inherits talk. A season already remembered is never summarized again.
4. Recall: the `recall` tool is offered to every talk (one advisor or a council) and to the season-end judge when the page can run tools. It answers from the memory graph (characters, places, standing customs, chronicle, talk memory). Each talk exchange returns its recall uses (what was asked, lookup time, found or not) on `TalkResult.recalls`. There is no persistent playtest talk log in the game today, so nothing stores them yet; a future log can read them there.

**Why:** Talk transcripts stay out of `GameState` (D-044), and sending whole past seasons to the model is slow and costly. Compressed per-advisor memory keeps briefs short (hard cap 2,400 characters) while advisors still remember promises and quarrels. Keeping it out of `reduce` and the hash means the deterministic engine and its tests are untouched by an optional, non-deterministic layer.

**Alternatives:** A `remember-season` engine action (rejected: would put model text into replay hashes and the deterministic contract); storing transcripts in the save (rejected: large, and D-044 keeps them out); summarizing before the season turns, blocking the season end (rejected: adds a model call to every season end).

**By:** Mike (memory design approved 2026-11-29, #173), Claude.
