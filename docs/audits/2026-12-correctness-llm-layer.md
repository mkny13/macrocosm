# Correctness Scan 4/4: LLM Advisor Layer (#430)

Part of #405. Audited all 9 files in `src/llm/` against `docs/ARCHITECTURE.md` and `docs/DESIGN.md` ("Natural language"), checked against open issues in `mkny13/macrocosm` (none duplicated existing open issues), and proved 7 confirmed defects with `it.fails` tests in `tests/llm/correctness-scan-llm.test.ts`.

## Scope File Verdicts

| File | Verdict | Note |
|---|---|---|
| `src/llm/audience.ts` | defect #472, #475 | `linesOf` misses `[[clan:...]]` markers; `buildTurns` with `keep = 0` returns full history via `slice(-0)`. |
| `src/llm/composeMatter.ts` | defect #473 | `parseReply` uses `lastIndexOf(']')`, failing on trailing `[...]` prose after the JSON array. |
| `src/llm/foreignPersona.ts` | clean | Builds clan chief persona from words/feelings only, with no hidden numbers or traits. |
| `src/llm/judge.ts` | defect #469, #470 | `parseJudgement` does not deduplicate `order_id`; `parleyEffects` drops clan memory when `clan.id` is `null`. |
| `src/llm/persona.ts` | clean | Deterministic FNV-1a hash selection with distinct council indices and safe bounds. |
| `src/llm/provider.ts` | clean | Pure types, `noModel` fallback, and static tool/prompt constants. |
| `src/llm/sample.ts` | clean | Safe `window.claude` detection, cached runtime lookup, and `sampleErrorText` fallback. |
| `src/llm/talkMemory.ts` | defect #471 | `seasonTalks` leaks `you` lines without `to` from one private transcript into other advisors' talks. |
| `src/llm/threadMatter.ts` | defect #474 | `jsonArray` uses `lastIndexOf(']')`, failing on trailing `[...]` prose after the JSON array. |

## Confirmed Defects

### 1. `parseJudgement` does not deduplicate duplicate `order_id` entries (#469)
- **Location:** `src/llm/judge.ts:279-322`
- **Repro:** Pass two objects with the same `order_id` in the raw array to `parseJudgement(raw, orders, state)`.
- **Expected:** At most one `JudgedAction` per `order_id` (matching `parseThreadActions`, `parseThreadText`, `parseIgnored`, and `composeMatters`).
- **Actual:** Emits two `JudgedAction`s for the same order, causing `App.tsx` to dispatch both and apply effects, reports, or venture progress twice.
- **Issue:** https://github.com/mkny13/macrocosm/issues/469
- **Test:** `parseJudgement emits at most one JudgedAction per order_id when the model duplicates an order_id (#469)`

### 2. `parleyEffects` drops clan memory when `clan.id` is `null` (#470)
- **Location:** `src/llm/judge.ts:263`
- **Repro:** Call `parseJudgement` with a parley order and `clan: { id: null, kind: 'gift', weight: 5 }`.
- **Expected:** `clan.id: null` is treated as omitted (defaulting to the parley's `clanId`), recording `{ kind: 'gift', weight: 5 }`.
- **Actual:** `c.id === undefined` is `false` for `null`, so `about` becomes `"null"`, `about === clanId` fails, and the clan memory is silently dropped.
- **Issue:** https://github.com/mkny13/macrocosm/issues/470
- **Test:** `parleyEffects treats clan.id: null as omitted and records the parley clan memory (#470)`

### 3. `seasonTalks` leaks private `you` lines without `to` across transcripts (#471)
- **Location:** `src/llm/talkMemory.ts:40-53`
- **Repro:** Pass two private transcripts (each with `you` lines omitting `to`, as noted in the comment `// A transcript for one advisor alone has no 'to'`) for different advisors to `seasonTalks([aloneA, aloneB], turn)`.
- **Expected:** Advisor A's talk only contains `you` lines from `aloneA` (plus council `you` lines addressed to A or everyone), never `you` lines from `aloneB`.
- **Actual:** Because `!l.to?.length` is true for `you` lines in `aloneB` too, `seasonTalks` includes the chief's private words to B in A's talk (and vice versa).
- **Issue:** https://github.com/mkny13/macrocosm/issues/471
- **Test:** `seasonTalks does not leak private you lines without 'to' from one transcript into another advisor talk (#471)`

### 4. `linesOf` fails to split at `[[clan:...]]` parley markers (#472)
- **Location:** `src/llm/audience.ts:96`
- **Repro:** Call `linesOf([{ role: 'assistant', content: '[[c1]] Welcome to our fire.\n[[clan:ash]] We bring no gifts.' }], 'c1')`.
- **Expected:** `['Welcome to our fire.']` (stopping at `[[clan:ash]]`, matching `splitSpeech` at `src/llm/audience.ts:463`).
- **Actual:** `linesOf` uses `/\[\[\s*([A-Za-z0-9_-]+)\s*\]\]/g` (missing `:`), so it does not match `[[clan:ash]]` and attributes the clan chief's speech to `c1`, polluting `avoidList` and `habitAllowed`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/472
- **Test:** `linesOf stops an advisor speech at a [[clan:...]] parley marker (#472)`

### 5. `composeMatter` `parseReply` fails when trailing `[brackets]` appear after the JSON array (#473)
- **Location:** `src/llm/composeMatter.ts:125-128`
- **Repro:** `composeMatters` receives model output `[{...}] [note: short]` (any `[...]` bracketed text after the JSON array).
- **Expected:** Extracts and parses the JSON array, returning the `setMatterText` action(s).
- **Actual:** `lastIndexOf(']')` includes the trailing `[note: short]`, `JSON.parse` throws `SyntaxError`, and `composeMatters` catches it and returns `[]`, discarding all valid composed matters.
- **Issue:** https://github.com/mkny13/macrocosm/issues/473
- **Test:** `composeMatters parses a valid JSON array even when trailing [brackets] appear in prose (#473)`

### 6. `threadMatter` `jsonArray` fails when trailing `[brackets]` appear after the JSON array (#474)
- **Location:** `src/llm/threadMatter.ts:102-106`
- **Repro:** `parseThreadText` or `parseIgnored` receives model output `[{...}] [1]` (any `[...]` bracketed text after the JSON array).
- **Expected:** Extracts and parses the JSON array, returning the `setThreadText` / `endThread` action(s).
- **Actual:** `lastIndexOf(']')` includes the trailing `[1]`, `JSON.parse` throws `SyntaxError`, and `jsonArray` returns `[]`.
- **Issue:** https://github.com/mkny13/macrocosm/issues/474
- **Test:** `threadMatter jsonArray parses a valid JSON array even when trailing [brackets] appear in prose (#474)`

### 7. `buildTurns` with `keep = 0` returns the entire transcript instead of an empty history (#475)
- **Location:** `src/llm/audience.ts:436-440`
- **Repro:** Call `buildTurns('BRIEF', [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }], 0)`.
- **Expected:** Returns `[{ role: 'user', content: 'BRIEF' }]`.
- **Actual:** `said.slice(-0)` in JavaScript evaluates to `said.slice(0)`, returning the entire `said` array after the brief.
- **Issue:** https://github.com/mkny13/macrocosm/issues/475
- **Test:** `buildTurns with keep = 0 returns only the brief, not the entire transcript (#475)`
