# Roadmap

_Updated 2026-11-26. Each milestone ends with something Mike can play. Items become GitHub issues;
Mahler works them. Mark items done here when they merge._

## M0 · Bootstrap ✅

- [x] Repo, CLAUDE.md, design docs, decisions log, agent kickoff prompts, Mahler contract
- [x] Deterministic engine: advisors, delegation pipeline, fog of court, census, plots, coups
- [x] Tribal era: 13 briefings, 5 discoveries, win/lose conditions
- [x] PWA + single-file playtest build, autosave
- [x] Tests: unit, property, replay, balance bands, purity; Playwright smoke; CI = `npm run verify`

## M1 · The road: survival on the move (next)

The opening Mike described (DESIGN.md 7.4): an inherited chief leading a nomadic band, Oregon Trail
meets Civ's first turns. Each item is a separate issue and leaves the game playable.

- [x] Stable play URL on Cloudflare Pages (#7)
- [x] Endless play: no turn limit; the Gathering of Clans becomes a triumph you can play past (D-013, #10)
- [x] Council of two: start with elder and hunter; war leader and speaker join when first needed; inherited-chief backstory (D-015, #11)
- [ ] Places and the believed map: places/routes as content data, true vs. believed, drawn as a map of reports (D-016, engine #12, map #13)
- [x] Scouts: send someone to look; their report fills the map, honestly or not (#14)
- [ ] Migration: decide when to move and where; route hazards; arriving reveals the truth of a place (#15)
- [ ] The land changes: herds move, weather turns, sickness, fire; events depend on season and place (#16)
- [x] Season summary: what you ordered vs. what you were told (#3)
- [ ] The great hunt: the first set piece (#25)

## M2 · People and clans

People first (DESIGN.md 7.14, D-025), the part Mike called one of the keys to the game:

- [x] Motivators instead of only dark agendas, plus hidden talents (#38)
- [x] Load, burnout and growth: stars get stretched, the passed-over notice, people grow into trust (#39)
- [ ] Debts and grudges: advisors remember what you did, and quirks colour how they act (#40)
- [ ] Appointing is political: candidates with backers when an office opens (#41)
- [ ] Motives that change through events (advisor arcs)

Clans and culture:


- [ ] Other clans as neighbours: shared grounds, trade, marriage alliances, a clan asking to join, feuds
- [ ] Voices of the people: elders, young hunters, mothers, with moods advisors claim to speak for
- [ ] Discoveries as pitches you back or bury, plus organic growth from what the band does (D-020)
- [x] Standing orders (per-advisor form of the "Standing agenda" line, DESIGN.md 7.5): advisors pursue a standing directive on their own; the sensible bot issues and revokes them, bands unchanged
- [x] Advisor dossier (#4)
- [ ] Second opinions (#6)
- [ ] Grow tribal content toward 30+ briefings, rewritten for life on the move (#5)

## M3 · Blood and succession

- [ ] Coups become a crisis you play out, with the hindsight trail on the reveal screen (D-017)
- [ ] The chief ages and dies; the band acclaims a successor who must win the council again (D-013, D-021)
- [ ] War by objective, commander and leash; in this era the chief can lead in person (D-018)

## M4 · Settling down: the first transition

- [ ] Settling is your decision once conditions allow; the council fights over it (D-020)
- [ ] Choose the first political system: council of elders, hereditary chief, or rule by the shrine (D-026)
- [ ] Not everyone settles: a roll with a range of outcomes, from no one leaving to a bitter split (D-026)
- [ ] Fields, herds, storage and a few lasting builds; the dangers of staying put (D-026)
- [ ] Chiefdom offices (Steward, Priest, Envoy, Champion); turns become years (D-014)
- [ ] Personal journeys with a regent left behind (D-019); a scribe as the first biased channel

## M5 · Conversations (pulled forward; in playtest)

Mike moved this up on 2026-11-26/27: the multiple-choice loop feels formulaic without it. Runs
inside the claude.ai artifact (Claude via `sample`, D-041); the plain game stays offline-capable.
See DESIGN.md section 8.

- [x] Audiences with one advisor, engine-checked tools (spike, PR #57)
- [x] Council talk: everyone or chosen advisors, distinct voices (PR #57)
- [x] Orders in the chief's own words, objections, Claude-judged outcomes with engine caps (PR #57)
- [ ] Review real playtest talks for nonsense and voice quality (recorded in the artifact's db)
- [ ] Standing orders, in the plain game too (#98): engine, content and saves done (#104); UI to
      issue, see and revoke them still to come; then map spoken commands onto them in council talk
- [x] Guided intro before the first decisions (#99, built in #108); a voiced version is still open
- [x] Matters as situations, not menus; a matter can be settled the chief's own way, judged within
      that matter's own limits (PR #57, D-041 amendment 2)
- [x] Research how people run LLMs as RPG game masters and map it onto the sim (D-042; DESIGN.md 8)
- [x] Chronicle: lasting facts from talk and verdicts, re-injected each talk; judge may bend fortune (D-043)
- [ ] Ventures: undertakings the chief invents, judged each season until done (DESIGN.md 8)
- [ ] Pressures and moves: the world acts on its own; Claude brings trouble within engine limits
- [ ] Quiet player model of the chief's habits
- [ ] Hidden purpose: outcomes that reward real management, leadership, politics and IR practice
      (D-042, VISION.md), with sources noted per mechanic
- [ ] Advisors who come uninvited; multi-turn scenes and negotiations; memory across seasons

## M6+ · Scale

City-state → kingdom → empire/republic → nation → planet. Strategies that breed their own traitors
(DESIGN.md 7.8), information channels and measures whose quality depends on institutions (7.9),
political systems as institution bundles (7.10), save slots and cloud sync.

## Open questions for Mike

1. ~~Hosting~~ Decided 2026-11-26: Cloudflare Pages (#7).
2. ~~Tone~~ Decided 2026-11-26: **dramatic** (D-010, docs/WRITING.md).
3. ~~Aging and succession~~ Decided 2026-11-26: dynasty (D-013).
4. ~~LLM cost~~ Decided 2026-11-26: free and optional, swappable provider (D-011).
5. ~~The first ten minutes~~ Decided 2026-11-26: survival on the move (D-015).
6. ~~Setting~~ Decided 2026-11-26: real Earth, opening in the Levant about 12,000 years ago (D-021, D-022).
7. ~~Heir depth~~ Decided 2026-11-26: no heirs early; light heirs arrive with hereditary institutions (D-021).
8. ~~Succession in a democracy~~ Decided 2026-11-26: opposition interlude after a lost election; autocrat path allowed; protégés stay loyal (D-022).
9. ~~Domain mechanics~~ Decided 2026-11-26: briefings plus set pieces; set pieces shrink with scale (tentative); the great hunt first (D-024).
