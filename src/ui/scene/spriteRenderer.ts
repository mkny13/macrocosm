import { createCanvasRenderer } from './canvasRenderer.ts';
import {
  type Atlas,
  type RendererKind,
  type Sprite,
  type SpriteRenderer,
  validateAtlas,
} from './sprites.ts';
import { createWebGLRenderer } from './webglRenderer.ts';

export type { Atlas, AtlasFrame, RendererKind, Sprite, SpriteRenderer } from './sprites.ts';
export { MAX_ATLAS_SIZE, sortSprites } from './sprites.ts';

export interface SpriteRendererOptions {
  prefer?: RendererKind;
  search?: string;
}

function isForced2D(search?: string): boolean {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  if (!query) return false;
  return new URLSearchParams(query).get('renderer') === '2d';
}

export function createSpriteRenderer(
  canvas: HTMLCanvasElement,
  options: SpriteRendererOptions = {},
): SpriteRenderer {
  const prefer = options.prefer ?? 'webgl';
  const force2D = isForced2D(options.search);

  let currentAtlas: Atlas | null = null;
  let currentStatic: readonly Sprite[] = [];
  let active: SpriteRenderer;

  function switchTo2D(): void {
    if (active.kind === '2d') return;
    const fallback = createCanvasRenderer(canvas);
    if (currentAtlas) {
      fallback.setAtlas(currentAtlas);
    }
    if (currentStatic.length > 0) {
      fallback.setStatic(currentStatic);
    }
    active = fallback;
  }

  if (force2D || prefer === '2d') {
    active = createCanvasRenderer(canvas);
  } else {
    active = createWebGLRenderer(canvas, switchTo2D) ?? createCanvasRenderer(canvas);
  }

  return {
    get kind(): RendererKind {
      return active.kind;
    },

    setAtlas(atlas: Atlas): void {
      validateAtlas(atlas);
      currentAtlas = atlas;
      active.setAtlas(atlas);
    },

    setStatic(sprites: readonly Sprite[]): void {
      currentStatic = sprites;
      active.setStatic(sprites);
    },

    drawFrame(movingSprites: readonly Sprite[]): void {
      active.drawFrame(movingSprites);
    },

    resize(width: number, height: number): void {
      active.resize(width, height);
    },

    dispose(): void {
      active.dispose();
      currentAtlas = null;
      currentStatic = [];
    },
  };
}
