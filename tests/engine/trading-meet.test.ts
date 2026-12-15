import { describe, expect, it } from 'vitest';
import { LEGACY_CLANS as CLANS, getSetPiece } from '../../src/content/index.ts';
import { setPieceDefSchema } from '../../src/content/schema.ts';
import { makeCharacter } from '../../src/engine/characters.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import {
  canTriggerSetPiece,
  clanMeetRng,
  getSetPieceStep,
  MAX_PUSHES,
  meetCandidates,
  triggerSetPiece,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { endSeason } from '../../src/engine/season.ts';
import type { GameState } from '../../src/engine/types.ts';
import { botSetPieceActions } from '../../src/sim/bots.ts';

const CLAN = CLANS.find((c) => c.id === 'heron')!; // needs water + marriages
const def = getSetPiece('trading-meet');

/** One met, nearby clan with a given feeling; a fixed speaker and huntmaster. */
function setup(seed = 11, feeling = 10): GameState {
  const s = newGame(seed, { clanCount: 4 });
  const t = {
    placeId: s.world.here,
    size: 18,
    feeling,
    memories: [] as GameState['clans']['truth'][string]['memories'],
  };
  s.clans.truth = { [CLAN.id]: t };
  s.clans.met = [CLAN.id];
  s.setPiece = undefined;
  if (!s.characters.some((c) => c.office === 'speaker')) {
    const sp = makeCharacter(Rng.fromSeed(seed + 77), s, 'speaker');
    s.nextId += 1;
    s.characters.push(sp);
  }
  s.turn = 8;
  s.resources.food = 100;
  s.believed.food = 100;
  return s;
}

const start = (s: GameState) => triggerSetPiece(s, clanMeetRng(s.seed, s.turn), def.id);
/** Plays one choice in place; false (and no change) when the engine refuses it. */
function choose(s: GameState, optionId: string, roleCharacterId?: string): boolean {
  const next = reduce(s, {
    type: 'setPieceChoice',
    stepIndex: s.setPiece!.stepIndex,
    optionId,
    roleCharacterId,
  });
  if (next === s) return false;
  Object.assign(s, next);
  return true;
}

describe('trading meet content', () => {
  it('validates against the schema and has offer, respond and resolution steps', () => {
    expect(setPieceDefSchema.safeParse(def).success).toBe(true);
    expect(def.steps.map((x) => x.id)).toEqual(['offer', 'respond', 'resolution']);
    expect(def.clanMeet).toEqual({ cooldown: 4, minFeeling: -20 });
  });
});

describe('trigger rules', () => {
  it('triggers for a met, tolerable, nearby clan, once per 4 seasons', () => {
    const s = setup();
    expect(canTriggerSetPiece(s, def)).toBe(true);
    start(s);
    expect(s.setPiece?.clanId).toBe(CLAN.id);
    expect(s.clans.truth[CLAN.id]!.lastMeet).toBe(8);
    choose(s, 'rite');
    choose(s, 'walk');
    choose(s, 'conclude');
    expect(s.setPiece).toBeUndefined();
    for (const turn of [9, 10, 11]) {
      s.turn = turn;
      expect(canTriggerSetPiece(s, def)).toBe(false);
    }
    s.turn = 12;
    expect(canTriggerSetPiece(s, def)).toBe(true);
  });

  it('does not trigger for a hostile clan, an unmet clan, or while another set piece runs', () => {
    expect(canTriggerSetPiece(setup(11, -60), def)).toBe(false);
    expect(canTriggerSetPiece(setup(11, -21), def)).toBe(false);
    const unmet = setup();
    unmet.clans.met = [];
    expect(canTriggerSetPiece(unmet, def)).toBe(false);
    const busy = setup();
    start(busy);
    expect(canTriggerSetPiece(busy, def)).toBe(false);
  });

  it('meetCandidates excludes joined and gone clans from trading meets', () => {
    for (const status of ['joined', 'gone'] as const) {
      const s = setup();
      s.clans.truth[CLAN.id]!.status = status;
      expect(meetCandidates(s, def), status).toEqual([]);
      expect(canTriggerSetPiece(s, def), status).toBe(false);
    }
  });
});

