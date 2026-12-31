# Game design

_Living document. Describes the rules as built (marked **[built]**) and as planned (**[planned]**).
Numbers live in code; this explains intent. Tuning changes go in `docs/decisions/`._

## 1. The season loop [built]

One turn is a season (spring, summer, autumn, winter). Each season:

1. **Briefings arrive.** Two matters, drawn by weight from content whose conditions match the
   world. Conditions read what the leader _believes_, not the truth.
2. **The leader decides.** For each briefing: pick an option, and pick who carries it out.
3. **The leader tends the court.** 2 attention points per season: praise, reward, rebuke, banish.
4. **End season.** Orders resolve through the delegation pipeline, then upkeep (food, growth,
   lore), threats (the rival clan), the winter census (winter only), the court (loyalty drift,
   plots, whispers, coups), and the win/loss check.

A briefing is a _seed_. Each matter drawn is the seed plus one or two _factors_ read from the
current state (season, hunger, a fresh grudge, a strong rival, how this was settled before). A seed
settled in the last four seasons is held back, and when it returns it remembers how it was settled.
Some factors scale the stakes (80–125%). See D-048 and `src/engine/compose.ts`.

An unanswered briefing is decided by its presenter, who picks the option that suits their agenda and
gains standing for it. Neglect empowers subordinates.

