// Where a feedback note goes: the artifact's database (`feedback` collection) with images in its
// asset store. Outside claude.ai there is no database and the sheet says so (PWA fallback is a
// separate issue).

import { type Assets, type Db, getCapability, inArtifact, type UploadedAsset } from '../runtime.ts';
import {
  buildRecord,
  describeScreen,
  type Environment,
  type FeedbackRecord,
  type ImageRef,
  readRawSave,
  readTalks,
  recordId,
} from './capture.ts';
import { recentErrors } from './errors.ts';
import { listNotes, markSent, type StoredNote, saveNote } from './localStore.ts';

export interface Draft {
  text: string;
  images: { blob: Blob; source: ImageRef['source'] }[];
}

export type SendResult =
  | { ok: true; id: string; notice?: string; local?: StoredNote }
  | { ok: false; reason: 'no-db' | 'failed'; message: string };

export interface SinkDeps {
  db: Db | null;
  assets: Assets | null;
  env: Environment;
  rawSave: string | null;
  storage?: Storage;
}

export const NO_DB_MESSAGE = "Feedback can't be saved here. Your words stay in the box.";
/** Byte budget for one note; db documents cap at 256 KiB serialized. */
export const DOC_BUDGET = 240_000;

const bytes = (r: FeedbackRecord) => new TextEncoder().encode(JSON.stringify(r)).length;

// A retry after a failed write reuses what already went up instead of uploading it again.
const uploaded = new WeakMap<Blob, UploadedAsset>();
async function upload(assets: Assets, blob: Blob): Promise<UploadedAsset> {
  const done = uploaded.get(blob);
  if (done) return done;
  const up = await assets.upload(blob);
  uploaded.set(blob, up);
  return up;
}

/** Keep the note under the db limit: the save goes to an asset first, then context is trimmed. */
async function fitRecord(record: FeedbackRecord, assets: Assets | null, rawSave: string | null) {
  if (bytes(record) <= DOC_BUDGET) return;
  if (record.save) {
    record.save = null;
    try {
      if (!assets) throw new Error('no assets');
      const up = await assets.upload(new Blob([rawSave ?? ''], { type: 'application/json' }));
      record.saveAsset = { id: up.id, url: up.url };
    } catch {
      record.saveOmitted = true;
    }
  }
  if (bytes(record) <= DOC_BUDGET) return;
  record.talks = {};
  record.errors = record.errors.slice(-20).map(({ stack: _stack, ...e }) => e);
  record.recentLog = record.recentLog.slice(-10);
  if (bytes(record) > DOC_BUDGET) record.text = record.text.slice(0, 20_000);
}

const NO_ASSETS_NOTICE = 'Saved without pictures: this page cannot keep images.';

function errorText(e: unknown): string {
  const code = (e as { code?: string } | undefined)?.code;
  if (code === 'quota_exceeded')
    return 'The feedback store is full. Clear old notes, then try again.';
  if (code === 'not_granted')
    return 'This page was not allowed to save. Your words stay in the box.';
  return 'The note was lost on the wind. Try again.';
}

export async function send(draft: Draft, deps: SinkDeps): Promise<SendResult> {
  const { db, assets } = deps;
  if (!db) return sendLocal(draft, deps);
  try {
    const images: ImageRef[] = [];
    let notice: string | undefined;
    if (draft.images.length && !assets) notice = NO_ASSETS_NOTICE;
    if (assets) {
      for (const img of draft.images) {
        try {
          const up = await upload(assets, img.blob);
          images.push({ id: up.id, url: up.url, source: img.source });
        } catch {
          notice = 'Some pictures could not be kept; your words were.';
        }
      }
    }
    const record = buildRecord({
      text: draft.text,
      env: deps.env,
      rawSave: deps.rawSave,
      errors: recentErrors(),
      talks: deps.storage ? readTalks(deps.storage, seedOf(deps.rawSave)) : {},
      images,
    });
    await fitRecord(record, assets, deps.rawSave);
    const id = recordId(record);
    await db.doc(`feedback/${id}`).set(record as unknown as Record<string, unknown>);
    return notice ? { ok: true, id, notice } : { ok: true, id };
  } catch (e) {
    return { ok: false, reason: 'failed', message: errorText(e) };
  }
}

/** No database here: keep the note on this device, pictures as blobs. */
async function sendLocal(draft: Draft, deps: SinkDeps): Promise<SendResult> {
  const record = buildRecord({
    text: draft.text,
    env: deps.env,
    rawSave: deps.rawSave,
    errors: recentErrors(),
    talks: deps.storage ? readTalks(deps.storage, seedOf(deps.rawSave)) : {},
    images: draft.images.map((img, i) => ({ id: `local-${i}`, url: '', source: img.source })),
  });
  const note: StoredNote = {
    id: recordId(record),
    record,
    images: draft.images.map((i) => ({ source: i.source, blob: i.blob })),
    sent: false,
  };
  const saved = await saveNote(note);
  if (!saved.ok) return { ok: false, reason: 'failed', message: saved.message };
  return { ok: true, id: note.id, local: note };
}

/** In the artifact with a db: upload notes kept locally once, then mark them sent. */
export async function migrateLocalNotes(db: Db, assets: Assets | null): Promise<number> {
  let moved = 0;
  for (const note of await listNotes()) {
    if (note.sent) continue;
    try {
      const images: ImageRef[] = [];
      if (assets) {
        for (const img of note.images) {
          const up = await upload(assets, img.blob);
          images.push({ id: up.id, url: up.url, source: img.source });
        }
      }
      const record = { ...note.record, images };
      await fitRecord(record, assets, record.save);
      await db.doc(`feedback/${note.id}`).set(record as unknown as Record<string, unknown>);
      if (await markSent(note)) moved++;
    } catch {
      // Stays unsent; the next load tries again.
    }
  }
  return moved;
}

/** Page-load hook: moves local notes into the db when this page has one. */
export async function migrateFromPage(): Promise<number> {
  const [db, assets] = await Promise.all([getCapability('db'), getCapability('assets')]);
  return db ? migrateLocalNotes(db, assets) : 0;
}

function seedOf(raw: string | null): number | null {
  try {
    const s = raw ? (JSON.parse(raw) as { seed?: unknown }).seed : null;
    return typeof s === 'number' ? s : null;
  } catch {
    return null;
  }
}

function storageOrUndefined(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** What the page looks like right now, read when the sheet opens. */
export function currentEnvironment(): Environment {
  return {
    now: new Date(),
    build: typeof __BUILD__ === 'string' ? __BUILD__ : 'dev',
    userAgent: navigator.userAgent,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    surface: inArtifact() ? 'artifact' : 'pwa',
    screen: describeScreen(document),
  };
}

/** Sends with the live page: capabilities, autosave and stored talks. */
export async function sendFromPage(draft: Draft, env: Environment): Promise<SendResult> {
  const [db, assets] = await Promise.all([getCapability('db'), getCapability('assets')]);
  const storage = storageOrUndefined();
  return send(draft, {
    db,
    assets,
    env,
    rawSave: readRawSave(storage),
    ...(storage ? { storage } : {}),
  });
}
