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

## Leaving feedback in game

Press the quill button (top bar during play, bottom-left corner on other screens) or the backtick
key `` ` `` on a keyboard. Write what you noticed. The screen as it was is captured by default
(untick "Capture this screen" to leave it out); paste a picture or tap **Attach picture** for up
to three more. Send with the button or Cmd/Ctrl+Enter. The game does not move while the note is
open.

Each note also carries what a builder needs: the time (UTC and your local time), the build id
(shown on the title screen), the screen and open dialogs, the seed, season and status, the last
30 log entries, the last 50 page errors and warnings, this game's talk transcripts kept in the
browser, and the full autosave (hidden truth included, for builders only; never shown to the
player).

In the claude.ai playtest artifact notes go straight to its database. Publish it with
`capabilities: {sample: {}, db: {}, assets: {}}` (assets are kept only for editors of the
artifact, which Mike is).

Everywhere else (the PWA at macrocosm.pages.dev, offline, or the artifact when its database is not
reachable) the note is **kept on the device** (IndexedDB, pictures included) and survives reloads.
The toast then offers two ways to hand it over:

- **File on GitHub** opens a new issue on the Playtest feedback template with your words, the seed,
  season, build, local time and screen filled in. A link can't carry pictures, so the screenshot is
  copied to the clipboard where the browser allows it: paste it into the issue.
- **Download** saves one `.json` file with the whole note and its pictures inside. Share it with a
  Claude thread, or drop it in the project files.

The title screen shows **Notes kept on this device (N)** while any are waiting: file each on
GitHub, download them all as one file, or delete one. Opening the claude.ai artifact on the same
device uploads its kept notes to the database once and marks them sent (the PWA and the artifact
are different sites, so each only sees its own kept notes).

## Reading feedback (Claude threads and Mahler)

1. List notes: `ArtifactData` `list` on the playtest artifact, collection `feedback`. Doc ids are
   `{isoTime}-{seed}`; untriaged ones have `triaged: false`.
2. Read a note's pictures: each `images[]` entry has an asset `id` (`source`: `screen`, `pasted`
   or `attached`); fetch it with `Artifact` `read` and `path: <id>`. A save too big to inline sits
   in `saveAsset` the same way.
3. Reproduce: paste `save` into `localStorage['macrocosm.save.v3']`, or start a new game with
   `seed` and replay from `recentLog`.
4. File one issue per observation, quoting the note, then `update` the note with
   `{triaged: true, issue: <number>}`.
5. A downloaded `.json` file (`kind: "macrocosm-feedback"`) has the same fields per note, with
   `images[]` as `{source, dataUrl}`. GitHub issues from kept notes carry the `playtest` label.

## Feedback log

- 2026-11-28 (Mike): UI needs a deep pass: resource icons need tooltips; too much scrolling up to see
  important things; too much jumping between conversations and the main page. Audit and plan in
  docs/UI_PLAN.md; issues #156-#159.
- 2026-11-28 (Mike, LLM playtest artifact, seasons 3-5): "Improving but still feels repetitive
  structure and not truly wide open. I tried pushing for an out of the box solution and it didn't
  really work. All decisions seem independent and quickly resolved. Advisors are a bit long winded
  and stilted." Diagnosis from the talk logs (review: https://claude.ai/artifact/VjjVJXsHaausb4HdvYuYWu):
  - One root cause: open talk on top of a one-shot deck. Every spoken order is judged once at
    season end and closed; chronicle lines are passive (nothing acts on them); repeatable cards
    return word for word and ignore how they were settled (the sacred grove, seasons 1 and 5).
  - The failed plan: "everyone but Bukan scout a site". The 3-free-orders cap was used up (option
    extras and "stay at the fire" counted), Vaaron voiced the cap as "the council is full", and a
    successful scout only gave knowledge +2 because talk can't reach the engine's scouting. Fix: #166.
  - Verbosity: Mike ~15 words a turn, advisors 54-69 words a speech, often 3 at once; catchphrases
    in 60-100% of lines. Fix: #165.
  - Proposed main bet, waiting for Mike: open threads with clocks (lasting objects that advance each
    season and return as model-written matters), hybrid with the deck as backbone and offline game.
  - 2026-11-29 (Mike): advisor example lines (#165) may be borrowed from any media, fictional and
    historical; how that squares with keeping text original is in docs/WRITING.md "Spoken lines".
  - 2026-11-29 (Mike's answers to the six directions): length varies by advisor and moment, not
    matched to the chief (#165); drop the hard order cap, the limit is time and attention (#166);
    build open threads iteratively (#170); situations composed from combinations of factors, not a
    deck of single scenarios (#171); mid-season interruptions yes (#172); hybrid model-written
    matters after threads. Open-thread limit starts at 3 and grows with advisors and societal
    complexity. Ignored threads should cost. Mike plays online only. Still open: whether talks move
    to one long-running conversation with heavy compression and a memory graph the model can query.
  - 2026-11-29: Mike approved long-running advisor memory (#173): the current season word for word,
    past seasons compressed into per-advisor summaries, and a memory graph behind a `recall` tool.

## Publishing the playtest artifact

The artifact is the single-file build, published as a private claude.ai artifact ("Macrocosm Audiences").
Publishing cuts the HTML as text, so the build keeps tag-like text (`<body`, `</head`, `<!DOCTYPE`...)
out of inline JS (`scripts/single-file-safety.ts`; `tests/single-build.test.ts` checks it).

1. `npm run build:single` (writes `dist-single/index.html`).
2. Keep everything from `<link rel="icon"` to the last `</style>` before the final `</head>`.
3. Add `<div id="root"></div>` after it, and set the title to "Macrocosm Audiences".
4. Republish to the same artifact URL.
5. Read it back and load it once to confirm the title screen renders.
