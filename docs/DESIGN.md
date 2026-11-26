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

## 2. Characters [built]

Each advisor holds one office (tribal era: Keeper of Lore, War Leader, Hunt Master, Speaker to
Strangers) and has:

| Hidden (truth)                                 | Visible (impression)                                     | Relationship                                   |
| ---------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------- |
| competence, loyalty, ambition, honesty (0-100) | `perceived` copies, fuzzed at start, updated by evidence | favor (-100..100), fear (0-100), power (0-100) |
| secret agenda: glory, wealth, tradition, power |                                                          | rival (another advisor)                        |

The UI only shows impressions, in words ("seems capable"). The truth is revealed on the game-over
screen, which doubles as the game's teaching moment.

## 3. The delegation pipeline [built]

`src/engine/resolve.ts`. Every order passes four gates. All probabilities come from `odds()`.

1. **Interpretation.** `understand = 30 + clarity×0.4 + competence×0.4` (5..98). Failing it means
   the delegate executes a _different_ option from the same briefing, and honestly reports it as
   what you asked ("Just as you commanded."). The player can notice the mismatch.
2. **Agenda.** If the option tempts their agenda, or their ambition exceeds loyalty by 20+, they may
   divert it: `20(if tempted) + (ambition−loyalty)/2 + power/5 − fear/4 − favor/10`, max 60%.
   Diversion downgrades the outcome one step and adds the option's `divert` effects (usually power
   for them, a cost for you). It is always concealed.
3. **Execution.** `success = 50 + competence − difficulty` (5..95), then 25% partial, else failure.
   Acting outside one's office costs competence (−10 if listed as able, −25 if not).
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
- **Plots** last 4 seasons before a coup. Discontent falling below 15 may end one.
- **Whispers:** loyal, honest advisors may warn you of a plot. Ambitious advisors may falsely accuse
  their rival. The player must judge the informant.
- **Coups:** attack = plotter power + d30 (+10 for the War Leader) vs. defense = 30 + cohesion/4 +
  half the power of loyal non-plotters. Success ends the game. Failure kills the plotter and frightens everyone.

Treatments: **praise** (+favor, +loyalty, −fear), **reward** (10 food; +favor, +loyalty, +power,
+ambition), **rebuke** (+fear for them and a little for all, −favor, −loyalty), **banish** (replace them;
everyone's fear rises; a powerful exile may fight on the way out).

## 6. Tribal era economy [built]

Food production per season = population × (6, 7, 8, 2)/10 for spring..winter, plus tech bonuses;
consumption = population/2 + warriors×0.3. Surplus beyond 2× population rots; winter spoils 1/8
without Pottery. Growth when food exceeds population (not in winter). Starvation kills people and
cohesion. The Ash Clan grows 0-4 strength per season and raids when stronger than your defense.

**Win:** host or force the Gathering of Clans (needs Oral Law and 100+ people) and reach 110 people.
**Lose:** fewer than 15 people, cohesion 0, a successful coup, or 80 seasons pass.

Tuning target (bots, enforced by tests): a sensible bot wins 20-70%, a random bot clearly less;
coups 2-40% of games. Current: sensible ≈39%, random ≈11%, coups ≈10-16%.

## 7. Eras and scale [planned]

Each era changes three things: **offices** (who you can delegate to), **channels** (how information
reaches you: rumor → scribes → spies → press → polling → intelligence agencies, each with its own
bias), and **institutions** (rules that constrain you: councils of elders, law codes, senates,
constitutions, courts). Political systems are institution bundles (chiefdom, monarchy, oligarchy,
republic, theocracy, one-party state, democracy, technocracy).

Tech is a web of discoveries, each unlocked by a _decision about what to pursue_ plus an advisor's
execution, so research is also subject to agendas.

Victory paths [planned]: conquest, prosperity, culture/legacy, science (planetary project), and
**legitimacy** (be the first ruler of a planetary government that consents to your rule).

## 8. Natural language [planned]

Long-term, players talk to advisors in free text. The rule: **the LLM is the actor, the engine is
the director.** The engine decides every outcome deterministically; the model only (a) maps the
player's words onto structured engine actions (validated by schema, with clarification when
ambiguous) and (b) voices advisors using the facts the engine hands it, including the lies the
engine decided they tell. Misunderstanding stays an engine mechanic, so a model's parsing mistakes
never silently become game outcomes. See docs/DECISIONS.md D-005.
