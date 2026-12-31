import { getPolityDef, POLITY_CONFIG, POLITY_DEFS } from '../content/index.ts';
import {
  byId,
  CHIEFDOM_TO_TRIBAL,
  living,
  makeCharacter,
  TRIBAL_TO_CHIEFDOM,
} from './characters.ts';
import { log } from './log.ts';
import { clamp, Rng } from './rng.ts';
import type { Character, ChiefdomOffice, GameState, Polity, TribalOffice } from './types.ts';

export const POLITIES: readonly Polity[] = ['elders', 'hereditary', 'shrine'];

export interface PolityAdvisorStance {
  characterId: string;
  favours: Polity;
  polityName: string;
}

/** Deterministic default polity for a seed (used by the settling start and fallback). */
export function defaultPolityForSeed(seed: number): Polity {
  const rng = Rng.fromSeed((seed ^ 0x706f6c6a) | 0);
  return rng.pick([...POLITIES]);
}

/** Derives each living advisor's favoured political system from their motivator. */
export function polityAdvisorStances(state: GameState): PolityAdvisorStance[] {
  return living(state).map((c) => {
    const def =
      POLITY_DEFS.find((p) => p.favouredBy.includes(c.motivator)) ?? getPolityDef('elders');
    return {
      characterId: c.id,
      favours: def.id,
      polityName: def.name,
    };
  });
}

/** Moves all office holders from tribal offices to their mapped chiefdom offices. */
export function promoteChiefdomOffices(state: GameState): void {
  for (const c of state.characters) {
    if (!c.office) continue;
    if (c.office in TRIBAL_TO_CHIEFDOM) {
      c.office = TRIBAL_TO_CHIEFDOM[c.office as TribalOffice];
    }
  }
}

/** Moves chiefdom office holders back to tribal offices when abandoning a settlement. */
export function demoteTribalOffices(state: GameState): void {
  for (const c of state.characters) {
    if (!c.office) continue;
    if (c.office in CHIEFDOM_TO_TRIBAL) {
      c.office = CHIEFDOM_TO_TRIBAL[c.office as ChiefdomOffice];
    }
  }
}

/** Initializes the chosen political system on settling (maps offices and sets up hereditary heir/claimant). */
export function initPolity(state: GameState, rng: Rng, polity: Polity): void {
  state.polity = polity;
  promoteChiefdomOffices(state);

  if (polity === 'hereditary') {
    setupHereditary(state, rng);
  } else {
    state.hereditary = undefined;
  }
}

/** Selects a new living heir and rival claimant for a hereditary chiefdom. */
export function setupHereditary(state: GameState, rng: Rng): void {
  const heir = makeCharacter(rng, state, undefined);
  state.nextId++;
  heir.motivator = 'duty';
  heir.traits.loyalty = clamp(heir.traits.loyalty + 15, 0, 100);
  state.characters.push(heir);

  const candidates = living(state)
    .filter((c) => c.id !== heir.id)
    .sort((a, b) => b.traits.ambition + b.power - (a.traits.ambition + a.power));
  const claimant = candidates[0];
  state.hereditary = {
    heirId: heir.id,
    claimantId: claimant?.id ?? heir.id,
    claimantSupport: 10,
  };
  log(
    state,
    'court',
    claimant
      ? `${heir.name} is named heir to the hearth-seat, while ${claimant.name} watches with quiet ambition.`
      : `${heir.name} is named heir to the hearth-seat.`,
    heir.id,
  );
}

/** Vote weight of an advisor: under Rule by the Shrine, the Priest weighs double. */
export function polityVoteWeight(state: GameState, c: Character | undefined): number {
  if (!c?.alive) return 0;
  if (state.polity === 'shrine' && c.office === 'priest') {
    return POLITY_CONFIG.shrine.priestVoteWeight;
  }
  return 1;
}

/** True when the Council of Elders vetoes a major decision (build, abandon, or forced settling). */
export function eldersVetoRoll(
  state: GameState,
  rng: Rng,
  kind: 'build' | 'abandon' | 'force',
  polityOverride?: Polity,
): boolean {
  const activePolity = polityOverride ?? state.polity;
  if (activePolity !== 'elders') return false;

  const council = living(state);
  const avgLoyalty =
    council.length > 0
      ? Math.floor(council.reduce((sum, c) => sum + c.traits.loyalty, 0) / council.length)
      : 50;
  if (kind !== 'force' && avgLoyalty >= 45) return false;
  const disloyaltyShift = Math.max(0, Math.floor((60 - avgLoyalty) / 3));

  let pct: number;
  if (kind === 'build') {
    pct = clamp(POLITY_CONFIG.elders.buildVetoBasePct + disloyaltyShift, 10, 65);
  } else if (kind === 'abandon') {
    pct = clamp(POLITY_CONFIG.elders.abandonVetoPct + disloyaltyShift, 15, 75);
  } else {
    pct = clamp(POLITY_CONFIG.elders.forceVetoPct + disloyaltyShift, 15, 75);
  }
  return rng.chance(pct);
}

/** Per-beat polity progression (e.g. hereditary rival claimant gathering support). */
export function stepPolity(state: GameState, rng: Rng): void {
  if (state.era !== 'chiefdom' || !state.polity) return;

  if (state.polity === 'hereditary' && state.hereditary) {
    const claimant = byId(state, state.hereditary.claimantId);
    if (claimant?.alive && claimant.id !== state.hereditary.heirId) {
      const cfg = POLITY_CONFIG.hereditary;
      state.hereditary.claimantSupport = clamp(
        state.hereditary.claimantSupport + cfg.claimantSupportPerBeat,
        0,
        cfg.claimantMaxSupport,
      );
      if (rng.chance(40)) {
        claimant.power = clamp(claimant.power + 2, 0, 100);
      }
      if (state.hereditary.claimantSupport >= 26 && rng.chance(25)) {
        log(
          state,
          'whisper',
          `${claimant.name} draws quiet pledges from households who doubt the heir's claim.`,
          claimant.id,
        );
      }
    }
  }
}
