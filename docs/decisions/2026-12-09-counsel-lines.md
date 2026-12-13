# Counsel lines as data: second opinions in each advisor's voice (issue #411)

## Decision
- Move second-opinion lines out of `opinionText` in `src/engine/text.ts` into a zod-validated data table in `src/content/counsel.ts`, exported as `COUNSEL_LINES` from `src/content/index.ts`.
- Each entry is `{ id, kind: 'honest' | 'agenda' | 'undercut', text, when? }`:
  - `when` is optional and strict (`counselWhenSchema`), with up to seven criteria:
    - `office`: speaker's office (`'elder' | 'warleader' | 'huntmaster' | 'speaker'`)
    - `motivator`: speaker's hidden motivator
    - `quirks`: non-empty list of quirks; passes if the speaker has any of them
    - `season`: `0 | 1 | 2 | 3` (`state.turn % 4`)
    - `hungry`: boolean matching `state.believed.food < state.believed.population`
    - `hostileClan`: boolean matching whether any met, active clan has believed mood `'hostile'`
    - `rivalPresenter`: boolean matching whether `presenter && speaker.rivalId === presenter.id`
  - **Scoring:** A line's score is the count of defined criteria in `when` (0 when `when` is omitted). Among all lines of the requested `kind` whose criteria all pass, only lines tied for the highest score are kept, and one is chosen using `attachOpinions`'s existing private `Rng`.
  - **Fallbacks:** Lines with no `when` (score 0) always match. Every `kind` keeps at least 3 fallback lines (starting with the nine original lines from `opinionText`), so a match is guaranteed.
- **Placeholders:** `text` supports `{label}` (option label with trailing `.`/`!` stripped), `{labelLower}` (same with first character lowercased), and `{presenter}` (`presenter?.name ?? 'the one who brought this'`). Content loading rejects unknown `{...}` placeholders.

## Why
King of Dragon Pass and Valve's dynamic dialog (Ruskin, GDC 2012) both solve repetitive advisor voice the same way: many short lines gated by state and speaker criteria, where the rule matching the most criteria wins. Using the existing private `Rng` in `attachOpinions` leaves `state.rng`, `golden.test.ts`, and all simulation balance bands untouched.

## By
Mahler build agent, 2026-12-13 (spec #411).
