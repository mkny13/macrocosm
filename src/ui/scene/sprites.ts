export const MAX_ATLAS_SIZE = 4096;

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

export type AtlasImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap | OffscreenCanvas;

export interface Atlas {
  image: AtlasImage;
  frames: Record<string, AtlasFrame>;
}

export interface Sprite {
  id: string;
  frame: string;
  x: number;
  y: number;
  depth: number;
  alpha?: number;
}

export type RendererKind = 'webgl' | '2d';

export interface SpriteRenderer {
  readonly kind: RendererKind;
  setAtlas(atlas: Atlas): void;
  setStatic(sprites: readonly Sprite[]): void;
  drawFrame(movingSprites: readonly Sprite[]): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Sort sprites back to front by (depth, id) without mutating the input array. */
export function sortSprites(sprites: readonly Sprite[]): Sprite[] {
  return [...sprites].sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

export function getAtlasImageSize(image: AtlasImage): { width: number; height: number } {
  const img = image as {
    naturalWidth?: number;
    naturalHeight?: number;
    width?: number;
    height?: number;
  };
  const width = img.naturalWidth ?? img.width ?? 0;
  const height = img.naturalHeight ?? img.height ?? 0;
  return { width, height };
}

export function validateAtlas(atlas: Atlas): { width: number; height: number } {
  const { width, height } = getAtlasImageSize(atlas.image);
  if (width <= 0 || height <= 0) {
    throw new Error(`Atlas image must have positive dimensions (got ${width}x${height}).`);
  }
  if (width > MAX_ATLAS_SIZE || height > MAX_ATLAS_SIZE) {
    throw new Error(
      `Atlas image ${width}x${height} exceeds max texture size ${MAX_ATLAS_SIZE}x${MAX_ATLAS_SIZE}.`,
    );
  }
  return { width, height };
}

export function spriteRect(sprite: Sprite, frame: AtlasFrame): Rect {
  return {
    x: sprite.x - frame.ax,
    y: sprite.y - frame.ay,
    w: frame.w,
    h: frame.h,
  };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
