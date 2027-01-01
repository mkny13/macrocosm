# Architecture

Macrocosm is a single-player grand strategy game where the player only makes executive decisions, ruling through advisors who may misunderstand, fail, scheme, or lie.

## Directory Structure

```
src/
  engine/       Pure, deterministic simulation rules. No IO, no React, no Math.random, integers only.
    arcs.ts               Advisors change over time: content arcs applied at the census (applyArcs)
    briefings.ts          Condition matching, briefing eligibility, drawBriefings, presenterOf
    characters.ts         Advisor and candidate generation, names, office titles, rivals
    clans.ts              Neighbouring clans: truth and belief, movement, contact, joining, the raider
    compose.ts            Composes a matter from a seed card plus factors of the current state
    court.ts              Court politics, fatigue, load decay, whispers, plotting and coup attempts (court)
    crisis.ts             The coup crisis the chief must answer: odds, fight and other endings
    customs.ts            Customs the chief adopts or revokes, and their per-season upkeep
    debts.ts              Advisor memories: create, add and decay
    dossier.ts            Advisor dossier summaries and history (dossierOf)
    environment.ts        Seasonal climate events (droughts, floods, harsh winters)
    game.ts               newGame, reduce(state, action), treat, hashState
    growth.ts             Practice from doing things, and discoveries nobody chose
    habits.ts             Hidden council habits formed by how the chief leads (candor)
    index.ts              Public engine API; ui and llm import from here only
    inspect.ts            Going to look: spend attention to see one thing exactly (inspect)
    interruption.ts       Mid-season interruptions from open threads
    journey.ts            The chief travels in person, a regent rules at home, a scribe reports
    judged.ts             Free-form orders judged by a model, applied within hard caps
    lifecycle.ts          Single owner of character removal, appointments and backer reassignment
    log.ts                Log helper, season and win constants, calendar (beatName, yearOfState, isHarvestBeat)
    memory.ts             Talk memory summaries and the graph behind the `recall` tool
    migration.ts          Camp moves: travel, road food, place depletion (not save upgrades; see save.ts)
    observation.ts        The chief's own rough sight (observeDirect, observe)
    opinions.ts           Advisor opinions attached to pending matters
    parley.ts             Meeting another clan's chief
    places.ts             World of named places: initWorld, revealPlace (truth to belief), routes, neighbours
    polity.ts             Political systems of the settled era: hereditary heir and claimant
    resolve.ts            The delegation pipeline (interpret, agenda, execute, report) and effects
    rng.ts                Rng: pure-rand xoroshiro128plus with serializable state; clamp
    save.ts               Save version contract, ordered MIGRATIONS and load validation (upgradeSave)
    saveSchema.ts         Zod schema for a saved GameState (gameStateSchema)
    scouting.ts           Scout orders, scout reports and exposing scout lies
    season.ts             The endSeason pipeline, and its own steps (orders, upkeep, threats, census, checkEnd)
    setpiece.ts           Multi-step interactive scenes (set pieces)
    settlement.ts         The settled economy: fields, herds, stores, builds, dangers, abandoning
    settling.ts           The decision to settle, and what it costs
    standing.ts           Standing orders: lasting per-advisor directives
    succession.ts         The chief ages, is hurt and dies; the band acclaims a successor
    temper.ts             Hidden temper of fortune that paces good and bad luck
    text.ts               Deterministic report and whisper text
    threads.ts            Open leads with clocks that come back as matters
    trading.ts            Trading meets with a clan: offers, pushes, lapse
    trail.ts              Hindsight clues that show how a loss came about
    types.ts              GameState, Character, Action, Resolution, Order, WorldState and the rest
    ventures.ts           Undertakings the chief invents in talk, judged season by season
    voices.ts             Moods of the people (elders, young hunters, mothers, joined clans) and claims about them
    war.ts                War expeditions against a clan
  content/      Data only, validated by zod. Tribal-era briefings, techs, roads, customs and pitches sit in content/tribal/.
    arcs.ts               Advisor arc definitions
    briefings-clans.ts    Clan matters
    clanSeeds.ts          Seed cards for matters about neighbouring clans
    clans.ts              Clan slots, name and nature pools, join-request wording
    counsel.ts            Lines advisors use when giving counsel
    crisis.ts             The coup crisis briefing and its lines
    environment.ts        Climate events and their briefings
    factors.ts            Factors that compose.ts mixes into seed matters
    growth.ts             Practice thresholds that unlock techs
    habits.ts             Demeanor clues for council habits
    hazards.ts            Road and migration hazard briefings
    index.ts              Public content registry, parsed through the schemas
    inspections.ts        What can be inspected, and the numbers for it
    intents.ts            The intents a chief can attach to an order
    interruptions.ts      Lines with which a thread breaks into the talk
    intro.ts              Introduction slides, advisor greetings and coached steps
    journey.ts            Text for personal journeys and regency
    legacy-clans.ts       The fixed clans of old saves
    memories.ts           Kinds of advisor memory
    motivators.ts         Hidden advisor motivators and how they react to treatment
    parley.ts             Parley briefings for meeting a clan chief
    places.ts             Named Levant places and the routes between them
    polity.ts             Political system definitions and settings
    quirks.ts             Advisor quirks and their modifiers
    schema.ts             Zod schemas for all content
    setpieces.ts          Set piece scene definitions
    settlement.ts         Settled economy settings, builds and dangers
    settling.ts           Settling conditions and text
    standing.ts           Standing order directives
    succession.ts         The succession briefing and death lines
    tribal.ts             Barrel for tribal-era content; array order is a contract (tests/content-order.test.ts)
    voices.ts             Voice groups and which state tags press on them
  llm/          Language model layer (D-011, D-044). Optional: the game works without it.
    audience.ts           Talk with one advisor or the council: the private brief, levers that run through reduce
    composeMatter.ts      Writes the scene of each composed matter
    foreignPersona.ts     Voices another clan's chief at a parley
    judge.ts              Judges free-form orders for the engine's `judged` action
    persona.ts            A fixed manner of speech per advisor
    prompts.ts            The `recall` tool definition and the summarizer prompt
    sample.ts             Wrapper over window.claude; hasModel() and getSample()
    talkMemory.ts         Summarizes talks at season end and serves `recall`
    threadMatter.ts       Writes the scene of a thread come back as a matter
    worldLine.ts          Era-aware world lines and settlement/polity/regent context for prompts
  sim/          Bots that play the game (tests, balance). Same purity rules as engine.
    bots.ts               randomBot, sensibleBot, favouriteBot, playGame runner
  ui/           React 19 views. Imports engine and content only through their index.ts.
    App.tsx               App shell: title, game and game-over screens
    store.ts              useGame: state, dispatch, autosave to localStorage
    layout/               Page frames per era stage (fire, hall), top shell, full-screen look, hall tour
    components/           Views (council, matters, dossier, scene, map, settlement, set pieces, summaries), with their stylesheets beside them
    scene/                Pre-rendered sprite renderer (WebGL2/WebGL1 quad batcher with 2D-canvas fallback)
    feedback/             In-game feedback notes, kept on the device or sent from the artifact; never touches GameState
    styles/               base.css (tokens, shared primitives) and layout.css (page frame)
    *.ts                  View helpers: believed clan marks, matter view, season replay, free orders, talk transcripts, artifact runtime, icons.generated.ts
tests/
  engine/       Unit, property (fast-check), determinism/replay, balance bands
    golden.test.ts  Golden determinism guard replaying fixed seeds against committed fixture
    __fixtures__/   Committed golden replay hashes (golden-hashes.json)
  purity.test.ts Engine purity guard (forbids impure APIs in engine/content/sim)
  e2e/          Playwright smoke on desktop Chrome and a Pixel 7 profile
scripts/        verify.sh (the one gate), simulate.ts (balance report), check-test-edits.sh
```

