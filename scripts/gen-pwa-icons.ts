// Generates PWA PNG icons from public/icon.svg for Android, macOS, and iOS installability.
// Usage: npm run gen:pwa-icons
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const svgPath = resolve(rootDir, 'public/icon.svg');
const svgContent = readFileSync(svgPath, 'utf8');

// For standard icons, use the SVG with rx="96" (rounded card style).
// For maskable and apple-touch icons, remove rx="96" so background is full bleed (#1d1a16).
// In Android adaptive icon masks and iOS squircle masks, full bleed prevents transparent edges.
const fullBleedSvg = svgContent.replace('rx="96"', '');

const targets = [
  { file: 'public/icon-192.png', size: 192, svg: svgContent },
  { file: 'public/icon-512.png', size: 512, svg: svgContent },
  { file: 'public/icon-maskable-512.png', size: 512, svg: fullBleedSvg },
  { file: 'public/apple-touch-icon.png', size: 180, svg: fullBleedSvg },
];

async function main() {
  const browser = await chromium.launch();
  try {
    for (const target of targets) {
      const page = await browser.newPage({
        viewport: { width: target.size, height: target.size },
        deviceScaleFactor: 1,
      });

      await page.setContent(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; overflow: hidden; background: transparent; }
  svg { width: 100%; height: 100%; display: block; }
</style>
</head>
<body>
${target.svg}
</body>
</html>`);

      const buffer = await page.screenshot({
        type: 'png',
        omitBackground: true,
      });

      const outPath = resolve(rootDir, target.file);
      writeFileSync(outPath, buffer);
      console.log(`Generated ${target.file} (${target.size}x${target.size})`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
