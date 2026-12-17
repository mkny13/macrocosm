import { describe, expect, it } from 'vitest';
import {
  ARRIVALS,
  BRIEFINGS,
  ENVIRONMENT_EVENTS,
  FACTORS,
  getBriefing,
  INTRO_BEATS,
  INTRO_CONTENT,
  PLACES,
  ROUTES,
  SET_PIECES,
  STANDING_DIRECTIVES,
  TECHS,
} from '../../src/content/index.ts';
import {
  environmentEventSchema,
  introBeatSchema,
  introContentSchema,
  placeDefSchema,
  routeDefSchema,
  setPieceDefSchema,
  standingDirectiveSchema,
} from '../../src/content/schema.ts';

import { BACKSTORY_FLAGS } from '../../src/engine/game.ts';
import type { GameState } from '../../src/engine/index.ts';
import { fill, introSlideText, newGame, reduce } from '../../src/engine/index.ts';

const techIds = new Set(TECHS.map((t) => t.id));

function allowedBriefingPlaceholders(b: (typeof BRIEFINGS)[number]): string[] {
  return [
    '{presenter}',
    '{tribe}',
    '{leader}',
    '{rival}',
    ...(b.clanFit ? ['{clan}'] : []), // clan seeds name the clan they were bound to (#236)
    ...(b.when.minGatheringGuests !== undefined ? ['{guests}'] : []), // gathering names guest clans (#240)
  ];
}
const flagsSet = new Set([
  ...BRIEFINGS.flatMap((b) =>
    b.options.flatMap((o) =>
      [o.success, o.partial, o.failure, o.divert ?? {}].flatMap((e) => e.flags ?? []),
    ),
  ),
  ...BACKSTORY_FLAGS,
  'rival-threat',
  'stranger-contact',
]);

describe('content', () => {
  it('has unique briefing ids', () => {
    expect(new Set(BRIEFINGS.map((b) => b.id)).size).toBe(BRIEFINGS.length);
  });

  it.each(BRIEFINGS.map((b) => [b.id, b] as const))('%s is well-formed', (_id, b) => {
    expect(new Set(b.options.map((o) => o.id)).size).toBe(b.options.length);
    for (const t of [...(b.when.requiresTechs ?? []), ...(b.when.forbidsTechs ?? [])])
      expect(techIds).toContain(t);
    for (const f of b.when.requiresFlags ?? []) expect(flagsSet).toContain(f);
    const placeholders =
      (b.body + b.options.map((o) => o.done).join(' ')).match(/\{(\w+)\}/g) ?? [];
    for (const p of placeholders) expect(allowedBriefingPlaceholders(b)).toContain(p);
    for (const o of b.options) {
      for (const e of [o.success, o.partial, o.failure, o.divert ?? {}]) {
        for (const t of e.techs ?? []) expect(techIds).toContain(t);
      }
    }
  });

  describe('tribal era breadth (#5)', () => {
    const tribal = BRIEFINGS.filter((b) => b.era === 'tribal');
    // Appointment briefings are candidate pickers; scout and per-clan briefings are engine-shaped.
    const authored = tribal.filter((b) => !b.appointment && !b.scoutOptions && !b.clanId);

    it('has at least 30 tribal briefings', () => {
      expect(tribal.length).toBeGreaterThanOrEqual(30);
    });

    it('every required flag is set by some option', () => {
      for (const b of BRIEFINGS)
        for (const f of b.when.requiresFlags ?? []) expect(flagsSet).toContain(f);
    });

    it('authored tribal briefings have 2-3 options and a tempting option', () => {
      for (const b of authored) {
        expect(b.options.length, b.id).toBeGreaterThanOrEqual(2);
        expect(b.options.length, b.id).toBeLessThanOrEqual(3);
        expect(
          b.options.some((o) => o.tempts.length > 0),
          b.id,
        ).toBe(true);
      }
    });

    it('every option offers at least two delegates', () => {
      for (const b of authored)
        for (const o of b.options)
          expect(o.delegates.length, `${b.id}/${o.id}`).toBeGreaterThanOrEqual(2);
    });
  });

  it('arrivals are well-formed', () => {
    expect(ARRIVALS.length).toBeGreaterThan(0);
    for (const a of ARRIVALS) {
      expect(['warleader', 'speaker']).toContain(a.office);
      for (const t of [...(a.when.requiresTechs ?? []), ...(a.when.forbidsTechs ?? [])])
        expect(techIds).toContain(t);
      for (const f of a.when.requiresFlags ?? []) expect(flagsSet).toContain(f);
      const placeholders = a.logText.match(/\{(\w+)\}/g) ?? [];
      for (const p of placeholders)
        expect(['{presenter}', '{tribe}', '{leader}', '{rival}']).toContain(p);
    }
  });

  it('tech prerequisites exist', () => {
    for (const t of TECHS) for (const r of t.requires) expect(techIds).toContain(r);
  });

  it('every tech can be granted by some briefing', () => {
    const granted = new Set(
      BRIEFINGS.flatMap((b) =>
        b.options.flatMap((o) => [o.success, o.partial].flatMap((e) => e.techs ?? [])),
      ),
    );
    for (const t of TECHS) expect(granted).toContain(t.id);
  });

  it('the victory flag is reachable', () => {
    expect(flagsSet).toContain('clans-joined');
  });
});

