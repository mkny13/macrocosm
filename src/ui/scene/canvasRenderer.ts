import {
  type Atlas,
  type Rect,
  rectsOverlap,
  type Sprite,
  type SpriteRenderer,
  sortSprites,
  spriteRect,
  validateAtlas,
} from './sprites.ts';

interface StaticEntry {
  sprite: Sprite;
  rect: Rect;
}

function drawSprite2D(ctx: CanvasRenderingContext2D, atlas: Atlas, sprite: Sprite): void {
  const alpha = sprite.alpha ?? 1;
  if (alpha <= 0) return;
  const frame = atlas.frames[sprite.frame];
  if (!frame) return;

  ctx.globalAlpha = alpha;
  ctx.drawImage(
    atlas.image,
    frame.x,
    frame.y,
    frame.w,
    frame.h,
    sprite.x - frame.ax,
    sprite.y - frame.ay,
    frame.w,
    frame.h,
  );
  ctx.globalAlpha = 1;
}

export function createCanvasRenderer(canvas: HTMLCanvasElement): SpriteRenderer {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas rendering context.');
  }

  const backdrop = document.createElement('canvas');
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const backdropCtx = backdrop.getContext('2d');

  let atlas: Atlas | null = null;
  let staticSprites: Sprite[] = [];
  let staticEntries: StaticEntry[] = [];
  let disposed = false;

  function rebuildBackdrop(): void {
    if (disposed || !backdropCtx) return;
    backdropCtx.clearRect(0, 0, backdrop.width, backdrop.height);
    if (!atlas) {
      staticEntries = [];
      return;
    }

    const entries: StaticEntry[] = [];
    for (const sprite of staticSprites) {
      const frame = atlas.frames[sprite.frame];
      if (!frame) continue;
      drawSprite2D(backdropCtx, atlas, sprite);
      entries.push({ sprite, rect: spriteRect(sprite, frame) });
    }
    staticEntries = entries;
  }

  function applyDirtyClip(
    targetCtx: CanvasRenderingContext2D,
    dirtyRects: readonly Rect[],
  ): boolean {
    if (dirtyRects.length === 0) return false;
    targetCtx.beginPath();
    let hasArea = false;
    for (const r of dirtyRects) {
      const x = Math.max(0, Math.floor(r.x));
      const y = Math.max(0, Math.floor(r.y));
      const right = Math.min(canvas.width, Math.ceil(r.x + r.w));
      const bottom = Math.min(canvas.height, Math.ceil(r.y + r.h));
      const w = right - x;
      const h = bottom - y;
      if (w > 0 && h > 0) {
        targetCtx.rect(x, y, w, h);
        hasArea = true;
      }
    }
    if (!hasArea) return false;
    targetCtx.clip();
    for (const r of dirtyRects) {
      const x = Math.max(0, Math.floor(r.x));
      const y = Math.max(0, Math.floor(r.y));
      const w = Math.min(canvas.width, Math.ceil(r.x + r.w)) - x;
      const h = Math.min(canvas.height, Math.ceil(r.y + r.h)) - y;
      if (w > 0 && h > 0) {
        targetCtx.clearRect(x, y, w, h);
      }
    }
    return true;
  }

  return {
    kind: '2d',

    setAtlas(nextAtlas: Atlas): void {
      validateAtlas(nextAtlas);
      atlas = nextAtlas;
      rebuildBackdrop();
    },

    setStatic(sprites: readonly Sprite[]): void {
      staticSprites = sortSprites(sprites);
      rebuildBackdrop();
    },

    drawFrame(movingSprites: readonly Sprite[]): void {
      if (disposed) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (backdrop.width > 0 && backdrop.height > 0) {
        ctx.drawImage(backdrop, 0, 0);
      }
      if (!atlas || movingSprites.length === 0) return;

      const dirtyRects: Rect[] = [];
      for (const sprite of movingSprites) {
        const frame = atlas.frames[sprite.frame];
        if (!frame) continue;
        dirtyRects.push(spriteRect(sprite, frame));
      }
      if (dirtyRects.length === 0) return;

      ctx.save();
      if (!applyDirtyClip(ctx, dirtyRects)) {
        ctx.restore();
        return;
      }

      const toDraw: Sprite[] = [...movingSprites];
      for (const entry of staticEntries) {
        if (dirtyRects.some((dirty) => rectsOverlap(entry.rect, dirty))) {
          toDraw.push(entry.sprite);
        }
      }

      const ordered = sortSprites(toDraw);
      for (const sprite of ordered) {
        drawSprite2D(ctx, atlas, sprite);
      }
      ctx.restore();
    },

    resize(width: number, height: number): void {
      if (disposed) return;
      canvas.width = width;
      canvas.height = height;
      backdrop.width = width;
      backdrop.height = height;
      rebuildBackdrop();
    },

    dispose(): void {
      disposed = true;
      atlas = null;
      staticSprites = [];
      staticEntries = [];
      backdrop.width = 0;
      backdrop.height = 0;
    },
  };
}
