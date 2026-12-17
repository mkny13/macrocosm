// What a feedback note carries besides the player's words: enough for a builder to understand
// and replay the moment without asking. Everything here is read from the page (the autosave in
// localStorage, the DOM, the error buffer); nothing touches GameState.

import { type GameState, turnLabel } from '../../engine/index.ts';
import { SAVE_KEY } from '../store.ts';
import type { ErrorEntry } from './errors.ts';

export const RECENT_LOG = 30;
const TALK_LINES = 20;
const TALK_KEY_PREFIX = 'macrocosm.talk.';

export interface ImageRef {
  id: string;
  url: string;
  source: 'screen' | 'pasted' | 'attached';
}

export interface Environment {
  now: Date;
  build: string;
  userAgent: string;
  viewport: { width: number; height: number };
  surface: 'artifact' | 'pwa';
  screen: string;
}

export interface FeedbackRecord {
  text: string;
  createdAt: string;
  localTime: string;
  build: string;
  userAgent: string;
  viewport: { width: number; height: number };
  surface: 'artifact' | 'pwa';
  screen: string;
  seed: number | null;
  turn: number | null;
  season: string | null;
  status: string | null;
  recentLog: unknown[];
  errors: ErrorEntry[];
  /** The autosave as JSON text (truth included, for builders only), or null. */
  save: string | null;
  /** Set when the save was too big to inline and went up as an asset. */
  saveAsset?: { id: string; url: string };
  /** True when a save existed but could not be kept (too big and no asset store). */
  saveOmitted?: boolean;
  /** This seed's talk transcripts kept in the browser, last lines per scope. */
  talks: Record<string, unknown[]>;
  images: ImageRef[];
  triaged: false;
}

export interface Inputs {
  text: string;
  env: Environment;
  rawSave: string | null;
  errors: ErrorEntry[];
  talks: Record<string, unknown[]>;
  images: ImageRef[];
}

interface SaveSummary {
  seed?: unknown;
  turn?: unknown;
  era?: unknown;
  settlement?: unknown;
  status?: { kind?: unknown; reason?: unknown };
  log?: unknown;
}

function parseSave(raw: string | null): SaveSummary | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' ? (v as SaveSummary) : null;
  } catch {
    return null;
  }
}

function formatSaveSeason(save: SaveSummary | null, turn: number | null): string | null {
  if (turn === null) return null;
  const era: GameState['era'] = save?.era === 'chiefdom' ? 'chiefdom' : 'tribal';
  const rawSettle = save?.settlement as { sinceTurn?: unknown; placeId?: unknown } | undefined;
  const settlement =
    rawSettle && typeof rawSettle === 'object' && typeof rawSettle.sinceTurn === 'number'
      ? {
          sinceTurn: rawSettle.sinceTurn,
          placeId: typeof rawSettle.placeId === 'string' ? rawSettle.placeId : '',
        }
      : undefined;
  return turnLabel({ era, turn, settlement });
}
export function localTimeString(d: Date): string {
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const zone = `GMT${sign}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}:${pad(d.getSeconds())} ${zone}`;
}

export function buildRecord(input: Inputs): FeedbackRecord {
  const { env } = input;
  const save = parseSave(input.rawSave);
  const turn = typeof save?.turn === 'number' ? save.turn : null;
  const status = save?.status
    ? [save.status.kind, save.status.reason].filter((x) => typeof x === 'string').join(': ') || null
    : null;
  const log = Array.isArray(save?.log) ? save.log.slice(-RECENT_LOG) : [];
  return {
    text: input.text.trim(),
    createdAt: env.now.toISOString(),
    localTime: localTimeString(env.now),
    build: env.build,
    userAgent: env.userAgent,
    viewport: env.viewport,
    surface: env.surface,
    screen: env.screen,
    seed: typeof save?.seed === 'number' ? save.seed : null,
    turn,
    season: formatSaveSeason(save, turn),
    status,
    recentLog: log,
    errors: input.errors,
    save: save ? input.rawSave : null,
    talks: input.talks,
    images: input.images,
    triaged: false,
  };
}

/** The db document id: ISO time plus seed, both legal path characters. */
export function recordId(r: Pick<FeedbackRecord, 'createdAt' | 'seed'>): string {
  return `${r.createdAt}-${r.seed ?? 'noseed'}`;
}

/** Plain words for where the player is: the screen, open dialogs, selected tabs. */
export function describeScreen(doc: Document): string {
  const outside = (el: Element) => !el.closest('[data-feedback]');
  const label = (el: Element): string => {
    const aria = el.getAttribute('aria-label');
    if (aria) return aria;
    const by = el.getAttribute('aria-labelledby');
    const ref = by ? doc.getElementById(by) : null;
    if (ref?.textContent) return ref.textContent.trim();
    return (
      el.querySelector('h1,h2,h3')?.textContent?.trim() ?? el.getAttribute('data-testid') ?? ''
    );
  };
  const parts: string[] = [];
  const title = [...doc.querySelectorAll('.title h1')].find(outside);
  if (title) parts.push(`screen: ${title.textContent?.trim()}`);
  else if (doc.querySelector('.shell')) parts.push('screen: council');
  if ([...doc.querySelectorAll('[data-testid="intro-container"]')].some(outside))
    parts.push('intro');
  const tabs = [...doc.querySelectorAll('[role="tab"][aria-selected="true"]')]
    .filter(outside)
    .map((t) => t.textContent?.trim())
    .filter(Boolean);
  if (tabs.length) parts.push(`tabs: ${tabs.join(', ')}`);
  const dialogs = [...doc.querySelectorAll('[role="dialog"],[role="alertdialog"]')]
    .filter(outside)
    .map(label)
    .filter(Boolean);
  if (dialogs.length) parts.push(`open: ${dialogs.join(', ')}`);
  return parts.join(' · ') || 'unknown';
}

/** This seed's talk transcripts (Audience keeps them in localStorage), last lines of each. */
export function readTalks(storage: Storage, seed: number | null): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  if (seed === null) return out;
  try {
    const prefix = `${TALK_KEY_PREFIX}${seed}.`;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      try {
        const lines = JSON.parse(storage.getItem(key) ?? '[]') as unknown;
        if (Array.isArray(lines)) out[key.slice(prefix.length)] = lines.slice(-TALK_LINES);
      } catch {
        // One corrupt transcript must not drop the remaining keys.
      }
    }
  } catch {
    // Storage may be unavailable; talks are a nice-to-have.
  }
  return out;
}

export function readRawSave(storage: Storage | undefined): string | null {
  try {
    return storage?.getItem(SAVE_KEY) ?? null;
  } catch {
    return null;
  }
}
