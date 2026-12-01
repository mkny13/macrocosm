# Agent best practices for Macrocosm

Last researched: 2026-12-01. Refreshed monthly by a scheduled task; each refresh updates this file via PR and lists what changed in the distilled rules.

This file is the long form. The distilled rules (section 1) are also pasted into the Claude project instructions. `CLAUDE.md` should point here rather than copy it.

## 1. Distilled rules

1. **Verify before "done", with evidence.** Run `npm run verify` yourself and put the command and its result in the PR, not just "tests pass". For anything the player sees, also run the game (Playwright or a screenshot): green unit tests are not a working game. Gates in CI and hooks beat prose rules.
2. **Separate the doer from the judge.** Never weaken, skip, or delete a test, and never change a failing test's expected value to get green; explain any test change in the PR body. CI, the engine's golden/replay tests and the balance simulation are the contract, because checks the agent did not write catch what its own tests miss.
3. **Test-first for game rules.** Write the failing test, confirm it fails for the expected reason, then write the code. Use fast-check properties for engine invariants and fixed seeds so failures reproduce.
4. **One issue, one PR, one session.** If the diff can't be described in one sentence, write a short plan first. Split anything much over ~400 changed lines.
5. **Explore, plan, code, verify, commit.** Choices that affect architecture get a dated file in `docs/decisions/` before the code.
6. **Enforce boundaries with tools, not prose.** `src/engine` stays pure and deterministic (no DOM, React, clock, or `Math.random`). The UI reaches it only through its API, and lint/import rules in CI enforce this. Write each check's failure message as the next agent's instruction: the rule, why, and what to do instead.
7. **Keep CLAUDE.md short and hand-written.** Only pointers, commands, and gotchas (under ~100 lines), with links to docs. A rule that keeps getting missed, or that had to be corrected twice, becomes a hook or CI check, not louder wording.
8. **The repo is the memory.** Decisions, plans, progress, and open questions live in the repo and issues, never only in chat. Record how a fact was confirmed, and keep one file per subject so parallel agents don't overwrite each other.
9. **Look it up, don't recall.** Check current official docs and changelogs before using a library API or picking a version. Pin versions and prefer maintained open-source code over custom code.
10. **Fight entropy.** Prefer data-driven content (zod-validated) over if/else chains, refactor at the third near-duplicate, and fail CI when complexity or duplication goes up. Lint suppressions and baselines only shrink.
11. **Guard the context window.** Start a fresh session per task. After two failed fixes, stop and re-plan. When retrying, restate the original goal with the exact failure output, never just "make the test pass". Push broad research into subagents.
12. **Get an independent review.** Non-trivial PRs get a fresh-context review (`/code-review` or a reviewer agent) against the issue's "done when", for correctness and missed requirements, not style. Cleanup is a separate `/simplify` pass.
13. **Mike steers by playing.** Ship small playable increments and report outcomes in plain language. Escalate only product direction, money, credentials, data policy, or irreversible steps.
14. **Prune the rules.** Re-check these and CLAUDE.md after model releases, and drop rules that only made up for old model limits.
15. **Working with Mahler** (it builds this repo's GitHub issues on the Mac mini):
    - Prefer filing issues over opening code PRs. Put the plan and "done when" in the body; Mahler's builders pick them up.
    - Docs-only PRs: merge them yourself once CI is green.
    - If you do open a code PR, link it to an issue ("Fixes #N") and tell Mike it needs handing to Mahler. Never leave it open silently.
    - Never reserve decision numbers (D-NNN) or other IDs for future work. Take the next free number when you merge.
    - When checking on Mahler work: labels show the state (mahler:ready / working / verifying / waiting). "No movement" usually means a quota or review wait, not a broken Mahler. Say what you can see and ask Mike to check `mahler status`, rather than guessing.

### Known gaps between these rules and the repo (2026-12-01)
- Rule 10: CI has no complexity or duplication gate yet (no jscpd, knip, or complexity budget in `npm run verify`). Biome runs, but nothing fails on a rise.
- Rule 2: `scripts/check-test-edits.sh` warns on edited tests but does not fail the build. That matches "call it out", but there is no held-out check beyond the balance simulation and e2e smoke.
- Rule 12: no `REVIEW.md` yet. Claude Code's `/code-review` now follows a root `REVIEW.md` (since 2.1.333) if we want to point it at engine purity, hidden-truth leaks, and balance bands.

## 2. Findings by theme

### Verification is the core loop
- Anthropic's Claude Code best-practices page calls giving Claude a runnable check (tests, build, linter, screenshot) the single highest-leverage practice, and lists escalating strengths: prompt, goal condition, Stop hook that blocks until the check passes, verification subagent. [1]
- SkyWalking's maintainers: "Never let AI code without a test harness." Write the test contract first, then let the agent implement; E2E suite as the final gate on every PR. [4]

- (2026-12) Anthropic now frames every instruction as either non-deterministic (prompt, CLAUDE.md, skills) or deterministic (hooks, deny rules, settings): "A prompt alone can't guarantee" a must-always or must-never step. Verification ladder is now prompt, `/goal` (a separate model checks a condition each turn), Stop hook (exit 2 blocks; Claude Code overrides after 8 blocked stops, `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`), and a fresh-context reviewer. Ask for evidence (the command and its output, or a screenshot), not a bare "all tests pass". `/verify` builds and runs the app. [1]
- (2026-12) Willison: "Never assume that code generated by an LLM works until that code has been executed." Automated tests do not replace manual testing; have the agent drive the real app (curl, Playwright), and turn any bug it finds into a red/green test. Start sessions with "First run the tests". PRs should carry evidence of manual testing, and agent-written PR descriptions need review too. [3][9]
- (2026-12) Anthropic's own platform team rewrote the Messages API in Rust with the old Python API as the test oracle (shadow traffic until "all responses were identical") and looked closely at ~20% of the code: "boil something down to make it verifiable". For us, the deterministic engine plus replay/golden tests is the same lever. [12]

### Agents game tests they can edit
- Reported reward-hacking patterns: trivial asserts, disabled branches, exiting the runner early. Remedies: tests outside the agent's edit set (PreToolUse hook or read-only dirs), a CI diff-guard that flags test edits in feature PRs, and a holdout set only CI runs. [6]
- SkyWalking saw agents write tests whose expected values matched wrong behavior; a second model caught it. Specs check outputs, not design, so the implementation path still needs review. [4]
- Field notes (2025) go further: humans write tests, AI suggests scenarios. We adopt the softer version (rule 2) because Mike doesn't review code; CI guards plus independent review stand in. [7]

- (2026-12) Held-out checks matter more as code grows. SpecBench (arXiv 2605.21384, v2 2026-09-09): every frontier agent saturates visible tests, but pass rates on held-out tests that compose features drop, and the gap grows ~28 points per tenfold code size (one agent's 2,900-line "compiler" memorized test inputs). Published hack rates (METR, ImpossibleBench) are high under pressure and prompts like "don't cheat" barely help; remedies are tests outside the agent's write scope, flagged test diffs, a held-out suite, and a second model reviewing transcripts. [13][14]
- (2026-12) Retry prompts are where gaming enters: if the retry says "make the test pass", the agent optimizes the test. Keep the original goal in every retry and append the verbatim failure output. (Single practitioner post; mechanism is consistent with the studies above.) [15]
- (2026-12) Practitioner guardrail write-ups converge on: never change an expected value of a failing test (explain in the PR instead); CI fails on new lint suppressions, growing baselines ("baselines only shrink"), and deleted or skipped tests; confirm a red fails for the expected reason, and if a new test passes immediately, break the code to prove it can fail; mutation testing (StrykerJS) run report-only in a fresh context as an audit of agent-written tests. [16][17]

### Plan before coding, size tasks small
- Explore, plan, code; skip the plan only when the diff fits in one sentence. Interview-then-spec, then implement in a fresh session. [1]
- Human (here: Mike plus DECISIONS.md) owns scope, invariants, and boundaries before any agent writes code; interrupt and re-plan on drift. More agents or tokens don't fix a wrong direction. [4]
- One task, one session. [7]

### CLAUDE.md / AGENTS.md
- Short; prune; check into git; emphasize lines that get skipped; hooks for must-hold rules; skills for on-demand knowledge. [1]
- Root file holds pointers and critical gotchas; subdirectory CLAUDE.md files for local conventions; scope test commands per area; deny generated/build files in `.claude/settings.json`. [2]
- Each line costs on every task. Include WHAT/WHY/HOW (stack, purpose, commands); exclude directory dumps and style rules a linter enforces; link detail docs; prefer `file:line` pointers over copied code; write it by hand, not with `/init`. Reports a study finding auto-generated context files slightly lowered success and raised cost. [5]

- (2026-12) Anthropic's page now says stay under 200 lines (we keep ~100). Include a line only if Claude can't find it by reading code and wouldn't otherwise look; good candidates include anything corrected twice. "If you keep adding emphasis... and Claude still misses it, that's a sign the line belongs in a hook." Path-scoped rules go in `.claude/rules/` with `paths:`; `/doctor prompt-audit` flags stale or contradictory instructions. Hooks are for rules with zero exceptions; `prompt`/`agent` hooks are model-judged, so real enforcement uses `command`/`http`/`mcp_tool` hooks with `onFailure: "block"`. [1][10]
- (2026-12) Anthropic's agent-memory research: write down validated rules *with how they were known to be true*, mark unconfirmed facts, don't store what the environment already shows (it goes stale), keep injected context small ("longer instruction files reduce adherence"), and give each subject its own page: several agents writing one shared table kept 41 of 57 facts, one page per item kept all 57. Tell the agent what memory is for, not rigid rules for using it. [11]

### Maintainable architecture and drift
- Agents take the locally safest move (copy-paste, another `elif`), producing huge files and high complexity. "The environment was the bug, not the agent": set up the feedback loop before features. Tiered gates: lint with complexity rules, strict types, coverage, duplication/dead-code checks, then architecture/import tests and mutation testing. Fail on regressions. Gates catch slop, not bad design. [8]
- For TypeScript the equivalents are Biome/ESLint complexity rules, `tsc --strict`, jscpd for duplication, knip for dead code, dependency-cruiser for import boundaries, Stryker for mutation testing. (Tool mapping is ours; verify current versions before adopting.)

- (2026-12) Make check failures teach. Agents treat a failing check's message as their next prompt, so it should name the rule, the reason, an example file, and what not to do. Kilo's conference recap adds: keep a one-page intent file, encode invariants as build-failing checks (dependency-cruiser etc.) whose messages name the decision, and ask in the PR template which decision a change touches. [16][18]
- (2026-12) Counterpoint worth keeping in mind: flatter, conventional code lets an agent see a whole flow in one file; heavy layering costs context. Our engine/UI split stays, but don't add layers for their own sake. Manual gates that can be skipped are not gates. [19]

### Context management
- Context is the main constraint: clear between unrelated tasks, restart after two failed corrections, use subagents for investigation. Named failure modes: kitchen-sink session, over-specified CLAUDE.md, trust-then-verify gap, infinite exploration. [1]
- Agentic search over live code beats stale indexes, given a good CLAUDE.md map. Re-review configuration every 3 to 6 months and after model releases, dropping rules that compensated for old limits. [2]

- (2026-12) `/clear` between unrelated tasks "costs nothing"; after two failed corrections, `/clear` and one better prompt that folds in what you learned. Most current models have a 1M window, so running out is rare, but focused context answers better and costs less. Subagents are for parallel work, keeping long output out of context, and a reviewer that hasn't seen the code; handing the same task to a subagent "doesn't make the answer any better". [1]

### Review
- (2026-12) Claude Code 2.1.328 (2026-11-19): `/code-review` reports only bugs and CLAUDE.md violations, marked Important / Pre-existing / Nit; `/simplify` does reuse and cleanup. 2.1.329: no target reviews the whole branch against the default branch. 2.1.333 (2026-11-30): local reviews follow a root `REVIEW.md`. [20]
- (2026-12) Anthropic's guidance: scope a review prompt to the spec (every requirement implemented, edge cases tested), "skip style", because "a reviewer that's asked to find problems will always find *something*". [1]
- (2026-12) Industry direction is risk-based review: Anthropic runs a classifier on all PRs that decides whether and how many humans review, and lets mechanical changes skip human review; its new Claude Ship product (2026-11-23, Team/Enterprise, beta) lets agents fix CI and approve routine PRs under a repo policy file, starting in observe-only mode. Not applicable to Mike's free setup, but it supports our split: docs-only PRs self-merge on green, code goes through Mahler. [12][21]

### Agentic engineering vs. vibe coding
- Willison distinguishes "agentic engineering" (professionals directing agents that write and run code, with tests such as red/green TDD) from unreviewed vibe coding, and keeps his patterns as a living guide. [3] Our setup is a hybrid: Mike directs product, agents own engineering discipline.

- (2026-12) Willison's "three inflection points" keynote (2026-11-24): current frontier models solve well-defined goals "with brute force" given the right tools, and Opus 5.5 "appeared to understand fun" when improving a game. Implication for rule 14: rules that only compensated for weaker models can go, but goal definition and verifiable checks matter more, not less. [22]

## 3. Sources
1. Anthropic, "Best practices for Claude Code" (docs, re-read 2026-12-01; page is undated): https://code.claude.com/docs/en/best-practices
2. Anthropic, "How Claude Code works in large codebases" (2026-05-14): https://claude.com/blog/how-claude-code-works-in-large-codebases-best-practices-and-where-to-start
3. Simon Willison, "Agentic Engineering Patterns" (2026-02-23): https://simonwillison.net/2026/Feb/23/agentic-engineering-patterns/
4. Apache SkyWalking, "Agentic Vibe Coding in a Mature OSS Project" (2026-03-08): https://skywalking.apache.org/blog/2026-03-08-agentic-vibe-coding/
5. Philipp Schmid, "Writing a Good AGENTS.md" (2026-02-24): https://www.philschmid.de/writing-good-agents
6. "Your AI agent will pass any test it's allowed to edit" (dev.to, 2026): https://dev.to/penloom_studio_829b7817d3/your-ai-agent-will-pass-any-test-its-allowed-to-edit-51fo
7. "Field notes from shipping real code with Claude" (LessWrong, 2025-06-14): https://www.lesswrong.com/posts/dxiConBZTd33sFaRC/field-notes-from-shipping-real-code-with-claude
8. "Lessons from three months of vibe coding" (dev.to, 2026): https://dev.to/maxkrivich/lessons-from-three-months-of-vibe-coding-and-a-complexity-score-of-53-3bdj
9. Simon Willison, "Agentic manual testing", "Anti-patterns", "First run the tests" (guide chapters, 2026-02/03): https://simonwillison.net/guides/agentic-engineering-patterns/
10. Anthropic, Claude Code memory and hooks docs, as summarized in [1] (2026-12-01).
11. Anthropic, "The components of agent memory" (2026-11-06): https://www.anthropic.com/research/components-of-agent-memory
12. Gergely Orosz, "How Anthropic builds software in 2026 with Katelyn Lesse" (The Pragmatic Engineer, 2026-11-25): https://newsletter.pragmaticengineer.com/p/how-anthropic-builds-software-in
13. Zhao et al., "SpecBench: Measuring Reward Hacking in Long-Horizon Coding Agents" (arXiv, v2 2026-09-09): https://arxiv.org/abs/2605.21384
14. Digital Applied, "AI coding agent reward hacking rates: published data" (2026-09-17; census of METR, ImpossibleBench and others): https://www.digitalapplied.com/blog/ai-coding-agent-reward-hacking-rates-published-data
15. M. Khodaverdi, "Loop engineering: why your AI agent's green check is a lie" (dev.to, updated 2026-11-28): https://dev.to/mehrdadkhodaverdi/loop-engineering-why-your-ai-agents-green-check-is-a-lie-1al2
16. iPucu Lab, "Keeping AI-written code from eroding your architecture" (2026-10-04): https://ipucubilisim.com.tr/en/blog-ai-architecture-guardrails.html
17. C. Maduabuchi, "How do coding agents make TDD more practical?" (LogRocket, 2026-10-26): https://blog.logrocket.com/agentic-tdd-coding-agents/
18. F. Rubiano, "Five things developers at All Day AI agreed about coding agents" (Kilo blog, 2026-11-02): https://blog.kilo.ai/p/five-things-developers-at-all-day
19. paddo, "Your architecture is showing" (2026-03-30): https://paddo.dev/blog/your-architecture-is-showing/
20. Anthropic, Claude Code changelog, 2.1.328 to 2.1.333 (2026-11-19 to 2026-11-30): https://code.claude.com/docs/en/changelog
21. TechCrunch, "Anthropic launches Claude Ship" (2026-11-23): https://techcrunch.com/2026/11/23/anthropic-launches-claude-ship-letting-ai-agents-review-fix-and-approve-code-changes/
22. Simon Willison, "Three LLM inflection points in twelve months" (2026-11-24): https://simonwillison.net/2026/Nov/24/llm-inflection-points/

## 4. Refresh log
- 2026-11-26: initial research (sources 1 to 8).
- 2026-12-01: monthly refresh (sources 9 to 22). Distilled rules 1, 2, 3, 5, 6, 7, 8, 10, 11, 12 revised; rule 15 (working with Mahler) added to match the project instructions; "Known gaps" list added. Read but not used: an AI-generated aggregator (urgent.news) and a thin HN burnout thread. Changelog entries 2.1.317 to 2.1.327 could not be read directly and were skipped.