**Styles rule:** A component's styles live next to it in `<Component>.css`. Shared tokens and primitives live in `src/ui/styles/base.css`; change that file only for genuinely shared look.

## Data Flow

```
UI event ──► Action ──► reduce(state, action) ──► new GameState ──► React render
                              │
                              └─ Rng.fromState(state.rng) … rng.state() written back
```

`reduce` never changes its input. It deep-copies the state except the append-only `log` and
`resolutions`, whose entries are shared with the previous state, so engine code must not edit an old
log entry or a nested object inside an old resolution (see `docs/decisions/2026-11-30-reduce-sharing.md`;
`tests/engine/reduce-sharing.test.ts` freezes every input to catch it). That makes
undo, replays and saves trivial: a save is `JSON.stringify(state)`, a replay is `seed + actions[]`,
and `hashState` checks that two runs agree.

## Module Map

`tests/boundaries.test.ts` enforces these import rules:

| Directory | Must not import | Must import through `index.ts` |
|---|---|---|
| `src/content` | `engine`, `sim`, `ui`, `llm` | |
| `src/engine` | `sim`, `ui`, `llm` | |
| `src/sim` | `ui`, `llm` | |
| `src/llm` | `sim`, `ui` | `engine`, `content` |
| `src/ui` | `sim` | `engine`, `content` |

