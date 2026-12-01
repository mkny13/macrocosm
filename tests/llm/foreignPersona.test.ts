import { describe, expect, it } from 'vitest';
import { CLANS } from '../../src/content/index.ts';
import { type GameState, newGame, reduce } from '../../src/engine/index.ts';
import { buildBrief } from '../../src/llm/audience.ts';
import { buildClanPersona, parleyBlock } from '../../src/llm/foreignPersona.ts';

const [A, B] = CLANS.filter((c) => c.id !== 'ash');

function game(): GameState {
  const s = newGame(9, { clanCount: 4 });
  for (const c of [A!, B!])
    s.clans.truth[c.id] = {
      placeId: s.world.here,
      size: 77,
      feeling: -63,
      memories: [
        {
          id: `${c.id}-m1`,
          kind: 'insult',
          summary: 'A harsh word came from the Zebu people about our dead.',
          turn: 0,
          weight: 6,
        },
      ],
    };
  s.clans.met = [A!.id, B!.id];
  s.resources.food = 4242;
  s.rivalStrength = 987;
  return s;
}

describe('clan chief persona', () => {
  it('holds the clan content plus its true feeling and memories', () => {
    const s = game();
    const p = buildClanPersona(s, A!.id);
    expect(p).toContain(A!.chief.name);
    expect(p).toContain(A!.name);
    expect(p).toContain('hate this band'); // feeling -63 is "hostile"
    expect(p).toContain('A harsh word came from the Zebu people about our dead.');
    expect(p).toContain(s.leaderName);
  });

  it('is distinct per clan', () => {
    const s = game();
    expect(buildClanPersona(s, A!.id)).not.toBe(buildClanPersona(s, B!.id));
    expect(buildClanPersona(s, B!.id)).toContain(B!.chief.name);
    expect(buildClanPersona(s, B!.id)).not.toContain(A!.chief.name);
  });

  it('follows the true feeling as it changes', () => {
    const s = game();
    s.clans.truth[A!.id]!.feeling = 80;
    expect(buildClanPersona(s, A!.id)).toContain('devoted');
  });

  it('carries no traits, resource numbers or hidden numbers', () => {
    const s = game();
    const p = buildClanPersona(s, A!.id);
    for (const hidden of ['4242', '987', '77', '-63', 'honesty', 'loyalty', 'ambition', 'traits']) {
      expect(p).not.toContain(hidden);
    }
    for (const c of s.characters) {
      expect(p).not.toContain(`${c.traits.competence}/100`);
    }
    expect(p).not.toMatch(/\d/);
  });

  it('is empty for an unknown clan', () => {
    expect(buildClanPersona(game(), 'nobody')).toBe('');
  });

  it('shows in the audience brief only while a parley is pending, still without hidden numbers', () => {
    let s = game();
    const calm = buildBrief(s, s.characters[0]!);
    expect(calm).not.toContain('PARLEY');
    s = reduce(s, { type: 'meetClan', clanId: A!.id });
    const p = s.pending.find((x) => x.parley)!;
    const block = parleyBlock(s, p);
    expect(block).toContain('PARLEY');
    expect(block).toContain(A!.chief.name);
    expect(block).not.toContain('4242');
    expect(buildBrief(s, s.characters[0]!)).toContain('--- persona of');
  });
});
