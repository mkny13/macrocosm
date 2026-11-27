// Playtest record of audiences, kept in the artifact's database (the `db` capability) so the
// design thread can read what was said and what each call cost. Outside claude.ai, or when the
// page was not given a database, every call here quietly does nothing.

export interface CallRecord {
  at: string;
  tier: string;
  promptChars: number;
  replyChars: number;
  ms: number;
  tools: string[];
  error?: string;
}

interface DocRef {
  get(): Promise<{ exists: boolean }>;
  set(data: Record<string, unknown>): Promise<void>;
}
interface Db {
  doc(path: string): DocRef;
}

let cached: Promise<Db | null> | null = null;

function getDb(): Promise<Db | null> {
  if (cached) return cached;
  const rt = (globalThis as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
  cached = rt?.use ? (rt.use('db') as Promise<Db | null>).catch(() => null) : Promise.resolve(null);
  return cached;
}

const safe = (s: string) => s.replace(/[^A-Za-z0-9_.-]/g, '_');
export const talkPath = (seed: number | string, advisorId: string) =>
  `talks/${safe(`${seed}-${advisorId}`)}`;

// One write at a time per document: chain writes per path.
const queues = new Map<string, Promise<void>>();

export function saveTalk(
  seed: number | string,
  advisorId: string,
  record: { advisor: string; office: string; turn: number; lines: unknown[]; calls: CallRecord[] },
): void {
  const path = talkPath(seed, advisorId);
  const prev = queues.get(path) ?? Promise.resolve();
  const next = prev.then(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      await db.doc(path).set({
        ...record,
        lines: record.lines.slice(-80),
        calls: record.calls.slice(-200),
        updatedAt: new Date().toISOString(),
      });
    } catch {}
  });
  queues.set(path, next);
}

/** Copies talks held only in this browser into the database, once, without overwriting. */
export async function migrateLocalTalks(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage).filter(
      (k) => k.startsWith('macrocosm.audience.') && !k.endsWith('.calls'),
    );
  } catch {
    return;
  }
  for (const k of keys) {
    const [, , seed, advisorId] = k.split('.');
    if (!seed || !advisorId) continue;
    try {
      const ref = db.doc(talkPath(seed, advisorId));
      if ((await ref.get()).exists) continue;
      const lines = JSON.parse(localStorage.getItem(k) ?? '[]') as unknown[];
      if (!lines.length) continue;
      await ref.set({
        advisor: advisorId,
        office: '',
        turn: -1,
        lines: lines.slice(-80),
        calls: [],
        migrated: true,
        updatedAt: new Date().toISOString(),
      });
    } catch {}
  }
}
