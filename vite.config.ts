import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { escapeTagLikeInHtml } from './scripts/single-file-safety.ts';

// Two build targets:
//  - default: installable PWA (Mac + Android) with offline service worker.
//  - `--mode single`: one self-contained index.html for quick playtest sharing
//    (e.g. published as a private claude.ai Artifact). No service worker.
// Build identifier shown on the title screen and attached to feedback notes: git short SHA plus
// build time (UTC, to the minute). "dev" when git is unavailable.
function buildId(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    return `${sha} ${new Date().toISOString().slice(0, 16)}Z`;
  } catch {
    return 'dev';
  }
}

// Runs after vite-plugin-singlefile has inlined everything (single build only).
function singleFileSafety(): Plugin {
  return {
    name: 'macrocosm-single-file-safety',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_opts, bundle) {
        for (const file of Object.values(bundle)) {
          if (file.type === 'asset' && file.fileName.endsWith('.html')) {
            file.source = escapeTagLikeInHtml(String(file.source));
          }
        }
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    define: { __BUILD__: JSON.stringify(buildId()) },
    plugins: [
      react(),
      single
        ? [viteSingleFile(), singleFileSafety()]
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: [
              'icon.svg',
              'icon-192.png',
              'icon-512.png',
              'icon-maskable-512.png',
              'apple-touch-icon.png',
            ],
            manifest: {
              name: 'Macrocosm',
              short_name: 'Macrocosm',
              description: 'Rule through your advisors. Trust is the only weapon you hold.',
              theme_color: '#1d1a16',
              background_color: '#f4ecd8',
              display: 'standalone',
              orientation: 'any',
              id: '/',
              start_url: '/',
              icons: [
                {
                  src: 'icon-192.png',
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: 'icon-512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: 'icon-maskable-512.png',
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
                },
                {
                  src: 'icon.svg',
                  sizes: 'any',
                  type: 'image/svg+xml',
                  purpose: 'any',
                },
              ],
            },
          }),
    ],
    build: { outDir: single ? 'dist-single' : 'dist' },
    test: {
      environment: 'node',
      testTimeout: 15000,
      expect: { requireAssertions: true },
      // Plain .ts tests reuse workers' module environment, which is much faster. UI tests stay
      // isolated: they fail in some file orders when the store's module state is shared.
      projects: [
        { extends: true, test: { name: 'node', include: ['tests/**/*.test.ts'], isolate: false } },
        { extends: true, test: { name: 'ui', include: ['tests/**/*.test.tsx'] } },
      ],
    },
  };
});
