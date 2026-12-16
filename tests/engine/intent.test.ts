import { describe, expect, it } from 'vitest';
import {
  BRIEFINGS,
  getBriefing,
  getIntent,
  INTENTS,
  type IntentId,
  isIntentId,
} from '../../src/content/index.ts';
import { intentIdSchema } from '../../src/content/schema.ts';
import {
  newGame,
  reduce,
  reportText,
  resolveOrder,
  SAVE_VERSION,
  upgradeSave,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Character, Pending, Resolution } from '../../src/engine/types.ts';

function stubRng(chances: boolean[], ints: number[] = []): { rng: Rng; draws: string[] } {
  const draws: string[] = [];
  let ci = 0;
  let ii = 0;
  const rng = {
    chance(pct: number) {
      draws.push(`chance(${pct})`);
      const v = chances[ci++];
      if (v === undefined) throw new Error(`Unexpected chance(${pct}) draw #${ci}`);
      return v;
    },
    int(min: number, max: number) {
      draws.push(`int(${min},${max})`);
      const v = ints[ii++];
      if (v === undefined) throw new Error(`Unexpected int(${min},${max}) draw #${ii}`);
      return v;
    },
    pick<T>(items: readonly T[]): T {
      draws.push(`pick(${items.length})`);
      return items[0]!;
    },
  } as unknown as Rng;
  return { rng, draws };
}

function makeDelegate(
  state: ReturnType<typeof newGame>,
  patch: Partial<Character> = {},
): Character {
  const c = state.characters[0]!;
  c.motivator = 'duty';
  c.quirks = [];
  c.traits.competence = 80;
  c.traits.honesty = 80;
  c.traits.loyalty = 80;
  c.traits.ambition = 20;
  c.fear = 0;
  c.favor = 20;
  c.load = 0;
  c.fatigue = 0;
  c.strain = 0;
  c.rein = 80;
  Object.assign(c, patch);
  return c;
}

const EXPECTED_TAGS: Record<string, Record<string, IntentId[]>> = {
  'bronze-smith': { free: ['learn-more'] },
  'winter-stores': { ration: ['feed-band'] },
  'marriage-alliance': { accept: ['keep-peace'] },
  sickness: { tend: ['protect-people'] },
  'young-warriors': { train: ['show-strength'], hunters: ['feed-band'] },
  'sacred-grove': { punish: ['keep-old-ways'] },
  'clan-gathering': { host: ['keep-peace'], demand: ['show-strength'] },
  'break-camp': { stay: ['keep-old-ways'], move: ['feed-band'] },
  'great-hunt': { far: ['feed-band'], near: ['feed-band'] },
  'stranger-traders': {
    trade: ['learn-more'],
    'drive-off': ['show-strength'],
    watch: ['learn-more'],
  },
  'rival-raid-plan': { strike: ['show-strength'], palisade: ['protect-people'] },
  'elders-teaching': {
    law: ['keep-old-ways'],
    clay: ['learn-more'],
    roots: ['learn-more'],
  },
  'planting-question': { sow: ['feed-band'], roam: ['keep-old-ways'] },
};

const CLAN_SEND_WORD_TAGS: Record<string, IntentId[]> = {
  gift: ['keep-peace'],
  warning: ['show-strength'],
  marriage: ['keep-peace'],
};

