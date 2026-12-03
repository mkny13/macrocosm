# Advisors speak for the voices (#246, part 2 of #233)

Each season one advisor claims a mood for one voice. `claimFor` is engine-decided: honest advisors
report the true mood (small noise); low honesty or an ambitious motive skews it (ambitious stoke
unrest, the rest flatter). Believed mood moves toward the claim by the advisor's perceived honesty.
Claims draw from their own Rng stream (`voiceClaimRng`), so `state.rng` and voice drift are
untouched, and believed mood feeds nothing yet, so balance bands do not move.

`GameState.claims` is new and part of `hashState`, so `tests/engine/__fixtures__/golden-hashes.json`
was regenerated (state shape and a court log line changed; no gameplay outcome did).