So `content` is the bottom layer, `engine` builds on it, and `ui` and `llm` sit on top (`ui` may import `llm`).

- **Purity**: `content`, `engine` and `sim` use no React, browser or IO APIs (`tests/purity.test.ts`). `engine` never mutates its input through `reduce`, and `ui` never mutates engine state.
- **Engine sight (`src/engine/observation.ts`)**: `observe(state)` is the chief's own eyes: pure, no rng draw, true but rough (`{ band, words, draw }` per population, warriors, food, cohesion; never knowledge). Band edges are ~30% wide and offset per game from `state.seed`; `draw` and `words` are functions of band only. It applies on the road too. Bots do not use it.
- **Bots** play mostly from `believed` and `perceived`. One exception: the war check in `src/sim/bots.ts` reads the true `rivalStrength`.

## Rules for the Engine

Adapted from OpenFrontIO's deterministic core and similar projects (docs/RESEARCH.md):

1. No `Math.random`, `Date`, `performance.now`. Use `Rng` from state.
2. Integers only; `clamp` rounds. No float accumulation in state.
3. Never iterate an unordered collection in a way that affects outcomes; characters are an ordered array.
4. Player intents are validated; invalid ones are no-ops, not crashes.
5. Engine code reads `traits`/`resources` (truth); UI code reads `perceived`/`believed`, and `observed` (the only firsthand view, computed in the engine by `observe()`, never the exact truth). The player sees exact truth only on the game-over screen, through the census and through an inspection.

## Season Pipeline Order

`reduce(state, { type: 'endSeason' })` runs `endSeason` in `src/engine/season.ts`. Its steps, in call order:

1. `resolveSetPiece` — resolves a set piece the chief left unfinished, by default delegation; `state.setPiece` is then cleared.
2. `tendVentures` — moves ventures that no verdict reached this season, never to completion.
3. `ignoreFiredThreads` — a thread matter left unanswered bites now, before orders.
4. `resolveOrders` — resolves each pending matter through the delegation pipeline (the presenter acts alone and gains power if the chief said nothing), answers join requests, and clears `orders`.
5. `resolveStanding` — resolves the standing orders.
6. `accruePractice`, `organicDiscoveries` — successful work trains practice, and practice can unlock a tech.
7. `advanceSettlement` — in the settled era, advances builds, applies finished ones and updates herds.
8. `applyRegentSowing` — if the chief is on a journey, the regent sows before production runs.
9. `upkeep` — food produced, eaten and spoiled, then population, cohesion and knowledge.
10. `applyCustomsUpkeep` — charges the upkeep of adopted customs.
11. `updatePlaceDepletion`, `processTravel` — the camp depletes its game; a band on the road pays road food and may arrive.
12. `threats`, `raiderStep`, `refusedClansDrift` — the raider grows and may raid; a raider may stand down or a new one turn up; refused clans may drift to the raider.
13. `resolveEnvironment`, `resolveSettlementDangers` — climate events, and the dangers of staying put.
14. `arrivals` — a vacant warleader or speaker office can open an appointment.
15. `census`, `ageChief` — only when `isHarvestBeat(state)` is true: `believed` is reset to the truth, lies may be exposed, and the chief ages a year.
16. `recoverChief` — an ailing chief mends a little if there is food.
17. `court` — memories fade, loyalty and plotting move, whispers spread; a coup attempt opens a crisis the chief must answer.
18. `resolveJourneyBeat` — on a journey, the regent acts, the scribe reports, and the chief may come home.
19. `stepPolity` — a hereditary rival claimant gathers support.
20. `deathRoll` — the chief may die, which opens the succession matter.
21. `voicesStep`, `claimsStep` — the moods of the people drift, and one advisor makes a claim about them.
22. `moveClans`, `clanContactStep` — clans move, and the band meets or hears of those nearby.
23. `updateTemper` — updates the hidden temper of fortune from this season's losses.
24. `checkEnd` — records the Gathering triumph (clans joined and `WIN_POPULATION`, 110 people), or ends a lost game. If the game is over, the turn stops here.
25. `tickThreads` — thread clocks may fill by one.

