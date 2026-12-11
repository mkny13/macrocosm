# Nomadic population ceiling and upkeep (#388)

## Observation
In 500-game `sensible` bot simulations to season 80, nomadic population grows without a ceiling (median 686, p90 1125, max 1686) even though the Gathering triumph threshold (`WIN_POPULATION`) is 110.

## Options considered (not implemented in #388)
1. **Leave uncapped (status quo):** Simple and avoids surprising players with an invisible wall, though late-game bands grow far larger than a nomadic band's expected scale if they stall before Gathering.
2. **Rising food/cohesion upkeep above a band threshold:** Soft-caps growth naturally by making large bands harder to feed and hold together without cutting off population gains abruptly.
3. **Hard or soft carrying-capacity ceiling per camp/place:** Ties maximum band size to the current place's game/forage or agriculture tech, rewarding migration or farming before Gathering.

## Decision
Defer any population cap or rising upkeep cost to a separate balance issue. #388 focuses strictly on `oral-law` availability, option-level `when` filtering, and `sensibleBot` tech selection.

## By
Mahler build agent, 2026-12-08.
