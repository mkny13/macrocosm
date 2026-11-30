// Ways to hand a locally kept note over: a prefilled GitHub issue, or one JSON file.

import type { StoredNote } from './localStore.ts';

export const ISSUE_BASE = 'https://github.com/mkny13/macrocosm/issues/new';
export const URL_CAP = 6000;
export const PASTE_HINT = 'Paste your screenshot into the issue.';

function contextLines(n: StoredNote): string[] {
  const r = n.record;
  return [
    `seed: ${r.seed ?? 'none'}`,
    `turn: ${r.turn ?? 'none'}${r.season ? ` (${r.season})` : ''}`,
    `build: ${r.build}`,
    `local time: ${r.localTime}`,
    `screen: ${r.screen}`,
  ];
}

function urlFor(n: StoredNote, text: string): string {
  const r = n.record;
  const what = `${text}\n\n---\n${contextLines(n).join('\n')}`;
  const seed = r.seed === null ? '' : `seed ${r.seed}${r.season ? `, ${r.season}` : ''}`;
  const q = new URLSearchParams({ template: 'playtest-feedback.yml', what, seed });
  return `${ISSUE_BASE}?${q.toString()}`;
}

/** The issue-form URL with `what` and `seed` prefilled, always under URL_CAP characters. */
export function githubUrl(n: StoredNote): string {
  const full = n.record.text;
  let url = urlFor(n, full);
  if (url.length <= URL_CAP) return url;
  let lo = 0;
  let hi = full.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (urlFor(n, `${full.slice(0, mid)}…`).length <= URL_CAP) lo = mid;
    else hi = mid - 1;
  }
  url = urlFor(n, `${full.slice(0, lo)}…`);
  return url;
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

/** The record with its pictures inlined as data URLs. */
export async function exportNote(n: StoredNote): Promise<Record<string, unknown>> {
  const images = await Promise.all(
    n.images.map(async (img, i) => ({
      id: n.record.images[i]?.id ?? `local-${i}`,
      source: img.source,
      dataUrl: await dataUrl(img.blob),
    })),
  );
  return { ...n.record, images };
}

export async function exportJson(notes: StoredNote[]): Promise<string> {
  const out = await Promise.all(notes.map(exportNote));
  return JSON.stringify(notes.length === 1 ? out[0] : out, null, 2);
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadNotes(notes: StoredNote[]): Promise<void> {
  const json = await exportJson(notes);
  const stamp = (notes[0]?.record.createdAt ?? new Date().toISOString()).replace(/[:.]/g, '-');
  const name =
    notes.length === 1 ? `macrocosm-note-${stamp}.json` : `macrocosm-notes-${notes.length}.json`;
  save(new Blob([json], { type: 'application/json' }), name);
}

/** Copies the screenshot (when there is one and the browser can), then opens the issue form. */
export async function fileOnGithub(n: StoredNote): Promise<{ copied: boolean }> {
  const shot = n.images[0]?.blob;
  let copying: Promise<boolean> = Promise.resolve(false);
  try {
    if (shot && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const type = shot.type || 'image/png';
      copying = navigator.clipboard
        .write([new ClipboardItem({ [type]: shot })])
        .then(() => true)
        .catch(() => false);
    }
  } catch {}
  // Opened in the same gesture as the click, before waiting on the clipboard.
  window.open(githubUrl(n), '_blank', 'noopener');
  return { copied: await copying };
}
