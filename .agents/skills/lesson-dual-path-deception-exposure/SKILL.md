---
name: lesson-dual-path-deception-exposure
description: When advisor deception or concealed actions can be exposed through multiple independent channels (e.g. annual census audits vs. physical ground arrival), synchronize exposure flags across both the action resolution history and the world entity to guarantee at-most-once exposure penalties and prevent duplicate announcements.
metadata:
  mahler-id: 2
  created: "2026-11-26"
  updated: "2026-11-26"
  source: "issue #14"
---

# Dual-Path Deception Exposure

When a game or simulation allows deceptive reports to be discovered through multiple distinct paths (for instance, an annual global census audit vs. physical arrival at a previously scouted landmark):

## Rules
1. **Synchronize Exposure State Across All Representations:**
   - Both the resolution record in the action history (`Resolution.exposed`) and the persistent domain object (`PlaceBelief.exposed`) must reflect the exposed state.
   - When one discovery mechanism (e.g. winter census) exposes the lie, immediately mark both the resolution and the domain entity as exposed.
   - When the other mechanism (e.g. arrival check) runs later, verify both flags before rolling exposure chances or applying stat deductions.
2. **Prevent Duplicate Penalties and Announcements:**
   - Advisor stat changes (e.g. perceived honesty / loyalty reductions) and player-facing exposure announcements must only execute on the initial exposure event.
   - If either the resolution or the domain entity was already exposed, early-return without re-applying penalties or appending redundant log lines.
