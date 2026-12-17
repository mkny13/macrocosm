import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type Action,
  type ClanSetting,
  type GameState,
  newGame,
  reduce,
  type StartPoint,
  type Temperament,
  upgradeSave,
} from '../engine/index.ts';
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

function shouldWriteSave(s: GameState): boolean {
  const existing = loadSave();
  if (!existing) return true;
  if (existing.seed !== s.seed) return false;
  return s.turn >= existing.turn;
}

function writeSave(s: GameState | null, force = false): void {
  try {
    if (force) {
      if (s) localStorage.setItem(SAVE_KEY, JSON.stringify(s));
      else localStorage.removeItem(SAVE_KEY);
      return;
    }
    if (!s || !shouldWriteSave(s)) return;
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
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
  const gameIdRef = useRef(0);
  // Once per season, with a model present, it writes the scene of each composed matter. The council
  // is never blocked: matters show the card's plain text until the words arrive (issue #183).
  // Each matter is asked for once, so a matter that breaks in mid-season (#172) gets its own words
  // without redoing, or cancelling, the ones already being written; a failure is not retried.
  const turn = state?.turn;
  const asked = useRef(new Set<string>());
  const waiting = state
    ? [...needsText(state), ...needsThreadText(state)].map((p) => p.instanceId).join(',')
    : '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the matters waiting for words change
  useEffect(() => {
    if (!state || !waiting) return;
    const tag = (id: string) => `${state.seed}:${id}`;
    const fresh = state.pending.filter((p) => !asked.current.has(tag(p.instanceId)));
    const ids = new Set(fresh.map((p) => p.instanceId));
    const only = { ...state, pending: state.pending.filter((p) => ids.has(p.instanceId)) };
    if (!needsText(only).length && !needsThreadText(only).length) return;
    for (const id of ids) asked.current.add(tag(id));
    const seed = state.seed;
    const gameId = state.gameId;
    void getSample().then(async (sample) => {
      if (!sample) return;
      // Composed scenes and come-back threads (#179) are written side by side.
      const [scenes, threads] = await Promise.all([
        composeMatters(only, sample),
        writeThreadMatters(only, sample),
      ]);
      for (const a of [...scenes, ...threads])
        setState((s) => (s && s.seed === seed && s.gameId === gameId ? reduce(s, a) : s));
    });
  }, [waiting]);
  // At each new season, the talk of the one just ended is summarized per advisor and stored as
  // talk memory (#205). Outside reduce: talkMemory is read only by the talk and the judge. Also
  // catches up on load if the page closed before the summary landed.
  const rememberedTurn = useRef<number | null>(null);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== SAVE_KEY && e.key !== null) return;
      const next = loadSave();
      setState((prev) => {
        if (prev?.seed !== next?.seed) rememberedTurn.current = null;
        return next;
      });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the season changes
  useEffect(() => {
    if (!state || state.turn < 1 || rememberedTurn.current === state.turn) return;
    rememberedTurn.current = state.turn;
    const ended = state.turn - 1;
    const transcripts = loadTranscripts(state.seed);
    if (!seasonTalks(transcripts, ended).size) return;
    const seed = state.seed;
    const gameId = state.gameId;
    void getSample().then(async (sample) => {
      const entries = await summarizeTalks(
        state,
        ended,
        transcripts,
        sample ? modelSummarizer(sample) : undefined,
      );
      if (entries.length)
        setState((s) =>
          s && s.seed === seed && s.gameId === gameId ? rememberTalks(s, entries) : s,
        );
    });
  }, [turn]);
  const dispatch = useCallback((a: Action) => setState((s) => (s ? reduce(s, a) : s)), []);
  const start = useCallback(
    (seed?: number, clanCount?: ClanSetting, temperament?: Temperament, from?: StartPoint) => {
      const opts: { clanCount?: ClanSetting; temperament?: Temperament; start?: StartPoint } = {};
      if (clanCount) opts.clanCount = clanCount;
      if (temperament) opts.temperament = temperament;
      if (from) opts.start = from;
      const s = newGame(seed ?? randomSeed(), Object.keys(opts).length ? opts : undefined);
      gameIdRef.current += 1;
      s.gameId = gameIdRef.current;
      // A reused seed must not inherit the last game's talk as memory (#205).
      clearTranscripts(s.seed);
      rememberedTurn.current = null;
      asked.current.clear();
      writeSave(s, true);
      setState(s);
    },
    [],
  );
  const quit = useCallback(() => {
    rememberedTurn.current = null;
    asked.current.clear();
    writeSave(null, true);
    setState(null);
  }, []);
  return { state, dispatch, start, quit };
}
