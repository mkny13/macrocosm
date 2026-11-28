/**
 * Golden determinism guard for Macrocosm.
 *
 * This test replays a fixed set of seeds and bot policies for N seasons and asserts
 * that the hashState sequence matches a committed fixture.
 *
 * NOTE: The fixture tests/engine/__fixtures__/golden-hashes.json may be regenerated
 * ONLY by a PR that intends to change gameplay or simulation mechanics, and that PR
 * MUST explicitly state in its body that it is updating the golden fixture and why.
 * Refactor PRs under issue #117 (and sub-issues #132-#135) MUST leave this fixture
 * byte-identical.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hashState, newGame, reduce } from '../../src/engine/game.ts';
import { type Bot, favouriteBot, playGame, randomBot, sensibleBot } from '../../src/sim/bots.ts';

const BOTS: Record<string, Bot> = {
  randomBot,
  sensibleBot,
  favouriteBot,
};

const SEEDS = [1, 2, 3, 7, 42];
const MAX_TURNS = 40;

const FIXTURE_PATH = fileURLToPath(new URL('./__fixtures__/golden-hashes.json', import.meta.url));

function generateGoldenHashes(): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const [botName, bot] of Object.entries(BOTS)) {
    for (const seed of SEEDS) {
      const { actions } = playGame(newGame(seed), bot, seed + 1000, MAX_TURNS);
      let state = newGame(seed);
      const hashes: string[] = [];
      for (const a of actions) {
        state = reduce(state, a);
        if (a.type === 'endSeason') {
          hashes.push(hashState(state));
        }
      }
      result[`${botName}:${seed}`] = hashes;
    }
  }
  return result;
}

describe('golden determinism guard', () => {
  it('replays match committed golden hashes', () => {
    const isUpdate = process.env.UPDATE_GOLDEN === '1';

    if (isUpdate) {
      const hashes = generateGoldenHashes();
      mkdirSync(dirname(FIXTURE_PATH), { recursive: true });
      writeFileSync(FIXTURE_PATH, `${JSON.stringify(hashes, null, 2)}\n`, 'utf8');
    }

    if (!existsSync(FIXTURE_PATH)) {
      throw new Error(
        `Golden fixture not found at ${FIXTURE_PATH}. Run with UPDATE_GOLDEN=1 to generate: UPDATE_GOLDEN=1 npx vitest run tests/engine/golden.test.ts`,
      );
    }

    const fixtureContent = readFileSync(FIXTURE_PATH, 'utf8');
    const expected = JSON.parse(fixtureContent) as Record<string, string[]>;

    expect(Object.keys(expected).length).toBe(15);
    for (const [key, hashes] of Object.entries(expected)) {
      expect(hashes.length, `${key} should have hashes`).toBeGreaterThan(0);
      for (const h of hashes) {
        expect(h, `${key} hash ${h} should be 8-char hex`).toMatch(/^[0-9a-f]{8}$/);
      }
    }

    const actual = generateGoldenHashes();
    expect(actual).toEqual(expected);
  });
});
