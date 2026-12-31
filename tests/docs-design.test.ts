import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ATTENTION_PER_SEASON,
  JUDGED_PER_SEASON,
  SEED_COOLDOWN,
  WIN_POPULATION,
} from '../src/engine/index.ts';

const DESIGN_PATH = fileURLToPath(new URL('../docs/DESIGN.md', import.meta.url));
const design = readFileSync(DESIGN_PATH, 'utf8');

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

function parseNum(token: string): number {
  const lower = token.toLowerCase();
  return WORD_NUMBERS[lower] ?? Number.parseInt(token, 10);
}

describe('docs/DESIGN.md stays in sync with engine constants and section marks', () => {
  it('matches ATTENTION_PER_SEASON', () => {
    const match = design.match(/(\d+|one|two|three|four|five|six)\s+attention points per season/i);
    expect(
      match,
      'Could not find attention points sentence in docs/DESIGN.md section 1 ("<N> attention points per season").',
    ).not.toBeNull();
    expect(
      parseNum(match?.[1] ?? ''),
      'Update "The leader tends the court" in docs/DESIGN.md section 1 to match ATTENTION_PER_SEASON.',
    ).toBe(ATTENTION_PER_SEASON);
  });

  it('matches SEED_COOLDOWN', () => {
    const match = design.match(
      /A\s+seed\s+settled\s+in\s+the\s+last\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+seasons\s+is\s+held\s+back/i,
    );
    expect(
      match,
      'Could not find seed cooldown sentence in docs/DESIGN.md section 1 ("A seed settled in the last <N> seasons is held back").',
    ).not.toBeNull();
    expect(
      parseNum(match?.[1] ?? ''),
      'Update "A seed settled in the last ... seasons is held back" in docs/DESIGN.md section 1 to match SEED_COOLDOWN.',
    ).toBe(SEED_COOLDOWN);
  });

  it('matches WIN_POPULATION', () => {
    const match = design.match(/reach\s+(\d+)\s+people with those clans united/i);
    expect(
      match,
      'Could not find Gathering population sentence in docs/DESIGN.md section 6 ("reach <N> people with those clans united").',
    ).not.toBeNull();
    expect(
      parseNum(match?.[1] ?? ''),
      'Update the "Triumph:" line in docs/DESIGN.md section 6 to match WIN_POPULATION.',
    ).toBe(WIN_POPULATION);
  });

  it('matches JUDGED_PER_SEASON', () => {
    const match = design.match(
      /safety ceiling of\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+per season/i,
    );
    expect(
      match,
      'Could not find judged-order ceiling sentence in docs/DESIGN.md section 8 ("safety ceiling of <N> per season").',
    ).not.toBeNull();
    expect(
      parseNum(match?.[1] ?? ''),
      'Update "Orders in the chief\'s own words" in docs/DESIGN.md section 8 to match JUDGED_PER_SEASON.',
    ).toBe(JUDGED_PER_SEASON);
  });

  for (let n = 1; n <= 16; n++) {
    it(`section 7.${n} heading carries a status mark`, () => {
      const re = new RegExp(`^### 7\\.${n}\\b[^\\n]*\\[(built|partly built|planned)\\]`, 'm');
      expect(
        re.test(design),
        `Update heading "### 7.${n} ..." in docs/DESIGN.md to include [built], [partly built], or [planned].`,
      ).toBe(true);
    });
  }

  it('section 7.6 does not claim an heir carries on after a lost coup crisis', () => {
    expect(
      design,
      'loseReign in src/engine/crisis.ts always ends the game: keep "### 7.6 Betrayal [partly built]" in docs/DESIGN.md until heir continuation exists.',
    ).toMatch(/^### 7\.6 Betrayal \[partly built\]/m);
  });
});
