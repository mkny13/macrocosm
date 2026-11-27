import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  NON_THREATENING_MOTIVATORS,
  THREATENING_MOTIVATORS,
} from '../../src/content/motivators.ts';
import { effectiveCompetence, makeCharacter, newGame, reduce } from '../../src/engine/index.ts';
import { odds, resolveOrder } from '../../src/engine/resolve.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Character, GameState, Motivator, Office, Pending } from '../../src/engine/types.ts';

describe('motivators and hidden talents', () => {
  it('duty and craft never divert orders, even when tempted or restless', () => {
    const s = newGame(1);
    const briefing = getBriefing('great-hunt');
    const option = briefing.options[0]!;

    for (const motivator of ['duty', 'craft'] as const) {
      const char: Character = {
        ...s.characters[0]!,
        motivator,
        traits: { competence: 80, loyalty: 10, ambition: 90, honesty: 30 }, // highly restless
        power: 80,
        fear: 0,
        favor: -50,
      };

      const calculatedOdds = odds(char, option, briefing);
      expect(calculatedOdds.divert).toBe(0);

      // Verify across multiple random rolls in resolveOrder that diversion never occurs
      for (let i = 0; i < 20; i++) {
        const testState: GameState = structuredClone(s);
        testState.characters = [{ ...char }];
        const pending: Pending = {
          briefingId: briefing.id,
          instanceId: `test-${i}`,
          turn: 0,
        };
        const rng = Rng.fromSeed(i * 100 + 7);
        const res = resolveOrder(testState, rng, pending, option.id, testState.characters[0]!);
        expect(res.diverted).toBe(false);
      }
    }
  });

  it('recognition loyalty rises significantly more on praise than other motivators', () => {
    let s1 = newGame(42);
    const cRec = s1.characters[0]!;
    cRec.motivator = 'recognition';
    cRec.traits.loyalty = 40;
    cRec.favor = 0;

    let s2 = newGame(42);
    const cOther = s2.characters[0]!;
    cOther.motivator = 'glory';
    cOther.traits.loyalty = 40;
    cOther.favor = 0;

    s1 = reduce(s1, { type: 'treat', characterId: cRec.id, treatment: 'praise' });
    s2 = reduce(s2, { type: 'treat', characterId: cOther.id, treatment: 'praise' });

    const recLoyaltyGain = s1.characters[0]!.traits.loyalty - 40;
    const otherLoyaltyGain = s2.characters[0]!.traits.loyalty - 40;

    expect(recLoyaltyGain).toBeGreaterThan(otherLoyaltyGain);
    expect(s1.characters[0]!.favor).toBeGreaterThan(s2.characters[0]!.favor);
  });

  it('out-of-office execution with talent incurs no competence penalty', () => {
    const s = newGame(1);
    const baseChar = s.characters[0]!; // office: 'elder'
    baseChar.traits.competence = 70;
    baseChar.load = 0;
    baseChar.fatigue = 0;
    baseChar.burnout = false;

    // Without talent in warleader: acting outside office incurs penalty (-25 for non-listed, -10 for secondary)
    const charWithoutTalent: Character = {
      ...baseChar,
      office: 'elder',
      talents: ['speaker'],
    };
    expect(effectiveCompetence(charWithoutTalent, ['warleader'])).toBe(45); // 70 - 25

    // With talent in warleader: out-of-office competence penalty is waived
    const charWithTalent: Character = {
      ...baseChar,
      office: 'elder',
      talents: ['warleader'],
    };
    expect(effectiveCompetence(charWithTalent, ['warleader'])).toBe(70); // 70 with 0 penalty
  });

  it('executing a talent task adds the office to perceived.talents and logs the reveal', () => {
    const s = newGame(1);
    const elder = s.characters.find((c) => c.office === 'elder')!;
    elder.talents = ['huntmaster'];
    elder.perceived.talents = [];

    const briefing = getBriefing('great-hunt'); // huntmaster domain
    const option = briefing.options[0]!;
    const pending: Pending = {
      briefingId: briefing.id,
      instanceId: 'test-talent-reveal',
      turn: 0,
    };
    const rng = Rng.fromSeed(12345);

    expect(elder.perceived.talents).toEqual([]);

    resolveOrder(s, rng, pending, option.id, elder);

    expect(elder.perceived.talents).toContain('huntmaster');
    const revealLog = s.log.find(
      (l) => l.characterId === elder.id && l.text.includes(`Who knew ${elder.name} could`),
    );
    expect(revealLog).toBeDefined();
  });

  it('does not reveal hidden talents when an advisor performs their own office work even if talent is an alternative delegate', () => {
    const s = newGame(1);
    const huntmaster = s.characters.find((c) => c.office === 'huntmaster')!;
    huntmaster.talents = ['warleader'];
    huntmaster.perceived.talents = [];

    // great-hunt has delegates: ['huntmaster', 'warleader']
    const briefing = getBriefing('great-hunt');
    const option = briefing.options.find(
      (o) => o.delegates.includes('huntmaster') && o.delegates.includes('warleader'),
    )!;
    const pending: Pending = {
      briefingId: briefing.id,
      instanceId: 'test-talent-own-office',
      turn: 0,
    };
    const rng = Rng.fromSeed(42);

    resolveOrder(s, rng, pending, option.id, huntmaster);

    // The Hunt Master performed their own office's work; warleader talent must remain hidden
    expect(huntmaster.perceived.talents).toEqual([]);
    const revealLog = s.log.find(
      (l) =>
        l.characterId === huntmaster.id && l.text.includes(`Who knew ${huntmaster.name} could`),
    );
    expect(revealLog).toBeUndefined();
  });

  it('makeCharacter distribution across seeds produces ~50% non-threatening motivators', () => {
    const sampleSize = 1000;
    let nonThreateningCount = 0;
    const offices: Office[] = ['elder', 'warleader', 'huntmaster', 'speaker'];

    for (let i = 1; i <= sampleSize; i++) {
      const rng = Rng.fromSeed(i * 17);
      const office = offices[i % offices.length]!;
      const char = makeCharacter(rng, { nextId: i, turn: 0 }, office);

      // Talent must be outside their office
      expect(char.talents).toHaveLength(1);
      expect(char.talents[0]).not.toBe(office);
      expect(char.perceived.talents).toEqual([]);

      if ((NON_THREATENING_MOTIVATORS as readonly Motivator[]).includes(char.motivator)) {
        nonThreateningCount++;
      } else {
        expect(THREATENING_MOTIVATORS).toContain(char.motivator);
      }
    }

    const ratio = nonThreateningCount / sampleSize;
    // Should be close to 50% (between 45% and 55%)
    expect(ratio).toBeGreaterThanOrEqual(0.45);
    expect(ratio).toBeLessThanOrEqual(0.55);
  });
});
