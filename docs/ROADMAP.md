# Roadmap

_Updated 2026-11-26. Each milestone ends with something Mike can play. Items become GitHub issues;
Mahler works them. Mark items done here when they merge._

## M0 · Bootstrap (this PR) ✅

- [x] Repo, CLAUDE.md, design docs, decisions log, agent kickoff prompts, Mahler contract
- [x] Deterministic engine: advisors, delegation pipeline, fog of court, census, plots, coups
- [x] Tribal era: 13 briefings, 5 discoveries, win/lose conditions
- [x] PWA + single-file playtest build, autosave
- [x] Tests: unit, property, replay, balance bands, purity; Playwright smoke; CI = `npm run verify`

## M1 · Make the tribal era feel good (next, driven by Mike's playtest notes)

- [ ] Season summary screen: what you ordered vs. what you were told, before the next briefings
- [ ] Advisor dossier: history of their reports, exposures, your treatments of them
- [ ] More briefings (target 30) so seasons rarely repeat; recurring characters and threads
- [ ] Advisors comment on each other's proposals (second opinions that may be self-serving)
- [ ] Explain the stakes: subtle hints of risk in briefings without revealing odds
- [ ] Hosting decision and a stable play URL (installable PWA on Android/Mac)
- [ ] Sound and small animations (optional)

## M2 · Chiefdom era

- [ ] Era transition instead of game end; new offices (Steward, Priest, Envoy, Champion)
- [ ] First institution: council of elders that can veto or demand
- [ ] Information channels: a "scribe" with their own bias; rumor vs. record
- [ ] Multiple rival polities; diplomacy as delegated missions
- [ ] Tech web data format that scales to later eras

## M3 · Conversations

- [ ] Advisor audiences: multi-step dialogue trees (scripted; possibly inkjs)
- [ ] LLM prototype behind a flag (D-011): free-text orders mapped to engine actions with clarification;
      advisor voice generated from engine facts. Free first: try an in-browser model (WebLLM) behind
      `src/llm/provider.ts`; the game must still work fully offline with no model.

## M4+ · Scale

City-state → kingdom → empire/republic → nation → planet. Political systems as institution bundles,
multiple victory paths (conquest, prosperity, culture, science, legitimacy), succession and
dynasties, and save slots / cloud sync.

## Open questions for Mike

1. Hosting: Cloudflare Pages (free, private repo OK) vs. keep sharing builds as private links?
2. ~~Tone~~ Decided 2026-11-26: **dramatic** (D-010, docs/WRITING.md).
3. Should the player character age and die, with succession as a mechanic?
4. ~~LLM cost~~ Decided 2026-11-26: free and optional, swappable provider (D-011).
5. Mike will describe "the first ten minutes" (council, a typical decision, what betrayal feels like) later.
