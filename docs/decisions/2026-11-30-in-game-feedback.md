# In-game feedback notes live in the UI and the artifact database (issue #115; the "D-044" the plan named, that number is taken)

**Decision:**
1. Feedback is a UI-only feature (`src/ui/feedback/`, `FeedbackButton`, `FeedbackSheet`). It never dispatches and never changes `GameState`; the engine and its purity test are untouched. It reads the autosave from localStorage rather than being wired into `useGame`.
2. Notes go to the artifact's `db`, collection `feedback`, one document per note with id `{isoTime}-{seed}`. Pictures go to the artifact's `assets`, and the note stores their ids and urls. The playtest artifact must declare `db` and `assets` as well as `sample`.
3. Each note carries the full autosave inline when under 150 KB (db documents cap at 256 KiB); above that it is uploaded as a JSON asset (`saveAsset`), or dropped with `saveOmitted: true` when there is no asset store.
4. The plan's `talkIds` (pointers into a `talks` db collection) became `talks`: this seed's talk transcripts that `Audience` keeps in localStorage (last 20 lines per scope). The `talks` db logging the issue assumed from PR #57 never landed on main.
5. A build id (`__BUILD__`: git short SHA and build time) is defined at build time and shown on the title screen.
6. On game screens the button sits in the top bar (next to Look); on title, triumph and game-over screens, and while the top bar is inert under the season summary, a small corner button shows instead. Backtick opens it from anywhere except while typing in a field.
7. No database (the PWA): the sheet says so and keeps the text. A local fallback is a follow-up issue.

**Why:** Mike, 2026-11-28: "an always available quick mechanism for in-game feedback, preferably with a way to paste a screenshot and capture the timestamp". Builders need the moment, not a retelling.

**Alternatives:** A fixed corner button on every screen (rejected after screenshots: it covered the phone's Camp tab and a map caption); storing notes in GameState (rejected: not game truth); filing GitHub issues straight from the game (needs a token in the page).

**By:** Mike (issue), Claude.
