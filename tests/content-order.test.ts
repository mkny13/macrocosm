import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ROAD_BRIEFINGS,
  TRIBAL_ARRIVALS,
  TRIBAL_BRIEFINGS,
  TRIBAL_TECHS,
} from '../src/content/tribal.ts';

interface ArraySnapshot {
  ids: string[];
  length: number;
}

interface ContentOrderFixture {
  TRIBAL_TECHS: ArraySnapshot;
  TRIBAL_BRIEFINGS: ArraySnapshot;
  ROAD_BRIEFINGS: ArraySnapshot;
  TRIBAL_ARRIVALS: ArraySnapshot;
}

const FIXTURE_PATH = fileURLToPath(new URL('./__fixtures__/content-order.json', import.meta.url));

function getId(item: { id?: string; title?: string }): string {
  return item.id ?? item.title ?? '';
}

function getContentOrderSnapshot(): ContentOrderFixture {
  return {
    TRIBAL_TECHS: {
      ids: TRIBAL_TECHS.map(getId),
      length: JSON.stringify(TRIBAL_TECHS).length,
    },
    TRIBAL_BRIEFINGS: {
      ids: TRIBAL_BRIEFINGS.map(getId),
      length: JSON.stringify(TRIBAL_BRIEFINGS).length,
    },
    ROAD_BRIEFINGS: {
      ids: ROAD_BRIEFINGS.map(getId),
      length: JSON.stringify(ROAD_BRIEFINGS).length,
    },
    TRIBAL_ARRIVALS: {
      ids: TRIBAL_ARRIVALS.map(getId),
      length: JSON.stringify(TRIBAL_ARRIVALS).length,
    },
  };
}

describe('tribal content order guard', () => {
  it('matches exact id sequence and stringified length in fixture', () => {
    const rawFixture = readFileSync(FIXTURE_PATH, 'utf8');
    const expected = JSON.parse(rawFixture) as ContentOrderFixture;
    const actual = getContentOrderSnapshot();

    expect(actual.TRIBAL_TECHS.ids).toEqual(expected.TRIBAL_TECHS.ids);
    expect(actual.TRIBAL_TECHS.length).toBe(expected.TRIBAL_TECHS.length);

    expect(actual.TRIBAL_BRIEFINGS.ids).toEqual(expected.TRIBAL_BRIEFINGS.ids);
    expect(actual.TRIBAL_BRIEFINGS.length).toBe(expected.TRIBAL_BRIEFINGS.length);

    expect(actual.ROAD_BRIEFINGS.ids).toEqual(expected.ROAD_BRIEFINGS.ids);
    expect(actual.ROAD_BRIEFINGS.length).toBe(expected.ROAD_BRIEFINGS.length);

    expect(actual.TRIBAL_ARRIVALS.ids).toEqual(expected.TRIBAL_ARRIVALS.ids);
    expect(actual.TRIBAL_ARRIVALS.length).toBe(expected.TRIBAL_ARRIVALS.length);

    expect(actual).toEqual(expected);
  });
});
