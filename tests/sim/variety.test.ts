import { describe, expect, it } from 'vitest';
import { newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { GameState } from '../../src/engine/types.ts';
import { sensibleBot } from '../../src/sim/bots.ts';

// Seeded sensible-bot games until 200 seasons are collected. A "season" is the set of composed
// matters drawn when it begins.
function collect(target: number) {
  const seasons: { game: number; seeds: string[]; pairs: string[]; sets: Map<string, string> }[] =
    [];
  for (let seed = 1; seasons.length < target && seed < 200; seed++) {
    let s: GameState = newGame(seed);
    const rng = Rng.fromSeed(seed + 1000);
    let seen = new Set<string>();
    for (let i = 0; i < 80 && s.status.kind === 'playing' && seasons.length < target; i++) {
      const fresh = s.pending.filter((p) => p.composed && !seen.has(p.instanceId));
      seasons.push({
        game: seed,
        seeds: fresh.map((p) => p.composed!.seedId),
        pairs: fresh.flatMap((p) =>
          p.composed!.factors.map((f) => `${p.composed!.seedId}|${f.id}`),
        ),
        sets: new Map(
          fresh.map((p) => [
            p.composed!.seedId,
            p
              .composed!.factors.map((f) => f.id)
              .sort()
              .join('+'),
          ]),
        ),
      });
      seen = new Set([...seen, ...s.pending.map((p) => p.instanceId)]);
      if (s.activeTriumph) s = reduce(s, { type: 'acknowledgeTriumph' });
      for (const a of [...sensibleBot(s, rng), { type: 'endSeason' } as const]) {
        s = reduce(s, a);
        if (s.activeTriumph) s = reduce(s, { type: 'acknowledgeTriumph' });
      }
    }
  }
  return seasons;
}

describe('situation variety', () => {
  const seasons = collect(200);

  it('collected 200 seasons', () => expect(seasons).toHaveLength(200));

  it('yields at least 40 distinct (seed, factor) pairs', () => {
    expect(new Set(seasons.flatMap((x) => x.pairs)).size).toBeGreaterThanOrEqual(40);
  });

  it('the outsiders-strangers factor appears in at least one (seed, factor) pair', () => {
    const pairs = seasons.flatMap((x) => x.pairs);
    expect(pairs.some((p) => p.endsWith('|outsiders-strangers'))).toBe(true);
  });

  it('the most frequent seed appears with at least 5 distinct factor sets', () => {
    const counts = new Map<string, number>();
    const sets = new Map<string, Set<string>>();
    for (const x of seasons)
      for (const [seed, set] of x.sets) {
        counts.set(seed, (counts.get(seed) ?? 0) + 1);
        sets.set(seed, (sets.get(seed) ?? new Set()).add(set));
      }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    expect(sets.get(top)!.size).toBeGreaterThanOrEqual(5);
  });

  it('no seed is drawn in two consecutive seasons of the same game', () => {
    for (let i = 1; i < seasons.length; i++) {
      const a = seasons[i - 1]!;
      const b = seasons[i]!;
      if (a.game !== b.game) continue;
      for (const seed of b.seeds) expect(a.seeds, `${seed} in game ${b.game}`).not.toContain(seed);
    }
  });
});
