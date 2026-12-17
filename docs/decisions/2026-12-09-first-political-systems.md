# The first political systems and chiefdom offices

**Decision:** At the moment of settling (M4, D-020, D-026, DESIGN.md 7.10/7.15), the chief chooses the settlement's political system (`GameState.polity?: 'elders' | 'hereditary' | 'shrine'`), and the band's four tribal offices map 1-to-1 to chiefdom offices (`Office` gains `'steward' | 'priest' | 'envoy' | 'champion'`).

## Office mapping (tribal → chiefdom)

- `elder` → `priest` (Priest: keeps the shrine, rites, and omens)
- `warleader` → `champion` (Champion: leads in war and defense)
- `speaker` → `envoy` (Envoy: treats with neighbouring clans)
- `huntmaster` → `steward` (Steward: tends fields, herds, and stores)

On settling (and in `newGame(seed, { start: 'settling' })`), living office holders move to their mapped chiefdom office. `polity` is absent in `'tribal'` and old saves; `"Begin at the settling"` picks a deterministic default system (`'elders' | 'hereditary' | 'shrine'`) from the seed and starts with chiefdom offices.

## The three systems and their threats

Each system has motivators that favour it at settling (`faith`/`craft`/`wealth` → `shrine`; `tradition`/`duty`/`kin` → `elders`; `power`/`glory`/`recognition` → `hereditary`), persists in the save, shapes succession (D-021), and breeds its own threat:

1. **Council of Elders (`elders`):** Elders can veto the chief's big decisions — a deterministic veto roll on forcing settling under elders, abandoning the settlement, and ordering lasting builds (`orderBuild`).
2. **Hereditary Chief (`hereditary`):** An heir character appears on the council roll (without an office) and a rival claimant among the council gains support over time. Both contend at succession, with the heir carrying hereditary legitimacy and the rival claimant carrying accumulated support.
3. **Rule by the Shrine (`shrine`):** The Priest's opinion and backing weigh double in council votes and succession, and the Priest can scheme regardless of motivator (with heightened discontent), making the Priest the system's central threat.

**Why:** Keeps the tribal game and old saves unchanged while making the first settled transition a real constitutional choice with persistent institutional consequences.

**Alternatives:** Many-to-one office collapse (loses a council seat); separate `chiefdomOffice` field alongside `office` (splits every UI/engine office lookup).

**By:** Claude (build agent, #402).
