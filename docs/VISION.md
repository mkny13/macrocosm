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

## Zoom out (Mike, 2026-11-26)

The game starts small and hands-on: a nomadic band, where the chief picks the valley and the hunt.
As the people grow, details stop reaching the ruler and every decision passes through more hands,
until the player is choosing war aims and policies, not routes. One endless campaign, a line of rulers,
carries the player from that band to planetary government, at whatever pace Mike likes. Many
strategies work (conqueror, traders, faith, science, industry, neutral diplomacy), and each one
empowers the people most likely to betray you. Full design: DESIGN.md section 7.

## The mind game (Mike, 2026-11-27)

What Mike is really hoping for: a simplified version (no 3D, no open world) of the adaptive game
in *Ender's Game*, the one that answers whatever the player tries. He wants to take the game in
unexpected directions and have Claude improvise with him, while the simulation underneath keeps
it honest. Best practices from people using LLMs to run RPGs apply, even though this game is
built around a sim. See DESIGN.md section 8.

**The ulterior purpose (longer term).** Like that game, this one can have a purpose beneath the
play: subtly and invisibly work in real best practices from management, leadership, politics and
international relations, so that what wins in the game is what works in life (delegating well,
reading people, building trust, negotiating, managing alliances). Never as lessons, quizzes or
labels; only through what succeeds, what fails, and how advisors and rivals react. Content and
judging rules should draw on real sources for these practices, and the decision log should note
which practice a mechanic models.

**No single right answer (Mike, 2026-11-27).** These fields are not hard sciences and their
theories compete. One framework per area would mean over-optimising and "boring, one track
stories", a game too easily gamed and predictable. So: advisors and rivals hold competing
theories and argue for them; hidden conditions rolled per game decide which theory holds this
time (what works depends on the situation); rival leaders each follow their own playbook; the
judge weighs several lenses with a hidden per-game lean; and real tensions (trust versus
oversight, firmness versus goodwill) stay unresolved. The lesson is reading the situation, not
memorising a doctrine.

## What it is not

- Not a tactics game. No maps you click units across. The map shows the world as you have been told it.
- Not a pure narrative game. A real simulation runs underneath, and replays are deterministic.
- Not multiplayer.

## Mike's touchstones (2026-11-26)

Mike's favourites, and what each suggests for this game. When a design choice is unclear, ask
"which of these would it feel like?"

| Touchstone | What to take from it |
|---|---|
| Civ 6 | The scale arc, tech and civic trees, many victory paths, "one more turn" |
| Sid Meier's Pirates! | Each activity (war, trade, diplomacy) has its own feel, adding up to one life; but no action or dexterity |
| Risk, Panzer General | War is a central pillar with clear, legible stakes. Generals and campaigns matter. |
| Final Fantasy Tactics | Political intrigue, named characters with loyalties, betrayal as the big dramatic beat |
| Catan, Dominion | A small, readable economy; engine-building; short turns; rules you learn in minutes |
| D&D, Shadowrun | Character sheets with traits, factions and corporations, deniable "runs" (covert ops delegated to people you can't fully trust) |
| Military history | Friction and fog of war: orders garbled down the chain, the Charge of the Light Brigade as a design case |
| Orson Scott Card (*Ender's Game*) | Command through subordinates; the cost of being the one who decides |
| Neal Stephenson, Charles Stross | Institutions, information economies, corporate states, bureaucracies with their own agendas; a late game that gets strange (planetary and post-singularity governance) |

Not reference points yet: Suzerain, Crusader Kings, Democracy, Frostpunk (Mike hasn't played them).

## Tone: dramatic

Chosen by Mike 2026-11-26. Stakes are high and personal. Advisors are characters with pride, fear
and ambition, and they speak like it. Betrayals land as reveals, victories as earned triumphs.
Grounded in how power really works, never jokey or satirical. See docs/WRITING.md for the voice guide.

## How we build it

The build process mirrors the game: Mike directs, Claude and Mahler execute and report back. Small
playable increments, early feedback, decisions written down. See CLAUDE.md and docs/agents/.
