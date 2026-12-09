# Gameplay design research (2026-12-09)

_Asked by Mike on 2026-12-09: "Do deep research on gameplay design, create/update design docs to
reflect what you find." Written by a Claude thread after reading VISION, DESIGN, ROADMAP, the
decision files and the open issues, so it builds on what is already decided and built rather than
repeating it. Every claim below names its source; where a source was only read through a summary or
is recalled rather than read, it says so._

## How to read this

Each section is one lens: what other games or fields do, what Macrocosm already does, and what is
left. The end of the file has two lists:

- **Filed as issues** (things that fit decisions Mike has already made, so Mahler can build them).
- **Open questions for Mike** (things that would change the game's direction; options laid out with
  tradeoffs, no pick made).

What this research **confirms** matters too, because it says which bets to keep making. In short:
the engine-directs, model-acts split (D-044), seed-plus-factors matters (D-048), open threads with
clocks, hidden traits revealed at the end, and the chief's rough eyes all match what the best
current practice recommends. The gaps are in **pacing**, **the council reacting to how the chief
leads** (not only to single acts), and **offline variety in what advisors say**.

## 1. Emergent stories from simulation (RimWorld, Dwarf Fortress, Old World, King of Dragon Pass)

**What they do.**

- RimWorld and Dwarf Fortress are "story generators": the fun comes from chains of consequence
  (a failed rescue leads to hunger, a death, a breakdown), characters with moods the player cannot
  control, and **minimal presentation that invites the player to fill in meaning (apophenia)**.
  Off-screen changes ("ellipses": an expedition away, a mood shifting unseen) make characters seem to
  have inner lives. [Game Developer, RimWorld/Dwarf Fortress storytelling]
