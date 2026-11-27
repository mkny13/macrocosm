// @vitest-environment jsdom
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { render } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';
import { Icon } from '../src/ui/components/Icon.tsx';

// Collect files recursively under a directory
function collectFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? collectFiles(p) : [p];
  });
}

describe('security surface guards', () => {
  it('no file under src/ or scripts/ contains dangerous subshell or eval primitives', () => {
    const forbidden = [
      { pattern: /\bchild_process\b/, label: 'child_process' },
      { pattern: /\bexecSync\b/, label: 'execSync' },
      { pattern: /\bspawn\s*\(/, label: 'spawn(' },
      { pattern: /\beval\s*\(/, label: 'eval(' },
      { pattern: /\bnew\s+Function\s*\(/, label: 'new Function(' },
    ];

    const dirsToCheck = ['src', 'scripts'];
    const allFiles = dirsToCheck.flatMap(collectFiles);

    for (const file of allFiles) {
      const content = readFileSync(file, 'utf8');
      for (const { pattern, label } of forbidden) {
        expect(pattern.test(content), `Found forbidden primitive "${label}" in ${file}`).toBe(
          false,
        );
      }
    }
  });

  it('dangerouslySetInnerHTML is only used in allowlisted files', () => {
    const allowed = ['src/ui/components/Icon.tsx'];
    const allSrcFiles = collectFiles('src');

    const filesWithDangerousHtml = allSrcFiles.filter((file) => {
      const content = readFileSync(file, 'utf8');
      return content.includes('dangerouslySetInnerHTML');
    });

    for (const file of filesWithDangerousHtml) {
      expect(allowed).toContain(file);
    }
  });

  it('.gitignore contains .env and .env.* and no .env files are tracked in git', () => {
    const gitignoreLines = readFileSync('.gitignore', 'utf8')
      .split('\n')
      .map((l) => l.trim());

    expect(gitignoreLines).toContain('.env');
    expect(gitignoreLines).toContain('.env.*');

    const tracked = execSync('git ls-files', { encoding: 'utf8' })
      .split('\n')
      .filter((line) => line.trim().length > 0);

    const trackedEnvFiles = tracked.filter((filePath) => {
      const name = basename(filePath);
      return name === '.env' || name.startsWith('.env.');
    });

    expect(trackedEnvFiles).toEqual([]);
  });

  it('.github/workflows/ci.yml has a top-level permissions block with contents: read', () => {
    const ciContent = readFileSync('.github/workflows/ci.yml', 'utf8');
    // Top-level block: starts with `permissions:` at line start (no indent)
    // containing contents: read
    const hasTopLevelPermissions = /^permissions:\s*\n(?:\s+.*\n)*?\s+contents:\s*read\b/m.test(
      ciContent,
    );
    expect(
      hasTopLevelPermissions,
      '.github/workflows/ci.yml must define top-level permissions with contents: read',
    ).toBe(true);
  });
});

describe('Icon component security', () => {
  it('escapes title attribute so <script> renders as text, not an element', () => {
    const { container } = render(
      React.createElement(Icon, {
        name: 'campfire',
        title: "<script>alert('xss')</script>",
      }),
    );

    // No <script> element should be created in the DOM
    expect(container.querySelector('script')).toBeNull();

    const titleEl = container.querySelector('title');
    expect(titleEl).not.toBeNull();
    expect(titleEl?.children.length).toBe(0);
    expect(titleEl?.textContent).toBe("<script>alert('xss')</script>");
  });

  it('escapes title closing tags preventing DOM injection', () => {
    const { container } = render(
      React.createElement(Icon, {
        name: 'campfire',
        title: "</title><script id='injected'>alert(1)</script>",
      }),
    );

    expect(container.querySelector('script')).toBeNull();
    const titleEl = container.querySelector('title');
    expect(titleEl).not.toBeNull();
    expect(titleEl?.children.length).toBe(0);
    expect(titleEl?.textContent).toBe("</title><script id='injected'>alert(1)</script>");
  });
});
