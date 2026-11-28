# Game design

_Living document. Describes the rules as built (marked **[built]**) and as planned (**[planned]**).
Numbers live in code; this explains intent. Tuning changes go in docs/DECISIONS.md._

## 1. The season loop [built]

One turn is a season (spring, summer, autumn, winter). Each season:

1. **Briefings arrive.** Two matters, drawn by weight from content whose conditions match the
   world. Conditions read what the leader _believes_, not the truth.
2. **The leader decides.** For each briefing: pick an option, and pick who carries it out.
3. **The leader tends the court.** 2 attention points per season: praise, reward, rebuke, banish.
4. **End season.** Orders resolve through the delegation pipeline, then upkeep (food, growth,
   lore), threats (the rival clan), the winter census (winter only), the court (loyalty drift,
   plots, whispers, coups), and the win/loss check.

An unanswered briefing is decided by its presenter, who picks the option that suits their agenda and
gains standing for it. Neglect empowers subordinates.

### 1.1 Intro & tutorial [built]

New games open with a dramatic preamble and guided walkthrough before handing off to unguided seasonal play:

1. **Narration slides:** 3–5 slides establishing the leader's inheritance, the state of the band, the geography of the Levant (`{here}`), and the threat of the rival Ash Clan (`{rival}`). Previous/Continue controls allow paging back and forth.
2. **Council introduction:** The initial council (Keeper of Lore and Hunt Master) greet the new leader with in-character dialogue. Players can inspect each advisor's dossier (`AdvisorSheet`) directly from the greeting cards.
3. **Voice detection:** When running inside `claude.ai` with active voices (`window.claude`), the council introduction explains the Talk/Summon button for direct oral council; when outside or voices are inactive, this is cleanly omitted.
4. **Coached matter:** In season 0, a docked walkthrough card explains executive orders, delegation clarity/difficulty, court attention points, and doubtful reports, providing glowing focus highlights on the real UI controls (options, delegates, attention, and end-season button).
5. **Skip preference:** A "Skip the telling" toggle on the Title screen immediately enters unguided seasonal play; this preference persists across browser reloads in `localStorage` under `macrocosm.skipIntro`.

## 2. Characters [built]

The leader is an inherited chief who starts with a council of two: the **Keeper of Lore (elder)**
and the **Hunt Master**, who both served the predecessor. The game seeds a starting backstory flag
reflecting their shared history (e.g. `predecessor_favoured_hunter`, `elder_owed_a_debt`,
`elder_resented_predecessor`), which unlocks early character-defining briefings.

New offices arrive dynamically as needs arise:
- The **War Leader** arrives when hostile stranger threats appear (e.g. Ash Clan raids or rival strength exceeds 14).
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
   what you asked ("Just as you commanded."). The player can notice the mismatch.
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
   reveals the talent to the player.
4. **Report.** On a bad outcome they may lie and claim success:
   `(100−honesty)×0.6 + fear×0.4 − favor/5`, max 90%. Fear makes people lie; favor makes them honest.

True effects change the world. Reported effects change what the leader believes. Delegation itself
grants +2 power. Your impression of their skill follows what you were _told_.

## 4. Fog and truth [built]

- The header shows **believed** resources. They drift from truth as lies accumulate.
- The **camp scene** is drawn from belief too: tents, stores, spears and lore scale with what you
  were told, so a lying Hunt Master shows you full stores. The rival appears only as a rumor bucket
  (few, growing, strong, a horde), turning red after a recent raid.
- **Winter census:** belief snaps to truth, the discrepancy is announced, and each concealed
  lie/diversion has a 55% chance to be traced to its author (their perceived honesty/loyalty drops).
- **Raids** are reported by the War Leader, who may minimize losses.

## 5. The court [built]

Each season: loyalty drifts toward `50 + favor/2`; fear and favor decay; power above 20 decays by 1;
powerful advisors grow more ambitious.

- **Discontent** = `ambition + power/2 − loyalty − fear/2 − favor/4`. Above 30 a plot may begin.
  Advisors driven by duty or craft never plot coups (their plot count remains 0).
- **Plots** last 4 seasons before a coup. Discontent falling below 15 may end one.
- **Whispers:** loyal, honest advisors may warn you of a plot. Ambitious advisors may falsely accuse
  their rival. The player must judge the informant.
