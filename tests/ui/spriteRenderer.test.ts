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

function makeMockWebGLContext(
  options: { failShaderCompile?: boolean } = {},
): WebGLRenderingContext {
  return {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    DYNAMIC_DRAW: 0x88e8,
    BLEND: 0x0be2,
    ONE: 1,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    TEXTURE_2D: 0x0de1,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    CLAMP_TO_EDGE: 0x812f,
    NEAREST: 0x2600,
    LINEAR: 0x2601,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    COLOR_BUFFER_BIT: 0x4000,
    TEXTURE0: 0x84c0,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    createShader: vi.fn(() => ({})),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => !options.failShaderCompile),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({})),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    deleteProgram: vi.fn(),
    getAttribLocation: vi.fn(() => 0),
    getUniformLocation: vi.fn(() => ({})),
    createBuffer: vi.fn(() => ({})),
    createFramebuffer: vi.fn(() => ({})),
    createTexture: vi.fn(() => ({})),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    bufferSubData: vi.fn(),
    useProgram: vi.fn(),
    uniform1i: vi.fn(),
    uniform2f: vi.fn(),
    enable: vi.fn(),
    blendFunc: vi.fn(),
    texParameteri: vi.fn(),
    texImage2D: vi.fn(),
    bindTexture: vi.fn(),
    bindFramebuffer: vi.fn(),
    framebufferTexture2D: vi.fn(),
    viewport: vi.fn(),
    clearColor: vi.fn(),
    clear: vi.fn(),
    activeTexture: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    drawArrays: vi.fn(),
    pixelStorei: vi.fn(),
    deleteTexture: vi.fn(),
    deleteFramebuffer: vi.fn(),
    deleteBuffer: vi.fn(),
    isContextLost: vi.fn(() => false),
    getExtension: vi.fn(() => null),
  } as unknown as WebGLRenderingContext;
}

/**
 * Enforces the HTML spec's single-context-mode lock per canvas element:
 * once a canvas acquires 'webgl'/'webgl2', getContext('2d') on that same
 * canvas returns null permanently.
 */
function installSpecSingleContextMock(options: { failShaderCompile?: boolean } = {}): void {
  const lockedMode = new WeakMap<HTMLCanvasElement, '2d' | 'webgl'>();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    contextId: string,
  ) {
    const mode = lockedMode.get(this);
    if (contextId === '2d') {
      if (mode && mode !== '2d') return null;
      lockedMode.set(this, '2d');
      return makeMock2DContext();
    }
    if (contextId === 'webgl2' || contextId === 'webgl') {
      if (mode && mode !== 'webgl') return null;
      lockedMode.set(this, 'webgl');
      return makeMockWebGLContext(options);
    }
    return null;
  });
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

  it('falls back to 2d on a fresh canvas when shader compilation fails after WebGL context creation', () => {
    installSpecSingleContextMock({ failShaderCompile: true });
    const host = document.createElement('div');
    const canvas = document.createElement('canvas');
    canvas.id = 'scene';
    canvas.className = 'stage';
    canvas.width = 390;
    canvas.height = 844;
    host.appendChild(canvas);

    const renderer = createSpriteRenderer(canvas, { prefer: 'webgl', search: '' });
    expect(renderer.kind).toBe('2d');
    const activeCanvas = host.querySelector('canvas');
    expect(activeCanvas).not.toBeNull();
    expect(activeCanvas).not.toBe(canvas);
    expect(activeCanvas?.id).toBe('scene');
    expect(activeCanvas?.className).toBe('stage');
    expect(activeCanvas?.width).toBe(390);
    expect(activeCanvas?.height).toBe(844);

    renderer.setAtlas(makeAtlas(128, 128));
    renderer.setStatic([{ id: 's1', frame: 'hut', x: 50, y: 60, depth: 10 }]);
    expect(() =>
      renderer.drawFrame([{ id: 'm1', frame: 'hut', x: 70, y: 80, depth: 20 }]),
    ).not.toThrow();
    renderer.dispose();
  });

  it('switches to 2d on a fresh canvas on webglcontextlost and preserves atlas and static sprites', () => {
    installSpecSingleContextMock({ failShaderCompile: false });
    const host = document.createElement('div');
    const canvas = document.createElement('canvas');
    canvas.id = 'scene';
    canvas.width = 390;
    canvas.height = 844;
    host.appendChild(canvas);

    const renderer = createSpriteRenderer(canvas, { prefer: 'webgl', search: '' });
    expect(renderer.kind).toBe('webgl');

    renderer.setAtlas(makeAtlas(128, 128));
    renderer.setStatic([{ id: 's1', frame: 'hut', x: 50, y: 60, depth: 10 }]);

    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lostEvent);
    expect(lostEvent.defaultPrevented).toBe(true);

    expect(renderer.kind).toBe('2d');
    const activeCanvas = host.querySelector('canvas');
    expect(activeCanvas).not.toBeNull();
    expect(activeCanvas).not.toBe(canvas);
    expect(activeCanvas?.id).toBe('scene');
    expect(activeCanvas?.width).toBe(390);
    expect(activeCanvas?.height).toBe(844);

    expect(() =>
      renderer.drawFrame([{ id: 'm1', frame: 'hut', x: 70, y: 80, depth: 20 }]),
    ).not.toThrow();
    renderer.dispose();
  });

  it('uploads the vertex buffer once per frame and keeps the static quad when the buffer grows', () => {
    const gl = makeMockWebGLContext();
    const canvas = document.createElement('canvas');
    canvas.width = 390;
    canvas.height = 844;
    vi.spyOn(canvas, 'getContext').mockImplementation((id: string) =>
      id === 'webgl2' || id === 'webgl' ? gl : null,
    );
    const renderer = createSpriteRenderer(canvas, { prefer: 'webgl', search: '' });
    expect(renderer.kind).toBe('webgl');
    renderer.setAtlas(makeAtlas(128, 128));
    renderer.setStatic([{ id: 's1', frame: 'hut', x: 50, y: 60, depth: 10 }]);

    // More moving sprites than the initial 256-quad buffer holds, so it must grow mid-frame.
    const moving: Sprite[] = Array.from({ length: 300 }, (_, i) => ({
      id: `m${i}`,
      frame: 'hut',
      x: i,
      y: i,
      depth: i,
    }));
    const upload = vi.mocked(gl.bufferSubData);
    const draw = vi.mocked(gl.drawArrays);
    upload.mockClear();
    draw.mockClear();
    renderer.drawFrame(moving);

    // One upload: rewriting the buffer between draws would stall on the GPU.
    expect(upload).toHaveBeenCalledTimes(1);
    const data = upload.mock.calls[0]?.[2] as Float32Array;
    expect(data.length).toBe(301 * 30);
    // The full-canvas static quad survives the growth at quad 0: TL (0,0), then TR (390,0).
    expect(Array.from(data.subarray(0, 10))).toEqual([0, 0, 0, 1, 1, 390, 0, 1, 1, 1]);
    // Static layer, then all moving sprites from the same buffer.
    expect(draw.mock.calls).toEqual([
      [gl.TRIANGLES, 0, 6],
      [gl.TRIANGLES, 6, 300 * 6],
    ]);
    renderer.dispose();
  });
});
