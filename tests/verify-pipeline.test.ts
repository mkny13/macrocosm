/// <reference types="vitest/config" />
// Guards the speed-ups in the verify pipeline (#580): each build happens once, and only plain Node
// tests share a module environment.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import viteConfig from '../vite.config';

describe('scripts/verify.sh', () => {
  let calls: string[] = [];

  // Runs the real script with `npx` and `npm` replaced by recorders, so nothing is built.
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'verify-stub-'));
    const log = join(dir, 'calls.log');
    for (const name of ['npx', 'npm']) {
      const stub = join(dir, name);
      writeFileSync(
        stub,
        `#!/bin/sh\necho "prebuilt=\${PREBUILT_SINGLE:-} skipbuild=\${PW_SKIP_BUILD:-} ${name} $*" >> "${log}"\n`,
      );
      chmodSync(stub, 0o755);
    }
    execFileSync('bash', ['scripts/verify.sh'], {
      stdio: 'ignore',
      env: {
        ...process.env,
        PATH: `${dir}${delimiter}${process.env.PATH}`,
        SKIP_E2E: '0',
        PREBUILT_SINGLE: '',
        PW_SKIP_BUILD: '',
      },
    });
    calls = readFileSync(log, 'utf8').trim().split('\n');
    rmSync(dir, { recursive: true, force: true });
  });

  const indexOf = (command: RegExp) => calls.findIndex((line) => command.test(line));

  it('builds the single file once, before the tests that read it', () => {
    expect(calls.filter((line) => line.includes('vite build --mode single'))).toHaveLength(1);
    expect(indexOf(/vite build --mode single/)).toBeLessThan(indexOf(/vitest run/));
    expect(calls[indexOf(/vitest run/)]).toMatch(/^prebuilt=1 /);
  });

  it('tells Playwright the app is already built', () => {
    expect(calls[indexOf(/playwright test/)]).toContain('skipbuild=1 ');
    expect(indexOf(/vite build$/)).toBeLessThan(indexOf(/playwright test/));
  });
});

describe('playwright web server', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const command = async (skip: string) => {
    vi.stubEnv('PW_SKIP_BUILD', skip);
    vi.resetModules();
    const { default: config } = await import('../playwright.config');
    return Array.isArray(config.webServer) ? '' : config.webServer?.command;
  };

  it('only previews when the build is already done', async () => {
    expect(await command('1')).toBe('npx vite preview --port 4173 --strictPort');
  });

  it('builds first when run on its own', async () => {
    expect(await command('')).toBe('npm run build && npx vite preview --port 4173 --strictPort');
  });
});

describe('vitest projects', () => {
  it('shares environments between .ts files but isolates .tsx UI tests', () => {
    const { test } = viteConfig({ mode: 'test', command: 'serve' });
    const projects = (test?.projects ?? []) as { test: { include: string[]; isolate?: boolean } }[];
    expect(projects.map((p) => [p.test.include, p.test.isolate ?? true])).toEqual([
      [['tests/**/*.test.ts'], false],
      [['tests/**/*.test.tsx'], true],
    ]);
  });
});
