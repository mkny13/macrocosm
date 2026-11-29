import { describe, expect, it } from 'vitest';
import { newGame, TRIUMPH_GATHERING } from '../../src/engine/index.ts';
import {
  classifyLoss,
  favouriteBot,
  playGame,
  randomBot,
  sensibleBot,
} from '../../src/sim/bots.ts';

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

  it('sensible bot issues and revokes standing orders in seeded runs', () => {
    let issued = 0;
    let revoked = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const { actions } = playGame(newGame(seed), sensibleBot, seed * 31, 80);
      issued += actions.filter((a) => a.type === 'issueStanding').length;
      revoked += actions.filter((a) => a.type === 'revokeStanding').length;
    }
    expect(issued).toBeGreaterThan(0);
    expect(revoked).toBeGreaterThan(0);
    // 50 full 80-season games; reduce() clones the whole state per action, which grew with
    // advisor memories (#150). ~10s locally, over 15s on CI runners. Speed-up tracked separately.
  }, 30_000);

  it('correctly classifies fatal unrepelled raids as raid losses even when dishonestly reported', () => {
    const state = newGame(1);
    state.status = { kind: 'lost', reason: 'Too few of your people remain. The tribe is no more.' };
    state.turn = 5;
    state.log.push({
      turn: 5,
      kind: 'threat',
      text: 'The Ash Clan raided at dawn. Tagega reports: "They took little. We held."',
    });
    expect(classifyLoss(state)).toBe('raid');

    // Truthful failed raid is also classified as raid
    state.log[state.log.length - 1] = {
      turn: 5,
      kind: 'threat',
      text: 'The Ash Clan raided at dawn. Tagega reports: "They took much. We could not hold them."',
    };
    expect(classifyLoss(state)).toBe('raid');

    // Repelled raid where people starve is classified as starvation, not raid
    state.log[state.log.length - 1] = {
      turn: 5,
      kind: 'threat',
      text: 'The Ash Clan raided at dawn. Tagega reports: "We drove them off."',
    };
    expect(classifyLoss(state)).toBe('starvation');
  });
});
