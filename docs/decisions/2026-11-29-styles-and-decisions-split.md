# Split styles.css per component and decisions into one file each (issue #186)

**Decision:** `src/ui/styles.css` is replaced by `src/ui/styles/base.css` (tokens, reset, shared primitives), `src/ui/styles/layout.css` (page frame, top bar, menu) and one `src/ui/components/<Component>.css` per component, each imported by its own `.tsx`. The two phone media blocks were split rule by rule into the file of the component they style. New decisions are one dated file each in `docs/decisions/`; `docs/DECISIONS.md` is closed to new entries (D-001 to D-047 stay put, D-044 and D-045 stay reserved for #152).

**Why:** Builds that touch the same file run one after another. Most UI issues edited `styles.css` and nearly every feature appended to `DECISIONS.md`, so unrelated work queued. Class names stay global and unchanged (no CSS Modules, no renames), so open issues editing the components do not collide with this change. File-name IDs stop two agents picking the same decision number (#153 planned D-046, already taken).

**Alternatives:** CSS Modules or renamed classes (collide with every open UI issue); a generated decisions index (recreates the hot file); keeping one file and ordering builds (the status quo).

**By:** Mike (approved 2026-11-29).
