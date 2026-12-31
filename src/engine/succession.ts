import { POLITY_CONFIG, SUCCESSION_LINES } from '../content/index.ts';
import { byId, living, makeName } from './characters.ts';
import { crisisPending } from './crisis.ts';
import { addMemory, createMemory } from './debts.ts';
import { departCharacter } from './lifecycle.ts';
import { log } from './log.ts';
import { polityVoteWeight, setupHereditary } from './polity.ts';
import { Rng } from './rng.ts';
import type { DeathCause, GameState, Pending } from './types.ts';

export const SUCCESSION_BRIEFING_ID = 'succession';

/** A wound counts as the cause of death for this many turns. */
const WOUND_WINDOW = 4;
/** An injury (a set-piece wound) costs this much health. */
const WOUND_COST = 20;

/** The chief's life draws from its own stream so `state.rng` and replay order are untouched. */
export function chiefRng(seed: number, turn: number, salt: number): Rng {
  return Rng.fromSeed(
    (seed ^ 0x63686965 ^ Math.imul(turn + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) | 0,
  );
}

const fillLine = (t: string, vars: Record<string, string>) =>
  t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

/** One word for the chief's health, so the UI never reads the hidden number. */
export function describeChiefHealth(health: number): 'hale' | 'tiring' | 'ailing' | 'failing' {
  if (health >= 75) return 'hale';
  if (health >= 50) return 'tiring';
  if (health >= 25) return 'ailing';
  return 'failing';
}

/** The word for the chief's health in this state, or undefined for a save without a chief. */
export function chiefHealthWord(
  state: GameState,
): ReturnType<typeof describeChiefHealth> | undefined {
  return state.chief ? describeChiefHealth(state.chief.health) : undefined;
}

export function successionPending(state: GameState): Pending | undefined {
  return state.pending.find((p) => p.briefingId === SUCCESSION_BRIEFING_ID && p.succession);
}

/** The chief is hurt in a set piece: health drops and the wound is remembered. */
export function wound(state: GameState): void {
  if (!state.chief) return;
  state.chief.health = Math.max(0, state.chief.health - WOUND_COST);
  state.chief.injuredAt = state.turn;
}

/** The winter beat: a year older, and past forty the body starts to wear. */
export function ageChief(state: GameState): void {
  const chief = state.chief;
  if (!chief) return;
  const rng = chiefRng(state.seed, state.turn, 1);
  chief.age += 1;
  if (chief.age > 40) {
    chief.health = Math.max(0, chief.health - (rng.int(0, 3) + Math.floor((chief.age - 40) / 5)));
  }
}

/** Every season: a chief in poor health mends a little if the band ate well. */
export function recoverChief(state: GameState): void {
  const chief = state.chief;
  if (chief && chief.health < 60 && state.resources.food > 0) chief.health += 1;
}

/** Chance per mille that the chief dies this season. Integers only. */
export function deathChance(chief: { age: number; health: number }): number {
  return Math.max(0, chief.age - 45) * 2 + Math.max(0, 40 - chief.health) * 3;
}

function causeOf(state: GameState): DeathCause {
  const chief = state.chief!;
  if (chief.injuredAt !== undefined && state.turn - chief.injuredAt <= WOUND_WINDOW)
    return 'wounds';
  return chief.age >= 55 ? 'age' : 'illness';
}

function freshName(rng: Rng, taken: string[]): string {
  let name = makeName(rng);
  for (let i = 0; i < 20 && taken.includes(name); i++) name = makeName(rng);
  return name;
}

/** One draw a season, after the coup check. May open the succession matter. */
export function deathRoll(state: GameState): void {
  const chief = state.chief;
  if (!chief || state.status.kind !== 'playing') return;
  const rng = chiefRng(state.seed, state.turn, 2);
  const roll = rng.int(0, 999);
  if (successionPending(state) || crisisPending(state)) return;
  if (roll >= deathChance(chief)) return;
  const cause = causeOf(state);
  const deadName = state.leaderName;
  state.journey = undefined;
  log(state, 'season', fillLine(SUCCESSION_LINES.deaths[cause], { dead: deadName }));
  const reign = state.reigns?.[state.reigns.length - 1];
  if (reign && reign.to === undefined) {
    reign.to = state.turn;
    reign.cause = cause;
  }
  const names: string[] = [deadName];
  const candidates: { name: string; backerId?: string }[] = [];
  if (state.polity === 'hereditary' && state.hereditary) {
    const heir = byId(state, state.hereditary.heirId);
    if (heir?.alive) {
      names.push(heir.name);
      candidates.push({ name: heir.name, backerId: heir.id });
    }
    const claimant = byId(state, state.hereditary.claimantId);
    if (claimant?.alive && claimant.id !== heir?.id) {
      const cName = freshName(rng, names);
      names.push(cName);
      candidates.push({ name: cName, backerId: claimant.id });
    }
  }
  const backers = [...living(state)]
    .filter((b) => !candidates.some((c) => c.backerId === b.id))
    .sort((a, b) => b.power - a.power || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, 3 - candidates.length));
  for (const b of backers) {
    const name = freshName(rng, names);
    names.push(name);
    candidates.push({ name, backerId: b.id });
  }
  while (candidates.length < 2) {
    const name = freshName(rng, names);
    names.push(name);
    candidates.push({ name });
    log(state, 'court', fillLine(SUCCESSION_LINES.elders, { name }));
  }
  state.pending.push({
    briefingId: SUCCESSION_BRIEFING_ID,
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    succession: { deadName, cause, candidates },
  });
}

