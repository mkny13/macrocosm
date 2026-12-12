// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  cleanup();
});

import type { Resolution } from '../../src/engine/index.ts';
import { COUP_LOSS_MARKER, clanName, newGame } from '../../src/engine/index.ts';
import { GameOver } from '../../src/ui/components/Screens.tsx';

describe('GameOver: what really happened and the trail (#408)', () => {
  function resolution(s: ReturnType<typeof newGame>, over: Partial<Resolution> = {}): Resolution {
    return {
      turn: 4,
      instanceId: 'r408',
      briefingId: 'parley-clan-1',
      orderedOptionId: 'offer',
      executedOptionId: 'marriage',
      delegateId: s.characters[0]!.id,
      misunderstood: true,
      diverted: false,
      outcome: 'partial',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
      ...over,
    };
  }

  it('fills clan slots and writes each line as one sentence', () => {
    const s = newGame(14, { clanCount: 2 });
    s.status = { kind: 'lost', reason: 'Starvation' };
    s.resolutions.push(resolution(s));
    s.resolutions.push(
      resolution(s, {
        instanceId: 'r408b',
        briefingId: 'clan-join-request',
        orderedOptionId: 'refuse',
        executedOptionId: 'accept',
        clanId: 'clan-1',
      }),
    );
    render(<GameOver state={s} onNew={() => {}} onQuit={() => {}} />);
    const text = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    const lines = text.filter((t) => t.includes('misunderstood'));
    expect(lines).toHaveLength(2);
    const clan = clanName(s, 'clan-1');
    for (const line of lines) {
      expect(line).not.toMatch(/\{(clan|chief)/);
      expect(line).toContain(clan);
      expect(line).not.toContain('."');
      expect(line).not.toMatch(/\. [a-z]/);
      expect(line).toMatch(
        /; then told you it went well when it was a partial\. \(you never knew\)$/,
      );
    }
  });

  it('renders a repeated trail clue once, without a React key warning', () => {
    const s = newGame(34);
    const p = s.characters[0]!.id;
    s.status = { kind: 'lost', reason: `${COUP_LOSS_MARKER} took your seat.` };
    s.log.push({ turn: 9, kind: 'coup', text: 'armed men', characterId: p });
    const base = { misunderstood: true, lied: false, delegateId: p, turn: 5 };
    s.resolutions.push(resolution(s, { ...base, instanceId: 'a' }));
    s.resolutions.push(resolution(s, { ...base, instanceId: 'b' }));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<GameOver state={s} onNew={() => {}} onQuit={() => {}} />);
    const keyWarnings = errors.mock.calls.filter((c) => String(c[0]).includes('same key'));
    errors.mockRestore();
    const trail = screen.getByTestId('hindsight-trail');
    const misread = [...trail.querySelectorAll('li')].filter((li) =>
      li.textContent?.includes('misread what you asked'),
    );
    expect(misread).toHaveLength(1);
    expect(keyWarnings).toEqual([]);
  });
});
