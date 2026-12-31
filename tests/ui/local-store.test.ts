// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { indexedDbStore } from '../../src/ui/feedback/localStore.ts';

interface FakeOpenRequest {
  result: FakeDb;
  error: Error | null;
  onupgradeneeded: (() => void) | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onblocked: (() => void) | null;
}

interface FakeDb {
  close: ReturnType<typeof vi.fn>;
  onclose: ((ev: Event) => void) | null;
  onversionchange: ((ev: Event) => void) | null;
  objectStoreNames: { contains: (name: string) => boolean };
  createObjectStore: ReturnType<typeof vi.fn>;
  transaction: (store: string, mode: IDBTransactionMode) => unknown;
}

function makeFakeDb(opts: { throwOnTransaction?: boolean } = {}): FakeDb {
  const db: FakeDb = {
    close: vi.fn(),
    onclose: null,
    onversionchange: null,
    objectStoreNames: { contains: () => true },
    createObjectStore: vi.fn(),
    transaction: () => {
      if (opts.throwOnTransaction) {
        throw new Error('InvalidStateError');
      }
      const tx = {
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onabort: null as (() => void) | null,
        error: null as Error | null,
        objectStore: () => ({
          getAll: () => {
            const req = {
              result: [],
              error: null as Error | null,
              onsuccess: null as (() => void) | null,
              onerror: null as (() => void) | null,
            };
            queueMicrotask(() => req.onsuccess?.());
            return req;
          },
          put: () => {
            queueMicrotask(() => tx.oncomplete?.());
          },
          delete: () => {
            queueMicrotask(() => tx.oncomplete?.());
          },
        }),
      };
      return tx;
    },
  };
  return db;
}

function makeFakeFactory(onOpen: (req: FakeOpenRequest, index: number) => void): IDBFactory {
  let count = 0;
  return {
    open: () => {
      count += 1;
      const req: FakeOpenRequest = {
        result: makeFakeDb(),
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      onOpen(req, count);
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

describe('indexedDbStore connection lifecycle', () => {
  it('closes the old connection before retrying when transaction() throws', async () => {
    const db1 = makeFakeDb({ throwOnTransaction: true });
    const db2 = makeFakeDb();
    let opens = 0;

    const factory = makeFakeFactory((req, index) => {
      opens = index;
      req.result = index === 1 ? db1 : db2;
      queueMicrotask(() => req.onsuccess?.());
    });

    const store = indexedDbStore(factory)!;
    const notes = await store.all();

    expect(notes).toEqual([]);
    expect(opens).toBe(2);
    expect(db1.close).toHaveBeenCalledTimes(1);
    expect(db2.close).not.toHaveBeenCalled();
  });

  it('closes a connection that arrives via onsuccess after onblocked rejected the open', async () => {
    const db1 = makeFakeDb();
    const db2 = makeFakeDb();
    const db3 = makeFakeDb();
    let firstReq: FakeOpenRequest | null = null;
    let opens = 0;

    const factory = makeFakeFactory((req, index) => {
      opens = index;
      if (index === 1) {
        firstReq = req;
        req.result = db1;
        queueMicrotask(() => req.onblocked?.());
      } else if (index === 2) {
        req.result = db2;
        queueMicrotask(() => req.onblocked?.());
      } else {
        req.result = db3;
        queueMicrotask(() => req.onsuccess?.());
      }
    });

    const store = indexedDbStore(factory)!;
    await expect(store.all()).rejects.toThrow('blocked');

    // Browser later unblocks and finishes the first open request.
    firstReq!.onsuccess?.();
    expect(db1.close).toHaveBeenCalledTimes(1);

    // Subsequent call opens a fresh connection and succeeds.
    expect(await store.all()).toEqual([]);
    expect(opens).toBe(3);
    expect(db3.close).not.toHaveBeenCalled();
  });

  it('does not let a late onclose from an old connection discard a newer connection', async () => {
    const db1 = makeFakeDb({ throwOnTransaction: true });
    const db2 = makeFakeDb();
    let opens = 0;

    const factory = makeFakeFactory((req, index) => {
      opens = index;
      req.result = index === 1 ? db1 : db2;
      queueMicrotask(() => req.onsuccess?.());
    });

    const store = indexedDbStore(factory)!;
    await store.all();
    expect(opens).toBe(2);

    // Late close event from the first, already-replaced connection.
    db1.onclose?.(new Event('close'));

    // Next operation reuses db2 without opening a third connection.
    await store.all();
    expect(opens).toBe(2);
  });

  it('reuses the replacement connection when concurrent operations fail on the same cached connection', async () => {
    const db1 = makeFakeDb({ throwOnTransaction: true });
    const db2 = makeFakeDb();
    let opens = 0;

    const factory = makeFakeFactory((req, index) => {
      opens = index;
      req.result = index === 1 ? db1 : db2;
      queueMicrotask(() => req.onsuccess?.());
    });

    const store = indexedDbStore(factory)!;
    const [notes1, notes2] = await Promise.all([store.all(), store.all()]);

    expect(notes1).toEqual([]);
    expect(notes2).toEqual([]);
    expect(opens).toBe(2);
    expect(db2.close).not.toHaveBeenCalled();

    // Subsequent operation reuses db2 without opening a third connection.
    expect(await store.all()).toEqual([]);
    expect(opens).toBe(2);
  });
});
