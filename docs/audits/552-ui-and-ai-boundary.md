# Fresh-eyes audit: the screen and the AI layer against the engine

Part of #552. Read at commit `4ce05aa`: `App.tsx`, `store.ts`, `matterView.ts`, `SettlementPanel.tsx`, `SettlingMatter.tsx`, most of `MatterCard.tsx`, `judge.ts`, and the prompt-building parts of `audience.ts`, `composeMatter.ts` and `foreignPersona.ts`. Other components were only searched for office names and season checks. The app was not played by hand, and no live AI calls were made.

## Correctness

| Finding | Evidence | Issue |
|---|---|---|
| Talking to an advisor fails while the settling decision waits | Reproduced. The prompt builder threw in all 102 seasons where that decision was pending, across 150 seeds. | #561 |
| After settling, the AI is still told the people do not farm | Confirmed in the built prompts. `src/llm` never mentions the settlement, politics, journeys or regents. | #562 |
| One failed card blanks the whole page | Reproduced through #560. There is no error boundary in `src`. | #560 |

The rest of the boundary holds. In the files read, the screen changes the game only through engine actions, the AI's effects are capped by the engine, and malformed AI answers are dropped.

## Design

**Matters without a content entry are special cases everywhere.** Threads and the settling decision each need their own branch wherever a matter's title, speaker or text is wanted. The settling branch was missed in the AI layer, which caused #561. A single "describe this matter" function shared by the screen and the AI layer would remove the class of fault. `matterView.ts` is already most of it. Moving it into the engine and using it in `audience.ts` is a small job, and #561 can take that route.

**The world line is copied into six prompts.** #562 moves it to one helper, so the next era needs one edit.

## What to delete

- `noModel` and `resetCapabilities`, which nothing calls (#570).
