import { describe, expect, it } from 'vitest';
import {
  hashState,
  MIGRATIONS,
  newGame,
  reduce,
  SAVE_VERSION,
  upgradeSave,
} from '../../src/engine/index.ts';
import { type Bot, playGame, randomBot, sensibleBot } from '../../src/sim/bots.ts';

describe('save-version contract and load validation', () => {
  it('exports SAVE_VERSION = 3 and non-empty MIGRATIONS array', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(Array.isArray(MIGRATIONS)).toBe(true);
    expect(MIGRATIONS.length).toBeGreaterThanOrEqual(1);
    for (const step of MIGRATIONS) {
      expect(typeof step).toBe('function');
    }
  });

  describe('Round-trip across seeds 1-10 × sensibleBot and randomBot', () => {
    const bots: [string, Bot][] = [
      ['sensibleBot', sensibleBot],
      ['randomBot', randomBot],
    ];
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    for (const [botName, bot] of bots) {
      for (const seed of seeds) {
        it(`preserves hashState at seasons 0, 5, 15 and final state for ${botName} (seed ${seed})`, () => {
          const initial = newGame(seed);
          const { state: finalState, actions } = playGame(initial, bot, seed + 1000);

          const statesBySeason = new Map<number, typeof initial>();
          statesBySeason.set(0, initial);

          let current = initial;
          for (const a of actions) {
            current = reduce(current, a);
            if (a.type === 'endSeason') {
              if (current.turn === 5 || current.turn === 15) {
                statesBySeason.set(current.turn, current);
              }
            }
          }

          const checkpoints = [
            { label: 'season 0', state: statesBySeason.get(0)! },
            { label: 'season 5', state: statesBySeason.get(5) ?? finalState },
            { label: 'season 15', state: statesBySeason.get(15) ?? finalState },
            { label: 'final state', state: finalState },
          ];

          for (const { label, state } of checkpoints) {
            const raw = JSON.parse(JSON.stringify(state));
            const loaded = upgradeSave(raw);
            expect(loaded, `${botName} seed ${seed} (${label}) should load`).not.toBeNull();
            expect(hashState(loaded!), `${botName} seed ${seed} (${label}) hashState`).toBe(
              hashState(state),
            );
          }
        });
      }
    }
  });

  describe('Rejection of corrupted or invalid saves', () => {
    const cloneSave = () => JSON.parse(JSON.stringify(newGame(1)));

    it('rejects resources.food = "x"', () => {
      const s = cloneSave();
      s.resources.food = 'x';
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects characters = {}', () => {
      const s = cloneSave();
      s.characters = {};
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects log = null', () => {
      const s = cloneSave();
      s.log = null;
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects save with rng removed', () => {
      const s = cloneSave();
      delete s.rng;
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects a character with alive: "yes"', () => {
      const s = cloneSave();
      s.characters[0].alive = 'yes';
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects version: 2', () => {
      const s = cloneSave();
      s.version = 2;
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects clans missing truth', () => {
      const s = cloneSave();
      s.clans = { setting: 'random' };
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects clans with truth: null', () => {
      const s = cloneSave();
      s.clans = { truth: null };
      expect(upgradeSave(s)).toBeNull();
    });

    it('rejects clans as non-object', () => {
      const s = cloneSave();
      s.clans = 'bad';
      expect(upgradeSave(s)).toBeNull();
    });
  });

  describe('Legacy v3 upgrade support', () => {
    it('upgrades pre-motivator v3 save missing motivator, talents, perceived.talents, and standing', () => {
      const s = JSON.parse(JSON.stringify(newGame(1)));
      for (const c of s.characters) {
        delete c.motivator;
        delete c.talents;
        delete c.perceived.talents;
        c.agenda = 'glory';
      }
      delete s.standing;
      const loaded = upgradeSave(s);
      expect(loaded).not.toBeNull();
      expect(loaded!.characters[0]?.motivator).toBe('glory');
      expect(loaded!.characters[0]?.talents.length).toBeGreaterThan(0);
      expect(Array.isArray(loaded!.characters[0]?.perceived.talents)).toBe(true);
      expect(loaded!.standing).toEqual([]);
    });
  });
});
