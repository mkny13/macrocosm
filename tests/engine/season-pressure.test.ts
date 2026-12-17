import { describe, expect, it } from 'vitest';
import { getStandingDirective } from '../../src/content/index.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import { sensibleBot } from '../../src/sim/bots.ts';

describe('late-game resource pressure (#441)', () => {
  it('spoils large food stores above carrying capacity faster than old flat surplus/5', () => {
    const withoutPottery = newGame(1);
    withoutPottery.resources.population = 100;
    withoutPottery.resources.food = 1000;
    withoutPottery.believed = { ...withoutPottery.resources };

    const after = reduce(withoutPottery, { type: 'endSeason' });
    // Old formula on turn 0 (spring): produce ~60, eat 50, surplus = 800, spoil = 160 -> food ~850.
    // With capacity = pop (100) and accelerated spoilage (/2), surplus = 900 -> spoil >= 400 -> food < 650.
    expect(after.resources.food).toBeLessThan(650);
  });

  it('pottery increases food carrying capacity', () => {
    const base = newGame(1);
    base.resources.population = 100;
    base.resources.food = 150;
    base.believed = { ...base.resources };

    const withPottery = newGame(1);
    withPottery.techs.push('pottery');
    withPottery.resources.population = 100;
    withPottery.resources.food = 150;
    withPottery.believed = { ...withPottery.resources };

    const afterBase = reduce(base, { type: 'endSeason' });
    const afterPottery = reduce(withPottery, { type: 'endSeason' });
    expect(afterPottery.resources.food).toBeGreaterThan(afterBase.resources.food);
  });

  it('defines recruit-warriors warleader standing directive and sensibleBot uses it when warriors are low', () => {
    const directive = getStandingDirective('recruit-warriors');
    expect(directive.offices).toEqual(['warleader']);
    expect(directive.loadCost).toBe(1);
    expect(directive.success.resources?.warriors).toBeGreaterThanOrEqual(1);

    const state = newGame(1);
    const wl = state.characters.find((c) => c.alive)!;
    wl.office = 'warleader';
    state.believed.population = 200;
    state.believed.warriors = 2;

    const actions = sensibleBot(state, Rng.fromSeed(1));
    expect(
      actions.some((a) => a.type === 'issueStanding' && a.directiveId === 'recruit-warriors'),
    ).toBe(true);
  });
});
