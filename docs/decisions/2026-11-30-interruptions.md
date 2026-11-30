# Mid-season interruptions, slice 1 (issue #172)

**Decision:**
1. **Source is always a thread.** An interruption comes only from an open thread that is stirring or close and not yet full: the oldest close one, else the oldest stirring one. With no such thread, none is planned and the Rng is not touched. Composed factors are not a source in this slice: a factor already lives inside a matter the chief can see, so an interruption from it would repeat that matter. Threads with clocks are the thing that is "coming", so they are what can arrive early.
2. **Rate:** planned at a season's start (after threads fire) with `INTERRUPTION_PCT = 35`, drawn from the engine `Rng`, never within `INTERRUPTION_MIN_GAP = 3` seasons of the last one that broke in. In practice that is roughly one every five to ten seasons in a game that keeps threads open.
3. **Mid-season, not at the start:** the plan waits in `GameState.interruption`. It breaks in (`interrupt` action) after the chief's first talk exchange of the season, or with the first order on a matter, whichever comes first. A plan that never broke in is forgotten at the season's end and does not count toward the gap.
4. **What breaking in does:** the thread's clock fills and it comes back now, as a thread matter marked `interrupted`, settled only the chief's own way like any come-back. Left unanswered, its penalty bites at this season's end. The event line (content data, `src/content/interruptions.ts`, each names the thread once) goes in the record and in the open talk, and those at the fire answer it in character in a second exchange.
5. **Engine-rolled:** the engine decides whether and when; the model only voices the reactions and writes the matter (the usual thread-text path). Games without threads replay exactly as before (golden hashes and bot bands unchanged: bots never open threads).
6. Save contract: `interruption`, `lastInterruption` and `Pending.interrupted` are optional; `SAVE_VERSION` stays 3.

**Why:** Mike (2026-11-29, playtest review): yes to "things happen mid-season", as long as it does not feel random. Tying each interruption to a thread the chief already sees getting close makes it earned.

**Alternatives:** a separate seeded stream for interruptions (rejected: the rule is one Rng in state); factor sources (deferred, see 1); a fixed in-world moment such as "after the second message" without an order trigger (rejected: players without a model never talk, so they would never see one).

**By:** Mike (answer on #172), Claude.
