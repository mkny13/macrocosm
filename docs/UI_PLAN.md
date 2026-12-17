# UI/UX plan

Status: **decided 2026-11-28: the layout grows with the polity (D-046).** Stages 1 (the fire) and 2
(the hall) are built; see Sequencing. This file is the source of
truth for the UI pass; builders read it before touching `src/ui`. When Mike picks a direction, record it
here and as a dated file in `docs/decisions/`, then file the structural issues.

**Styles rule:** A component's styles live next to it in `<Component>.css`. Shared tokens and primitives live in `src/ui/styles/base.css`; change that file only for genuinely shared look.

## Why now

Mike, 2026-11-28: "The UI could use a deep pass now that some core functionality is hammered out. From the
small (the resource icons need tooltips) to the large (there's a lot of scrolling up to see important
elements, and jumping between conversations and the main page)."

Two things change the ground under the UI:

- **#151 / #152: advisor conversation becomes the default** when a model is present (claude.ai artifact).
  PR #57 shows conversations ("audiences") as a modal sheet over the game. If we keep that, the
  "jumping between conversations and the main page" problem becomes the main way to play. The layout must
  give conversation a permanent home next to the game state, not a pop-over.
- The game must stay fully playable offline with no model (macrocosm.pages.dev PWA on Android), so the
  same layout has to work for multiple-choice-only play.

## Audit (2026-11-28, desktop 1440x900 and 1280x720, Pixel 7 portrait and landscape)

What works: the council-as-chat feed reads well and has character; the scene gives atmosphere and shows
beliefs (stores, tents, rival rumor); the season summary's "ordered / reported action / reported outcome"
is clear; phone sheets already slide up from the bottom.

Problems, roughly in order of how much they hurt:

