import { describe, expect, it } from 'vitest';
import {
  ARRIVALS,
  BRIEFINGS,
  ENVIRONMENT_EVENTS,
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

const techIds = new Set(TECHS.map((t) => t.id));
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
    for (const p of placeholders)
      expect([
        '{presenter}',
        '{tribe}',
        '{leader}',
        '{rival}',
        ...(b.clanFit ? ['{clan}'] : []), // clan seeds name the clan they were bound to (#236)
      ]).toContain(p);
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
    it('has 7 valid starting directives', () => {
      expect(STANDING_DIRECTIVES.length).toBe(7);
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