- **Coups:** attack = plotter power + d30 (+10 for the War Leader) vs. defense = 30 + cohesion/4 +
  half the power of loyal non-plotters. Success ends the game. Failure kills the plotter and frightens everyone.

Treatments: **praise** (+favor, +loyalty, −fear; advisors motivated by recognition gain extra favor and loyalty),
**reward** (10 food; +favor, +loyalty, +power,
+ambition), **rebuke** (+fear for them and a little for all, −favor, −loyalty), **banish** (replace them;
everyone's fear rises; a powerful exile may fight on the way out).

- **Office arrivals:** at season end, unarrived offices are evaluated against condition triggers. When triggered,
  the new advisor is generated, assigned rivals within the expanded council, and announced with a dramatic arrival
  court event before next season's briefings are drawn. Only living advisors present briefings.

## 6. Tribal era economy [built]

Food production per season = population × (6, 7, 8, 2)/10 for spring..winter, plus tech bonuses;
consumption = population/2 + warriors×0.3. Surplus beyond 2× population rots; winter spoils 1/8
without Pottery. Growth when food exceeds population (not in winter). Starvation kills people and
cohesion. The Ash Clan grows 0-4 strength per season and raids when stronger than your defense.

**Triumph:** host or force the Gathering of Clans (needs Oral Law and 100+ people) and reach 110 people. Reaching it is a milestone you play past.
**Lose:** fewer than 15 people, cohesion 0, or a successful coup. There is no turn limit (D-013). (Coups become playable crises in M3, see 7.1 and 7.6.)

Tuning target (bots over 80-season horizon, enforced by tests): a sensible bot reaches the Gathering triumph in 20-70%, a random bot clearly less (at least 10 percentage points lower);
coups 2-40% of games. Current: sensible ≈39%, random ≈11%, coups ≈10-16%.

## 7. Campaign design [planned]

_Agreed with Mike in the design interview of 2026-11-26 (DECISIONS D-013 to D-020). This is the
target the roadmap builds toward. Sections 1-6 describe what exists today; where they differ, this
section wins and the difference is a roadmap item._

### 7.1 The shape of a game

- **One endless campaign, played at your pace.** No turn limit (MAX_TURNS goes). It runs from a
  nomadic band to planetary government for as long as Mike wants to keep playing.
- **Triumphs, not victories.** Big milestones (uniting the clans, founding a city, a kingdom, a
  planetary government, and each strategy's own peaks) get a dramatic moment and a "continue"
  button. The game is lost only when **your line ends** (no acceptable heir) or **the people scatter**
  (population or cohesion collapse).
- **Time compresses as the world grows.** A turn is a season in the tribal era, a year in settled
  eras, and longer later. Era content declares its own turn length.

### 7.2 The governing principle: zoom out

The game starts small, tactical and hands-on, and becomes strategic and delegated as it grows. A
band chief chooses which valley to hunt. An emperor chooses a war aim and a general. Fine-grained
options **disappear by scale**, not by menu: the bigger the polity, the fewer details reach the
leader and the more must go through someone else. This applies to every system (food, war,
exploration, discovery, diplomacy). When designing a new briefing, ask: "at this scale, would the
ruler really decide this, or only hear about it?"

### 7.3 Who you are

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

### 7.4 The opening: survival on the move (tribal era)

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

### 7.5 What you decide each turn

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


### 7.6 Betrayal

- **A successful coup is a crisis you play out**, not an instant game over: one last briefing (flee,
  fight, bargain), with odds set by who actually stayed loyal. The reveal happens there, in the
  scene. Losing the crisis can still end the reign (and if there is no heir, the game).
- **Every betrayal must make sense in hindsight.** The clues were in your reports, whispers and
  census discrepancies. The game-over or reign-over screen shows the trail.
- **Every strategy breeds its own traitors** (7.8).

### 7.7 War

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

### 7.8 Strategies: every strategy breeds its own traitors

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

### 7.9 Information and truth

- **Channels grow by era:** rumour → scribes → spies → a press → polls → intelligence agencies.
  Each has its own bias. Truth comes from comparing sources.
- **Certainty stays rare and costly:** the census, an audit, or seeing for yourself on a journey.
  Personal journeys (settled eras on) reveal truth where you go, but someone rules while you're
  away: you choose the regent, reports reach you late and filtered, and a regent may decide they
  like the seat.
- **"Objective" measures are only as good as the institutions that produce them.** Later eras show
  numbers like output (GDP) and approval. Their accuracy depends on investment: a strong bureaucracy
  makes them reliable; brutal totalitarianism makes people tell the state what it wants to hear,
  so the numbers look great and mean little. Each measure has a hidden quality the player can only
  infer.

### 7.10 Eras and political systems

- **An era change is your decision**, available once conditions are met (settle down, crown
  yourself, found a republic). The council fights over it.
- **You choose the political system at the transition** (council of elders or hereditary chief;
  kingdom or republic; and so on). A political system is a bundle of institutions that decides who
  holds power legitimately and what can constrain you.
- **Transitions are the most coup-prone moments** in the game.
- Each era changes offices, information channels, institutions, and turn length.

### 7.11 Discoveries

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

### 7.13 Each domain plays differently, and they all add up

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
| Faith and culture | Which stories, rites and taboos to uphold; they move the voices of the people | |
| Discovery | Back or bury an advisor's pitch; a wager on uncertain payoff | Civ tech, Shadowrun runs |

Borrowing: mechanics and structures from other games and books are welcome (Mike: "this is a
personal project"). Names, characters, art and text stay original.

### 7.14 People: the heart of the game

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

**Motives can change** through what happens to them: a slighted traditionalist turns to power, a
wealth-seeker made rich turns to glory, a soldier who loses a son turns to kin. Advisors have arcs.

**People remember.** Each advisor keeps a short list of **debts and grudges** about you and each
other ("you shamed me before the council", "you kept your word about my son"). Memories fade
unless renewed, drive choices, whispers and reports, and later feed the conversation layer.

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

### 7.15 Settling down: the first settled era

- **Turns become years.** Land is the economy: fields, herds and storage. A few lasting builds
  (granary, shrine, wall) are big decisions with upkeep and consequences; a granary is a target for
  raiders and for embezzlers.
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

## 8. Natural language [in playtest]

Mike's verdict after the first builds (2026-11-26/27): the multiple-choice loop alone feels
formulaic, in both the range of decisions and the question, answer, repeat rhythm. He wants
advisors who are people you talk to, with non-determinism treated as a feature "so long as it has
some rails to run on". With voices, "the narrative is much better" (playtest, 2026-11-27).

**Where it runs.** Inside a claude.ai artifact, Claude is reached through the `sample` capability
on Mike's own plan (no API key). Anywhere else (the pages.dev PWA, offline) the game is the plain
multiple-choice game and must stay fully playable. See DECISIONS D-011 and D-041.

**The rule: the engine is the director, the model is the actor.** The engine writes a private
brief for each advisor present: true traits in words, hidden motive and talents, plotting,
unexposed lies, true and believed stores, pending matters with their ids. The model improvises
talk, opinion and texture, but changes the game only through page tools that go through `reduce`
(`give_order`, `treat`). Banishing stays a button.

**What the player gets (built on PR #57, artifact only for now):**
- **Council talk.** One conversation at the chief's fire. Address everyone or any chosen advisors.
  Those addressed answer; others cut in when they have a stake, so advisors argue with each other.
  One model call voices everyone present.
- **Distinct voices.** Each advisor has a fixed manner of speech, a way of addressing the chief and
  a verbal habit (`src/llm/persona.ts`); no two living advisors share a manner. Hidden traits bend
  the voice (evasive when dishonest, careful when afraid). Spoken words only: no stage directions,
  no inner monologue.
- **Matters as situations, not menus** (Mike asked for this "properly", 2026-11-27). With voices
  on, each matter shows only the situation and "Speak to <presenter>"; the old options stay one tap
  away as "Give a plain order instead". In talk, advisors lay the matter out and argue for what
  they would do, never reading options out as a list. If the chief's words truly amount to one of
  the known options, that option is ordered (with any extra words judged on top). If not, the
  matter is **settled the chief's own way**: no option is forced onto the words (the playtest case:
  "no punishment for the woodcutters" was ordered as the option to punish them). The judge decides the whole
  outcome, bounded by the widest effects that matter's own options can reach, so a sound plan can
  match the best known way and a poor one can do worse than the worst. Settling a matter this way
  does not use one of the season's three free orders. Matters that drive engine machinery (moving
  camp, scouting, filling an office) still need one of their own options. If the judge cannot be
  reached, the presenter acts alone as with any unanswered matter.
- **Orders in your own words.** On a matter (an option plus extra instructions, or the chief's own
  way) or off any matter. Advisors may object and say why; if the chief insists, the
  order stands with the objection noted. Sometimes the push succeeds, sometimes the advisor was
  right and it was impossible.
- **Judged outcomes (experiment Mike chose).** Up to three free orders a season are judged at the
  season's end by a separate call that sees true skill, loyalty, honesty, motive, the objection and
  a fortune roll. Its verdict enters the engine as a `judged` action: the engine caps every number,
  applies true effects to the world and reported effects to belief (advisors can lie about it),
  and logs the report, shown in the season summary under "Your Own Orders".

**Planned:**
- **Standing orders** (#98; engine built in #104, see section 7 above): lasting directives the
  engine resolves each season, in the plain game too. Next, council talk maps spoken commands
  onto them through an engine-checked tool.
- **Guided intro** (#99, built in #108): narration, the council introducing itself, and a coached
  first matter before real decisions. Next: voice it with Claude inside the artifact.
- Advisors who come to the chief uninvited; multi-turn scenes and negotiations; memory of past
  talks across seasons.

**North star (Mike, 2026-11-27): an improvising game master.** What Mike is really hoping for is a
simplified (not 3D, not open world) take on the adaptive "mind game" in *Ender's Game*: a game that
follows the player in unexpected directions, with Claude improvising alongside him on top of the
simulation. Use what people running LLMs as RPG game masters have learned (research in progress,
see VISION.md), while the sim keeps the rails. Every new LLM feature should be judged by whether
it lets the player take the game somewhere the content did not plan for.

**What the research says (2026-11-27; full write-up with sources in the Claude Doc "LLM game
masters: lessons for Macrocosm", summarised here).** Projects that made an LLM game master hold
together all keep the world in ordinary code and let the model write only through checked tools
(a function-calling GM scored 4.39 of 5 on consistency against 3.69 for plain prompting). Pinned
facts survive and everything else drifts. Over-compliant GMs break the story. A "no" works
best shown in the world (consequences, another character's argument) rather than as a refusal.
Drama-management research says: accommodate off-script moves and re-plan, intervene rarely and
invisibly, and model the player's style. Proposed next steps, in order:
1. **Chronicle** [built on PR #57, D-043]: Claude records short facts (promises, names, grudges,
   findings) through a `remember` tool in talk and a `remember` line per verdict; briefs carry the
   chronicle, and a talk sends only this season's words (cuts the 6k to 21k prompt growth). The
   judge may also bend the fortune roll, rarely and either way, when it serves the story or the
   fun (Mike: a good DM knows when to ignore the plan or the dice), saying why in its record.
2. **Ventures** [built on PR #57, D-044]: the chief can start something no content offered; it
   becomes engine data (holder, goal, hidden progress) judged each season until it is done,
   fails or is dropped. No-model fallback: the holder works on alone, slowly. Shown in the
   council panel without the true progress.
3. **Pressures and moves**: the brief names threats in motion; Claude may make a small move from
   a fixed list (an advisor comes uninvited, a rumour, a stranger), engine-checked and capped.
4. **Player model**: pure engine counters of the chief's habits (explains intent, checks reports,
   keeps promises, overrules objections) that shape pressures and carry the hidden purpose
   (VISION.md). Never one framework per area (Mike, 2026-11-27: that leads to over-optimising
   and predictable, one-track stories). Competing theories are voiced by advisors and rivals;
   hidden per-game conditions decide which holds; rivals run different playbooks; the judge
   weighs several lenses with a hidden per-game lean. Candidate lenses include mission command
   and close control, selectorate theory and legitimacy, Axelrod's reciprocity and realist
   self-help; see VISION.md.

Misunderstanding stays an engine mechanic for matter orders. Judged free orders are the one place
where outcomes are chosen outside the engine, inside hard caps; bots never use them, so balance
bands are unaffected.
