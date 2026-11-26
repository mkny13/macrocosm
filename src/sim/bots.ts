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
  return state.pending.map((p) => {
    const b = BRIEFINGS.find((x) => x.id === p.briefingId);
    const options = p.options ?? b?.options ?? [];
    const opt = rng.pick(options);
    return {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: opt.id, delegateId: rng.pick(council).id },
    };
  });
};

/** Delegates to the natural office holder and praises the lowest-favor advisor. */
export const sensibleBot: Bot = (state, rng) => {
  const council = state.characters.filter((c) => c.alive);
  const actions: Action[] = state.pending.map((p) => {
    const b = BRIEFINGS.find((x) => x.id === p.briefingId);
    const options = p.options ?? b?.options ?? [];
    let opt = options[0];

    if (p.briefingId === 'break-camp' || b?.routeOptions) {
      // Sensible bot considers believed game traits of neighbours vs current place
      const hereBelief = state.world.believed[state.world.here];
      const hereGame = hereBelief?.traits.game ?? 50;

      const candidates = options
        .filter((o) => o.id.startsWith('move:'))
        .map((o) => {
          const placeId = o.id.slice(5);
          const belief = state.world.believed[placeId];
          return {
            opt: o,
            game: belief?.traits.game ?? 0,
            placeId,
          };
        })
        .sort((a, b) => b.game - a.game || a.placeId.localeCompare(b.placeId));

      const best = candidates[0];
      // Move when believed game of neighbour is clearly higher or here is worn out
      const shouldMove = best && (hereGame <= 30 || best.game >= hereGame + 10);
      opt = shouldMove ? best.opt : (options.find((o) => o.id === 'stay') ?? options[0]);
    } else {
      opt = rng.pick(options);
    }

    const natural = council.find((c) => c.office === opt?.delegates[0]) ?? rng.pick(council);
    return {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: opt?.id ?? 'stay', delegateId: natural.id },
    };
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
