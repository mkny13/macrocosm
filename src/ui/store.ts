import { useCallback, useEffect, useState } from 'react';
import { type Action, type GameState, newGame, reduce } from '../engine/index.ts';

// UI-side game store. The engine is pure; this hook owns the current state,
// autosaves to localStorage (best effort) and exposes `dispatch`.

const SAVE_KEY = 'macrocosm.save.v3';
const V2_SAVE_KEY = 'macrocosm.save.v2';
const V1_SAVE_KEY = 'macrocosm.save.v1';

export function loadSave(): GameState | null {
  try {
    if (localStorage.getItem(V1_SAVE_KEY)) {
      localStorage.removeItem(V1_SAVE_KEY);
    }
    if (localStorage.getItem(V2_SAVE_KEY)) {
      localStorage.removeItem(V2_SAVE_KEY);
    }
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as GameState;
    // Version-3 saves written before places/travel existed have no `world`; reset them.
    return s.version === 3 && s.world && typeof s.world.here === 'string' ? s : null;
  } catch {
    return null;
  }
}

function writeSave(s: GameState | null): void {
  try {
    if (s) localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    else localStorage.removeItem(SAVE_KEY);
  } catch {
    // Storage can be unavailable (private mode, previews). The game still plays.
  }
}

export function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] ?? 1) >>> 1;
}

export function useGame() {
  const [state, setState] = useState<GameState | null>(() => loadSave());
  useEffect(() => writeSave(state), [state]);
  const dispatch = useCallback((a: Action) => setState((s) => (s ? reduce(s, a) : s)), []);
  const start = useCallback((seed?: number) => setState(newGame(seed ?? randomSeed())), []);
  const quit = useCallback(() => setState(null), []);
  return { state, dispatch, start, quit };
}
