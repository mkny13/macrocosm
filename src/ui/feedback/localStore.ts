// Notes kept on this device when there is no artifact database (PWA, offline, signed out).
// Plain IndexedDB, one object store; records keep the same shape as the db ones, images stay
// blobs. Every call is wrapped: a failure returns an error, it never throws into the game.

import type { FeedbackRecord, ImageRef } from './capture.ts';

export interface StoredImage {
  source: ImageRef['source'];
  blob: Blob;
}

export interface StoredNote {
  /** Same id the db document would have (see `recordId`). */
  id: string;
  record: FeedbackRecord;
  images: StoredImage[];
  /** True once the note was uploaded to the artifact db. */
  sent: boolean;
}

export interface Backend {
  put(note: StoredNote): Promise<void>;
  all(): Promise<StoredNote[]>;
  remove(id: string): Promise<void>;
}

const DB_NAME = 'macrocosm.feedback';
const STORE = 'notes';

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('indexeddb request failed'));
  });
}

function idbBackend(): Backend {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('no indexeddb'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('indexeddb open failed'));
    }).catch((e) => {
      opened = null;
      throw e;
    });
    return opened;
  };
  const store = async (mode: IDBTransactionMode) =>
    (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    put: async (note) => {
      await request((await store('readwrite')).put(note));
    },
    all: async () => (await request((await store('readonly')).getAll())) as StoredNote[],
    remove: async (id) => {
      await request((await store('readwrite')).delete(id));
    },
  };
}

let backend: Backend = idbBackend();

/** Tests only: swap the storage behind the notes. */
export function setBackend(b: Backend | null): void {
  backend = b ?? idbBackend();
}

const CHANGED = 'macrocosm:notes-changed';
const changed = () => {
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {}
};
export const NOTES_CHANGED_EVENT = CHANGED;

export type LocalResult<T> = { ok: true; value: T } | { ok: false; message: string };
export const LOCAL_FAILED_MESSAGE =
  "This device wouldn't keep the note. Your words stay in the box.";

export async function saveNote(note: StoredNote): Promise<LocalResult<StoredNote>> {
  try {
    await backend.put(note);
    changed();
    return { ok: true, value: note };
  } catch {
    return { ok: false, message: LOCAL_FAILED_MESSAGE };
  }
}

/** Notes kept here, oldest first. Empty when storage is unavailable. */
export async function listNotes(): Promise<StoredNote[]> {
  try {
    return (await backend.all()).sort((a, b) =>
      a.record.createdAt.localeCompare(b.record.createdAt),
    );
  } catch {
    return [];
  }
}

export async function deleteNote(id: string): Promise<boolean> {
  try {
    await backend.remove(id);
    changed();
    return true;
  } catch {
    return false;
  }
}

export async function markSent(note: StoredNote): Promise<boolean> {
  return (await saveNote({ ...note, sent: true })).ok;
}
