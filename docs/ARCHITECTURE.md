# Architecture

```
src/
  engine/     Pure, deterministic rules. No IO, no React, no Math.random, integers only.
    types.ts      GameState, Character, Action, Resolution …
    rng.ts        Rng: pure-rand xoroshiro128plus with serializable state
    characters.ts advisor generation, rivals, competence by office
    resolve.ts    the delegation pipeline (interpret → agenda → execute → report)
    game.ts       newGame, reduce(state, action), the season loop, census, court, win/loss, hashState
    text.ts       deterministic report templates
    index.ts      public API for UI and tools
  content/    Data. zod schemas (schema.ts) + era content (tribal.ts). Validated at load and in tests.
  sim/        Bots that play the game (tests, balance). Same purity rules as engine.
  ui/         React 19 views + store.ts (useGame: state, dispatch, autosave to localStorage)
  llm/        (empty) future natural-language layer. Must not be imported by engine/content/sim.
tests/
  engine/     unit, property (fast-check), determinism/replay, balance bands
  purity.test.ts  forbids impure APIs in engine/content/sim
  e2e/        Playwright smoke on desktop Chrome and a Pixel 7 profile
scripts/      verify.sh (the one gate), simulate.ts (balance report), check-test-edits.sh
```

## Data flow

```
UI event ──► Action ──► reduce(state, action) ──► new GameState ──► React render
                              │
                              └─ Rng.fromState(state.rng) … rng.state() written back
```

`reduce` deep-clones its input (`structuredClone`), so the previous state is untouched. That makes
undo, replays and saves trivial: a save is `JSON.stringify(state)`, a replay is `seed + actions[]`,
and `hashState` checks that two runs agree.

## Rules for the engine

Adapted from OpenFrontIO's deterministic core and similar projects (docs/RESEARCH.md):

1. No `Math.random`, `Date`, `performance.now`. Use `Rng` from state.
2. Integers only; `clamp` rounds. No float accumulation in state.
3. Never iterate an unordered collection in a way that affects outcomes; characters are an ordered array.
4. Player intents are validated; invalid ones are no-ops, not crashes.
5. Engine code reads `traits`/`resources` (truth); UI code reads `perceived`/`believed`. The game-over
   screen is the only UI allowed to show truth.

## Why these libraries

| Need               | Choice                      | Why                                                                                           |
| ------------------ | --------------------------- | --------------------------------------------------------------------------------------------- |
| Build / dev        | Vite 8                      | fast, standard, first-class TS                                                                |
| UI                 | React 19                    | largest ecosystem, agents know it well, fine for document-style UI                            |
| PWA                | vite-plugin-pwa 2 (Workbox) | zero-config manifest + offline service worker; installable on Android and macOS Chrome/Safari |
| One-file build     | vite-plugin-singlefile      | share a playtest as one HTML file                                                             |
| RNG                | pure-rand 8                 | seedable, serializable state (`getState` / `xoroshiro128plusFromState`), unbiased ranges      |
| Content validation | zod 4                       | schemas double as TS types                                                                    |
| Tests              | Vitest 5 + fast-check 4     | fast, Vite-native; property tests for invariants                                              |
| E2E                | Playwright                  | same tool locally and in CI, mobile device profiles                                           |
| Lint/format        | Biome 2                     | one fast tool instead of ESLint + Prettier                                                    |

Narrative content uses our own small storylet format (briefings with conditions and weights, the
"quality-based narrative" pattern) rather than Ink, because outcomes must come from the simulation.
Ink (inkjs) remains a candidate for long scripted conversations later.

## Hosting (open question, see ROADMAP)

The repo is private, so free GitHub Pages is unavailable. Options: Cloudflare Pages / Netlify free
tier (private repo OK), or the single-file build shared as a private claude.ai artifact (current
playtest route). Any static host works; there is no server.
