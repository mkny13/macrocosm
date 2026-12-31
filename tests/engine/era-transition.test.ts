import { describe, expect, it } from 'vitest';
import {
  createAppointmentPending,
  deathRoll,
  getNeighbors,
  newGame,
  reduce,
  successionPending,
  yearOfState,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { openSettlingMatter } from '../../src/engine/settling.ts';
import { playGame, sensibleBot } from '../../src/sim/bots.ts';

function withStartJourney(seed = 11) {
  const s = newGame(seed, { start: 'settling' });
  const regent = s.characters.find((c) => c.alive)!;
  const targetPlaceId = Object.keys(s.world.places).find((id) => id !== s.settlement!.placeId)!;
  return reduce(s, {
    type: 'startJourney',
    target: { kind: 'place', placeId: targetPlaceId },
    regentId: regent.id,
  });
}

describe('era transitions and journey/year invariants (#565)', () => {
  it('answerSettling clears same-season move orders and world.travel so the band stays at its settlement', () => {
    let s = newGame(30);
    // Find a pending with a move: option, or attach one via a pitch briefing
    const neighbor = getNeighbors(s.world.here)[0]!;
    const delegate = s.characters.find((c) => c.alive)!;
    const movePending = {
      briefingId: s.pending[0]!.briefingId,
      instanceId: 'b900',
      turn: s.turn,
      options: [
        {
          id: `move:${neighbor}`,
          label: 'March onward',
          clarity: 100,
          difficulty: 0,
          delegates: [delegate.office!],
          tempts: [],
          offends: [],
          success: {},
          partial: {},
          failure: {},
          done: 'marched onward',
        },
      ],
    };
    s.pending.push(movePending);
    s = reduce(s, {
      type: 'order',
      order: { instanceId: 'b900', optionId: `move:${neighbor}`, delegateId: delegate.id },
    });
    expect(s.orders.some((o) => o.optionId.startsWith('move:'))).toBe(true);

    // Propose settling and accept it in the same season
    s.world.places[s.world.here]!.traits = { game: 70, water: 90, shelter: 80, danger: 10 };
    s.resources.cohesion = 80;
    s.resources.population = 80;
    openSettlingMatter(s, Rng.fromSeed(30));
    const sp = s.pending.find((p) => p.settling)!;
    sp.settling!.passed = true;

    s = reduce(s, {
      type: 'answerSettling',
      instanceId: sp.instanceId,
      choice: 'settle',
      polity: 'elders',
    });

    expect(s.era).toBe('chiefdom');
    expect(s.settlement).toBeDefined();
    expect(s.world.travel).toBeUndefined();
    expect(s.orders.some((o) => o.optionId.startsWith('move:'))).toBe(false);

    // Advancing the season must not march the band away from its settlement
    s = reduce(s, { type: 'endSeason' });
    expect(s.world.here).toBe(s.settlement!.placeId);
    expect(s.world.travel).toBeUndefined();
  });

  it('abandonSettlement clears an active journey and stops the regent from acting', () => {
    let s = withStartJourney(11);
    expect(s.journey).toBeDefined();

    // Ensure elders polity is not used or elders do not veto
    s.polity = 'shrine';
    s = reduce(s, { type: 'abandonSettlement' });

    expect(s.era).toBe('tribal');
    expect(s.settlement).toBeUndefined();
    expect(s.journey).toBeUndefined();

    // Next season should not have an active journey
    s = reduce(s, { type: 'endSeason' });
    expect(s.journey).toBeUndefined();
  });

  it('answerSuccession clears the dead chief journey when installing the successor', () => {
    let s = withStartJourney(11);
    expect(s.journey).toBeDefined();

    // Force a death roll
    s.chief!.age = 90;
    s.chief!.health = 0;
    for (let i = 0; i < 20 && !successionPending(s); i++) {
      s.turn += 1;
      deathRoll(s);
    }
    const sp = successionPending(s);
    expect(sp).toBeDefined();

    s = reduce(s, { type: 'answerSuccession', instanceId: sp!.instanceId, speakFor: 0 });
    expect(s.journey).toBeUndefined();
  });

  it('yearOfState never decreases when abandoning a settlement', () => {
    let s = newGame(7, { start: 'settling' });
    s.polity = 'shrine';
    // Advance 20 beats (10 settled years vs 5 tribal years on raw turn)
    for (let i = 0; i < 20; i++) {
      s.pending = [];
      s = reduce(s, { type: 'endSeason' });
      if (s.status.kind !== 'playing') break;
    }
    const yearBefore = yearOfState(s);
    expect(yearBefore).toBeGreaterThan(Math.floor(s.turn / 4) + 1);

    s = reduce(s, { type: 'abandonSettlement' });
    expect(s.era).toBe('tribal');
    expect(yearOfState(s)).toBeGreaterThanOrEqual(yearBefore);
  });

  it('drops old-era appointment pendings on era transition', () => {
    let s = newGame(5);
    createAppointmentPending(s, Rng.fromSeed(5), 'warleader');
    expect(s.pending.some((p) => p.briefingId === 'appoint-warleader')).toBe(true);

    s.world.places[s.world.here]!.traits = { game: 70, water: 90, shelter: 80, danger: 10 };
    s.resources.cohesion = 80;
    s.resources.population = 80;
    openSettlingMatter(s, Rng.fromSeed(5));
    const sp = s.pending.find((p) => p.settling)!;
    sp.settling!.passed = true;

    s = reduce(s, {
      type: 'answerSettling',
      instanceId: sp.instanceId,
      choice: 'settle',
      polity: 'shrine',
    });
    expect(s.era).toBe('chiefdom');
    expect(s.pending.some((p) => p.briefingId === 'appoint-warleader')).toBe(false);
  });

  it('preserves monotonic yearOfState and settlement location invariants across seeded settle/abandon bot runs', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let state = newGame(seed);
      let prevYear = yearOfState(state);
      let abandonedOnce = false;
      let settledBeats = 0;

      for (let step = 0; step < 80 && state.status.kind === 'playing'; step++) {
        // Play one season via sensibleBot
        const { actions } = playGame(state, sensibleBot, seed + step * 100, 1);
        for (const a of actions) {
          state = reduce(state, a);
          const curYear = yearOfState(state);
          expect(curYear, `seed ${seed} step ${step} year decreased`).toBeGreaterThanOrEqual(
            prevYear,
          );
          prevYear = curYear;

          if (state.settlement) {
            expect(state.world.here, `seed ${seed} step ${step} moved off settlement`).toBe(
              state.settlement.placeId,
            );
            expect(state.world.travel, `seed ${seed} step ${step} travelling while settled`).toBeUndefined();
          }
        }

        if (state.era === 'chiefdom' && state.settlement) {
          settledBeats++;
          if (!abandonedOnce && settledBeats >= 4) {
            state.polity = 'shrine';
            state = reduce(state, { type: 'abandonSettlement' });
            abandonedOnce = true;
            const curYear = yearOfState(state);
            expect(curYear, `seed ${seed} abandon year decreased`).toBeGreaterThanOrEqual(prevYear);
            prevYear = curYear;
          }
        }
      }
    }
  });
});
