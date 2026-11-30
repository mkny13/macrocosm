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
      (v) => v ?? null,
      () => null,
    );
    cache.set(name, p);
  }
  return p as Promise<CapabilityMap[K] | null>;
}

/** Tests only: forget resolved capabilities. */
export function resetCapabilities(): void {
  cache.clear();
}
