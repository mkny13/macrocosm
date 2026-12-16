# Orders carry intent: commander's why and disciplined initiative (#417)

**Date:** 2026-12-09 (implemented 2026-12-16)
**Status:** Decided (Mike's answer Q4 in `docs/decisions/2026-12-09-research-answers.md`; research §3 in `docs/research/2026-12-09-gameplay-design.md`)
**Depends on:** #392 (`Character.rein` and `reinOf`)

## Summary

The chief may optionally give an order a **why** (`intent`) from a short fixed list of six purposes. When no intent is given, the delegation pipeline behaves identically to before — same outcomes and same `Rng` draws. When an intent is given, a misunderstanding narrows toward options serving that intent, a competent loose-reined advisor can turn a failing execution into a partial success via disciplined initiative, and a dishonest/diverting advisor can use the stated why as cover in their report.

## Intents (`src/content/intents.ts`, `src/content/schema.ts`)

Six fixed `IntentId` values (`intentIdSchema`), each with a verb-phrase label that reads grammatically after `"to"`:

| `id` | `label` |
|---|---|
| `feed-band` | `feed the band` |
| `keep-peace` | `keep the peace` |
| `show-strength` | `show strength` |
| `learn-more` | `learn more` |
| `keep-old-ways` | `keep the old ways` |
| `protect-people` | `protect the people` |

Options carry an optional `serves?: IntentId[]` field (no default; untagged options serve nothing).

### Tagged Options (v1)

Exactly these 26 options are tagged in v1 (plus dynamic `sendWord` options across all clan-slot and legacy briefings):

- `src/content/tribal/briefings-camp-and-kin.ts`:
  - `bronze-smith/free` → `['learn-more']`
  - `winter-stores/ration` → `['feed-band']`
  - `marriage-alliance/accept` → `['keep-peace']`
  - `sickness/tend` → `['protect-people']`
  - `young-warriors/train` → `['show-strength']`
  - `young-warriors/hunters` → `['feed-band']`
  - `sacred-grove/punish` → `['keep-old-ways']`
  - `clan-gathering/host` → `['keep-peace']`
  - `clan-gathering/demand` → `['show-strength']`
- `src/content/tribal/briefings-hunt-and-trade.ts`:
  - `break-camp/stay` → `['keep-old-ways']`
  - `break-camp/move` → `['feed-band']`
  - `great-hunt/far` → `['feed-band']`
  - `great-hunt/near` → `['feed-band']`
  - `stranger-traders/trade` → `['learn-more']`
  - `stranger-traders/drive-off` → `['show-strength']`
  - `stranger-traders/watch` → `['learn-more']`
  - `rival-raid-plan/strike` → `['show-strength']`
  - `rival-raid-plan/palisade` → `['protect-people']`
  - `elders-teaching/law` → `['keep-old-ways']`
  - `elders-teaching/clay` → `['learn-more']`
  - `elders-teaching/roots` → `['learn-more']`
  - `planting-question/sow` → `['feed-band']`
  - `planting-question/roam` → `['keep-old-ways']`
- `src/content/briefings-clans.ts` (`sendWord`):
  - `gift` → `['keep-peace']`
  - `warning` → `['show-strength']`
  - `marriage` → `['keep-peace']`

## State & Save Compatibility

- `Order.intent?: IntentId`
- `Resolution.intent?: IntentId` and `Resolution.adaptedToIntent?: true` (recorded only when the order carried an intent).
- Optional on `orderSchema` and `resolutionSchema` in `src/engine/saveSchema.ts`.
- `SAVE_VERSION` remains `3`; old saves without intent fields load unchanged.
- `game.ts` refuses (`return false`, state unchanged) an `order` action whose `intent` is present but not a known `IntentId`.
- Presenter auto-orders in `src/engine/season.ts` never carry an intent.

## Pipeline Rules (`src/engine/resolve.ts`)

1. **Narrowing rule (Interpretation gate):** When `intent` is given and the delegate misunderstands (`!rng.chance(p.understand)`), the candidate pool is the other options (`o.id !== ordered.id`) whose `serves` includes `intent`. If that pool is non-empty, pick from it with the usual single `rng.pick`; otherwise fall back to all other options. Generated `scout:<place>` options are untagged, so their pool is unchanged.
2. **Disciplined initiative (Execution gate):** After the execution roll and the diversion downgrade, if all gates pass:
   - `intent` is present
   - `outcome === 'failure'`
   - `!diverted`
   - `effectiveCompetence >= 60`
   - `reinOf(delegate) >= 60`
   then draw once:
   ```ts
   rng.chance(clamp(Math.floor((effectiveCompetence + reinOf(delegate)) / 4) - 20, 0, 30))
   ```
   On success, `outcome` becomes `'partial'` (true effects come from `executed.partial`, scaled as today) and the resolution records `adaptedToIntent: true`. This sits before true-effects computation and the lie roll so experience and backing-cost logic see the adapted outcome.
3. **Cover rule (Report gate):** Lie odds and draws are unchanged. A diverted delegate gains no adaptation; intent only colours their report text when they lie.
4. **No-extra-draw invariant:** When no intent is given, or when any initiative gate fails, zero extra `state.rng` draws occur. Bots never give intents, so golden hashes and simulation balance bands hold unchanged.

## Report Text, UI, and Talk

- **Report text (`src/engine/text.ts`):** When `r.intent` is present, append one sentence naming the intent label:
  - Misunderstood: `"You wanted to {label}; I took this as the way."` (in place of `"Just as you commanded."`)
  - Adapted (`r.adaptedToIntent`): `"I changed the plan to {label}."`
  - Diverted and lied: `"I did that to {label}."`
  - When `r.intent` is absent, output is byte-identical to today.
- **UI (`src/ui/components/MatterCard.tsx`):** Plain-order form shows a `"Why?"` row of six toggleable intent chips (`data-testid="intent-chips"`, `aria-pressed`) after the delegate picker; empty is valid. Standing-order bubble appends `"— why: {label}"` when set.
- **Talk (`src/llm/audience.ts`, `src/llm/judge.ts`):** Brief appends `"The chief's why: to {label}."` on ordered matters; `give_order` accepts optional `intent` (validates against the six ids, refuses unknown values); `FreeOrder.intent?: IntentId` is shown in the brief's free-orders list as `"(why: to {label})"`; `buildJudgePrompt` includes `"The chief's why: to {label}."` and a HOW-TO-JUDGE instruction to weigh whether the way chosen and objection serve that why while respecting impossibility and caps.
