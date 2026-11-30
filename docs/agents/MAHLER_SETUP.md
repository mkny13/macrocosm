# Running Macrocosm with Mahler

Mahler (github.com/mkny13/mahler) works this repo's GitHub-issue backlog: it sorts issues, runs a
coding agent in an isolated worktree, then opens, verifies and merges the PR. This repo declares its
contract in [`.mahler/project.toml`](../../.mahler/project.toml).

## One-time setup on the Mac mini (Mike)

1. Clone the repo where Mahler can reach it, and install dependencies once (done 2026-11-26):

   ```bash
   git clone https://github.com/mkny13/macrocosm /Volumes/ExtSSD160/scripts/macrocosm
   cd /Volumes/ExtSSD160/scripts/macrocosm && npm ci && npx playwright install chromium
   ```

2. Add this block to `~/.mahler/config.toml` (this is the block in use):

   ```toml
   [projects.macrocosm]
   enabled = true
   routing_mode = "measured"
   repo = "mkny13/macrocosm"
   path = "/Volumes/ExtSSD160/scripts/macrocosm"
   max_parallel = 1                # keep 1 until #132 & #133 merge; see docs/ARCHITECTURE.md "Concurrency & max_parallel"
   worktree_root = "/Volumes/ExtSSD160/.mahler-worktrees"
   setup = "npm ci --prefer-offline"
   verify = "npm run verify"
   review_context = "Single-player browser game. Engine in src/engine must stay pure and deterministic; see CLAUDE.md."
   ```

3. Create labels and check a dry run:

   ```bash
   mahler labels macrocosm
   mahler tick --dry-run
   mahler status
   ```

4. Optional, for interactive Claude Code sessions in this repo: `mahler hooks macrocosm`.

## Adding work

- From the phone console or `mahler add macrocosm "title" --body "..." --label type:feature`.
- Plain-language issues are fine: Mahler's sort step rewrites them into a plan with "Done when"
  checks and asks Mike only about product taste, money, credentials, data policy or irreversible steps.
- Playtest feedback: use the "Playtest feedback" issue template; one issue per observation is best.

## What agents must do here (summary; CLAUDE.md is authoritative)

- `npm run verify` must pass before STATUS: DONE.
- Engine purity and balance-band tests are contracts. Changing an existing test needs a reason in
  the final summary (CI flags test edits).
- Record architecture choices in a dated file in `docs/decisions/`; tick finished items in docs/ROADMAP.md.
