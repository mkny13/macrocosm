import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const g = globalThis as { claude?: unknown };

describe('claude.ai sample runtime contract', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    delete g.claude;
    warnSpy.mockRestore();
  });

  async function loadWith(rawSample: unknown) {
    g.claude = { use: vi.fn(async (name: string) => (name === 'sample' ? rawSample : null)) };
    const mod = await import('../../src/llm/sample.ts');
    return mod.getSample();
  }

  it('passes through a valid reply, options, json, and limits unchanged', async () => {
    const jsonFn = vi.fn(async () => ({ ok: true }));
    const limitsFn = vi.fn(async () => ({ maxPromptBytes: 4096, tools: { maxCount: 3 } }));
    const raw = Object.assign(
      vi.fn(async () => ({ text: 'The harvest is safe.', truncated: false })),
      { json: jsonFn, limits: limitsFn },
    );
    const sample = await loadWith(raw);
    expect(sample).not.toBeNull();

    const ac = new AbortController();
    const res = await sample!('status?', { signal: ac.signal, modelTier: 'quick', cache: false });
    expect(res).toEqual({ text: 'The harvest is safe.', truncated: false });
    expect(raw).toHaveBeenCalledWith('status?', {
      signal: ac.signal,
      modelTier: 'quick',
      cache: false,
    });
    expect(await sample!.json('json?', { modelTier: 'quick' })).toEqual({ ok: true });
    expect(jsonFn).toHaveBeenCalledWith('json?', { modelTier: 'quick' });
    expect(await sample!.limits()).toEqual({ maxPromptBytes: 4096, tools: { maxCount: 3 } });
    expect(limitsFn).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('allows json and limits to be missing on the runtime sample', async () => {
    const raw = vi.fn(async () => ({ text: 'Hello', truncated: false }));
    const sample = await loadWith(raw);
    expect(sample).not.toBeNull();
    expect(sample!.limits).toBeUndefined();
    expect(sample!.json).toBeUndefined();
    expect(await sample!('hi')).toEqual({ text: 'Hello', truncated: false });
  });

  it('warns once and rejects with bad_reply when text is missing', async () => {
    const raw = vi.fn(async () => ({ truncated: false }));
    const sample = await loadWith(raw);

    await expect(sample!('secret prompt')).rejects.toMatchObject({ code: 'bad_reply' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const msg = warnSpy.mock.calls[0]!.join(' ');
    expect(msg).toContain('[claude runtime]');
    expect(msg).toContain('sample');
    expect(msg).toContain('text');
    expect(msg).toContain('string');
    expect(msg).toContain('undefined');
    expect(msg).not.toContain('secret prompt');
  });

  it('warns once, rejects with bad_reply, and never leaks non-string text values', async () => {
    const raw = vi.fn(async () => ({ text: 12345, truncated: false }));
    const sample = await loadWith(raw);

    await expect(sample!('prompt')).rejects.toMatchObject({ code: 'bad_reply' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const msg = warnSpy.mock.calls[0]!.join(' ');
    expect(msg).toContain('[claude runtime]');
    expect(msg).toContain('text');
    expect(msg).toContain('number');
    expect(msg).not.toContain('12345');
  });

  it('warns and defaults truncated to false when truncated is missing, keeping reply text', async () => {
    const secretReply = 'SECRET_ADVISOR_REPLY_TEXT';
    const raw = vi.fn(async () => ({ text: secretReply }));
    const sample = await loadWith(raw);

    const res = await sample!('prompt');
    expect(res).toEqual({ text: secretReply, truncated: false });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const msg = warnSpy.mock.calls[0]!.join(' ');
    expect(msg).toContain('[claude runtime]');
    expect(msg).toContain('truncated');
    expect(msg).toContain('boolean');
    expect(msg).not.toContain(secretReply);
  });

  it('passes rejected calls through unchanged without warning', async () => {
    const err = { code: 'rate_limited', message: 'slow down' };
    const raw = vi.fn(async () => {
      throw err;
    });
    const sample = await loadWith(raw);

    await expect(sample!('prompt')).rejects.toBe(err);
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