describe('orders carry intent (#417)', () => {
  it('defines the six intents, validates them, and rejects unknown ids', () => {
    expect(Object.keys(INTENTS)).toEqual([
      'feed-band',
      'keep-peace',
      'show-strength',
      'learn-more',
      'keep-old-ways',
      'protect-people',
    ]);
    for (const id of Object.keys(INTENTS) as IntentId[]) {
      expect(isIntentId(id)).toBe(true);
      expect(intentIdSchema.safeParse(id).success).toBe(true);
      expect(getIntent(id).label.length).toBeGreaterThan(0);
    }
    expect(isIntentId('bogus-intent')).toBe(false);
    expect(intentIdSchema.safeParse('bogus-intent').success).toBe(false);
  });

  it('tags the exact 26 options in BRIEFINGS and no others', () => {
    const seen = new Set<string>();
    for (const b of BRIEFINGS) {
      for (const o of b.options) {
        if (!o.serves) continue;
        for (const id of o.serves) {
          expect(isIntentId(id)).toBe(true);
        }
        if (b.id.startsWith('send-word-') && CLAN_SEND_WORD_TAGS[o.id]) {
          expect(o.serves).toEqual(CLAN_SEND_WORD_TAGS[o.id]);
          seen.add(`sendWord:${o.id}`);
          continue;
        }
        const expected = EXPECTED_TAGS[b.id]?.[o.id];
        expect(expected, `Unexpected serves on ${b.id}/${o.id}`).toBeDefined();
        expect(o.serves).toEqual(expected);
        seen.add(`${b.id}/${o.id}`);
      }
    }
    for (const [bid, opts] of Object.entries(EXPECTED_TAGS)) {
      for (const oid of Object.keys(opts)) {
        expect(seen.has(`${bid}/${oid}`), `Missing serves on ${bid}/${oid}`).toBe(true);
      }
    }
    for (const oid of Object.keys(CLAN_SEND_WORD_TAGS)) {
      expect(seen.has(`sendWord:${oid}`), `Missing sendWord serves on ${oid}`).toBe(true);
    }
  });

  it('refuses an order action with an unknown intent (state unchanged) and loads old saves', () => {
    const s = newGame(7);
    const p = s.pending[0]!;
    const b = getBriefing(p.briefingId);
    const opt = (p.options ?? b.options)[0]!;
    const delegate = s.characters[0]!;
    const bad = reduce(s, {
      type: 'order',
      order: {
        instanceId: p.instanceId,
        optionId: opt.id,
        delegateId: delegate.id,
        intent: 'not-an-intent' as IntentId,
      },
    });
    expect(bad).toBe(s);

    const valid = reduce(s, {
      type: 'order',
      order: {
        instanceId: p.instanceId,
        optionId: opt.id,
        delegateId: delegate.id,
        intent: 'feed-band',
      },
    });
    expect(valid.orders[0]?.intent).toBe('feed-band');

    // Old save without intent fields loads unchanged
    expect(SAVE_VERSION).toBe(3);
    const rawOld = JSON.parse(JSON.stringify(s));
    const upgradedOld = upgradeSave(rawOld);
    expect(upgradedOld).not.toBeNull();

    // Save with intent round-trips
    const rawNew = JSON.parse(JSON.stringify(valid));
    const upgradedNew = upgradeSave(rawNew);
    expect(upgradedNew?.orders[0]?.intent).toBe('feed-band');
  });

  it('narrows misunderstanding pool to options serving the intent, or falls back to all others', () => {
    const s = newGame(7);
    const b = getBriefing('elders-teaching');
    const pending: Pending = { briefingId: b.id, instanceId: 'p1', turn: s.turn };
    const delegate = makeDelegate(s, { office: b.options[0]!.delegates[0] });

    // Ordered 'law' (keep-old-ways); both 'clay' and 'roots' serve 'learn-more'.
    const { rng: rngNarrow } = stubRng(
      [false, false, false], // understand=false, divert=false, lie=false
      [10], // execution int -> success
    );
    const r1 = resolveOrder(s, rngNarrow, pending, 'law', delegate, b.options, true, 'learn-more');
    expect(r1.misunderstood).toBe(true);
    expect(['clay', 'roots']).toContain(r1.executedOptionId);
    expect(r1.intent).toBe('learn-more');

    // Ordered 'law', intent 'feed-band' -> no other option serves 'feed-band', falls back to all others
    const { rng: rngFallback } = stubRng([false, false, false], [10]);
    const r2 = resolveOrder(s, rngFallback, pending, 'law', delegate, b.options, true, 'feed-band');
    expect(r2.misunderstood).toBe(true);
    expect(r2.executedOptionId).not.toBe('law');
  });

  it('makes zero extra Rng draws without intent or when an initiative gate fails', () => {
    const s = newGame(7);
    const b = getBriefing('great-hunt');
    const pending: Pending = { briefingId: b.id, instanceId: 'p1', turn: s.turn };
    const delegate = makeDelegate(s, {
      office: b.options[0]!.delegates[0],
      traits: { competence: 60, honesty: 80, loyalty: 80, ambition: 20 },
      rein: 80,
    });

    // No intent, failure -> understand, divert, exec int, lie (no initiative draw)
    const { rng: rngNoIntent, draws: drawsNoIntent } = stubRng(
      [true, false, false], // understand=true, divert=false, lie=false
      [100], // execution int=100 -> failure (55 + 25 = 80 < 100)
    );
    const r1 = resolveOrder(s, rngNoIntent, pending, 'far', delegate, b.options, true);
    expect(r1.outcome).toBe('failure');
    expect(r1.adaptedToIntent).toBeUndefined();
    expect(drawsNoIntent).toEqual(['chance(86)', 'chance(0)', 'int(1,100)', 'chance(8)']);

    // With intent, but tight-reined (rein = 40 < 60) -> zero initiative draw
    const tightDelegate = makeDelegate(s, {
      office: b.options[0]!.delegates[0],
      traits: { competence: 60, honesty: 80, loyalty: 80, ambition: 20 },
      rein: 40,
    });
    const { rng: rngTight, draws: drawsTight } = stubRng([true, false, false], [100]);
    const r2 = resolveOrder(
      s,
      rngTight,
      pending,
      'far',
      tightDelegate,
      b.options,
      true,
      'feed-band',
    );
    expect(r2.outcome).toBe('failure');
    expect(r2.adaptedToIntent).toBeUndefined();
    expect(drawsTight).toEqual(['chance(86)', 'chance(0)', 'int(1,100)', 'chance(8)']);
  });

  it('triggers disciplined initiative when competent (>=60), loose-reined (>=60), failed, not diverted', () => {
    const s = newGame(7);
    const b = getBriefing('great-hunt');
    const pending: Pending = { briefingId: b.id, instanceId: 'p1', turn: s.turn };
    const delegate = makeDelegate(s, {
      office: b.options[0]!.delegates[0],
      traits: { competence: 60, honesty: 80, loyalty: 80, ambition: 20 },
      rein: 80,
    });

    // understand=true, divert=false, initiative=true, lie=false; exec int=100 -> failure -> adapted to partial
    // Formula: clamp(floor((60 + 80)/4) - 20, 0, 30) = clamp(35 - 20, 0, 30) = 15
    const { rng, draws } = stubRng([true, false, true, false], [100]);
    const r = resolveOrder(s, rng, pending, 'far', delegate, b.options, true, 'feed-band');
    expect(r.outcome).toBe('partial');
    expect(r.adaptedToIntent).toBe(true);
    expect(r.intent).toBe('feed-band');
    expect(draws).toContain('chance(15)');

    // Diverted delegate cannot adapt even with high competence and high rein
    const schemer = makeDelegate(s, {
      office: b.options[0]!.delegates[0],
      motivator: 'power',
      traits: { competence: 80, honesty: 80, loyalty: 10, ambition: 90 },
      rein: 80,
    });
    const { rng: rngDiverted } = stubRng(
      [true, true, false], // understand=true, divert=true, lie=false (no initiative draw!)
      [90], // partial/failure downgraded to failure
    );
    const rDiv = resolveOrder(
      s,
      rngDiverted,
      pending,
      'far',
      schemer,
      b.options,
      true,
      'feed-band',
    );
    expect(rDiv.diverted).toBe(true);
    expect(rDiv.outcome).toBe('failure');
    expect(rDiv.adaptedToIntent).toBeUndefined();
  });

  it('reportText names the intent in misunderstood, adapted, and diverted-and-lied cases, and is unchanged without intent', () => {
    const s = newGame(7);
    const c = s.characters[0]!;
    const b = getBriefing('great-hunt');
    const base: Resolution = {
      turn: s.turn,
      instanceId: 'p1',
      briefingId: b.id,
      orderedOptionId: 'far',
      executedOptionId: 'near',
      delegateId: c.id,
      misunderstood: true,
      diverted: false,
      outcome: 'success',
      reportedOutcome: 'success',
      lied: false,
      trueEffects: { resources: {} },
      reportedEffects: { resources: {} },
      exposed: false,
    };

    const plainMisunderstood = reportText(s, base, c, b.options);
    expect(plainMisunderstood).toContain('Just as you commanded.');

    const intentMisunderstood = reportText(s, { ...base, intent: 'feed-band' }, c, b.options);
    expect(intentMisunderstood).toContain('You wanted to feed the band; I took this as the way.');
    expect(intentMisunderstood).not.toContain('Just as you commanded.');

    const adapted = reportText(
      s,
      {
        ...base,
        executedOptionId: 'far',
        misunderstood: false,
        outcome: 'partial',
        reportedOutcome: 'partial',
        intent: 'feed-band',
        adaptedToIntent: true,
      },
      c,
      b.options,
    );
    expect(adapted).toContain('I changed the plan to feed the band.');

    const divertedLied = reportText(
      s,
      {
        ...base,
        executedOptionId: 'far',
        misunderstood: false,
        diverted: true,
        outcome: 'failure',
        reportedOutcome: 'success',
        lied: true,
        intent: 'feed-band',
      },
      c,
      b.options,
    );
    expect(divertedLied).toContain('I did that to feed the band.');
  });
});
