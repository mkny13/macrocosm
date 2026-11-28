# Playtesting

Mike steers the game by playing it. The fastest feedback loop:

1. Play a build (dev server, the single-file build, or the latest CI `macrocosm-playtest` artifact).
2. When something feels off, file an issue with the **Playtest feedback** template, or just tell
   Claude/Mahler in plain words. One observation per issue works best.
3. Include the **seed** (shown on the game-over screen) when you want a situation reproduced exactly.

Useful things to notice:

- Did you understand why something happened? Did the game-over "what really happened" surprise you?
- Did any advisor feel like a person? Did you trust or distrust anyone for a reason?
- Were decisions interesting, or was one option obviously right?
- When did you stop caring, and why?

Balance numbers from bots (`npm run simulate`) only tell us the game isn't broken. Whether it is
fun is your call.

## Feedback log

- 2026-11-28 (Mike): UI needs a deep pass: resource icons need tooltips; too much scrolling up to see
  important things; too much jumping between conversations and the main page. Audit and plan in
  docs/UI_PLAN.md; issues #156-#159.
