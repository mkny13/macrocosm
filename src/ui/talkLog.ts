// Talk transcripts, kept per game in this browser (never in GameState). One per advisor talked
// with alone, and one for the council. Read at season end to summarize the talk (#205).
import type { TranscriptLine } from '../llm/talkMemory.ts';

const PREFIX = 'macrocosm.talk.';
export const talkKey = (seed: number, scope: string) => `${PREFIX}${seed}.${scope}`;

export function loadLines(key: string): TranscriptLine[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as TranscriptLine[]).slice(-60) : [];
  } catch {
    return [];
  }
}

export function saveLines(key: string, lines: TranscriptLine[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(lines.slice(-60)));
  } catch {}
}

/** Every stored transcript of this game. */
export function loadTranscripts(seed: number): TranscriptLine[][] {
  const out: TranscriptLine[][] = [];
  try {
    const mine = `${PREFIX}${seed}.`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(mine)) out.push(loadLines(k));
    }
  } catch {}
  return out;
}

/** Forgets every transcript of a seed, so a new game on a reused seed starts with no old talk. */
export function clearTranscripts(seed: number): void {
  try {
    const mine = `${PREFIX}${seed}.`;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(mine)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {}
}
