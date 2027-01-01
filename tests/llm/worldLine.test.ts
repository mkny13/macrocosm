import { describe, expect, it } from 'vitest';
import { BRIEFINGS, getPolityDef, LEGACY_CLANS } from '../../src/content/index.ts';
import { type GameState, newGame, observe, reduce } from '../../src/engine/index.ts';
import { buildBrief, type FreeOrder } from '../../src/llm/audience.ts';
import { buildComposePrompt } from '../../src/llm/composeMatter.ts';
import { buildClanPersona } from '../../src/llm/foreignPersona.ts';
import { buildJudgePrompt } from '../../src/llm/judge.ts';
import { buildIgnoredPrompt, buildThreadMatterPrompt } from '../../src/llm/threadMatter.ts';

function settledState(opts?: {
  withBuilds?: boolean;
  withJourney?: boolean;
  withHereditary?: boolean;
  withDivergentTruth?: boolean;
}): GameState {
  const s = newGame(5, { start: 'settling' });
  if (opts?.withHereditary) {
    s.polity = 'hereditary';
    s.hereditary = {
      heirId: s.characters[0]!.id,
      claimantId: s.characters[1]!.id,
      claimantSupport: 40,
    };
  }
  if (opts?.withBuilds && s.settlement) {
    s.settlement.builds = [{ kind: 'granary', beatsLeft: 2, delegateId: s.characters[0]!.id }];
    s.settlement.completed = ['wall'];
    s.settlement.sown = 12;
  }
  if (opts?.withJourney) {
    const regent = s.characters[1]!;
    s.journey = {
      target: { kind: 'place', placeId: s.world.here },
      regentId: regent.id,
      startedTurn: s.turn,
      beatsLeft: 3,
      scribeReport: {
        asOfTurn: s.turn,
        bias: 'loyal',
        observed: observe(s),
        summary: 'All is quiet.',
      },
      regentActions: [],
    };
  }
  if (opts?.withDivergentTruth && s.settlement) {
    s.settlement.fields = 777;
    s.settlement.herds = 888;
    s.settlement.stores = 999;
    s.settlement.believed = { fields: 18, herds: 52, stores: 35 };
  }
  const clan = LEGACY_CLANS[0]!;
  s.clans.truth[clan.id] = {
    placeId: s.world.here,
    size: 40,
    feeling: 10,
    memories: [],
  };
  s.clans.met = [clan.id];
  return s;
}

function tribalWithClan(): GameState {
  const s = newGame(5);
  const clan = LEGACY_CLANS[0]!;
  s.clans.truth[clan.id] = {
    placeId: s.world.here,
    size: 40,
    feeling: 10,
    memories: [],
  };
  s.clans.met = [clan.id];
  return s;
}

function withComposedMatter(s: GameState): GameState {
  if (s.pending.length === 0) {
    const b = BRIEFINGS[0]!;
    s.pending.push({
      instanceId: 'test-pending-1',
      briefingId: b.id,
      turn: s.turn,
      composed: { seedId: b.id, factors: [] },
    });
  } else {
    const p = s.pending[0]!;
    p.composed = { seedId: p.briefingId, factors: [] };
    for (const other of s.pending.slice(1)) delete other.composed;
  }
  return s;
}

function withFiredThread(s: GameState): GameState {
  let t = reduce(s, {
    type: 'openThread',
    title: 'Grain owed to the shrine',
    stakes: 'The priests will withhold blessing.',
    size: 4,
    about: [s.characters[0]!.id],
  });
  t = { ...t, threads: [{ ...t.threads![0]!, clock: { filled: 4, size: 4 } }] };
  t = reduce(t, { type: 'endSeason' });
  return t;
}

const sampleOrder = (s: GameState): FreeOrder => ({
  id: 'fo-settled-1',
  turn: s.turn,
  advisorId: s.characters[0]!.id,
  instructions: 'Plough the river field.',
});

