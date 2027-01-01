import { getBuildDef, getPolityDef } from '../content/index.ts';
import { clanIdentity, type GameState } from '../engine/index.ts';

const isChiefdom = (state: GameState): boolean => state.era === 'chiefdom';

export function briefWorldLine(state: GameState, whenStr: string, travelStr: string): string {
  const identity = isChiefdom(state)
    ? `${state.tribeName} is a settled chiefdom with fields and herds. No metal, no writing, no horses, no money.`
    : `${state.tribeName} is a band of foragers. No metal, no writing, no farming yet, no horses, no money.`;
  return `About 12,000 years ago, in the Levant. ${identity} It is ${whenStr} of ${state.leaderName}'s rule. ${travelStr}`;
}

export function judgeWorldLine(state: GameState): string {
  return isChiefdom(state)
    ? 'You are the hidden judge of a strategy game set about 12,000 years ago in a settled Levantine chiefdom with fields and herds (no metal, no writing, no horses, no money).'
    : 'You are the hidden judge of a strategy game set about 12,000 years ago among Levantine foragers (no metal, no farming, no writing, no horses).';
}

export function composeWorldLine(state: GameState, whenStr: string, place: string): string {
  const identity = isChiefdom(state)
    ? `${state.tribeName} is a settled chiefdom with fields and herds: no metal, no writing, no horses, no money.`
    : `${state.tribeName} is a band of foragers: no metal, no writing, no farming, no horses, no money.`;
  const atPlace = isChiefdom(state) ? `The settlement is at ${place}.` : `The band is at ${place}.`;
  return `You write the scenes of a strategy game set about 12,000 years ago in the Levant. ${identity} The player is the chief, ${state.leaderName}. It is ${whenStr}. ${atPlace}`;
}

export function threadSceneWorldLine(state: GameState, whenStr: string): string {
  const identity = isChiefdom(state)
    ? `${state.tribeName} is a settled chiefdom with fields and herds: no metal, no writing, no horses, no money.`
    : `${state.tribeName} is a band of foragers: no metal, no writing, no farming, no horses, no money.`;
  return `You write scenes for a strategy game set about 12,000 years ago in the Levant. ${identity} The player is the chief, ${state.leaderName}. It is ${whenStr}.`;
}

export function ignoredWorldLine(state: GameState): string {
  return isChiefdom(state)
    ? 'You are the hidden judge of a strategy game set about 12,000 years ago in a settled Levantine chiefdom.'
    : 'You are the hidden judge of a strategy game set about 12,000 years ago among Levantine foragers.';
}

export function foreignPersonaWorldLine(state: GameState): string {
  return isChiefdom(state)
    ? 'chief of the early Levant: no metal, no writing, no horses, no money.'
    : 'chief of the old hunting world: no metal, no writing, no farming.';
}

function journeyTargetName(state: GameState): string {
  const j = state.journey;
  if (!j) return 'afar';
  if (j.target.kind === 'place') {
    return (
      state.world.believed[j.target.placeId]?.name ??
      state.world.places[j.target.placeId]?.name ??
      j.target.placeId
    );
  }
  return clanIdentity(state, j.target.clanId)?.name ?? j.target.clanId;
}

function settlementCountsLine(state: GameState, mode: 'truth' | 'believed'): string {
  const s = state.settlement;
  if (!s) return '';
  if (mode === 'believed') {
    const b = s.believed ?? { fields: s.fields, herds: s.herds, stores: s.stores };
    return `fields ${b.fields}, herds ${b.herds}, stores ${b.stores}`;
  }
  const extra = [
    s.sown !== undefined ? `sown ${s.sown}` : '',
    s.badHarvest ? 'blight on the standing grain' : '',
  ].filter(Boolean);
  return `fields ${s.fields}, herds ${s.herds}, stores ${s.stores}${extra.length ? `, ${extra.join(', ')}` : ''}`;
}

/**
 * Settlement, polity, and regent/journey context for chiefdom-era prompts.
 * In `'believed'` mode, uses only `settlement.believed` and never leaks hidden truth.
 */
export function settlementBlock(state: GameState, mode: 'truth' | 'believed'): string {
  if (!isChiefdom(state)) return '';
  const lines: string[] = [];
  const s = state.settlement;
  if (s) {
    const place =
      mode === 'truth'
        ? (state.world.places[s.placeId]?.name ??
          state.world.believed[s.placeId]?.name ??
          s.placeId)
        : (state.world.believed[s.placeId]?.name ??
          state.world.places[s.placeId]?.name ??
          s.placeId);
    lines.push(`Settlement at ${place}: ${settlementCountsLine(state, mode)}.`);
    const building = s.builds.length
      ? s.builds
          .map((b) => `${getBuildDef(b.kind).name} (${b.beatsLeft} season(s) left)`)
          .join(', ')
      : 'none';
    const finished = s.completed.length
      ? s.completed.map((k) => getBuildDef(k).name).join(', ')
      : 'none';
    lines.push(`Building: ${building}. Finished builds: ${finished}.`);
  }
  if (state.polity) {
    const polityName = getPolityDef(state.polity).name;
    let polityLine = `Polity: ${polityName}.`;
    if (state.polity === 'hereditary' && state.hereditary) {
      const heir = state.characters.find((c) => c.id === state.hereditary?.heirId)?.name;
      const claimant = state.characters.find((c) => c.id === state.hereditary?.claimantId)?.name;
      if (heir || claimant) {
        polityLine += ` Heir: ${heir ?? 'unknown'}; claimant: ${claimant ?? 'unknown'}.`;
      }
    }
    lines.push(polityLine);
  }
  if (state.journey) {
    const regent =
      state.characters.find((c) => c.id === state.journey?.regentId)?.name ?? 'a regent';
    lines.push(
      `Chief away on a journey to ${journeyTargetName(state)} (${state.journey.beatsLeft} season(s) left); regent in charge: ${regent}.`,
    );
  }
  return lines.join('\n');
}
