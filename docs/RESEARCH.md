# Research notes

_Sources consulted at bootstrap (2026-11-26). Add to this when research informs a decision._

## Gameplay design research (2026-12-09)

Storyteller pacing, emergent narrative, delegation and principal-agent mechanics, salience-based
lines, and 2025–2026 practice for language models in games, with sources, gaps against the current
design, filed issues (#411-#413) and open questions for Mike:
[docs/research/2026-12-09-gameplay-design.md](research/2026-12-09-gameplay-design.md).

## Deterministic simulation

- OpenFrontIO core simulation docs: pure TS core, no Math.random/Date, integer math, sorted iteration,
  intents vs. executions, replay tests and state hashes. https://www.mintlify.com/openfrontio/OpenFrontIO/technical/core-simulation
- GDC 2024, Pollard & Bradley, cross-platform determinism (slides). https://media.gdcvault.com/gdc2024/Slides/GDC+slide+presentations/Pollard_Bradley_CrossPlatformDeterminism+2024-03-26+09.34.19.pdf
- pure-rand README (generators, `uniformInt`, `skipN`, `jump`). https://cdn.jsdelivr.net/npm/pure-rand@8.4.0/README.md
  Verified in the installed package: `getState()` and `xoroshiro128plusFromState()` exist.

## Narrative structure

- Emily Short, "Storylets: You Want Them" (quality-based narrative). https://emshort.blog/tag/quality-based-narrative/
- inkle's ink / inkjs. https://github.com/inkle/inkjs ; ink-storylets experiment https://github.com/smwhr/ink-storylets
- Tiny QBN. https://joshuagrams.github.io/tiny-qbn

## Games in the same spirit

- Suzerain (governing through advisors and cabinet politics). https://www.pcgamer.com/i-tried-to-be-a-good-leader-in-suzerain-and-was-sentenced-to-life-in-prison
- King of Dragon Pass / Six Ages (clan council advisors who argue and can be wrong). https://blog.sixages.com/
- Soren Johnson's Designer Notes (Old World: characters, ambitions, succession). https://www.designer-notes.com/

## LLM-driven characters

- "I helped build AI that talks back in video games; infinite freedom nearly killed the fun": rules
  decide, the LLM phrases; validate output by schema; adversarial bot tests. (Vendor blog; treat
  numbers as anecdotal.) https://dev.to/ashutosh-veriprajna/i-helped-build-ai-that-talks-back-in-video-games-infinite-freedom-nearly-killed-the-fun-5fa4
- LLM-based NPCs in video games: a systematic mapping study. https://arxiv.org/pdf/2611.05427

## Web / PWA

- vite-plugin-pwa (v2, supports Vite 8). https://github.com/vite-pwa/vite-plugin-pwa
- Offline-first PWA with Vite + React. https://adueck.github.io/blog/caching-everything-for-totally-offline-pwa-vite-react

## Agent workflow

- See docs/agents/BEST_PRACTICES.md (maintained by a separate research task).
- Anthropic, Using CLAUDE.md files. https://claude.com/blog/using-claude-md-files
