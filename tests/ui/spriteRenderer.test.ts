// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSpriteRenderer } from '../../src/ui/scene/spriteRenderer.ts';
import {
  type Atlas,
  MAX_ATLAS_SIZE,
  type Sprite,
  sortSprites,
} from '../../src/ui/scene/sprites.ts';

function makeMock2DContext(): CanvasRenderingContext2D {
  return {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

function makeCanvas(options: { hasWebGL?: boolean } = {}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 300;
  const ctx2d = makeMock2DContext();
  vi.spyOn(canvas, 'getContext').mockImplementation((contextId: string) => {
    if (contextId === '2d') return ctx2d;
    if (options.hasWebGL && (contextId === 'webgl2' || contextId === 'webgl')) {
      return {
        createShader: vi.fn(() => null),
        getExtension: vi.fn(() => null),
      } as unknown as WebGLRenderingContext;
    }
    return null;
  });
  return canvas;
}

function makeAtlas(width: number, height: number): Atlas {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  return {
    image,
    frames: {
      hut: { x: 0, y: 0, w: 64, h: 64, ax: 32, ay: 48 },
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sortSprites', () => {
  it('sorts back to front by depth, then id, without mutating input', () => {
    const input: Sprite[] = [
      { id: 'c', frame: 'hut', x: 10, y: 20, depth: 20 },
      { id: 'b', frame: 'hut', x: 10, y: 10, depth: 10 },
      { id: 'a', frame: 'hut', x: 30, y: 10, depth: 10 },
      { id: 'd', frame: 'hut', x: 5, y: 5, depth: 5 },
    ];
    const snapshot = input.map((s) => ({ ...s }));
    const sorted = sortSprites(input);

    expect(input).toEqual(snapshot);
    expect(sorted.map((s) => s.id)).toEqual(['d', 'a', 'b', 'c']);
  });
});

describe('createSpriteRenderer', () => {
  it('falls back to 2d when getContext("webgl2") and getContext("webgl") return null', () => {
    const canvas = makeCanvas({ hasWebGL: false });
    const renderer = createSpriteRenderer(canvas, { prefer: 'webgl', search: '' });
    expect(renderer.kind).toBe('2d');
    renderer.dispose();
  });

  it('forces 2d when ?renderer=2d is present in URL query', () => {
    const canvas = makeCanvas({ hasWebGL: true });
    const getContextSpy = vi.spyOn(canvas, 'getContext');
    const renderer = createSpriteRenderer(canvas, {
      prefer: 'webgl',
      search: '?foo=1&renderer=2d',
    });
    expect(renderer.kind).toBe('2d');
    expect(getContextSpy).not.toHaveBeenCalledWith('webgl2', expect.anything());
    expect(getContextSpy).not.toHaveBeenCalledWith('webgl', expect.anything());
    renderer.dispose();
  });

  it('rejects atlases larger than 4096x4096 and accepts 4096x4096', () => {
    const canvas = makeCanvas({ hasWebGL: false });
    const renderer = createSpriteRenderer(canvas, { prefer: '2d', search: '' });

    expect(() => renderer.setAtlas(makeAtlas(MAX_ATLAS_SIZE + 1, 512))).toThrow(/4096/);
    expect(() => renderer.setAtlas(makeAtlas(512, MAX_ATLAS_SIZE + 1))).toThrow(/4096/);
    expect(() => renderer.setAtlas(makeAtlas(MAX_ATLAS_SIZE, MAX_ATLAS_SIZE))).not.toThrow();

    renderer.dispose();
  });
});
