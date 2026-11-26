import { describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/game.ts';
import { playGame, randomBot, sensibleBot } from '../../src/sim/bots.ts';

// Balance guardrails. If a content or rules change pushes these outside the bands,
// either the change is wrong or the bands need a deliberate update (log it in docs/DECISIONS.md).
function winRate(bot: typeof sensibleBot, games: number) {
  let won = 0;
  let coups = 0;
  for (let seed = 1; seed <= games; seed++) {
    const { state } = playGame(newGame(seed), bot, seed * 31);
    if (state.status.kind === 'won') won++;
    if (state.status.kind === 'lost' && state.status.reason.includes('seized power')) coups++;
  }
  return { won: won / games, coups: coups / games };
}

describe('balance bands (bots)', () => {
  const sensible = winRate(sensibleBot, 150);
  const random = winRate(randomBot, 150);

  it('a sensible ruler wins sometimes, but not always', () => {
    expect(sensible.won).toBeGreaterThan(0.2);
    expect(sensible.won).toBeLessThan(0.7);
  });

  it('ruling carelessly is clearly worse', () => {
    expect(random.won).toBeLessThan(sensible.won - 0.1);
  });

  it('coups are a real threat, but not the only way to lose', () => {
    for (const r of [sensible, random]) {
      expect(r.coups).toBeGreaterThan(0.02);
      expect(r.coups).toBeLessThan(0.4);
    }
  });
});
