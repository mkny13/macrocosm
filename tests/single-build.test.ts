import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { escapeTagLikeInScript } from '../scripts/single-file-safety';

const WHY =
  'Rule: the single-file build must have exactly one <head>, </head>, <body>, </body> and no tag-like text in inline JS. ' +
  'Why: artifact publishing cuts the HTML at the first <body> it finds and splices the script if it hits one inside JS. ' +
  'Fix: scripts/single-file-safety.ts escapes tag-like text to \\x3c; if the build throws or this fails, make that text a plain string/template literal.';

describe('single-file build', () => {
  let html = '';
  beforeAll(() => {
    // scripts/verify.sh builds just before the tests; on its own, this file builds what it reads.
    if (process.env.PREBUILT_SINGLE !== '1') {
      execSync('npx vite build --mode single', { stdio: 'ignore' });
    }
    html = readFileSync('dist-single/index.html', 'utf8');
  }, 120000);

  const count = (re: RegExp) => (html.match(re) ?? []).length;

  it('has exactly one of each document-structure tag', () => {
    for (const tag of ['<head>', '</head>', '<body>', '</body>']) {
      expect(count(new RegExp(tag.replace('/', '\\/'), 'gi')), `${tag}. ${WHY}`).toBe(1);
    }
    expect(count(/<head\b/gi), WHY).toBe(1);
    expect(count(/<body\b/gi), WHY).toBe(1);
    expect(count(/<html\b/gi), WHY).toBe(1);
    expect(count(/<!doctype/gi), WHY).toBe(1);
  });

  it('closes every inline script with a real </script>', () => {
    expect(count(/<\/script>/gi), WHY).toBe(count(/^\s*<script\b/gim));
  });
});

describe('escapeTagLikeInScript', () => {
  it('escapes tag-like text in strings and templates', () => {
    const out = escapeTagLikeInScript('a=`<!DOCTYPE html><body>${x}</Body>`;b="<head>";');
    expect(out).not.toMatch(/<(body|head|!doctype)/i);
    expect(out).toContain('\\x3cbody>');
  });
  it('fails on regex literals and String.raw', () => {
    expect(() => escapeTagLikeInScript('x=/<body>/.test(y)')).toThrow(/tag-like/);
    expect(() => escapeTagLikeInScript('x=String.raw`<body>`')).toThrow(/tag-like/);
  });
});
