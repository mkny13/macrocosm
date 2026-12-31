import { type Mock, vi } from 'vitest';
import type { Sample, SampleMessage, SampleOptions } from '../../src/llm/sample.ts';

export type SampleCall = (
  input: string | SampleMessage[],
  options?: SampleOptions,
) => Promise<{ text: string; truncated: boolean }>;

export type FakeSample = Sample & Mock<SampleCall>;

/** Builds a test fake typed against `Sample` without type casts. */
export function fakeSample(impl: SampleCall): FakeSample {
  const fn = vi.fn<SampleCall>(impl);
  const json: Sample['json'] = () => {
    throw new Error('Sample.json is not stubbed in this test');
  };
  const limits: Sample['limits'] = async () => ({ maxPromptBytes: 100_000 });
  return Object.assign(fn, { json, limits });
}