describe('places and routes content', () => {
  it('authors 10 to 14 places for the Levant setting', () => {
    expect(PLACES.length).toBeGreaterThanOrEqual(10);
    expect(PLACES.length).toBeLessThanOrEqual(14);
  });

  it('has unique place ids', () => {
    expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length);
  });

  it('all places validate against schema', () => {
    for (const p of PLACES) {
      expect(() => placeDefSchema.parse(p)).not.toThrow();
    }
  });

  it('has unique route ids', () => {
    expect(new Set(ROUTES.map((r) => r.id)).size).toBe(ROUTES.length);
  });

  it('all routes validate against schema and reference valid places', () => {
    const placeIds = new Set(PLACES.map((p) => p.id));
    for (const r of ROUTES) {
      expect(() => routeDefSchema.parse(r)).not.toThrow();
      expect(placeIds).toContain(r.from);
      expect(placeIds).toContain(r.to);
      expect(r.from).not.toBe(r.to);
      expect(r.days).toBeGreaterThanOrEqual(1);
    }
  });

  it('routes are bidirectional', () => {
    const routeKeys = new Set(ROUTES.map((r) => `${r.from}->${r.to}`));
    for (const r of ROUTES) {
      expect(routeKeys).toContain(`${r.to}->${r.from}`);
    }
  });

  it('the route graph is fully connected (every place reachable from any place)', () => {
    const placeIds = PLACES.map((p) => p.id);
    expect(placeIds.length).toBeGreaterThan(0);

    const adj = new Map<string, Set<string>>();
    for (const id of placeIds) adj.set(id, new Set());
    for (const r of ROUTES) {
      adj.get(r.from)?.add(r.to);
    }

    // Check reachability from the first place using BFS
    const start = placeIds[0]!;
    const visited = new Set<string>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    expect(visited.size).toBe(placeIds.length);
  });
});

