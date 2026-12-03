// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import { StatusBar } from '../../src/ui/components/StatusBar.tsx';

afterEach(cleanup);

function split() {
  const s = newGame(7);
  s.voices.elders = { trueMood: -5, believedMood: 3 };
  s.voices.mothers = { trueMood: 4, believedMood: -2 };
  s.claims.mothers = { advisorId: s.characters[0]!.id, season: s.turn, claimedMood: -2 };
  return s;
}

describe('voice mood marks', () => {
  it('shows three marks from believed moods only, never the true mood', () => {
    const s = split();
    const { container } = render(<StatusBar state={s} />);
    const marks = container.querySelectorAll('[data-voice]');
    expect(Array.from(marks).map((m) => m.getAttribute('data-voice'))).toEqual([
      'elders',
      'young-hunters',
      'mothers',
    ]);
    expect(container.querySelector('[data-voice="elders"]')?.getAttribute('data-mood')).toBe('3');
    expect(container.querySelector('[data-voice="mothers"]')?.getAttribute('data-mood')).toBe('-2');
    const html = container.innerHTML;
    expect(html).not.toContain('trueMood');
    expect(html).not.toContain('close to open defiance'); // the elders' true -5
    expect(html).not.toContain('data-mood="-5"');
    expect(html).not.toContain('data-mood="4"');
  });

  it('names who last spoke for a voice and what they said, in the tip', () => {
    const s = split();
    const { container } = render(<StatusBar state={s} />);
    const mothers = container.querySelector('[data-voice="mothers"]')!;
    expect(mothers.getAttribute('aria-label')).toContain(s.characters[0]!.name);
    expect(mothers.getAttribute('aria-label')).toContain('restless');
  });
});
