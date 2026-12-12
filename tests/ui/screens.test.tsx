// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  cleanup();
});

import { getMotivator } from '../../src/content/motivators.ts';
import type { Resolution } from '../../src/engine/index.ts';
import { COUP_LOSS_MARKER, clanName, MOTIVATOR_HINT, newGame } from '../../src/engine/index.ts';
import { GameOver, Title } from '../../src/ui/components/Screens.tsx';

describe('Title screen', () => {
  it('does not claim four starting advisors', () => {
    render(<Title onStart={() => {}} />);

    expect(screen.queryByText(/four advisors/i)).toBeNull();
    expect(
      screen.getByText(/Each season your advisors bring you matters to decide\./),
    ).toBeDefined();
  });

  it('sizes only the seed input; clan-count radios keep their natural width (#389)', () => {
    render(<Title onStart={() => {}} />);

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);
    for (const radio of radios) expect(window.getComputedStyle(radio).width).not.toBe('9rem');

    const css = readFileSync(join(process.cwd(), 'src', 'ui', 'components', 'Screens.css'), 'utf8');
    expect(css).not.toMatch(/\.title\s*input\b[^}]*?\bwidth\s*:\s*9rem\b/);
    expect(css).toMatch(/\.title\s*\.seed\s*input\b/);
    expect(css).toMatch(/\.title\s*\.clan-count\s*input\[type="radio"\]/);
    expect(css).toMatch(/\.title\s*\.clan-count\s*input\[type="checkbox"\]/);

    const seed = screen.getByLabelText(/seed/i);
    expect(seed).toBeDefined();
  });
});

describe('GameOver screen', () => {
  it('displays true motivator name and description rather than impression hint', () => {
    const state = newGame(1);
    state.status = { kind: 'lost', reason: 'Starvation' };
    const char = state.characters[0]!;
    char.motivator = 'duty';

    render(<GameOver state={state} onNew={() => {}} onQuit={() => {}} />);

    // Should display the true motivator name and description
    expect(
      screen.getByText(new RegExp(`True motivator:.*${getMotivator('duty').name}`, 'i')),
    ).toBeDefined();
    // Should NOT display the impression hint on game over screen
    expect(screen.queryByText(new RegExp(MOTIVATOR_HINT.duty, 'i'))).toBeNull();
  });
});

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
