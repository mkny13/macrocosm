# Negative clan weights land through the engine

Date: 2026-12-02. Issue #264 corrects the implementation to match the existing `Effects.clan`
contract: negative weights are permitted and must preserve their sign when changing clan feeling.

## Decision

- `applyClanEffect` ignores only missing effects, unknown clans, and zero weights. Negative weights
  are recorded, with `recordClanMemory` clamping weights to `[-20, 20]`.
- The existing feeling formula remains unchanged: an insult at -10 moves feeling by +10, while a
  diverted gift at -5 moves it by -5.
- The golden replay fixture is regenerated because bot runs now include negative clan effects that
  were previously discarded. Simulation balance bands remain unchanged.

## Verification

- `tests/engine/clans.test.ts` exercises negative weights, the negative cap, sign-preserving feeling
  changes, and the zero-weight no-op.
- `tests/engine/simulation.test.ts` passes without changing its bands.
