# The chief's own eyes, and watching the people grow

**Decision:**

1. **The chief has eyes.** Not all information comes from advisors. What is in sight of the chief
   (the camp, or later the settlement or capital they live in) is observed firsthand: **true, but
   rough**. The engine computes it in one pure function, `observe(state)`, which returns bands and
   a representative count of things to draw, never exact numbers ("the baskets look thin", "a
   crowded camp", "a dozen spears"). The UI may show `observed` alongside `believed` and `perceived`;
   it still never reads `resources` or `traits`.
2. **Numbers stay reports.** The status bar keeps showing `believed` numbers, from advisors. When
   what the chief sees and what they are told disagree, that disagreement is the clue. A big lie
   shows; a small skim hides inside the band. A clever liar keeps lies small.
3. **Out of sight is hearsay.** The hunt's kill before it reaches camp, herds and places beyond the
   camp, other clans, losses in a fight far away, a hidden cache: all of it still arrives through
   reports and the map of reports.
4. **Going to look** is a choice that costs part of the season's time: the chief inspects one
   thing near at hand (the stores, the warriors, the hunters' return, the sick) and learns its
   exact truth now. **People notice, for better and worse** (Mike, 2026-12-01: "there could also be
   positive effects. Inspect the troops can be good for morale"). Being seen by the chief can lift
   spirits: inspecting the warriors raises their morale and the War Leader's standing; walking among
   the families raises cohesion; visiting the sick shows care. It can also sting: an honest advisor
   whose work is checked again and again may feel distrusted, and a guilty one hurries to cover up
   first. The lift fades with repetition and the sting grows, so the same inspection every season
   reads as distrust rather than leadership. Trust versus oversight stays an unresolved tension
   (VISION.md); which way an inspection lands depends on what is inspected, how often, and whose work
   it is.
5. **Sight does not grow with the realm.** It always reaches about one community. Settled eras see
   the settlement but not the far fields; a kingdom's ruler sees the capital. A tour of a province
   shows the truth of what the chief is shown, which later eras can stage (show villages). Later
   eras add **instruments** (maps by surveyors, statistics, news), each a channel with its own
   hidden quality and bias (DESIGN.md 7.9).
6. **Watching it grow is a goal in every era.** Control stays through orders and leadership, but
   the Civ/SimCity pleasure of seeing the settlement (micro) and the polity (macro) change must be
   on screen: people and tents filling the camp, a short "what changed" replay when a season turns,
   the band's trail on the map, parties leaving and coming home (and how many come home, seen with
   your own eyes). Later: buildings under construction, fields, borders spreading on the map,
   campaigns drawn on the map from reports.

**Why:** Mike, 2026-12-01: "I want *control* to be via orders and leadership but I still want
that civ/sim city feel of watching your settlement (micro) and country (macro) grow and change...
not *all* info comes from verbal reports from advisors. A tribal leader has eyes, too, and isn't
cloistered away from it all. Later era leader has maps, and statistics, and news." Until now the
camp scene was drawn entirely from `believed` (DESIGN.md 4), so a lying advisor painted full baskets
on the screen. Rough, true sight keeps lying in the game (small lies survive, mismatches become
clues), and it shrinks naturally as a share of the realm as the polity grows, which is the game's
argument about distance from the ground (D-046).

**Alternatives:** keep the scene drawn from belief and add only growth visuals (misses Mike's point);
exact sight of the camp (kills every lie about the camp, most of the tribal era's lies); default
picture from reports with looking always an action (closest to today, keeps the chief cloistered).

**Balance:** bots decide on `believed` only and never use `observe`; inspection is a new player
action bots do not take, so the bands in `tests/engine/simulation.test.ts` should not move. If the
sensible bot is later taught to look, that is its own change with its own decision file.

**By:** Mike (direction, 2026-12-01; chose rough, true sight of what is near and the upsides of inspection), Claude (proposal).

## Numbers chosen for "go and look" (#292)

Data lives in `src/content/inspections.ts`; the engine is `src/engine/inspect.ts`. The action is
`{ type: 'inspect', target: 'stores' | 'warriors' | 'people' | 'sick' }`. Bots never send it.

- **Cost:** 1 attention (the same pool as treating advisors). Refused with 0 attention, when not playing,
  or while a set piece, triumph, interruption, parley or appointment is waiting. Ordinary matters do not block it.
- **Result:** a log entry of kind `inspection` with the exact number, and that one `believed` field set to truth
  (stores: food; warriors: warriors; people and sick: population, the count of who is in camp). Nothing else is touched.
  There is no sick count in the model, so "sick" reads the camp's headcount.
- **Responsible office:** stores Hunt Master; warriors War Leader; people Elder; sick Elder (nobody holds healing).
- **Lift** (first look in the window): warriors cohesion +2 and War Leader favour +2; people +2 cohesion; sick +2 cohesion; stores none.
- **Sting:** same target looked at again within **2 seasons**: no lift; the responsible advisor's favour -2, or -4 if their true honesty is 65 or more.
- **Guilty** (an unexposed lie or diversion by that advisor in the last 4 seasons that touched that quantity):
  **50% caught** (exposed, perceived honesty -15 for a lie, loyalty -12 for a diversion, as at the census) or
  **50% cover-up** (belief ends halfway between the told number and truth, a whisper hints at haste, no lift).
- Simulation bands and golden fixtures are unchanged (bots never inspect).
