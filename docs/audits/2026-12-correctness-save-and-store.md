# Correctness scan 2/4: saves, migration and the UI store (#428)

Part of #405. Audited all files in the save, migration, UI store, runtime, replay, talkLog, and feedback scope lists. Checked against open issues (including #387, #388, #389, #406, #407, #408, all now closed) — no duplicates found.

## Scope verdict table

| File | Verdict | Note |
|---|---|---|
| `src/engine/save.ts` | `defect #500`, `defect #501` | `migrateRival` and `migrateV3Defaults` throw `TypeError` on malformed `clans` / `characters` instead of returning `null`. |
| `src/engine/saveSchema.ts` | `defect #502` | `gameStateSchema` accepts empty/truncated `rng` arrays that crash `Rng.fromState` in `reduce()`. |
| `src/engine/migration.ts` | `defect #499` | `updatePlaceDepletion` raises `traits.game` to `GAME_FLOOR` (35) at places starting below 35 (e.g. `salt-flats` at 10). |
| `src/ui/store.ts` | `defect #503`, `defect #504`, `defect #506` | `rememberedTurn` and `asked` refs are not reset across `quit()`/`start()`; concurrent tabs blindly overwrite `SAVE_KEY`. |
| `src/ui/runtime.ts` | `clean` | Memoized capability lookup resolves `null` when unavailable or rejected. |
| `src/ui/replay.ts` | `clean` | Bounded drawing counts, multiset homecoming diff, and clamped `figuresLost`. |
| `src/ui/talkLog.ts` | `clean` | Handles malformed JSON / storage errors safely; `clearTranscripts` snapshots keys before deleting. |
| `src/ui/feedback/capture.ts` | `clean` | Safely parses autosave summary and caps recent log/talk lines. |
| `src/ui/feedback/errors.ts` | `clean` | Idempotent listener installation, ring buffer capped at 50, safe stringification. |
| `src/ui/feedback/handover.ts` | `clean` | Surrogate-safe `cut()`, binary-searched URL cap, chunked base64 encoding. |
| `src/ui/feedback/images.ts` | `clean` | Aspect-preserving downscale and fallback from WebP to JPEG. |
| `src/ui/feedback/localStore.ts` | `clean` | Reopens dropped IndexedDB connections and sorts kept notes deterministically. |
| `src/ui/feedback/sink.ts` | `clean` | Fits records under `DOC_BUDGET` and marks uploaded kept notes `sent: true`. |

## Confirmed defects

### #499 — `updatePlaceDepletion` raises game to `GAME_FLOOR` (35) at places starting below 35
- **Location:** `src/engine/migration.ts:176`
- **Repro:** Camp at `salt-flats` (initial `traits.game: 10`, `baseGame: 10`) and call `updatePlaceDepletion(state)`.
- **Expected:** `place.traits.game` stays at or below `baseGame` (10) rather than increasing when camping.
- **Actual:** `Math.max(GAME_FLOOR, place.traits.game - GAME_DEPLETION_RATE)` sets `place.traits.game` to `35`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/499
- **Test:** `tests/engine/correctness-scan-save.test.ts` — `updatePlaceDepletion should not raise game above baseGame at places starting below GAME_FLOOR (#499)` (`it.fails`)

### #500 — `upgradeSave` throws `TypeError` when `clans` is malformed without `truth`
- **Location:** `src/engine/save.ts:121-126`
- **Repro:** Call `upgradeSave(s)` on a v3 save with `clans: { setting: 'random' }` (missing `truth`).
- **Expected:** `upgradeSave` returns `null` for malformed saves.
- **Actual:** `migrateRival` calls `Object.values(g.clans.truth)` and throws `TypeError: Cannot convert undefined or null to object`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/500
- **Test:** `tests/engine/correctness-scan-save.test.ts` — `upgradeSave should return null instead of throwing TypeError when clans is malformed without truth (#500)` (`it.fails`)

### #501 — `upgradeSave` throws `TypeError` when `characters` array contains `null`
- **Location:** `src/engine/save.ts:44-52`
- **Repro:** Call `upgradeSave(s)` on a v3 save with `characters: [null]`.
- **Expected:** `upgradeSave` returns `null` for malformed saves.
- **Actual:** `migrateV3Defaults` reads `c.load` on `null` and throws `TypeError: Cannot read properties of null (reading 'load')`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/501
- **Test:** `tests/engine/correctness-scan-save.test.ts` — `upgradeSave should return null instead of throwing TypeError when characters contains null (#501)` (`it.fails`)

