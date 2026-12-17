import { GROWTH_RULES, getTech, type PracticeKey } from '../content/index.ts';
import { byId } from './characters.ts';
import { log } from './log.ts';
import type { GameState, Office } from './types.ts';

// Organic growth (D-020, DESIGN 7.11). Practice is hidden truth; the player never sees it.

const OFFICE_TRACK: Record<Office, PracticeKey> = {
  huntmaster: 'hunting',
  warleader: 'war',
  elder: 'lore',
  speaker: 'talk',
  steward: 'hunting',
  champion: 'war',
  priest: 'lore',
  envoy: 'talk',
};

/** Camping by water at or above this adds river practice. */
export const RIVER_WATER = 60;

export function practiceOf(state: GameState, key: PracticeKey): number {
  return state.practice?.[key] ?? 0;
}

function add(state: GameState, key: PracticeKey): void {
  state.practice = { ...state.practice, [key]: practiceOf(state, key) + 1 };
}

/** Season end: each successful order trains its delegate's office; a river camp trains river. */
export function accruePractice(state: GameState): void {
  for (const r of state.resolutions) {
    if (r.turn !== state.turn || r.outcome !== 'success') continue;
    const delegate = byId(state, r.delegateId);
    if (delegate?.office) add(state, OFFICE_TRACK[delegate.office]);
  }
  const place = state.world ? state.world.places[state.world.here] : undefined;
  if (place && place.traits.water >= RIVER_WATER) add(state, 'river');
}

/** A tech nobody chose: practice reached its threshold and the prerequisites are known. */
export function organicDiscoveries(state: GameState): void {
  for (const rule of GROWTH_RULES) {
    if (state.techs.includes(rule.tech)) continue;
    if (practiceOf(state, rule.practice) < rule.discoverAt) continue;
    if (getTech(rule.tech).requires.some((req) => !state.techs.includes(req))) continue;
    state.techs.push(rule.tech);
    log(state, 'tech', rule.text);
  }
}

/** True when practice has made a pitch for this tech likelier. */
export function pitchBoosted(state: GameState, tech: string): boolean {
  return GROWTH_RULES.some(
    (r) => r.tech === tech && practiceOf(state, r.practice) >= r.pitchBoostAt,
  );
}
