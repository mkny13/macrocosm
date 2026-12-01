# The speaker is the chief's biased channel to each clan

**Decision:**
1. **First contact** (`clanContactStep`, end of each season, after `moveClans`): a clan at or next to the band's place becomes `met`, the `stranger-contact` flag is set once, and one log line is written. The first believed state comes through whoever saw them (a scout sent that season, else the march leader, else the huntmaster), using that person's honesty and fear.
2. **Speaker reports:** each season a living speaker refreshes `believed` for met clans near the band, with the same lie odds as the raid report in `threats()` (`(100 - honesty) * 0.6 + fear / 3`). A lie softens an angry clan, inflates a friendly clan's size if the speaker's motivator wants the alliance (kin, power, wealth), or misses a move. No speaker: beliefs go stale. A lie is recorded in `state.resolutions` (`briefingId: clan-report:<clan>`, `lied: true`, `clanReport` with truth and told), shown on the game-over screen and exposable by the census.
3. **Send word:** offline briefing `send-word-<clan>` per clan (`src/content/briefings-clans.ts`, `clanId` on the briefing, `clanMet` condition). Options: gift, warning, marriage talk, nothing. New `Effects.clan { kind, weight }` lands as a clan memory on the TRUE feeling; a diverted order subtracts weight, so a pocketed gift lands less.
4. **Standing order** `keep-peace-strangers` takes an optional clan target (`target: 'clan'`, a met clan); its outcome moves that clan's feeling. Without a target it works as before.
5. **Talk brief** lists each met clan as the speaker told it, never the truth.
6. **Own random stream** (`clanReportRng`): `state.rng` is not touched by reports. Contact still changes later draws (the flag unlocks a factor), so golden hashes were regenerated and `tests/engine/migration.test.ts` moved from seed 505 to 506 (its path depended on one unordered briefing). Simulation bands held unchanged.
7. **Saves:** no version bump, matching #232. Every new field is optional, so old saves load with no clans met and the flag unchanged.

**Why:** Mike chose to deal with other clans' chiefs through the speaker mostly (2026-11-30). **By:** Claude (issue #234).
