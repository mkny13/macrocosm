// Notes kept on the device (issue #116): where a feedback note goes when there is no artifact
// database (the PWA, offline, signed out). Records keep the same shape as the database's
// (`capture.ts`), with their pictures kept beside them as blobs. Every call is wrapped so a
// browser that refuses storage (private window, blocked site data) only means "nothing kept".

import type { FeedbackRecord, ImageRef } from './capture.ts';

export interface KeptImage {
  blob: Blob;
  source: ImageRef['source'];
}

export interface LocalNote {
  id: string;
  /** `images` is empty here; the pictures live in `pictures` until the note is handed over. */
  record: FeedbackRecord;
  pictures: KeptImage[];
  /** True once the note reached an artifact database. Sent notes no longer count as kept. */
  sent: boolean;
}

export interface NoteStore {
  all(): Promise<LocalNote[]>;
  put(note: LocalNote): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Fired on window whenever kept notes change, so the title screen can recount. */
export const NOTES_CHANGED = 'macrocosm:notes-changed';

function announce() {
  try {
    globalThis.dispatchEvent?.(new Event(NOTES_CHANGED));
  } catch {}
}

const DB_NAME = 'macrocosm-feedback';
const STORE = 'notes';

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Plain IndexedDB, one object store keyed by note id. Null when IndexedDB is missing. */
export function indexedDbStore(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): NoteStore | null {
  if (!factory) return null;
  let opened: Promise<IDBDatabase> | null = null;
  const open = () => {
    if (!opened) {
      let attempt: Promise<IDBDatabase>;
      attempt = new Promise<IDBDatabase>((resolve, reject) => {
        let settled = false;
        const r = factory.open(DB_NAME, 1);
        r.onupgradeneeded = () => {
          if (!r.result.objectStoreNames.contains(STORE))
            r.result.createObjectStore(STORE, { keyPath: 'id' });
        };
        r.onsuccess = () => {
          const db = r.result;
          if (settled) {
            db.close();
            return;
          }
          settled = true;
          // A connection the browser drops (Safari after backgrounding, cleared site data) is
          // reopened on the next call instead of failing until a reload.
          db.onclose = () => {
            if (opened === attempt) opened = null;
          };
          db.onversionchange = () => {
            db.close();
            if (opened === attempt) opened = null;
          };
          resolve(db);
        };
        r.onerror = () => {
          settled = true;
          reject(r.error);
        };
        r.onblocked = () => {
          settled = true;
          reject(new Error('blocked'));
        };
      }).catch((e: unknown) => {
        if (opened === attempt) opened = null;
        throw e;
      });
      opened = attempt;
    }
    return opened;
  };
  const tx = async (mode: IDBTransactionMode) => {
    let db: IDBDatabase | undefined;
    let attempt: Promise<IDBDatabase> | undefined;
    try {
      attempt = open();
      db = await attempt;
      return db.transaction(STORE, mode).objectStore(STORE);
    } catch {
      try {
        db?.close();
      } catch {}
      if (attempt !== undefined && opened === attempt) opened = null;
      return (await open()).transaction(STORE, mode).objectStore(STORE);
    }
  };
  const done = (t: IDBTransaction) =>
    new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error('aborted'));
    });
  return {
    async all() {
      return (await request((await tx('readonly')).getAll())) as LocalNote[];
    },
    async put(note) {
      const s = await tx('readwrite');
      s.put(note);
      await done(s.transaction);
      announce();
    },
    async remove(id) {
      const s = await tx('readwrite');
      s.delete(id);
      await done(s.transaction);
      announce();
    },
  };
}

/** In memory, for tests and as a stand-in where nothing else is available. */
export function memoryStore(initial: LocalNote[] = []): NoteStore {
  const notes = new Map(initial.map((n) => [n.id, n]));
  return {
    all: async () => [...notes.values()],
    put: async (n) => {
      notes.set(n.id, n);
      announce();
    },
    remove: async (id) => {
      notes.delete(id);
      announce();
    },
  };
}

let device: NoteStore | null | undefined;

/** This device's store, or null where IndexedDB is unavailable. */
export function deviceStore(): NoteStore | null {
  if (device === undefined) {
    try {
      device = indexedDbStore();
    } catch {
      device = null;
    }
  }
  return device;
}

/** Notes still waiting to be handed over, oldest first. Empty if storage cannot be read. */
export async function keptNotes(store: NoteStore | null): Promise<LocalNote[]> {
  if (!store) return [];
  try {
    const all = await store.all();
    return all
      .filter((n) => !n.sent)
      .sort((a, b) => a.record.createdAt.localeCompare(b.record.createdAt));
  } catch {
    return [];
  }
}
