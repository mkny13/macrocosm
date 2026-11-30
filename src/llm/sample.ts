// Access to Claude from inside a claude.ai artifact (the `sample` capability), D-041.
// Outside claude.ai there is no `window.claude`, and every caller gets `null`: the game
// then plays exactly as before, multiple choice only.
//
// Types are a hand-trimmed subset of the platform's contract (runtime 0.2.x). Only what we use.

export interface SampleMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface SampleTool {
  name: string;
  description: string;
  inputSchema?: { type: 'object'; properties?: Record<string, unknown>; required?: string[] };
  execute(input: Record<string, unknown>, context: { signal: AbortSignal }): unknown;
}

export interface SampleOptions {
  onText?: (u: { text: string; delta: string }) => void;
  signal?: AbortSignal;
  tools?: SampleTool[];
  modelTier?: 'quick' | 'default' | 'complex';
  cache?: boolean;
}

export interface SampleError {
  code: string;
  message: string;
  text?: string;
  reason?: string;
}

export interface Sample {
  (
    input: string | SampleMessage[],
    options?: SampleOptions,
  ): Promise<{
    text: string;
    truncated: boolean;
  }>;
  json<T = unknown>(input: string | SampleMessage[], options?: SampleOptions): Promise<T>;
  limits(): Promise<{ maxPromptBytes: number; tools?: { maxCount: number } }>;
}

interface ClaudeRuntime {
  use(name: 'sample'): Promise<Sample | null>;
}

let cached: Promise<Sample | null> | null = null;

/** True when the page runs where a model may be offered (`window.claude` exists). Synchronous,
 * so the UI can choose conversation-first or the plain flow on first render. */
export function hasModel(): boolean {
  return typeof globalThis !== 'undefined' && Boolean((globalThis as { claude?: unknown }).claude);
}

/** Resolves the `sample` function, or null when this page is not running inside claude.ai. */
export function getSample(): Promise<Sample | null> {
  if (cached) return cached;
  const rt = (globalThis as { claude?: ClaudeRuntime }).claude;
  cached = rt?.use ? rt.use('sample').catch(() => null) : Promise.resolve(null);
  return cached;
}

/** Plain-language message for a failed call. */
export function sampleErrorText(e: unknown): string {
  const code = (e as SampleError | undefined)?.code ?? 'upstream_error';
  switch (code) {
    case 'cancelled':
      return '';
    case 'not_granted':
    case 'sampling_disabled':
      return 'Claude is not allowed for this page, so audiences are closed.';
    case 'rate_limited':
      return 'Too many words too fast. Claude is rate limited; try again in a while.';
    case 'session_expired':
      return 'Your Claude sign-in expired. Sign in again and reopen the game.';
    case 'refused':
      return 'They will not answer that. Try saying it another way.';
    case 'prompt_too_large':
      return 'The audience has run too long. Start a new one.';
    default:
      return 'The words were lost on the wind. Try again.';
  }
}
