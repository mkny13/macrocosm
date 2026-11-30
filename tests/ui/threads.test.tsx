// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
import type { GameState, Thread } from '../../src/engine/types.ts';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';

// Threads in the council panel (#180): closeness in words, fired threads as matters.

afterEach(() => cleanup());

const thread = (s: GameState, id: string, patch: Partial<Thread> = {}): Thread => ({
  id,
  title: `Lead ${id}`,
  stakes: `What rides on ${id}.`,
  about: [s.characters[0]!.id],
  opened: s.turn,
  clock: { filled: 3, size: 4 },
  status: 'open',
  penalty: { resources: { cohesion: -3 } },
  escalations: 0,
  ...patch,
});

/** A game whose only pending matter is the fired thread `t9`. */
function fired(text?: GameState['pending'][0]['threadText']): GameState {
  const s = newGame(7);
  return {
    ...s,
    threads: [thread(s, 't9', { status: 'fired', clock: { filled: 4, size: 4 } })],
    pending: [
      {
        briefingId: 'thread',
        instanceId: 'b99',
        turn: s.turn,
        threadId: 't9',
        ...(text ? { threadText: text } : {}),
      },
    ],
  };
}

const show = (s: GameState) =>
  render(<CouncilChat state={s} dispatch={() => {}} onSelect={() => {}} onTalk={() => {}} />);

describe('Threads list', () => {
  it('shows open threads with a closeness word and no numbers', () => {
    const s = newGame(7);
    show({
      ...s,
      threads: [
        thread(s, 't1', { clock: { filled: 0, size: 6 } }),
        thread(s, 't2', { clock: { filled: 5, size: 6 } }),
        thread(s, 't3', { status: 'resolved' }),
      ],
    });
    const list = screen.getByTestId('threads');
    const rows = within(list).getAllByTestId('thread-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('quiet');
    expect(rows[1]!.textContent).toContain('close');
    expect(list.textContent?.replace(/Lead t\d/g, '')).not.toMatch(/\d/);
  });

  it('is absent when there are no threads', () => {
    show(newGame(7));
    expect(screen.queryByTestId('threads')).toBeNull();
  });
});

describe('A thread come back as a matter', () => {
  it('shows the written situation, the ways and the own-way control', () => {
    const s = fired({
      situation: 'The Ash clan sends word: the bride waits.',
      ways: ['Fetch her'],
    });
    show(s);
    expect(screen.getByTestId('matter-situation').textContent).toBe(
      'The Ash clan sends word: the bride waits.',
    );
    expect(screen.getByTestId('thread-ways').textContent).toContain('Fetch her');
    expect(screen.getByTestId('own-way')).toBeTruthy();
    expect(screen.getAllByText('Lead t9').length).toBeGreaterThan(0);
  });

  it('falls back to the thread title and stakes without written text', () => {
    show(fired());
    expect(screen.getByTestId('matter-situation').textContent).toBe('What rides on t9.');
    expect(screen.getAllByText('Lead t9').length).toBeGreaterThan(0);
  });

  it('counts as unanswered for the end-of-season warning', () => {
    const s = fired();
    expect(
      reduce(s, {
        type: 'order',
        order: { instanceId: 'b99', optionId: 'x', delegateId: s.characters[0]!.id },
      }),
    ).toBe(s);
    show(s);
    expect(screen.getByTestId('agenda-count').textContent).toContain('1 matter needs you');
    fireEvent.click(screen.getByRole('button', { name: /end the season/i }));
    expect(document.body.textContent).toContain('Left unanswered, it will cost you.');
  });
});

describe('A thread that broke in (#172)', () => {
  it('says it breaks in rather than comes back', () => {
    const s = fired();
    show({ ...s, pending: [{ ...s.pending[0]!, interrupted: true }] });
    const card = screen.getByTestId('briefing');
    expect(card.textContent).toContain('it breaks in');
    expect(card.textContent).not.toContain('it comes back');
  });
});
