// A small ring buffer of recent errors and warnings, so a feedback note can say what went wrong
// in the page. Installed once at startup; never throws and never changes what the console shows.

export interface ErrorEntry {
  at: string;
  kind: 'error' | 'rejection' | 'console.error' | 'console.warn';
  message: string;
  stack?: string;
}

export const ERROR_CAP = 50;
const MESSAGE_CAP = 500;
const STACK_CAP = 800;

const buffer: ErrorEntry[] = [];
let installed = false;

function text(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

export function recordError(kind: ErrorEntry['kind'], parts: unknown[], stack?: string): void {
  try {
    const entry: ErrorEntry = {
      at: new Date().toISOString(),
      kind,
      message: parts.map(text).join(' ').slice(0, MESSAGE_CAP),
    };
    const s = stack ?? parts.find((p): p is Error => p instanceof Error)?.stack;
    if (s) entry.stack = s.slice(0, STACK_CAP);
    buffer.push(entry);
    if (buffer.length > ERROR_CAP) buffer.splice(0, buffer.length - ERROR_CAP);
  } catch {
    // Never let the recorder become the error.
  }
}

/** Oldest first, at most ERROR_CAP. */
export function recentErrors(): ErrorEntry[] {
  return buffer.slice();
}

export function clearErrors(): void {
  buffer.length = 0;
}

/** Hooks window errors, unhandled rejections, console.error and console.warn. Idempotent. */
export function installErrorLog(target: Window & typeof globalThis = window): void {
  if (installed) return;
  installed = true;
  target.addEventListener('error', (e) => {
    recordError('error', [e.error ?? e.message], e.error?.stack);
  });
  target.addEventListener('unhandledrejection', (e) => {
    recordError('rejection', [e.reason]);
  });
  for (const level of ['error', 'warn'] as const) {
    const original = target.console[level].bind(target.console);
    target.console[level] = (...args: unknown[]) => {
      recordError(level === 'error' ? 'console.error' : 'console.warn', args);
      original(...args);
    };
  }
}