/** The band acclaims a successor; you play on as them. False for an unknown matter or choice. */
export function answerSuccession(
  state: GameState,
  instanceId: string,
  speakFor: number | null,
): boolean {
  const p = state.pending.find((x) => x.instanceId === instanceId);
  const matter = p?.succession;
  if (!p || !matter || p.briefingId !== SUCCESSION_BRIEFING_ID) return false;
  const { candidates } = matter;
  const rng = chiefRng(state.seed, state.turn, 3);
  if (
    speakFor !== null &&
    !(Number.isInteger(speakFor) && speakFor >= 0 && speakFor < candidates.length)
  )
    return false;
  if (speakFor !== null) {
    log(state, 'court', fillLine(SUCCESSION_LINES.household, { name: candidates[speakFor]!.name }));
  } else {
    log(state, 'court', SUCCESSION_LINES.aside);
  }
  const candidateWeight = (c: { backerId?: string }, i: number): number => {
    const b = c.backerId ? byId(state, c.backerId) : undefined;
    const basePower = b?.alive ? b.power * polityVoteWeight(state, b) : 0;
    let bonus = speakFor === i ? 25 : 0;
    if (state.polity === 'hereditary' && state.hereditary) {
      if (c.backerId === state.hereditary.heirId) {
        bonus += POLITY_CONFIG.hereditary.heirSuccessionBonus;
      } else if (c.backerId === state.hereditary.claimantId) {
        bonus += state.hereditary.claimantSupport;
      }
    } else if (state.polity === 'elders' && b?.alive) {
      if (b.motivator === 'tradition' || b.motivator === 'duty') {
        bonus += POLITY_CONFIG.elders.successionTraditionBonus;
      }
    }
    return 10 + basePower + bonus;
  };
  const picked = rng.weighted(
    candidates.map((c, i) => ({
      item: i,
      weight: candidateWeight(c, i),
    })),
  );
  const winner = candidates[picked ?? 0]!;
  const backer = winner.backerId ? byId(state, winner.backerId) : undefined;
  state.leaderName = winner.name;
  state.chief = { age: rng.int(20, 32), health: rng.int(80, 95), reignStart: state.turn };
  state.reigns = [...(state.reigns ?? []), { name: winner.name, from: state.turn }];
  state.journey = undefined;
  log(
    state,
    'court',
    backer
      ? fillLine(SUCCESSION_LINES.acclaimedBacked, { name: winner.name, backer: backer.name })
      : fillLine(SUCCESSION_LINES.acclaimedElders, { name: winner.name }),
    backer?.id,
  );
  if (
    state.polity === 'hereditary' &&
    state.hereditary &&
    winner.backerId === state.hereditary.heirId
  ) {
    if (backer?.alive) {
      departCharacter(state, rng, backer);
    }
    setupHereditary(state, rng);
  }
  winCouncilAgain(state, winner.backerId, candidates);
  state.pending = state.pending.filter((x) => x.instanceId !== instanceId);
  return true;
}

const clamp100 = (n: number) => Math.max(0, Math.min(100, n));
/** Fresh characters start with this perceived loyalty: the chief knows nothing yet. */
const NEUTRAL_LOYALTY = 50;
const KINGMAKER_LOYALTY = 15;
const KINGMAKER_POWER = 10;
const LOSER_LOYALTY = 10;

/**
 * Loyalty to the old ruler does not transfer (D-013). The council's bond with the new chief starts
 * over: ruler memories go, favour zeroes, loyalty moves halfway to neutral. The kingmaker is
 * rewarded and holds a debt; the backers of the losing candidates sour and begin to plot.
 */
function winCouncilAgain(
  state: GameState,
  kingmakerId: string | undefined,
  candidates: { backerId?: string }[],
): void {
  const losers = new Set(
    candidates.map((c) => c.backerId).filter((id): id is string => !!id && id !== kingmakerId),
  );
  for (const c of [...living(state)].sort((a, b) => a.id.localeCompare(b.id))) {
    // memories aimed at another advisor stay; the rest were about the old ruler
    c.memories = c.memories.filter((m) => m.targetId !== undefined);
    c.favor = 0;
    c.traits.loyalty = clamp100(Math.round((c.traits.loyalty + 50) / 2));
    c.perceived.loyalty = NEUTRAL_LOYALTY;
    if (c.id === kingmakerId) {
      c.traits.loyalty = clamp100(c.traits.loyalty + KINGMAKER_LOYALTY);
      c.power = clamp100(c.power + KINGMAKER_POWER);
      addMemory(
        c,
        createMemory(state, 'promised', { summary: 'You were raised on my voice', weight: 4 }),
      );
    } else if (losers.has(c.id)) {
      c.traits.loyalty = clamp100(c.traits.loyalty - LOSER_LOYALTY);
      c.plotting += Math.floor(c.traits.ambition / 10);
    }
  }
  log(state, 'court', SUCCESSION_LINES.learnAgain);
}
