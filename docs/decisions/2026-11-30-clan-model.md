# Clans are lasting game objects with a true and a believed version

**Decision:**
1. **Shape.** `GameState.clans = { setting, truth, believed, met }`. `truth[id]` is `{ placeId, size, feeling, memories }` (feeling is a hidden integer -100..100; memories reuse the advisor `Memory` shape with kinds gift, debt, insult, raid, marriage). `believed[id]` is `{ placeId?, sizeGuess?, mood?, lastHeard, reporterId? }` and starts empty. `met` lists clans the band has met. The UI may read only `believed` and `met` (a test greps `src/ui` for `clans.truth`).
2. **Content.** `src/content/clans.ts`: a pool of seven clans, validated by `clanDefSchema` (chief with a motivator, size, needs, range of at least three real place ids, starting feeling, temperament). The Ash Clan (`ash`) is always in the game; the others are drawn from the pool.
3. **Count.** `newGame(seed, { clanCount })` takes `'random' | 1 | 2 | 3 | 4`, stored as `clans.setting` so saves replay. Random draws 1-4 from the clan stream. The new-game screen (`Title` in `Screens.tsx`, where Begin lives) offers Random (default), 1, 2, 3, 4.
4. **Own random stream.** Clans never touch `state.rng`. Setup uses `Rng.fromSeed(clanStreamSeed(seed))`; each season's move uses a stream from seed and turn. Existing draws and bot results are therefore unchanged.
5. **Ash Clan strength.** `state.rivalStrength` stays the single source of truth and `threats()` is untouched. The Ash Clan's `truth.size` is mirrored from it in `moveClans` (run late in `endSeason`, after every rival change), never the other way round.
6. **Movement.** Once per season each clan picks a place in its range, weighted by that season's game there and a stay bonus. Size (non-Ash) and feeling drift by at most 1 and stay clamped integers.
7. **Saves.** No `SAVE_VERSION` bump. A `MIGRATIONS` step adds `clans` to older saves from `Rng.fromSeed(clanStreamSeed(seed))` with setting `random`, so a given old save always loads to the same clans.
8. **Golden fixtures regenerated.** `hashState` now includes `clans`, so every game's hashes changed. Gameplay did not: the simulation bands pass unchanged.

**Why:** Mike chose neighbouring clans first and 1-4 clans chosen at the start (2026-11-30). Later slices (map, speaker, threads, meets, joining) need clans to stand on.

**By:** Claude (issue #232), following Mike's answers in `2026-11-30-neighbouring-clans.md`.
