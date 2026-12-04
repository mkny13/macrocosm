# A clan asks to join (#239)

**Date:** 2026-11-30. Design: DESIGN.md 7.16 "Neighbours: the clans around you". Builds on #232 (clan model) and #233 (voices of the people).

## Decision

### 1. Joined clans keep a `status: 'joined'` row in `clans.truth` (not deleted)

A clan that accepts the band's offer stays in `state.clans.truth` with `status: 'joined'` (default `status` is `'free'`; a clan driven to the Ash Clan after a refusal gets `status: 'gone'`).

- `moveClans` skips any clan whose status is not `'free'` (joined clans live with the band now; gone clans are removed from play).
- Clan-fit conditions (`clanFits` / `fittingClans`, used by clan-situation briefings) only match `'free'` clans, so joined and gone clans no longer send meets or are offered as clan situations.
- The clan keeps its memories and its `rivalStrength` is no longer mirrored into its size (the band's population absorbs its people instead).
- Nothing is ever deleted from `clans.truth`, so history, saves and replays stay simple.

Saves without `status` load as `'free'` (additive default), so old saves are unaffected.

### 2. The joiners' people become a dynamic voice `joined:<clanId>`

When a clan joins, a new voice is added to `state.voices` with id `joined:<clanId>` and the clan's name, holding a `{ trueMood, believedMood }` pair like the fixed voices. `trueMood` is hidden truth; the UI only ever shows `believedMood`.

The fixed voice list (`elders`, `young-hunters`, `mothers` in `src/content/voices.ts`) cannot take a new entry by itself, so voices are treated as dynamic:

- `voicesStep` drifts every voice in `state.voices` (fixed or joined). A joined voice has no tags, so its pressure is 0 and it settles toward 0; it still contributes to the cohesion term via `cohesionTerm(state.voices)`.
- `claimsStep` lets an advisor claim for any voice in `state.voices`, including a joined one.
- `voiceMarks` lists every voice in `state.voices`; a `joined:<clanId>` voice is named after the clan (derived from `clans.truth`).

No existing voice behavior changes: a fresh game has exactly the three fixed voices, so replay hashes for games with no joins are unaffected.

### 3. Trigger

Once per season (season end, separate stream `clanSeasonRng(seed, turn)`, so the main `state.rng` order is untouched):

- No request in the first two seasons (`state.turn >= 2`).
- At most one open request at a time (no `joinRequest` pending already).
- A met clan, status `'free'`, feeling at or above `JOIN_REQUEST_MIN_FEELING`.
- Not refused within `REFUSAL_AGE_SEASONS` (a `'refusal'` memory on the clan).
- Hungry (needs game/water and its place has thin game, or it is winter) OR recently hurt (a `'raid'` memory within 4 seasons, or a fired thread with that clan).
- The clan is not the current raider.

Among eligible clans the pick is weighted by feeling (deterministic for a fixed seed). The same clan asks only once unless its refusal memory has aged past `REFUSAL_AGE_SEASONS`.

### 4. Briefing

A `clan-join-request` matter (`joinRequest: true`, kept out of the random draw by `eligible()`), created by the engine when the trigger fires. Offline it is a multiple-choice briefing: **Accept** / **Refuse**, presented by the speaker, naming the clan via `{clan}` (believed info only — never the clan's true feeling). With a model, the clan's chief speaks at a parley via `src/llm/audience.ts`; the model phrases, the engine decides.

### 5. Accepting (`acceptJoin`)

- Population grows by the clan's `size`, capped at the band's current population.
- Some warriors join (a fraction of the clan's size).
- A one-off food cost this season (one food per joiner); ongoing consumption rises automatically through the larger population.
- Clan `status` becomes `'joined'`; a `'join'` memory is recorded on the clan; the `clans-joined` flag is set.
- The joiners' voice `joined:<clanId>` is added to `state.voices`.
- Their chief is created as a new council character (motivator `kin` or `power`, drawn from the chief's data), with a `clanId` loyalty link to their own people, and pre-join memories copied from the clan's memory list. A mixed blessing: real competence, but kin/power-driven and inclined to push the newcomers' interests.
- If a council office is vacant, the chief fills it (a council seat). Otherwise they sit as a plain council member.

### 6. Refusing (`refuseJoin`)

- A `'refusal'` memory is recorded on the clan; feeling drops by a constant (`REFUSAL_WEIGHT`, doctrine-agnostic).
- No voice is added.
- Each following season, a recently-refused clan may be drawn (`REFUSAL_DRIFT_PCT`) to the Ash Clan: its size is added to `state.rivalStrength` (or it becomes the raider if there is none) and its `status` becomes `'gone'`, noted in the season summary.

### 7. Persistence

All new state lives in existing structures (`clans.truth[].status`, `state.voices`, `Character.clanId`, `Pending.joinRequest`). `saveSchema` marks the additions optional; saves without them load with additive defaults (`status` read as `'free'`). No `MIGRATIONS` entry is strictly required, but none is added because every field is optional and defaults to its old behaviour.

### 8. Balance

Run `npm run simulate -- 500 sensible`. If win/coup bands move, tune `JOIN_REQUEST_MIN_FEELING`, `JOIN_CAP_PCT` and the food cost first; only then move bands with a dated decision note.

---

**Manual steps for the owner:** None from implementation; Mike should check that the newcomer chief feels like a mixed blessing (needs a human to check, recorded in the issue).