Then the turn advances: `turn` goes up, lingering pending items take the new turn, `attention` resets to `ATTENTION_PER_SEASON` (2), and the new season is logged. The new season then opens:

26. `joinRequestStep`, `askToMeetStep` — a clan may ask to join, and a nearby clan may ask to meet.
27. `checkSetPieces`, `drawBriefings` — a set piece may start, then the season's matters are drawn.
28. `settlingStep` — may raise the decision to settle.
29. `fireThreads`, `planInterruption` — full threads come back as matters, and a mid-season interruption may be planned.

## GameState Ownership

Every top-level field of `GameState` (`src/engine/types.ts`) has a clear writer module and restricted reader modules:

| Field | Type | Writer Module(s) | Reader Module(s) | Description |
|---|---|---|---|---|
| `version` | `3` | `engine/game.ts` | `engine/save.ts`, `ui/store.ts` | Save schema version contract |
| `seed` | `number` | `engine/game.ts` (`newGame`) | `ui/store.ts`, tests | Initial game seed |
| `gameId` | `number` | `engine/game.ts`, `engine/save.ts`, `ui/store.ts` | `ui/store.ts` | UI session id that stops late replies landing on another game; outside `hashState` |
| `rng` | `number[]` | `engine/game.ts`, `engine/places.ts` | `engine/rng.ts` | Serialized pure-rand xoroshiro128+ state |
| `turn` | `number` | `engine/game.ts`, `engine/season.ts` | `engine/*`, `sim/*`, `ui/*` | Current turn index (season) |
| `era` | `Era` | `engine/game.ts`, `engine/settling.ts`, `engine/settlement.ts` | `engine/*`, `content/*`, `ui/*` | Current civilization era (`'tribal'`, or `'chiefdom'` once settled) |
| `settlement` | `Settlement?` | `engine/game.ts`, `engine/settling.ts`, `engine/settlement.ts`, `engine/journey.ts` | `engine/log.ts` (calendar), `engine/*`, `ui/*` | Where and when the band settled (`sinceTurn`, `placeId`, fields, herds, stores, builds); absent in the tribal era. In `'chiefdom'` a turn is a half-year beat (Sowing, Harvest): read the calendar with `beatName(state)`, `yearOfState(state)` and `isHarvestBeat(state)`, not `seasonOf(turn)`/`yearOf(turn)` (docs/decisions/2026-12-09-settled-era-state.md) |
| `polity` | `Polity?` | `engine/polity.ts`, `engine/settlement.ts` | `engine/*`, `ui/*` | Political system chosen on settling |
| `hereditary` | `HereditaryState?` | `engine/polity.ts`, `engine/settlement.ts` | `engine/*`, `ui/*` | Heir and rival claimant under a hereditary chiefdom |
| `tribeName` | `string` | `engine/game.ts` (`newGame`) | `ui/*`, `engine/game.ts` | Procedurally generated tribe name |
| `leaderName` | `string` | `engine/game.ts`, `engine/succession.ts` | `ui/*`, `engine/game.ts`, `engine/season.ts` | Procedurally generated chief name |
| `chief` | `ChiefState?` | `engine/game.ts`, `engine/succession.ts`, `engine/save.ts` | `engine/succession.ts`, `ui/*` | The chief's age and hidden health |
| `reigns` | `Reign[]?` | `engine/game.ts`, `engine/succession.ts`, `engine/save.ts` | `ui/*` | Every reign so far |
| `resources` | `Resources` | most engine modules, through `applyResources` (`engine/resolve.ts`) | `engine/*` (hidden from player) | Ground truth resources (food, population, warriors, cohesion, knowledge) |
| `believed` | `Resources` | most engine modules beside `resources`; reset to truth by `census` in `engine/season.ts`; `engine/inspect.ts` | `ui/*`, `sim/*`, `engine/*` | Resources perceived by ruler; reconciled to truth at the census |
| `world` | `WorldState` | `engine/places.ts`, `engine/migration.ts`, `engine/scouting.ts`, `engine/war.ts`, `engine/season.ts` | `ui/*`, `sim/*`, `engine/*` | Levant place graph (`places` truth, `believed` beliefs, `here`, `travel`) |
| `clans` | `ClanState` | `engine/game.ts`, `engine/clans.ts`, `engine/journey.ts`, `engine/parley.ts`, `engine/war.ts`, `engine/save.ts` | `engine/*`, `llm/*`; UI reads only `believed` and `met` | Neighbouring clans: truth and belief |
| `neighbourDoctrine` | `NeighbourDoctrine?` | `engine/game.ts` | `engine/clans.ts` | How neighbours judge the band; hidden until game over |
| `voices` | `VoiceState` | `engine/game.ts`, `engine/voices.ts`, `engine/clans.ts`, `engine/customs.ts`, `engine/lifecycle.ts`, `engine/settlement.ts`, `engine/save.ts` | `engine/*`; UI and `llm` see believed moods only | Moods of the people: true and believed |
| `claims` | `VoiceClaims` | `engine/game.ts`, `engine/voices.ts`, `engine/save.ts` | `ui/*`, `llm/*` | Latest advisor claim per voice |
| `rivalStrength` | `number` | `engine/game.ts`, `engine/season.ts`, `engine/clans.ts`, `engine/resolve.ts`, `engine/war.ts`, `engine/settlement.ts` | `engine/season.ts` (`threats`), `engine/briefings.ts` (`matchesCondition`) | Hidden strength of the rival clan |
| `characters` | `Character[]` | `engine/game.ts`, `engine/characters.ts`, `engine/lifecycle.ts`, `engine/polity.ts`, `engine/clans.ts`, `engine/court.ts`, `engine/crisis.ts`, `engine/resolve.ts`, `engine/inspect.ts`, `engine/save.ts` | `ui/*`, `sim/*`, `engine/*` | Advisors and candidates; contains hidden `traits` and player `perceived` |
| `techs` | `string[]` | `engine/game.ts`, `engine/resolve.ts`, `engine/growth.ts` | `engine/*`, `content/*`, `ui/*` | Unlocked technological discoveries |
| `habits` | `CouncilHabits?` | `engine/habits.ts` | `engine/habits.ts` | Hidden council habits; outside `hashState` |
| `temper` | `TemperState?` | `engine/game.ts`, `engine/season.ts` | `engine/temper.ts`, `ui/*` (game over) | Hidden temper of fortune; outside `hashState` |
| `practice` | `Partial<Record<PracticeKey, number>>?` | `engine/game.ts`, `engine/growth.ts` | `engine/growth.ts` | Hidden practice behind organic discoveries |
| `flags` | `string[]` | `engine/game.ts`, `engine/briefings.ts`, `engine/season.ts`, `engine/resolve.ts`, `engine/environment.ts`, `engine/setpiece.ts`, `engine/clans.ts`, `engine/war.ts` | `engine/*`, `content/*`, `ui/*` | Narrative state and backstory flags |
| `pending` | `Pending[]` | matters are raised by `engine/briefings.ts`, `engine/environment.ts`, `engine/lifecycle.ts`, `engine/season.ts`, `engine/parley.ts`, `engine/settling.ts`, `engine/succession.ts`, `engine/crisis.ts`, `engine/threads.ts`, `engine/interruption.ts` and removed when settled | `ui/*`, `sim/*`, `engine/*` | Current season's briefings and pending appointments |
| `orders` | `Order[]` | `engine/game.ts`, `engine/lifecycle.ts`, `engine/judged.ts`, `engine/season.ts` | `ui/*`, `engine/game.ts`, `engine/season.ts` | Staged orders awaiting season resolution |
| `attention` | `number` | `engine/game.ts`, `engine/inspect.ts`, `engine/season.ts` | `ui/*`, `engine/game.ts` | Available attention points for advisor treatments |
| `resolutions` | `Resolution[]` | `engine/season.ts`, `engine/standing.ts`, `engine/setpiece.ts`, `engine/war.ts`, `engine/clans.ts`, `engine/environment.ts`, `engine/judged.ts` | `engine/season.ts` (`census`), `engine/dossier.ts`, `ui/*` | Historical resolution outcomes with truth vs report |
| `log` | `LogEntry[]` | `engine/log.ts` (`log`), and direct pushes in several engine modules | `ui/*`, `sim/*` (threat log), `engine/dossier.ts` | Narrative chronicle entries |
| `status` | `GameStatus` | `engine/game.ts`, `engine/season.ts`, `engine/crisis.ts` | `ui/*`, `sim/*`, `engine/game.ts`, `engine/season.ts` | Active game status (`'playing'`, `'won'`, `'lost'`) |
| `nextId` | `number` | any engine module that mints an id | `engine/*` | Monotonic counter for unique IDs |
| `triumphs` | `Triumph[]` | `engine/game.ts` (`newGame`), `engine/season.ts` (`checkEnd`) | `ui/*`, `engine/season.ts` | Achieved milestones |
| `activeTriumph` | `string \| null` | `engine/season.ts` (`checkEnd`), cleared in `engine/game.ts` (`'acknowledgeTriumph'`) | `ui/*`, `sim/*`, `engine/game.ts` | Active triumph modal state |
| `standing` | `StandingOrder[]?` | `engine/game.ts` (`issueStanding`, `revokeStanding`), `engine/standing.ts` | `ui/*`, `sim/*`, `engine/standing.ts`, `engine/game.ts` | Active lasting advisor directives |
| `chronicle` | `ChronicleEntry[]?` | `engine/game.ts` | `engine/memory.ts`, `llm/*` | Short facts established in talk or verdicts |
| `talkMemory` | `TalkSeasonSummary[]?` | `engine/memory.ts` (`withTalkMemory`), never `reduce` | `engine/memory.ts`, `llm/*` | Compressed memory of past talks; outside `hashState` |
| `ventures` | `Venture[]?` | `engine/ventures.ts` | `ui/*`, `llm/*` | Undertakings the chief invented |
| `threads` | `Thread[]?` | `engine/threads.ts`, `engine/interruption.ts`, `engine/judged.ts`, `engine/parley.ts` | `ui/*`, `llm/*`, `engine/*` | Open leads with clocks |
| `interruption` | `Interruption?` | `engine/interruption.ts` | `engine/game.ts`, `llm/*` | This season's planned interruption |
| `lastInterruption` | `number?` | `engine/interruption.ts` | `engine/interruption.ts` | Season the last interruption broke in |
| `setPiece` | `ActiveSetPiece?` | `engine/setpiece.ts`, `engine/trading.ts`, `engine/war.ts`, `engine/season.ts` | `ui/*`, `sim/*`, `engine/setpiece.ts`, `engine/season.ts` | Active multi-step narrative set piece |
| `inspectedAt` | `Partial<Record<InspectTarget, number>>?` | `engine/inspect.ts` | `engine/inspect.ts`, `ui/*` | When each target was last inspected |
| `huntParty` | `{ leaderId, turn }?` | `engine/setpiece.ts` | `engine/observation.ts` | Hunters seen riding out; outside `hashState` |
| `war` | `{ clanId, objective, … }?` | `engine/war.ts` | `engine/war.ts`, `engine/observation.ts`, `ui/*` | The latest war expedition |
| `customs` | `string[]?` | `engine/customs.ts` | `engine/*`, `ui/*` | Adopted customs |
| `lastCustomTurn` | `number?` | `engine/customs.ts` | `engine/customs.ts` | Turn of the last adoption |
| `settlingCooldownUntil` | `number?` | `engine/settling.ts`, `engine/settlement.ts` | `engine/settling.ts` | Earliest turn the settling matter can return |
| `journey` | `JourneyState?` | `engine/journey.ts`, `engine/save.ts` | `engine/*`, `ui/*` | The chief's journey, with a regent at home |

