// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
import type { Action } from '../../src/engine/types.ts';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';

describe('CouncilChat appointment UI', () => {
  it('renders candidates with backer and impressions, concealing numeric traits, and dispatches appoint', () => {
    let state = newGame(42);
    // Banish huntmaster to open office and create pending appointment
    const hm = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
    state = reduce(state, { type: 'treat', characterId: hm.id, treatment: 'banish' });

    const appoint = state.pending.find((p) => p.office === 'huntmaster')!;
    expect(appoint).toBeDefined();
    expect(appoint.candidates).toBeDefined();
    const cand = appoint.candidates![0]!;

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    // Renders appointment section and candidate names
    expect(screen.getByTestId('appointment-choices')).toBeDefined();
    expect(screen.getByText(cand.name)).toBeDefined();

    // Renders backer info
    expect(screen.getByText(new RegExp(`Backed by ${cand.backer.name}`, 'i'))).toBeDefined();

    // Renders 1-2 word impression descriptors
    for (const imp of cand.impressions) {
      expect(screen.getByText(new RegExp(imp, 'i'))).toBeDefined();
    }

    // Never reveals numeric stats
    expect(screen.queryByText(new RegExp(`Competence: ${cand.traits.competence}`, 'i'))).toBeNull();
    expect(screen.queryByText(new RegExp(`Loyalty: ${cand.traits.loyalty}`, 'i'))).toBeNull();
    expect(screen.queryByText(new RegExp(`Ambition: ${cand.traits.ambition}`, 'i'))).toBeNull();
    expect(screen.queryByText(new RegExp(`Honesty: ${cand.traits.honesty}`, 'i'))).toBeNull();

    // Click candidate and appoint button
    const candButton = screen.getByText(cand.name).closest('button')!;
    fireEvent.click(candButton);

    const appointButton = screen.getByRole('button', { name: /Appoint to office/i });
    expect(appointButton).toBeDefined();
    expect(appointButton.hasAttribute('disabled')).toBe(false);
    fireEvent.click(appointButton);

    expect(dispatch).toHaveBeenCalledWith({
      type: 'appoint',
      instanceId: appoint.instanceId,
      candidateId: cand.id,
    });
  });
});
