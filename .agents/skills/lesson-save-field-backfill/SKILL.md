---
name: lesson-save-field-backfill
description: When adding a field to persisted game state (including snapshots nested inside it), backfill old saves with a migration; an optional schema entry alone lets old saves load and then crash code that reads the field.
metadata:
  mahler-id: lesson-save-field-backfill
  created: 2026-12-23
  updated: 2026-12-23
  source: mkny13/macrocosm#550
---

# Backfill new saved fields

- Check whether the type you are extending is also stored as a snapshot inside `GameState`
  (a delayed report, a log entry), not only computed live.
- Add a step to `MIGRATIONS` in `src/engine/save.ts` that fills the field, and keep the schema
  entry required so it matches the TypeScript type. `.optional()` for a required type field hides the gap.
- Test by deleting the new fields from a mid-state save, loading it with `upgradeSave`, and
  rendering the screens that read them. Fresh games never exercise this path.
