# Open threads with clocks, engine half (issue #178, part of #170)

**Decision:**
1. `GameState.threads?: Thread[]`: a lead the chief opened (`title`, `stakes`, `about` advisor ids, `opened`, a clock `{ filled, size }`, `status` open/fired/resolved/faded, a stored `penalty`, `escalations`). Absent until the first thread, so hashes, golden runs and bot runs are unchanged. Bots never open threads.
2. **Limit grows with complexity:** `openThreadLimit = 3 + floor(max(0, living council - 4) / 2)` (3 at 4 seats, 4 at 6, 5 at 8). Later it can also grow with polity stage; it is one function.
3. **Clocks:** size 4-6 (clamped, not refused). At each season's end every open thread moves one step with 60% chance, drawn from the engine `Rng`, and only when threads exist. `tickThread` lets verdicts move a clock by at most ±2. The chief sees only `threadCloseness` in words: quiet (< 1/3), stirring (< 2/3), close.
4. **Firing:** when the next season starts, a full clock turns the thread `fired` and adds a pending with `briefingId: 'thread'` and `threadId`. It has no options: it is settled only the chief's own way (the #153 judged-matter path, under the usual `JUDGED_CAP`), which resolves the thread. The `order` action refuses thread matters, and season resolution skips them.
5. **Ignoring bites:** a thread matter still unsettled at the next season's end applies its stored penalty (capped by `JUDGED_CAP`, to the first living `about` advisor's numbers too), in plain sight (believed resources fall as well), then resolves. The default penalty, when the opener names none, is cohesion -3 and food -5.
6. **Answered or ignored, it may still grow worse:** answering or ignoring a come-back matter resolves the thread and stamps `ended`. That season (answered) or the next (ignored at season's end) `endThread` may still escalate it, so a bad outcome can make it worse; it cannot be ended twice. With no living `about` advisor, the penalty still moves resources and the rival.
7. **Escalation:** `endThread` with `{ escalate: { stakes, size } }` re-opens the same thread with a fresh clock, new stakes, `escalations + 1` and the penalty ×3/2, still capped. It does not count against the limit. `resolved` and `faded` end it.
8. The newest 24 threads are kept; open and fired ones are never dropped.
9. Save contract: `threads`, `Pending.threadId` and `Pending.threadText` are optional; `SAVE_VERSION` stays 3, no migration.

**Why:** Mike (on #170): leads should come back, "start small and grow with advisors and societal complexity", and ignoring them "should bite".

**Alternatives:** Refusing out-of-range sizes (clamping is kinder to model output); a content briefing for thread matters (rejected: thread matters have no fixed options and their text is written per thread in #179).

**By:** Mike (answers on #170), Claude.
