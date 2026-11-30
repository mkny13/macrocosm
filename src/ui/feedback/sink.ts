// Where a feedback note goes: the artifact's database (`feedback` collection) with images in its
// asset store. Without a database (the PWA, offline, signed out) the note is kept on the device
// (`localStore.ts`) and handed over later: filed on GitHub, downloaded, or uploaded the next time
// the page opens inside the artifact.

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
import {
  deviceStore,
  type KeptImage,
  keptNotes,
  type LocalNote,
  type NoteStore,
} from './localStore.ts';

export interface Draft {
  text: string;
  images: { blob: Blob; source: ImageRef['source'] }[];
}

export type SendResult =
  | {
      ok: true;
      id: string;
      notice?: string /** Set when the note was kept on the device. */;
      kept?: LocalNote;
    }
  | { ok: false; reason: 'no-db' | 'failed'; message: string };

export interface SinkDeps {
  db: Db | null;
  assets: Assets | null;
  env: Environment;
  rawSave: string | null;
  storage?: Storage;
  /** Where to keep the note when there is no database. */
  local?: NoteStore | null;
}

export const NO_DB_MESSAGE = "Feedback can't be saved here. Your words stay in the box.";
export const LOCAL_FAILED_MESSAGE =
  'This device would not keep the note. Your words stay in the box.';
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

interface Written {
  id: string;
  notice?: string;
}

/** Uploads the pictures, fits the record under the db limit and writes it. Throws on failure. */
async function write(
  db: Db,
  assets: Assets | null,
  record: FeedbackRecord,
  pictures: KeptImage[],
  rawSave: string | null,
): Promise<Written> {
  const images: ImageRef[] = [];
  let notice: string | undefined;
  if (pictures.length && !assets) notice = NO_ASSETS_NOTICE;
  if (assets) {
    for (const img of pictures) {
      try {
        const up = await upload(assets, img.blob);
        images.push({ id: up.id, url: up.url, source: img.source });
      } catch {
        notice = 'Some pictures could not be kept; your words were.';
      }
    }
  }
  const out: FeedbackRecord = { ...record, images };
  await fitRecord(out, assets, rawSave);
  const id = recordId(out);
  await db.doc(`feedback/${id}`).set(out as unknown as Record<string, unknown>);
  return notice ? { id, notice } : { id };
}

export async function send(draft: Draft, deps: SinkDeps): Promise<SendResult> {
  const { db, assets, local } = deps;
  if (!db && !local) return { ok: false, reason: 'no-db', message: NO_DB_MESSAGE };
  try {
    const record = buildRecord({
      text: draft.text,
      env: deps.env,
      rawSave: deps.rawSave,
      errors: recentErrors(),
      talks: deps.storage ? readTalks(deps.storage, seedOf(deps.rawSave)) : {},
      images: [],
    });
    if (!db && local) return await keep(local, record, draft.images);
    if (!db) return { ok: false, reason: 'no-db', message: NO_DB_MESSAGE };
    const { id, notice } = await write(db, assets, record, draft.images, deps.rawSave);
    return notice ? { ok: true, id, notice } : { ok: true, id };
  } catch (e) {
    return { ok: false, reason: 'failed', message: errorText(e) };
  }
}

async function keep(store: NoteStore, record: FeedbackRecord, pictures: KeptImage[]) {
  const note: LocalNote = { id: recordId(record), record, pictures, sent: false };
  try {
    await store.put(note);
  } catch {
    return { ok: false as const, reason: 'failed' as const, message: LOCAL_FAILED_MESSAGE };
  }
  return { ok: true as const, id: note.id, kept: note };
}

/**
 * Inside the artifact: uploads notes kept on this device to the database once each, marking them
 * sent. A note that fails stays kept and is tried again next time. Returns how many went up.
 */
export async function uploadKept(deps: {
  db: Db | null;
  assets: Assets | null;
  local: NoteStore | null;
}): Promise<number> {
  const { db, assets, local } = deps;
  if (!db || !local) return 0;
  let sent = 0;
  for (const note of await keptNotes(local)) {
    try {
      await write(db, assets, note.record, note.pictures, note.record.save);
      // Marked sent, and lightened: the database now holds the pictures and the save.
      await local.put({
        ...note,
        pictures: [],
        record: { ...note.record, save: null },
        sent: true,
      });
      sent++;
    } catch {
      // Left for the next load.
    }
  }
  return sent;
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
    local: deviceStore(),
    ...(storage ? { storage } : {}),
  });
}

let handedOver: Promise<number> | null = null;

/** Once per page load, inside the artifact: hand kept notes to the database. */
export function uploadKeptFromPage(): Promise<number> {
  if (!inArtifact()) return Promise.resolve(0);
  handedOver ??= Promise.all([getCapability('db'), getCapability('assets')]).then(
    ([db, assets]) => uploadKept({ db, assets, local: deviceStore() }),
    () => 0,
  );
  return handedOver;
}
