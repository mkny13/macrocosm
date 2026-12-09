# Discovery pitches: advisors pitch ideas you back or bury (part of #378, issue #381)

Date: 2026-12-08. Implements the pitch half of D-020 and DESIGN.md §7.11 for tribal-era discoveries.

## Decision

- **A pitch is a briefing (`briefingSchema.pitch`):** Pitches live in `src/content/tribal/pitches.ts` as data, with an optional `pitch: { tech: string }` field on `briefingSchema`.
- **Eligibility:** In `src/engine/briefings.ts`, a pitch is eligible only while `b.pitch.tech` is not in `state.techs` and every prerequisite in `tech.requires` is in `state.techs`. The tech web remains hidden; the player only sees the advisor's pitch.
- **Backing and burying:** Each pitch has a `back` option that passes through the normal delegation pipeline (only `success` grants the tech; `partial` and `failure` do not; `tempts` can trigger `divert` along the presenter's motivator) and a `bury` option that costs nothing material but applies `effectsSchema.presenterMemory` (`{ kind: 'passed_over', weight }`).
- **Load-time validation:** `src/content/index.ts` verifies at load that every `pitch.tech` names a known tech in `TECHS` and that every `back` option's `success.techs` includes `pitch.tech`.
- **Presenter memory:** `src/engine/resolve.ts` applies `presenterMemory` in `resolveOrder` via `addMemory` / `createMemory`, respecting the 6-memory cap and deterministic pruning.
- **Existing briefings:** Existing `TRIBAL_BRIEFINGS` (`lore-of-the-elders`, `planting-question`, `bronze-smith`) are left unchanged so `tests/content-order.test.ts` remains intact and discoveries can still surface through those older situations as well as pitches.
- **Pacing and golden fixture:** Pitches require `minTurn: 2` so turn-0/1 opening draws are unchanged; `tests/engine/__fixtures__/golden-hashes.json` is regenerated because adding 5 new briefings to `BRIEFINGS` shifts later-turn draws.

## Why

Keeping pitches as briefings reuses the delegation pipeline, matter composition, second opinions, and load/burnout mechanics without inventing a separate research UI or exposing a tech tree.

## Alternatives

- A dedicated tech-pick UI or separate `pitch` queue (rejected: violates D-020 by exposing a Civ-style tech picker instead of ruling through people).

## By

Mike (D-020), Mahler build agent (#381).
