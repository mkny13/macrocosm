# The chronicle, and a judge that may bend fortune (issue #154, part of #151; the "D-047" the plan named, the number was taken by the quirks entry)

**Decision:** Ports PR #57's D-043 ("the chronicle"; on main D-043 is the save contract).
1. `GameState.chronicle?: ChronicleEntry[]` (`turn`, `text`, `about?`) holds short facts from talk or verdicts (promises, names, plans begun, grudges, secrets let slip). The `record` action trims and collapses whitespace, caps text at 200 characters, dedupes (case-insensitive), allows 8 per season, keeps the newest 60, and refuses empty text or any unknown `about` id. The engine never reads meaning from it. The field stays absent until the first record, so new games, bot runs, golden hashes and balance bands are unchanged.
2. Save contract (D-043 rule): `chronicle` is a new optional field, accepted by `saveSchema.ts`. `SAVE_VERSION` stays 3 and no migration step is needed.
3. Talk: the `remember` tool dispatches `record` through `reduce`. Every brief and the judge prompt carry the chronicle ("WHAT HAS PASSED"). A talk sends the model only the current season's words (already so since the council transcript is filtered by turn); earlier seasons live on in the chronicle. The judge may add one `remember` line per verdict.
4. The judge is told it is "a good game master, not a dice machine": it may rarely set the fortune roll aside in either direction and must say why in `bent`. `bent` is requested for the playtest record and is not stored in `GameState`; `JUDGED_CAP` and every other engine limit still apply.

**Why:** Advisors forget what was said once a season's talk is gone. Short facts let the world remember without sending transcripts.

**Alternatives:** Summarising transcripts, pinning old promises (both out of scope here); storing `bent` in state (rejected: not game truth).

**By:** Mike (owner answer on #151), Claude.
