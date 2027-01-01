# Settled economy: fields, herds, stores, lasting builds, and staying put (D-026, #403)

Date: 2026-12-09. Status: decided at implementation; numbers and feel to be tuned by Mike in play.

## Decision

1. **Settlement state (`Settlement` in `src/engine/types.ts`):**
   `GameState.settlement` gains:
   - `fields: number` — workable plots cleared around the settlement.
   - `herds: number` — livestock head kept by the settlement.
   - `stores: number` — surplus grain and provisions held in storage.
   - `sown?: number` — plots sown in the Sowing beat, awaiting Harvest.
   - `builds: { kind: BuildKind; beatsLeft: number; delegateId?: string }[]` — lasting builds under construction.
   - `completed: BuildKind[]` — finished lasting builds (`'granary' | 'shrine' | 'wall'`).
   - `believed?: { fields: number; herds: number; stores: number }` — Steward/advisor-reported counts, synced to truth at the Harvest census.
   - `badHarvest?: boolean` — set when a bad-harvest event strikes before or during Harvest.

   All new fields on `Settlement` are defaulted on load in `saveSchema.ts` and `settleAtStart` / `answerSettling`, so `SAVE_VERSION` stays `3` and existing saves load unchanged.

2. **Two-beat farming rhythm (`src/engine/settlement.ts`, `src/engine/season.ts`):**
   - **Sowing beat (`!isHarvestBeat(state)`):** The chief can choose how many fields to sow (`sowFields` action, tying up labour); if no explicit order is given, a sensible default is sown so bots and hands-off play still work. Herds yield a modest off-season return (milk, cheese, culling) and grow or sicken.
   - **Harvest beat (`isHarvestBeat(state)`):** Yield is rolled deterministically via `Rng` from `sown`, weather, available labour (total population minus warriors and active build labour), `agriculture` tech, and any `badHarvest` penalty. Surplus food above immediate consumption is banked into `stores` up to `storageCapacity` (raised by `pottery` and `granary`). Spoilage hits `stores` and overflow food; `stores` covers food deficits in lean beats before starvation.
   - Replaces #399's placeholder `settledHarvest` table.

3. **Lasting builds as content (`src/content/settlement.ts`, zod-validated in `src/content/schema.ts`):**
   - **Granary:** costs food and people-beats; upkeep `food: -2`/beat; raises `storageCapacity` by 150 and halves spoilage, but attracts raiders (+8% raid chance) and tempts greedy/dishonest Stewards to skim and underreport `stores`.
   - **Shrine:** costs food and people-beats; upkeep `food: -2`/beat; feeds faith (+2 cohesion and +1 knowledge per beat; lifts elders' and mothers' mood at Harvest).
   - **Wall:** costs food and people-beats; upkeep `food: -3`/beat; adds +20 settlement defense and halves raid losses.
   - Build orders (`orderBuild` action) go through an advisor (`delegateId`, defaulting to `elder` as head of works), who can misreport `stores` or delay work if dishonest/incompetent.

4. **Dangers of staying put (`SETTLEMENT_DANGERS` in `src/content/settlement.ts`):**
   Content-driven events evaluated in `chiefdom`:
   - **Crowding sickness:** hits population, cohesion, and herds when settled population is dense.
   - **Quarrels over land and water:** hurts cohesion, voice mood, and disrupts sown fields.
   - **A bad harvest you cannot walk away from:** halves harvest yield and strains stores.
   - **Raiders who know where you live:** settling raises base raid odds in `threats()` (+12%, plus +8% with a granary), and a raid danger event can escalate `rivalStrength`.

5. **Abandoning the settlement (`abandonSettlement` action):**
   Returns `era` to `'tribal'`, clears `settlement` (all lasting builds left behind), applies a `-15` cohesion blow, runs a split roll reusing #401's split logic so dissenting families/advisors may break away into a splinter clan, and sets `settlingCooldownUntil` so the council does not immediately re-pitch settling.

6. **Fog of court & observation (`src/engine/observation.ts`):**
   `observe(state)` computes ordinal bands (`fields`, `herds`, `stores`) under `Observed.settlement` using `bandOf(state.seed, key, value)` without touching `rng`. The UI (`SettlementPanel.tsx`) displays only observed bands and Steward-reported status, never exact truth; exact numbers appear only at the Harvest census.

## Why

- Separating `settlement.stores` from `resources.food` keeps existing food/starvation/bot logic intact while making storage capacity, spoilage, granary theft, and observed store bands concrete and testable.
- Keeping builds and staying-put dangers in `src/content/settlement.ts` with zod validation follows the repo's content-as-data rule and makes tuning easy.
- Reusing #401's split roll for abandonment ensures consistent splinter-clan consequences.

## Alternatives

- Merging `stores` into `resources.food` directly (rejected: makes granary-specific spoilage/theft and separate observed bands harder to reason about).
- Making every build a multi-season briefing card (rejected: a dedicated `orderBuild` action and `SettlementPanel` gives the player direct visibility into ongoing construction and beats remaining while still routing oversight through an advisor).

## By

Antigravity (build agent, #403), within DESIGN 7.15, D-026, and Mike's settling answers.

## Balance tuning & store conservation (#564)

- **Store conservation fix (`settleStores` in `src/engine/settlement.ts`):** When a settled harvest banks `bank` surplus into `stores`, `settleStores` now returns `-bank` so `food + stores` changes by `produce - eat` before spoilage instead of leaving `bank` in `resources.food` as free food.
- **Content tuning (`src/content/settlement.ts`):**
  - `SETTLEMENT_ECONOMY_CONFIG`: `initialFields` `12 -> 18`, `initialHerds` `20 -> 52`, `initialStores` `20 -> 35`, `settledRaidChanceBonus` `12 -> 8`, `dangerChancePerBeat` `30 -> 25`.
  - `SETTLEMENT_BUILDS`: `granary` (`foodCost` `20 -> 18`, `upkeepFood` `2 -> 1`, `raidChanceBonus` `8 -> 5`), `shrine` (`foodCost` `15 -> 12`, `upkeepFood` `2 -> 1`), `wall` (`foodCost` `25 -> 22`, `upkeepFood` `3 -> 2`).
  - `SETTLEMENT_DANGERS`: `crowding-sickness` (`population` `-5 -> -2`, `cohesion` `-4 -> -2`, `herds` `-2 -> -1`), `land-water-quarrels` (`cohesion` `-6 -> -5`), `bad-harvest` (`stores` `-8 -> -6`, `cohesion` `-4 -> -3`).
- **Settled-start simulation (100 games, 40 beats, `newGame(seed, { start: 'settling' })`, `sensibleBot` with `seed * 31`, starting population 75):**
  - Before fix (with double-counted harvest surplus): 86/100 survived, avg survivor pop 47.1, 2/100 held or grew.
  - After fix, before tuning: 65/100 survived, avg survivor pop 37.1, 0/100 held or grew.
  - After fix and tuning: 97/100 survived, avg survivor pop 83.6, 59/100 held or grew (`randomBot`: 70/100 survived, 46/100 held or grew).