## Cross-Module Invariants

1. **Character Lifecycle & Office Vacancies (`src/engine/lifecycle.ts`):**
   - **Single Owner (`src/engine/lifecycle.ts`):** Character removal (`removeCharacter`), backer reassignment (`reassignDeadBackers`), pending appointment creation (`createAppointmentPending`), and candidate appointment (`appointCandidate`) are owned exclusively by `src/engine/lifecycle.ts`. Enforced mechanically by `tests/engine/lifecycle-owner.test.ts`.
   - **Death and Banishment:** `removeCharacter` (coup, banishment) and `departCharacter` (leaving with a splinter group) are how an advisor leaves the council. New advisors come from `makeCharacter` (`src/engine/characters.ts`), `appointCandidate`, and the polity and clan code that adds an heir or a joined clan's chief.
   - **Backer Integrity:** When an advisor dies or is exiled, `removeCharacter` calls `reassignDeadBackers` so any pending candidate in `state.pending` that listed them in `backer: { kind: 'advisor', id }` is reassigned to a living advisor or clan faction.
   - **Office Continuity:** Whenever an advisor leaves the council, `removeCharacter` calls `createAppointmentPending` to generate a replacement slate of 2–3 candidates with distinct backers. The office remains vacant until an `'appoint'` action is chosen (`appointCandidate`).
