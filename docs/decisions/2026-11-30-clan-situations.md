# Clan situations as factors and open threads (#236, part of #231)

Date: 2026-11-30. Mike chose "neighbouring clans first" and has asked for matters to be
combinations of factors with clocks, not a deck of single scenarios (#170, #171).

## What changed

- **Clan factors** (family `neighbours`, `src/content/factors.ts`): `clan-near`, `clan-angry`,
  `clan-warm`, `clan-owes`, `you-owe`, `clan-hungry`, `clan-kin`. Each binds one met clan the way
  `subject` binds an advisor (`clan` field in the factor schema; `{clan}` is its name). The
  fit reads only what the chief believes (believed place and mood from the speaker) and what the
  band itself did (gift, debt and marriage memories). It never reads `truth.feeling` or
  `truth.placeId`. `clan-hungry` is a clan whose declared needs include game or water, in winter
  or at a place believed to be poor in game.
- **Five seeds** (`src/content/clanSeeds.ts`): shared hunting grounds (clan near), a marriage offer
  (clan warm), a stolen-hunt quarrel (clan near), a feud raid (clan angry) and a clan in need of
  food (clan hungry). A seed's `clanFit` makes it eligible only while a met clan fits; the draw
  binds one (`Pending.clanId`, chosen by `turn % fits`, so no dice are drawn) and the composer
  prefers that clan for its clan factors.
- **Outcomes feed memories**: a settled clan seed calls `applyClanEffect` on the bound clan, which
  writes the memory and moves the hidden `feeling`. The resolution records `clanId`.
- **Threads carry a clan**: `Thread.clan?: string` (a clan id, never in `about`, which stays the
  speaker's advisor id). Optional, so old saves replay unchanged. An option with `opens` (a refused
  marriage, a stolen hunt let pass, a hungry boy turned away, a feud left to fester) opens a thread
  through the new `openClanThreads` action. The existing thread factors bring it back. Settling it
  (`endThread` resolved) writes a gift memory (weight 4); ignoring it until it bites writes an
  insult memory (weight 6). Both are scaled by the doctrine.
- **Bots never open clan threads**: only the UI sends `openClanThreads` (after `endSeason`).
  Bots do not, so bot runs open no clan threads and the sim bands stay.
- **Hidden neighbour doctrine**: `neighbourDoctrine: 'generosity' | 'strength'`, rolled at
  `newGame` from the clan stream (not `state.rng`). Weights `DOCTRINE_WEIGHTS`: 50/50. Gifts
  move feeling by +50% under generosity and -25% under strength; insults and raids by -25% under
  generosity and +50% under strength (integer, truncating, at least 1). Debt and marriage are not
  scaled. Absent on old saves: no scaling. Shown only on the game-over screen, one line.
  Advisors argue both sides through existing motivators; no new advice logic.

## Balance and tests

- `tests/engine/simulation.test.ts` bands pass unchanged. `tests/sim/variety.test.ts` passes.
- Golden hashes regenerated: the state now carries `neighbourDoctrine` in every game.
- Test edits: `compose.test.ts` factor count (17 to 24, plus the neighbours family) and
  `content.test.ts` allows `{clan}` in clan seeds only.

## Review fixes

- `openClanThreads` is sent by the UI at every season end, including the model path where
  `endSeason` runs only after the judge's verdicts land (`endSeasonNow` in `App.tsx`).
- A clan thread settled by a judged own-way verdict also writes the clan's gift memory.
- Offline, a returned clan thread offers `settleClanThread`: send word and meat (8 food), which
  ends the thread resolved and writes the memory. Left alone it still bites and is remembered as an insult.
- A clan matter settled in the chief's own words (judged) is recorded as an `own-way` resolution
  against the clan: success writes a gift memory, failure an insult. A settlement that was not a
  clean success leaves the seed's unresolved tail (its `opens` thread) via `openClanThreads`.
- The doctrine scales how far a memory moves the clan's feeling, not the stored memory weight.
  Spoken parley verdicts (#238) are already capped by the judge and are not doctrine-scaled.
- Merged with #238 (parley): `Thread.clanId` (the clan a lead is with, fires as a parley) and
  `Thread.clan` (a clan-seed tail, fires as an ordinary matter with offline amends) stay separate.
- Own-words settlements of clan matters: the judge also names the listed option the words amount
  to (`nearest_option`, kept only if it is on the matter's list). The engine stores it on the
  resolution, applies that option's clan memory and, in `openClanThreads`, that option's `opens`,
  so a successful own-words refusal still opens the bride thread. Without it the old rule holds.
  Bots never go through this path, so the bands are unchanged.
