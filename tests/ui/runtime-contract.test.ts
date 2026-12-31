import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const g = globalThis as { claude?: unknown };

describe('claude.ai runtime contract (assets.upload)', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    delete g.claude;
    warnSpy.mockRestore();
  });

  async function loadAssets(uploadImpl: (blob: Blob, options?: { type?: string }) => unknown) {
    g.claude = {
      use: vi.fn(async (name: string) => (name === 'assets' ? { upload: uploadImpl } : null)),
    };
    const mod = await import('../../src/ui/runtime.ts');
    return mod.getCapability('assets');
  }

  it('passes through a valid upload result with string id and url', async () => {
    const assets = await loadAssets(async () => ({ id: 'asset-1', url: 'https://example.test/a' }));
    expect(assets).not.toBeNull();
    const res = await assets!.upload(new Blob(['note']), { type: 'text/plain' });
    expect(res).toEqual({ id: 'asset-1', url: 'https://example.test/a' });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('warns and rejects when id is missing or not a string', async () => {
    const assets = await loadAssets(async () => ({ url: 'https://SECRET_URL/a' }));
    await expect(assets!.upload(new Blob(['SECRET_NOTE_BODY']))).rejects.toMatchObject({
      code: 'bad_reply',
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const msg = warnSpy.mock.calls[0]!.join(' ');
    expect(msg).toContain('[claude runtime]');
    expect(msg).toContain('assets');
    expect(msg).toContain('id');
    expect(msg).toContain('string');
    expect(msg).toContain('undefined');
    expect(msg).not.toContain('SECRET_URL');
    expect(msg).not.toContain('SECRET_NOTE_BODY');
  });

  it('warns and rejects when url is missing or not a string', async () => {
    const assets = await loadAssets(async () => ({ id: 'SECRET_ID', url: 42 }));
    await expect(assets!.upload(new Blob(['note']))).rejects.toMatchObject({ code: 'bad_reply' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const msg = warnSpy.mock.calls[0]!.join(' ');
    expect(msg).toContain('[claude runtime]');
    expect(msg).toContain('assets');
    expect(msg).toContain('url');
    expect(msg).toContain('string');
    expect(msg).toContain('number');
    expect(msg).not.toContain('SECRET_ID');
    expect(msg).not.toContain('42');
  });

  it('warns and rejects when upload resolves to a non-object', async () => {
    const assets = await loadAssets(async () => null);
    await expect(assets!.upload(new Blob(['note']))).rejects.toMatchObject({ code: 'bad_reply' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const msg = warnSpy.mock.calls[0]!.join(' ');
    expect(msg).toContain('[claude runtime]');
    expect(msg).toContain('assets');
    expect(msg).toContain('null');
  });
});
