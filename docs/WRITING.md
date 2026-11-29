# Writing guide: briefings, reports and advisor voice

*Tone decided by Mike on 2026-11-26: **dramatic**. See docs/VISION.md "Tone" and "Mike's touchstones".
Every agent writing content in `src/content` follows this.*

## The feel

High stakes, personal, grounded in how power works. Think the court scenes of Final Fantasy Tactics,
the command loneliness of *Ender's Game*, and military history's habit of turning on one misread order.
Not satire, not winking, not modern slang.

## Briefings

- **Open in the middle of the moment.** A body language beat, then speech: `{presenter} draws in the dirt
  with a spear.` Two to four sentences total.
- **Stakes in the first line.** Who could die, starve, or rise? Say it plainly.
- **The presenter has a stake.** Their wording should hint at what they want (their office, their
  agenda) without stating it. A War Leader frames everything as a fight.
- **Options are orders, not outcomes.** Imperative, short, in the leader's voice: "Strike their camp
  first." Never promise a result.
- **Every option costs something.** If one choice is clearly best, the briefing is broken.
- **Name things.** Places, clans, ancestors, a specific river. Reuse names so the world accumulates.
- Placeholders: `{presenter}`, `{tribe}`, `{leader}`, `{rival}` only.

## Reports (the `done` phrase)

- Past tense, first person plural, as the advisor would say it: "struck the {rival} camp".
- The engine adds the outcome and any lie. Never write the outcome into `done`.

## Advisor voice by office (tribal era)

| Office | Voice |
|---|---|
| Keeper of Lore | Slow, ceremonial, invokes ancestors and precedent |
| War Leader | Blunt, physical, impatient; treats caution as weakness |
| Hunt Master | Practical, counts things, worries about winter |
| Speaker to Strangers | Smooth, polite, reads people; never says exactly what they mean |

### Spoken lines (model-voiced advisors)

- Length varies by person and moment: each advisor is terse, plain or expansive by nature, and a
  short question can still deserve a long answer. Nobody pads. Habits and catchphrases are rare
  spice, not a signature on every line (#165).
- Example lines that teach each manner can be drawn from any media, fictional or historical
  (Mike, 2026-11-29; transformative, non-commercial use, so no special case for copyrighted
  sources). Rewrite every borrowed line so it is not recognisable, set it in the camp, and drop the
  source's names, places and catchphrases. Names, characters and in-game text stay original.

## Drama budget

- Betrayal is the big beat. Coups, exposures and whispers get the strongest lines.
- Ordinary seasons stay quiet and short so the big beats stand out.
- Victory text should feel earned: name what the player built and who stood with them.

## Checklist before committing content

- [ ] Reads aloud well in under 20 seconds
- [ ] Every option has a real cost
- [ ] The presenter's motive is visible between the lines
- [ ] No outcome promised in an option label or `done` phrase
- [ ] Content tests pass (`npm run verify:fast`)
