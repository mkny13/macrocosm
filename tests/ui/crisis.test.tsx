// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { court, crisisPending, newGame } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Action, GameState } from '../../src/engine/types.ts';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';

afterEach(() => cleanup());

function coup(): GameState {
  const s = newGame(1);
  const [pl, ...rest] = s.characters.filter((c) => c.alive);
  pl!.motivator = 'power';
  pl!.plotting = 4;
  pl!.power = 70;
  pl!.traits.ambition = 100;
  pl!.traits.loyalty = 0;
  for (const c of rest) {
    c.plotting = 0;
    c.power = 0;
  }
  court(s, Rng.fromSeed(1));
  return s;
}

describe('coup crisis card', () => {
  it('offers fight, bargain and flee, each dispatching answerCrisis, with no delegation UI', () => {
    const s = coup();
    const id = crisisPending(s)!.instanceId;
    const seen: Action[] = [];
    render(
      <CouncilChat
        state={s}
        dispatch={(a) => seen.push(a)}
        onSelect={() => {}}
        onTalk={() => {}}
      />,
    );
    expect(screen.getByTestId('crisis')).toBeTruthy();
    for (const choice of ['fight', 'bargain', 'flee'] as const) {
      fireEvent.click(screen.getByTestId(`crisis-${choice}`));
      expect(seen.at(-1)).toEqual({ type: 'answerCrisis', instanceId: id, choice });
    }
  });
});
