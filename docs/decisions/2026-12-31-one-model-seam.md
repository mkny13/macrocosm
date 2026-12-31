# One language-model seam (`src/llm/sample.ts`)

**Decision:**
The single place a language model plugs into the game is `src/llm/sample.ts` (`Sample`, `getSample`, and `hasModel`). It replaces the unused `LanguageProvider` interface named in `docs/DECISIONS.md` D-011 (`src/llm/provider.ts`), which is deleted.

D-011's intent stands: the model is optional, free by default (the game plays fully without one, using multiple-choice and offline fallbacks), and swappable at that single seam.

**Why:**
D-041/D-044 wired the live LLM calls (council talk, judge, thread phrasing, season-end summaries) through `src/llm/sample.ts`, leaving `LanguageProvider`, `VoiceRequest`, `InterpretRequest`, and `InterpretResult` in `src/llm/provider.ts` with no callers or implementations. Keeping an unimplemented second seam misleads readers.

**Alternatives:**
Keep `LanguageProvider` as a future abstraction. Rejected: two seams for one optional capability invite drift; if a second runtime is added later, `src/llm/sample.ts` is the seam to adapt or wrap.

**By:** Architecture & Specification Drift Audit (#603), replacing the interface in D-011.
