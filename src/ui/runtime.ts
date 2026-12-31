// The claude.ai artifact runtime, seen from the UI. Each capability resolves to its namespace or
// `null` when this page cannot use it (no claude.ai, not declared, not granted). The game never
// depends on any of them. Types are a trimmed subset of the platform contract (runtime 0.2.x).

export interface DbDoc {
  set(data: Record<string, unknown>): Promise<void>;
}

export interface Db {
  doc(path: string): DbDoc;
}

export interface UploadedAsset {
  id: string;
  url: string;
}

export interface Assets {
  upload(blob: Blob, options?: { type?: string }): Promise<UploadedAsset>;
}

interface CapabilityMap {
  db: Db;
  assets: Assets;
}

interface Runtime {
  use?(name: string): Promise<unknown>;
}

const cache = new Map<string, Promise<unknown>>();

function valueType(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function wrapAssets(raw: Assets): Assets {
  return {
    ...raw,
    async upload(blob, options) {
      const result: unknown = await raw.upload(blob, options);
      const obj =
        result !== null && typeof result === 'object' ? (result as Record<string, unknown>) : null;
      if (!obj) {
        const actual = valueType(result);
        const message = `Claude assets.upload returned ${actual}.`;
        console.warn(
          `[claude runtime] assets: expected object with string id and url, got ${actual}`,
        );
        throw { code: 'bad_reply', message };
      }
      if (typeof obj.id !== 'string') {
        const actual = valueType(obj.id);
        const message = `Claude assets.upload returned unexpected id (${actual}).`;
        console.warn(`[claude runtime] assets: expected id to be string, got ${actual}`);
        throw { code: 'bad_reply', message };
      }
      if (typeof obj.url !== 'string') {
        const actual = valueType(obj.url);
        const message = `Claude assets.upload returned unexpected url (${actual}).`;
        console.warn(`[claude runtime] assets: expected url to be string, got ${actual}`);
        throw { code: 'bad_reply', message };
      }
      return result as UploadedAsset;
    },
  };
}

/** True when the page runs inside claude.ai (an artifact), false on the PWA or in tests. */
export function inArtifact(): boolean {
  return Boolean((globalThis as { claude?: unknown }).claude);
}

/** Resolves a capability namespace, or null. Memoized; never rejects. */
export function getCapability<K extends keyof CapabilityMap>(
  name: K,
): Promise<CapabilityMap[K] | null> {
  const rt = (globalThis as { claude?: Runtime }).claude;
  if (!rt?.use) return Promise.resolve(null);
  let p = cache.get(name);
  if (!p) {
    p = rt.use(name).then(
      (v) => {
        if (!v) return null;
        if (name === 'assets' && typeof (v as Assets).upload === 'function') {
          return wrapAssets(v as Assets);
        }
        return v;
      },
      () => null,
    );
    cache.set(name, p);
  }
  return p as Promise<CapabilityMap[K] | null>;
}