1. **Vital numbers scroll away on phones.** Below 900px the whole page scrolls. The council auto-scrolls to
   the current matters, which pushes the top bar, the resource HUD and the scene off screen. Checking food
   while deciding means scrolling up. (Filed: #158.)
2. **Conversations live somewhere else.** The advisor dossier is a modal over everything; PR #57's audience
   is another modal. You can't look at the camp, the matter, and the person you're talking to at once.
3. **One feed mixes history and the present.** The council keeps the last 80 log entries above this season's
   matters. On desktop it auto-scrolls to the bottom, so last season's reports, the things you most want to
   compare against, are above the fold; on phones everything is.
4. **Nothing tells you what still needs you.** There's no count or list of open matters; you find them by
   scrolling. "End the season" is disabled with a red note when a set piece needs you, but you have to find
   the set piece.
5. **Icons don't explain themselves.** HUD chips have `title` text but the HUD has `pointer-events: none`,
   so nothing ever shows; touch never shows `title` anyway. "Attention left: ●●" is unexplained.
   (Filed: #157.)
6. **Desktop spends most of the screen on a picture.** The scene is ~70% of the width at 1440px. It's
   atmospheric but mostly decorative; the text you act on is squeezed into a 430px column.
7. **Phone landscape is unusable**: it gets the desktop two-column layout with a 412px-tall screen.
   (Covered by #158.)
8. **One tap destroys the campaign.** "Abandon" sits next to the Camp/Map toggle and deletes the save with
   no confirm. (Filed: #156.)
9. **Map of reports on phones**: labels overlap, map letterboxed. (Filed: #159.)
10. Smaller: the disabled "Give the order" button looks like an enabled tan button; the season summary
    blocks the whole game (fine on desktop, heavy on phones); treatments in the dossier don't say they cost
    attention until you run out.

## What the research says (sources at the end)

- **One primary navigation pattern, with badges where things are waiting.** Discord's Android rework moved
  to a single bottom-tab navigation because tabs plus drawers made the hierarchy ambiguous, and badged
  tabs for unread items.
- **Don't let important events happen off screen unnoticed**; keep commands and information in a
  consistent place rather than split across regions (Game Developer, strategy UI dos and don'ts).
- **Progressive disclosure.** Paradox's CK3 tutorial rework cut ~2/3 of the text and revealed UI only when
  it was needed; message containers sized to their content.
- **Core state visible at a glance, detail on demand** (Stellaris; "too much information puts off new
  players, not enough handicaps players").
- **Bottom sheet for a quick decision about what's on screen; full screen for sustained work** (bottom
  sheet vs full screen). A conversation with an advisor is sustained work, so on a phone it should be a
  screen, not a sheet over the camp.
- **3-4 options max per choice, shown consistently; don't bury key information behind a choice**
  (dialogue-system design).
- **Touch targets 44pt / 48dp; long-press replaces hover/right-click on touch; destructive actions take a
  deliberate second step** (mobile UI for complex games).

## Changes we want whatever the direction

- A **persistent status bar** (resources, season, attention) that never scrolls away. #158 is the interim
  phone version.
- **Agenda**: a pinned list of what needs you this season (matters, set piece) with a count; tap to jump.
- **Fold past seasons**: history collapses into one line per season ("Summer, year 1: 3 orders, 1 raid")
  that expands on tap. The current season is never below a wall of history.
- **Conversations inline, never modal**: talking to an advisor happens in the same panel as the council.
- **App-shell scrolling**: only the conversation scrolls; chrome stays put.
- **Shared `Tip` component** for every icon (#157).

## Three layout directions (Mike to choose)

All three keep the paper-and-ink look and the scene art. They differ in what gets the most space and how
conversation sits next to the game.

### A. Camp and council side by side, with tabs (evolution of today)

```
Desktop
┌──────────────────────────────────────────────────────────────────┐
│ Gooru of the Orita · 👥60 🗡10 🌾120 🗿55 📜10 · Spring y1 · ●● ⋯│  status bar, always
├───────────────────────────────┬──────────────────────────────────┤
│                               │ [Council] [Vith•] [Ora]          │  tabs: council + one per
│         camp scene            │ Needs you: Herd divides · Carry  │  advisor you're talking to
│      (or map, toggle)         │ ── Summer y1 (folded) ▸          │  agenda pinned on top
│   tap a face → opens their    │ ── Now: Spring y1 ──             │
│   tab on the right            │  matter, choices / talk box      │
│                               │ [ End the season ]               │
└───────────────────────────────┴──────────────────────────────────┘
Phone: status bar on top, bottom tabs  [Camp] [Council •2] [Map];
an advisor conversation opens as a full screen with a back arrow.
```

- For: least rework; each step is a small PR; the scene keeps its place; tapping a face in the camp opens
  that person's conversation right beside it (no modal), dossier as a collapsible header in their tab.
- Against: on phones you still flip between Camp and Council (one tap, and state is kept, but it's a flip);
  on desktop the picture still takes most of the width.

### B. The messenger (conversation is the main screen)

```
Desktop
┌──────────────────────────────────────────────────────────────────┐
│ status bar                                                       │
├────────┬──────────────────────────────────┬──────────────────────┤
│Council•│  Council / or one advisor        │ [Camp] [Map] [Dossier]│
│Vith  2 │  folded history ▸                │  small live scene    │
│Ora     │  Now: matters, talk, orders      │  or map, or the open │
│Ha    ⚠ │                                  │  advisor's dossier   │
│        │  [say something…]  [End season]  │                      │
└────────┴──────────────────────────────────┴──────────────────────┘
Phone: status bar; the conversation fills the screen; a strip of faces
across the top switches who you're talking to (badges on each);
pull down (or a Camp button) to glance at the scene/map as a sheet.
```

- For: built for #151, where talking is the game; no jumping at all; scales to later eras with a cabinet
  of 8-12 people (a list of faces with unread/mood badges is how messaging apps handle many people); the
  advisor list doubles as an at-a-glance mood/loyalty board.
- Against: the most work; the scene becomes a thumbnail (atmosphere drops); offline multiple-choice play
  feels like a messaging app rather than a camp; 3 columns are tight at 1280px.

### C. The briefing desk (agenda first)

```
Desktop
┌──────────────────────────────────────────────────────────────────┐
│ status bar                                                       │
├──────────────────┬───────────────────────────────────────────────┤
│ THIS SEASON      │  The herd divides          — Vith, Hunt Master │
│ ☐ Herd divides   │  "The herd has split at the dry creek…"        │
│ ☑ What we carry  │  ○ Follow the big herd east                    │
│ ⚠ The great hunt │  ○ Keep to the old trail      [Give the order] │
│ STANDING ORDERS  │  ── talk about this with Vith ──               │
│ VENTURES         │  [say something…]                              │
│ [camp thumbnail] │                                                │
│ [Chronicle]      │                      [End the season]          │
└──────────────────┴───────────────────────────────────────────────┘
Phone: the agenda is the home screen; tap a matter to open it full screen
with its conversation underneath; back to the agenda.
```

- For: kills scrolling structurally (no endless feed; the agenda is the list of what needs you); feels like
  ruling, which is the vision ("the player only makes executive decisions"); each matter's conversation is
  scoped to that matter, which suits the season-end judge (#153) and ventures (#155).
- Against: loses the chat-room feel of the council; whole-council talk and history need their own homes
  (a Chronicle tab); least like today, so Mike's playtest muscle memory resets.

### The layout grows with the polity (Mike's idea, 2026-11-28; DECIDED, D-046)

Mike: "How about the layout shifts as the game's era and complexity grows?"

This is DESIGN.md 7.2 ("zoom out": fine-grained options disappear by scale) applied to the screen itself.
A, B and C stop being rivals and become stages:

| Stage | Era | What you rule through | Layout | What dominates |
|---|---|---|---|---|
| 1. The fire | Tribal band (now) | 2-4 people around one fire | **A**: camp scene + council beside it, per-advisor tabs | The camp picture |
| 2. The hall | Chiefdom / first settlement (M4) | 4-8 office holders | **A, denser**: settlement scene, agenda pinned, more tabs | Council and agenda |
| 3. The court | City-state / kingdom (M6) | a court of 8-15, factions | **B**: list of faces with mood/unread badges, conversation centre, scene/map as side panel | Conversation |
| 4. The desk | Empire / nation / planet | ministries and reports, few faces | **C**: agenda of dispatches, each with its own conversation; map as the backdrop | Agenda and map |

Why it fits:
- It is honest to the fiction: a band chief sees the camp; an emperor sees paper and faces, never the camp.
  The UI telling you "you are farther from the ground now" is part of the game's argument about delegation.
- Each stage only has to serve its own scale, so no single layout must handle 2 people and 200.
- Progressive disclosure for free: a new player learns the simple layout first.

The risks, and how to contain them:
- **Re-learning.** Keep the same building blocks in every stage: the status bar, the agenda, the
  conversation panel, `Tip`, End the season. Only their arrangement and emphasis change. Bottom tabs on
  phones keep the same slots; their contents change (Camp → Hall → Court → Desk).
- **Four layouts to build and test.** Build one shell with layout presets, not four UIs. Only stage 1 is
  needed now; the others are built when their era exists (M4, M6). E2E smoke runs per preset.
- **A player who liked the old layout.** See the open question below.
- **When it shifts.** At the era change only (an era change is already the player's decision, DESIGN 7.10,
  with a Triumph screen). Not by advisor count mid-era, so the screen never rearranges itself under you
  mid-season.
- **Diegesis.** The Triumph/era screen narrates the change ("The council outgrows the fire. They meet now in
  the hall…"), then the new layout appears with a one-time, skippable tour of what moved.
- **Going backwards.** A collapse to a smaller polity drops back to the smaller layout. Dramatic, and true.
- **Saves.** The preset is derived from the era in `GameState`, not stored separately, so loading a save
  always shows the right layout and the engine stays untouched.

Mike's answers (2026-11-28):
- **The hall is its own stage** (its own preset, not stage 1 with more on it).
- **Visuals accompany the text in every stage.** The court keeps a settlement picture; the desk keeps a
  map. No stage is text only.
- **Keeping an old arrangement: no override.** Every stage has a "look" control that opens the scene or map
  full screen (Mike chose this option, 2026-11-28).

### Recommendation (before Mike's idea)

**A now, built so it can grow into B.** A fixes both of Mike's pain points with small PRs that don't
fight #152 (which is editing `CouncilChat.tsx` and the dossier right now), keeps the camp art front and
centre for offline play, and its per-advisor tabs are the same component B's advisor list would use. Take
C's best idea into A regardless: the pinned agenda. If, after playing A with conversation on, the camp
picture feels like dead space, moving to B is mostly CSS and a list.

## Watching it grow, and the chief's own eyes (decided 2026-12-01)

Mike, 2026-12-01: control stays through orders and leadership, but the game must keep the Civ/SimCity
feel of watching the settlement (micro) and the polity (macro) grow; and the chief is not cloistered:
they have eyes, and later rulers have maps, statistics and news. Decision:
`docs/decisions/2026-12-01-eyes-and-growth.md`.

- **What is in sight is drawn from `observed`** (true, rough bands from the engine's `observe()`),
  not from `believed`. The status bar keeps `believed` numbers. The two may disagree on purpose.
- **Out of sight stays the map of reports.** The map marks what the chief has seen with their own
  eyes differently from what was reported.
- **Change is shown, not only stated.** When a season turns, the scene replays what changed (people
  and tents arriving or leaving, baskets filling or emptying, the band moving along the map) in a few
  seconds, skippable by tap, and off under `prefers-reduced-motion`.
- **Parties are visible.** Hunters, scouts and war parties are drawn leaving and coming home; the
  number who come home is seen, not reported.
- **Every stage keeps it.** Fire: the camp. Hall: the settlement with buildings under construction and
  fields at the edge. Court: the capital, with the realm on the map. Desk: the map, with borders and
  campaigns drawn from reports and instrument quality shown as confidence.

## Sequencing

1. Small fixes (filed): #156 abandon confirm, #157 tooltips, #158 sticky status bar on phones, #159 phone map.
2. Stage 1, the fire (filed 2026-11-28: #161 shell, #162 look, #163 agenda, #164 advisor tabs): app shell with stage presets and phone
   bottom tabs; the "look" control; agenda and folded history; advisor conversations as tabs beside the camp
   (replacing the dossier and audience modals). The council and conversation pieces wait for #152.
3. Stage 2, the hall (#400): `HallLayout` (`stageOf('chiefdom') === 'hall'`) places council seats on the
   left, the council/agenda central, and the settlement scene/map on the right; phones keep the
   `Hall` / `Council` / `Map` bottom-tab slots; `End the beat` replaces `End the season`; era-change
   narration (`EraNarration`) and a one-time skippable `HallTour` (persisted in `localStorage`)
   announce the shift.
4. Stages 3 and 4: with M6+.

## Sources

- Discord, "How Discord made Android in-app navigation easier": https://discord.com/blog/how-discord-made-android-in-app-navigation-easier
- Game Developer, "UI strategy game design dos and don'ts": https://www.gamedeveloper.com/design/ui-strategy-game-design-dos-and-don-ts
- Game Developer, "Deep dive: refreshing the Crusader Kings III tutorial mode through optimized UX": https://www.gamedeveloper.com/design/deep-dive-refreshing-the-crusader-kings-iii-tutorial-mode-through-optimized-ux
- PC Gamer, "Why I love Stellaris' slick interface": https://www.pcgamer.com/why-i-love-stellaris-slick-interface
- ScreensDesign, "Bottom sheet vs full screen mobile UX": https://screensdesign.com/articles/bottom-sheet-vs-full-screen-mobile-ux/
- Ocean View Games, "Mobile UI design for complex games" (2026): https://oceanviewgames.co.uk/blog/posts/mobile-ui-design-complex-games
- Game Developer, "Branching conversation systems and the working writer, part 2": https://www.gamedeveloper.com/design/branching-conversation-systems-and-the-working-writer-part-2-design-considerations
