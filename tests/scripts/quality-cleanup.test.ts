import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = resolve(__dirname, '../../scripts/quality.sh');
const realMktemp = execFileSync('which', ['mktemp'], { encoding: 'utf8' }).trim();

describe('scripts/quality.sh cleanup', () => {
  let root = '';
  let binDir = '';
  let reportsDir = '';
  let seenFile = '';

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qc-'));
    binDir = join(root, 'bin');
    reportsDir = join(root, 'reports');
    seenFile = join(root, 'seen.txt');
    mkdirSync(binDir);
    mkdirSync(reportsDir);

    // BSD mktemp ignores TMPDIR without an explicit template.
    writeFileSync(
      join(binDir, 'mktemp'),
      `#!/usr/bin/env bash\nexec "${realMktemp}" "$@" "$TMPDIR/tmp.XXXXXXXXXX"\n`,
    );
    writeFileSync(join(binDir, 'npx'), '#!/bin/sh\nexit 0\n');
    writeFileSync(
      join(binDir, 'node'),
      [
        '#!/bin/sh',
        'set -eu',
        'report_dir="$3"',
        'if [ -d "$report_dir" ]; then',
        '  printf "%s" "$report_dir" > "$NODE_SEEN_FILE"',
        'fi',
        'exit "${NODE_EXIT_CODE:-0}"',
        '',
      ].join('\n'),
    );
    for (const name of ['mktemp', 'npx', 'node']) {
      chmodSync(join(binDir, name), 0o755);
    }
  });

  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
  });

  function runQuality(nodeExitCode = 0) {
    return spawnSync('bash', [script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binDir}${delimiter}${process.env.PATH}`,
        TMPDIR: reportsDir,
        NODE_SEEN_FILE: seenFile,
        NODE_EXIT_CODE: String(nodeExitCode),
      },
    });
  }

  it('removes the temporary report directory after a normal finish', () => {
    const res = runQuality(0);
    expect(res.status).toBe(0);

    const seen = readFileSync(seenFile, 'utf8').trim();
    expect(seen.startsWith(reportsDir)).toBe(true);
    expect(existsSync(seen)).toBe(false);
    expect(readdirSync(reportsDir)).toEqual([]);
  });

  it('removes the temporary report directory and forwards the exit code when node fails', () => {
    const res = runQuality(42);
    expect(res.status).toBe(42);

    const seen = readFileSync(seenFile, 'utf8').trim();
    expect(seen.startsWith(reportsDir)).toBe(true);
    expect(existsSync(seen)).toBe(false);
    expect(readdirSync(reportsDir)).toEqual([]);
  });
});
