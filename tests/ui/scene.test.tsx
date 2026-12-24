// @vitest-environment jsdom

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { newGame, observe } from '../../src/engine/index.ts';
import { Scene } from '../../src/ui/components/Scene.tsx';
import { StatusBar } from '../../src/ui/components/StatusBar.tsx';

afterEach(cleanup);

function liar() {
  const state = newGame(77);
  state.resources.food = 40;
  state.believed.food = 900;
  state.resources.population = 12;
  state.believed.population = 200;
  state.resources.warriors = 3;
  state.believed.warriors = 40;
  state.resources.knowledge = 10;
  state.believed.knowledge = 100;
  return state;
}

const count = (sel: string) => document.querySelectorAll(sel).length;

describe('Scene draws what the chief sees', () => {
  it('baskets, spears, tents and people follow observe(), not believed', () => {
    const state = liar();
    render(<Scene state={state} onSelect={() => {}} selectedId={null} />);
    const o = observe(state);
    expect(count('.scene .store')).toBe(Math.min(12, Math.ceil(o.food.draw / 3)));
    expect(count('.scene .warrior')).toBe(Math.min(18, Math.ceil(o.warriors.draw / 2)));
    expect(count('.scene .tent')).toBe(
      Math.min(24, Math.max(1, Math.ceil(o.population.draw * 0.6))),
    );
    expect(count('.scene .person')).toBe(Math.min(30, o.population.draw));
    // the lie would have drawn the maximum
    expect(count('.scene .store')).toBeLessThan(12);
  });

  it('lore stones still follow what the chief was told', () => {
    const state = liar();
    render(<Scene state={state} onSelect={() => {}} selectedId={null} />);
    expect(count('.scene .lore')).toBe(Math.min(6, Math.ceil(state.believed.knowledge / 20)));
  });

  it('shows no exact truth number in the rendered text', () => {
    const state = liar();
    const { container } = render(<Scene state={state} onSelect={() => {}} selectedId={null} />);
    const text = container.textContent ?? '';
    for (const n of [40, 12, 3]) expect(text).not.toMatch(new RegExp(`\\b${n}\\b`));
  });

  it('hovering the baskets, spears, tents and fire shows what you see', () => {
    const state = liar();
    const { container } = render(<Scene state={state} onSelect={() => {}} selectedId={null} />);
    const o = observe(state);
    const spots = container.querySelectorAll('.sight-tip button');
    expect(spots.length).toBeGreaterThanOrEqual(4);
    const first = container.querySelector('.sight-food button') as HTMLElement;
    fireEvent.focus(first);
    expect(document.body.textContent?.toLowerCase()).toContain(o.food.words.toLowerCase());
    expect(document.body.textContent).toMatch(/you see/i);
  });

  it('cohesion changes how close the figures stand', () => {
    const a = liar();
    a.resources.cohesion = 95;
    const b = liar();
    b.resources.cohesion = 2;
    const { container, rerender } = render(
      <Scene state={a} onSelect={() => {}} selectedId={null} />,
    );
    expect(container.querySelector('.camp-view.close')).not.toBeNull();
    rerender(<Scene state={b} onSelect={() => {}} selectedId={null} />);
    expect(container.querySelector('.camp-view.apart')).not.toBeNull();
  });
});

describe('Status bar says numbers are reported', () => {
  it('keeps believed numbers', () => {
    const state = liar();
    const { container } = render(<StatusBar state={state} />);
    expect(container.textContent).toContain('900');
  });
});

describe('UI never reads truth', () => {
  it('no src/ui file reads .resources. (game-over screen excepted)', () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && readFileSync(p, 'utf8').includes('.resources.')) hits.push(p);
      }
    };
    walk('src/ui');
    // Exact truth is allowed on the game-over screen only.
    expect(hits.filter((h) => !h.endsWith('Screens.tsx'))).toEqual([]);
  });
});

describe('Scene in settled chiefdom era (#550)', () => {
  it('draws edge fields from nearFields, buildings under construction with stage, and finished builds', () => {
    const state = newGame(42, { start: 'settling' });
    state.settlement!.fields = 12;
    state.settlement!.builds = [
      { kind: 'granary', beatsLeft: 2 },
      { kind: 'shrine', beatsLeft: 1 },
    ];
    state.settlement!.completed = ['wall'];

    const { container } = render(<Scene state={state} onSelect={() => {}} selectedId={null} />);
    const obs = observe(state).settlement!;

    expect(container.querySelectorAll('.scene .edge-field').length).toBe(
      Math.min(10, obs.nearFields.draw),
    );
    expect(
      container.querySelector(
        '.scene .settlement-build.under-construction.kind-granary.stage-begun',
      ),
    ).not.toBeNull();
    expect(
      container.querySelector(
        '.scene .settlement-build.under-construction.kind-shrine.stage-nearly-done',
      ),
    ).not.toBeNull();
    expect(container.querySelector('.scene .settlement-build.completed.kind-wall')).not.toBeNull();
  });
});
