# Raiders are optional (#273)

Mike, 2026-12-01: "I don't always want raiders." After #253 every game still had one raiding clan.
Now a game may have none, and raiding comes from how a clan is or becomes, not a fixed slot.

**Start.** `initClans` still draws the lowest-feeling clan (ties by the clan Rng). It becomes
`clans.rivalId` only if its temperament is hot-headed, grasping or proud **and**
`rng.chance(START_RAIDER_PCT)`; otherwise `rivalId` is absent. Proud is included and the roll is 75%
(not the 60% first sketched in the issue) because the issue's own target, 25-50% raider-free, is
unreachable with hot-headed/grasping alone: the lowest clan is wary or generous in about 45% of
games before any roll. Measured over 2,000 seeds: about 37% of starts are raider-free.
`tests/engine/simulation.test.ts` holds the 25-50% band.

**No raider.** `rivalStrength` is 0, `threats()` returns early (no growth, no raid, no `rng`
draws), and orders that change `rivalStrength` do nothing. `rivalStrength` stays a number in state and
saves, so old saves load. "Raider exists" means `clans.rivalId` is present (`hasRaider`). At most one.

**Turning raider, once per season (`raiderStep`, its own Rng stream).** With no raider, a clan whose
true feeling is at or below `HOSTILE_FEELING` (-40), or that is starving (needs game, its place's
game is 35 or less this season, and feeling already below -15), is a candidate; the lowest feeling
goes first and `TURN_RAIDER_PCT` (50) must come up that season. Its size sets `rivalStrength`. The
log line says who saw it ("X says the raiders are sharpening spears"), using the clan's name only once
met, and never its feeling.

**Standing down.** A raider whose true feeling is above `RECOVER_FEELING` (20) goes quiet: `rivalId`
clears and `rivalStrength` resets to 0. The 60-point gap between -40 and 20 is the hysteresis: a clan
that just turned cannot recover in the same breath, and one that recovers is far from hostile.

**Text.** Briefings, arrivals and factors that name the rival or raids carry `when: { hasRaider: true }`.
The intro's rival slide has a `calm` variant (`introSlideText`). The scene shows no rival figure
without a raider. `{rival}` still falls back to "raiders" for text that survives a raider standing
down (the old `rival-threat` flag stays set but its arrival and factor are gated on `hasRaider`).

**Saves.** A save with a rival keeps it. A save from before #253 (no drawn identity, no `rivalId`) still
gets `ash`; a newer save without `rivalId` is raider-free and stays so. A save from before clans gets
the lowest-feeling clan as raider so it plays as it did.

**Balance.** `npm run simulate -- 500 sensible` at reviewed head `be540bb`: gathering 54.4%, coups
3.8%, collapses 2.4%; raids are 35.5% of 31 losses. At merged head `664b2ab`, gathering is 54.0%;
the other figures are unchanged. The existing bands (gathering 20-70%, coups 2-40%) hold unchanged.
Golden hashes and the content-order fixture were regenerated: raider-free games no longer
draw from `state.rng` in `threats()`, and some content gained a `hasRaider` condition.
