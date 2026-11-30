// Handing a kept note over by hand (issue #116): a prefilled GitHub issue (pictures go by
// clipboard, since a URL cannot carry them) or a downloaded JSON file with pictures inlined.

import type { FeedbackRecord } from './capture.ts';
import type { KeptImage, LocalNote } from './localStore.ts';

export const ISSUE_FORM = 'https://github.com/mkny13/macrocosm/issues/new';
export const ISSUE_TEMPLATE = 'playtest-feedback.yml';
/** Browsers and GitHub both cope well below this; longer notes are trimmed with an ellipsis. */
export const URL_CAP = 6000;
const TITLE_WORDS = 60;

const SCREEN_CAP = 300;

/** The first n characters, never splitting an emoji (a lone surrogate breaks encodeURIComponent). */
export function cut(text: string, n: number): string {
  const chars = Array.from(text);
  return chars.length <= n ? text : chars.slice(0, n).join('');
}

function firstLine(text: string): string {
  const line =
    text
      .split('\n')
      .find((l) => l.trim())
      ?.trim() ?? '';
  return Array.from(line).length > TITLE_WORDS ? `${cut(line, TITLE_WORDS - 1)}…` : line;
}

function contextLines(r: FeedbackRecord, pictures: number): string {
  const lines = [
    r.seed !== null ? `Seed: ${r.seed}` : 'Seed: no game in progress',
    r.season ? `Season: ${r.season} (turn ${r.turn})` : null,
    r.status ? `Status: ${r.status}` : null,
    `Screen: ${cut(r.screen, SCREEN_CAP)}`,
    `Build: ${r.build}`,
    `Local time: ${r.localTime}`,
    `Device: ${r.surface}, ${r.viewport.width}×${r.viewport.height}`,
  ].filter((l): l is string => l !== null);
  if (pictures > 0)
    lines.push(
      pictures === 1
        ? 'Screenshot: paste it here if it was copied; it is also in the downloaded note.'
        : `Screenshots: ${pictures} kept on the device; paste the first here if it was copied.`,
    );
  return lines.map((l) => `- ${l}`).join('\n');
}

function build(r: FeedbackRecord, text: string, pictures: number): string {
  const what = `${text}\n\n---\n${contextLines(r, pictures)}`;
  const seed = r.seed === null ? '' : `seed ${r.seed}${r.season ? `, ${r.season}` : ''}`;
  const title = `Playtest: ${firstLine(r.text) || 'note'}`;
  const params: [string, string][] = [
    ['template', ISSUE_TEMPLATE],
    ['title', title],
    ['what', what],
  ];
  if (seed) params.push(['seed', seed]);
  return `${ISSUE_FORM}?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/**
 * The playtest-feedback issue form, prefilled: the note's words and its context in "what", the
 * seed and season in "seed". Stays under URL_CAP by trimming the words, never the context.
 */
export function issueUrl(r: FeedbackRecord, pictures = 0): string {
  const full = build(r, r.text, pictures);
  if (full.length <= URL_CAP) return full;
  // Encoded length grows with the words but not evenly (multi-byte characters), so search over
  // whole characters.
  const chars = Array.from(r.text);
  const trimmed = (n: number) => build(r, `${chars.slice(0, n).join('')}…`, pictures);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (trimmed(mid).length <= URL_CAP) lo = mid;
    else hi = mid - 1;
  }
  return trimmed(lo);
}

/** The issue link, or the bare form if the note cannot be encoded for any reason. */
export function safeIssueUrl(r: FeedbackRecord, pictures = 0): string {
  try {
    return issueUrl(r, pictures);
  } catch {
    return `${ISSUE_FORM}?template=${ISSUE_TEMPLATE}`;
  }
}

async function dataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK)
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(bin)}`;
}

export interface ExportedNote extends Omit<FeedbackRecord, 'images'> {
  id: string;
  images: { source: KeptImage['source']; dataUrl: string }[];
}

export interface NotesFile {
  kind: 'macrocosm-feedback';
  version: 1;
  exportedAt: string;
  notes: ExportedNote[];
}

/** One JSON file holding the notes, each with its pictures as data URLs. */
export async function notesFile(notes: LocalNote[], now: Date): Promise<string> {
  const out: NotesFile = {
    kind: 'macrocosm-feedback',
    version: 1,
    exportedAt: now.toISOString(),
    notes: await Promise.all(
      notes.map(async (n) => ({
        ...n.record,
        id: n.id,
        images: await Promise.all(
          n.pictures.map(async (p) => ({ source: p.source, dataUrl: await dataUrl(p.blob) })),
        ),
      })),
    ),
  };
  return JSON.stringify(out, null, 2);
}

export function fileName(notes: LocalNote[], now: Date): string {
  const stamp = (iso: string) => iso.replace(/[:.]/g, '-');
  const [only] = notes;
  return notes.length === 1 && only
    ? `macrocosm-note-${stamp(only.id)}.json`
    : `macrocosm-notes-${stamp(now.toISOString())}.json`;
}

/** Saves the notes as a .json download. Resolves false if the browser would not. */
export async function downloadNotes(notes: LocalNote[], now = new Date()): Promise<boolean> {
  try {
    const text = await notesFile(notes, now);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName(notes, now);
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return true;
  } catch {
    return false;
  }
}

async function asPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no png'))), 'image/png'),
  );
}

/**
 * Puts a picture on the clipboard where `ClipboardItem` exists. Call it straight from the tap:
 * the PNG is handed over as a promise so the browser still counts the tap as the reason.
 */
export function copyPicture(blob: Blob): Promise<boolean> {
  try {
    const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
    const clip = globalThis.navigator?.clipboard;
    if (!Item || !clip?.write) return Promise.resolve(false);
    const png = asPng(blob);
    png.catch(() => {}); // A failed conversion fails the write below; never an unhandled rejection.
    return clip.write([new Item({ 'image/png': png })]).then(
      () => true,
      () => false,
    );
  } catch {
    return Promise.resolve(false);
  }
}
