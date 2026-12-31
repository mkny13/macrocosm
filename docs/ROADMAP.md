# Roadmap

_Updated 2026-12-31. Each milestone ends with something Mike can play. Items become GitHub issues;
Mahler works them. Mark items done here when they merge._

**In progress now:** settled-era fixes from the fresh-eyes audit (#560–#567) and WebGL camp art (#379).

## M0 · Bootstrap ✅

- [x] Repo, CLAUDE.md, design docs, decisions log, agent kickoff prompts, Mahler contract
- [x] Deterministic engine: advisors, delegation pipeline, fog of court, census, plots, coups
- [x] Tribal era: 13 briefings, 5 discoveries, win/lose conditions
- [x] PWA + single-file playtest build, autosave
- [x] Tests: unit, property, replay, balance bands, purity; Playwright smoke; CI = `npm run verify`

## M1 · The road: survival on the move ✅

The opening Mike described (DESIGN.md 7.4): an inherited chief leading a nomadic band, Oregon Trail
meets Civ's first turns. Each item is a separate issue and leaves the game playable.

- [x] Stable play URL on Cloudflare Pages (#7)
- [x] Endless play: no turn limit; the Gathering of Clans becomes a triumph you can play past (D-013, #10)
- [x] Council of two: start with elder and hunter; war leader and speaker join when first needed; inherited-chief backstory (D-015, #11)
- [x] Places and the believed map: places/routes as content data, true vs. believed, drawn as a map of reports (D-016, engine #12, map #13)
- [x] Scouts: send someone to look; their report fills the map, honestly or not (#14)
- [x] Migration: decide when to move and where; route hazards; arriving reveals the truth of a place (#15)
- [x] The land changes: herds move, weather turns, sickness, fire; events depend on season and place (#16)
- [x] Season summary: what you ordered vs. what you were told (#3)
- [x] The great hunt: the first set piece (#25)

## M2 · People and clans

People first (DESIGN.md 7.14, D-025), the part Mike called one of the keys to the game:

- [x] Motivators instead of only dark agendas, plus hidden talents (#38)
- [x] Load, burnout and growth: stars get stretched, the passed-over notice, people grow into trust (#39)
- [x] Debts and grudges: advisors remember what you did, and quirks colour how they act (#40)
- [x] Appointing is political: candidates with backers when an office opens (#41)
- [x] Motives that change through events (advisor arcs)

Clans and culture: moved to **M2b · Neighbours** below.

- [x] Discoveries as pitches you back or bury, plus organic growth from what the band does (D-020)
- [x] Standing orders (per-advisor form of the "Standing agenda" line, DESIGN.md 7.5): advisors pursue a standing directive on their own; the sensible bot issues and revokes them, bands unchanged
- [x] Advisor dossier (#4)
- [x] Second opinions (#6)
- [x] Grow tribal content toward 30+ briefings, rewritten for life on the move (#5)

## M2b · Neighbours ✅

Chosen by Mike 2026-11-30 (docs/decisions/2026-11-30-neighbouring-clans.md,
DESIGN.md 7.16, goal #231). Each step leaves the game playable.

- [x] Clans as real things: one to four clans (Random or chosen at the start, the Ash Clan always among them), true and believed, moving with the seasons, with remembered standing (#232)
- [x] Clans on the map of reports, and what you've been told about each (#235)
- [x] Voices of the people: elders, young hunters, mothers, with moods advisors claim to speak for (#233)
- [x] First contact and the speaker as your biased channel to each clan (#234)
- [x] Clan situations (shared grounds, feuds, courtships, debts) as factors and open threads (#236)
- [x] The trading meet: a set piece with offer and counter-offer (#237)
- [x] Parley: talk face to face with another clan's chief at meets (model voices them; multiple choice offline) (#238)
- [x] A clan asks to join: their chief takes a council seat (#239)
- [x] The Gathering of Clans earned through these relationships (#240)
- [x] No fixed Ash Clan: names, chiefs and tendencies mixed each game (#253)
- [x] Raiders are optional: a clan raids only if it is hostile or becomes so (#273)

## M2c · Eyes and growth

Mike, 2026-12-01: control through orders and leadership, but the Civ/SimCity feel of watching the
people grow; and the chief has eyes of their own. Decision: docs/decisions/2026-12-01-eyes-and-growth.md.
Goal #289.

- [x] The chief's own eyes: `observe()` gives rough, true sight of the camp (#290)
- [x] The camp scene draws what the chief sees, with people; the status bar stays reports (#291)
- [x] Go and look: exact truth of one thing, with a morale lift or a sting (#292); by talk (#293)
- [x] Season replay: watch the camp change when a season turns (#294)
- [x] Parties leave and come home, and you see how many returned (#295)
- [x] Map: places seen with your own eyes versus reported, and the band's trail (#296)

## M3 · Blood and succession

- [x] Coups become a crisis you play out, with the hindsight trail on the reveal screen (D-017) (#254). Crisis engine, scene, UI card and bots (#259) and the hindsight trail on the game-over screen (#258) landed.
- [x] The chief ages and dies; the band acclaims a successor who must win the council again (D-013, D-021) (#395 #397 #398). Engine, council re-won, then age and health word in the status bar, the acclamation card and the line of rulers on the game-over screen.
- [x] War by objective, commander and leash; in this era the chief can lead in person (D-018) (#377)

## M4 · Settling down: the first transition ✅

_Built (#399–#403, #550, #551); open settled-era bug fixes from the fresh-eyes audit (#560–#567) are in progress.
Mike's answers (docs/decisions/2026-11-30-settling-answers.md):
settling is one-way, but a settlement can be abandoned at a steep price; a turn becomes half a year
(two beats a year); the settling vote can go against you; a "Begin at the settling" new-game start
lets Mike test the era without replaying the road. A coup is never a necessary part of settling,
only a risk (Mike, 2026-12-01); the coup crisis (#254) is built on its own._

- [x] The settled era exists as a game state, with half-year beats (Sowing, Harvest) and a **"Begin at the settling"** start on the new-game screen (#399, docs/decisions/2026-12-09-settled-era-state.md). Food per beat is a placeholder until fields and herds.
- [x] Settling is your decision once conditions allow; the council fights over it (D-020)
- [x] The hall layout preset, with era-change narration and a one-time tour of what moved (D-046) (#400)
- [x] Choose the first political system: council of elders, hereditary chief, or rule by the shrine (D-026) (#402)
- [x] Not everyone settles: a roll with a range of outcomes, from no one leaving to a bitter split (D-026)
- [x] Fields, herds, storage and a few lasting builds; the dangers of staying put (D-026) (#403, docs/decisions/2026-12-09-settled-economy.md)
- [x] Watching it grow, settled: buildings drawn under construction then finished, fields at the edge, the settlement seen but the far fields reported; land you hold on the map with borders that spread (2026-12-01 eyes-and-growth) (#550)
- [x] Chiefdom offices (Steward, Priest, Envoy, Champion); turns become years (D-014) (#402; half-year beats in #399)
- [x] Personal journeys with a regent left behind (D-019); a scribe as the first biased channel (#551)

## M5 · Conversations

- [x] Audiences: talk to anyone, or the whole council, and give orders on matters by talking (D-044; `src/llm/audience.ts`)
- [x] Situations from factors, slice 1: matters are a seed plus factors (#182), and with a model the presenter writes each scene at season start, building on how the seed was last settled (#183; `src/llm/composeMatter.ts`)
- [x] Advisor conversation as the default (#151): free-text and own-way orders with a season-end
      judge (#153), the chronicle (#154), ventures the chief invents and an advisor carries across
      seasons (#155), and talk memory (#173). The game still works fully offline with no model.
- [x] Open threads with clocks, slice 1 (#170): leads the chief starts come back as matters when
      their clock fills, and ignoring them costs. Engine (#178), the Threads list with fired
      matters in the council (#180), and the model opening, ticking and writing them (#179).
- [x] Mid-season interruptions, slice 1 (#172): now and then a thread near its end breaks into
      the talk (or into the first order) and comes back early as a matter to answer that season.
      Rare: 35% in a season with a stirring or close thread, never within 3 seasons of the last.

## Design research follow-ups (2026-12-09)

From `docs/research/2026-12-09-gameplay-design.md`. Independent of each other and of the milestones above.

- [x] Counsel lines as data: second opinions from a table of lines with conditions, most specific wins (#411)
- [x] The temper of fortune: hard seasons paced with build-up, peak and respite (#412)
- [x] The council reads the chief: habits that make advisors speak up or fall silent (#413)

- [x] Judged orders: the dice set how well it went, the judge tells what it means (#415)
- [x] Customs: a ratchet of rites and taboos for the band (#416)
- [x] Orders carry intent: a "why" advisors can adapt to (#417)
- [x] Strain: orders against an advisor's nature wear on them (#418)

Mike's answers: `docs/decisions/2026-12-09-research-answers.md` (all six answered; pacing is
hidden per game with an optional new-game slider, #412).

## Art · the camp scene

Pre-rendered 3D sprites, Civ3's method (decided 2026-12-06,
`docs/decisions/2026-12-06-art-pre-rendered-3d.md`); the working prototype is `prototypes/art/d-blender/`.

- [ ] Draw with WebGL instead of the 2D canvas (Mike, 2026-12-07). The graphics chip places thousands of
      sprites a frame, so bigger scenes (towns, crowds, the map's land) stay smooth on phones. The 2D canvas
      copes with the camp today (under 1 ms a frame since the still scene is painted once and only what
      moves is redrawn), but not with many times more. Cost: more code, and a fallback for old devices.

## M6+ · Scale

City-state → kingdom → empire/republic → nation → planet. Strategies that breed their own traitors
(DESIGN.md 7.8), information channels and measures whose quality depends on institutions (7.9),
political systems as institution bundles (7.10), save slots and cloud sync. Eyes and growth at scale
(2026-12-01): the ruler sees only the capital; campaigns drawn on the map from reports; instruments
(surveyors' maps, statistics, news) each with hidden quality; tours of provinces that can be staged.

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
10. ~~UI layout~~ Decided 2026-11-28: the layout grows with the polity (fire → hall → court → desk), with a "look" control instead of overrides (D-046, docs/UI_PLAN.md).
11. ~~Art direction~~ Decided 2026-12-06: pre-rendered 3D sprites, Civ3's method (prototype D; `docs/decisions/2026-12-06-art-pre-rendered-3d.md`).
