# Voices of the people: state, drift and cohesion (#245, part 1 of #233)

Date: 2026-11-30. Design: DESIGN.md 7.16 "Voices of the people". Mike chose neighbouring clans first,
and that option included the voices.

## Decision

- **Three voices:** elders, young hunters, mothers. Each holds `{ trueMood, believedMood }`, integers
  on **-5..5** (0 = settled). `trueMood` is hidden truth and never reaches the UI. `believedMood` is what
  the chief has been told; this part syncs it to the truth at the winter census (the chief sits with
  the people). Advisor claims that move it come in the next sub-issue.
- **Tags, one producer table.** Each voice likes and dislikes tags: `marriage`, `feud`, `gift`, `raid`,
  `hunt`, `tradition`. `src/content/voices.ts` holds the voices and `VOICE_TAG_PRODUCERS`, the single
  place where an event kind adds tags. Today the clan memory kinds produce them: gift -> gift,
  marriage -> marriage, insult -> feud, raid -> raid. `hunt` and `tradition` have no producer yet.
- **Drift rule (seasonal, `src/engine/voices.ts`).** Tags come from this season's resolved orders
  (`trueEffects.clan`, positive weight only). For each voice, pressure = sum over tags of +1 (liked) or
  -1 (disliked). If pressure is non-zero, `trueMood` moves by the pressure clamped to +-2. If it is zero, a
  non-zero mood settles one step toward 0 with 50% chance (the only Rng use). The draw comes from its
  own stream (`voiceSeasonRng(seed, turn)`), so `state.rng` and the main replay order are untouched.
- **Cohesion term.** Each season `trunc(sum of three trueMoods / 6)`, so -2..+2, is added to true
  cohesion only. The chief's believed cohesion is not told; the winter count shows the difference, the
  same as every other hidden change.
- **Faction backers map onto voices** (#41): Clan Elders -> elders; Hunters of the Ridge and Young
  Warriors -> young hunters; Hearth Keepers and Gatherers and Foragers -> mothers. `VOICE_OF_FACTION`
  in `src/content/voices.ts`. Nothing reads it yet; the next sub-issue uses it for who may claim to speak for a voice.
- **Saves.** `state.voices` is required in the schema; saves without it get all-zero voices from a
  migration (no Rng, so the same save always loads the same).

## Balance

Moods start at 0 and only clan events move them, so the cohesion term is mostly 0 and at most +-2 a
season. See the verification note in the PR for `npm run simulate -- 500 sensible` and the simulation
bands.

## Verification

- `tests/engine/voices.test.ts`: drift direction per tag, range and settling, cohesion term, faction
  mapping, old-save migration, determinism.
- The golden replay fixture is regenerated because `voices` is now part of the hashed state and the
  cohesion term shifts some bot runs. `tests/engine/simulation.test.ts` bands pass unchanged.
- `scripts/quality-baseline.json` duplication lowered 73 -> 72 as the ratchet requires.
