# The Gathering of Clans earned through clan relationships (#240)

**Date:** 2026-11-30 (implemented 2026-12-04). Design: DESIGN.md 7.16 "Neighbours: the clans around you". Builds on #232 (clan model), #236 (clan situations), and #239 (clan joining).

## Decision

### 1. Guest list and grudges (`src/engine/clans.ts`)

- **`gatheringGuests(state)`** returns met clans (sorted, not `'gone'`) that are:
  - **warm** (`feeling >= GATHERING_WARM_FEELING`, `20`, matching `FEELING_WORDS`),
  - **kin** (a `'marriage'` memory), or
  - **joined** (`status === 'joined'`).
- **`gatheringGrudges(state)`** returns met `'free'` clans not on the guest list that hold a grudge (`feeling <= -20`, the current raider `rivalId`, or `feeling < 0` with an `'insult'`, `'raid'`, or `'refusal'` memory).

Both read `state.clans.truth` inside the engine only; the player only sees the clan names in the briefing body (`{guests}`) and in the triumph chronicle.

### 2. Gate (`minGatheringGuests: 2`)

- Added `minGatheringGuests` to `conditionSchema` and `matchesCondition`, keeping the gate data-driven.
- `clan-gathering` now requires `requiresTechs: ['oral-law']`, `above: { population: 100 }`, and `minGatheringGuests: 2`.
- Its body text names `{guests}` instead of "three small clans".

### 3. Outcomes scale with standing

- **Hosting difficulty:** `gatheringSuccessBonus(state)` grants `+floor(totalGoodwill / 5)` (capped at `+30`) to the `host` option's success odds, where `totalGoodwill` is the sum of non-negative `feeling` across `gatheringGuests(state)`.
- **Population gained:** positive population gains in `clan-gathering` scale as `floor(base * max(2, guests.length) / 2)` (25 at 2 guests, 37 at 3, 50 at 4 on `host` success).
- **Grudge trouble:** each grudge-holding met clan adds `-3` cohesion and `+3` `rivalStrength` (which moves `state.rivalStrength` when a raider is active).

### 4. Triumph (`checkEnd` in `src/engine/season.ts`)

- `checkEnd` now requires `clans-joined`, `gatheringGuests(state).length >= GATHERING_MIN_GUESTS` (`2`), and `population >= WIN_POPULATION` (`110`).
- Accepting a single join request (#239) still sets `clans-joined`, but no longer triggers the Gathering triumph without at least two warm/kin/joined met clans.
- The triumph log entry names the guest clans that united under the chief.

### 5. Sensible bot and balance

- `sensibleBot` (`src/sim/bots.ts`) now prefers options with positive `gift`, `marriage`, or `join` clan effects, accepts join requests when `believed.food >= 20`, and hosts the Gathering when `believed.food >= 40`. Bots still never open clan threads.
- **Balance (`npm run simulate -- 500 sensible`):** `gathering=45.0% coups=4.2% collapses=4.0%` (was `53.4%` / `3.6%` / `2.6%`). The D-025 bands (20–70% Gathering, 2–40% coups) hold unchanged.

### 6. Test updates

- `tests/engine/content.test.ts`: allows `{guests}` in briefings with `minGatheringGuests`.
- `tests/engine/game.test.ts`: seeds two warm met clans in the two `TRIUMPH_GATHERING` unit tests so they exercise the updated `checkEnd` requirement.
- `tests/__fixtures__/content-order.json`: updated `TRIBAL_BRIEFINGS.length` for the `clan-gathering` `when`/`body` change.
- `tests/engine/__fixtures__/golden-hashes.json`: regenerated for the `sensibleBot` / Gathering mechanics change.
