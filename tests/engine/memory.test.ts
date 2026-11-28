import { describe, expect, it } from 'vitest';
import { ALL_QUIRKS, getBriefing, getQuirk, QUIRKS } from '../../src/content/index.ts';
import { addMemory, makeCharacter, newGame, reduce } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Character } from '../../src/engine/types.ts';

describe('memory and quirk systems', () => {
  it('assigns 1-2 quirks and empty memories to generated characters', () => {
    const rng = Rng.fromSeed(42);
    const char = makeCharacter(rng, { nextId: 1, turn: 0 }, 'elder');
    expect(char.quirks.length).toBeGreaterThanOrEqual(1);
    expect(char.quirks.length).toBeLessThanOrEqual(2);
    for (const q of char.quirks) {
      expect(ALL_QUIRKS).toContain(q);
    }
    expect(char.perceived.quirks).toEqual(char.quirks);
    expect(char.memories).toEqual([]);
  });

  it('rebuking a proud advisor generates a heavier grudge that outlasts fear', () => {
    let s = newGame(10);
    const advisor = s.characters[0]!;
    advisor.quirks = ['proud'];
    advisor.fear = 10;
    advisor.traits.loyalty = 60;
    advisor.memories = [];

    // Rebuke the proud advisor
    s = reduce(s, { type: 'treat', characterId: advisor.id, treatment: 'rebuke' });
    const target = s.characters.find((c) => c.id === advisor.id)!;

    // Proud advisor receives higher loyalty loss and higher grudge weight than standard
    expect(target.traits.loyalty).toBeLessThan(56); // standard loss is 4; proud loses extra
    const rebukeMemory = target.memories.find((m) => m.kind === 'rebuked');
    expect(rebukeMemory).toBeDefined();
    expect(rebukeMemory!.weight).toBeGreaterThanOrEqual(5); // standard is 3; proud gets 5
    expect(rebukeMemory!.summary).toContain('shamed me before the council');

    // Fear decays each season in court (-2 per season). Grudge decays only yearly in winter.
    // Simulate seasons without further rebukes:
    const initialFear = target.fear;
    for (let season = 0; season < 6; season++) {
      s = reduce(s, { type: 'endSeason' });
    }
    const targetLater = s.characters.find((c) => c.id === advisor.id)!;
    // Fear has decayed substantially or reached 0
    expect(targetLater.fear).toBeLessThan(initialFear);
    // But the grudge is still active and outlasts fear
    const persistentMemory = targetLater.memories.find((m) => m.kind === 'rebuked');
    expect(persistentMemory).toBeDefined();
    expect(persistentMemory!.weight).toBeGreaterThan(0);
  });

  it('praise and reward generate debt memories', () => {
    let s = newGame(11);
    const elder = s.characters.find((c) => c.office === 'elder')!;
    elder.memories = [];

    s = reduce(s, { type: 'treat', characterId: elder.id, treatment: 'praise' });
    const praised = s.characters.find((c) => c.id === elder.id)!;
    expect(praised.memories.some((m) => m.kind === 'praised')).toBe(true);

    s = reduce(s, { type: 'treat', characterId: elder.id, treatment: 'reward' });
    const rewarded = s.characters.find((c) => c.id === elder.id)!;
    expect(rewarded.memories.some((m) => m.kind === 'rewarded')).toBe(true);
  });

  it('soft-hearted advisors gain fear and grudge when witnessing banishment', () => {
    let s = newGame(12);
    const elder = s.characters.find((c) => c.office === 'elder')!;
    const hunter = s.characters.find((c) => c.office === 'huntmaster')!;
    hunter.quirks = ['soft-hearted'];
    hunter.memories = [];
    const initialLoyalty = hunter.traits.loyalty;
    const initialFear = hunter.fear;

    // Banish elder
    s = reduce(s, { type: 'treat', characterId: elder.id, treatment: 'banish' });
    const witness = s.characters.find((c) => c.id === hunter.id)!;

    expect(witness.fear).toBeGreaterThan(initialFear + 8); // gains extra fear beyond normal +8
    expect(witness.traits.loyalty).toBeLessThan(initialLoyalty);
    expect(witness.memories.some((m) => m.kind === 'betrayed')).toBe(true);
  });

  it('memory capacity is capped at 6 with deterministic pruning by lowest weight then oldest turn', () => {
    const char: Character = {
      id: 'c1',
      name: 'Tagega',
      office: 'elder',
      traits: { competence: 50, loyalty: 50, ambition: 50, honesty: 50 },
      motivator: 'duty',
      talents: [],
      perceived: {
        competence: 50,
        loyalty: 50,
        ambition: 50,
        honesty: 50,
        talents: [],
        quirks: [],
      },
      favor: 0,
      fear: 0,
      power: 20,
      rivalId: null,
      plotting: 0,
      alive: true,
      since: 0,
      load: 0,
      fatigue: 0,
      capacity: 3,
      burnout: false,
      idleSeasons: 0,
      experience: 0,
      quirks: [],
      memories: [
        { id: 'm1', kind: 'praised', turn: 1, weight: 3, summary: 'Praise 1' },
        { id: 'm2', kind: 'rewarded', turn: 2, weight: 2, summary: 'Reward 2' },
        { id: 'm3', kind: 'praised', turn: 3, weight: 3, summary: 'Praise 3' },
        { id: 'm4', kind: 'rewarded', turn: 4, weight: 4, summary: 'Reward 4' },
        { id: 'm5', kind: 'praised', turn: 5, weight: 3, summary: 'Praise 5' },
        { id: 'm6', kind: 'rewarded', turn: 6, weight: 3, summary: 'Reward 6' },
      ],
    };

    // Add 7th memory with weight 3 at turn 7.
    // The lowest weight memory is m2 (weight 2). It must be pruned.
    const m7 = { id: 'm7', kind: 'praised' as const, turn: 7, weight: 3, summary: 'Praise 7' };
    addMemory(char, m7);

    expect(char.memories).toHaveLength(6);
    expect(char.memories.map((m) => m.id)).not.toContain('m2');
    expect(char.memories.map((m) => m.id)).toContain('m7');

    // Now all remaining memories have weight 3 or 4:
    // m1 (turn 1, wt 3), m3 (turn 3, wt 3), m4 (turn 4, wt 4), m5 (turn 5, wt 3), m6 (turn 6, wt 3), m7 (turn 7, wt 3).
    // Adding an 8th memory with weight 3 at turn 8 should prune m1 (oldest among lowest weight 3).
    const m8 = { id: 'm8', kind: 'rewarded' as const, turn: 8, weight: 3, summary: 'Reward 8' };
    addMemory(char, m8);

    expect(char.memories).toHaveLength(6);
    expect(char.memories.map((m) => m.id)).not.toContain('m1');
    expect(char.memories.map((m) => m.id)).toContain('m8');
  });

  it('memories decay deterministically over time and expire at weight 0', () => {
    let s = newGame(20);
    const elder = s.characters.find((c) => c.office === 'elder')!;
    elder.quirks = ['pious']; // non-vengeful
    elder.memories = [
      { id: 'm-decay', kind: 'rebuked', turn: s.turn, weight: 1, summary: 'A slight' },
    ];

    // Advance 4 seasons (1 year) through winter (turn 3)
    for (let i = 0; i < 4; i++) {
      s = reduce(s, { type: 'endSeason' });
    }

    const updatedElder = s.characters.find((c) => c.id === elder.id)!;
    // Memory with weight 1 decayed by 1 at winter and reached 0, so it expired
    expect(updatedElder.memories.some((m) => m.id === 'm-decay')).toBe(false);
  });

  it('vengeful advisors holding a grudge against a rival generate higher false accusation whisper frequency', () => {
    let standardWhisperCount = 0;
    let vengefulWhisperCount = 0;
    const trials = 100;

    for (let seed = 1; seed <= trials; seed++) {
      // Setup state with standard rival holding a grudge
      let s1 = newGame(seed);
      const c1 = s1.characters[0]!;
      const rival1 = s1.characters[1]!;
      c1.rivalId = rival1.id;
      c1.quirks = ['cautious']; // non-vengeful
      c1.traits.ambition = 50;
      c1.memories = [
        {
          id: `grudge-${seed}`,
          kind: 'credit_taken',
          targetId: rival1.id,
          turn: s1.turn,
          weight: 3,
          summary: `${rival1.name} took credit for my domain`,
        },
      ];
      s1 = reduce(s1, { type: 'endSeason' });
      if (
        s1.log.some(
          (l) =>
            l.kind === 'whisper' && l.characterId === c1.id && l.targetCharacterId === rival1.id,
        )
      ) {
        standardWhisperCount++;
      }

      // Setup state with vengeful rival holding a grudge
      let s2 = newGame(seed);
      const c2 = s2.characters[0]!;
      const rival2 = s2.characters[1]!;
      c2.rivalId = rival2.id;
      c2.quirks = ['vengeful'];
      c2.traits.ambition = 50;
      c2.memories = [
        {
          id: `grudge-${seed}`,
          kind: 'credit_taken',
          targetId: rival2.id,
          turn: s2.turn,
          weight: 3,
          summary: `${rival2.name} took credit for my domain`,
        },
      ];
      s2 = reduce(s2, { type: 'endSeason' });
      if (
        s2.log.some(
          (l) =>
            l.kind === 'whisper' && l.characterId === c2.id && l.targetCharacterId === rival2.id,
        )
      ) {
        vengefulWhisperCount++;
      }
    }

    // Vengeful advisor holding a grudge against their rival generates higher false accusation whispers
    expect(vengefulWhisperCount).toBeGreaterThan(standardWhisperCount);
  });

  it('a grudge makes its target a whisper target even without a designated rival', () => {
    let whispers = 0;
    for (let seed = 1; seed <= 100; seed++) {
      let s = newGame(seed);
      const c = s.characters[0]!;
      const target = s.characters[1]!;
      c.rivalId = null;
      c.quirks = ['vengeful'];
      c.traits.ambition = 50;
      c.memories = [
        {
          id: `grudge-${seed}`,
          kind: 'credit_taken',
          targetId: target.id,
          turn: s.turn,
          weight: 3,
          summary: `${target.name} took credit for my domain`,
        },
      ];
      s = reduce(s, { type: 'endSeason' });
      if (
        s.log.some(
          (l) =>
            l.kind === 'whisper' && l.characterId === c.id && l.targetCharacterId === target.id,
        )
      ) {
        whispers++;
      }
    }
    expect(whispers).toBeGreaterThan(0);
  });

  it('advisors acting alone, with no order from the ruler, form no trust or credit memories', () => {
    for (let seed = 1; seed <= 30; seed++) {
      let s = newGame(seed);
      for (const c of s.characters) c.memories = [];
      s = reduce(s, { type: 'endSeason' });
      for (const c of s.characters) {
        expect(c.memories.filter((m) => m.kind === 'credit_taken')).toEqual([]);
        expect(c.memories.some((m) => m.summary.startsWith('You trusted my counsel'))).toBe(false);
      }
    }
  });

  it('gratitude for an order follows the reported outcome, so the dossier never exposes a lie', () => {
    let checked = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let s = newGame(seed);
      for (const c of s.characters) c.memories = [];
      const p = s.pending.find((x) => !x.candidates);
      if (!p) continue;
      const delegate = s.characters.find((c) => c.alive)!;
      const optionId = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
      s = reduce(s, {
        type: 'order',
        order: { instanceId: p.instanceId, optionId, delegateId: delegate.id },
      });
      s = reduce(s, { type: 'endSeason' });
      const r = s.resolutions.find((x) => x.instanceId === p.instanceId);
      if (!r) continue;
      checked++;
      const trusted = s.characters
        .find((c) => c.id === r.delegateId)!
        .memories.some((m) => m.summary.startsWith('You trusted my counsel'));
      expect(trusted).toBe(r.reportedOutcome === 'success');
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('quirk data table drives behavior rather than hardcoded if (quirk === ...) chains', () => {
    // Verify each quirk is in QUIRKS data table and has declarative fields
    for (const q of ALL_QUIRKS) {
      const qDef = getQuirk(q);
      expect(qDef).toBeDefined();
      expect(qDef.id).toBe(q);
      expect(typeof qDef.label).toBe('string');
      expect(typeof qDef.hint).toBe('string');
    }

    expect(QUIRKS.proud.rebukeGrudgeWeightBonus).toBeGreaterThan(0);
    expect(QUIRKS.proud.rebukeLoyaltyDelta).toBeLessThan(0);
    expect(QUIRKS.vengeful.falseAccusationMultiplier).toBeGreaterThan(1);
    expect(QUIRKS['soft-hearted'].witnessBanishLoyaltyLoss).toBeGreaterThan(0);
    expect(QUIRKS.greedy.divertBonus).toBeGreaterThan(0);
    expect(QUIRKS.cautious.plotDiscontentModifier).toBeLessThan(0);
  });
});
