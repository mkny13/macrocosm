import { describe, expect, it } from 'vitest';
import { makeCharacter } from '../../src/engine/characters.ts';
import { dossierOf, newGame, reduce } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';

// The council starts with two (#11); these tests need all four offices seated.
function fullCouncil(seed: number) {
  const state = newGame(seed);
  const rng = Rng.fromSeed(seed + 1000);
  for (const office of ['warleader', 'speaker'] as const) {
    state.characters.push(makeCharacter(rng, state, office));
    state.nextId += 1;
  }
  return state;
}

describe('dossierOf selector', () => {
  it('returns empty dossier for character with no history', () => {
    const state = newGame(1);
    const advisor = state.characters[0]!;
    const dossier = dossierOf(state, advisor.id);

    expect(dossier.reports).toEqual([]);
    expect(dossier.exposures).toEqual([]);
    expect(dossier.treatments).toEqual([]);
    expect(dossier.whispers).toEqual([]);
  });

  it('collects delegated mission reports and threat reports under reports', () => {
    const state = fullCouncil(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const warleader = state.characters.find((c) => c.office === 'warleader')!;

    state.log.push({
      turn: 1,
      kind: 'report',
      characterId: elder.id,
      text: `${elder.name}: "We gathered medicinal herbs. A great success." (+10 food)`,
    });
    state.log.push({
      turn: 2,
      kind: 'threat',
      characterId: warleader.id,
      text: `The Red Spear raided at dawn. ${warleader.name} reports: "We drove them off."`,
    });

    const elderDossier = dossierOf(state, elder.id);
    expect(elderDossier.reports).toHaveLength(1);
    expect(elderDossier.reports[0]!.turn).toBe(1);
    expect(elderDossier.reports[0]!.text).toContain('gathered medicinal herbs');

    const warleaderDossier = dossierOf(state, warleader.id);
    expect(warleaderDossier.reports).toHaveLength(1);
    expect(warleaderDossier.reports[0]!.turn).toBe(2);
    expect(warleaderDossier.reports[0]!.text).toContain('The Red Spear raided at dawn');
  });

  it('exposes lies and diversions only when exposed by census, never leaking unexposed data', () => {
    const state = fullCouncil(1);
    const huntmaster = state.characters.find((c) => c.office === 'huntmaster')!;

    // Case 1: unexposed lie - advisor reported success, but actually lied
    state.log.push({
      turn: 1,
      kind: 'report',
      characterId: huntmaster.id,
      text: `${huntmaster.name}: "We tracked the great elk. A great success." (+15 food)`,
    });
    // Record in resolutions with exposed: false
    state.resolutions.push({
      turn: 1,
      instanceId: 'inst-1',
      briefingId: 'elk-hunt',
      orderedOptionId: 'hunt',
      executedOptionId: 'hunt',
      delegateId: huntmaster.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: { resources: { food: -10 } },
      reportedEffects: { resources: { food: 15 } },
      exposed: false,
    });

    const hiddenDossier = dossierOf(state, huntmaster.id);
    // Reports show only the reported outcome, not the lie or true effects
    expect(hiddenDossier.reports).toHaveLength(1);
    expect(hiddenDossier.reports[0]!.text).toContain('A great success');
    expect(hiddenDossier.reports[0]!.text).not.toContain('failure');
    expect(hiddenDossier.reports[0]!.text).not.toContain('lied');
    // Exposures must be completely empty while unexposed
    expect(hiddenDossier.exposures).toHaveLength(0);

    // Case 2: exposed lie by winter census
    state.resolutions[0]!.exposed = true;
    state.log.push({
      turn: 4,
      kind: 'census',
      characterId: huntmaster.id,
      text: `The census shows ${huntmaster.name} lied about "Elk Hunt". It did not go well at all.`,
    });

    const revealedDossier = dossierOf(state, huntmaster.id);
    expect(revealedDossier.exposures).toHaveLength(1);
    expect(revealedDossier.exposures[0]!.turn).toBe(4);
    expect(revealedDossier.exposures[0]!.text).toContain('lied about "Elk Hunt"');

    // Case 3: unexposed diversion - advisor diverted orders to serve themselves, but not yet exposed
    const speaker = state.characters.find((c) => c.office === 'speaker')!;
    state.log.push({
      turn: 2,
      kind: 'report',
      characterId: speaker.id,
      text: `${speaker.name}: "We spoke to the elders alone. It went well." (+5 knowledge)`,
    });
    state.resolutions.push({
      turn: 2,
      instanceId: 'inst-2',
      briefingId: 'council-whispers',
      orderedOptionId: 'consult-council',
      executedOptionId: 'speak-alone',
      delegateId: speaker.id,
      misunderstood: false,
      diverted: true,
      outcome: 'success',
      reportedOutcome: 'success',
      lied: false,
      trueEffects: { resources: { knowledge: 5 }, delegate: { power: 5 } },
      reportedEffects: { resources: { knowledge: 5 } },
      exposed: false,
    });

    const hiddenSpeakerDossier = dossierOf(state, speaker.id);
    expect(hiddenSpeakerDossier.reports).toHaveLength(1);
    expect(hiddenSpeakerDossier.reports[0]!.text).toContain('spoke to the elders alone');
    // Unexposed diversion must not reveal diversion, true effects or ordered option
    expect(hiddenSpeakerDossier.reports[0]!.text).not.toContain('consult-council');
    expect(hiddenSpeakerDossier.reports[0]!.text).not.toContain('diverted');
    expect(hiddenSpeakerDossier.reports[0]!.text).not.toContain('bent your order');
    // Exposures must be completely empty while unexposed
    expect(hiddenSpeakerDossier.exposures).toHaveLength(0);

    // Case 4: exposed diversion by winter census
    state.resolutions[1]!.exposed = true;
    state.log.push({
      turn: 4,
      kind: 'census',
      characterId: speaker.id,
      text: `The census shows ${speaker.name} bent your order on "Council Whispers" to serve their own ends.`,
    });

    const revealedSpeakerDossier = dossierOf(state, speaker.id);
    expect(revealedSpeakerDossier.exposures).toHaveLength(1);
    expect(revealedSpeakerDossier.exposures[0]!.turn).toBe(4);
    expect(revealedSpeakerDossier.exposures[0]!.text).toContain(
      'bent your order on "Council Whispers"',
    );

    // Case 5: exposure from coup attempt
    state.log.push({
      turn: 5,
      kind: 'coup',
      characterId: speaker.id,
      text: `${speaker.name} refuses exile. Warriors loyal to them fight before fleeing.`,
    });
    const coupDossier = dossierOf(state, speaker.id);
    expect(coupDossier.exposures).toHaveLength(2);
    expect(coupDossier.exposures[0]!.turn).toBe(5);
    expect(coupDossier.exposures[0]!.text).toContain('refuses exile');
  });

  it('records ruler treatments (praise, reward, rebuke, banish) and ignores other court entries', () => {
    let state = newGame(1);
    state.attention = 3;
    const target = state.characters[0]!;

    state = reduce(state, { type: 'treat', characterId: target.id, treatment: 'praise' });
    state = reduce(state, { type: 'treat', characterId: target.id, treatment: 'reward' });
    state = reduce(state, { type: 'treat', characterId: target.id, treatment: 'rebuke' });

    // Add unrelated court entry
    state.log.push({
      turn: state.turn,
      kind: 'court',
      characterId: target.id,
      text: `With no word from you, ${target.name} acted on "Strangers at the River" alone.`,
    });

    const dossier = dossierOf(state, target.id);
    expect(dossier.treatments).toHaveLength(3);
    // Newest first: rebuke, reward, praise
    expect(dossier.treatments[0]!.text).toContain(
      `You rebuke ${target.name} in front of everyone.`,
    );
    expect(dossier.treatments[1]!.text).toContain(`You reward ${target.name} with meat and furs.`);
    expect(dossier.treatments[2]!.text).toContain(`You praise ${target.name} before the council.`);

    // Test banish on another advisor
    let banishState = newGame(2);
    const banishedAdvisor = banishState.characters[1]!;
    banishState = reduce(banishState, {
      type: 'treat',
      characterId: banishedAdvisor.id,
      treatment: 'banish',
    });
    const banishedDossier = dossierOf(banishState, banishedAdvisor.id);
    expect(banishedDossier.treatments).toHaveLength(1);
    expect(banishedDossier.treatments[0]!.text).toContain(`You banish ${banishedAdvisor.name}`);
  });

  it('keeps "acted alone" entries (no orders given) under reports', () => {
    let state = newGame(1);
    state = reduce(state, { type: 'endSeason' });
    const alone = state.log.filter((l) => l.text.startsWith('With no word from you'));
    expect(alone.length).toBeGreaterThan(0);
    for (const l of alone) {
      const d = dossierOf(state, l.characterId!);
      expect(d.reports.map((r) => r.text)).toContain(l.text);
      expect(d.treatments.map((r) => r.text)).not.toContain(l.text);
    }
  });

  it('includes whispers spoken by the advisor and whispers naming the advisor', () => {
    const state = fullCouncil(1);
    const [c1, c2, c3] = state.characters;
    expect(c1).toBeDefined();
    expect(c2).toBeDefined();
    expect(c3).toBeDefined();

    // c1 speaks warning about c2
    state.log.push({
      turn: 2,
      kind: 'whisper',
      characterId: c1!.id,
      text: `${c1!.name} whispers: "${c2!.name} meets with armed men after dark."`,
    });

    // c3 speaks warning about c1
    state.log.push({
      turn: 3,
      kind: 'whisper',
      characterId: c3!.id,
      text: `${c3!.name} whispers: "Watch ${c1!.name}. They speak against you."`,
    });

    // c1's dossier: spoken by c1 (turn 2) and naming c1 (turn 3)
    const dossier1 = dossierOf(state, c1!.id);
    expect(dossier1.whispers).toHaveLength(2);
    expect(dossier1.whispers[0]!.turn).toBe(3); // newest first
    expect(dossier1.whispers[0]!.text).toContain(`Watch ${c1!.name}`);
    expect(dossier1.whispers[1]!.turn).toBe(2);
    expect(dossier1.whispers[1]!.text).toContain(`${c1!.name} whispers`);

    // c2's dossier: named in c1's whisper
    const dossier2 = dossierOf(state, c2!.id);
    expect(dossier2.whispers).toHaveLength(1);
    expect(dossier2.whispers[0]!.text).toContain(`${c2!.name} meets with armed men`);

    // c3's dossier: spoken by c3
    const dossier3 = dossierOf(state, c3!.id);
    expect(dossier3.whispers).toHaveLength(1);
    expect(dossier3.whispers[0]!.text).toContain(`${c3!.name} whispers`);
  });

  it('orders entries newest first', () => {
    const state = newGame(1);
    const c = state.characters[0]!;

    state.log.push({
      turn: 1,
      kind: 'report',
      characterId: c.id,
      text: `${c.name}: "First report."`,
    });
    state.log.push({
      turn: 3,
      kind: 'report',
      characterId: c.id,
      text: `${c.name}: "Second report."`,
    });

    const dossier = dossierOf(state, c.id);
    expect(dossier.reports).toHaveLength(2);
    expect(dossier.reports[0]!.turn).toBe(3);
    expect(dossier.reports[0]!.text).toBe(`${c.name}: "Second report."`);
    expect(dossier.reports[1]!.turn).toBe(1);
    expect(dossier.reports[1]!.text).toBe(`${c.name}: "First report."`);
  });

  it('handles unknown character gracefully', () => {
    const state = newGame(1);
    const dossier = dossierOf(state, 'unknown-id');
    expect(dossier.reports).toEqual([]);
    expect(dossier.exposures).toEqual([]);
    expect(dossier.treatments).toEqual([]);
    expect(dossier.whispers).toEqual([]);
  });

  it('disambiguates whispers between advisors sharing the same name', () => {
    const state = newGame(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    elder.name = 'Mesh';

    // Two advisors sharing the same name "Zil"
    const huntmasterZil = {
      ...state.characters[0]!,
      id: 'c3',
      name: 'Zil',
      office: 'huntmaster' as const,
      rivalId: elder.id,
      traits: { competence: 32, loyalty: 55, ambition: 84, honesty: 37 },
      alive: true,
      plotting: 0,
    };
    const speakerZil = {
      ...state.characters[0]!,
      id: 'c4',
      name: 'Zil',
      office: 'speaker' as const,
      rivalId: elder.id,
      traits: { competence: 26, loyalty: 56, ambition: 33, honesty: 46 },
      alive: true,
      plotting: 0,
    };
    state.characters.push(huntmasterZil, speakerZil);

    // 1. Spoken by huntmaster Zil warning about elder Mesh
    state.log.push({
      turn: 1,
      kind: 'whisper',
      characterId: huntmasterZil.id,
      targetCharacterId: elder.id,
      text: 'Zil whispers: "Watch Mesh. They speak against you."',
    });

    // 2. Spoken by elder Mesh warning against huntmaster Zil
    state.log.push({
      turn: 2,
      kind: 'whisper',
      characterId: elder.id,
      targetCharacterId: huntmasterZil.id,
      text: 'Mesh whispers: "Zil meets with armed men after dark."',
    });

    // 3. Spoken by speaker Zil warning about elder Mesh
    state.log.push({
      turn: 3,
      kind: 'whisper',
      characterId: speakerZil.id,
      targetCharacterId: elder.id,
      text: 'Zil whispers: "Watch Mesh. They speak against you."',
    });

    // 4. Legacy whisper without targetCharacterId (spoken by huntmaster Zil)
    state.log.push({
      turn: 4,
      kind: 'whisper',
      characterId: huntmasterZil.id,
      text: 'Zil whispers: "Watch Mesh. They speak against you."',
    });

    const huntmasterDossier = dossierOf(state, huntmasterZil.id);
    const speakerDossier = dossierOf(state, speakerZil.id);
    const elderDossier = dossierOf(state, elder.id);

    // Huntmaster Zil: spoke turn 4, spoke turn 1, targeted in turn 2. NOT turn 3.
    expect(huntmasterDossier.whispers.map((w) => w.turn)).toEqual([4, 2, 1]);

    // Speaker Zil: spoke turn 3. NOT turn 4 (legacy fallback doesn't leak speaker name), NOT turn 2, NOT turn 1.
    expect(speakerDossier.whispers.map((w) => w.turn)).toEqual([3]);

    // Elder Mesh: targeted in turns 4, 3, 1, spoke turn 2.
    expect(elderDossier.whispers.map((w) => w.turn)).toEqual([4, 3, 2, 1]);
  });

  it('does not attribute whispers spoken by huntmaster Zil to speaker Zil (seed 424)', () => {
    let state = newGame(424);
    const elder = state.characters[0]!;
    elder.name = 'Mesh';

    // Seed 424 setup: huntmaster Zil and speaker Zil
    const huntmasterZil = {
      ...state.characters[0]!,
      id: 'c3',
      name: 'Zil',
      office: 'huntmaster' as const,
      rivalId: elder.id,
      traits: { competence: 32, loyalty: 55, ambition: 84, honesty: 37 },
      alive: true,
      plotting: 0,
    };
    const speakerZil = {
      ...state.characters[0]!,
      id: 'c4',
      name: 'Zil',
      office: 'speaker' as const,
      rivalId: elder.id,
      traits: { competence: 26, loyalty: 56, ambition: 33, honesty: 46 },
      alive: true,
      plotting: 0,
    };
    state.characters.push(huntmasterZil, speakerZil);

    // After three unattended seasons
    for (let season = 0; season < 3; season++) {
      state = reduce(state, { type: 'endSeason' });
    }

    // Huntmaster Zil spoke a whisper
    state.log.push({
      turn: state.turn,
      kind: 'whisper',
      characterId: huntmasterZil.id,
      targetCharacterId: elder.id,
      text: `${huntmasterZil.name} whispers: "Watch ${elder.name}. They speak against you."`,
    });

    const huntmasterDossier = dossierOf(state, huntmasterZil.id);
    const speakerDossier = dossierOf(state, speakerZil.id);

    expect(huntmasterDossier.whispers.some((w) => w.text.includes('Watch Mesh'))).toBe(true);
    // Speaker Zil must NOT have huntmaster Zil's whisper in their dossier
    expect(speakerDossier.whispers.some((w) => w.text.includes('Watch Mesh'))).toBe(false);
  });

  it('correctly attributes court-generated whispers when advisors share a name (seed 500)', () => {
    let state = fullCouncil(500);
    state = reduce(state, { type: 'endSeason' });
    const baataHuntmaster = state.characters.find(
      (c) => c.name === 'Baata' && c.office === 'huntmaster',
    )!;
    const baataSpeaker = state.characters.find(
      (c) => c.name === 'Baata' && c.office === 'speaker',
    )!;
    expect(baataHuntmaster).toBeDefined();
    expect(baataSpeaker).toBeDefined();

    // The court logged a whisper targeting the huntmaster
    const huntmasterDossier = dossierOf(state, baataHuntmaster.id);
    const speakerDossier = dossierOf(state, baataSpeaker.id);
    expect(huntmasterDossier.whispers.length).toBeGreaterThan(0);
    // Speaker Baata was neither speaker nor target, so dossier must be empty
    expect(speakerDossier.whispers).toHaveLength(0);
  });
});
