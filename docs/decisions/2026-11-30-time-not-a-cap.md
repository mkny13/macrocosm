# Big spoken plans: time is the limit, not a count; scouting by talk (issue #166)

**Decision:**
1. The per-season count of free orders (3) is gone. `FREE_ORDERS_PER_SEASON` and the engine's `JUDGED_PER_SEASON` become a safety ceiling of 12, against runaway tool loops only. It is never voiced in the world: its tool message asks the advisor to ask which matters most.
2. The real limit is the advisors' time. An order to an advisor already given another task this season, or tired or worn out, is still taken, but the tool tells the model to have them say in-world what it costs ("I am already bound for the ridge"), and the judge is told the advisor is stretched and each task is likelier to go badly. The brief forbids talk of a full council, carrying, or any count.
3. Scouting by talk reaches the engine's real scouting. The brief lists PLACES TO SCOUT (the same reachable places the scouts matter offers). `give_order` takes `scout_place_id`; the judged verdict carries `scoutPlaceId`; unless it fails, `applyJudged` runs `resolveScoutReport`, so the place enters `world.believed`. A scout with honesty under 35 lies half the time (the engine rng colours the report), as matter scouting does.
4. Multi-person or multi-season plans: the brief tells advisors to propose a venture held by one advisor and give the others their parts as orders.

**Why:** Mike's playtest of 2026-11-28: "everyone but Bukan scout a site" hit the cap, was voiced as "the council is full", and a successful scout named no place. Mike decided on 2026-11-29 to drop the hard cap and let time and attention be the limit.

**Balance:** bots never give free orders, so `simulation.test.ts` bands and golden hashes are unchanged.

**By:** Mike (2026-11-29 answer on #166), Claude.
