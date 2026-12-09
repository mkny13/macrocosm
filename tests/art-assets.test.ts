import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SEASONS = ['spring', 'autumn', 'winter'] as const;
const MAX_PAGE_DIM = 4096;
const MAX_SEASON_BYTES = 1.5 * 1024 * 1024;
const MAX_MAP_BYTES = 0.6 * 1024 * 1024;

interface AtlasFrame {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

function readWebpDimensions(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath);
  expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
  const chunk = buf.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    const width = 1 + ((buf[24] ?? 0) | ((buf[25] ?? 0) << 8) | ((buf[26] ?? 0) << 16));
    const height = 1 + ((buf[27] ?? 0) | ((buf[28] ?? 0) << 8) | ((buf[29] ?? 0) << 16));
    return { width, height };
  }
  if (chunk === 'VP8 ') {
    expect(buf[23]).toBe(0x9d);
    expect(buf[24]).toBe(0x01);
    expect(buf[25]).toBe(0x2a);
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === 'VP8L') {
    expect(buf[20]).toBe(0x2f);
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  throw new Error(`Unsupported WebP chunk "${chunk}" in ${filePath}`);
}

describe('public/art assets', () => {
  for (const season of SEASONS) {
    describe(`camp/${season}`, () => {
      const dir = join('public', 'art', 'camp', season);
      const manifestPath = join(dir, 'manifest.json');
      const atlasPath = join(dir, 'atlas.json');

      it('has manifest.json, atlas.json, and valid WebP pages within size and dimension budgets', () => {
        expect(existsSync(manifestPath)).toBe(true);
        expect(existsSync(atlasPath)).toBe(true);

        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
          anchors: Record<string, [number, number]>;
        };
        const atlas = JSON.parse(readFileSync(atlasPath, 'utf8')) as Record<string, AtlasFrame>;

        const pageDims = new Map<number, { width: number; height: number }>();
        const files = readdirSync(dir);
        let totalBytes = 0;

        for (const file of files) {
          const full = join(dir, file);
          totalBytes += statSync(full).size;
          const match = /^atlas-(\d+)\.webp$/.exec(file);
          if (match) {
            const pageIdx = Number(match[1]);
            const dims = readWebpDimensions(full);
            expect(dims.width).toBeGreaterThan(0);
            expect(dims.height).toBeGreaterThan(0);
            expect(dims.width).toBeLessThanOrEqual(MAX_PAGE_DIM);
            expect(dims.height).toBeLessThanOrEqual(MAX_PAGE_DIM);
            pageDims.set(pageIdx, dims);
          }
        }

        expect(pageDims.size).toBeGreaterThan(0);
        expect(totalBytes).toBeLessThanOrEqual(MAX_SEASON_BYTES);

        const expectedSprites = [...Object.keys(manifest.anchors), 'terrain'];
        for (const name of expectedSprites) {
          expect(atlas[name], `missing atlas entry for "${name}"`).toBeDefined();
        }

        for (const [name, frame] of Object.entries(atlas)) {
          const dims = pageDims.get(frame.page);
          expect(dims, `missing page ${frame.page} for "${name}"`).toBeDefined();
          if (!dims) continue;
          expect(frame.w).toBeGreaterThan(0);
          expect(frame.h).toBeGreaterThan(0);
          expect(frame.x).toBeGreaterThanOrEqual(0);
          expect(frame.y).toBeGreaterThanOrEqual(0);
          expect(frame.x + frame.w, `${name} overflows page width`).toBeLessThanOrEqual(dims.width);
          expect(frame.y + frame.h, `${name} overflows page height`).toBeLessThanOrEqual(dims.height);
          expect(Number.isFinite(frame.ax)).toBe(true);
          expect(Number.isFinite(frame.ay)).toBe(true);
        }
      });
    });
  }

  describe('map/terrain.webp', () => {
    const mapPath = join('public', 'art', 'map', 'terrain.webp');

    it('exists, is a valid WebP <= 4096x4096, and is within 0.6 MB', () => {
      expect(existsSync(mapPath)).toBe(true);
      const dims = readWebpDimensions(mapPath);
      expect(dims.width).toBeGreaterThan(0);
      expect(dims.height).toBeGreaterThan(0);
      expect(dims.width).toBeLessThanOrEqual(MAX_PAGE_DIM);
      expect(dims.height).toBeLessThanOrEqual(MAX_PAGE_DIM);
      expect(statSync(mapPath).size).toBeLessThanOrEqual(MAX_MAP_BYTES);
    });
  });

  it('PWA config excludes art/ from precache and caches /art/ with CacheFirst', () => {
    const viteConfig = readFileSync('vite.config.ts', 'utf8');
    expect(viteConfig).toContain('art/**');
    expect(viteConfig).toContain('CacheFirst');
    if (existsSync('dist/sw.js')) {
      const sw = readFileSync('dist/sw.js', 'utf8');
      expect(sw).not.toMatch(/["']art\//);
    }
  });
});
