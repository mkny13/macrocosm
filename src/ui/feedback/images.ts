// Screenshots for feedback notes: a snapshot of the page, and pasted or attached images, all
// downscaled so no side is longer than MAX_SIDE and re-encoded as WebP (JPEG where unsupported).

export const MAX_SIDE = 1600;
export const MAX_IMAGES = 3;
const QUALITY = 0.85;

/** Target size keeping aspect ratio, never upscaling. */
export function fitWithin(width: number, height: number, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

/** Downscale and re-encode an image. Returns the input unchanged if the browser cannot decode it. */
export async function shrinkImage(blob: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(blob);
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const webp = await toBlob(canvas, 'image/webp');
    if (webp?.type === 'image/webp') return webp;
    return (await toBlob(canvas, 'image/jpeg')) ?? blob;
  } catch {
    return blob;
  }
}

/** Snapshot of the page as it is, leaving out anything marked `data-feedback` (the sheet itself). */
export async function captureScreen(): Promise<Blob | null> {
  try {
    const { domToBlob } = await import('modern-screenshot');
    const root = document.body;
    // Sharp on high-density phones, but never past MAX_SIDE on the longest side.
    const longest = Math.max(window.innerWidth, window.innerHeight, 1);
    const scale = Math.min(window.devicePixelRatio || 1, MAX_SIDE / longest);
    const shot = await domToBlob(root, {
      width: window.innerWidth,
      height: window.innerHeight,
      scale,
      type: 'image/jpeg',
      quality: QUALITY,
      backgroundColor: getComputedStyle(root).backgroundColor || '#f4ecd8',
      filter: (node) => !(node instanceof Element && node.hasAttribute('data-feedback')),
    });
    return shot ?? null;
  } catch {
    return null;
  }
}
