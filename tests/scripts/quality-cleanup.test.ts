import { execFileSync } from 'node:child_process';
import { it } from 'vitest';

it('cleans up quality reports after repeated runs', () => {
  execFileSync('bash', ['tests/scripts/quality-cleanup.test.sh'], { stdio: 'inherit' });
}, 120_000);
