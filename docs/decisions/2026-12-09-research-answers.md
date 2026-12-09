# Mike's answers to the gameplay research questions (2026-12-09)

**Context:** `docs/research/2026-12-09-gameplay-design.md` ended with six open questions (Q1-Q6).
Mike answered them in the project thread "Research gameplay design and plan builds" on
2026-12-09 (10:29 UTC). His words are quoted; the reading of each is Claude's and is marked where
he gave a one-word answer.

## Q1. Who decides a judged order: the judge, or the dice? **A mix.**

Mike: "a mix. Think DM -- dice introduce randomness but DM is storyteller who decides how to deploy
outcome."

**Decision:** the dice decide *how well* it went, the judge decides *what that means in the story*.
1. The judge first rates the order on a seven-step ladder (irrefutable, very strong, strong, normal,
   weak, very weak, impossible), from the advisor's skill, loyalty, the world, the season and any
   objection, and says why in a few words (Engle matrix games).
2. The fortune roll is no longer `Math.random` in the page: it is drawn from the game's seed,
   turn and order, so the same save gives the same roll. The rating and the roll give the tier:
   success, partial (success at a cost) or failure.
3. The judge then plays the storyteller for that tier: which costs, which complication, who is
   blamed or praised, what the advisor reports. Effects stay inside today's caps.
4. The judge may still move the tier one step, either way, rarely, saying why (keeps the "good
   DM, not a dice machine" rule from the chronicle decision).
Supersedes the part of `2026-11-30-judged-orders.md` and the chronicle amendment that let the judge
read a page roll and pick the outcome freely. Issue: #415.

## Q2. How should fortune be paced? **Hidden per game, with an optional slider.**

Mike asked "what's pacing?" (the rhythm of hard and easy seasons: runs of trouble, then a breather,
not overall difficulty), then answered (10:35 UTC): "Hidden with an optional slider to set it."

**Decision:** each new game draws a hidden temperament for the temper of fortune (#412) from the
seed. The new-game screen offers an optional slider that sets it instead, from gentle (long calms,
short runs of trouble) through steady (a rising rhythm with breathers) to relentless (short
breathers, long hard runs); one end may be "no pattern" (pure chance) if that tunes well. Left
alone, the slider reads "Hidden" and the temperament is named on the game-over screen. Claude's
reading of "slider": a few named stops, not a continuous number. Issue: #412 (updated).

## Q3. A ratchet of customs for faith and culture, now? **Yes.**

Mike: "yes". Read as the first option: build it in the tribal era now, not at settling. Issue: #416.

## Q4. Should orders carry intent (a "why")? **Yes.**

Mike: "yes". Issue: #417.

## Q5. Should advisors feel strain from orders against their nature? **Yes.**

Mike: "yea". Read as the first option, strain as its own hidden value beside fatigue; advisor arcs
(#380) may later read it. Issue: #418.

## Q6. Should the chief be told how the council reads them? **Only by non-verbal clues.**

Mike: "Can tell me non-verbal clues but shouldn't outright tell me."

**Decision:** the council's read of the chief (#413) is never stated as a fact or a number. It shows
in behaviour (who argues, who stays silent) and in described manner: a demeanour line in the
dossier ("waits to see which way you lean before speaking"), a sentence of what the chief sees at
the fire in the season summary ("No one met your eye when you asked who disagreed"). Advisors in
talk speak words only (no stage directions, per the persona rules), so they show it in what they
say and don't say, never by naming it. #413 updated.

**By:** Mike (answers), Claude (readings and wording).
