# Vision

_Written 2026-11-26 from Mike's kickoff brief. Mike owns this document; agents propose edits by PR._

## The pitch

A Civilization-scale strategy game (political systems, technology, multiple victory paths, a climb
from tribal leader to planetary executive) where **you never touch a unit**. You read briefings, you
talk with advisors, cabinet ministers, agency chiefs and generals, and you decide. Then other people
carry out your decisions, and that is where the game lives.

## The core mechanic: decisions are not outcomes

In most strategy games, a failed action is a dice roll. Here, failure has a face and a motive:

- **Misunderstanding.** A vague order to a mediocre subordinate gets carried out as something else.
- **Poor execution.** The right order, handed to the wrong person, goes badly.
- **Private agendas.** Subordinates bend orders toward their own glory, wealth, tradition or power.
- **Spin and lies.** Bad news gets dressed up, especially by those who fear you or don't respect you.
- **Treason.** Delegated power accumulates. Neglected, ambitious, powerful people try to replace you.

Who you delegate to, and how you treat them, changes what you hear, how well orders are carried
out, and whether anyone comes for your seat. The player's real resource is **trust, correctly placed**.

## The interface is the fiction

Briefing documents, reports, whispers, and conversations. v1 uses multiple choice. The long-term goal
is open-ended natural-language conversation with advisors who have memory and character, while the
rules stay deterministic and fair (see DESIGN.md "Natural language").

## Scale progression

Tribe → chiefdom → city-state → kingdom → empire / republic → nation-state → planetary governance.
Each era adds offices, institutions and information channels (scribes, spies, a press, polling,
intelligence agencies), each with its own distortions. The court gets bigger and the truth gets
further away.

## What it is not

- Not a tactics game. No maps you click units across (a map may exist as an information display).
- Not a pure narrative game. A real simulation runs underneath, and replays are deterministic.
- Not multiplayer.

## How we build it

The build process mirrors the game: Mike directs, Claude and Mahler execute and report back. Small
playable increments, early feedback, decisions written down. See CLAUDE.md and docs/agents/.
