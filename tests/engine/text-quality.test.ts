import { describe, expect, it } from 'vitest';
import { type EnvironmentEventDef, getSetPiece } from '../../src/content/index.ts';
import { resolveEnvironment } from '../../src/engine/environment.ts';
import {
  clanMeetRng,
  clanName,
  newGame,
  reduce,
  refusedClansDrift,
  refuseJoin,
  triggerSetPiece,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { withRaider } from './withRaider.ts';

describe('text quality regressions', () => {
  it('logs environment event flavorText directly without outer presenter quote wrap (#439 #3)', () => {
    const state = newGame(42);
    const reporter = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;

    const ev: EnvironmentEventDef = {
      id: 'winter-freeze-test',
      title: 'The Great Frost',
      weight: 10,
      when: {},
      reporter: 'huntmaster',
      flavorText:
        '{presenter} rubs frostbitten knuckles over the dying hearth. "The cold came down from northern peaks."',
      effects: {},
    };

    resolveEnvironment(state, Rng.fromSeed(1), [ev]);

    const entry = state.log.find((l) => l.text.includes('rubs frostbitten knuckles'));
    expect(entry).toBeDefined();
    expect(entry?.kind).toBe('report');
    expect(entry?.characterId).toBe(reporter.id);
    expect(entry?.text).toBe(
      `${reporter.name} rubs frostbitten knuckles over the dying hearth. "The cold came down from northern peaks."`,
    );
    expect(entry?.text.startsWith(`${reporter.name}: "`)).toBe(false);
  });

  it('capitalizes clan and tribe names at sentence start in trading walk (#439 #4)', () => {
    const state = newGame(11, { clanCount: 4 });
    const clanId = Object.keys(state.clans.truth)[0]!;
    state.clans.truth[clanId]!.placeId = state.world.here;
    state.clans.truth[clanId]!.feeling = 10;
    state.clans.rivalId = undefined;
    state.clans.met = [clanId];
    state.setPiece = undefined;
    state.turn = 8;

    const def = getSetPiece('trading-meet');
    triggerSetPiece(state, clanMeetRng(state.seed, state.turn), def.id);
    expect(state.setPiece).toBeDefined();
    const afterOffer = reduce(state, {
      type: 'setPieceChoice',
      stepIndex: state.setPiece!.stepIndex,
      optionId: 'rite',
    });
    const afterWalk = reduce(afterOffer, {
      type: 'setPieceChoice',
      stepIndex: afterOffer.setPiece!.stepIndex,
      optionId: 'walk',
    });

    const walkLog = afterWalk.log.find((l) =>
      l.text.includes('You walked away from the trading meet.'),
    );
    expect(walkLog).toBeDefined();
    expect(walkLog?.text).toMatch(/You walked away from the trading meet\. [A-Z]/);

    const mem = afterWalk.clans.truth[clanId]!.memories.find((m) => m.kind === 'insult');
    expect(mem).toBeDefined();
    expect(mem?.summary).toMatch(/^[A-Z]/);
  });

  it('capitalizes clan names at sentence start in join requests and refused-clan drift (#439 #4)', () => {
    const state = newGame(22, { clanCount: 3 });
    const clanId = Object.keys(state.clans.truth).sort()[0]!;
    state.clans.truth[clanId]!.status = 'free';
    state.clans.truth[clanId]!.feeling = 90;
    state.clans.met = [clanId];
    state.clans.rivalId = undefined;

    refuseJoin(state, clanId);
    // Find a seed where refusedClansDrift triggers (REFUSAL_DRIFT_PCT)
    let drifted = false;
    for (let seed = 1; seed <= 50; seed++) {
      const copy = structuredClone(state);
      refusedClansDrift(copy, Rng.fromSeed(seed));
      const driftLog = copy.log.find((l) => l.text.includes('spurned by us'));
      if (driftLog) {
        expect(driftLog.text).toMatch(/^[A-Z]/);
        expect(driftLog.text.startsWith(`${clanName(copy, clanId).charAt(0).toUpperCase()}`)).toBe(
          true,
        );
        drifted = true;
        break;
      }
    }
    expect(drifted).toBe(true);
  });

  it('uses "Raiders struck at dawn." before the raider clan is met (#439 #5)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = withRaider(newGame(seed, { clanCount: 2 }));
      s.clans.met = [];
      s.rivalStrength = 95;
      for (let i = 0; i < 6 && s.status.kind === 'playing'; i++) {
        s = reduce(s, { type: 'endSeason' });
        const preContactRaid = s.log.find(
          (l) => l.kind === 'threat' && /struck at dawn|raided at dawn/i.test(l.text),
        );
        if (preContactRaid && !s.clans.met.includes(s.clans.rivalId!)) {
          expect(preContactRaid.text).toContain('Raiders struck at dawn.');
          expect(preContactRaid.text).not.toContain('The raiders raided at dawn.');
          return;
        }
      }
    }
    throw new Error('no pre-contact raid seen in 20 seeds');
  });
});