- Old World's events are "a virtual deck of event cards": trigger, requirements, effects. Each event
  **binds subjects** (a character, city, family, law, tech) chosen at random among those that pass
  tests, including tests on relationships between subjects ("a character vengeful toward another").
  Events are loosely coupled: one event makes the leader a Drunk, another requires a Drunk leader,
  and writers never coordinate. 3,000+ events at launch. Johnson favoured **transparent** triggers
  over opaque ones. [Soren Johnson, Old World Designer Notes #9]
- King of Dragon Pass puts a ring of seven advisors beside every scene. **Each advice line is gated
  by conditions on the advisor's skills and the simulation** and tagged with the option it
  recommends, so advice is varied, biased by who is speaking, and tied to the state. Scenes are
  templated from state (the clan with the best relations, the strongest rival), and late-game
  choices echo decisions made hours earlier. [IF50, "1999: King of Dragon Pass"]

**What Macrocosm has.** Seeds plus factors (D-048) are Old World's trigger-plus-subject binding in
small. Hidden traits, quirks, memories and the off-screen hunt party (#295) give ellipses. Second
opinions (#6, `src/engine/opinions.ts`) give a KoDP-style ring.

**The gap.** Second opinions come from **nine fixed sentences** in `src/engine/text.ts`
(`opinionText`: three each for honest, agenda and undercut). Offline, every advisor sounds the same
and the lines repeat within a few seasons. Mike's first complaint was "formulaic". KoDP and Valve
(section 4) both solve this the same way: many short lines as data, each with conditions, and the
most specific match wins. **Filed as an issue** (counsel lines as data).

## 2. Pacing: storytellers and directors (RimWorld, Left 4 Dead)

**What they do.**

- RimWorld's storytellers weigh each incident against colony wealth, colonist count, recent deaths
  and **time since the last major event**. Cassandra follows a rising curve: push hard, give
  breathing room, push again. Phoebe leaves long gaps. Randy has no pacing rules. An "adaptation"
  score grows while you do well and **drops when you take damage**, so a beaten colony gets room to
  recover. [RimWorld wiki, AI Storytellers]
- Left 4 Dead's AI Director tracks each survivor's "intensity" and cycles **build up, sustain peak,
  peak fade, relax**; in relax it holds threats back until intensity falls. [Booth, "The AI Systems
  of Left 4 Dead", Valve 2009; read from memory of the slides, not re-read this time]

**What Macrocosm has.** Matter draws are weighted by content and cooled for four seasons after a
seed is settled (`cooledWeight` in `src/engine/compose.ts`). Interruptions are rare by rule
(35%, never within three seasons). Raids follow the rival's strength. Nothing tracks **how hard the
last few seasons were**, so a hunger season can be followed by a raid and then a sickness, or by
three quiet seasons in a row, by chance alone.

**The gap.** A small deterministic "temper of fortune" in the engine: a tension value fed by
recent losses (people, food, cohesion, raids, crises) and quiet seasons, with phases (building,
peak, respite), and an optional tone tag on seeds so trials are drawn less in a respite and more
after a long calm. **Filed as an issue** (engine plus a balance check). Whether Mike picks a
temperament at the start is an open question (Q2).

## 3. Delegation and the principal-agent problem (mission command, Shadow Empire, Axioms of Dominion, CK3)

**What they do.**

- US Army mission command doctrine (ADP 6-0) rests on competence, **mutual trust**, shared
  understanding, **commander's intent**, mission orders, **disciplined initiative** and risk
  acceptance. Intent is "a clear and concise expression of the purpose of the operation and the
  desired military end state", so subordinates can act without further orders when the plan
  breaks. Disciplined initiative means following the plan until it no longer fits, then acting
  toward the intent and reporting back. Trust "is built over time through shared experiences".
  [ADP 6-0, 2012]
- Shadow Empire gives each leader ratings matched to jobs (director, governor, commander), a
  relation score that changes performance, and a cost to firing senior people. [Slitherine dev log 4]
- The Axioms of Dominion design blog argues most strategy games treat the player as "a hivemind
  with unlimited attention and drones that execute flawlessly"; it wants one delegation system for
  councils, regents and generals, attention points that force delegation, and **coups that emerge
  from real resources and control, not timers**. [Axioms of Dominion, "Delegation"]
- Crusader Kings III's stress: characters gain stress when made to act against their traits, and
  high stress leads to coping habits and breakdowns. [PC Gamer on CK3 stress; the Paradox dev diary
  pages blocked the fetch, so this is from the article and memory]

**What Macrocosm has.** Most of this, and more than these games: the four-gate delegation pipeline,
hidden motivators, load and burnout, the hidden leash (`rein`, #392) read from praise and rebuke,
coups from discontent and power, appointments with backers.

**The gaps.**

1. **The council does not react to the chief's pattern of leadership**, only to single acts. Real
   teams learn whether it is safe to disagree. Edmondson's research on psychological safety found
   that teams who believe they will not be punished for speaking up report more errors and learn
   more. [Edmondson 1999, "Psychological Safety and Learning Behavior in Work Teams", ASQ] A chief
   who always overrules objections, or rebukes the bearer of bad news, should end up with a council
   that stops arguing (yes-men) and hides more; a chief who heeds good counsel gets franker advice.
   This is also the "mind game" idea (D-045): the game watches how you play and answers it.
   **Filed as an issue** (the council reads the chief's habits). It fits the hidden purpose: the
   lesson arrives only through what advisors do.
2. **Orders carry no intent.** Today an order is an option; a misunderstanding swaps it for another
   option. Mission command suggests a "why" on the order lets a good subordinate adapt when things
   change, and a bad one hide behind it. This would change how orders feel, so it is an **open
   question** (Q4), not an issue.
3. **Acting against someone's nature.** CK3-style strain when an advisor is ordered against their
   motivator (a faith-driven elder told to cut the sacred grove) would add a cost beyond load. It
   overlaps advisor arcs (#380), so it is an **open question** (Q5).

## 4. Quality-based narrative and salience (Emily Short, Failbetter, Valve)

**What they do.** Storylets are small units of content, each with conditions on qualities, picked
when they fit. [Emily Short, "Storylets: You Want Them"] Valve's dynamic dialog (Left 4 Dead 2)
stores every line as a rule with criteria over a big bag of facts, including memory facts ("has
already said this"); **the rule matching the most criteria wins**, so writers add specific lines
on top of general ones without touching code. [Ruskin, GDC 2012, "AI-driven Dynamic Dialog through
Fuzzy Pattern Matching"; Emily Short's write-up]

**What Macrocosm has.** Briefings are storylets with `when` conditions; factors are qualities.

**The gap.** The same pattern is missing for short spoken lines (second opinions, reactions,
greetings, season-summary lines). The counsel-lines issue builds the pattern once, for second
opinions, so later lines can reuse it.

## 5. Choice under pressure and creeping normality (Frostpunk, Suzerain)

**What they do.**

- Frostpunk keeps **hope and discontent as two separate meters** (both can be full, both empty).
  Its book of laws first fired from events, which gave the player no say over timing; the team
  moved to laws the player enacts when they choose, **each step building on the last**, modelled on
  "creeping normality": "that's basically how totalitarian states are born." The game never
  judges; players judge themselves. [PC Gamer, Frostpunk developers on hope and the book of laws]
- Suzerain (governing through ministers) is in the bootstrap notes (docs/RESEARCH.md); nothing new
  was found this time that changes the picture.

**What Macrocosm has.** Cohesion plus the voices' moods; the faith-and-culture domain in DESIGN 7.13
("which stories, rites and taboos to uphold") is only a table row.

**The gap.** A ratchet of customs for the band (each custom unlocks a harsher or holier next one,
the voices react, advisors argue from their worldview) would give faith and culture its own
mechanic, Pirates-style. It is a new domain, so it is an **open question** (Q3).

## 6. Language models in games (2025–2026 practice)

**What current work says.**

- **Keep the world as validated state, not prose.** A June 2026 paper builds a game master agent
  that is the only writer of world state, runs Plan, Diff, Validate, Apply each turn (schema,
  permission scope, game rules), logs events for replay, and **re-injects memory from committed
  state every turn instead of relying on chat length**. Prose is never validated, only the
  structured change. Known gaps: details outside the schema drift, and model calls must be recorded
  to replay. [Huang, Li, Fang, "Orchestrated Reality", arXiv 2606.16014]
- **Separate "interpret what the player did" from "write the next line".** Dramamancer uses one
  model call to write and another to check, after each player input, which authored events' conditions
  are now met. It opens scenes with author-written lines shown verbatim and pauses for the player
  only after meaningful progress. [Wang et al., arXiv 2601.18785, Jan 2026]
- **Natural-language triggers need cooldowns and fallbacks.** Drama Llama's storylet triggers were
  detected inconsistently, and its authors list missing cooldowns, repeatable and fallback triggers
  as the next work. Authors needed only 3–4 good triggers per story. [Sun et al., arXiv 2501.09099]
- **A design review of Hidden Door** (an LLM story game) found: choices that change nothing destroy
  agency; there was no grounded world model, so places and relations drifted; prose was inflated;
  pacing lingered on trivia and rushed real beats. It recommends grounded state updated every
  turn, outlining the next beat before writing, a consequence generated with every choice, and
  **failures that change the world**. What worked: state kept as cards, and callbacks to earlier
  choices. [Ian Bicking, "Hidden Door at launch", 2025]
- **Matrix games** (Chris Engle's wargame format) are the tabletop ancestor of the judged order:
  a player argues "action, result, reasons", others may counter-argue, an umpire rates the
  argument's strength on a ladder (irrefutable, very strong, strong, normal, weak, very weak,
  stupid), and a die roll against that rating decides it. [balagan.info, "Engle Matrix Game";
  CSIAC, "Adjudication in Wargaming for Discovery"]

**What Macrocosm has.** Almost all of the first four: the engine is the only writer (`reduce`),
model output enters as capped actions, the chronicle and talk memory re-inject facts from state,
model-written matters are words only, judged actions are logged so saves replay from state.

**The gap.** The judge both reads a fortune roll and chooses the outcome, and may set the roll
aside "when the story is better for it" (owner decision on #151 and the chronicle). The matrix-game
pattern is the alternative: the model rates how plausible the order is, objections count against
it, and the engine rolls. That trades some story-sense for fairness and legibility. It changes an
owner decision, so it is an **open question** (Q1).

## 7. Settlement growth and watching things change

Covered in depth by the eyes-and-growth decision (2026-12-01) and the art decisions (2026-12-06).
The one addition from this research: RimWorld's "apophenia" point argues **for** the current
direction of small, rough, readable figures over detailed ones, as long as the player has bonded
with the people first. No change proposed.

## Filed as issues (Mahler builds these)

| Issue | What | Why (lens) |
|---|---|---|
| #411 Counsel lines as data | Second opinions drawn from a zod-validated table of lines with conditions; most specific match wins; dozens of lines per kind | KoDP advice ring, Valve dynamic dialog (sections 1, 4) |
| #412 The temper of fortune | A deterministic tension value with build-up, peak and respite phases; seeds tagged as trials or respites are weighted by it | RimWorld storytellers, L4D director (section 2) |
| #413 The council reads the chief | Habit counters (heeded vs overruled counsel, messengers punished, initiative praised); they change how often advisors speak frankly, and the talk brief says how the council reads the chief | Mission command trust, psychological safety, Ender's mind game (section 3) |

Each is also a line in ROADMAP.md ("Design research follow-ups").

## Open questions for Mike

**Answered 2026-12-09:** see `docs/decisions/2026-12-09-research-answers.md`. Q1 a mix (dice set how
well it went, the judge tells what it means, #415); Q2 hidden per game with an optional slider (#412); Q3 yes, now (#416); Q4 yes (#417);
Q5 yes (#418); Q6 only non-verbal clues (#413). The options below are kept as they were asked.

**Q1. Who decides a judged order: the judge, or the dice?**
- *A. Keep today's rule.* The judge reads the roll, picks the outcome inside the caps, may bend the
  roll for story. Strength: the most dramatic, a good game master. Weakness: hard to tell luck from
  the model's taste; outcomes can drift toward what makes a good story rather than what is likely.
- *B. Matrix-game ladder.* The judge only rates plausibility (seven steps) and names the reasons;
  advisors' objections can lower the rating; the engine rolls with the game's own dice and the
  judge narrates the result. Strength: fair, replayable from the seed, the player can learn what
  makes a strong order. Weakness: less room for the model to make a moment land; a new prompt and
  engine path.
- *C. Hybrid.* The engine rolls on the ladder, and the judge may still move the result one step,
  either way, saying why. Strength: keeps a bit of each. Weakness: two systems to tune.

**Q2. How should fortune be paced?**
- *A. One fixed temper* (rising challenge with respites). Simplest; one balance target.
- *B. Choose at new game* (steady rise / long calms / no pattern), like RimWorld's storytellers.
  Strength: Mike can tune the feel. Weakness: three balance targets.
- *C. Hidden per game*, revealed on the game-over screen. Strength: fits "no single right answer".
  Weakness: a bad run may feel unfair with no way to know why.
The filed issue builds A and leaves room for B or C.

**Q3. Should faith and culture get its own mechanic now: a ratchet of customs (Frostpunk-style)?**
- *Now (tribal):* rites and taboos the chief adopts, each opening a stronger next step; voices and
  advisors react. Gives the band era a missing domain. Costs tribal-era build time.
- *At settling (M4):* customs become the first laws of the settlement. Fits the political-system
  choice there; leaves the band era as it is.
- *Not as its own mechanic:* keep culture as briefings only. Less to build; the domain stays thin.

**Q4. Should orders carry intent (a "why")?**
- *Yes:* the chief states the purpose (from a short list or in words); a competent, loose-reined
  advisor may change the plan to serve it, a dishonest one may use it as cover. Closer to how real
  command works; adds one choice per order.
- *No:* keep orders as options and let the leash (#392) carry all initiative. Simpler; less to
  read per season.

**Q5. Should advisors feel strain from orders against their nature (CK3-style)?**
- *Yes, as its own meter* beside fatigue. Clear and readable; another hidden number.
- *Fold it into advisor arcs (#380)*: repeated orders against a motive push that motive to change.
  Fewer systems; slower to show.
- *No:* motivators already decide diversion. Simplest.

**Q6. Should the chief be told how the council reads them?**
The filed issue keeps it hidden, showing only in behaviour and in advisors' words when a model is
present. Alternatives: a line on the season summary ("The council has learned not to argue with
you"), or a reveal on the game-over screen only.

## Sources

- Game Developer, "RimWorld, Dwarf Fortress, and procedurally generated storytelling": https://gamedeveloper.com/design/rimworld-dwarf-fortress-and-procedurally-generated-story-telling
- Soren Johnson, "Old World Designer Notes #9: Events": https://www.designer-notes.com/?p=1733
- IF50, "1999: King of Dragon Pass": https://if50.substack.com/p/1999-king-of-dragon-pass
- RimWorld wiki, "AI Storytellers": https://rimworldwiki.com/wiki/AI_Storytellers
- Michael Booth, "The AI Systems of Left 4 Dead" (Valve, 2009): https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf
- US Army, ADP 6-0 Mission Command (2012): https://irp.fas.org/doddir/army/adp6_0.pdf
- Slitherine, "Shadow Empire developer log 4: leaders and factions": https://www.slitherine.com/news/shadow-empire-developer-log-4-leaders-and-factions
- Axioms of Dominion, "Delegation": https://axiomsofdominion.substack.com/p/the-axioms-of-dominion-delegation
- PC Gamer, "Crusader Kings 3's best feature is that you can get so stressed out you die": https://pcgamer.com/crusader-kings-3s-best-feature-is-that-you-can-get-so-stressed-out-you-die
- Amy Edmondson, "Psychological Safety and Learning Behavior in Work Teams" (1999): https://web.mit.edu/curhan/www/docs/Articles/15341_Readings/Group_Performance/Edmondson%20Psychological%20safety.pdf
- Elan Ruskin, "AI-driven Dynamic Dialog through Fuzzy Pattern Matching" (GDC 2012): https://cdn.fastly.steamstatic.com/apps/valve/2012/GDC2012_Ruskin_Elan_DynamicDialog.pdf ; Emily Short's notes: https://emshort.blog/2012/03/16/gdc-2012-talk-on-dynamic-dialogue/
- Emily Short, storylets: https://emshort.blog/tag/quality-based-narrative/
- Emily Short, "Versu: Content Structure" (character, genre and story layers): https://emshort.blog/2013/02/22/versu-content-structure/
- PC Gamer, "Frostpunk developers on hope, misery, and the ultimately terrifying book of laws": https://www.pcgamer.com/frostpunk-developers-on-hope-misery-and-the-ultimately-terrifying-book-of-laws
- Huang, Li, Fang, "Orchestrated Reality: From Role-Play to Living, Playable Game Worlds" (arXiv 2606.16014, June 2026): https://arxiv.org/pdf/2606.16014
- Wang et al., "Design Techniques for LLM-Powered Interactive Storytelling: A Case Study of the Dramamancer System" (arXiv 2601.18785, Jan 2026): https://arxiv.org/html/2601.18785v1
- Sun et al., "Drama Llama: An LLM-Powered Storylets Framework" (arXiv 2501.09099, Jan 2025): https://arxiv.org/html/2501.09099v1
- Ian Bicking, "Hidden Door at launch: design review of an LLM-driven story game" (2025): https://ianbicking.org/blog/2025/08/hidden-door-design-review-llm-driven-game.html
- balagan.info, "Engle Matrix Game": https://balagan.info/engle-matrix-game
- CSIAC, "Adjudication in Wargaming for Discovery": https://csiac.dtic.mil/articles/adjudication-in-wargaming-for-discovery
