# Decisions

_Append-only log. Newest at the bottom. Each entry: date, decision, why, alternatives, who decided.
Reverse a decision with a new entry that references the old one._

### D-001 · 2026-11-26 · Web app / PWA with Vite + React + TypeScript

**Why:** One codebase for Mac and Android, installable, offline; the UI is documents and choices, so
no game engine (Phaser, Pixi) is needed. React has the deepest ecosystem and is what coding agents
write most reliably. **Alternatives:** Svelte/Solid (smaller, less agent familiarity), Tauri/Capacitor
wrappers (can be added later around the same web build), Godot (wrong shape for a document UI).
**By:** Claude, pending Mike's veto.

### D-002 · 2026-11-26 · Pure deterministic engine, separate from UI

**Why:** Replays, saves, tests and balance simulation all depend on it; it also keeps a future LLM
layer from deciding outcomes. Enforced by `tests/purity.test.ts`. Pattern follows OpenFrontIO's core
simulation rules (no Math.random/Date, integers, validated intents). **By:** Claude.

### D-003 · 2026-11-26 · Own storylet format for briefings (zod-validated data), not Ink

**Why:** Outcomes must come from simulation state, and agents can add content as typed data.
Ink stays a candidate for long scripted conversations. **By:** Claude.

### D-004 · 2026-11-26 · pure-rand xoroshiro128plus for RNG

**Why:** Maintained, unbiased ranges, and its state can be read (`getState`) and restored
(`xoroshiro128plusFromState`), so RNG state lives inside the JSON save. **By:** Claude.

### D-005 · 2026-11-26 · LLM advisors (future) phrase but never decide

**Why:** Determinism, fairness and testability. Industry write-ups on LLM NPCs report that free-form
model control "nearly killed the fun"; the working pattern is rules-as-director, model-as-actor, with
schema-validated output. **By:** Claude; product details are Mike's call when M3 starts.

### D-006 · 2026-11-26 · Biome for lint/format; Vitest + fast-check; Playwright smoke

**Why:** Fewest tools for full coverage; same commands locally and in CI (`npm run verify`). **By:** Claude.

### D-007 · 2026-11-26 · Playtest via single-file build until hosting is decided

**Why:** The repo is private (free GitHub Pages unavailable). `npm run build:single` makes one HTML
file that can be shared as a private link or opened locally. CI uploads it as a build artifact.
**By:** Claude; hosting choice is an open question for Mike (ROADMAP).

### D-008 · 2026-11-26 · Initial balance bands

Sensible bot wins 20-70%, random bot at least 10 points lower, coups 2-40% of games, enforced in
`tests/engine/simulation.test.ts`. Measured at bootstrap: sensible 39%, random 11%, coups 10-16%.
**Why:** Keeps the game winnable but not trivial while content and rules churn. **By:** Claude.

### D-009 · 2026-11-26 · Mahler drives the backlog via GitHub issues

**Why:** Mahler's model is issue → isolated worktree → PR → CI → review → merge. The repo declares
its verify contract in `.mahler/project.toml`. **By:** Mike (Mahler is his orchestrator).

### D-010 · 2026-11-26 · Tone is dramatic; Mike's touchstones guide design

**Why:** Mike chose "dramatic" over grounded-historical or satirical, and named his favourites:
Risk, Final Fantasy Tactics, Panzer General, Civ 6, Catan, Dominion, D&D, Shadowrun, military history,
Stephenson, Orson Scott Card, Stross. Recorded in docs/VISION.md with what each implies; voice rules
in docs/WRITING.md. **By:** Mike.
