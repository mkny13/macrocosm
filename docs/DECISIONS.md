# Decisions

_Closed to new entries on 2026-11-29 (D-048 was the last). New decisions live in `docs/decisions/`, one file each, with the file name as the ID and no D-number._

_Append-only log. Newest at the bottom. Each entry: date, decision, why, alternatives, who decided.
Reverse a decision with a new entry that references the old one._

### D-001 · 2026-11-26 · Web app / PWA with Vite + React + TypeScript

**Why:** One codebase for Mac and Android, installable, offline; the UI is documents and choices, so
no game engine (Phaser, Pixi) is needed. React has the deepest ecosystem and is what coding agents
write most reliably. **Alternatives:** Svelte/Solid (smaller, less agent familiarity), Tauri/Capacitor
wrappers (can be added later around the same web build), Godot (wrong shape for a document UI).
**By:** Claude, pending Mike's veto.

### D-002 · 2026-11-26 · Pure deterministic engine, separate from UI

**Why:** Replays, saves, tests and balance simulation all depend on it; it also keeps a future LLM
layer from deciding outcomes. Enforced by `tests/purity.test.ts`. Pattern follows OpenFrontIO's core
simulation rules (no Math.random/Date, integers, validated intents). **By:** Claude.

### D-003 · 2026-11-26 · Own storylet format for briefings (zod-validated data), not Ink

**Why:** Outcomes must come from simulation state, and agents can add content as typed data.
Ink stays a candidate for long scripted conversations. **By:** Claude.

### D-004 · 2026-11-26 · pure-rand xoroshiro128plus for RNG

**Why:** Maintained, unbiased ranges, and its state can be read (`getState`) and restored
(`xoroshiro128plusFromState`), so RNG state lives inside the JSON save. **By:** Claude.

### D-005 · 2026-11-26 · LLM advisors (future) phrase but never decide

**Why:** Determinism, fairness and testability. Industry write-ups on LLM NPCs report that free-form
model control "nearly killed the fun"; the working pattern is rules-as-director, model-as-actor, with
schema-validated output. **By:** Claude; product details are Mike's call when M3 starts.

### D-006 · 2026-11-26 · Biome for lint/format; Vitest + fast-check; Playwright smoke

**Why:** Fewest tools for full coverage; same commands locally and in CI (`npm run verify`). **By:** Claude.

### D-007 · 2026-11-26 · Playtest via single-file build until hosting is decided

**Why:** The repo is private (free GitHub Pages unavailable). `npm run build:single` makes one HTML
file that can be shared as a private link or opened locally. CI uploads it as a build artifact.
**By:** Claude; hosting choice is an open question for Mike (ROADMAP).

### D-008 · 2026-11-26 · Initial balance bands

Sensible bot wins 20-70%, random bot at least 10 points lower, coups 2-40% of games, enforced in
`tests/engine/simulation.test.ts`. Measured at bootstrap: sensible 39%, random 11%, coups 10-16%.
**Why:** Keeps the game winnable but not trivial while content and rules churn. **By:** Claude.

### D-009 · 2026-11-26 · Mahler drives the backlog via GitHub issues

**Why:** Mahler's model is issue → isolated worktree → PR → CI → review → merge. The repo declares
its verify contract in `.mahler/project.toml`. **By:** Mike (Mahler is his orchestrator).

### D-010 · 2026-11-26 · Tone is dramatic; Mike's touchstones guide design

**Why:** Mike chose "dramatic" over grounded-historical or satirical, and named his favourites:
Risk, Final Fantasy Tactics, Panzer General, Civ 6, Catan, Dominion, D&D, Shadowrun, military history,
Stephenson, Orson Scott Card, Stross. Recorded in docs/VISION.md with what each implies; voice rules
in docs/WRITING.md. **By:** Mike.

### D-011 · 2026-11-26 · Language model is optional, free by default, and swappable

