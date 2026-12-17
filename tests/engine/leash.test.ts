import { describe, expect, it } from 'vitest';
import {
  hashState,
  newGame,
  nudgeRein,
  reduce,
  reinOf,
  upgradeSave,
  WAR_MIN_WARRIORS,
} from '../../src/engine/index.ts';
import type { Character, Quirk } from '../../src/engine/types.ts';

function fresh(quirks: Quirk[] = []): { c: Character; state: ReturnType<typeof newGame> } {
  const state = newGame(7);
  const c = state.characters[0]!;
  c.quirks = quirks;
  delete c.rein;
  return { c, state };
}

describe('the leash (hidden rein)', () => {
  it('reads 50 when absent', () => {
    const { c } = fresh();
    expect(reinOf(c)).toBe(50);
  });

  it('praise and reward loosen, rebuke and overrule tighten', () => {
    const { c } = fresh();
    nudgeRein(c, 'praise');
    expect(reinOf(c)).toBe(56);
    nudgeRein(c, 'reward');
    expect(reinOf(c)).toBe(60);
    nudgeRein(c, 'rebuke');
    expect(reinOf(c)).toBe(52);
    nudgeRein(c, 'overrule');
    expect(reinOf(c)).toBe(47);
  });

  it('quirks scale the step: proud takes more rope, cautious less', () => {
    const plain = fresh().c;
    const proud = fresh(['proud']).c;
    const cautious = fresh(['cautious']).c;
    nudgeRein(plain, 'praise');
    nudgeRein(proud, 'praise');
    nudgeRein(cautious, 'praise');
    expect(reinOf(proud)).toBeGreaterThan(reinOf(plain));
    expect(reinOf(cautious)).toBeLessThan(reinOf(plain));
    const p2 = fresh(['proud']).c;
    const q2 = fresh().c;
    nudgeRein(p2, 'rebuke');
    nudgeRein(q2, 'rebuke');
    expect(reinOf(p2)).toBeGreaterThan(reinOf(q2));
  });

  it('stays within 0-100', () => {
    const { c } = fresh(['proud']);
    for (let i = 0; i < 40; i++) nudgeRein(c, 'praise');
    expect(reinOf(c)).toBe(100);
    for (let i = 0; i < 80; i++) nudgeRein(c, 'rebuke');
    expect(reinOf(c)).toBe(0);
  });

  it('moves through the praise, reward and rebuke treatments', () => {
    const { c, state } = fresh();
    const s1 = reduce(state, { type: 'treat', characterId: c.id, treatment: 'praise' });
    const c1 = s1.characters.find((x) => x.id === c.id)!;
    expect(reinOf(c1)).toBeGreaterThan(50);
    const s2 = reduce(s1, { type: 'treat', characterId: c.id, treatment: 'rebuke' });
    const c2 = s2.characters.find((x) => x.id === c.id)!;
    expect(reinOf(c2)).toBeLessThan(reinOf(c1));
  });

  it('moves the replay hash on non-default rein while old saves still load', () => {
    const { c, state } = fresh();
    const before = hashState(state);
    c.rein = 50;
    expect(hashState(state)).toBe(before);
    c.rein = 80;
    expect(hashState(state)).not.toBe(before);
    c.rein = 0;
    const tightHash = hashState(state);
    c.rein = 95;
    expect(hashState(state)).not.toBe(tightHash);
    delete c.rein;
    expect(upgradeSave(JSON.parse(JSON.stringify(state)))).not.toBeNull();
    c.rein = 80;
    expect(upgradeSave(JSON.parse(JSON.stringify(state)))).not.toBeNull();
  });

  it('distinguishes states differing only in commander rein when war outcomes diverge (seed 18)', () => {
    const makeWarReady = (rein: number) => {
      const s = structuredClone(newGame(18));
      const clanId = Object.keys(s.clans.truth).sort()[0]!;
      if (!s.clans.met.includes(clanId)) s.clans.met.push(clanId);
      s.resources.warriors = Math.max(s.resources.warriors, WAR_MIN_WARRIORS + 5);
      s.believed.warriors = s.resources.warriors;
      const cmd = s.characters.find((x) => x.alive)!;
      cmd.rein = rein;
      return { s, clanId, commanderId: cmd.id };
    };

    const tight = makeWarReady(0);
    const loose = makeWarReady(95);
    expect(hashState(tight.s)).not.toBe(hashState(loose.s));

    const runWar = (base: ReturnType<typeof makeWarReady>) => {
      let s = reduce(base.s, {
        type: 'wageWar',
        clanId: base.clanId,
        objective: 'raid',
        commanderId: base.commanderId,
      });
      s = reduce(s, {
        type: 'setPieceChoice',
        stepIndex: 0,
        optionId: 'strike',
        roleCharacterId: base.commanderId,
      });
      s = reduce(s, {
        type: 'setPieceChoice',
        stepIndex: 1,
        optionId: 'strike',
        roleCharacterId: base.commanderId,
      });
      return reduce(s, { type: 'setPieceChoice', stepIndex: 2, optionId: 'conclude' });
    };

    const afterTight = runWar(tight);
    const afterLoose = runWar(loose);
    expect(hashState(afterTight)).not.toBe(hashState(afterLoose));
  });
});
