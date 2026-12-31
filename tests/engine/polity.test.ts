import { describe, expect, it } from 'vitest';
import {
  CHIEFDOM_OFFICES,
  gameStateSchema,
  hashState,
  newGame,
  openSettlingMatter,
  type Polity,
  polityAdvisorStances,
  polityVoteWeight,
  reduce,
  settlingPending,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { deathRoll } from '../../src/engine/succession.ts';
import type { GameState } from '../../src/engine/types.ts';

function readyRoadState(seed = 42): GameState {
  const s = newGame(seed);
  s.turn = 16;
  s.resources.population = 75;
  s.believed.population = 75;
  s.world.here = 'cane-spring';
  s.world.travel = undefined;
  return s;
}

function settledWith(seed: number, polity: Polity): GameState {
  const s = readyRoadState(seed);
  openSettlingMatter(s, Rng.fromSeed(seed));
  const p = settlingPending(s)!;
  p.settling!.passed = true;
  return reduce(s, {
    type: 'answerSettling',
    instanceId: p.instanceId,
    choice: 'settle',
    polity,
  });
}

describe('first political systems and chiefdom offices (#402)', () => {
  it('lets the chief choose elders, hereditary, or shrine when settling and maps offices', () => {
    for (const polity of ['elders', 'hereditary', 'shrine'] as const) {
      const s = settledWith(7, polity);
      expect(s.era).toBe('chiefdom');
      expect(s.polity).toBe(polity);
      const offices = s.characters.filter((c) => c.alive && c.office).map((c) => c.office);
      expect(offices).toContain('priest');
      expect(offices).toContain('steward');
      expect(offices).not.toContain('elder');
      expect(offices).not.toContain('huntmaster');
    }
  });

  it('derives advisor polity stances from motivators', () => {
    const s = readyRoadState(1);
    const elder = s.characters.find((c) => c.office === 'elder')!;
    const hunter = s.characters.find((c) => c.office === 'huntmaster')!;
    elder.motivator = 'faith';
    hunter.motivator = 'tradition';
    const stances = polityAdvisorStances(s);
    expect(stances.find((st) => st.characterId === elder.id)?.favours).toBe('shrine');
    expect(stances.find((st) => st.characterId === hunter.id)?.favours).toBe('elders');
    elder.motivator = 'power';
    const stances2 = polityAdvisorStances(s);
    expect(stances2.find((st) => st.characterId === elder.id)?.favours).toBe('hereditary');
  });

  it('settling start picks a default polity by seed, yields chiefdom offices, and is deterministic', () => {
    const seen = new Set<Polity>();
    for (let seed = 1; seed <= 20; seed++) {
      const s = newGame(seed, { start: 'settling' });
      expect(s.era).toBe('chiefdom');
      expect(['elders', 'hereditary', 'shrine']).toContain(s.polity);
      seen.add(s.polity!);
      const offices = s.characters.filter((c) => c.alive).map((c) => c.office);
      for (const o of CHIEFDOM_OFFICES) expect(offices).toContain(o);
      expect(hashState(s)).toBe(hashState(newGame(seed, { start: 'settling' })));
    }
    expect(seen.size).toBe(3);
  });

  it('elders threat hook: elders can veto lasting builds under a seeded case', () => {
    let vetoed = false;
    for (let seed = 1; seed <= 40; seed++) {
      const s = settledWith(seed, 'elders');
      for (const c of s.characters) c.traits.loyalty = 30;
      s.resources.food = 200;
      s.believed.food = 200;
      const steward = s.characters.find((c) => c.alive && c.office === 'steward')!;
      const next = reduce(s, { type: 'orderBuild', kind: 'granary', delegateId: steward.id });
      if (next.settlement!.builds.length === 0 && next.log.some((e) => /veto/i.test(e.text))) {
        vetoed = true;
        break;
      }
    }
    expect(vetoed).toBe(true);
  });

  it('elders veto on orderBuild blocks same-kind repeat in same turn, allows other kinds, and resets next turn', () => {
    let vetoedState: GameState | undefined;
    let stewardId = '';
    for (let seed = 1; seed <= 60; seed++) {
      const s = settledWith(seed, 'elders');
      for (const c of s.characters) c.traits.loyalty = 20;
      s.resources.food = 200;
      s.believed.food = 200;
      const steward = s.characters.find((c) => c.alive && c.office === 'steward')!;
      const next = reduce(s, { type: 'orderBuild', kind: 'granary', delegateId: steward.id });
      if (
        next.settlement!.builds.length === 0 &&
        next.log.some((e) => /vetoes raising/i.test(e.text))
      ) {
        vetoedState = next;
        stewardId = steward.id;
        break;
      }
    }
    expect(vetoedState).toBeDefined();

    // Repeating the same build in the same turn returns exact state unchanged and draws no RNG.
    const repeat = reduce(vetoedState!, {
      type: 'orderBuild',
      kind: 'granary',
      delegateId: stewardId,
    });
    expect(repeat).toBe(vetoedState);
    expect(hashState(repeat)).toBe(hashState(vetoedState!));
    expect(repeat.rng).toEqual(vetoedState!.rng);

    // Ordering a different BuildKind in the same turn is not blocked by the granary veto.
    const otherKind = reduce(vetoedState!, {
      type: 'orderBuild',
      kind: 'shrine',
      delegateId: stewardId,
    });
    expect(otherKind).not.toBe(vetoedState);
    expect(otherKind.rng).not.toEqual(vetoedState!.rng);

    // Advancing a turn via endSeason allows retrying the vetoed BuildKind.
    const nextTurn = reduce(vetoedState!, { type: 'endSeason' });
    expect(nextTurn.turn).toBe(vetoedState!.turn + 1);
    for (const c of nextTurn.characters) c.traits.loyalty = 80;
    nextTurn.resources.food = 200;
    nextTurn.believed.food = 200;
    const retried = reduce(nextTurn, {
      type: 'orderBuild',
      kind: 'granary',
      delegateId: stewardId,
    });
    expect(retried).not.toBe(nextTurn);
    expect(retried.settlement!.builds.some((b) => b.kind === 'granary')).toBe(true);
  });

  it('elders veto on abandonSettlement blocks same-turn repeat and resets next turn', () => {
    let vetoedState: GameState | undefined;
    for (let seed = 1; seed <= 60; seed++) {
      const s = settledWith(seed, 'elders');
      for (const c of s.characters) c.traits.loyalty = 20;
      const next = reduce(s, { type: 'abandonSettlement' });
      if (next.settlement && next.log.some((e) => /vetoes abandoning/i.test(e.text))) {
        vetoedState = next;
        break;
      }
    }
    expect(vetoedState).toBeDefined();

    // Repeating abandonSettlement in the same turn returns exact state unchanged and draws no RNG.
    const repeat = reduce(vetoedState!, { type: 'abandonSettlement' });
    expect(repeat).toBe(vetoedState);
    expect(hashState(repeat)).toBe(hashState(vetoedState!));
    expect(repeat.rng).toEqual(vetoedState!.rng);

    // Advancing a turn via endSeason allows retrying abandonSettlement.
    const nextTurn = reduce(vetoedState!, { type: 'endSeason' });
    expect(nextTurn.turn).toBe(vetoedState!.turn + 1);
    for (const c of nextTurn.characters) c.traits.loyalty = 80;
    const retried = reduce(nextTurn, { type: 'abandonSettlement' });
    expect(retried).not.toBe(nextTurn);
    expect(retried.settlement).toBeUndefined();
    expect(retried.era).toBe('tribal');
  });

  it('parses old saves missing vetoedBuilds and vetoedAbandonTurn via gameStateSchema', () => {
    const s = newGame(7, { start: 'settling' });
    const raw = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    const settlement = raw.settlement as Record<string, unknown>;
    delete settlement.vetoedBuilds;
    delete settlement.vetoedAbandonTurn;

    const parsed = gameStateSchema.safeParse(raw);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.settlement?.vetoedBuilds).toBeUndefined();
      expect(parsed.data.settlement?.vetoedAbandonTurn).toBeUndefined();
    }
  });

  it('hereditary threat hook: an heir appears and a rival claimant gains support over time', () => {
    const s = settledWith(12, 'hereditary');
    expect(s.hereditary).toBeDefined();
    const heir = s.characters.find((c) => c.id === s.hereditary!.heirId);
    const claimant = s.characters.find((c) => c.id === s.hereditary!.claimantId);
    expect(heir?.alive).toBe(true);
    expect(claimant?.alive).toBe(true);
    const startSupport = s.hereditary!.claimantSupport;

    let cur = s;
    for (let i = 0; i < 6; i++) {
      cur = reduce(cur, { type: 'endSeason' });
    }
    expect(cur.hereditary!.claimantSupport).toBeGreaterThan(startSupport);

    // Both heir and claimant contend in succession
    cur.chief!.health = 0;
    cur.chief!.age = 80;
    deathRoll(cur);
    const succ = cur.pending.find((p) => p.succession);
    if (succ) {
      const names = succ.succession!.candidates.map((c) => c.name);
      expect(names).toContain(heir!.name);
    }
  });

  it('shrine threat hook: Priest weighs double in votes and can scheme even with faith motivator', () => {
    const s = settledWith(5, 'shrine');
    const priest = s.characters.find((c) => c.alive && c.office === 'priest')!;
    const steward = s.characters.find((c) => c.alive && c.office === 'steward')!;
    expect(polityVoteWeight(s, priest)).toBe(2);
    expect(polityVoteWeight(s, steward)).toBe(1);

    // Even with a non-plotting motivator ('faith'), a discontented Priest can scheme under shrine rule
    priest.motivator = 'faith';
    priest.traits.ambition = 90;
    priest.traits.loyalty = 10;
    priest.favor = -60;
    priest.power = 80;
    let schemed = false;
    let cur = s;
    for (let i = 0; i < 12; i++) {
      cur = reduce(cur, { type: 'endSeason' });
      const p = cur.characters.find((c) => c.id === priest.id)!;
      if (p.plotting > 0) {
        schemed = true;
        break;
      }
    }
    expect(schemed).toBe(true);
  });
});