describe('environment content', () => {
  it('authors 8 to 12 environment events', () => {
    expect(ENVIRONMENT_EVENTS.length).toBeGreaterThanOrEqual(8);
    expect(ENVIRONMENT_EVENTS.length).toBeLessThanOrEqual(12);
  });

  it('has unique environment event ids', () => {
    const ids = ENVIRONMENT_EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('all environment events validate against schema', () => {
    for (const e of ENVIRONMENT_EVENTS) {
      expect(() => environmentEventSchema.parse(e)).not.toThrow();
    }
  });

  it('event conditions reference valid seasons, place kinds, and traits', () => {
    for (const e of ENVIRONMENT_EVENTS) {
      if (e.when.seasons) {
        for (const s of e.when.seasons) {
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s).toBeLessThanOrEqual(3);
        }
      }
      if (e.when.minPlaceTraits) {
        for (const v of Object.values(e.when.minPlaceTraits)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(100);
        }
      }
      if (e.when.maxPlaceTraits) {
        for (const v of Object.values(e.when.maxPlaceTraits)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('flavor texts have valid placeholders', () => {
    for (const e of ENVIRONMENT_EVENTS) {
      const placeholders = e.flavorText.match(/\{(\w+)\}/g) ?? [];
      for (const p of placeholders) {
        expect(['{presenter}', '{tribe}', '{leader}', '{rival}']).toContain(p);
      }
    }
  });

  it('at least 5 environment events have followUpBriefingId referencing a valid briefing', () => {
    const briefingIds = new Set(BRIEFINGS.map((b) => b.id));
    const withFollowUp = ENVIRONMENT_EVENTS.filter((e) => e.followUpBriefingId);
    expect(withFollowUp.length).toBeGreaterThanOrEqual(5);
    for (const e of withFollowUp) {
      expect(briefingIds).toContain(e.followUpBriefingId);
    }
  });

  describe('standing directives content', () => {
    it('has 8 valid starting directives', () => {
      expect(STANDING_DIRECTIVES.length).toBe(8);
    });

    it('has unique standing directive ids', () => {
      const ids = STANDING_DIRECTIVES.map((d) => d.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('all standing directives validate against schema', () => {
      for (const d of STANDING_DIRECTIVES) {
        expect(() => standingDirectiveSchema.parse(d)).not.toThrow();
      }
    });
  });

  describe('intro content', () => {
    it('authors 3 to 5 intro slides and validates against schema', () => {
      expect(INTRO_BEATS.length).toBeGreaterThanOrEqual(3);
      expect(INTRO_BEATS.length).toBeLessThanOrEqual(5);
      for (const b of INTRO_BEATS) {
        expect(() => introBeatSchema.parse(b)).not.toThrow();
      }
      expect(() => introContentSchema.parse(INTRO_CONTENT)).not.toThrow();
    });

    it('intro slides contain expected placeholders', () => {
      const allText = INTRO_BEATS.map((b) => `${b.title} ${b.body}`).join(' ');
      expect(allText).toContain('{leader}');
      expect(allText).toContain('{tribe}');
      expect(allText).toContain('{here}');
      expect(allText).toContain('{rival}');
    });

    it('starting advisor greetings exist for elder and huntmaster', () => {
      const offices = INTRO_CONTENT.advisorGreetings.map((g) => g.office);
      expect(offices).toContain('elder');
      expect(offices).toContain('huntmaster');
    });

    it('names neither a storehouse nor "hold this land" (#389)', () => {
      const all = INTRO_BEATS.map((b) => `${b.title} ${b.body}`).join(' ');
      expect(all).not.toContain('storehouse');
      expect(all).not.toContain('hold this land');
    });
  });

  describe('intro slide text follows the raider flag (#273, #389)', () => {
    function raiderFreeState(): GameState {
      for (let seed = 1; seed <= 200; seed++) {
        const g = newGame(seed);
        if (!g.clans.rivalId) return g;
      }
      throw new Error('no raider-free start');
    }

    function raiderState(): GameState {
      for (let seed = 1; seed <= 200; seed++) {
        const g = newGame(seed);
        if (g.clans.rivalId) return g;
      }
      throw new Error('no raiding start');
    }

    const slide = INTRO_BEATS.find((b) => b.id === 'land-and-rival')!;

    it('shows the calm telling when clans.rivalId is absent', () => {
      const { title, body } = introSlideText(raiderFreeState(), slide);
      expect(title).toBe('The Land and Its Neighbours');
      expect(body).toContain('quiet');
      expect(body).not.toContain('hold this land');
      expect(body).not.toContain('{rival}');
    });

    it('shows the rival telling when clans.rivalId is present', () => {
      const { title, body } = introSlideText(raiderState(), slide);
      expect(title).toBe('The Land and the Rival');
      expect(body).toContain('campfires');
      expect(body).not.toContain('hold this land');
    });
  });

  describe('set pieces content', () => {
    it('set pieces are well-formed and valid against schema', () => {
      expect(SET_PIECES.length).toBeGreaterThan(0);
      for (const sp of SET_PIECES) {
        expect(() => setPieceDefSchema.parse(sp)).not.toThrow();
        expect(sp.steps.length).toBeGreaterThanOrEqual(1);
        for (const step of sp.steps) {
          expect(step.title.length).toBeGreaterThan(0);
          expect(step.prompt.length).toBeGreaterThan(0);
          const optIds = step.options.map((o) => o.id);
          expect(new Set(optIds).size).toBe(optIds.length);
        }
      }
      const hunt = SET_PIECES.find((sp) => sp.id === 'the-great-hunt');
      expect(hunt).toBeDefined();
      expect(hunt?.steps).toHaveLength(3);
    });
  });
});

describe('raider-free text (#273)', () => {
  const raiderFree = () => {
    for (let seed = 1; seed <= 200; seed++) {
      const g = newGame(seed);
      if (!g.clans.rivalId) return g;
    }
    throw new Error('no raider-free game');
  };
  const leaks = (text: string) => /raider|\{rival\}|\{[a-z:-]*\}/i.test(text);

  it('everything that names {rival} waits for a raider', () => {
    const named = (t: string) => t.includes('{rival}');
    for (const b of BRIEFINGS) {
      const texts = [b.title, b.body, ...b.options.flatMap((o) => [o.label, o.done ?? ''])];
      if (texts.some(named)) expect(b.when?.hasRaider, b.id).toBe(true);
    }
    for (const a of ARRIVALS) {
      if (named(a.logText)) expect(a.when?.hasRaider, a.title).toBe(true);
    }
    for (const f of FACTORS) {
      if (/rival|raid/i.test(f.text)) expect(f.when?.hasRaider, f.id).toBe(true);
    }
  });

  it('the intro never mentions raiders or a rival name in a raider-free game', () => {
    const s = raiderFree();
    for (const beat of INTRO_BEATS) {
      const t = introSlideText(s, beat);
      expect(leaks(`${t.title} ${t.body}`), beat.id).toBe(false);
    }
  });

  it('no briefing, arrival or log line shows raiders while a game stays raider-free', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = newGame(seed);
      if (!s.clans.rivalId) expectNoRaiderText(s);
    }
  });
});

/** Plays a raider-free game calm for 24 seasons; nothing the player reads mentions raiders. */
function expectNoRaiderText(start: GameState): void {
  let s = start;
  for (let i = 0; i < 24 && s.status.kind === 'playing'; i++) {
    for (const t of Object.values(s.clans.truth)) t.feeling = 0;
    s = reduce(s, { type: 'endSeason' });
    for (const p of s.pending.filter((x) => !x.candidates)) {
      const b = getBriefing(p.briefingId);
      expect(/raider|\{[a-z:-]*\}/i.test(fill(`${b.title} ${b.body}`, s)), b.id).toBe(false);
    }
    for (const l of s.log) expect(/raider|\{[a-z:-]*\}/i.test(l.text), l.text).toBe(false);
  }
}
