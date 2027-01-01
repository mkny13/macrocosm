// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame, OFFICE_TITLE } from '../../src/engine/index.ts';
import type { ChiefdomOffice } from '../../src/engine/types.ts';
import { App } from '../../src/ui/App.tsx';
import { HALL_TOUR_KEY } from '../../src/ui/layout/HallTour.tsx';
import { SAVE_KEY } from '../../src/ui/store.ts';

const SETTLED_OFFICES: readonly ChiefdomOffice[] = ['steward', 'priest', 'envoy', 'champion'];

describe('Settled council appointments in UI (#560)', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = () => {};
    localStorage.clear();
    localStorage.setItem(HALL_TOUR_KEY, 'true');
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it.each(SETTLED_OFFICES)(
    'banishes %s, shows the appointment card, appoints a candidate, and fills the seat',
    (office) => {
      const initial = newGame(5, { start: 'settling' });
      const officer = initial.characters.find((c) => c.office === office && c.alive);
      expect(officer).toBeDefined();
      localStorage.setItem(SAVE_KEY, JSON.stringify(initial));

      render(<App />);

      // Dismiss season summary if shown on resume
      const continueBtn = screen.queryByRole('button', { name: /Continue|Begin|Done/i });
      if (continueBtn) {
        fireEvent.click(continueBtn);
      }

      // Open the officer's dossier from the hall scene
      fireEvent.click(screen.getByRole('button', { name: `${officer!.name}, open dossier` }));

      // Banish the officer
      fireEvent.click(screen.getByRole('button', { name: /^Banish/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm banish' }));

      // Return to the Council tab to see the appointment card
      fireEvent.click(screen.getByRole('tab', { name: 'Council' }));

      const expectedTitle =
        office === 'envoy' ? 'Choose an Envoy' : `Choose a ${OFFICE_TITLE[office]}`;
      expect(screen.getByRole('heading', { level: 3, name: expectedTitle })).toBeTruthy();

      const choicesBox = screen.getByTestId('appointment-choices');
      const candidateButtons = choicesBox.querySelectorAll('button.candidate-choice');
      expect(candidateButtons.length).toBeGreaterThanOrEqual(2);

      // Select the first candidate and appoint them
      fireEvent.click(candidateButtons[0]!);
      const chosenName = candidateButtons[0]!.querySelector('strong')?.textContent;
      expect(chosenName).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Appoint to office' }));

      // Appointment card is gone and the seat is filled in the saved state
      expect(screen.queryByTestId('appointment-choices')).toBeNull();
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
      expect(saved).not.toBeNull();
      const replacement = saved.characters.find(
        (c: { office?: string; alive: boolean; name: string }) =>
          c.office === office && c.alive && c.name === chosenName,
      );
      expect(replacement).toBeDefined();
    },
  );
});
