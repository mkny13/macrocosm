// The chief's orders in their own words, kept per game in this browser until judged.
import type { FreeOrder, FreeOrderBook } from '../llm/audience.ts';

const key = (seed: number) => `macrocosm.freeorders.${seed}`;

export function loadFreeOrders(seed: number): FreeOrder[] {
  try {
    const raw = localStorage.getItem(key(seed));
    return raw ? (JSON.parse(raw) as FreeOrder[]) : [];
  } catch {
    return [];
  }
}

export function saveFreeOrders(seed: number, list: FreeOrder[]): void {
  try {
    localStorage.setItem(key(seed), JSON.stringify(list.slice(-60)));
  } catch {}
}

/** Orders given this season and not yet judged. */
export function unjudged(seed: number, turn: number): FreeOrder[] {
  return loadFreeOrders(seed).filter((o) => o.turn === turn && !o.judged);
}

export function markJudged(seed: number, ids: string[]): void {
  saveFreeOrders(
    seed,
    loadFreeOrders(seed).map((o) => (ids.includes(o.id) ? { ...o, judged: true } : o)),
  );
}

/** A book that reads and writes this browser's store; `onChange` lets the UI refresh. */
export function freeOrderBook(seed: number, onChange: () => void): FreeOrderBook {
  return {
    list: () => loadFreeOrders(seed),
    add: (o) => {
      saveFreeOrders(seed, [...loadFreeOrders(seed), o]);
      onChange();
    },
    replace: (match) => {
      saveFreeOrders(
        seed,
        loadFreeOrders(seed).filter((o) => !match(o)),
      );
    },
  };
}
