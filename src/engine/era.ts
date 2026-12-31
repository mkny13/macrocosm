import { findBriefing } from '../content/index.ts';
import { ALL_OFFICES, CHIEFDOM_OFFICES } from './characters.ts';
import { yearOfState } from './log.ts';
import type { ChiefdomOffice, Era, GameState, Pending, Settlement, TribalOffice } from './types.ts';

function isOldEraAppointment(p: Pending, era: Era): boolean {
  const office =
    p.office ?? (p.briefingId.startsWith('appoint-') ? p.briefingId.slice('appoint-'.length) : undefined);
  if (!office) return false;
  if (era === 'chiefdom') return ALL_OFFICES.includes(office as TribalOffice);
  return CHIEFDOM_OFFICES.includes(office as ChiefdomOffice);
}

function isStaleEraPending(p: Pending, era: Era): boolean {
  if (p.candidates || p.office || p.briefingId.startsWith('appoint-')) {
    return isOldEraAppointment(p, era);
  }
  if (p.threadId || p.succession || p.crisis || p.settling || p.parley || p.joinRequest) {
    return false;
  }
  const briefing = findBriefing(p.briefingId);
  return briefing !== undefined && briefing.era !== era;
}

/**
 * Transitions the game between tribal and chiefdom eras, keeping `yearOfState` monotonic and
 * clearing travel, active journeys, `move:` orders, and old-era pending matters (#565).
 */
export function transitionEra(state: GameState, nextEra: Era, settlement?: Settlement): void {
  const prevYear = yearOfState(state);
  state.era = nextEra;
  state.settlement = settlement;

  const newRawYear = yearOfState({ ...state, yearOffset: 0 });
  state.yearOffset = Math.max(0, prevYear - newRawYear);

  state.world.travel = undefined;
  state.journey = undefined;

  state.pending = state.pending.filter((p) => !isStaleEraPending(p, nextEra));
  const keptIds = new Set(state.pending.map((p) => p.instanceId));
  state.orders = state.orders.filter(
    (o) => keptIds.has(o.instanceId) && !o.optionId.startsWith('move:'),
  );
}
