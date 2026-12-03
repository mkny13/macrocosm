# Macrocosm

A single-player grand strategy game where the player only makes executive decisions.
You rule through advisors who may misunderstand, fail, scheme, or lie. Web app / PWA for Mac and Android.

Owner: Mike. He directs and plays; he does not review code. Report outcomes in plain language.
Read first: [docs/VISION.md](docs/VISION.md) (why), [docs/DESIGN.md](docs/DESIGN.md) (rules),
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (code map), [docs/ROADMAP.md](docs/ROADMAP.md) (what's next),
[docs/DECISIONS.md](docs/DECISIONS.md) and `docs/decisions/` (why things are the way they are; new decisions are one dated file each in the folder), [docs/WRITING.md](docs/WRITING.md) (content voice; tone is dramatic), [docs/UI_PLAN.md](docs/UI_PLAN.md) (UI audit and layout plan; read before touching src/ui),
[docs/agents/BEST_PRACTICES.md](docs/agents/BEST_PRACTICES.md) (how agents work here), [REVIEW.md](REVIEW.md) (what reviewers check).

## Commands

```bash
npm ci                 # install (Node 22+)
npm run dev            # play locally at http://localhost:5173
npm run verify         # THE check: typecheck, lint, tests, both builds, e2e smoke. CI runs exactly this.
npm run verify:fast    # typecheck + lint + unit/property/balance tests (no build, no browser)
npm run simulate -- 500 sensible   # balance report from bot playthroughs
npm run quality        # ratchet: fails if suppressions, duplication or complexity change vs scripts/quality-baseline.json
npm run build:single   # dist-single/index.html: one-file build for playtest sharing
```

No browser installed? `SKIP_E2E=1 npm run verify`, or set `PW_CHROMIUM_PATH` to a Chromium binary.

## Rules that matter

- **The engine is pure and deterministic.** `src/engine`, `src/content`, `src/sim` never use
  `Math.random`, `Date`, DOM, React, `fetch`, or storage. Randomness only via `Rng` (state lives in
  `GameState.rng`). Integers only. `tests/purity.test.ts` enforces this; don't weaken it.
- **All state changes go through `reduce(state, action)`.** It returns a new state; invalid actions
  return the input unchanged. UI never mutates state.
- **Content is data.** New briefings go in `src/content/*.ts`, validated by zod in
  `src/content/schema.ts`. Prefer adding data over adding `if` branches to the engine.
- **The player sees `believed`, `perceived` and `observed`, never `resources` truth or `traits`.** Hiding truth
  is the game. `observed` is the chief's own rough sight, computed only by the engine's `observe()`
  (bands, never exact numbers). Exact truth appears only on the game-over screen, the winter census and inspections.
- **Balance bands are a contract.** `tests/engine/simulation.test.ts` asserts bot win/coup rates. If a
  change moves them, either fix the change or update the band and log why in a dated file in `docs/decisions/`.
- **Never edit an existing test to make it pass** without saying why in the PR body. CI blocks it without an explanation.
- **Future LLM advisors phrase, they never decide.** See DESIGN.md "Natural language".
- Architecture-level choices get a dated file in `docs/decisions/` before the code.

## Workflow

Work comes from GitHub issues (Mahler drives them; see [docs/agents/MAHLER_SETUP.md](docs/agents/MAHLER_SETUP.md)).
One issue, one branch, one PR. Run `npm run verify` before you say done. Update ROADMAP.md when a
milestone item lands. Escalate only product taste, money, credentials, data policy, or irreversible steps.

## Finishing a task
When you finish a build or any multi-step task, end your final message with a "Manual steps for the owner" section: a numbered list of anything Mike still has to do (commit, push, deploy, decide, test), or "None".
