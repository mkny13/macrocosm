import { describe, expect, it } from 'vitest';
import { newGame, TRIUMPH_GATHERING } from '../../src/engine/index.ts';
import { favouriteBot, playGame, randomBot, sensibleBot } from '../../src/sim/bots.ts';

// Balance guardrails evaluated over an 80-season horizon (see docs/DECISIONS.md D-025).
// If a content or rules change pushes these outside the bands,
// either the change is wrong or the bands need a deliberate update.
function evaluateHorizon(bot: typeof sensibleBot, games: number) {
  let gathered = 0;
  let coups = 0;
  for (let seed = 1; seed <= games; seed++) {
    const { state } = playGame(newGame(seed), bot, seed * 31, 80);
    if (state.triumphs.some((t) => t.id === TRIUMPH_GATHERING)) gathered++;
    if (state.status.kind === 'lost' && state.status.reason.includes('seized power')) coups++;
  }
  return { gathered: gathered / games, coups: coups / games };
}

describe('balance bands (bots, 80-season horizon)', () => {
  const sensible = evaluateHorizon(sensibleBot, 150);
  const favourite = evaluateHorizon(favouriteBot, 150);
  const random = evaluateHorizon(randomBot, 150);

  it('a sensible ruler reaches the Gathering triumph sometimes, but not always', () => {
    expect(sensible.gathered).toBeGreaterThan(0.2);
    expect(sensible.gathered).toBeLessThan(0.7);
  });

  it('ruling carelessly is clearly worse', () => {
    expect(random.gathered).toBeLessThan(sensible.gathered - 0.1);
  });

  it('over-relying on a favourite is worse than distributing load sensibly', () => {
    expect(favourite.gathered).toBeLessThan(sensible.gathered);
  });

  it('coups are a real threat, but not the only way to lose', () => {
    for (const r of [sensible, random]) {
      expect(r.coups).toBeGreaterThan(0.02);
      expect(r.coups).toBeLessThan(0.4);
    }
  });
});
