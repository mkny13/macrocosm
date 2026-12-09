# Organic growth: what the band does leads to discoveries (part of #378, issue #382)

Date: 2026-12-09. Implements the organic half of D-020 and DESIGN.md §7.11.

## Decision

- **Hidden practice, derived not tagged.** At season end, every successful order adds 1 to its delegate's office track (`huntmaster` hunting, `warleader` war, `elder` lore, `speaker` talk). A season camped where water is 60 or more adds 1 to `river`. Practice is hidden truth and is never shown.
- **No save-version bump.** `GameState.practice` is optional (`saveSchema.ts` too) and reads as zero when absent.
- **Data rules.** `src/content/growth.ts` holds `{ tech, practice, pitchBoostAt, discoverAt, text }`, validated by zod; load fails on an unknown tech.
- **Two effects.** At `pitchBoostAt`, the draw weight of the matching pitch (#381) doubles. At `discoverAt`, if the tech is unknown and its prerequisites are known, the tech is added and the rule's text is logged.
- **Order.** `accruePractice` then `organicDiscoveries` run right after orders and standing orders resolve in `endSeason`. No RNG is used.
- **Balance.** Discoveries by practice may add techs the bots would otherwise not get; the simulation bands are checked by `npm run verify`.

## Why

Players should see ideas arise from how the band lives, without a tech picker.

## By

Mike (D-020), Mahler build agent (#382).