2. **Truth vs. Believed & Perceived:**
   - Hiding ground truth is the foundational mechanic: engine simulation code updates true `resources` and evaluates true character `traits`.
   - UI views and bot decision algorithms (`src/sim/bots.ts`) consume `state.believed`, `c.perceived`, and `world.believed` (the bots' one exception is noted under Module Map).
   - The census, run when `isHarvestBeat(state)` is true, is the only regular event that resets `believed` to `resources` and can expose deceptions.
   - The player may see exact truth on the game-over screen (`src/ui/components/Screens.tsx`), through the census, and through an inspection the chief chose. Hidden advisor traits show only at game over.
   - `src/llm` gives the model a private brief with advisor truth so it can voice them (D-044). The player must never see that brief.
3. **Purity and Determinism (The Golden Guard):**
   - The engine is a pure state machine: `reduce(state, action) -> new GameState`.
   - Engine, content, and simulation code are integer-only, pure, and strictly forbidden from calling impure platform APIs (`Math.random`, `Date`, `localStorage`, `fetch`, DOM).
   - Determinism is locked by `tests/engine/golden.test.ts`. Any non-intentional drift in replay hashes across 15 bot/seed combinations triggers an immediate test failure against `tests/engine/__fixtures__/golden-hashes.json`.
4. **The Save Contract:**
   - Saved games are versioned (`SAVE_VERSION = 3`) and stored in `localStorage` key `macrocosm.save.v3`.
   - `upgradeSave` in `src/engine/save.ts` checks the version, runs the eight ordered `MIGRATIONS` steps (`migrateV3Defaults`, `migrateClans`, `migrateRival`, `migrateVoices`, `migrateClaims`, `migrateChief`, `migrateGameId`, `migrateScribeSettlement`), and validates the full state against `gameStateSchema` (`src/engine/saveSchema.ts`).
   - `loadSave` in `src/ui/store.ts` purges legacy `v1`/`v2` keys and loads/upgrades `v3` saves, returning `null` on corrupt saves.

## Known constraints

- `hashState` (`src/engine/game.ts`) hashes `JSON.stringify(state)`, so it depends on object key order. Refactors must keep key order or regenerate the golden fixture and say why.
- `src/engine/types.ts` and `src/content/index.ts` are shared hubs: issues that add actions, state fields or content tend to touch the same files.
- Optional `GameState` fields differ from empty collections in saves and hashes.
- `standingWanted` in `src/sim/bots.ts` reads threat entries in `state.log`. Those are public; do not put hidden facts in them.

## Why These Libraries

| Need               | Choice                      | Why                                                                                           |
| ------------------ | --------------------------- | --------------------------------------------------------------------------------------------- |
| Build / dev        | Vite 8                      | Fast, standard, first-class TS                                                                |
| UI                 | React 19                    | Largest ecosystem, agents know it well, fine for document-style UI                            |
| PWA                | vite-plugin-pwa 2 (Workbox) | Zero-config manifest + offline service worker; installable on Android and macOS Chrome/Safari |
| One-file build     | vite-plugin-singlefile      | Share a playtest as one HTML file                                                             |
| RNG                | pure-rand 8                 | Seedable, serializable state (`getState` / `xoroshiro128plusFromState`), unbiased ranges      |
| Content validation | zod 4                       | Schemas double as TS types                                                                    |
| Tests              | Vitest 5 + fast-check 4     | Fast, Vite-native; property tests for invariants                                              |
| E2E                | Playwright                  | Same tool locally and in CI, mobile device profiles                                           |
| Lint/format        | Biome 2                     | One fast tool instead of ESLint + Prettier                                                    |
| Icons              | game-icons.net via Iconify  | 4,000+ CC BY game glyphs; we bundle only the ~30 we use (CREDITS.md)                           |
| Portraits          | DiceBear 9 (Lorelei style)  | Deterministic faces from a seed, offline, CC0 art (CREDITS.md)                                |

Narrative content uses our own small storylet format (briefings with conditions and weights, the
"quality-based narrative" pattern) rather than Ink, because outcomes must come from the simulation.
Ink (inkjs) remains a candidate for long scripted conversations later.

## Hosting

Cloudflare Pages, connected to the GitHub repo, deploys each push to `main` (D-026). The single-file build still serves playtests as a claude.ai artifact. There is no server.
