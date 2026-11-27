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

## Playing with voices (claude.ai artifact)

The conversation layer only runs inside the claude.ai artifact, which calls Claude on Mike's plan:
https://claude.ai/artifact/UVkGTToS4ntCmqYbS9HPB5 (republished from PR #57's branch with
`npm run build:single`). It works in the Claude Android app and in a signed-in browser. The title
screen says whether voices are on. Each talk, each call's size and time, and each season-end
judgement are saved to the artifact's database (`talks` collection), so a Claude thread can read
them back for review. Real plan usage only shows in claude.ai Settings > Usage.

## Playtest log

**2026-11-26.** Gameplay feels formulaic: repeated decisions and a fixed question, answer, repeat
rhythm. Wants an LLM layer for personas and real conversation; non-determinism is welcome with
rails. No API credits, so the claude.ai artifact route was chosen.

**2026-11-27 (first voiced session, Android app).** "Not a bad start"; the narrative is much better.
Problems: still forced into binary choices; unclear whether commands reach beyond the direct
choice; replies had stage directions and inner monologue from the advisor's side; wants to talk to
all advisors normally and start a talk with one or more; some nonsensical parts; needs preamble and
context before the first decisions, ideally a guided tutorial as the intro. Follow-ups: each
advisor needs a distinct voice (motives, what they say, and how they say it); pushing advisors
against their objections should sometimes work and sometimes prove them right; wants standing
orders regardless, and to try Claude judging the effects of free orders. Addressed on PR #57,
#98 and #99.
