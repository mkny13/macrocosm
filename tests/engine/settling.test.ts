import { describe, expect, it } from 'vitest';
import { hashState, newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import {
  openSettlingMatter,
  settlingConditions,
  settlingPending,
} from '../../src/engine/settling.ts';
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

describe('settling decision', () => {
  it('offers settling only when all named conditions hold', () => {
    const base = readyRoadState(1);
    expect(settlingConditions(base)).toBe(true);

    // Already settled
    const settled = readyRoadState(1);
    settled.era = 'chiefdom';
    expect(settlingConditions(settled)).toBe(false);

    // Travelling
    const travelling = readyRoadState(1);
    travelling.world.travel = {
      to: 'freshwater-sea',
      seasonsLeft: 1,
      leaderId: travelling.characters[0]!.id,
    };
    expect(settlingConditions(travelling)).toBe(false);

    // Population below threshold
    const small = readyRoadState(1);
    small.resources.population = 50;
    expect(settlingConditions(small)).toBe(false);

    // Too early on the road
    const early = readyRoadState(1);
    early.turn = 4;
    expect(settlingConditions(early)).toBe(false);

    // Poor water / barren land
    const barren = readyRoadState(1);
    barren.world.here = 'salt-flats';
    expect(settlingConditions(barren)).toBe(false);

    const dry = readyRoadState(1);
    dry.world.here = 'gazelle-steppe';
    expect(settlingConditions(dry)).toBe(false);
  });

  it('can pass or fail the council vote depending on seed and council', () => {
    let passedSeed: number | null = null;
    let failedSeed: number | null = null;
    for (let seed = 1; seed <= 100; seed++) {
      const s = readyRoadState(seed);
      openSettlingMatter(s, Rng.fromSeed(seed));
      const p = settlingPending(s);
      expect(p).toBeDefined();
      expect(p!.settling!.stances.length).toBeGreaterThan(0);
      if (p!.settling!.passed && passedSeed === null) passedSeed = seed;
      if (!p!.settling!.passed && failedSeed === null) failedSeed = seed;
      if (passedSeed !== null && failedSeed !== null) break;
    }
    expect(passedSeed).not.toBeNull();
    expect(failedSeed).not.toBeNull();
  });

  it('sets era chiefdom and settlement when settled, and respects drop cooldown', () => {
    const s = readyRoadState(7);
    openSettlingMatter(s, Rng.fromSeed(7));
    const p = settlingPending(s)!;
    // Drop first
    const dropped = reduce(s, {
      type: 'answerSettling',
      instanceId: p.instanceId,
      choice: 'drop',
    });
    expect(dropped.era).toBe('tribal');
    expect(settlingPending(dropped)).toBeUndefined();
    expect(settlingConditions(dropped)).toBe(false);

    // Cooldown expires after 4 turns
    const later = { ...dropped, turn: dropped.turn + 4 };
    expect(settlingConditions(later)).toBe(true);

    // Now find a passed vote and settle
    let settledState: GameState | null = null;
    for (let seed = 1; seed <= 50; seed++) {
      const cand = readyRoadState(seed);
      openSettlingMatter(cand, Rng.fromSeed(seed));
      const cp = settlingPending(cand)!;
      if (!cp.settling!.passed) continue;
      // Reject invalid 'force' when passed
      expect(
        reduce(cand, { type: 'answerSettling', instanceId: cp.instanceId, choice: 'force' }),
      ).toBe(cand);
      settledState = reduce(cand, {
        type: 'answerSettling',
        instanceId: cp.instanceId,
        choice: 'settle',
      });
      break;
    }
    expect(settledState).not.toBeNull();
    expect(settledState!.era).toBe('chiefdom');
    expect(settledState!.settlement).toMatchObject({ sinceTurn: 16, placeId: 'cane-spring' });
    expect(settlingPending(settledState!)).toBeUndefined();
  });

  it('forcing raises split odds over 200 seeds', () => {
    let votedSplits = 0;
    let forcedSplits = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const sVote = readyRoadState(seed);
      openSettlingMatter(sVote, Rng.fromSeed(seed));
      const pVote = settlingPending(sVote)!;
      pVote.settling!.passed = true;
      pVote.settling!.forWeight = 60;
      pVote.settling!.againstWeight = 20;
      const afterVote = reduce(sVote, {
        type: 'answerSettling',
        instanceId: pVote.instanceId,
        choice: 'settle',
      });
      if (afterVote.resources.population < sVote.resources.population) votedSplits++;

      const sForce = readyRoadState(seed);
      openSettlingMatter(sForce, Rng.fromSeed(seed));
      const pForce = settlingPending(sForce)!;
      pForce.settling!.passed = false;
      pForce.settling!.forWeight = 20;
      pForce.settling!.againstWeight = 60;
      const afterForce = reduce(sForce, {
        type: 'answerSettling',
        instanceId: pForce.instanceId,
        choice: 'force',
      });
      if (afterForce.resources.population < sForce.resources.population) forcedSplits++;
    }
    expect(forcedSplits).toBeGreaterThan(votedSplits);
  });

  it('all four split outcomes are reachable and leavers become a clan with a grudge', () => {
    const seen = new Set<string>();
    let clanWithGrudgeVerified = false;
    for (let seed = 1; seed <= 300; seed++) {
      const s = readyRoadState(seed);
      openSettlingMatter(s, Rng.fromSeed(seed));
      const p = settlingPending(s)!;
      p.settling!.passed = false;
      const prevClanIds = new Set(Object.keys(s.clans.truth));
      const next = reduce(s, {
        type: 'answerSettling',
        instanceId: p.instanceId,
        choice: 'force',
      });
      const outcome = next.log.find((e) => e.kind === 'era')?.text ?? '';
      const popLost = s.resources.population - next.resources.population;
      if (popLost === 0) seen.add('none');
      else if (popLost <= 10) seen.add('few');
      else if (popLost <= 20) seen.add('faction');
      else seen.add('bitter');

      if (popLost > 0 && !clanWithGrudgeVerified) {
        const newIds = Object.keys(next.clans.truth).filter((id) => !prevClanIds.has(id));
        expect(newIds.length).toBe(1);
        const newId = newIds[0]!;
        const clan = next.clans.truth[newId]!;
        expect(clan.size).toBe(popLost);
        expect(clan.feeling).toBeLessThan(0);
        expect(clan.memories.some((m) => m.kind === 'refusal')).toBe(true);
        expect(next.clans.met).toContain(newId);
        expect(outcome.length).toBeGreaterThan(0);
        clanWithGrudgeVerified = true;
      }
      if (seen.size === 4 && clanWithGrudgeVerified) break;
    }
    expect(seen).toEqual(new Set(['none', 'few', 'faction', 'bitter']));
    expect(clanWithGrudgeVerified).toBe(true);
  });

  it('never makes a coup certain on settling even under maximum coup pressure', () => {
    let nonCoupCount = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const s = readyRoadState(seed);
      s.resources.cohesion = 0;
      for (const c of s.characters) {
        c.power = 100;
        c.traits.ambition = 100;
        c.traits.loyalty = 0;
        c.favor = -100;
        c.plotting = 5;
        c.motivator = 'power';
      }
      openSettlingMatter(s, Rng.fromSeed(seed));
      const p = settlingPending(s)!;
      p.settling!.passed = false;
      for (const st of p.settling!.stances) st.vote = 'against';
      const next = reduce(s, {
        type: 'answerSettling',
        instanceId: p.instanceId,
        choice: 'force',
      });
      if (!next.pending.some((x) => x.crisis)) nonCoupCount++;
    }
    expect(nonCoupCount).toBeGreaterThan(0);
  });

  it('is deterministic for the same seed and choice', () => {
    const run = (seed: number) => {
      const s = readyRoadState(seed);
      openSettlingMatter(s, Rng.fromSeed(seed));
      const p = settlingPending(s)!;
      return hashState(
        reduce(s, {
          type: 'answerSettling',
          instanceId: p.instanceId,
          choice: p.settling!.passed ? 'settle' : 'force',
        }),
      );
    };
    expect(run(42)).toBe(run(42));
    expect(run(99)).toBe(run(99));
  });
});
