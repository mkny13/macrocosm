import type { GameState } from '../../src/engine/index.ts';

/**
 * A game with a raider (#273): when the draw gave none, the lowest-feeling clan raids, at the
 * strength every game used to start with. Lets seed-pinned tests keep the game they were written on.
 */
export function withRaider(g: GameState): GameState {
  if (g.clans.rivalId) return g;
  const ids = Object.keys(g.clans.truth);
  g.clans.rivalId = ids.reduce((a, b) =>
    g.clans.truth[b]!.feeling < g.clans.truth[a]!.feeling ? b : a,
  );
  g.rivalStrength = 12;
  return g;
}
