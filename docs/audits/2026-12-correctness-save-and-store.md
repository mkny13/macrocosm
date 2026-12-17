# Correctness Scan 2/4: Saves, Migration, and the UI Store

Part of #405 (via #428). Close reading of all 13 modules in scope, with confirmed defects proved by `it.fails` tests in `tests/engine/correctness-scan-save.test.ts` and `tests/ui/correctness-scan-store.test.tsx` and filed as `type:bug` issues. No files under `src/` were modified.

Open issues checked before filing (`gh issue list -R mkny13/macrocosm --state open --limit 200`), plus known #387, #388, #389, #406, #407, #408: none matched the defects below.

## Scope Summary

| File | Verdict | Note |
|---|---|---|
| `src/engine/save.ts` | defect #541 | `upgradeSave` returns pre-parse `current` instead of `parsed.data`, dropping Zod `.default(...)` values on pre-#403 settled saves |
| `src/engine/saveSchema.ts` | clean | Round-trip save/load passes across 20 simulated tribal and settled runs (note: #541 fix must keep `quirks`/`memories`/`opinions`/`emptyMeet` in schema) |
| `src/engine/migration.ts` | clean | `travelSeasons`, `buildMigrationOptions`, `divertedDestination`, `handleMigrationOrder`, `updatePlaceDepletion`, and `processTravel` hold |
| `src/ui/store.ts` | defect #542 | Async `summarizeTalks`/`composeMatters` callbacks only check `s.seed === seed`, leaking state across `quit()` + `start(sameSeed)`; `shouldWriteSave` and `onStorage` cross-tab turn guards hold |
| `src/ui/runtime.ts` | clean | `inArtifact` and `getCapability` memoize safely and resolve `null` on missing/rejected runtime capabilities |
| `src/ui/replay.ts` | clean | `drawn` matches `Scene.tsx`, and `captionsFor`, `homecomings`, `figuresLost` handle empty/zero cases cleanly |
| `src/ui/talkLog.ts` | clean | `loadLines`, `saveLines`, `loadTranscripts`, `clearTranscripts` isolate per-key `try/catch` and cap at 60 lines |
| `src/ui/feedback/capture.ts` | defect #543 | `readTalks` wraps the whole `localStorage` loop in one `try/catch`, so one corrupt talk key aborts and drops remaining valid keys |
| `src/ui/feedback/errors.ts` | clean | Ring buffer caps at `ERROR_CAP` (50), truncates message/stack safely, and never throws |
| `src/ui/feedback/handover.ts` | clean | `issueUrl` binary search terminates under `URL_CAP`, `dataUrl` chunks at 32 KiB, and `copyPicture` handles unsupported/rejected clipboard |
| `src/ui/feedback/images.ts` | clean | `fitWithin` guards zero dimensions, `shrinkImage` falls back to JPEG/original blob, `captureScreen` returns `null` on failure |
| `src/ui/feedback/localStore.ts` | clean | `indexedDbStore` reopens on close/versionchange/error, retries `tx` once, and `keptNotes` filters/sorts safely |
| `src/ui/feedback/sink.ts` | clean | `fitRecord` trims under `DOC_BUDGET`, `uploadKept` marks sent only after `write`, and `send` handles missing db/local |

## Confirmed Defects

### #541 — `upgradeSave` returns pre-parse object, dropping Zod defaults on older settled saves
- **Location:** `src/engine/save.ts:199-202` (and `src/engine/saveSchema.ts:486-499`)
- **Repro:** Pass a pre-#403 settled save (`era: 'chiefdom'`, `settlement: { sinceTurn, placeId }` without `fields`, `herds`, `stores`, `builds`, `completed`) to `upgradeSave()`.
- **Expected vs Actual:** Expected `upgradeSave` to populate the schema defaults (`fields: 12`, `herds: 20`, `stores: 0`, `builds: []`, `completed: []`). Actual: `gameStateSchema.safeParse(current)` fills those defaults on `parsed.data`, but `upgradeSave` returns `current`, leaving them `undefined` (which crashes `src/engine/settlement.ts` and `SettlementPanel.tsx`). Note: switching to `parsed.data` also requires adding `character.quirks`, `character.memories`, `character.perceived.quirks`, `pending.opinions`, and `pending.parley.emptyMeet` to `saveSchema.ts` so Zod does not strip them.
- **Issue:** https://github.com/mkny13/macrocosm/issues/541
- **Test:** `upgradeSave populates schema defaults for pre-#403 settled saves (#541)` in `tests/engine/correctness-scan-save.test.ts`

### #542 — `useGame` async `summarizeTalks`/`composeMatters` can leak state into a restarted game with the same seed
- **Location:** `src/ui/store.ts:92-101, 127-135`
- **Repro:** Start seed 42, save a turn-0 advisor talk transcript, dispatch `endSeason` (starting `summarizeTalks` while `getSample()` is in flight), call `quit()` and immediately `start(42)` (reusing the same seed), then resolve the in-flight `getSample()`.
- **Expected vs Actual:** Expected the restarted turn-0 game to have `talkMemory === undefined`. Actual: the stale callback only checks `s && s.seed === seed`, which is still true, and writes the previous game's `talkMemory` into the new game.
- **Issue:** https://github.com/mkny13/macrocosm/issues/542
- **Test:** `in-flight summarizeTalks from a quit game does not leak talkMemory into a new game with the same seed (#542)` in `tests/ui/correctness-scan-store.test.tsx`

### #543 — `readTalks` aborts on a single corrupt talk key, dropping remaining valid transcripts
- **Location:** `src/ui/feedback/capture.ts:174-189`
- **Repro:** Store a corrupt non-JSON string in `localStorage` under `macrocosm.talk.42.c1` and a valid transcript array under `macrocosm.talk.42.c2`, then call `readTalks(localStorage, 42)`.
- **Expected vs Actual:** Expected `readTalks` to skip the corrupt `c1` entry and still return `c2` (matching `loadTranscripts` in `src/ui/talkLog.ts:24-34`). Actual: a single `try/catch` wraps the entire `for` loop, so `JSON.parse` on `c1` aborts the loop and drops `c2`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/543
- **Test:** `readTalks skips a corrupt talk key instead of aborting and dropping remaining valid keys (#543)` in `tests/ui/correctness-scan-store.test.tsx`
