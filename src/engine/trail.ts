import { byId } from './characters.ts';
import { crisisPending } from './crisis.ts';
import type { GameState, LogEntry, Resolution } from './types.ts';

export type TrailClueKind = 'whisper' | 'misreport' | 'census' | 'grudge' | 'plot';

/** One sign that pointed at the plotter, shown on the game-over screen. Hidden truth: reveal only then. */
export interface TrailClue {
  turn: number;
  kind: TrailClueKind;
  text: string;
  unattributed?: boolean;
}

/** The plotter of a coup ending: the open crisis, else the actor of the last coup log entry. */
export function coupPlotterId(state: GameState): string | undefined {
  const open = crisisPending(state)?.crisis?.plotterId;
  if (open) return open;
  for (let i = state.log.length - 1; i >= 0; i--) {
    const e = state.log[i]!;
    if (e.kind === 'coup' && e.characterId) return e.characterId;
  }
  return undefined;
}

/** What a plotter told of a neighbouring clan against the truth, or undefined for other lies. */
function clanMisreport(r: Resolution): string | undefined {
  if (!r.clanReport) return undefined;
  const { truth, told } = r.clanReport;
  const said = [
    told.mood !== truth.mood && `said the clan was ${told.mood} when it was ${truth.mood}`,
    told.size !== truth.size &&
      `said it numbered about ${told.size} when it numbered ${truth.size}`,
  ].filter(Boolean);
  return said.length > 0 ? said.join(' and ') : 'misreported a neighbouring clan';
}

/**
 * The aggregate winter census gap carries no characterId, yet it is the only census clue when no
 * individual lie was exposed. Attribute it to the plotter in the game-over context.
 */
function isAggregateCensusGap(e: LogEntry): boolean {
  return (
    e.kind === 'census' &&
    !e.characterId &&
    !e.targetCharacterId &&
    e.text.includes('differs from what you were told')
  );
}

/** Log entries that pointed at the plotter: their own words, census gaps, and the coup itself. */
function logClues(state: GameState, plotterId: string): TrailClue[] {
  const clues: TrailClue[] = [];
  for (const e of state.log) {
    const involved = e.characterId === plotterId || e.targetCharacterId === plotterId;
    const unattributed = !involved && isAggregateCensusGap(e);
    if (!involved && !unattributed) continue;
    if (e.kind === 'whisper') clues.push({ turn: e.turn, kind: 'whisper', text: e.text });
    else if (e.kind === 'census')
      clues.push({
        turn: e.turn,
        kind: 'census',
        text: e.text,
        ...(unattributed ? { unattributed: true } : {}),
      });
    else if (e.kind === 'coup') clues.push({ turn: e.turn, kind: 'plot', text: e.text });
  }
  return clues;
}

/** The clues that pointed at one advisor, in turn order, from the log, resolutions and memories. */
export function hindsightTrail(state: GameState, plotterId: string): TrailClue[] {
  const plotter = byId(state, plotterId);
  const name = plotter?.name ?? 'The plotter';
  const clues: TrailClue[] = logClues(state, plotterId);
  for (const r of state.resolutions) {
    if (r.delegateId !== plotterId) continue;
    const parts = [
      r.misunderstood && 'misread what you asked',
      r.diverted && 'bent the order to serve themselves',
      r.lied && (clanMisreport(r) ?? `reported a ${r.reportedOutcome} when it was a ${r.outcome}`),
    ].filter(Boolean);
    if (parts.length === 0) continue;
    clues.push({
      turn: r.turn,
      kind: 'misreport',
      text: `${name} ${parts.join(' and ')}.`,
    });
  }
  for (const m of plotter?.memories ?? []) {
    if (m.kind === 'credit_taken' || m.kind === 'passed_over')
      clues.push({ turn: m.turn, kind: 'grudge', text: m.summary });
  }
  const seen = new Set<string>();
  return clues
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.turn - b.c.turn || a.i - b.i)
    .map((x) => x.c)
    .filter((c) => {
      const key = `${c.turn}|${c.kind}|${c.text}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