**The temper of fortune [built, #412].** A hidden tension meter (`0..100`) tracks how hard recent
seasons were from true outcomes: population, food, or cohesion losses, raids, and coups or
succession crises raise it; quiet seasons and respites cool it. Tension drives a three-phase
cycle (`building` -> `peak` -> `respite`) that reweights briefing seeds tagged as `trial` or
`respite`, so hard seasons come in runs followed by a breather rather than by pure streak chance.
Each game draws a temperament (`gentle`, `steady`, `relentless`, or `chaos` / "No pattern") from
the seed, or uses the one chosen on the new-game slider (`Hidden` by default). Tension and phase
stay hidden during play; the temperament and whether it was chosen or drawn appear on the
game-over screen. See `docs/decisions/2026-12-09-temper-of-fortune.md` and `src/engine/temper.ts`.

**Second opinions [built, #411].** A table of lines with conditions in `src/content/counsel.ts`
and `src/engine/opinions.ts`, most specific match wins (after King of Dragon Pass and Valve's
dynamic dialog).

### 1.1 Intro & tutorial [built]

New games open with a dramatic preamble and guided walkthrough before handing off to unguided seasonal play:

1. **Narration slides:** 3–5 slides establishing the leader's inheritance, the state of the band, the geography of the Levant (`{here}`), and either the threat of the rival clan (`{rival}`, "raiders" until you meet them) or, in a raider-free game, a calm telling that the neighbours' temper is yours to shape. Previous/Continue controls allow paging back and forth.
2. **Council introduction:** The initial council (Keeper of Lore and Hunt Master) greet the new leader with in-character dialogue. Players can inspect each advisor's dossier (`AdvisorSheet`) directly from the greeting cards.
3. **Voice detection:** When running inside `claude.ai` with active voices (`window.claude`), the council introduction explains that talking to advisors is the default way to deal with them (D-044); when outside or voices are inactive, this is cleanly omitted and the game is the plain multiple-choice game.
4. **Coached matter:** In season 0, a docked walkthrough card explains executive orders, delegation clarity/difficulty, court attention points, and doubtful reports, providing glowing focus highlights on the real UI controls (options, delegates, attention, and end-season button).
5. **Skip preference:** A "Skip the telling" toggle on the Title screen immediately enters unguided seasonal play; this preference persists across browser reloads in `localStorage` under `macrocosm.skipIntro`.

## 2. Characters [built]

The leader is an inherited chief who starts with a council of two: the **Keeper of Lore (elder)**
and the **Hunt Master**, who both served the predecessor. The game seeds a starting backstory flag
reflecting their shared history (e.g. `predecessor_favoured_hunter`, `elder_owed_a_debt`,
`elder_resented_predecessor`), which unlocks early character-defining briefings.

New offices arrive dynamically as needs arise:
- The **War Leader** arrives when hostile stranger threats appear (e.g. rival clan raids or rival strength exceeds 14).
- The **Speaker to Strangers** arrives when contact, trade, or parley becomes possible (year 1 summer thaw or foreign contact).

Each advisor holds one office (tribal era: Keeper of Lore, War Leader, Hunt Master, Speaker to
Strangers) and has:

| Hidden (truth)                                                                           | Visible (impression)                                                      | Relationship                                   |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------- |
| competence, loyalty, ambition, honesty (0-100)                                           | `perceived` copies, fuzzed at start, updated by evidence                  | favor (-100..100), fear (0-100), power (0-100) |
| secret motivator: duty, kin, faith, craft, recognition, glory, wealth, power, tradition  | behavioral hints in words ("speaks of duty", "kindles at tales of daring")| rival (another advisor)                        |
| hidden talents: domain competence outside primary office                                 | `perceived.talents`: discovered when tasked out-of-office                 |                                                |

The UI only shows impressions, in words ("seems capable"). The truth is revealed on the game-over
screen, which doubles as the game's teaching moment.

## 3. The delegation pipeline [built]

`src/engine/resolve.ts`. Every order passes four gates. All probabilities come from `odds()`.

1. **Interpretation.** `understand = 30 + clarity×0.4 + competence×0.4` (5..98). Failing it means
   the delegate executes a _different_ option from the same briefing, and honestly reports it as
   what you asked ("Just as you commanded."). The player can notice the mismatch. When the order
   carries an `intent` (a "why"), misunderstanding narrows to other options tagged `serves` that
   intent when any exist, and the report names that why instead.
2. **Motivator.** Each advisor is driven by a hidden motivator (duty, kin, faith, craft, recognition,
   glory, wealth, power, tradition), most of which are non-threatening. Duty and craft never divert orders
   for self-interest (0% diversion). For other motivators, if the option tempts their motivator, or their
   ambition exceeds loyalty by 20+, they may divert it:
   `20(if tempted) + (ambition−loyalty)/2 + power/5 − fear/4 − favor/10`, max 60%.
   Diversion downgrades the outcome one step and adds the option's `divert` effects (usually power
   for them, a cost for you). It is always concealed.
3. **Execution.** `success = 50 + competence − difficulty` (5..95), then 25% partial, else failure.
   Acting outside one's office costs competence (−10 if listed as able, −25 if not), but this penalty is
   waived if the advisor has a hidden talent matching the office. Successfully executing a talent task
   reveals the talent to the player. When an order carries an `intent`, is not diverted, and fails,
   a competent (`effectiveCompetence >= 60`), loose-reined (`rein >= 60`) delegate may save it to
   partial via disciplined initiative (`clamp(floor((effectiveCompetence + rein)/4) - 20, 0, 30)`%).
4. **Report.** On a bad outcome they may lie and claim success:
   `(100−honesty)×0.6 + fear×0.4 − favor/5`, max 90%. Fear makes people lie; favor makes them honest.
   Diverted delegates who lie can cite the stated `intent` as cover in their report.

True effects change the world. Reported effects change what the leader believes. Delegation itself
grants +2 power. Your impression of their skill follows what you were _told_.

## 4. Fog and truth [built]

- The header shows **believed** resources. They drift from truth as lies accumulate.
- The **camp scene is drawn from what the chief sees** (`observe(state)`, decision
  `docs/decisions/2026-12-01-eyes-and-growth.md`): tents, baskets, spears and a crowd of small
  people use the true but rough `draw` counts, never exact numbers. The crowd stands close round the
  fire or apart with observed cohesion. Hover or tap shows the `words` ("The baskets look thin").
  Lore stones, place names and the rival stay hearsay (`believed`). The status bar stays `believed`
  and its tooltips say the numbers are reported; a mismatch between what you see and what you are
  told is a clue, and a big lie shows in the baskets. Going to look at one thing costs time, gives
  its exact truth, and can lift spirits (inspecting the warriors) or sting (checking an honest
  advisor's work too often). The rival appears only as a rumor bucket
  (few, growing, strong, a horde), turning red after a recent raid.
- **Winter census:** belief snaps to truth, the discrepancy is announced, and each concealed
  lie/diversion has a 55% chance to be traced to its author (their perceived honesty/loyalty drops).
- **Raids** are reported by the War Leader, who may minimize losses.

## 5. The court [built]

Each season: loyalty drifts toward `50 + favor/2`; fear and favor decay; power above 20 decays by 1;
powerful advisors grow more ambitious.

- **Discontent** = `ambition + power/2 − loyalty − fear/2 − favor/4 + (rulerGrudge − rulerDebt)×2 + quirkModifier` (cautious −15) + priestBonus (+15 for a priest under rule by the shrine). Above 30 a plot may begin.
  Advisors driven by duty, craft, kin, faith, or recognition never plot coups (their plot count
  remains 0), except a priest under rule by the shrine.
- **Plots** last 4 seasons before a coup. Discontent falling below 15 may end one.
- **Whispers:** loyal, honest advisors may warn you of a plot. Ambitious advisors may falsely accuse
  their rival. The player must judge the informant.
- **Coups:** attack = plotter power + d30 (+10 for the War Leader) vs. defense = 30 + cohesion/4 +
  half the power of loyal non-plotters. Success starts a coup crisis the chief plays out
  (`src/engine/crisis.ts`, #254; see 7.6); losing the crisis ends the game. Failure kills the plotter and frightens everyone.

Treatments: **praise** (+favor, +loyalty, −fear; advisors motivated by recognition gain extra favor and loyalty),
**reward** (10 food; +favor, +loyalty, +power,
+ambition), **rebuke** (+fear for them and a little for all, −favor, −loyalty), **banish** (replace them;
everyone's fear rises; a powerful exile may fight on the way out).

- **Office arrivals:** at season end, unarrived offices are evaluated against condition triggers. When triggered,
  the new advisor is generated, assigned rivals within the expanded council, and announced with a dramatic arrival
  court event before next season's briefings are drawn. Only living advisors present briefings.

## 6. Tribal era economy [built]

_Applies to the tribal (wandering) era; for the settled economy see 7.15 and
`docs/decisions/2026-12-09-settled-economy.md`._

Food production per season = population × (6, 7, 8, 2)/10 for spring..winter, plus tech bonuses;
consumption = population/2 + warriors×0.3. Surplus above 1× population (1.5× with Pottery) rots at
half the excess each season; winter also spoils 1/8 of food without Pottery. Growth when food
exceeds population (not in winter). Starvation kills people and cohesion. When a raider is active,
the rival clan grows 0–3 strength per season and raids when stronger than your defense.

**Triumph:** host or force the Gathering of Clans (needs Oral Law, 100+ people, and at least two warm, kin, or joined met clans) and reach 110 people with those clans united. The clans come once in earnest: a Gathering that fails (hosted or forced) sends them home slighted and they never gather again; a half-success leaves the door open. Reaching it is a milestone you play past.
**Lose:** fewer than 15 people, cohesion 0, or losing a coup crisis (see 7.1 and 7.6). There is no turn limit (D-013).

Tuning target (bots over 80-season horizon, enforced by tests): a sensible bot reaches the Gathering triumph in 20-70%, a random bot clearly less (at least 10 percentage points lower);
coups 2-40% of games. Current (#450): sensible ≈52%, random ≈15%, sensible coups ≈5%.

## 7. Campaign design [partly built]

_Agreed with Mike in the design interview of 2026-11-26 (DECISIONS D-013 to D-020). This is the
target the roadmap builds toward. Sections 1–6 describe the core tribal loop; much of this section
(tribal survival, neighbours, settling, coup crises, and advisor depth) is now built, while later
eras and scale remain planned. Each subsection below is marked **[built]**, **[partly built]**,
or **[planned]**._

### 7.1 The shape of a game [partly built]

_Built: endless play, the Gathering triumph, coup crises, and half-year settled beats. Planned: later eras and full line-end rules._

- **One endless campaign, played at your pace.** No turn limit (the old `MAX_TURNS` cap is already gone). It runs from a
  nomadic band to planetary government for as long as Mike wants to keep playing.
- **Triumphs, not victories.** Big milestones (uniting the clans, founding a city, a kingdom, a
  planetary government, and each strategy's own peaks) get a dramatic moment and a "continue"
  button. The game is lost only when **your line ends** (no acceptable heir) or **the people scatter**
  (population or cohesion collapse).
- **Time compresses as the world grows.** A turn is a season in the tribal era, a half-year beat
  (`Sowing`, `Harvest`; two beats a year) in the first settled era, a year in later settled eras,
  and longer later. Era content declares its own turn length.

### 7.2 The governing principle: zoom out [planned]

The game starts small, tactical and hands-on, and becomes strategic and delegated as it grows. A
band chief chooses which valley to hunt. An emperor chooses a war aim and a general. Fine-grained
options **disappear by scale**, not by menu: the bigger the polity, the fewer details reach the
leader and the more must go through someone else. This applies to every system (food, war,
exploration, discovery, diplomacy). When designing a new briefing, ask: "at this scale, would the
ruler really decide this, or only hear about it?"

### 7.3 Who you are [partly built]

_Built: inherited chief with backstory, aging/death, tribal acclamation, and settled-era hereditary heir and rival claimant. Planned: managed heirs and later-era succession systems._

- **An inherited chief.** You start in a seat someone else held. The council already has history
  with you and with your predecessor: debts, grudges, a favourite. Starting characters get a short
  shared backstory (seeded flags) that early briefings refer to.
- **A line of rulers.** Your chief ages and dies (illness, battle, old age, the occasional knife),
  and you continue as the successor. Loyalty to the old ruler does not transfer: the successor must
  win the council again, and succession is the most dangerous moment in any reign.
- **Heirs come later.** In the tribal era there is no heir to raise: when the chief dies, the band
  acclaims a successor (often someone a council member has been promoting) and you play on as them.
  Managed heirs (upbringing, traits, a rival claimant) arrive only with hereditary institutions in
  settled eras, and stay light, not a family tree (Mike, 2026-11-26).
- **Succession follows the political system** [open, see 7.12]. Who succeeds you is decided by the
  rules you chose at the last era transition: acclamation, heredity, election, appointment.

### 7.4 The opening: survival on the move (tribal era) [built]

**Setting: real Earth** (Mike, 2026-11-26). Real geography, climate, animals and plants, and a
believable order of discoveries; history diverges from the start, and no real historical people
appear. The game opens in the **Levant, about 12,000 years ago**, as the Ice Age ends: where people first
settled down, so the first great turning point lines up with real history. Other regions may come
later as alternate starts.

Like Oregon Trail or Civ's first turns: about survival and sustenance, not only threat and violence.
The first hour gradually introduces culture, technology, relations inside and between clans,
a changing environment, and exploration.

- **Nomadic start.** The band follows the herds. Core early decisions: when to move, where to go,
  what to carry, who to leave behind. Hazards come from the land and seasons: river crossings,
  passes, a hard winter, a failed migration of the herds, sickness, fire.
- **The whole band travels together.** In the tribal era the chief never leaves alone; at least all
  hunters and warriors travel with them. (Personal journeys with a regent left in charge come only
  after settling. See 7.9.)
- **Settling down is the first great turning point.** It is the player's decision once conditions
  allow (a good place known, enough people, the right discoveries). The council splits over it.
  It ends the nomadic era (see 7.10).
- **Exploration is delegated.** You never see new land yourself in this era. You send scouts; they
  report back. The **map is "the world as you have been told"**: named places with what scouts
  claimed about them (game, water, shelter, strangers' smoke). Scouts can be wrong, lazy, or lying
  to steer the band where they want it. The map is a picture of reports, never a board you move
  pieces on. Arriving somewhere reveals the truth about it (a small, local census).

**Scouting: reports and exposure [built].** A recurring "What lies beyond the ridge?" (`scouts`) briefing
(weight 5, huntmaster presenter) offers `hold` plus dynamic `scout:<placeId>` options for reachable unrevealed
neighbouring places from `state.world.here` (or the frontier of revealed places). Reports pass through the
delegation pipeline:
- An honest competent scout (`outcome === 'success'`, `lied === false`) reports true traits (`game`, `water`, `shelter`, `danger`) exactly.
- An honest partial or failure scout (`outcome === 'partial' | 'failure'`, `lied === false`) reports degraded/fuzzed traits without agenda distortion.
- A lying scout (`lied === true`) claims success while hiding failure or partial results, and skews traits toward their secret agenda:
  - `glory`: inflates `game` (+20..+35) and downplays `danger` (-15..-25).
  - `wealth`: inflates `game` (+15..+30) and `water` (+15..+25).
  - `tradition`: inflates `danger` (+20..+35) and deflates `game` (-15..-25).
  - `power`: inflates `danger` (+25..+40) and inflates `shelter` (+10..+20).
- Misunderstanding (`misunderstood === true`) causes the scout to explore an alternate neighbouring destination instead of the commanded target while reporting it as commanded.
- Exposure on arrival: When the band later arrives at a scouted place (`revealPlace`), if the prior report was from a lying scout, an exposure check occurs with 55% probability. Exposure deducts 15 from `perceived.honesty` (and 12 from `perceived.loyalty` if diverted) and logs an exposure report.
**Road hazards and the march leader [built].** The delegate you pick on the "Break camp?" order becomes the
**march leader** (`world.travel.leaderId`) and is the default delegate for hazards on that trip. A route's
`hazards` are data; a hazard briefing (`when.hazard`, in `src/content/hazards.ts`: river crossing, pass in snow,
sickness on the road) comes up once per season spent on a route that lists it, never in camp and never on a
hazard-free road. Its outcome goes through the normal order pipeline, so the leader's competence changes the odds.
A road with a hazard briefing is walked: the departure season does not count, so the band is on the road when the
briefing is drawn; safe roads still arrive in the same end-season. **Diversion:** if the move order resolves
`diverted`, the band travels to a known neighbour of the target (never the origin) that the leader's agenda prefers
(glory: most danger; wealth: most game; tradition: closest to the origin; otherwise random via `Rng`). An honest
leader reports the change; one who lied reports the order as followed.
- **The council grows as the tutorial.** You start with two advisors: an **elder** (lore,
  tradition) and a **hunter** (food). New offices arrive when the need does: a **war leader** when
  you first meet hostile strangers, a **speaker** when you first trade or treat with another clan.
  Each arrival is a story beat. Later, an optional "full council" start for experienced play.
- **Voices of the people.** Inside the band, two or three groups (the elders, the young hunters,
  the mothers) each have a mood. Advisors claim to speak for them, sometimes falsely. Moods feed
  cohesion and can make or break a big decision like settling.
- **Other clans are neighbours, not only enemies.** Shared hunting grounds, trade, marriage
  alliances, a weaker clan asking to join you, feuds that last generations, and yes, raids.

**Migration: stay or move [built].** A recurring "Break camp?" briefing (presented by the hunter;
elder may argue the other side) offers `stay` plus one `move:<place>` option per known neighbour of
the current place, labelled with the *believed* name and trip length. It uses the normal order
pipeline (delegate, clarity, difficulty, agenda temptation). A successful or partial move order
starts a journey; a failure means the band stays this season. Travel takes
`max(1, ceil(days / DAYS_PER_SEASON))` seasons (`DAYS_PER_SEASON = 4`). Each season on the road
costs `ROAD_FOOD_COST` (3) food and place-based food production does not apply. On arrival the
place's truth is revealed (belief becomes truth) and the band's `here` changes. Places wear out:
each season the band stays, the true `game` falls by 1 down to a floor of 35, and it recovers
by 1 per season (up to its original value) while the band is away. The bot, like the player,
decides on believed values only.

### 7.5 What you decide each turn [built]

1. **Briefings** (the inbox, as now): matters brought to you, each with options and a delegate.
2. **Standing orders [built]** (the per-advisor form of the standing agenda): lasting directives
   given to specific advisors (up to two per advisor). Each directive works every season until revoked,
   resolving through the delegation pipeline (competence, loyalty/diversion, honesty vs. fear for lying,
   fatigue and burnout). Standing orders add to their holder's load (`loadCost`) each season. Every season,
   each active order produces a reported log and resolution entry; true effects apply to resources and
   influence while reported effects update player belief. Directives can boost matching briefing orders
   or gradually reveal a target advisor's hidden traits toward truth on success. When no standing orders
   are assigned, season transitions draw zero extra RNG, preserving seeded determinism and balance bands.
   Initial tribal directives: ration stores (elder), hunt near camp (huntmaster), keep scouts watching
   a direction (huntmaster or warleader), guard camp at night (warleader), watch a named advisor (speaker
   or elder), train young hunters (huntmaster), and keep peace with strangers (speaker).
3. **Audiences** (later, the bridge to natural language): summon anyone, ask a question or give an
   order outside the inbox.
4. **Tending the court** (as now): praise, reward, rebuke, banish.


### 7.6 Betrayal [partly built]

_Built: the coup crisis, the reveal and the trail. Missing: an heir carrying on after a lost crisis (losing always ends the game today)._

- **A successful coup is a crisis you play out**, not an instant game over: one last briefing (flee,
  fight, bargain), with odds set by who actually stayed loyal. The reveal happens there, in the
  scene. Losing the crisis can still end the reign (and if there is no heir, the game).
- **Every betrayal must make sense in hindsight.** The clues were in your reports, whispers and
  census discrepancies. The game-over or reign-over screen shows the trail.
- **Every strategy breeds its own traitors** (7.8).

### 7.7 War [partly built]

_Built: tribal war by objective, commander, and leash (`war-party`). Planned: settled-era supply and fronts._

You choose the **objective** (raid, take the hunting grounds, break them), the **commander**, and
the **leash**:

- A **tight leash** means the commander follows orders exactly and cannot adapt (the Charge of the
  Light Brigade failure mode).
- A **loose leash** lets the commander adapt, and also chase their own glory.

Both are valid play styles: some rulers are hands-on war leaders, some delegate the details. In the
tribal era the chief may lead in person (the band travels together anyway). As scale grows, tactical
choices disappear (7.2) and war becomes strategic: aims, commanders, supply, and timing. Reports
come back during a campaign; the front on the map is the front *as reported*. Victorious generals
grow popular, and popular generals grow dangerous.

*As built (tribal era):* War by objective (`raid`, `grounds`, `break`), commander or chief-led,
and the hidden `rein` leash are implemented via the `war-party` set piece; see
[2026-12-09-war-by-objective.md](decisions/2026-12-09-war-by-objective.md). Settled-era war
(supply, fronts) remains for later eras.

### 7.8 Strategies: every strategy breeds its own traitors [planned]

Many strategies must be playable, as in Civ: bloodthirsty conqueror, peaceful traders, religious
centre, scientific leader, industrial powerhouse, neutral diplomat (more can come later). The
unifying rule: **each path empowers a different group, and that group becomes your biggest risk.**

| Strategy | Who it empowers | How they threaten you |
|---|---|---|
| Conqueror | Generals, warriors | Kingmakers; a popular general marches home |
| Religious centre | Priests | Declare you unfit; the faithful follow them, not you |
| Traders | Merchants | Buy loyalty out from under you; fund rivals |
| Scientific leader | Scholars | Hold knowledge you cannot check; their own projects |
| Industrial powerhouse | Magnates and workers | Both learn their power; strikes and cartels |
| Neutral diplomat | Envoys | Play both sides; sell you out to a foreign court |

Each strategy has its own triumphs (7.1), offices, and briefings. A strategy is not chosen from a
menu; it emerges from what you invest in and whom you empower.

### 7.9 Information and truth [partly built]

_Built: chief's own eyes, winter census, going to look, and personal journeys with a regent and scribe. Planned: later-era channels and institutional measure quality._

- **Channels grow by era:** rumour → scribes → spies → a press → polls → intelligence agencies.
  Each has its own bias. Truth comes from comparing sources.
- **The chief's own eyes** (2026-12-01): firsthand sight of the one community the ruler lives in,
  true but rough, in every era. It never grows with the realm, so it is most of what you know as a
  band chief and a sliver of it as an emperor. Later rulers add instruments (maps, statistics,
  news) and tours that can be staged. See `docs/decisions/2026-12-01-eyes-and-growth.md`.
- **Certainty stays rare and costly:** the census, an audit, going to look, or seeing for yourself on a journey.
  Personal journeys (settled eras on) reveal truth where you go, but someone rules while you're
  away: you choose the regent, reports reach you late and filtered, and a regent may decide they
  like the seat.
- **"Objective" measures are only as good as the institutions that produce them.** Later eras show
  numbers like output (GDP) and approval. Their accuracy depends on investment: a strong bureaucracy
  makes them reliable; brutal totalitarianism makes people tell the state what it wants to hear,
  so the numbers look great and mean little. Each measure has a hidden quality the player can only
  infer.

### 7.10 Eras and political systems [partly built]

_Built: settling transition and the first three political systems. Planned: later era transitions and full institution bundles._

- **An era change is your decision**, available once conditions are met (settle down, crown
  yourself, found a republic). The council fights over it.
- **You choose the political system at the transition** (council of elders or hereditary chief;
  kingdom or republic; and so on). A political system is a bundle of institutions that decides who
  holds power legitimately and what can constrain you.
- **Transitions are the most coup-prone moments** in the game.
- Each era changes offices, information channels, institutions, and turn length.

### 7.11 Discoveries [built]

- **Advisors pitch ideas; you back or bury them.** Each pitch is coloured by the advisor's agenda:
  the elder resists novelty, the hunter wants better spears. Backing an idea delegates the work,
  so research passes through the delegation pipeline too.
- **Organic growth:** what the band does shapes which ideas appear and lets some discoveries
  happen without anyone choosing them (lots of fishing leads to nets; a river camp leads to
  pottery).
- The tech web exists as data, but the player only sees it through people.

### 7.12 Succession when you are not a monarch [planned]

Mike's question (2026-11-26): if I become a democratic leader, how does succession work? Working
proposal: **you play the mantle, not the person.** Your "line" is whoever carries your cause in
the system you built: an heir in a monarchy, a protégé or party successor in a republic, a chosen
successor in a theocracy or one-party state. The same core mechanic applies: the successor must win
over whoever holds power under that system (nobles, the party, the priesthood, voters). Elections
are the democratic version of succession, and the voters are the council you cannot rebuke.
Decided with Mike (2026-11-26, D-022):

- **Losing an election starts an opposition interlude**: a few compressed turns out of power
  (leaks, allies, scandals, a shadow council), then the next vote. Win and you return; the game
  ends only when your line or cause is extinguished.
- **The autocrat's path is open.** A democratic leader can try to stay past their term (emergency
  powers, a pliant court, a postponed vote). It is its own strategy, and it breeds its own traitors:
  the security services and enforcers it empowers become the next threat.
- **Protégés do not betray your platform** once elected. Your chosen successor carries your cause;
  betrayal in democracies comes from elsewhere (party rivals, the press, the security services).

### 7.13 Each domain plays differently, and they all add up [partly built]

_Built: The Great Hunt, Trading Meet, Customs, and War Party set pieces. Planned: later-era domain mechanics._

Mike (2026-11-26), after Sid Meier's *Pirates!*: politics, war, trade, exploration and the rest
should **feel like different mechanics**, without action or dexterity (no timing, no button
mashing), as long as the combination and cross-effects are holistic. "War is politics by other
means."

Decided (Mike, 2026-11-26): **briefings stay the backbone, plus a few set pieces** for big moments
(the great hunt, a river crossing, a battle, a trade gathering, a council vote). Set pieces shrink
with scale (tentative). The **great hunt** is the first set piece.

Set piece engine mechanics (D-024, D-040):
- **Multi-step decision scenes:** Set pieces are structured data (`SetPieceDef`) with an ordered array of steps (`SetPieceStepDef`), each presenting options (`SetPieceOptionDef`).
- **The Great Hunt (`the-great-hunt`):** Triggers once per year in late summer or autumn. Evaluates 3 steps: (1) Quarry & ground, shaped by believed local place traits; (2) Plan & role, choosing tactical posture and whether the chief or an advisor takes personal risk; (3) Resolution, executing through the delegation pipeline.
- **Shared currencies & delegation:** Outcomes land in food, casualties, cohesion, and advisor standings. A chief leading personally risks injury on failure but secures a major cohesion triumph on success. A dishonest hunter may exaggerate reported kill size over true harvest, liable to exposure in the winter census.
- **Pure and deterministic:** Managed by `reduce` with `{ type: 'setPieceChoice', stepIndex, optionId, roleCharacterId }` actions; invalid choices leave state untouched. Ending the season without manual choice auto-resolves through the delegation pipeline, ensuring the hunt is never skipped without resolution.
- **Set-piece scene UI & interaction flow (D-041):**
  - **Docked scene presentation:** Active set pieces render prominently in `CouncilChat` with a distinctive hunting horn badge, header, and step title, framing the moment as a major scene rather than an ordinary briefing.
  - **Season-end locking:** The season cannot end while a set piece is unresolved; the season-end button is disabled and warns the player that the hunt requires command.
  - **Three-step progression:**
    - *Step 1 (Quarry & Ground):* Presents believed prey choices adapted to local believed place traits and accompanied by the huntmaster's counsel.
    - *Step 2 (Plan & Role):* Displays tactical plan options alongside a risky role selector allowing the chief to lead personally (glory on triumph, risk of wound on failure) or delegate the point to an advisor (sparing the chief, weighed by perceived competence and office fit).
    - *Step 3 (Resolution sequence):* Displays dramatic outcome banner, narrative report, reported spoils (meat, warriors, wounds), and a conclusion button returning the player to the normal council view.
  - **Strict information hiding:** The scene UI strictly consumes believed resources and perceived traits, never exposing true harvest numbers or hidden character traits.

- **The trading meet (`trading-meet`, #237, decisions/2026-11-30-trading-meet.md):** a negotiation, not a one-shot briefing. A met clan nearby that feels tolerably toward you (and has not sat down with you in 4 seasons) sends envoys in spring or winter. You offer goods (food), a story or rite, or a promise (a remembered debt); the clan's counter comes from its true needs but reaches you through whoever reads the envoys beside you (an unskilled or dishonest speaker names the wrong needs; the huntmaster judges the price of goods). Then accept, push (up to 2 times, each may sour the clan) or walk away (small feeling cost). The result changes food or knowledge, the clan's feeling and memories, and adds a line to the season summary. Ending the season lapses an unfinished meet. Bots do not haggle.
- **Customs (`customs`, #416, decisions/2026-12-09-customs.md) [built]:** nine rites and taboos in three paths of three (`ancestors`, `hunt`, `hearth`), each step opening a harsher custom (creeping normality). Adopting a custom costs attention (at most one per season), shifts the voices of the people, and splits the council along motivators (favor for those who approve, grudge memories for those offended). Adopted customs apply seasonal upkeep until revoked, and revoking one costs cohesion and sours the voices that held it dear. The council panel's Customs section shows adopted customs and each path's next step in words, with revoke behind confirmation.

Rules that hold for every domain:

- **No reflexes.** Every domain mechanic is a decision under uncertainty, never a skill test.
- **Distinct shape, shared currencies.** Each domain can have its own decision shape (below), but
  outcomes land in the same few currencies the whole game reads: food and wealth, people,
  cohesion and the moods of the people, advisors' power/favor/fear, and what you believe. That is
  how domains cross-affect: a won war is measured in its political effects (a stronger general, a
  frightened council, a proud or grieving people), not only in land.
- **Everything still passes through people.** A domain mechanic decides what you ordered; the
  delegation pipeline (section 3) decides what happened and what you were told.
- **Set pieces shrink with scale** (7.2, tentative). In the tribal era the chief is at the hunt or the
  crossing; later the same moment arrives as a commander's report with a few calls to make.

Working proposals for each domain's shape [open, see ROADMAP open questions]:

| Domain | Decision shape | Touchstone |
|---|---|---|
| Court and politics | Hidden traits, whispers, treatment; read people from their reports | FF Tactics, social deduction |
| War | Objective, commander, leash; battles as a few posture calls under fog (hold, feint, strike) | Panzer General, Risk |
| Trade | Offer and counter-offer with another clan's envoy, routes that build an economy over time | Catan, Dominion |
| Exploration and migration | Supplies, pace and route against hazards; scouts' reports | Oregon Trail |
| Diplomacy | Promises and reputation; a word given binds future choices | |
| Discovery | Back or bury an advisor's pitch; a wager on uncertain payoff | Civ tech, Shadowrun runs |

Borrowing: mechanics and structures from other games and books are welcome (Mike: "this is a
personal project"). Names, characters, art and text stay original.

### 7.14 People: the heart of the game [partly built]

_Built: load/burnout/growth, motivators/talents/quirks, arcs, memories, political appointments, the leash, order intent, strain, and council habits. Planned: cabinet-level delegation at larger scale._

Mike (2026-11-26): getting advisors right is one of the keys to the game. Every decision and every
assignment has pluses and minuses, and the second- and third-order effects on loyalty and
performance are where the game lives.

**Assignments have costs beyond the task [built].**

- **Stars get stretched.** Leaning on your best person works, until it doesn't. Each advisor has a
  **load** (tasks held this season and decaying recent burden) and hidden **capacity** (2-3 matters/season).
  Above capacity, effective competence drops (-10 per excess task). When fatigue rises above 50,
  competence drops by an additional -10. Sustained overload (+25 fatigue per season) triggers **burnout**
  at fatigue >= 75 or after 2 consecutive overloaded seasons, imposing a -20 competence penalty and
  loyalty drop until the advisor rests for 1-2 seasons (`load === 0` reduces fatigue by 35/season and
  increments `idleSeasons`; 1-2 seasons of zero-load rest clears burnout). Load decays at season end
  (`floor(load / 2)`).
- **Everyone else notices.** Committing to one person changes the rest of the team: a passed-over advisor
  (`load === 0`) whose rival holds `load >= 2` loses 4 favor and resents the favourite. Concentrating
  3+ matters on one person fuels 2 fear across the council. Advisors left idle for 3+ seasons suffer
  competence decay (-1/season) and loyalty decay (-2/season).
- **People grow into trust.** Giving someone in-domain tasks they can do builds **experience** on success
  (+1 exp; reaching 2-exp milestones permanently raises competence by +1, capped at 95). Stretch tasks
  (where difficulty exceeds competence) grant double experience (+2 exp) on success.
- **Their failures are yours.** When a heavily backed advisor (`load >= 2` or `favor >= 20`) fails an
  order, ruler standing drops: tribe cohesion falls by 4 and other living council members lose 5 favor.
- **Visibility:** The player sees visible load counts ("carrying N matters") on delegate selection buttons
  and dossier sheets. Capacity and numerical fatigue remain hidden, showing only through qualitative
  behavioral signs ("alert and fresh", "bearing the pace steadily", "showing strain, eyes weary", or
  "has not slept since the crossing; hollow-eyed with exhaustion").

**Not everyone is a threat.** Hidden motives are not all dark. Each advisor has a hidden
**motivator**, and most are not dangerous:

| Motivator | What it looks like |
|---|---|
| Duty | Serves the office and the people, whoever leads |
| Kin | Protects and advances their family |
| Faith | Follows the gods' will, as they read it |
| Craft | Wants to do the work well; hates waste and bad orders |
| Recognition | Wants to be seen and thanked; withers if ignored |
| Glory, wealth, power | The ambitious motives the build has today |
| Tradition | Keeps the old ways; resists change |

Motivators decide what tempts someone to bend an order, what rewards actually reach them, and how
they react to your choices. Only some lead toward plotting. Advisors can also have **hidden
talents** (a quiet herder who is a born negotiator) that surface only when you give them the
chance, and one or two **quirks** (proud, cautious, pious, greedy, vengeful, soft-hearted) that are
partly visible and colour how they act and speak.

**Motives can change [built]** through what happens to them: a slighted traditionalist turns to power, a
wealth-seeker made rich turns to glory, a soldier who loses a son turns to kin. Advisors have arcs. Arcs are data (`src/content/arcs.ts`), checked at the winter census, one change per advisor per year; the player only sees a hint in the log, never the new motive.

**People remember [built].** Each advisor keeps a short list of **debts and grudges** about you and each
other ("you shamed me before the council", "you rewarded my service with meat and furs", "Ashka took the credit for my hunt").
Advisors hold 1–2 partly visible **quirks** (proud, cautious, pious, greedy, vengeful, soft-hearted) that color how they act,
speak, and react to ruler decisions. Memories fade over time (decaying at winter census, expiring at weight 0) unless renewed;
vengeful advisors hold grudges longer and whisper false accusations against rivals with increased frequency. Memory capacity
is strictly capped at 6 per advisor, pruning deterministically by lowest weight then oldest turn. Debts and grudges shift
loyalty drift, fear recovery, and coup discontent. The advisor sheet reveals observed quirks and lists active memories
in plain words without leaking numeric weights.

**Appointing is political [built].** When an office opens (via banishment, failed coup death, or
dynamic office arrival), two or three candidates are put forward, each backed by someone (another
living advisor or a clan faction like Elders, Hearth Keepers, Hunters, Warriors, Gatherers).
Candidates show 1–2 word impression descriptors describing background and demeanor while numeric
stats remain concealed. Choosing one pleases their backer (+5 to +10 favor for advisor, +5 cohesion
for clan faction) and disappoints rival living advisor backers (-5 to -10 favor) or factions (-2
cohesion). The appointed candidate gains a starting loyalty bonus (+5 to +10). Until filled, the
office remains vacant, and tasks requiring that office incur an out-of-office competence penalty
(-25) when reassigned to another advisor.

**Delegation scales up too** (7.2). In the band, you hand each matter to someone. In a settled
village, the main offices own their domains. In a kingdom or a state, it becomes a cabinet: you
**staff** departments, **direct** them (**priorities** and **resources**), and **replace**
their heads. You stop assigning individual tasks; you choose people and set direction, and the
consequences arrive through how their departments perform and report.

**The leash is not a dial** (Mike, 2026-11-26). How much freedom a subordinate takes is never a
setting the player turns. It is communicated, and read by the subordinate: how specific your goals
are, whether you rebuke them for improvising or praise their initiative, whether you overrule them,
how you reacted last time they deviated. Each advisor forms their own sense of how tightly you hold
them (a hidden value that moves with these signals and with their quirks: a proud advisor takes
more rope than you meant to give). This applies everywhere, including war (7.7): "tight" and
"loose" describe how a commander has learned to read you, not a switch on the order.

**Orders carry intent [built].** The chief may give an order a why (`feed-band`, `keep-peace`,
`show-strength`, `learn-more`, `keep-old-ways`, `protect-people`). A misunderstanding then drifts
toward options serving that purpose, and a competent, loose-reined advisor may change a failing
plan to serve it (mission command's disciplined initiative); a dishonest one may hide behind it.
See `docs/decisions/2026-12-09-order-intent.md`.

**Strain [built].** Orders against an advisor's nature (the pious elder told to fell the
sacred grove) build a hidden strain beside fatigue, eased by fitting orders and rest. High strain
dulls their work; at the edge it breaks out as a grudge, a step toward plotting, or a public
outburst. Shown only in words (`docs/decisions/2026-12-09-strain.md`).

**The council reads the chief [built].** Beyond single acts, the council forms hidden habits from how
the chief leads: whether counsel is heeded or overruled, whether bearers of bad news are punished,
whether initiative is praised (decaying each winter so habits can be unlearned). Low candor makes
honest and undercut second opinions rarer (yes-men); high candor makes frank advice more common,
while agenda pushes are unchanged. Never stated as numbers or facts: shown only in behaviour,
the talk brief, dossier demeanour, and an occasional fire-side clue in the season summary (Mike,
2026-12-09) (Edmondson's psychological safety; mission command's mutual trust). See
`docs/decisions/2026-12-13-council-reads-the-chief.md`.

### 7.15 Settling down: the first settled era [built]

- **Turns become half-year beats (`Sowing`, `Harvest`; two beats a year).** See
  `docs/decisions/2026-11-30-settling-answers.md` and `docs/decisions/2026-12-09-settled-era-state.md`.
  Land is the economy: fields, herds and storage. A few lasting builds (granary, shrine, wall) are
  big decisions with upkeep and consequences; a granary is a target for raiders and for embezzlers.
- **The map turns from places to go into land you hold**, with neighbours around it.
- **The first political choice** (prototype has three, each breeding its own traitors): a council
  of elders that can veto you (the elders become the threat); a hereditary chief (heirs, rival
  claimants); rule by the shrine (a path toward faith; the priests become the threat).
- **Not everyone settles.** How the band takes the decision is a roll with a range of outcomes,
  shaped by the voices of the people and the council: everyone stays, a few families leave, a
  whole faction walks away, or a bitter split. Those who leave become a neighbour with a grudge.
- **Staying put has its own dangers:** sickness from crowding, quarrels over land and water, a
  bad harvest you cannot walk away from, and raiders who now know where you live.
- **Long-term consequences.** Every system must scale up and must carry long-term consequences
  for choices (Mike, 2026-11-26): what you build, whom you raise up, and what you promise keep
  mattering for generations.

### 7.16 Neighbours: the clans around you [built]

_Agreed with Mike 2026-11-30 (docs/decisions/2026-11-30-neighbouring-clans.md). Built before settling._

- **Clans are real things in the world.** One to four clans around the band (Random or a number
  chosen on the new-game screen). No clan is fixed: each game draws its clans' names, chiefs and
  tendencies (temperament) from pools in content, so every game's neighbours differ. **Raiders are
  optional (#273):** the lowest-feeling clan carries the raids from the start only if it is
  hot-headed, grasping or proud and a roll comes up (about a third of games start raider-free). With
  no raider there is no rival growth and no raid. A raider-free game can still get one: a clan whose
  true feeling falls to the hostile line (insults, refused marriages, feuds, failed meets), or that
  is starving and already sour, may turn raider, announced through whoever saw it. A raider whose
  feeling climbs well past a higher line stands down. At most one raider at a time. A raid still
  needs the band to be weak enough to tempt it. Before first contact the raiders
  are only "raiders"; after, the text uses the clan's name. With no raider, the intro, arrivals and
  briefings say nothing of one. Each has a
  name, a chief with a motivator, a size, needs (game, water, wives, allies) and a hidden feeling
  toward the band. Like places, the chief sees only the believed version: what scouts and the
  speaker have said. The map of reports shows where each clan was last said to be.
- **Clans move.** They are nomadic too and follow herds and seasons across the same places, so a
  good valley can be shared, contested or lost.
- **Standing is remembered.** Each clan remembers gifts, debts, insults, raids and marriages, the way
  advisors remember debts and grudges. A marriage ties kin on both sides; a feud can outlive the
  chiefs who started it.
- **The speaker is your channel.** Day to day, contact goes through the Speaker to Strangers, who
  reports with bias: softening an insult, pocketing a gift, chasing an alliance of their own.
- **Meets are face to face.** At parleys, trading meets and gatherings the chief talks to the other
  clan's chief directly (voiced by the model when present, multiple choice without). Meets are rare,
  dramatic, and the chief's chance to check what the speaker has been saying.
- **Clan situations are open threads.** Shared hunting grounds, a feud, a courtship, a quiet debt:
  each runs on a clock and comes back as a matter (section 8, open threads), composed from factors.
- **The trading meet** is a set piece with offer and counter-offer, its own feel (Catan, not a menu).
- **A clan can ask to join.** More people, but their old chief takes a council seat with loyalties
  of their own, and their people form a new voice.
- **Voices of the people.** Elders, young hunters and mothers each have a mood. Advisors claim to
  speak for them, sometimes falsely. Neighbour politics moves them (a marriage pleases the mothers,
  a feud thrills the young hunters). Moods feed cohesion.
- **No single right way.** Advisors hold competing views on neighbours (generosity builds trust or
  looks weak; strength deters or provokes); a hidden per-game condition decides which holds more.
- **The Gathering of Clans is earned** through these relationships, not a tech and a headcount.

## 8. Natural language [built, default when available]

Long-term, players talk to advisors in free text, and **when a model is available that is the
default** (D-044, owner decision 2026-11-28). The rule: **the LLM is the actor, the engine is
the director.** The engine decides every outcome deterministically; the model only voices advisors
using the facts the engine hands it, including the lies the engine decided they tell, and pulls two
engine-checked levers (`give_order`, `treat`), each run through `reduce` and refused if the engine
refuses. Misunderstanding stays an engine mechanic, so a model's mistakes never silently become game
outcomes. See docs/DECISIONS.md D-005, D-044 and D-045.

**Orders in the chief's own words.** The chief may also give an order no option covers, or settle
a matter "their own way". At season's end a separate model call rates how plausible each order is
(seven steps, from `impossible` to `irrefutable`) and writes three outcome branches (`success`,
`partial` at a cost, `failure`) as a storyteller. The engine draws a deterministic `judgedRoll`
from the game's seed, turn and order id (`src/engine/judged.ts`) and maps `tierFor(rating, roll)`
to the tier; the page applies the matching branch as a `judged` action inside hard caps
(`JUDGED_CAP`, and a matter's own reach for a settled matter), limited by the advisors' time
with a hidden safety ceiling of 12 per season (`JUDGED_PER_SEASON`; see
`docs/decisions/2026-11-30-time-not-a-cap.md`). Rarely,
the judge may add `fated` (`shift: 1 | -1`) to move the tier by at most one step, saying why
(logged in `bent`). Bots never use it. See docs/decisions/2026-11-30-judged-orders.md and
docs/decisions/2026-12-09-research-answers.md.

**Where it runs.** Inside a claude.ai artifact, Claude is reached through the `sample` capability on
Mike's own plan (no API key). With a model, each matter leads with "Speak to <presenter>", the
dossier leads with "Speak with <name>", and the council panel offers a talk with everyone; the
plain option buttons stay behind "Give a plain order instead" and Banish stays a button. **Offline
fallback:** anywhere without `window.claude` (the pages.dev PWA) there is no talk UI and the game is
the plain multiple-choice game, fully playable.

**Council talk.** One conversation at the chief's fire; address everyone or chosen advisors. Each
advisor has a fixed manner of speech (`src/llm/persona.ts`), and hidden traits bend the voice. A
briefing already ordered in talk shows that order in the council. Transcripts live in the browser,
never in `GameState`. Only the current season's words go to the model; earlier seasons live on in the
**chronicle**: short facts (promises, names, plans, grudges, secrets) that talk records with the
`remember` tool and the judge may add, kept in `GameState.chronicle` (8 a season, newest 60) and
re-sent in every brief and judgement. The judge may rarely bend the fortune roll, saying why, inside
the same caps. See docs/decisions/2026-11-30-chronicle.md.

**Ventures.** An undertaking the chief invents in talk ("find the people across the river") that
no matter covers becomes a venture: a title, a goal in the chief's words, and one advisor who holds
it (`start_venture`; `drop_venture` calls it off). At most three run at once. Each season's end the
judge takes one step per venture (progress moves at most 40 either way, out of 100, outside the
season's free orders) and the holder reports it in their own voice; the judge ends it as done or
failed. Without a model the holder works on alone, slowly, and never finishes. The council panel
shows each venture's holder, since when and the last word back, never the true progress. See
docs/decisions/2026-11-30-ventures.md.

**Threads.** Some things said or ordered come back on their own: a spy sent, a feast promised, a
plot hatched. The model proposes them (the judge's `open_thread`, the talk's `open_thread` tool) and
may hasten or slow one a verdict touches (`thread_ticks`, at most ±2); the engine limits how many
are open, ticks their clocks and fires them (docs/decisions/2026-11-30-open-threads.md). A thread
come back is a matter with no known ways: the model writes its scene and a few ideas in an
advisor's voice from believed numbers only, and the chief settles it in their own words. Left
unanswered it bites, and the model may say it grows worse and will come back again. Advisors and
the judge see open threads by title, stakes and a word for how near they are, never the clock.
Now and then a thread near its end will not wait: it breaks into the talk mid-season (or with the
first order), comes back early as a matter to answer that season, and those at the fire react. The
engine plans it and picks the thread; it is rare (docs/decisions/2026-11-30-interruptions.md).

**Composed scenes.** Each season's matters are a seed plus one or two factors, with a note of how
the seed was last settled (D-048). When a model is available, one call at season start writes every
composed matter's title, the presenter's opening and the situation, in the presenter's voice, from
those tags: it must name every factor, open from the last settlement when there is one ("Last
spring you spared the grove. Now the hunters have nothing to dry the meat."), and invent no
options, numbers or outcomes. The model phrases, the engine decides: the words arrive through the
`setMatterText` action, the options, numbers and outcomes stay the engine's, and the council never
waits for the call. If the call fails or there is no model, the seed card's plain text shows
(`src/llm/composeMatter.ts`, issue #183).
