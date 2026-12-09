import { defineConfig } from '@playwright/test';

// Phone-sized frame-time benchmark for the sprite renderer (`npm run bench:scene`).
// Not part of `npm run verify` because frame timings are noisy in CI.
export default defineConfig({
  testDir: 'tests/bench',
  timeout: 120_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5174',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    trace: 'off',
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  webServer: {
    command: 'npx vite --port 5174 --strictPort',
    url: 'http://localhost:5174/prototypes/art/bench/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
