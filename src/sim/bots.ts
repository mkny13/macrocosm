import { BRIEFINGS } from '../content/index.ts';
import { reduce } from '../engine/game.ts';
import { Rng } from '../engine/rng.ts';
import type { Action, GameState } from '../engine/types.ts';

// Simple automated players, used by tests and the balance simulator.
// They see the same information as a human: never `traits`, only `perceived`.

export type Bot = (state: GameState, rng: Rng) => Action[];

/** Gives random orders to random council members; never treats anyone. */
export const randomBot: Bot = (state, rng) => {
  const council = state.characters.filter((c) => c.alive);
  return state.pending.flatMap((p): Action[] => {
    if (p.candidates && p.candidates.length > 0) {
      const cand = rng.pick(p.candidates);
      return [
        {
          type: 'appoint',
          instanceId: p.instanceId,
          candidateId: cand.id,
        },
      ];
    }
    if (council.length === 0) return [];
    const b = BRIEFINGS.find((x) => x.id === p.briefingId);
    const options = p.options ?? b?.options ?? [];
    if (options.length === 0) return [];
    const opt = rng.pick(options);
    const delegate = rng.pick(council);
    return [
      {
        type: 'order',
        order: { instanceId: p.instanceId, optionId: opt.id, delegateId: delegate.id },
      },
    ];
  });
};

const STANDING_PLAN = [
  { directiveId: 'ration-stores', office: 'elder' },
  { directiveId: 'guard-camp', office: 'warleader' },
] as const;

/** Believed-only trigger for each standing order the sensible bot uses. */
function standingWanted(state: GameState, directiveId: string): boolean {
  if (directiveId === 'ration-stores') return state.believed.food < 100;
  // The rival's strength is hidden; a recently reported threat stands in for "strong".
  return state.log.some((l) => l.kind === 'threat' && l.turn >= state.turn - 2);
}

/** Issue up to 2 sensible standing orders; revoke when the need passes or the holder is overloaded. */
function standingActions(state: GameState, council: GameState['characters']): Action[] {
  const out: Action[] = [];
  const active = state.standing ?? [];
  let count = active.length;
  for (const o of active) {
    const holder = council.find((c) => c.id === o.holderId);
    const plan = STANDING_PLAN.find((p) => p.directiveId === o.directiveId);
    if (!plan) continue;
    if (!holder || holder.load >= holder.capacity || !standingWanted(state, o.directiveId)) {
      out.push({ type: 'revokeStanding', id: o.id });
      count--;
    }
  }
  for (const plan of STANDING_PLAN) {
    if (count >= 2) break;
    if (active.some((o) => o.directiveId === plan.directiveId)) continue;
    const holder = council.find((c) => c.office === plan.office);
    if (!holder || holder.burnout || holder.load >= holder.capacity) continue;
    if (!standingWanted(state, plan.directiveId)) continue;
    out.push({ type: 'issueStanding', directiveId: plan.directiveId, holderId: holder.id });
    count++;
  }
  return out;
}

/** Distributes tasks across eligible council members to avoid overloading any single advisor. */
export const sensibleBot: Bot = (state, rng) => {
  const council = state.characters.filter((c) => c.alive);
  const assigned = new Map<string, number>(council.map((c) => [c.id, c.load]));

  const actions: Action[] = state.pending.flatMap((p): Action[] => {
    if (p.candidates && p.candidates.length > 0) {
      const sortedCandidates = [...p.candidates].sort((a, b) => {
        const scoreA =
          a.backer.kind === 'advisor'
            ? 100 - (council.find((c) => c.id === a.backer.id)?.favor ?? 0)
            : state.believed.cohesion < 50
              ? 85
              : 40;
        const scoreB =
          b.backer.kind === 'advisor'
            ? 100 - (council.find((c) => c.id === b.backer.id)?.favor ?? 0)
            : state.believed.cohesion < 50
              ? 85
              : 40;
        if (scoreA !== scoreB) return scoreB - scoreA;
        return a.id.localeCompare(b.id);
      });
      const chosen = sortedCandidates[0]!;
      return [
        {
          type: 'appoint',
          instanceId: p.instanceId,
          candidateId: chosen.id,
        },
      ];
    }
    if (council.length === 0) return [];
    const b = BRIEFINGS.find((x) => x.id === p.briefingId);
    const options = p.options ?? b?.options ?? [];
    if (options.length === 0) return [];
    let opt = options[0] as (typeof options)[number];

    if (b?.routeOptions) {
      // Believed info only: move when a neighbour's believed game is clearly better or here is worn out.
      const hereGame = state.world.believed[state.world.here]?.traits.game ?? 50;
      const best = options
        .filter((o) => o.id.startsWith('move:'))
        .map((o) => ({ o, game: state.world.believed[o.id.slice(5)]?.traits.game ?? 0 }))
        .sort((x, y) => y.game - x.game || x.o.id.localeCompare(y.o.id))[0];
      const shouldMove = best && (hereGame <= 30 || best.game >= hereGame + 10);
      opt = shouldMove ? best.o : (options.find((o) => o.id === 'stay') ?? opt);
    } else {
      opt = rng.pick(options);
    }
    const canDo = council.filter((c) => opt.delegates.includes(c.office));
    const candidates = canDo.length > 0 ? canDo : council;

    // Pick candidate avoiding burnout, then lowest assigned load, then natural fit / competence
    const sorted = [...candidates].sort((a, b) => {
      const burnA = a.burnout ? 1 : 0;
      const burnB = b.burnout ? 1 : 0;
      if (burnA !== burnB) return burnA - burnB;

      const loadA = assigned.get(a.id) ?? 0;
      const loadB = assigned.get(b.id) ?? 0;
      if (loadA !== loadB) return loadA - loadB;

      const natA = opt.delegates[0] === a.office ? 1 : 0;
      const natB = opt.delegates[0] === b.office ? 1 : 0;
      if (natA !== natB) return natB - natA;

      const compDiff = b.perceived.competence - a.perceived.competence;
      if (compDiff !== 0) return compDiff;

      return a.id.localeCompare(b.id);
    });

    // Road hazards go to the march leader, the natural delegate on the road.
    const leader = b?.when.hazard
      ? council.find((c) => c.id === state.world.travel?.leaderId)
      : undefined;
    const chosen = leader ?? sorted[0] ?? (council.length > 0 ? rng.pick(council) : undefined);
    if (!chosen) return [];
    assigned.set(chosen.id, (assigned.get(chosen.id) ?? 0) + 1);

    return [
      {
        type: 'order',
        order: { instanceId: p.instanceId, optionId: opt.id, delegateId: chosen.id },
      },
    ];
  });
  // React to whispers from this season: rebuke the accused if the informant seems honest.
  const accused = state.log
    .filter((l) => l.turn === state.turn - 1 && l.kind === 'whisper' && l.characterId)
    .map((l) => {
      const informant = council.find((c) => c.id === l.characterId);
      const target = council.find((c) => c.id !== l.characterId && l.text.includes(`${c.name} `));
      return informant && informant.perceived.honesty >= 50 ? target : undefined;
    })
    .find((c) => c !== undefined);
  if (accused)
    actions.push({
      type: 'treat',
      characterId: accused.id,
      treatment: accused.power > 45 ? 'rebuke' : 'banish',
    });
  actions.push(...standingActions(state, council));
  const coldest = [...council].sort((a, b) => a.favor - b.favor || a.id.localeCompare(b.id))[0];
  if (coldest) actions.push({ type: 'treat', characterId: coldest.id, treatment: 'praise' });
  return actions;
};