describe('a meet end to end', () => {
  it('offer, counter, push twice, accept: feeling, memory, resources and summary move', () => {
    const s = setup();
    start(s);
    const fb = s.resources.food;
    const logBefore = s.log.length;
    expect(choose(s, 'goods-large')).toBe(true);
    expect(s.setPiece!.stepIndex).toBe(1);
    const neg = s.setPiece!.negotiation!;
    const first = neg.give.amount;
    expect(first).toBeGreaterThan(0);
    for (let i = 0; i < MAX_PUSHES; i++) expect(choose(s, 'push')).toBe(true);
    expect(s.setPiece!.negotiation!.pushes).toBe(2);
    // A third push is not on offer and is refused, leaving state untouched.
    const step = getSetPieceStep(s, def, 1)!;
    expect(step.options.map((o) => o.id)).toEqual(['accept', 'walk']);
    const snap = JSON.stringify(s);
    expect(choose(s, 'push')).toBe(false);
    expect(JSON.stringify(s)).toBe(snap);
    expect(s.setPiece!.negotiation!.give.amount).toBeGreaterThanOrEqual(first);
    const know = s.resources.knowledge;
    expect(choose(s, 'accept')).toBe(true);
    expect(s.setPiece!.resolution?.trade).toBe('accepted');
    expect(s.resources.food).toBe(fb - 25);
    expect(s.resources.knowledge).toBeGreaterThan(know);
    expect(s.clans.truth[CLAN.id]!.memories.length).toBeGreaterThan(0);
    expect(
      s.log.slice(logBefore).some((l) => l.kind === 'report' && l.text.includes('traded')),
    ).toBe(true);
    expect(choose(s, 'conclude')).toBe(true);
    expect(s.setPiece).toBeUndefined();
  });

  it('a promise becomes a remembered debt', () => {
    const s = setup();
    start(s);
    choose(s, 'promise');
    choose(s, 'accept');
    expect(s.clans.truth[CLAN.id]!.memories.some((m) => m.kind === 'debt')).toBe(true);
  });

  it('every accepted trade is remembered by the clan and flagged for the season summary', () => {
    for (const offer of ['goods-small', 'goods-large', 'rite', 'promise']) {
      const s = setup();
      start(s);
      choose(s, offer);
      choose(s, 'accept');
      expect(s.clans.truth[CLAN.id]!.memories.length, offer).toBeGreaterThan(0);
      expect(
        s.log.some((l) => l.trade === true && l.turn === s.turn),
        offer,
      ).toBe(true);
    }
    const w = setup();
    start(w);
    choose(w, 'goods-small');
    choose(w, 'walk');
    expect(w.log.some((l) => l.trade === true)).toBe(true);
  });

  it('walking away costs a little feeling and trades nothing', () => {
    const s = setup();
    start(s);
    const before = { ...s.resources };
    choose(s, 'goods-small');
    choose(s, 'walk');
    expect(s.setPiece!.resolution?.trade).toBe('walked');
    expect(s.clans.truth[CLAN.id]!.feeling).toBeLessThan(10);
    expect(s.clans.truth[CLAN.id]!.feeling).toBeGreaterThanOrEqual(7);
    expect(s.resources).toEqual(before);
  });

  it('is deterministic for a fixed seed', () => {
    const run = () => {
      const s = setup(23);
      start(s);
      choose(s, 'rite');
      choose(s, 'push');
      choose(s, 'push');
      choose(s, 'accept');
      return JSON.stringify([s.setPiece, s.clans, s.resources, s.log.slice(-3)]);
    };
    expect(run()).toBe(run());
  });

  it('endSeason auto-resolves an unfinished meet as a lapse, and bots leave it alone', () => {
    const s = setup();
    start(s);
    expect(botSetPieceActions(s, Rng.fromSeed(1), true)).toEqual([]);
    endSeason(s, Rng.fromSeed(5));
    // The next season may open the great hunt; the meet itself is gone.
    expect(s.setPiece?.defId).not.toBe('trading-meet');
    expect(s.log.some((l) => l.text.includes('came to nothing'))).toBe(true);
    expect(s.clans.truth[CLAN.id]!.memories.some((m) => m.kind === 'insult')).toBe(true);
  });

  it('starts by itself at the turn of a season when a tolerable clan is near', () => {
    let started = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = setup(seed);
      s.turn = 11; // spring of the next year follows; the hunt is not due
      s.clans.truth[CLAN.id]!.placeId = s.world.here;
      endSeason(s, Rng.fromSeed(seed));
      if (s.setPiece?.defId === 'trading-meet') {
        started++;
        expect(s.setPiece.clanId).toBe(CLAN.id);
        expect(s.clans.truth[CLAN.id]!.lastMeet).toBe(12);
      }
    }
    expect(started).toBeGreaterThan(0);
  });
});

describe('what the player is told', () => {
  it('a dishonest reader names needs the clan does not have; an honest one gets it right', () => {
    const words: Record<string, string> = {
      water: 'sweet water',
      marriages: 'marriage ties',
      game: 'meat for lean months',
      allies: 'friends against hard years',
    };
    const reading = (honesty: number) => {
      const s = setup();
      const sp = s.characters.find((c) => c.office === 'speaker')!;
      sp.alive = true;
      sp.traits.honesty = honesty;
      sp.traits.competence = 80;
      start(s);
      choose(s, 'rite', sp.id);
      return s.setPiece!.negotiation!.reading;
    };
    const honest = reading(90);
    for (const n of CLAN.needs) expect(honest).toContain(words[n]!);
    const liar = reading(5);
    for (const n of CLAN.needs) expect(liar).not.toContain(words[n]!);
  });

  it('the stored table and the step text never carry the clan truth', () => {
    const s = setup();
    const sp = s.characters.find((c) => c.office === 'speaker')!;
    sp.alive = true;
    sp.traits.honesty = 5;
    start(s);
    choose(s, 'rite', sp.id);
    const shown = JSON.stringify([s.setPiece, getSetPieceStep(s, def, 1)]);
    expect(shown).not.toMatch(/feeling|"needs"|temperament/);
    expect(shown).not.toContain('sweet water');
  });
});
