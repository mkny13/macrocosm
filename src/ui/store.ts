import { useCallback, useEffect, useRef, useState } from 'react';
import { type Action, type GameState, newGame, reduce, upgradeSave } from '../engine/index.ts';
import { composeMatters, needsText } from '../llm/composeMatter.ts';
import { getSample } from '../llm/sample.ts';
import { modelSummarizer, rememberTalks, seasonTalks, summarizeTalks } from '../llm/talkMemory.ts';
import { needsThreadText, writeThreadMatters } from '../llm/threadMatter.ts';
import { clearTranscripts, loadTranscripts } from './talkLog.ts';

// UI-side game store. The engine is pure; this hook owns the current state,
// autosaves to localStorage (best effort) and exposes `dispatch`.

export const SAVE_KEY = 'macrocosm.save.v3';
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
    const s = JSON.parse(raw);
    // Upgrade version-3 saves missing newer fields (e.g. motivators/talents); reject pre-v3 or corrupt.
    return upgradeSave(s);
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
  // Once per season, with a model present, it writes the scene of each composed matter. The council
  // is never blocked: matters show the card's plain text until the words arrive (issue #183).
  // Keyed by the matters waiting for words, so a matter that breaks in mid-season (#172) gets its
  // own once, and a failed attempt is not retried in a loop.
  const turn = state?.turn;
  const composedKey = useRef<string | null>(null);
  const waiting = state
    ? [...needsText(state), ...needsThreadText(state)].map((p) => p.instanceId).join(',')
    : '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the matters waiting for words change
  useEffect(() => {
    if (!state || !waiting) return;
    const key = `${state.seed}:${state.turn}:${waiting}`;
    if (composedKey.current === key) return;
    composedKey.current = key;
    let live = true;
    void getSample().then(async (sample) => {
      if (!sample || !live) return;
      // Composed scenes and come-back threads (#179) are written side by side.
      const [scenes, threads] = await Promise.all([
        composeMatters(state, sample),
        writeThreadMatters(state, sample),
      ]);
      const actions = [...scenes, ...threads];
      if (!live) return;
      for (const a of actions) setState((s) => (s ? reduce(s, a) : s));
    });
    return () => {
      live = false;
    };
  }, [waiting]);
  // At each new season, the talk of the one just ended is summarized per advisor and stored as
  // talk memory (#205). Outside reduce: talkMemory is read only by the talk and the judge. Also
  // catches up on load if the page closed before the summary landed.
  const rememberedTurn = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the season changes
  useEffect(() => {
    if (!state || state.turn < 1 || rememberedTurn.current === state.turn) return;
    rememberedTurn.current = state.turn;
    const ended = state.turn - 1;
    const transcripts = loadTranscripts(state.seed);
    if (!seasonTalks(transcripts, ended).size) return;
    const seed = state.seed;
    void getSample().then(async (sample) => {
      const entries = await summarizeTalks(
        state,
        ended,
        transcripts,
        sample ? modelSummarizer(sample) : undefined,
      );
      if (entries.length) setState((s) => (s && s.seed === seed ? rememberTalks(s, entries) : s));
    });
  }, [turn]);
  const dispatch = useCallback((a: Action) => setState((s) => (s ? reduce(s, a) : s)), []);
  const start = useCallback((seed?: number) => {
    const s = newGame(seed ?? randomSeed());
    // A reused seed must not inherit the last game's talk as memory (#205).
    clearTranscripts(s.seed);
    setState(s);
  }, []);
  const quit = useCallback(() => setState(null), []);
  return { state, dispatch, start, quit };
}
