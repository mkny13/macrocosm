---
name: lesson-fog-aware-telemetry
description: When classifying simulation metrics or loss hazards in games with fog of war or advisor deception, evaluate ground truth outcomes or unrepelled attacks rather than player-facing report text that may be shaded or lied about.
metadata:
  mahler-id: "bf33529f0414b76b"
  created: "2026-11-26"
  updated: "2026-11-30"
  source: "issue #16"
---

# Fog-Aware Telemetry and Loss Classification

When a game includes deceptive advisors, fog of war, or narrative shading (such as advisors reporting "They took little. We held." despite an unrepelled raid that inflicted devastating losses), simulation scripts, balance checkers, and analytics must never classify outcomes solely by matching phrases in player-facing report strings.

## Rules
1. **Classify by Ground Truth or Failure State:**
   - Instead of checking if the report text contains the honest failure message (e.g. `'could not hold'`), check whether the hazard was repelled (e.g. `!text.includes('drove them off')`) or inspect the resolution's true effects.
   - When deceptive advisors lie about a failed defense, the true casualties still trigger downstream starvation or defeat. Misclassifying the defeat as pure starvation masks the true cause of loss and distorts balance metrics.
2. **Queue Events with Available Actors:**
   - Any briefing or event that can be left unanswered must have an active presenter or a fallback to available council members, ensuring automatic resolution executes consequences rather than silently discarding the event.
