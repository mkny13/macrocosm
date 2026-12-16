# Correctness Scan 3/4: Clans, Trading, Threads, and Other World Systems

Part of #405 (via #429). Close reading of all 14 engine world-system modules, with each confirmed defect proved by an `it.fails` test in `tests/engine/correctness-scan-world.test.ts` and filed as a `type:bug` issue. No files under `src/` were modified.

Open issues checked before filing (`gh issue list -R mkny13/macrocosm --state open --limit 200`), plus known #387, #388, #389, #406, #407, #408: none matched the 6 defects below.

## Scope Summary

| File | Verdict | Note |
|---|---|---|
| `src/engine/clans.ts` | defect #487, #488, #489 | `status === undefined` breaks join/refuse/drift; drift sets `rivalId` + `'gone'`; contact ignores `'gone'` |
| `src/engine/trading.ts` | defect #490 | `meetCandidates` does not exclude `'joined'` or `'gone'` clans |
| `src/engine/threads.ts` | defect #491 | `endThread(..., 'resolved' \| 'faded')` omits `thread.ended` |
| `src/engine/setpiece.ts` | defect #492 | `resolveSetPiece` lets `hunter` lie when chief/other advisor leads, omitting/misattributing `resolutions` |
| `src/engine/parley.ts` | clean | Cooldowns, near-band checks, empty meets, and exposure checks hold |
| `src/engine/scouting.ts` | clean | Direct/frontier option generation, fuzzing, agenda skew, and arrival exposure hold |
| `src/engine/ventures.ts` | clean | Holder liveness, load accounting, step clamping, and tending bounds hold |
| `src/engine/growth.ts` | clean | Practice accrual, river camp check, and prerequisite checks hold |
| `src/engine/arcs.ts` | clean | Deterministic first-match motive arc transitions hold |
| `src/engine/places.ts` | clean | Sorted deterministic place init, trail capping, and neighbour lookup hold |
| `src/engine/trail.ts` | clean | Hindsight clue extraction, deduplication, and stable sort hold |
| `src/engine/memory.ts` | clean | Summary rolling, graph linking, and bounded recall hold |
| `src/engine/interruption.ts` | clean | Interruption gap, turn matching, and fired-thread checks hold |
| `src/engine/environment.ts` | clean | Condition matching, resource/trait clamping, and fog reporting hold |

## Confirmed Defects

### #487 — `acceptJoin`, `refuseJoin`, and `refusedClansDrift` no-op when `ClanTruth.status` is `undefined`
- **Location:** `src/engine/clans.ts:796,811,832` (and `src/engine/clans.ts:239-245`)
- **Repro:** Create a game with `newGame(42, { clanCount: 2 })` and call `acceptJoin(state, rng, clanId)` or `refuseJoin(state, clanId)`.
- **Expected vs Actual:** `types.ts:99` documents `status?: 'free' | 'joined' | 'gone'` with `'free'` as the default when absent, and `initClans` leaves `status` `undefined`. Because `acceptJoin`, `refuseJoin`, and `refusedClansDrift` guard on `if (t?.status !== 'free') return;`, all three silently no-op on every clan created by `initClans`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/487
- **Tests:**
  - `acceptJoin should join a clan created by initClans (whose status is undefined, defaulting to free) (#487)`
  - `refuseJoin should record a refusal memory on a clan created by initClans (status undefined) (#487)`

### #488 — `refusedClansDrift` sets `rivalId` to a clan and then marks its status `'gone'`
- **Location:** `src/engine/clans.ts:817-823`
- **Repro:** With `state.clans.rivalId` unset, give a `'free'` clan a recent `'refusal'` memory and run `refusedClansDrift(state, rng)` on a seed where the 33% roll hits.
- **Expected vs Actual:** When no rival is active, `refusedClansDrift` sets `state.clans.rivalId = id`, then immediately sets `t.status = 'gone'`, leaving `rivalId` pointing to a clan that is supposed to be removed from play and skipped by `moveClans`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/488
- **Test:** `refusedClansDrift should not leave state.clans.rivalId pointing to a clan with status gone (#488)`

### #489 — `clanContactStep` does not skip `'gone'` or `'joined'` clans
- **Location:** `src/engine/clans.ts:624-647`
- **Repro:** Set an unmet clan's `status = 'gone'` and `placeId = state.world.here`, then call `clanContactStep(state, rng)`.
- **Expected vs Actual:** `'gone'` and `'joined'` clans should be skipped, but `clanContactStep` adds the `'gone'` clan to `state.clans.met` and records a sighting.
- **Issue:** https://github.com/mkny13/macrocosm/issues/489
- **Test:** `clanContactStep should not meet or refresh a clan whose status is gone (#489)`

### #490 — `meetCandidates` does not exclude `'joined'` or `'gone'` clans
- **Location:** `src/engine/trading.ts:51-65`
- **Repro:** Mark two met nearby clans as `status: 'joined'` and `status: 'gone'` with `feeling: 50`, then call `meetCandidates(state, getSetPiece('trading-meet')!)`.
- **Expected vs Actual:** Expected `[]`, because joined/gone clans no longer roam or send trading meets (`types.ts:99-101`). Actual: both clan IDs are returned.
- **Issue:** https://github.com/mkny13/macrocosm/issues/490
- **Test:** `meetCandidates should exclude joined and gone clans from trading meets (#490)`

### #491 — `endThread(state, id, 'resolved' | 'faded')` does not set `thread.ended`
- **Location:** `src/engine/threads.ts:127-133`
- **Repro:** Call `endThread(state, 't1', 'resolved')` on a fired thread at `state.turn = 3`.
- **Expected vs Actual:** Expected `thread.ended === 3` so `justEnded` (`t.ended !== undefined && t.ended >= state.turn - 1`) permits immediate escalation. Actual: `thread.ended` remains `undefined`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/491
- **Test:** `endThread(state, id, "resolved") should set thread.ended so immediate escalation is allowed (#491)`

### #492 — `resolveSetPiece` lets `hunter` lie when the chief or another advisor leads
- **Location:** `src/engine/setpiece.ts:287-332`
- **Repro:** Run `resolveSetPiece` for `'the-great-hunt'` with `roleCharacterId: 'chief'` and a dishonest `huntmaster`.
- **Expected vs Actual:** When the chief leads (`delegate === undefined`), `hunter` still rolls `advisorLieOdds(hunter)`, exaggerates food in `state.believed`, and boasts in the log, but `if (delegate && (lied || diverted))` is false so no `resolutions` entry is recorded for census exposure (and when another advisor leads, `resolutions` blames `delegate.id` for `hunter`'s lie).
- **Issue:** https://github.com/mkny13/macrocosm/issues/492
- **Test:** `resolveSetPiece should not record a hunter lie without a resolution entry when the chief leads the hunt (#492)`
