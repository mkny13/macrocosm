import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

const script = resolve(__dirname, '../../scripts/check-test-edits.sh');
// Built at runtime so this file has no literal skip/only/todo call for the script to flag.
const SKIP_CALL = ['it', 'skip'].join('.') + '(';
const ONLY_CALL = ['it', 'only'].join('.') + '(';
const TODO_CALL = ['test', 'todo'].join('.') + '(';

let baseDir = '';
beforeAll(() => {
  baseDir = mkdtempSync(join(tmpdir(), 'cte-base-'));
  git(baseDir, 'init', '-q', '-b', 'main');
  write(baseDir, 'tests/a.test.ts', "it('a', () => {});\n");
  write(baseDir, 'tests/__fixtures__/golden.json', '{"a":1}\n');
  git(baseDir, 'add', '.');
  git(baseDir, 'commit', '-qm', 'base');
  git(baseDir, 'checkout', '-qb', 'work');
});

afterAll(() => {
  if (baseDir) rmSync(baseDir, { recursive: true, force: true });
});

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop() as string, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]) {
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], {
    cwd,
    stdio: 'pipe',
  });
}
function write(cwd: string, path: string, body: string) {
  const full = join(cwd, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, body);
}

/** Temp repo copied from the base repo, with `change` applied and committed on top. */
function repo(change: (cwd: string) => void, hasNewFiles = false) {
  const cwd = mkdtempSync(join(tmpdir(), 'cte-'));
  dirs.push(cwd);
  cpSync(baseDir, cwd, { recursive: true });
  change(cwd);
  if (hasNewFiles) git(cwd, 'add', '-A');
  git(cwd, 'commit', hasNewFiles ? '-qm' : '-qam', 'change');
  return cwd;
}

function run(cwd: string, body?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.PR_BODY;
  if (body !== undefined) env.PR_BODY = body;
  const r = spawnSync('bash', [script, 'main'], { cwd, env, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const section = (text: string) =>
  `## What changes\nx\n\n## Existing tests changed (and why)\n${text}\n\n## Try this\ny\n`;
const editA = (cwd: string) => write(cwd, 'tests/a.test.ts', "it('a', () => { /* changed */ });\n");

describe('check-test-edits.sh', () => {
  it('fails an edit with an empty explanation section', () => {
    const r = run(repo(editA), section(''));
    expect(r.code).toBe(1);
    expect(r.out).toContain('tests/a.test.ts');
    expect(r.out).toContain(
      "Explain each changed test under 'Existing tests changed (and why)' in the PR body, or revert the test change.",
    );
  });

  it('passes an edit whose section names the basename', () => {
    expect(run(repo(editA), section('a.test.ts: the helper was renamed')).code).toBe(0);
  });

  it.each(['None', 'N/A', '-', 'none.', '<!-- nothing -->'])(
    'fails when the section is just %s',
    (txt) => {
      expect(run(repo(editA), section(txt)).code).toBe(1);
    },
  );

  it('fails when the section is missing entirely, or the body is empty', () => {
    const cwd = repo(editA);
    expect(run(cwd, '## What changes\nx\n').code).toBe(1);
    expect(run(cwd, '').code).toBe(1);
  });

  it('fails when a changed file basename is not mentioned', () => {
    const cwd = repo((c) => {
      editA(c);
      write(c, 'tests/__fixtures__/golden.json', '{"a":2}\n');
    });
    expect(run(cwd, section('a.test.ts changed because reasons')).code).toBe(1);
    expect(run(cwd, section('a.test.ts and golden.json both regenerated')).code).toBe(0);
  });

  it('counts a deleted test', () => {
    const cwd = repo((c) => rmSync(join(c, 'tests/a.test.ts')));
    expect(run(cwd, section('')).code).toBe(1);
    expect(run(cwd, section('a.test.ts removed, covered elsewhere')).code).toBe(0);
  });

  it('counts a fixture change', () => {
    const cwd = repo((c) => write(c, 'tests/__fixtures__/golden.json', '{"a":3}\n'));
    expect(run(cwd, section('')).code).toBe(1);
    expect(run(cwd, section('golden.json regenerated')).code).toBe(0);
  });

  it.each([SKIP_CALL, ONLY_CALL, TODO_CALL])(
    'always fails an added %s even with a full explanation',
    (call) => {
      const cwd = repo((c) => {
        editA(c);
        write(c, 'tests/b.test.ts', `${call}'b', () => {});\n`);
      }, true);
      const r = run(cwd, section('a.test.ts and b.test.ts explained in full'));
      expect(r.code).toBe(1);
      expect(r.out).toContain("Mike's sign-off");
    },
  );

  it('fails an added skip in a brand new file with an empty body', () => {
    const cwd = repo((c) => write(c, 'tests/new.test.ts', `${SKIP_CALL}'n', () => {});\n`), true);
    expect(run(cwd, '').code).toBe(1);
  });

  it('passes when only new test files are added', () => {
    const cwd = repo((c) => write(c, 'tests/new.test.ts', "it('n', () => {});\n"), true);
    expect(run(cwd, '').code).toBe(0);
    expect(run(cwd, section('None')).code).toBe(0);
  });

  it('without PR_BODY prints the changed list and exits 0, but still fails skips', () => {
    const r = run(repo(editA));
    expect(r.code).toBe(0);
    expect(r.out).toContain('tests/a.test.ts');
    const bad = run(
      repo((c) => write(c, 'tests/b.test.ts', `${SKIP_CALL}'b', () => {});\n`), true),
    );
    expect(bad.code).toBe(1);
  });

  it('never evaluates the PR body', () => {
    const cwd = repo(editA);
    const marker = join(cwd, 'x');
    const body = section('a.test.ts `touch x` $(touch x) ; touch x');
    const r = run(cwd, body);
    expect(r.code).toBe(0);
    expect(existsSync(marker)).toBe(false);
    expect(existsSync(join(process.cwd(), 'x'))).toBe(false);
  });
});