### #502 — `gameStateSchema` accepts empty or truncated `rng` array, crashing `reduce()` after load
- **Location:** `src/engine/saveSchema.ts:440`
- **Repro:** Call `upgradeSave(s)` on a v3 save with `rng: []`.
- **Expected:** `upgradeSave` rejects the malformed save and returns `null`.
- **Actual:** `gameStateSchema` validates `rng` with `z.array(z.number().int())` without a length check, returning a state that throws in `Rng.fromState(state.rng)` on the next `reduce()`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/502
- **Test:** `tests/engine/correctness-scan-save.test.ts` — `upgradeSave should reject a save with an empty rng array instead of crashing reduce later (#502)` (`it.fails`)

### #503 — `useGame` `rememberedTurn` ref is not reset on `start()`/`quit()`, skipping talk summarization
- **Location:** `src/ui/store.ts:93-111`
- **Repro:** Play a game to turn 1 (`rememberedTurn.current` becomes `1`), call `quit()`, call `start(newSeed)`, record a turn-0 talk transcript, and dispatch `endSeason` to reach turn 1.
- **Expected:** `summarizeTalks` runs for turn 0 of the new game.
- **Actual:** `rememberedTurn.current === state.turn` (`1 === 1`) remains true from the previous game, so turn-0 talk summarization is skipped.
- **Issue:** https://github.com/mkny13/macrocosm/issues/503
- **Test:** `tests/ui/correctness-scan-store.test.tsx` — `useGame should summarize turn-0 talks after quitting a turn-1+ game and starting a new game (#503)` (`it.fails`)

### #504 — `useGame` `asked` ref is not cleared on `start()`/`quit()`, skipping matter composition on reused seed
- **Location:** `src/ui/store.ts:65-89`
- **Repro:** Call `start(42)` (`asked.current` records `42:<instanceId>`), call `quit()`, then call `start(42)` again.
- **Expected:** `composeMatters` / `writeThreadMatters` runs for the new game's turn-0 matters.
- **Actual:** `asked.current` still holds `42:<instanceId>` from the prior game, so composition is skipped.
- **Issue:** https://github.com/mkny13/macrocosm/issues/504
- **Test:** `tests/ui/correctness-scan-store.test.tsx` — `useGame should re-request composed matter text when quitting and starting a new game with the same seed (#504)` (`it.fails`)

### #506 — `useGame`: stale concurrent tab blindly overwrites newer saved progress
- **Location:** `src/ui/store.ts:42-49, 59`
- **Repro:** Open Tab A and call `start(1)` (turn 0 saved to `SAVE_KEY`). Open Tab B, which loads turn 0 from `localStorage`. Advance Tab A to turn 2 (`dispatch({ type: 'endSeason' })` twice), then advance stale Tab B to turn 1 (`dispatch({ type: 'endSeason' })` once).
- **Expected:** Tab B does not overwrite the newer turn-2 save in `localStorage`.
- **Actual:** `useEffect(() => writeSave(state), [state])` unconditionally overwrites `SAVE_KEY` with turn 1, silently losing Tab A's progress.
- **Issue:** https://github.com/mkny13/macrocosm/issues/506
- **Test:** `tests/ui/correctness-scan-store.test.tsx` — `useGame should not let a stale concurrent tab overwrite newer saved progress (#506)` (`it.fails`)

## Concurrent tabs & error-handling probes

- **Two tabs writing `macrocosm.save.v3` (`src/ui/store.ts:42-49, 59`):** `useGame` persists `state` to `localStorage` on every state change via `writeSave` without checking `storage` events, seed, or turn monotonicity. If two tabs are open, any dispatch in an older or different-seed tab blindly overwrites the newer save in `localStorage` (filed as #506 and verified with two live `useGame()` instances in `tests/ui/correctness-scan-store.test.tsx`).
- **Silent `try/catch` blocks:** `loadSave`, `writeSave`, `talkLog.ts`, `localStore.ts`, `capture.ts`, and `sink.ts` catch storage/parse failures and return `null`/`[]`/`false` or ignore write errors (e.g. private browsing or quota limits) so gameplay continues without crashing.
