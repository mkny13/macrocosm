# The temper of fortune: pacing hard seasons (issues #412, #421)

## Decision
Add a hidden, deterministic pacing system ("the temper of fortune", modelled on RimWorld's storytellers and Left 4 Dead's AI Director) so hard seasons arrive in waves with breathing room rather than by pure streak chance.

- **Visibility:** The player **never** sees the `tension` value or current `phase`; it shows only in what happens. The `temperament` is hidden during play (unless set by the player at new game) and named only on the game-over screen (wired in a later slice).
- **State (`GameState.temper`):** Optional on `GameState`:
  ```ts
  temper?: {
    tension: number;
    phase: 'building' | 'peak' | 'respite';
    since: number;
    temperament: 'gentle' | 'steady' | 'relentless' | 'chaos';
    chosen: boolean;
  }
  ```
  - Absent on old saves reads as `steady`: `{ tension: 0, phase: 'building', since: 0, temperament: 'steady', chosen: false }`.
  - `SAVE_VERSION` stays `3`; `temper` is optional in `saveSchema.ts` (all numbers integers).
  - In `newGame(seed, opts?)`, `temperament` is drawn from a private `Rng` seeded from `seed ^ 0x74656d70` (separate from `state.rng` so main replay order is untouched) with `chosen: false`, unless `opts?.temperament` is provided (`chosen: true`).
  - Excluded from `hashState` while phase reweighting is not yet wired, keeping golden replays untouched.

### Tension formula (integers only, `0..100`)
At each season end, tension updates from **true** seasonal outcomes (never reported beliefs):
- **Losses raise tension:**
  - Population lost: `+3 * popLoss` (`popLoss = max(0, prevPop - nextPop)`)
  - Food net loss: `+Math.floor(foodLoss / 5)` (`foodLoss = max(0, prevFood - nextFood)`)
  - Cohesion lost: `+2 * cohesionLoss` (`cohesionLoss = max(0, prevCohesion - nextCohesion)`)
  - Raid suffered: `+12`
  - Coup or succession crisis triggered: `+15`
  - `tension = clamp(tension + gain, 0, 100)`
- **Quiet season or respite lowers tension:**
  - If `gain === 0` (no true losses, no raid, no crisis), tension drops by the temperament's `quietCool`.
  - While in `respite`, tension drops by `respiteCool` each season (clamped to `0..100`).

### Phases
`building` -> `peak` -> `respite` -> `building`:
- **`building` -> `peak`:** when `tension >= peakThreshold`; sets `since = turn`.
- **`peak` -> `respite`:** when `turn - since >= peakDuration` (or `tension <= peakExit`); sets `since = turn`.
- **`respite` -> `building`:** when `turn - since >= respiteLength` and `tension <= buildingResumeThreshold` (or after `respiteLength + 2` seasons at most); sets `since = turn`.

### Temperaments (data table)
Each temperament defines thresholds, phase durations, cooling, and percentage weight factors (`100` = neutral) applied to tagged briefing seeds per phase:

| Temperament | `peakThreshold` | `peakExit` | `peakDuration` | `respiteLength` | `buildingResumeThreshold` | `quietCool` | `respiteCool` | `building` (trial / respite) | `peak` (trial / respite) | `respite` (trial / respite) |
|---|---|---|---|---|---|---|---|---|---|---|
| `gentle` | 55 | 35 | 2 | 4 | 25 | 14 | 15 | 90 / 110 | 120 / 90 | 40 / 160 |
| `steady` | 40 | 25 | 3 | 3 | 20 | 10 | 12 | 100 / 100 | 140 / 70 | 50 / 150 |
| `relentless` | 25 | 15 | 4 | 2 | 15 | 6 | 8 | 115 / 85 | 165 / 55 | 70 / 130 |
| `chaos` | 100 | 0 | 0 | 0 | 100 | 0 | 0 | 100 / 100 | 100 / 100 | 100 / 100 |

`chaos` disables phase reweighting (all factors `100` in every phase; pure chance).

### Seed tone tags
Briefing seeds carry an optional `tone?: 'trial' | 'respite'` tag (untagged seeds keep factor `100`):
- `trial`: hardship, raid, scarcity, sickness, crisis, external pressure.
- `respite`: recovery, calm, harvest, festivity, trade, internal opportunity.
- Untagged: everyday governance, exploration, diplomacy, tech pitches, road hazards, and engine-opened matters.

Tribal seed tags (slice 3, #423):
- `trial`: `rival-raid-plan`, `sickness`
- `respite`: `great-hunt`, `marriage-alliance`, `clan-gathering`
- Untagged: all remaining tribal briefings, pitches, road hazards, and engine-opened matters (`appointment`, `clan-join-request`).

## Why
Currently nothing tracks how hard recent seasons were, so a famine, a raid, and a sickness can chain back-to-back or leave long flat stretches by chance alone. Tracking true losses in a hidden tension meter and pacing trials vs. respites produces dramatic arcs without exposing numbers to the player.

## Alternatives (Q2)
From `docs/research/2026-12-09-gameplay-design.md` (section 2, Q2):
- **A. One fixed temper** (rising challenge with respites). Simplest; one balance target.
- **B. Choose at new game** (Gentle / Steady / Relentless / No pattern), like RimWorld's storytellers.
- **C. Hidden per game**, revealed on the game-over screen.
- **Chosen by Mike (2026-12-09, `docs/decisions/2026-12-09-research-answers.md` Q2):** *"Hidden with an optional slider to set it"* — each new game draws a hidden temperament from the seed (`chosen: false`), and an optional new-game slider (Hidden / Gentle / Steady / Relentless / Chaos) can set it explicitly (`chosen: true`).

## By
Mike (Q2 decision, 2026-12-09); Mahler build agent (design spec and slice 1 implementation, 2026-12-13).
