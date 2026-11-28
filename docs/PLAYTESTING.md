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

**2026-11-27, first council session (reviewed from the artifact's record; seed 2088856298,
three seasons, 19 talk calls).** Worked: advisors argued with each other, named candidates for an
open office, took orders, and the judge's reports read in voice. Problems found and fixed on
PR #57: two advisors shared the same habit (aching knees, old wound) and used it in nearly every
line; an advisor kept calling Mike "child of the hearth" after he asked them to stop; the same
rationing order went to two advisors and was judged twice, so the band gained food twice from
rationing; the judge credited food to rationing itself; those duplicates used up the three
free orders, so Mike's last order (isolate the sick with three volunteers) was refused; an advisor
stated his own hidden skill outright ("I am clumsy at my work"). Still open: a free order that
contradicts every option of a matter (no punishment for the woodcutters) gets mapped to the
nearest option anyway (punish them), which "matters as situations" should fix. Cost: prompts grow
from about 6k to 21k characters over a season as the talk lengthens; replies 2 to 9 seconds.

**2026-11-27, Mike's follow-ups (evening).** "Child of the hearth" is fine as a way some advisors
address the chief; he objected in character because it sounds patronizing, which is the point
(restored in `persona.ts`; his in-talk wishes about address still override it). Asked to fix
"matters as situations" properly: done on PR #57 (DESIGN.md section 8, D-041 amendment 2). Then
the big steer: what he really wants is a simplified version of the adaptive mind game in
*Ender's Game*, where he can take the game in unexpected directions and Claude improvises with
him; and, longer term, a hidden purpose of working in real management, leadership, politics and
international-relations practice (VISION.md "The mind game").

**2026-11-27, on the research write-up.** Mike chose the chronicle as the first step toward the
mind game. On "too agreeable" risk: "a good dm also knows when to ignore their plan or a dice roll
when it serves the story or is just fun." Built as a judge allowed to bend fortune in either
direction, rarely, with its reason kept in the record (D-043). When reviewing playtests, check
`bent` in the `judged-*` records to see whether it fudges too often or only in his favour.

**2026-11-27, on the hidden purpose.** Mike: one principle per area is "too simple"; these aren't
hard sciences and theories compete; a single framework "leads to over optimizing and thus boring,
one track stories. I don't want it so easily gamed and predictable." Recorded as a D-042
amendment and in VISION.md "No single right answer".