**Decision:** Multiple choice stays the backbone and the game must work fully offline with no model.
A language model, when added, is an optional layer behind one interface (`src/llm/provider.ts`)
with two jobs only: (1) phrase advisor dialogue from facts the engine supplies, and (2) map the
player's typed words onto the game's existing actions, asking for clarification when unsure. It
never decides outcomes (D-005). Default is free: an in-browser model (e.g. WebLLM) or a free API
tier; a paid API can plug in later without changing the game. Single player, for Mike only, so no
accounts or server are planned. **By:** Mike ("3, while keeping the door open for API or other
alternatives in the future").

### D-012 · 2026-11-26 · Visual layout: camp scene with the council chat docked beside it

**Decision:** The main view is an SVG camp seen from above (advisors as portraits around the fire,
tents, stores, warriors, the rival as rumor) with briefings as a chat panel on the right; on phones
the scene sits on top and the chat below. Art is reused open source: game-icons.net glyphs
(CC BY 3.0, bundled by `scripts/gen-icons.ts`) and DiceBear Lorelei portraits (CC0), credited in
CREDITS.md. Plain SVG + React, no canvas or game engine (keeps D-001). **Why:** Mike asked for "a
more visual ui with the chat on the side". **Alternatives:** a tile map (Pixi/Phaser) is heavier and
premature for one camp; it can come with the chiefdom map in M2. **By:** Mike (direction), Claude
(execution).

### D-013 · 2026-11-26 · One endless, dynastic campaign; triumphs instead of victories

**Decision:** No turn limit. One campaign from nomadic band to planetary government, played at
Mike's pace. The chief ages and dies; you continue as the heir, who must win the council again.
Milestones (uniting the clans, a city, a kingdom, each strategy's peaks) are triumphs you play past.
You lose only when your line ends or the people scatter. **Why:** Mike: "endless, if I choose play
it slow"; dynasty makes succession the recurring betrayal engine and fits the inherited-chief start.
**Alternatives:** era chapters of 30-45 minutes (rejected), short roguelike runs (rejected),
an ageless ruler (rejected). **By:** Mike (design interview, DESIGN.md 7.1, 7.3).

### D-014 · 2026-11-26 · Zoom out: hands-on when small, strategic through delegates when large

**Decision:** Every system starts tactical and direct and becomes strategic and delegated as the
polity grows. Fine-grained options disappear with scale. Turn length grows by era (season, then
year, then longer), declared by era content. **Why:** Mike's governing principle for the whole
game. **By:** Mike (DESIGN.md 7.2).

### D-015 · 2026-11-26 · Opening: an inherited chief of a nomadic band, with a council of two

**Decision:** Start as an inherited chief with a council that has history. The band is nomadic and
travels together; settling is the first great turning point. The council starts with an elder and
a hunter; the war leader and speaker arrive when first needed. Other clans are neighbours (trade,
marriage, joining, feuds), not only raiders. Two or three "voices of the people" have moods.
**Why:** Mike wants the first ten minutes to feel like Oregon Trail or Civ's opening turns:
survival and sustenance, introducing culture, tech, clan politics, environment and exploration
gradually, not only violence. A growing council is the tutorial. **Alternatives:** founder draft,
usurper start, settled start, all four advisors at once (all rejected for the default; a "full
council" start may come later). **By:** Mike (DESIGN.md 7.3, 7.4).

### D-016 · 2026-11-26 · The map is a graph of reported places, not a tile board

**Decision:** Geography is data: a graph of named places (nodes with true attributes like game,
water, shelter, danger, and who lives there) linked by routes (distance, hazards). The player sees
only the **believed** version, built from scouts' reports; arriving at a place reveals its truth.
Places live in `src/content` (zod-validated) and in `GameState` as true + believed records, same
pattern as `resources`/`believed`. The UI draws it as a hand-drawn-style SVG of reports. No tile
map, pathfinding or unit movement. **Why:** exploration through delegates is the core mechanic
applied to geography (Mike: yes to scouts and a believed map); a graph is enough for migration,
scouting and war fronts, stays pure and testable, and avoids a map that invites unit control.
**Alternatives:** hex/tile map with Pixi or Phaser (heavier, invites direct control; revisit only
if later eras need it). **By:** Claude (data model), Mike (the design).

### D-017 · 2026-11-26 · Coups are crises you play out; betrayal must be fair in hindsight

**Decision:** A coup that succeeds triggers a final crisis briefing (flee, fight, bargain) with odds
set by who actually stayed loyal; the reveal happens there. Every betrayal must be traceable to
clues the player had. **Why:** Mike chose the played-out crisis; hindsight fairness keeps betrayal
dramatic rather than arbitrary. **By:** Mike.

### D-018 · 2026-11-26 · Many strategies, each breeding its own traitors; war by objective, commander, leash

**Decision:** Conqueror, traders, religious centre, scientific leader, industrial powerhouse and
neutral diplomat must all be playable (more later). Each empowers a different group that becomes
your main risk. Strategies emerge from investment, not a menu. War is waged by choosing objective,
commander and leash (tight: obeys, can't adapt; loose: adapts, chases glory); both styles are valid,
and tactical choices fade with scale. **Why:** Mike wants Civ-style strategic variety; tying each
path to its own betrayal keeps variety inside the core mechanic. **By:** Mike.

### D-019 · 2026-11-26 · Truth is rare and costly; measures are only as good as institutions

**Decision:** Information channels grow by era, each biased. Certainty comes only from costly
sources (census, audit, seeing for yourself). Later "objective" measures (output, approval) carry a
hidden quality set by investment: strong bureaucracy makes them reliable, brutal totalitarianism
makes them flattering and empty. Personal journeys, with a regent left behind, begin only after
settling (in the tribal era the band moves together). **By:** Mike.

### D-020 · 2026-11-26 · Era changes and discoveries are decisions made through people

**Decision:** An era change is the player's choice once conditions are met, contested by the
council, and the political system is chosen at that moment; transitions are the most coup-prone
times. Discoveries come from advisors' pitches (coloured by their agendas) that you back or bury,
plus organic growth from what the band does. **Alternatives:** automatic era thresholds; a
Civ-style pick-from-tree. **By:** Mike.

### D-021 · 2026-11-26 · Real Earth setting; heirs only in later eras; succession follows the system

**Decision:** The world is real Earth: real geography, climate, animals and plants, and a believable
order of discoveries, with history diverging from the start and no real historical people. Places
content (D-016) uses real geography. Heirs do not matter early: in the tribal era the band acclaims
a successor when the chief dies and you continue as them; managed heirs arrive with hereditary
institutions. Succession generally follows the political system chosen at the last transition; the
democratic case is still under discussion (DESIGN.md 7.12). Amends D-013 ("dynasty" now means "a
line of rulers"). **By:** Mike.

### D-022 · 2026-11-26 · Democratic succession; opening in the Levant

**Decision:** In elective systems you play the mantle, not the person. Losing an election starts a
short, compressed opposition interlude until the next vote. A democratic leader may try to stay
past their term (the autocrat path), which empowers the security services as the next threat.
Chosen protégés do not betray your platform. The game opens in the Levant about 12,000 years ago.
**Alternatives:** keep playing as the state whoever wins; lose unless the party returns in time;
protégé betrayal (all rejected). **By:** Mike (DESIGN.md 7.4, 7.12).

### D-023 · 2026-11-26 · Distinct mechanics per domain, no dexterity, shared currencies

**Decision:** Politics, war, trade, exploration, diplomacy, faith and discovery may each have their
own decision shape (Sid Meier's Pirates! as the model for variety), but never action or reflex
mechanics. All domains resolve into the same shared currencies and pass through the delegation
pipeline, so they cross-affect holistically ("war is politics by other means"). Borrowing mechanics
from other games and books is fine; names, art and text stay original. How far each domain goes is
open (ROADMAP question 9). **By:** Mike.

### D-024 · 2026-11-26 · Briefings plus set pieces; the great hunt first

**Decision:** Briefings remain the backbone of every domain. A few set pieces carry the big moments
(the great hunt, a river crossing, a battle, a trade gathering, a council vote), each a short
multi-step decision scene with no dexterity. Set pieces shrink as the polity grows (tentative):
hands-on in the tribal era, a commander's dispatches with a couple of calls later. The great hunt
is the first set piece. **Alternatives:** a full mini-game per domain (too much to build and
balance, splits focus from delegation); one uniform briefing format (too flat). **By:** Mike.

### D-025 · 2026-11-26 · Balance bands evaluated over an 80-season horizon for endless play

**Decision:** With the removal of `MAX_TURNS` as an automatic loss condition (D-013), balance bands
and bot simulations are evaluated over an 80-season horizon. The sensible bot reaches the Gathering
of Clans triumph in 20-70% of runs within 80 seasons, the random bot achieves at least 10 percentage
points lower, and coup rates remain between 2-40%. Reaching the Gathering records a triumph and sets
`activeTriumph`, but play continues seamlessly after acknowledgment. **Why:** Eliminates the arbitrary
turn limit while retaining regression guardrails for tribal era progression and pacing. Amends D-008.
**By:** Claude (per Mike's design interview, D-013, issue #10).

### D-026 · 2026-11-26 · Cloudflare Pages hosting and PWA installability

**Decision:** Host production builds on Cloudflare Pages connected directly to the GitHub repo
(project `macrocosm`, production branch `main`, preset React/Vite, build command `npm run build`,
output `dist`, live at https://macrocosm.pages.dev). PWA manifest provides PNG icons (192x192,
512x512, 512x512 maskable, and apple-touch-icon) alongside SVG so the app installs as a standalone
PWA on Android, macOS, and iOS with offline service worker support. Supersedes D-007 (single-file
build remains available via `npm run build:single` and CI artifacts for offline/standalone sharing).
**Why:** Mike connected Cloudflare Pages for automatic deployments on push to `main` with a stable,
zero-maintenance HTTPS URL and installable app experience across devices. **By:** Mike (setup) and
Claude (PWA assets and configuration, issue #7).


### D-025 · 2026-11-26 · People are the heart: load, growth, motivators, memory, political appointments

**Decision:** Advisors get: a visible **load** with hidden capacity and **burnout** (stars get
stretched thin and fail); team effects of favouritism (jealousy, idle skill loss, perceived power);
**experience** that grows competence when you trust people with work they can do; failures of
people you visibly backed cost your standing. The single dark "agenda" becomes a hidden
**motivator** from a wider set (duty, kin, faith, craft, recognition, glory, wealth, power,
tradition), most of which are not dangerous; plus **hidden talents** revealed by opportunity,
one or two partly visible **quirks**, motives that change through events, and a short memory of
**debts and grudges**. New offices are filled from **candidates with backers**. Delegation scales up
from per-task assignment (band) to staffing, directing and replacing department heads (cabinet).
**Why:** Mike: getting advisors right is one of the keys to the game; every decision and assignment
should have pluses and minuses with second- and third-order effects on loyalty and performance;
not everyone should be someone you have to worry about. **Engine note:** these are new fields on
`Character` and new steps in the court phase, all data-driven; expect balance-band changes, each
logged here. **By:** Mike (design), Claude (structure).

### D-026 · 2026-11-26 · The first settled era

**Decision:** Settling makes turns years and land the economy (fields, herds, storage, a few
lasting builds). The prototype offers three first political systems: council of elders, hereditary
chief, rule by the shrine. Whether everyone settles is a roll with a range of outcomes; leavers
become a neighbour with a grudge. Staying put brings crowding sickness, land and water quarrels,
inescapable bad harvests, and raiders who know where you live. Every system must scale up and carry
long-term consequences. **By:** Mike.

### D-027 · 2026-11-26 · Motives change; departments get priorities and resources; the leash is read, not set

**Decision:** Advisors' motives change through events (arcs). In cabinet-scale play the player
directs departments with priorities and resources. Latitude ("leash") is never an explicit control:
each subordinate infers it from how specific your goals are and how you respond to initiative and
deviation (rebukes, praise, overruling), filtered by their quirks. This refines D-018: war's tight
and loose leash are how a commander reads you, not a switch on the order. **By:** Mike.

### D-028 · 2026-11-26 · Council of two start with office arrivals and seeded backstory

**Decision:** Start game with 2 advisors (Keeper of Lore and Hunt Master), seeding one of three
backstory flags (`predecessor_favoured_hunter`, `elder_owed_a_debt`, `elder_resented_predecessor`).
War Leader and Speaker to Strangers arrive dynamically at season end upon threat/parley condition triggers
defined in content data (`ARRIVALS`). Briefings filter by living presenters; camp SVG scales across 2-4 advisors.
Balance simulation with 500 sensible bot playthroughs (measured at commit efc5d9b) confirms 36.0% win rate and 19.2% coup rate, well within
the D-008 contract bands. **Why:** Mike's vision for an inherited chief opening where the growing council
acts as a tutorial introducing systems one at a time (D-015, #11). **By:** Claude.

### D-029 · 2026-11-26 · Load, burnout, growth, and team effects (issue #39)

**Decision:** Advisors track visible `load` and hidden `capacity` (2-3), `fatigue` (0-100), `burnout`,
`idleSeasons`, and `experience`.
1. **Load and Burnout:** Overloading past capacity penalizes effective competence (-10 per excess task).
   Fatigue > 50 inflicts -10 competence; fatigue >= 75 or 2 consecutive overloaded seasons triggers burnout
   (-20 competence and loyalty penalty). Resting at `load === 0` drops fatigue by 35/season; 1-2 seasons of
   rest clears burnout. Load decays at season end (`floor(load / 2)`).
2. **Team effects & Idling:** Passed-over rivals (`load === 0` while rival has `load >= 2`) lose 4 favor and
   resent the favourite. Concentrating 3+ matters on an advisor adds 2 fear across the council. Advisors
   idle for 3+ seasons suffer competence decay (-1/season) and loyalty decay (-2/season).
3. **Growth & Trust:** In-domain successes grant 1 experience (milestone every 2 exp permanently increases
   competence by +1, capped at 95). Stretch tasks (difficulty > competence) grant double experience (+2 exp).
4. **Backing costs:** Heavily backed advisors (`load >= 2` or `favor >= 20`) who fail an order reduce cohesion
   by 4 and deduct 5 favor from other living council members.
5. **Visibility:** Load is visible ("carrying N matters") on delegate buttons and the advisor dossier sheet;
   fatigue and capacity remain hidden, revealed only through qualitative behavioral phrases.
6. **Balance:** `sensibleBot` stays within 80-season balance bands (20-70% wins, 2-40% coups), achieving 28.7%
   Gathering wins and 21.3% coups over 150 games. `favouriteBot` (delegating everything to the single highest-perceived
   advisor) severely underperforms at 12.7% Gathering wins and 56.0% coups due to burnout and team backlash.
**Why:** Systemic consequences for delegation choices per DESIGN.md 7.14 and D-025. **By:** Claude.

### D-030 · 2026-11-26 · Migration: stay or move (issue #22)

**Decision:** `world.travel?: { to, seasonsLeft }` and per-place `baseGame`/`seasonsStayed` on the true
place record. `GameState.version` bumped to 3 (older saves are reset by `isCurrentSave`). The "Break camp?"
briefing sets `routeOptions: true`; its options are built when drawn (`src/engine/migration.ts`) and stored on
`Pending.options`. Constants: `DAYS_PER_SEASON = 4`, `ROAD_FOOD_COST = 3`, depletion 1/season to floor 35,
recovery 1/season. **Balance:** first tries (depletion 5, road cost 10, briefing weight 8) collapsed bands
(Gathering 2.7% over 150 games), because staying and travelling both cut food while the new briefing took a
slot from other matters. Tuned to a gentler wear-out and briefing weight 4; sensible bot reaches 27.3%
Gathering and 16.7% coups over 150 games (80-season horizon), inside the existing bands, so the bands are
unchanged. `tests/engine/game.test.ts` was edited in two places: the version assertion (2 to 3) and the
misunderstood-order check, which now accepts route briefings' built `move:` options. **By:** Claude.

### D-031 · 2026-11-26 · Motivators and hidden talents: not every advisor is a threat (issue #38)

**Decision:** Replace the 4 dark agendas (`glory`, `wealth`, `tradition`, `power`) with 9 hidden
**motivators** (`duty`, `kin`, `faith`, `craft`, `recognition`, `glory`, `wealth`, `power`, `tradition`).
1. **Classification & Generation:** ~50% of generated characters receive non-threatening motivators
   (`duty`, `kin`, `faith`, `craft`, `recognition`).
2. **Diversion:** Advisors driven by `duty` or `craft` never divert orders for self-interest (0% diversion
   chance in delegation odds). Other motivators divert only when tempted or restless.
3. **Hidden Talents:** Each character rolls 1 hidden talent in an office outside their primary office
   (`Character.talents`). Tasking an advisor in their talent domain waives the out-of-office competence
   penalty. Doing so reveals the talent (`Character.perceived.talents`) and logs an impression note
   ("Who knew {name} could {domain}?").
4. **Treatment Reactions & Plotting:** Recognition advisors gain increased loyalty (+8 vs +3) and favor (+20 vs +10)
   on praise. Duty and craft advisors never plot coups (`plotting` stays 0).
5. **Impression & Truth:** Demeanor hints (`MOTIVATOR_HINT`) provide behavioral flavor without leaking hidden
   truth; game-over screen reveals the true motivator and all talents.
6. **Balance:** Evaluated across 500 sensible bot playthroughs over an 80-season horizon: Gathering 28.4%
   (contract band 20-70%), coups 9.0% (contract band 2-40%), average turns 51.1. Diversions drop to 4.1% per order,
   making the council feel diverse and believable rather than universally treacherous.
**Why:** Realizes Mike's design principle from DESIGN.md 7.14 and D-025 that people are the heart of the game
and not everyone is an adversary waiting to betray you. **By:** Claude.

### D-032 · 2026-11-26 · Travel lifecycle across turns and immutable arrival snapshot (issue #24)

**Decision:**
1. **Travel lifecycle and single- vs. multi-season movement:** Single-season moves (1–4 days) resolve and arrive within the same `endSeason` tick: `resolveOrders` initiates travel (`handleMigrationOrder` sets `world.travel = { to, seasonsLeft: 1 }`), standard seasonal upkeep and place depletion run, and `processTravel` decrements `seasonsLeft` to 0, sets `world.here = to`, and clears `world.travel = undefined`. For routes requiring > 1 season, multi-season travel lifecycle across turns is supported (`world.travel` persists across seasons, UI displays the on-the-road `Scene` view with remaining seasons, and `processTravel` deducts `ROAD_FOOD_COST` each season). An earlier attempt to force single-season moves to pause on the road across seasons with zero food upkeep was reverted to base `src/engine/game.ts` to prevent starvation regressions (single-season journey pacing is tracked separately in issue #53).
2. **Immutable arrival mismatch comparison:** At arrival, `processTravel` records `revealedTraits` alongside `priorBelief` on the arrival `LogEntry`. `CouncilChat` compares `priorBelief` directly against `revealedTraits` snapshot rather than live mutable `state.world.believed[state.world.here].traits`. This prevents later local resource depletion or subsequent migrations from falsely triggering or recomputing arrival mismatch lines.
**Why:** Fixes blocking review issues on #24 by establishing the immutable arrival snapshot to eliminate false trait mismatch lines after place depletion, and supports multi-season travel engine foundation while keeping standard 1-season resolution order intact to avoid starvation regressions. **By:** Gemini.

### D-033 · 2026-11-26 · Environmental changes: herds, weather, sickness and fire by season and place (issue #16)

**Decision:**
1. **Content schema (`src/content/schema.ts`):** `environmentEventSchema` specifying `id`, `title`, `weight`, condition object `when` (`seasons`, `placeKinds`, `minPlaceTraits`, `maxPlaceTraits`, `requiresFlags`, `forbidsFlags`, `minResources`, `maxResources`), `reporter?: Office`, `flavorText`, `effects` (`resources`, `placeTraits`, `flags`), and optional `followUpBriefingId`.
2. **Levant ~12,000 BP environment events (`src/content/environment.ts`):** 10 hand-authored environmental events (summer drought, winter freeze, band fever, grass fire, herds moving on, wild cereal harvest, aurochs arrival, wadi flash flood, spring melt, dark swarm). 5 events connect to follow-up decision briefings in `state.pending` (`drought-water-crisis`, `winter-freeze-hardship`, `fever-in-the-camp`, `grass-fire-approaching`, `herds-depart-valley`) that present active trade-off orders rather than silent stat changes.
3. **Engine resolution (`src/engine/environment.ts`):** `resolveEnvironment(state, rng)` resolves seasonal events during `endSeason` (40% chance/season, ~1.6 events/year). It matches conditions against current season, place kind, and place traits, modifies ground truth resources and current place traits, and queues any follow-up briefing in `state.pending` for the upcoming turn. `grass-fire` and `grass-fire-approaching` are reported and presented by the Huntmaster (`huntmaster`), ensuring starting council availability from turn 0. Furthermore, `presenterOf` falls back to any living council member so that no unanswered briefing is ever silently discarded.
4. **Fog of court & advisor shading:** When a crisis event causes resource losses, a living advisor holding the reporter office may shade losses in `state.believed` if dishonest or fearful (`rng.chance(((100 - honesty) * 6) / 10 + fear / 3)`), recording a resolution with `lied: true` that winter census can uncover.
5. **Balance tuning & hazard accounting:** In bootstrap, rival clan raids caused over 60% of all player collapses. Tuned raid frequency (`(rivalStrength - defense) * 0.8 + 1`), raid rival strength reduction (-4), and plunder caps (`rivalStrength * 0.5` food, `rivalStrength / 8` pop), while unrepelled raid tracking in `scripts/simulate.ts` accounts for both truthful and dishonest raid reports.
6. **Balance report (`npm run simulate -- 500 sensible`):**
   - Sensible bot Gathering win-rate: **50.4%** (within 20%–70% contract band).
   - Coups: **8.8%** (within 2%–40% contract band).
   - Loss hazard distribution (174 total losses): raids **48.9%** (meets <= 50% threshold), starvation/drought **23.6%**, scattering/cohesion loss **2.3%**, coups **25.3%**.
   - Defeats are distributed across varied environmental and clan hazards rather than dominated by rival raids.
**Why:** Realizes Mike's design vision from the 2026-11-26 interview that opening survival must come from the land as well as clan warfare ("Oregon Trail" feel). **By:** Gemini.

### D-034 · 2026-11-26 · Scouts: send someone to look, and believe (or doubt) what they bring back (issue #14)

**Decision:**
1. **Briefing and schema (`src/content/schema.ts`, `src/content/tribal.ts`):** `scoutOptions: z.boolean().default(false)` added to `briefingSchema`. The recurring "What lies beyond the ridge?" (`scouts`) briefing is presented by the Huntmaster (`huntmaster`, weight 5) with `scoutOptions: true`.
2. **Dynamic scout options (`src/engine/scouting.ts`):** When drawn, `generateScoutOptions(state)` builds a `hold` option plus dynamic `scout:<placeId>` options for reachable unrevealed neighbouring places from `state.world.here` (or from the frontier of revealed places when all immediate neighbours are known).
3. **Report distortion and agendas:** Scout reports pass through the delegation pipeline (`src/engine/resolve.ts`):
   - An honest competent scout (`outcome === 'success'`, `lied === false`) reports ground truth traits (`game`, `water`, `shelter`, `danger`) exactly.
   - An honest partial/failure scout (`outcome === 'partial' | 'failure'`, `lied === false`) reports degraded/fuzzed traits without agenda skew.
   - A lying scout (`lied === true`) claims success while hiding bad results and distorts reported traits according to secret agenda:
     - `glory`: inflates `game` (+20..+35) and downplays `danger` (-15..-25).
     - `wealth`: inflates `game` (+15..+30) and `water` (+15..+25).
     - `tradition`: inflates `danger` (+20..+35) and deflates `game` (-15..-25).
     - `power`: inflates `danger` (+25..+40) and inflates `shelter` (+10..+20).
4. **Misunderstanding:** A misunderstood order (`misunderstood === true`) causes the delegate to scout an alternate neighbouring destination instead of the commanded target while reporting what they found there as the commanded target.
5. **Exposure upon arrival:** Arriving at a place where a scout lied (`revealPlace`) exposes the lie with 55% probability. Exposure deducts 15 from `perceived.honesty` (and 12 from `perceived.loyalty` if diverted) and logs an exposure report.
6. **Balance report (`npm run simulate -- 500 sensible`):**
   - Sensible bot Gathering win-rate: **44.8%** (within 20%–70% contract band).
   - Coups: **13.0%** (within 2%–40% contract band).
   - Per order rates: lied=12.3%, misunderstood=15.4%, diverted=4.2%.
   - Average turns: 67.8.
   - Loss hazards (203 losses): raids 44.3%, starvation/drought 23.2%, coups 32.0%, scattering 0.5%.
7. **Existing test update:** `tests/engine/game.test.ts` dynamic briefing assertion was extended to match `/^(hold|scout:)/` when `b.scoutOptions` is true, following the same pattern established in D-030 for `b.routeOptions`.
**Why:** Exploration through delegates is the core mechanic applied to geography (D-016, DESIGN.md 7.4). **By:** Gemini.

### D-035 · 2026-11-26 · Scouting review fixes: destination report, active travel RNG, single exposure, and save compatibility

**Decision:**
1. **Misunderstood report destination (`src/engine/text.ts`):** `reportText` identifies scouting resolutions by checking whether either `orderedOptionId` or `executedOptionId` starts with `scout:`. It reports the commanded target option (`orderedOptionId`), looks up the belief stored under that commanded target, and renders the reported traits so the player sees what the scout claims about the ordered place.
2. **Active season RNG on travel arrival (`src/engine/migration.ts`, `src/engine/game.ts`):** `processTravel(state, rng)` receives the active season `Rng` from `endSeason(state, rng)` and passes it to `revealPlace(state, destination, undefined, rng)`. This guarantees arrival exposure checks use the continuously advanced active season RNG rather than falling back to stale start-of-season RNG state, ensuring an independent 55% exposure chance across all scenarios.
3. **Single exposure guarantee between winter census and arrival (`src/engine/game.ts`, `src/engine/scouting.ts`):** When winter census exposes a lying scout resolution, it marks the corresponding map belief `state.world.believed[placeId].exposed = true`. Symmetrically, `exposeScoutLie` checks if either `belief.exposed` or `res?.exposed` is true before rolling, and marks both exposed on success. This prevents any lie from penalizing perceived honesty twice or producing duplicate exposure announcements.
4. **Pre-update save compatibility (`src/content/tribal.ts`):** The `scouts` briefing retains legacy `send` and `stay` options alongside dynamic scouting options. Saves created prior to dynamic `scoutOptions` resolve pending `send` orders cleanly without throwing `Option send not in scouts`. Newly drawn briefings continue to dynamically receive `hold` and `scout:<placeId>` via `generateScoutOptions`.
**Why:** Fixes blocking review issues on #14. **By:** Gemini.

### D-036 · 2026-11-26 · Map of reports: paper chart of believed Levant geography and strict data isolation (issue #13)

**Decision:**
1. **Paper chart visual language (`src/ui/components/MapOfReports.tsx`, `src/ui/styles.css`):**
   - The map renders as a pure SVG chart (viewBox `0 0 1000 620`), styled with antique parchment colors (`--paper`, `--paper-edge`, `--ink`, `--muted`).
   - It is intentionally designed as an expedition chart of rumours and spoken reports rather than a strategy game board: no dragging, no unit tokens, and no tile grids (following Mike's design direction and D-016).
   - Known places are positioned deterministically via `PLACE_COORDS` reflecting real Levant geography (coastal dunes, flint hills, oak ridge, cedar pass, cane spring, fertile terrace, shaded gorge, freshwater sea, basalt valley, long river ford, salt flats, gazelle steppe).
   - Known places render as circular nodes with kind-appropriate glyphs (`hills`, `pine-tree`, `sprout`, `deer`, `fog`, `fishing`) and their believed name.
   - Connecting routes between known places are rendered as dashed lines (`stroke-dasharray="4 4"`). For connections leading to unrevealed places, dashed stubs fade into blank parchment to represent uncertainty and unexplored frontier.
   - The band's current location (`state.world.here`) is visibly distinguished with a campfire marker badge and a "Camp" label.
2. **Interactive report inspection:**
   - Clicking or keyboard-activating a place node opens a report card showing the place's name, kind description, qualitative trait impressions (e.g. "plenty of game", "fresh springs", "caves and overhangs", "quiet lands"), and source attribution ("Reported by <Name>, <Season> of year <Year>", "Observed upon arrival, <Season> of year <Year>", or "Known from ancestral memory" for initial beliefs).
3. **Strict data isolation:**
   - `MapOfReports` accepts only `believed: Record<string, PlaceBelief | undefined>`, `here: string`, `characters: Character[]`, and `turn: number`. Ground truth (`state.world.places`) is never passed to or accessed by the component, preventing any truth leakage into the player's view.
4. **App view toggle (`src/ui/App.tsx`):**
   - The topbar provides an accessible ARIA tablist toggle (`[Camp] [Map of reports]`) switching between the camp scene and the map of reports without interrupting council chat, pending briefings, or active game state.
   - On desktop, `CouncilChat` remains docked beside the map; on mobile, the view stacks vertically, places offer comfortable 44px tap targets and legible labels, and the topbar toggle collapses cleanly to fit even 320px screens without horizontal overflow.
**Why:** Mike: "a map of 'the world as you've been told', never a board you move pieces on" (design interview 2026-11-26). **By:** Gemini.

### D-037 · 2026-11-27 · Road hazards are walked; the march leader steers (issue #23)

**Decision:** Hazard briefings are content (`when.hazard` matches the current route's `hazards`), drawn first while
travelling. Routes whose hazards have a briefing start their trip with `startedTurn`, and `processTravel` skips the
departure season so the band is really on the road when the briefing is drawn; hazard-free routes keep the old
single-season arrival. `world.travel.leaderId` stores the march leader and is the default delegate for hazards.
A diverted move picks a known neighbour of the target by the leader's motivator (via `Rng`). **Why:** every route is
one season long, so without the extra road season a hazard could never come up; keeping safe roads unchanged
leaves the balance bands intact (simulation test green, no band moved). The UI test for same-end-season arrival now
uses a hazard-free route (`fertile-terrace`) because `salt-flats` carries hazards. **By:** Claude.

### D-038 · 2026-11-27 · Political appointments: choose from candidates with backers when an office opens (issue #41)

**Decision:**
1. **Vacancy lifecycle:** When an advisor is banished, executed following a failed coup, or a new office arrives dynamically, the office remains vacant rather than instantly generating a replacement. Pending appointment briefings (`appoint-${office}`) present 2–3 candidates with distinct backers (living advisors or clan factions: Clan Elders, Hearth Keepers, Hunters of the Ridge, Young Warriors, Gatherers and Foragers).
2. **Impression descriptors and concealed traits:** Each candidate shows 1–2 word impression descriptors describing background and demeanor (e.g. "seasoned", "plain-spoken", "bold", "watchful") generated deterministically without exposing numeric stats (`competence`, `loyalty`, `ambition`, `honesty`).
3. **Political consequences of appointment:**
   - Appointing candidate A increases candidate A's backer favor (+8, within +5 to +10) if advisor-backed, or increases clan cohesion (+5) if faction-backed.
   - Rival living advisor backers lose favor (-8, within -5 to -10), and disappointed factions shift clan cohesion (-2).
   - Appointed advisor receives a starting loyalty bonus (+8, within +5 to +10) toward the ruler.
4. **Out-of-office competence penalty:** When an order's primary delegate office is vacant, other advisors assigned to it incur a -25 competence penalty (even if listed as secondary allowed delegate), unless waived by hidden domain talent.
5. **Bot integration & balance:** `randomBot` and `sensibleBot` recognize pending appointments so automated simulations proceed cleanly. SensibleBot politically prioritizes candidates backed by advisors with lowest favor or boosts low cohesion. Headless balance runs (`npm run simulate -- 500 sensible`) confirm win rate (41.8%–44.6%) and coup rate (10.8%–15.0%) remain strictly within contract bands (20%–70% win, 2%–40% coup).
**Why:** Mike: "when an office opens, you choose from two or three candidates, each backed by someone" (DESIGN.md 7.14, D-025). Appointing is political, not a stats menu. **By:** Gemini.

### D-039 · 2026-11-27 · Standing orders: engine, content and save support (issue #100)

**Decision:**
1. **Per-advisor standing agenda (DESIGN 7.5):** Standing orders are the per-advisor form of the standing agenda: lasting directives assigned to council members that resolve every season until revoked.
2. **Deterministic delegation resolution:** Each active standing order resolves per season through the delegation odds pipeline (`effectiveCompetence`, loyalty/diversion, honesty vs fear for lying, fatigue and burnout). True effects apply to reality and holder stats, while reported effects adjust player-believed resources and log entries.
3. **Zero RNG draw when empty:** When no standing orders are active, `endSeason` draws zero extra RNG calls, preserving 100% determinism for seeded games and retaining existing simulation balance bands.
4. **Content as data:** Directives are declared in `src/content/standing.ts` and validated via `standingDirectiveSchema` in `src/content/schema.ts`. Seven initial tribal directives cover stores rationing, camp hunting, ridgeline scouting, night guard, advisor surveillance, hunter training, and stranger diplomacy. The engine (`src/engine/standing.ts`) remains generic with no directive-ID branching.
5. **Save compatibility:** Version-3 saves lacking `standing` default to `[]` on load, maintaining full backwards compatibility.
**Why:** Lasting directives empower strategic executive rule through advisors without adding micro-management or altering existing balance bands. **By:** Gemini.

### D-040 · 2026-11-27 · Generic set-piece schema and the Great Hunt engine (issue #28)

**Decision:**
1. **Generic set-piece schema:** Set pieces are multi-step decision scenes authored as data (`src/content/schema.ts`, `src/content/setpieces.ts`) validated with zod (`setPieceDefSchema`, `setPieceStepSchema`, `setPieceOptionSchema`). Future river crossings, battles, and council votes will reuse this generic schema.
2. **The Great Hunt (`the-great-hunt`):** The first set piece, triggering once per year during season transition in late summer or autumn (`when: { seasons: [1, 2] }`) when tribal era conditions are met. It consists of 3 steps:
   - Step 1 (Quarry and ground): Options derived from believed place traits (`world.believed[world.here].traits`) presented alongside the hunter's counsel (which may be inaccurate or shaded based on honesty).
   - Step 2 (Plan and risky role): Tactical plans (ambush, drive, long chase) where either an advisor or the chief personally can take the lead risky role.
   - Step 3 (Resolution sequence): Resolves through the delegation pipeline into shared currencies (food, casualties/injuries, cohesion, advisor power/favor/ambition).
3. **Delegation pipeline & chief risk:**
   - If the chief personally takes the risky role, success yields a large cohesion boost (+12 cohesion), but partial or failed execution carries an injury risk (`chief-injured` flag).
   - If an advisor takes the lead, they gain power, favor, and ambition on success, but may divert or misunderstand based on their motivator and clarity.
   - Hunter honesty governs reporting: a dishonest huntmaster may exaggerate the kill size in `state.believed.food` compared to true `state.resources.food`, setting up winter census exposure.
4. **Engine state, immutability, and bot play:** `GameState` tracks active set pieces via `setPiece?: ActiveSetPiece` (`defId`, `stepIndex`, `choices`, `resolution`). Actions advance deterministically via `{ type: 'setPieceChoice', stepIndex, optionId, roleCharacterId }`, and invalid actions return state unchanged. If the season ends while a set piece is unresolved, the engine resolves it automatically through the delegation pipeline (the huntmaster takes command), preventing the hunt from being skipped without resolution. Bots evaluate active set pieces and advance through all steps so simulations make progress without stalling.
**Why:** Mike: "briefings stay the backbone, plus a few set pieces for big moments ... the great hunt comes first ... holistic cross-effects into shared currencies" (DESIGN.md 7.13, D-023, D-024). **By:** Gemini.




### D-041 · 2026-11-28 · Travel-pacing contract: every move is walked (issue #53)

**Decision:**
1. **Every move spends at least one season on the road.** A successful (or partial) `move:` order sets
   `world.travel` with `startedTurn` for every route, not only hazardous ones (amends D-037). The departure
   season is spent in camp: normal camp food production, and `processTravel` skips it.
2. **Route length:** routes of 1–4 days take 1 season on the road (`travelSeasons`), so an adjacent move ordered
   in season T is on the road during T+1 and arrives at the start of T+2. Long or difficult crossings (the mountain
   pass to `cedar-pass` from `oak-ridge` and `basalt-valley`, and the desert crossing `long-river-ford` ↔
   `salt-flats`) are 6 days, so 2 seasons on the road.
3. **On the road:** the scene shows the road view (no campfire), the band produces 0 food, `ROAD_FOOD_COST`
   applies each road season, and road hazard briefings can fire.
4. **Balance:** bot win/coup rates stay inside the D-008 / D-025 bands with `ROAD_FOOD_COST` unchanged; no band moved.
**Why:** Mike (issue #53): "Every move spends at least one season on the road ... Keep the simulation balance within
the D-008 bands. If it drifts out, adjust route days or road costs, not the bands." Previously a safe 1-season move
left and arrived in the same end-season, so the road view never showed in normal play. **By:** Claude.

### D-042 · 2026-11-28 · Golden determinism guard and max_parallel concurrency policy (issue #131)

**Decision:**
1. **Golden determinism guard (`tests/engine/golden.test.ts`):** Replays a fixed suite of 15 bot and seed combinations (3 bots × 5 seeds for 40 seasons) and asserts that the `hashState` sequence after each `endSeason` strictly equals the committed fixture `tests/engine/__fixtures__/golden-hashes.json`.
2. **Fixture immutability contract:** The golden fixture may be regenerated (`UPDATE_GOLDEN=1`) only by a PR that explicitly intends to change gameplay or simulation balance, and the PR body must document why. All refactoring PRs under issue #117 (sub-issues #132–#135) must keep the fixture byte-identical.
3. **`max_parallel = 1` concurrency constraint:** Retain `max_parallel = 1` in `~/.mahler/config.toml` until the monolithic `src/engine/game.ts` season pipeline (#132) and character lifecycle (#133) refactors are merged.
4. **Target `max_parallel = 2`:** Once #132, #133, and #135 (theme-split for `tribal.ts`) land, raise `max_parallel` to 2. Decoupling the engine pipeline and content files removes the `game.ts` and `tribal.ts` merge bottlenecks, allowing independent engine and content issues to build in parallel without file overlap serialization.
**Why:** Lock current simulation behavior prior to structural refactoring (#117); prevent worktree collisions across Mahler agents. **By:** Claude.

### D-043 · 2026-11-28 · Explicit save-version contract and load schema validation (issue #134)

**Decision:**
1. **Explicit version and migration pipeline:** `src/engine/save.ts` defines `SAVE_VERSION = 3` and an ordered `MIGRATIONS` array of `(raw: unknown) => unknown` steps. Today it holds one step: the in-place v3 upgrade (backfilling `motivator`, `talents`, `perceived.talents`, and `standing`).
2. **Full schema validation on load:** `src/engine/saveSchema.ts` declares `gameStateSchema` mirroring `src/engine/types.ts` with integer validation (`z.number().int()`). `upgradeSave` checks the save version, executes `MIGRATIONS`, validates with `gameStateSchema.safeParse`, and returns the validated state (preserving key order for identical `hashState`) or `null` if invalid.
3. **Compatibility rule:** A new optional field needs a default in a migration step; a breaking shape change bumps `SAVE_VERSION` and adds a step.
**Why:** Prevent corrupted or hand-edited `localStorage` saves from reaching `reduce` with invalid shapes while ensuring every game-produced save loads to an identical `hashState`. **By:** Gemini.

### D-044 · 2026-11-28 · Audiences: conversation is the default when a model is available (issue #152, part of #151)

**Decision:** Free-text conversation with advisors ("audiences"), voiced by Claude through the
claude.ai artifact `sample` capability, so calls run on Mike's own Claude plan with no API key.
**When a model is present (`window.claude`), talking is the default way to deal with advisors**
(owner decision 2026-11-28): each matter leads with "Speak to <presenter>", the advisor dossier leads
with "Speak with <name>", and the council panel offers "Talk to the council"; the old option buttons
stay one tap away as "Give a plain order instead", and Banish stays a button. With no model (the
offline PWA at macrocosm.pages.dev) there is no talk UI at all and the game plays exactly as before.
D-005 and D-011 still hold: the LLM phrases and acts only through `reduce`; the engine decides. The
engine writes a private brief per talk (true traits in words, hidden motivator and talents,
plotting, unexposed lies, true vs. believed stores, pending matters with ids); the model improvises
talk, opinion and texture but changes the game only through two page tools, `give_order` (a matter
id and one of its option ids) and `treat` (spends attention). Each builds an engine `Action` and runs
it through `reduce`; a refused action is reported back to the model as refused. One call voices every
advisor present (speeches marked `[[advisor_id]]`), each with a fixed manner of speech
(`src/llm/persona.ts`, no two alike). Code: `src/llm/sample.ts`, `persona.ts`, `audience.ts`,
`src/ui/components/Audience.tsx`. Transcripts live in `localStorage` only and are not part of
`GameState`, so saves, replays and balance are untouched. A briefing that already has an order (given
in an audience) shows that order in the council instead of asking again.
**Why:** Mike found the question/answer/repeat loop formulaic and wants personas and real
conversation, with non-determinism as a feature "so long as it has some rails". No API credits; the
artifact route costs nothing extra. Supersedes the core of PR #57. **Not here:** free instructions and
own-way orders, the judge, the chronicle (`remember`) and ventures land in their own entries later.
**Open:** rate limits during long audiences on the Android app are unverified. **By:** Mike
(direction), Claude (design).

### D-045 · 2026-11-27 · North star: an improvising "mind game", with a hidden purpose

**Decision:** The LLM layer aims at a simplified (no 3D, no open world) version of the adaptive mind
game in *Ender's Game*: the player can take the game in directions no content planned, and Claude
improvises with them, while the engine keeps the rails (D-044: the engine directs, the model acts, and
every change goes through `reduce`). Longer term the game carries a hidden purpose: what works in the
game should be what works in real management, leadership, politics and international relations,
worked in through outcomes and character reactions, never as lessons. **Why:** Mike, 2026-11-27, after
playing the council talk: "what I'm really hoping for" is that game; and "similar to how the Ender's
Game game had an ulterior purpose ... subtly, invisibly, work in actual best practices".
**Consequences:** new LLM features are judged by whether they let the player go somewhere unplanned;
judge rules and content should cite the real practice they model. Recorded in VISION.md "The mind
game". **By:** Mike.

**Amendment 2026-11-27 (no single right answer).** Mike: the hidden-purpose principles must not be one
framework per area; these are contested fields, and one framework would make the game easy to game,
predictable and one-track. Real practice enters as competing theories: held by advisors and rivals as
worldviews, made true or false per game by hidden conditions, weighed by several lenses with a hidden
per-game lean, with real tensions left unresolved. What the game rewards is reading the situation.
**By:** Mike.

### D-046 · 2026-11-28 · The layout grows with the polity; a "look" control instead of layout overrides

**Decision:**
1. **Layout presets by stage, derived from the era.** The UI is one app shell with layout presets: the
   fire (tribal band), the hall (chiefdom / first settlement), the court (city-state / kingdom), the desk
   (empire and beyond). The preset is a pure UI function of `state.era` (`stageOf(era)`), never stored in
   `GameState`, so loading a save always shows the right layout and the engine is untouched. Until the hall
   preset exists, every era maps to the fire.
2. **Shared building blocks in every stage:** status bar, agenda, conversation panel, `Tip`, End the
   season. Stages change arrangement and emphasis, not controls. Phones keep the same bottom-tab slots.
3. **Shifts only at an era change**, narrated by the era/Triumph screen and followed by a one-time,
   skippable tour of what moved. A collapse to a smaller polity drops back to the smaller preset. Never a
   shift mid-season or by advisor count.
4. **No layout override.** Instead every stage has a "look" control that shows the scene or map full
   screen. Every stage pairs text with visuals; no stage is text only.
5. **The hall is its own preset**, built with M4; the court and desk are built when their eras exist (M6+).

**Why:** Mike, 2026-11-28: "How about the layout shifts as the game's era and complexity grows?" It applies
DESIGN 7.2 (zoom out) to the screen: a band chief sees the camp, an emperor sees faces and dispatches. Mike
chose the hall as its own stage, visuals with the text in every stage, and the "look" control over
pinning old layouts (option 3 of 3, 2026-11-28). Details and audit: docs/UI_PLAN.md. **By:** Claude.

### D-047 · 2026-11-28 · Debts, grudges and quirks: advisors remember what you did (issue #40)

**Decision:**
1. **Declarative Quirks & Demeanor:** Each advisor rolls 1–2 distinct quirks from `ALL_QUIRKS` (`'proud' | 'cautious' | 'pious' | 'greedy' | 'vengeful' | 'soft-hearted'`), declared in `src/content/quirks.ts` with demeanor hints and behavioral modifiers. Behavioral differences are driven completely by data tables (`QUIRKS`), avoiding hardcoded branching:
   - `proud`: suffers higher loyalty loss (-8 vs -4) and higher grudge weight (5 vs 3) when rebuked.
   - `cautious`: reduces rash plot discontent (-15) and plot odds.
   - `pious`: respects sacred traditions and ancestors.
   - `greedy`: increased diversion chance (+10) and demands more reward favor (+5).
   - `vengeful`: holds grudges twice as long (decay at half-rate) and has a 2.5x multiplier for whispering false accusations against rivals when holding a grudge.
   - `soft-hearted`: suffers loyalty loss (-8), fear spike (+6 extra), and forms a grudge memory when witnessing an advisor banished.
2. **Short memory of debts and grudges:** Advisors record memories of kind `rebuked`, `praised`, `rewarded`, `passed_over`, `credit_taken`, and `betrayed` with base weights and plain-language summaries.
   - Ruler treatments create debts (praise, reward) and grudges (rebuke, banishment impact on soft-hearted witnesses).
   - Domain rivalry: passed-over domain rivals gain a grudge memory (`"{rival} took credit for my domain"`).
   - Successful delegation generates positive debt memories toward the ruler (`"You trusted my counsel on..."`).
3. **Capacity cap and deterministic decay:**
   - Strict capacity limit of 6 memories per character. When capacity is exceeded, memories are pruned deterministically by lowest weight then oldest turn.
   - Memories fade over time, decaying by 1 weight per year at the winter census and expiring once weight reaches 0 (vengeful grudges decay every alternate winter).
4. **Court phase integration:** Accumulated ruler debt/grudge balance shifts loyalty drift, fear recovery, and coup discontent. Vengeful advisors holding a rival grudge have increased whisper frequency.
5. **Dossier & UI Visibility:** `AdvisorSheet.tsx` displays "Quirks & Demeanor" and "Known Memories" in plain language without leaking internal numeric stats or weights.
6. **Balance validation:** Evaluated across 500 sensible bot playthroughs over an 80-season horizon: Gathering triumphs 49.0% (contract band 20–70%), coups 11.0% (contract band 2–40%), average turns 67.7.
7. **RNG and golden fixture:** `rollQuirks` draws from a sub-stream seeded by the current rng state, so the main stream is not advanced and seeded briefings, dice and balance bands are unchanged. Every character now carries `quirks`/`memories`, so `hashState` changes and `tests/engine/__fixtures__/golden-hashes.json` was regenerated (`UPDATE_GOLDEN=1`) per D-042; this PR intentionally changes game state shape.
8. **Memories follow what the ruler did and was told.** Trust and credit-taken memories form only when the ruler gave the order; an advisor acting alone forms neither. Gratitude follows the *reported* outcome, never the true one, so the dossier cannot expose an unexposed lie. A credit-taken or passed-over grudge makes its target a whisper target even without a designated `rivalId`. Review fixes, 2026-11-28; the golden fixture was regenerated again.
**Why:** Mike: "yes to advisors remembering specific things you did, and to one or two quirks per advisor. This relational aspect is going to be the key" (DESIGN.md 7.14, D-025). **By:** Gemini (first build), Claude (rework).

### D-048 · 2026-11-29 · Situations composed from factors; cards become seeds (issue #182, part of #171)

**Decision:**
1. **Briefings are seeds; each matter is a seed plus 1–2 factors.** Factors live in `src/content/factors.ts` (15, three per family: place, band, people, outsiders, history), validated by `factorSchema`. A drawn non-hazard, non-appointment matter carries `Pending.composed { seedId, factors, lastSettled? }`. Hazard and appointment matters are unchanged.
2. **Settlement memory.** `lastSettledOf` reads the latest non-standing `state.resolutions` entry for the seed, so no new store. A seed settled within `SEED_COOLDOWN = 4` seasons has weight 0; for the next 4 it has `weight / 4` (min 1). If that empties the pool, the draw falls back to uncooled weights. A returning seed carries `lastSettled { turn, how, by }`.
3. **Factor picks use a sub-stream** seeded from the current rng state (as `rollQuirks`, D-047), so they never advance the main stream. Band factors are ×3 while believed food is under believed population; a people factor is ×3 when the advisor's grudge or debt is at most 2 turns old.
4. **`scalePct`** (integer 80..125, default 100) multiplies each numeric effect of the executed option by the product of the matter's factors, truncating toward zero. The bounds keep one factor from doubling or erasing an option. It also scales the reported effects, so belief matches truth.
5. **`setMatterText` action** and optional `composedText` on `Pending` let the next sub-issue attach model-written scene text. Empty or over-600-character fields, or an unknown instance, leave the state unchanged. `SAVE_VERSION` stays 3 because both fields are optional.
6. **Golden hashes regenerated** (`UPDATE_GOLDEN=1`, per D-042) because pending shape and seed weights changed. `simulation.test.ts` bands were not touched and still pass.

7. **2026-11-30, thread factors (#184):** two `history` factors carry `requiresOpenThread: 'stirring' | 'close'` and are eligible only while an open thread is that close (`threadCloseness`). The factor binds the oldest such thread (`threadId` on the factor tag) and `{thread}` in its text becomes the thread's title; a close thread weighs ×2. With no matching thread the candidate pool is unchanged, so games without threads draw exactly as before.

**Why:** Mike, 2026-11-29: "instead of a deck of singular scenarios, think about combinations of factors that can create far more possible situations." The sacred grove returned in season 5 with its season-1 text after he had settled it. **By:** Claude.
