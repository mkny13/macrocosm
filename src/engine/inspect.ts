// Going to look (docs/decisions/2026-12-01-eyes-and-growth.md).
// The chief inspects one thing near at hand: it costs 1 attention, shows its exact truth now,
// and people notice. First look lifts spirits; looking again soon stings the responsible
// advisor; a guilty advisor is caught or hurries to cover up. All numbers live in content.

import { INSPECTION_CONFIG, INSPECTIONS } from '../content/index.ts';
import type { InspectionDef } from '../content/schema.ts';
import { byId, sameSeat } from './characters.ts';
import { log } from './log.ts';
import { clamp, type Rng } from './rng.ts';
import type {
  Character,
  GameState,
  InspectTarget,
  Office,
  Resolution,
  ResourceKey,
} from './types.ts';

/** Why the chief cannot go and look right now, or null when they can. */
export function inspectRefusal(state: GameState): string | null {
  if (state.status.kind !== 'playing') return 'The game is over.';
  if (state.attention <= 0) return 'No attention left this season.';
  if (state.setPiece || state.activeTriumph) return 'A matter is pressing; settle it first.';
  if (state.pending.some((p) => p.interrupted || p.parley || p.candidates || p.crisis)) {
    return 'A matter is pressing; settle it first.';
  }
  return null;
}

function responsible(state: GameState, office: Office, fallback?: Office): Character | undefined {
  const holder = (o: Office) => state.characters.find((c) => c.alive && sameSeat(c.office, o));
  return holder(office) ?? (fallback ? holder(fallback) : undefined);
}

/** Unexposed lies or diversions this year, by this advisor, touching this quantity. */
function guiltOf(state: GameState, advisor: Character | undefined, key: ResourceKey): Resolution[] {
  if (!advisor) return [];
  return state.resolutions.filter(
    (r) =>
      r.delegateId === advisor.id &&
      !r.exposed &&
      (r.lied || r.diverted) &&
      r.turn > state.turn - 4 &&
      (r.trueEffects.resources?.[key] ?? 0) !== (r.reportedEffects.resources?.[key] ?? 0),
  );
}

function exposeGuilty(state: GameState, advisor: Character, guilty: Resolution[]): void {
  const cfg = INSPECTION_CONFIG;
  for (const r of guilty) {
    r.exposed = true;
    if (r.lied)
      advisor.perceived.honesty = clamp(advisor.perceived.honesty - cfg.caughtHonestyHit, 0, 100);
    if (r.diverted)
      advisor.perceived.loyalty = clamp(advisor.perceived.loyalty - cfg.caughtLoyaltyHit, 0, 100);
  }
  log(
    state,
    'inspection',
    `${advisor.name} is caught out: the count does not match what they told you.`,
    advisor.id,
  );
}

/** How people take being looked at: a repeat look stings the advisor, a first look lifts spirits. */
function reception(
  state: GameState,
  def: InspectionDef,
  advisor: Character | undefined,
  lift: boolean,
): void {
  const cfg = INSPECTION_CONFIG;
  const last = state.inspectedAt?.[def.target];
  const repeat = last !== undefined && state.turn - last <= cfg.windowSeasons;
  if (repeat && advisor) {
    const hit = advisor.traits.honesty >= cfg.honestAt ? def.sting.favorHonest : def.sting.favor;
    advisor.favor = clamp(advisor.favor + hit, -100, 100);
    log(state, 'whisper', `${advisor.name} takes your second look as distrust.`, advisor.id);
  } else if (!repeat && lift) {
    state.resources.cohesion = clamp(state.resources.cohesion + def.lift.cohesion, 0, 100);
    if (advisor && def.lift.favor) advisor.favor = clamp(advisor.favor + def.lift.favor, -100, 100);
    if (def.lift.cohesion || def.lift.favor)
      log(state, 'inspection', 'Being seen among them lifts spirits.');
  }
  state.inspectedAt = { ...state.inspectedAt, [def.target]: state.turn };
}

export function inspect(state: GameState, rng: Rng, target: InspectTarget): boolean {
  const def = INSPECTIONS.find((i) => i.target === target);
  if (!def || inspectRefusal(state)) return false;
  state.attention--;

  const key = def.resource;
  const truth = state.resources[key];
  const told = state.believed[key];
  const advisor = responsible(state, def.office, def.fallbackOffice);
  const guilty = guiltOf(state, advisor, key);
  const caught = guilty.length > 0 && rng.chance(INSPECTION_CONFIG.catchPct);
  const coveredUp = guilty.length > 0 && !caught && told !== truth;

  // A cover-up: hurried hands tidy the count, so belief moves toward truth but not all the way.
  state.believed[key] = coveredUp
    ? truth + Math.round(((told - truth) * INSPECTION_CONFIG.coverUpKeepPct) / 100)
    : truth;
  if (coveredUp) {
    log(
      state,
      'whisper',
      `${advisor?.name ?? 'Someone'} was oddly quick to tidy ${def.label} before you reached them.`,
      advisor?.id,
    );
  }
  const seen = state.believed[key];
  const text = (seen === told ? def.matchText : def.differText)
    .replace('{truth}', String(seen))
    .replace('{told}', String(told));
  log(state, 'inspection', text, advisor?.id);

  if (caught && advisor) exposeGuilty(state, advisor, guilty);
  reception(state, def, advisor, !coveredUp);
  return true;
}