/** Always delegates to the highest-perceived-competence advisor, testing that over-reliance triggers burnout. */
export const favouriteBot: Bot = (state, rng) => {
  const council = state.characters.filter((c) => c.alive);
  const favourite = [...council].sort(
    (a, b) => b.perceived.competence - a.perceived.competence || a.id.localeCompare(b.id),
  )[0];

  const actions: Action[] = state.pending.flatMap((p): Action[] => {
    if (p.candidates && p.candidates.length > 0) {
      const cand = p.candidates[0]!;
      return [
        {
          type: 'appoint',
          instanceId: p.instanceId,
          candidateId: cand.id,
        },
      ];
    }
    if (council.length === 0 || !favourite) return [];
    const b = BRIEFINGS.find((x) => x.id === p.briefingId);
    const options = p.options ?? b?.options ?? [];
    if (options.length === 0) return [];
    const opt = rng.pick(options);
    const delegate = favourite ?? (council.length > 0 ? rng.pick(council) : undefined);
    if (!delegate) return [];
    return [
      {
        type: 'order',
        order: { instanceId: p.instanceId, optionId: opt.id, delegateId: delegate.id },
      },
    ];
  });

  const coldest = [...council].sort((a, b) => a.favor - b.favor || a.id.localeCompare(b.id))[0];
  if (coldest) actions.push({ type: 'treat', characterId: coldest.id, treatment: 'praise' });
  return actions;
};

/** Play a whole game. Returns the final state and every action taken (for replays). */
export function playGame(state: GameState, bot: Bot, botSeed: number, maxTurns = 80) {
  const rng = Rng.fromSeed(botSeed);
  const actions: Action[] = [];
  let s = state;
  for (let i = 0; i < maxTurns && s.status.kind === 'playing'; i++) {
    if (s.activeTriumph) {
      const ack: Action = { type: 'acknowledgeTriumph' };
      actions.push(ack);
      s = reduce(s, ack);
    }
    for (const a of [...bot(s, rng), { type: 'endSeason' } as const]) {
      actions.push(a);
      s = reduce(s, a);
      if (s.activeTriumph) {
        const ack: Action = { type: 'acknowledgeTriumph' };
        actions.push(ack);
        s = reduce(s, ack);
      }
    }
  }
  return { state: s, actions };
}

export type LossClassification = 'coup' | 'raid' | 'starvation' | 'cohesion';

/** Classifies the primary hazard that led to defeat in a lost game. */
export function classifyLoss(state: GameState): LossClassification {
  if (state.status.kind !== 'lost') {
    throw new Error('classifyLoss called on a non-lost game');
  }
  if (state.status.reason.includes('seized power')) {
    return 'coup';
  }
  // A raid caused loss if there was a recent unrepelled raid, whether reported truthfully ("could not hold")
  // or dishonestly ("They took little. We held.").
  const recentRaid = state.log.some(
    (l) => l.kind === 'threat' && l.turn >= state.turn - 1 && !l.text.includes('drove them off'),
  );
  if (recentRaid) {
    return 'raid';
  }
  if (state.status.reason.includes('Too few of your people remain')) {
    return 'starvation';
  }
  return 'cohesion';
}
