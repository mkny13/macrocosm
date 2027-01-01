import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import { ALL_OFFICES } from '../../src/engine/characters.ts';
import {
  CHIEFDOM_OFFICES,
  createAppointmentPending,
  effectiveCompetence,
  generateCandidates,
  hashState,
  newGame,
  reduce,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Action, Office } from '../../src/engine/types.ts';
import { favouriteBot, playGame, randomBot, sensibleBot } from '../../src/sim/bots.ts';
import { withRaider } from './withRaider.ts';

describe('Political appointments (issue #41)', () => {
  describe('generateCandidates', () => {
    it('generates 2 or 3 candidates with diverse backers and impression phrases', () => {
      const rng = Rng.fromSeed(42);
      const state = newGame(42);
      const candidates = generateCandidates(rng, state, 'warleader', 3);

      expect(candidates).toHaveLength(3);
      for (const cand of candidates) {
        expect(cand.id).toMatch(/^cand-/);
        expect(cand.name).toBeTruthy();
        expect(cand.office).toBe('warleader');
        expect(cand.traits.competence).toBeGreaterThanOrEqual(0);
        expect(cand.traits.competence).toBeLessThanOrEqual(100);
        expect(cand.traits.loyalty).toBeGreaterThanOrEqual(0);
        expect(cand.traits.loyalty).toBeLessThanOrEqual(100);
        expect(typeof cand.motivator).toBe('string');
        expect(cand.backer).toBeDefined();
        expect(['advisor', 'faction']).toContain(cand.backer.kind);
        expect(cand.backer.name).toBeTruthy();
        expect(Array.isArray(cand.impressions)).toBe(true);
        expect(cand.impressions.length).toBeGreaterThanOrEqual(1);
        expect(cand.impressions.length).toBeLessThanOrEqual(2);
      }

      // Check backers are distinct when possible
      const backerKeys = candidates.map((c) =>
        c.backer.kind === 'advisor' ? `adv:${c.backer.id}` : `fac:${c.backer.id}`,
      );
      expect(new Set(backerKeys).size).toBe(3);
    });

    it('generates candidates deterministically from Rng', () => {
      const state1 = newGame(10);
      const state2 = newGame(10);
      const cand1 = generateCandidates(Rng.fromSeed(99), state1, 'elder', 2);
      const cand2 = generateCandidates(Rng.fromSeed(99), state2, 'elder', 2);
      expect(cand1).toEqual(cand2);
    });
  });

  describe('vacancy lifecycle on banishment', () => {
    it('leaves office vacant and creates a pending appointment briefing instead of immediate spawn', () => {
      let state = newGame(5);
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      expect(elder).toBeDefined();

      // Banish the elder
      state = reduce(state, { type: 'treat', characterId: elder.id, treatment: 'banish' });

      // Elder is no longer alive
      expect(state.characters.some((c) => c.id === elder.id && c.alive)).toBe(false);

      // Office is VACANT: no living character holds 'elder'
      const livingElder = state.characters.find((c) => c.office === 'elder' && c.alive);
      expect(livingElder).toBeUndefined();

      // An appointment briefing is pending with 2-3 candidates
      const pendingAppoint = state.pending.find(
        (p) => p.office === 'elder' || p.briefingId === 'appoint-elder',
      );
      expect(pendingAppoint).toBeDefined();
      expect(pendingAppoint?.candidates).toBeDefined();
      expect(pendingAppoint!.candidates!.length).toBeGreaterThanOrEqual(2);
      expect(pendingAppoint!.candidates!.length).toBeLessThanOrEqual(3);
    });
  });

  describe('vacancy lifecycle on failed coup', () => {
    it('creates an appointment briefing and leaves office vacant when coup plotter dies', () => {
      let state = newGame(7);
      const hunter = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      // Make elder loyal and strong so council defense crushes the coup
      elder.traits.loyalty = 90;
      elder.power = 80;
      elder.plotting = 0;

      // Artificially trigger coup condition for hunter with low power
      hunter.motivator = 'power';
      hunter.traits.ambition = 90;
      hunter.traits.loyalty = 10;
      hunter.favor = -50;
      hunter.plotting = 4;
      hunter.power = 5;
      state.resources.cohesion = 80;

      state = reduce(state, { type: 'endSeason' });

      // Hunter died in failed coup
      expect(state.characters.some((c) => c.id === hunter.id && c.alive)).toBe(false);
      // Office of huntmaster is vacant
      expect(state.characters.some((c) => c.office === 'huntmaster' && c.alive)).toBe(false);

      // Pending appointment exists for huntmaster
      const appoint = state.pending.find(
        (p) => p.office === 'huntmaster' || p.briefingId === 'appoint-huntmaster',
      );
      expect(appoint).toBeDefined();
      expect(appoint?.candidates?.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('vacancy lifecycle on dynamic office arrival', () => {
    it('creates an appointment briefing and leaves office vacant when an office arrives', () => {
      let state = withRaider(newGame(3));
      expect(state.characters.some((c) => c.office === 'warleader')).toBe(false);

      // Trigger threat threshold for warleader arrival
      state.rivalStrength = 18;
      state = reduce(state, { type: 'endSeason' });

      // War leader office has NOT immediately spawned a character
      expect(state.characters.some((c) => c.office === 'warleader' && c.alive)).toBe(false);

      // Instead, an appointment briefing is pending
      const appoint = state.pending.find(
        (p) => p.office === 'warleader' || p.briefingId === 'appoint-warleader',
      );
      expect(appoint).toBeDefined();
      expect(appoint?.candidates?.length).toBeGreaterThanOrEqual(2);

      // Arrival court log announces required appointment without claiming someone joined
      const arrivalLogs = state.log.filter(
        (l) => l.kind === 'court' && l.text.includes('War Leader'),
      );
      expect(arrivalLogs.length).toBeGreaterThan(0);
      for (const log of arrivalLogs) {
        expect(log.text).toContain('The council must appoint a War Leader');
        expect(log.text).not.toContain('joins your council');
        expect(log.text).not.toContain('steps forward');
        expect(log.text).not.toContain('Your advisor');
        expect(log.characterId).toBeUndefined();
      }
    });
  });

  describe('appointment action execution', () => {
    it('appoints the candidate, grants loyalty bonus, shifts backer favor, and fills office', () => {
      let state = newGame(12);
      const target = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
      state = reduce(state, { type: 'treat', characterId: target.id, treatment: 'banish' });

      const appoint = state.pending.find(
        (p) => p.office === 'huntmaster' || p.briefingId === 'appoint-huntmaster',
      )!;
      expect(appoint).toBeDefined();
      const candidates = appoint.candidates!;
      expect(candidates.length).toBeGreaterThanOrEqual(2);

      const chosen = candidates[0]!;
      const chosenBacker = chosen.backer;

      // Note initial favor / cohesion
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      const initialElderFavor = elder.favor;
      const initialCohesion = state.resources.cohesion;

      // Execute appointment
      state = reduce(state, {
        type: 'appoint',
        instanceId: appoint.instanceId,
        candidateId: chosen.id,
      });

      // Office is now filled
      const newHuntmaster = state.characters.find((c) => c.office === 'huntmaster' && c.alive);
      expect(newHuntmaster).toBeDefined();
      expect(newHuntmaster?.name).toBe(chosen.name);
      // Appointed advisor received starting loyalty bonus (+5 to +10)
      expect(newHuntmaster!.traits.loyalty).toBeGreaterThanOrEqual(chosen.traits.loyalty + 5);
      expect(newHuntmaster!.traits.loyalty).toBeLessThanOrEqual(
        Math.min(100, chosen.traits.loyalty + 10),
      );

      // Appointment briefing is removed from pending
      expect(state.pending.some((p) => p.instanceId === appoint.instanceId)).toBe(false);

      // Backer shifts
      if (chosenBacker.kind === 'advisor') {
        const backerAdvisor = state.characters.find((c) => c.id === chosenBacker.id)!;
        expect(backerAdvisor.favor).toBeGreaterThanOrEqual(initialElderFavor + 5);
      } else {
        expect(state.resources.cohesion).toBeGreaterThan(initialCohesion);
      }

      // Rival living advisor backers lose favor (-5 to -10)
      for (const other of candidates.slice(1)) {
        if (other.backer.kind === 'advisor' && other.backer.id !== chosenBacker.id) {
          const rivalAdv = state.characters.find((c) => c.id === other.backer.id);
          if (rivalAdv?.alive) {
            expect(rivalAdv.favor).toBeLessThanOrEqual(initialElderFavor - 5);
          }
        }
      }
    });

    it('can also be executed via order action with candidate optionId', () => {
      let state = newGame(15);
      const target = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
      state = reduce(state, { type: 'treat', characterId: target.id, treatment: 'banish' });

      const appoint = state.pending.find(
        (p) => p.office === 'huntmaster' || p.briefingId === 'appoint-huntmaster',
      )!;
      const chosen = appoint.candidates![0]!;
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;

      // Execute via order
      state = reduce(state, {
        type: 'order',
        order: {
          instanceId: appoint.instanceId,
          optionId: chosen.id,
          delegateId: elder.id,
        },
      });

      const newHuntmaster = state.characters.find((c) => c.office === 'huntmaster' && c.alive);
      expect(newHuntmaster).toBeDefined();
      expect(newHuntmaster?.name).toBe(chosen.name);
      expect(state.pending.some((p) => p.instanceId === appoint.instanceId)).toBe(false);
    });
  });

  describe('out-of-office competence penalty during vacancy', () => {
    it('penalizes other advisors by -25 when the primary delegate office is vacant', () => {
      const state = newGame(20);
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      elder.talents = []; // Ensure no hidden talent
      elder.load = 0;
      elder.fatigue = 0;
      elder.burnout = false;

      // When huntmaster is alive, a task allowing ['elder', 'huntmaster'] has 0 penalty for elder
      expect(effectiveCompetence(elder, ['elder', 'huntmaster'], false)).toBe(
        elder.traits.competence,
      );

      // A task with delegates ['huntmaster', 'elder'] normally incurs -10 penalty for secondary fit
      expect(effectiveCompetence(elder, ['huntmaster', 'elder'], false)).toBe(
        elder.traits.competence - 10,
      );

      // But when huntmaster office is vacant, primaryOfficeVacant=true imposes full -25 penalty
      expect(effectiveCompetence(elder, ['huntmaster', 'elder'], true)).toBe(
        elder.traits.competence - 25,
      );
    });

    it('imposes -25 penalty when primary office is vacant even if the delegate has a hidden talent', () => {
      const state = newGame(3);
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      elder.talents = ['huntmaster']; // Elder has hidden talent in huntmaster
      elder.load = 0;
      elder.fatigue = 0;
      elder.burnout = false;

      // Without vacancy, talent waives the out-of-office penalty
      expect(effectiveCompetence(elder, ['huntmaster'], false)).toBe(elder.traits.competence);

      // When huntmaster office is vacant, vacancy penalty cannot be waived by talent
      expect(effectiveCompetence(elder, ['huntmaster'], true)).toBe(elder.traits.competence - 25);
    });
  });

  describe('appointment briefing slot consumption', () => {
    it('does not allow persistent appointments to consume ordinary briefing slots (Seed 42)', () => {
      let state = newGame(42);
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      // Banish elder to leave an appointment pending
      state = reduce(state, { type: 'treat', characterId: elder.id, treatment: 'banish' });

      expect(
        state.pending.some((p) => p.office === 'elder' || p.briefingId === 'appoint-elder'),
      ).toBe(true);

      // Advance through turn 1 and 2 where Speaker arrives
      state = reduce(state, { type: 'endSeason' });
      state = reduce(state, { type: 'endSeason' });

      // There should now be two pending appointments: elder and speaker
      const appointElder = state.pending.find(
        (p) => p.office === 'elder' || p.briefingId === 'appoint-elder',
      );
      const appointSpeaker = state.pending.find(
        (p) => p.office === 'speaker' || p.briefingId === 'appoint-speaker',
      );
      expect(appointElder).toBeDefined();
      expect(appointSpeaker).toBeDefined();

      // Ordinary briefings must not be suppressed! We should have regular briefings in pending
      const ordinaryBriefings = state.pending.filter((p) => !p.candidates);
      expect(ordinaryBriefings.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('backer lifecycle when backer advisor is banished or dies', () => {
    it('reassigns candidate backers when a backer advisor is banished (Seed 1)', () => {
      let state = newGame(1);
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      const hm = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;

      // Banish the elder
      state = reduce(state, { type: 'treat', characterId: elder.id, treatment: 'banish' });
      const elderAppoint = state.pending.find(
        (p) => p.office === 'elder' || p.briefingId === 'appoint-elder',
      )!;
      expect(elderAppoint).toBeDefined();

      // In Seed 1, at least one candidate is backed by the Hunt Master
      const hmBackedCandidate = elderAppoint.candidates!.find(
        (cand) => cand.backer.kind === 'advisor' && cand.backer.id === hm.id,
      );
      expect(hmBackedCandidate).toBeDefined();

      // Now banish the Hunt Master before appointing the elder replacement
      state = reduce(state, { type: 'treat', characterId: hm.id, treatment: 'banish' });

      // The candidate in elder appointment must no longer be backed by the banished Hunt Master
      const updatedElderAppoint = state.pending.find(
        (p) => p.office === 'elder' || p.briefingId === 'appoint-elder',
      )!;
      for (const cand of updatedElderAppoint.candidates!) {
        if (cand.backer.kind === 'advisor') {
          // If backed by advisor, that advisor MUST be living
          const backerAdv = state.characters.find((c) => c.id === cand.backer.id && c.alive);
          expect(backerAdv).toBeDefined();
        } else {
          expect(cand.backer.kind).toBe('faction');
        }
        // Check option label is also updated
        const opt = updatedElderAppoint.options!.find((o) => o.id === cand.id);
        expect(opt?.label).toContain(cand.backer.name);
      }
    });

    it('reassigns candidate backers when a coup plotter dies in a failed coup', () => {
      let state = newGame(7);
      const hunter = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
      const elder = state.characters.find((c) => c.office === 'elder' && c.alive)!;
      elder.traits.loyalty = 90;
      elder.power = 80;
      elder.plotting = 0;

      // Artificially add a pending appointment for speaker where one candidate is backed by hunter
      state.pending.push({
        briefingId: 'appoint-speaker',
        instanceId: `b${state.nextId++}`,
        turn: state.turn,
        office: 'speaker',
        candidates: [
          {
            id: 'cand-s1',
            name: 'SpeakerCand',
            office: 'speaker',
            traits: { competence: 50, loyalty: 50, ambition: 50, honesty: 50 },
            motivator: 'wealth',
            talents: ['elder'],
            backer: { kind: 'advisor', id: hunter.id, name: hunter.name },
            impressions: ['steady'],
          },
        ],
        options: [
          {
            id: 'cand-s1',
            label: `Appoint SpeakerCand (${hunter.name})`,
            clarity: 100,
            difficulty: 0,
            delegates: ['speaker'],
            tempts: [],
            offends: [],
            success: {},
            partial: {},
            failure: {},
            done: 'appointed SpeakerCand',
          },
        ],
      });

      // Now trigger hunter coup which will fail and kill hunter
      hunter.motivator = 'power';
      hunter.traits.ambition = 90;
      hunter.traits.loyalty = 10;
      hunter.favor = -50;
      hunter.plotting = 4;
      hunter.power = 5;
      state.resources.cohesion = 80;

      state = reduce(state, { type: 'endSeason' });
      expect(state.characters.some((c) => c.id === hunter.id && c.alive)).toBe(false);

      const speakerAppoint = state.pending.find((p) => p.office === 'speaker')!;
      const cand = speakerAppoint.candidates![0]!;
      // Hunter is dead, so cand.backer cannot be hunter
      expect(cand.backer.id).not.toBe(hunter.id);
      if (cand.backer.kind === 'advisor') {
        expect(state.characters.some((c) => c.id === cand.backer.id && c.alive)).toBe(true);
      } else {
        expect(cand.backer.kind).toBe('faction');
      }
      expect(speakerAppoint.options![0]!.label).toContain(cand.backer.name);
    });
  });

  describe('bot support', () => {
    it('randomBot and sensibleBot can choose candidates so headless games progress', () => {
      let state = newGame(33);
      // Banish huntmaster to create vacancy
      const hm = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
      state = reduce(state, { type: 'treat', characterId: hm.id, treatment: 'banish' });

      expect(
        state.pending.some(
          (p) => p.office === 'huntmaster' || p.briefingId === 'appoint-huntmaster',
        ),
      ).toBe(true);

      // sensibleBot selects candidate
      const rng = Rng.fromSeed(77);
      const actions = sensibleBot(state, rng);
      const appointAction = actions.find(
        (a) =>
          a.type === 'appoint' ||
          (a.type === 'order' &&
            state.pending.find((p) => p.instanceId === a.order.instanceId)?.candidates),
      );
      expect(appointAction).toBeDefined();

      // Reducing the action fills the vacancy
      state = reduce(state, appointAction!);
      expect(state.characters.some((c) => c.office === 'huntmaster' && c.alive)).toBe(true);
      expect(
        state.pending.some(
          (p) => p.office === 'huntmaster' || p.briefingId === 'appoint-huntmaster',
        ),
      ).toBe(false);

      // Also verify randomBot selects candidates
      let randomState = newGame(33);
      const randomHm = randomState.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
      randomState = reduce(randomState, {
        type: 'treat',
        characterId: randomHm.id,
        treatment: 'banish',
      });
      const randomActions = randomBot(randomState, rng);
      const randomAppoint = randomActions.find(
        (a) =>
          a.type === 'appoint' ||
          (a.type === 'order' &&
            randomState.pending.find((p) => p.instanceId === a.order.instanceId)?.candidates),
      );
      expect(randomAppoint).toBeDefined();
      randomState = reduce(randomState, randomAppoint!);
      expect(randomState.characters.some((c) => c.office === 'huntmaster' && c.alive)).toBe(true);
    });

    it('handles empty living council when all advisors are banished without throwing', () => {
      let state = newGame(33);
      for (const c of state.characters.filter((c) => c.alive)) {
        state = reduce(state, { type: 'treat', characterId: c.id, treatment: 'banish' });
      }

      expect(state.characters.filter((c) => c.alive)).toHaveLength(0);
      expect(state.pending.some((p) => !p.candidates)).toBe(true);
      const appointmentPending = state.pending.filter(
        (p) => p.candidates && p.candidates.length > 0,
      );
      expect(appointmentPending).toHaveLength(2);

      const bots = [
        { name: 'randomBot', bot: randomBot },
        { name: 'sensibleBot', bot: sensibleBot },
        { name: 'favouriteBot', bot: favouriteBot },
      ];

      for (const { name, bot } of bots) {
        const rng = Rng.fromSeed(77);
        let actions: Action[] = [];
        expect(() => {
          actions = bot(state, rng);
        }, `${name} should not throw with empty council`).not.toThrow();

        const appointActions = actions.filter((a) => a.type === 'appoint');
        expect(appointActions).toHaveLength(2);
        const orderActions = actions.filter((a) => a.type === 'order');
        expect(orderActions).toHaveLength(0);
      }
    });

    it('playGame resumes and advances multiple seasons cleanly from empty council state', () => {
      const bots = [
        { name: 'randomBot', bot: randomBot },
        { name: 'sensibleBot', bot: sensibleBot },
        { name: 'favouriteBot', bot: favouriteBot },
      ];
      for (const { name: _name, bot } of bots) {
        let state = newGame(33);
        for (const c of state.characters.filter((c) => c.alive)) {
          state = reduce(state, { type: 'treat', characterId: c.id, treatment: 'banish' });
        }

        const result = playGame(state, bot, 1234, 5);
        expect(result.state.turn).toBeGreaterThan(0);
        expect(result.state.characters.some((c) => c.alive)).toBe(true);
      }
    });
  });

  describe('determinism', () => {
    it('produces identical state when replaying the same appointment choices', () => {
      let s1 = newGame(50);
      let s2 = newGame(50);

      const hm1 = s1.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
      const hm2 = s2.characters.find((c) => c.office === 'huntmaster' && c.alive)!;

      s1 = reduce(s1, { type: 'treat', characterId: hm1.id, treatment: 'banish' });
      s2 = reduce(s2, { type: 'treat', characterId: hm2.id, treatment: 'banish' });

      const p1 = s1.pending.find((p) => p.office === 'huntmaster')!;
      const p2 = s2.pending.find((p) => p.office === 'huntmaster')!;

      expect(p1.candidates![0]!.name).toBe(p2.candidates![0]!.name);

      s1 = reduce(s1, {
        type: 'appoint',
        instanceId: p1.instanceId,
        candidateId: p1.candidates![0]!.id,
      });
      s2 = reduce(s2, {
        type: 'appoint',
        instanceId: p2.instanceId,
        candidateId: p2.candidates![0]!.id,
      });

      expect(hashState(s1)).toBe(hashState(s2));
    });
  });

  describe('every Office has a matching appointment briefing', () => {
    it('getBriefing resolves what createAppointmentPending produces for every Office', () => {
      const offices: Office[] = [...ALL_OFFICES, ...CHIEFDOM_OFFICES];
      const tribalSet = new Set<Office>(ALL_OFFICES);
      for (const office of offices) {
        const state = newGame(5, tribalSet.has(office) ? undefined : { start: 'settling' });
        state.pending = [];
        createAppointmentPending(state, Rng.fromSeed(5), office);
        const pending = state.pending.find((p) => p.office === office);
        expect(pending, `pending appointment for ${office}`).toBeDefined();
        const briefing = getBriefing(pending!.briefingId);
        expect(briefing.id).toBe(`appoint-${office}`);
        expect(briefing.appointment).toBe(true);
      }
    });
  });
});
