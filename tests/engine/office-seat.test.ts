import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRIEFINGS } from '../../src/content/index.ts';
import {
  effectiveCompetence,
  makeCharacter,
  sameSeat,
  TRIBAL_TO_CHIEFDOM,
} from '../../src/engine/characters.ts';
import { acceptJoin, clanContactStep } from '../../src/engine/clans.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import { promoteChiefdomOffices } from '../../src/engine/polity.ts';
import { resolveOrder } from '../../src/engine/resolve.ts';
import { Rng } from '../../src/engine/rng.ts';
import { resolveStanding } from '../../src/engine/standing.ts';
import type { Office, Pending, TribalOffice } from '../../src/engine/types.ts';

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('office seat normalization', () => {
  it('effectiveCompetence and resolveOrder produce identical outcomes before and after promoteChiefdomOffices', () => {
    const tribalSeats: TribalOffice[] = ['elder', 'warleader', 'huntmaster', 'speaker'];

    for (const seat of tribalSeats) {
      const stateA = newGame(42);
      const stateB = newGame(42);
      // Ensure all 4 seats exist
      const rngInit = Rng.fromSeed(99);
      for (const s of tribalSeats) {
        if (!stateA.characters.some((c) => c.office === s)) {
          stateA.characters.push(makeCharacter(rngInit, stateA, s));
          stateA.nextId++;
        }
        if (!stateB.characters.some((c) => c.office === s)) {
          stateB.characters.push(makeCharacter(Rng.fromSeed(99), stateB, s));
          stateB.nextId++;
        }
      }
      // Re-create cleanly from same seed state
      const base = structuredClone(stateA);
      const settled = structuredClone(stateA);
      promoteChiefdomOffices(settled);

      const charBase = base.characters.find((c) => c.office === seat)!;
      const charSettled = settled.characters.find((c) => c.office === TRIBAL_TO_CHIEFDOM[seat])!;
      expect(charSettled).toBeDefined();

      // Test effectiveCompetence for primary fit, secondary fit, and out-of-office
      expect(effectiveCompetence(charSettled, [seat], false)).toBe(
        effectiveCompetence(charBase, [seat], false),
      );
      expect(effectiveCompetence(charSettled, ['elder', seat], false)).toBe(
        effectiveCompetence(charBase, ['elder', seat], false),
      );
      expect(effectiveCompetence(charSettled, ['elder'], false)).toBe(
        effectiveCompetence(charBase, ['elder'], false),
      );

      // Test resolveOrder with identical pending matter and RNG
      const pending: Pending = {
        briefingId: BRIEFINGS[0]!.id,
        instanceId: 'test-order',
        turn: base.turn,
      };
      const opt = {
        id: 'test-opt',
        label: 'Test',
        clarity: 80,
        difficulty: 40,
        delegates: [seat] as Office[],
        tempts: [],
        offends: [],
        success: { resources: { food: 5 } },
        partial: { resources: { food: 2 } },
        failure: { resources: { food: -2 } },
        done: 'tested',
      };

      const resBase = resolveOrder(base, Rng.fromSeed(1234), pending, opt.id, charBase, [opt]);
      const resSettled = resolveOrder(settled, Rng.fromSeed(1234), pending, opt.id, charSettled, [
        opt,
      ]);

      expect(resSettled.outcome).toBe(resBase.outcome);
      expect(resSettled.misunderstood).toBe(resBase.misunderstood);
      expect(resSettled.diverted).toBe(resBase.diverted);
      expect(resSettled.lied).toBe(resBase.lied);
      expect(charSettled.experience).toBe(charBase.experience);
    }
  });

  it('envoy refreshes clan news in clans.ts the same way speaker does', () => {
    const state = newGame(7, { start: 'settling' });
    const envoy = state.characters.find((c) => c.office === 'envoy');
    expect(envoy).toBeDefined();

    // Pick a met or nearby clan and mark lastHeard stale
    const clanIds = Object.keys(state.clans.truth);
    expect(clanIds.length).toBeGreaterThan(0);
    const clanId = clanIds[0]!;
    state.clans.truth[clanId]!.placeId = state.world.here;
    state.clans.truth[clanId]!.status = 'free';
    if (!state.clans.met.includes(clanId)) state.clans.met.push(clanId);
    state.clans.believed[clanId] = {
      ...state.clans.believed[clanId],
      mood: 'wary',
      lastHeard: state.turn - 5,
    };
    state.turn += 1;

    clanContactStep(state, Rng.fromSeed(55));
    expect(state.clans.believed[clanId]?.lastHeard).toBe(state.turn);
  });

  it('acceptJoin opens no appointment when all four chiefdom seats are filled, and appoints chiefdom office when vacant', () => {
    const fullState = newGame(11, { start: 'settling' });
    fullState.pending = [];
    const clanId = Object.keys(fullState.clans.truth)[0]!;
    fullState.clans.truth[clanId]!.status = 'free';
    if (!fullState.clans.met.includes(clanId)) fullState.clans.met.push(clanId);

    acceptJoin(fullState, Rng.fromSeed(77), clanId);
    const appointPending = fullState.pending.filter((p) => p.briefingId.startsWith('appoint-'));
    expect(appointPending).toHaveLength(0);

    // Now test with a vacant settled seat (envoy missing)
    const vacantState = newGame(11, { start: 'settling' });
    vacantState.pending = [];
    const envoy = vacantState.characters.find((c) => c.office === 'envoy')!;
    envoy.alive = false;
    const clanId2 = Object.keys(vacantState.clans.truth)[0]!;
    vacantState.clans.truth[clanId2]!.status = 'free';
    if (!vacantState.clans.met.includes(clanId2)) vacantState.clans.met.push(clanId2);

    acceptJoin(vacantState, Rng.fromSeed(77), clanId2);
    const appoint = vacantState.pending.find((p) => p.briefingId.startsWith('appoint-'));
    expect(appoint).toBeDefined();
    expect(appoint?.office).toBe('envoy');
    expect(appoint?.briefingId).toBe('appoint-envoy');
    expect(appoint?.candidates?.some((c) => c.office === 'envoy')).toBe(true);
  });

  it('acceptJoin never gives a chiefdom candidate a talent in their appointed seat', () => {
    for (const office of Object.values(TRIBAL_TO_CHIEFDOM)) {
      for (let seed = 0; seed < 32; seed++) {
        const state = newGame(11, { start: 'settling' });
        state.pending = [];
        state.characters.find((c) => c.office === office)!.alive = false;
        const clanId = Object.keys(state.clans.truth)[0]!;
        state.clans.truth[clanId]!.status = 'free';

        acceptJoin(state, Rng.fromSeed(seed), clanId);

        const candidate = state.pending
          .find((p) => p.office === office)
          ?.candidates?.find((c) => c.clanId === clanId);
        expect(candidate).toBeDefined();
        expect(candidate!.office).toBe(office);
        expect(candidate!.talents.length).toBeGreaterThan(0);
        for (const talent of candidate!.talents) {
          expect(sameSeat(talent, candidate!.office)).toBe(false);
        }
      }
    }
  });

  it('standing orders survive settling without lapsing and issueStanding accepts settled holders', () => {
    const state = newGame(15);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const afterIssue = reduce(state, {
      type: 'issueStanding',
      directiveId: 'ration-stores',
      holderId: elder.id,
    });
    expect(afterIssue.standing?.length).toBe(1);

    // Promote to chiefdom offices (elder -> priest)
    promoteChiefdomOffices(afterIssue);
    expect(afterIssue.characters.find((c) => c.id === elder.id)?.office).toBe('priest');

    resolveStanding(afterIssue, Rng.fromSeed(99));
    expect(afterIssue.standing?.length).toBe(1);
    expect(afterIssue.log.some((l) => l.text.includes('no longer holds the required office'))).toBe(
      false,
    );

    // Issuing a new standing order after settling also works
    const settled = newGame(15, { start: 'settling' });
    const champion = settled.characters.find((c) => c.office === 'champion')!;
    const issuedAfter = reduce(settled, {
      type: 'issueStanding',
      directiveId: 'guard-camp',
      holderId: champion.id,
    });
    expect(issuedAfter.standing?.length).toBe(1);
    expect(issuedAfter.standing?.[0]?.holderId).toBe(champion.id);
  });

  it('static guard: no direct tribal-office comparisons outside allowed files', () => {
    const allowed = new Set([
      'src/engine/characters.ts',
      'src/engine/polity.ts',
      'src/engine/types.ts',
      'src/engine/save.ts',
      'src/engine/saveSchema.ts',
      'src/engine/game.ts',
    ]);
    const dirs = ['src/engine', 'src/sim', 'src/llm', 'src/ui'];
    const directComparisonRe =
      /(?:\.office|office)\s*(?:===|!==)\s*['"](?:elder|warleader|huntmaster|speaker)['"]|['"](?:elder|warleader|huntmaster|speaker)['"]\s*(?:===|!==)\s*(?:\w+\.)?office\b|\.\s*includes\(\s*(?:\w+\.)*office\b/;

    const violations: string[] = [];
    for (const dir of dirs) {
      for (const file of collectTsFiles(dir)) {
        const normalized = file.replace(/\\/g, '/');
        if (allowed.has(normalized)) continue;
        const lines = readFileSync(file, 'utf8').split('\n');
        lines.forEach((line, idx) => {
          if (directComparisonRe.test(line)) {
            violations.push(`${normalized}:${idx + 1}: ${line.trim()}`);
          }
        });
      }
    }
    expect(violations).toEqual([]);
  });
});