describe('era-aware world line and settlement context', () => {
  it('tribal state keeps existing wandering-forager wording in all six prompts', () => {
    const tribal = tribalWithClan();
    const clanId = LEGACY_CLANS[0]!.id;

    expect(buildBrief(tribal, tribal.characters[0]!)).toContain(
      'is a band of foragers. No metal, no writing, no farming yet',
    );
    expect(buildJudgePrompt(tribal, [{ order: sampleOrder(tribal), fortune: 50 }])).toContain(
      'Levantine foragers (no metal, no farming, no writing, no horses)',
    );
    expect(buildComposePrompt(withComposedMatter(tribalWithClan()))).toContain(
      'is a band of foragers: no metal, no writing, no farming',
    );
    const fired = withFiredThread(tribalWithClan());
    expect(buildThreadMatterPrompt(fired)).toContain(
      'is a band of foragers: no metal, no writing, no farming',
    );
    expect(
      buildIgnoredPrompt(
        fired,
        fired.threads!.filter((t) => t.status === 'fired'),
      ),
    ).toContain('among Levantine foragers');
    expect(buildClanPersona(tribal, clanId)).toContain(
      'chief of the old hunting world: no metal, no writing, no farming',
    );
  });

  it('settled state drops "no farming", "foragers", and "old hunting world" in all six prompts', () => {
    const settled = settledState();
    const clanId = LEGACY_CLANS[0]!.id;
    const fired = withFiredThread(settledState());

    const prompts = [
      buildBrief(settled, settled.characters[0]!),
      buildJudgePrompt(settled, [{ order: sampleOrder(settled), fortune: 50 }]),
      buildComposePrompt(withComposedMatter(settledState())),
      buildThreadMatterPrompt(fired),
      buildIgnoredPrompt(
        fired,
        fired.threads!.filter((t) => t.status === 'fired'),
      ),
      buildClanPersona(settled, clanId),
    ];

    for (const p of prompts) {
      expect(p).not.toMatch(/no farming/i);
      expect(p).not.toMatch(/foragers/i);
      expect(p).not.toMatch(/old hunting world/i);
    }
    expect(buildClanPersona(settled, clanId)).not.toMatch(/\d/);
  });

  it('buildBrief and buildJudgePrompt include polity, fields, herds, stores, builds, and regent in settled state', () => {
    const settled = settledState({ withBuilds: true, withJourney: true, withHereditary: true });
    const polityName = getPolityDef(settled.polity!).name;
    const regentName = settled.characters[1]!.name;
    const heirName = settled.characters[0]!.name;

    const brief = buildBrief(settled, settled.characters[0]!);
    const judge = buildJudgePrompt(settled, [{ order: sampleOrder(settled), fortune: 50 }]);

    for (const prompt of [brief, judge]) {
      expect(prompt).toContain(polityName);
      expect(prompt).toContain('fields');
      expect(prompt).toContain('herds');
      expect(prompt).toContain('stores');
      expect(prompt).toContain('Granary');
      expect(prompt).toContain('Palisade Wall');
      expect(prompt).toContain(regentName);
      expect(prompt).toContain(heirName);
    }
  });

  it('scene-writing prompts never leak true settlement numbers that differ from believed', () => {
    const composeState = withComposedMatter(settledState({ withDivergentTruth: true }));
    const composePrompt = buildComposePrompt(composeState);
    for (const truthNum of ['777', '888', '999']) {
      expect(composePrompt).not.toContain(truthNum);
    }
    expect(composePrompt).toContain('18');
    expect(composePrompt).toContain('52');
    expect(composePrompt).toContain('35');

    const threadState = withFiredThread(settledState());
    if (threadState.settlement) {
      threadState.settlement.fields = 777;
      threadState.settlement.herds = 888;
      threadState.settlement.stores = 999;
      threadState.settlement.believed = { fields: 18, herds: 52, stores: 35 };
    }
    const threadPrompt = buildThreadMatterPrompt(threadState);
    for (const truthNum of ['777', '888', '999']) {
      expect(threadPrompt).not.toContain(truthNum);
    }
    expect(threadPrompt).toContain('18');
    expect(threadPrompt).toContain('52');
    expect(threadPrompt).toContain('35');
  });

  it('buildBrief shows both true and believed settlement numbers without dropping believed', () => {
    const s = settledState({ withDivergentTruth: true });
    const brief = buildBrief(s, s.characters[0]!);
    expect(brief).toContain('777');
    expect(brief).toContain('888');
    expect(brief).toContain('999');
    expect(brief).toContain('18');
    expect(brief).toContain('52');
    expect(brief).toContain('35');
  });
});
