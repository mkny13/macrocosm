import { getQuirk } from '../content/index.ts';
import { describeStrain } from './characters.ts';
import { demeanorClue } from './habits.ts';
import type { AdvisorDossier, Character, DossierEntry, GameState } from './types.ts';

const TREATMENT_PREFIXES = ['You praise', 'You reward', 'You rebuke', 'You banish'] as const;

function isTreatment(text: string): boolean {
  return TREATMENT_PREFIXES.some((prefix) => text.startsWith(prefix));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Pure selector returning the player-visible dossier for an advisor:
 * reports, exposures, ruler treatments, and whispers.
 * Strictly uses player-visible log records and never leaks unexposed truth.
 */
export function dossierOf(state: GameState, characterId: string): AdvisorDossier {
  const character = state.characters.find((c) => c.id === characterId);
  const characterName = character?.name;
  const namePattern = characterName ? new RegExp(`\\b${escapeRegExp(characterName)}\\b`) : null;

  const reports: DossierEntry[] = [];
  const exposures: DossierEntry[] = [];
  const treatments: DossierEntry[] = [];
  const whispers: DossierEntry[] = [];

  // Reverse order: newest first
  for (let i = state.log.length - 1; i >= 0; i--) {
    const entry = state.log[i]!;

    // 1. Reports: missions delegated to the character and threat reports they delivered.
    if (
      entry.characterId === characterId &&
      (entry.kind === 'report' ||
        entry.kind === 'threat' ||
        (entry.kind === 'court' && entry.text.startsWith('With no word from you')))
    ) {
      reports.push({ turn: entry.turn, text: entry.text, kind: entry.kind });
    }

    // 2. Exposures: times caught lying or scheming (e.g. census exposures of lies or diversions).
    if (entry.characterId === characterId && (entry.kind === 'census' || entry.kind === 'coup')) {
      exposures.push({ turn: entry.turn, text: entry.text, kind: entry.kind });
    }

    // 3. Treatments: ruler actions toward them (praise, reward, rebuke, banish).
    if (entry.characterId === characterId && entry.kind === 'court' && isTreatment(entry.text)) {
      treatments.push({ turn: entry.turn, text: entry.text, kind: entry.kind });
    }

    // 4. Whispers: warnings and accusations spoken by or naming the advisor.
    if (entry.kind === 'whisper') {
      const isSpeaker = entry.characterId === characterId;
      const isTarget =
        entry.targetCharacterId !== undefined
          ? entry.targetCharacterId === characterId
          : entry.characterId !== characterId &&
            Boolean(
              namePattern?.test(
                entry.text.indexOf('"') !== -1
                  ? entry.text.slice(entry.text.indexOf('"'))
                  : entry.text,
              ),
            );
      if (isSpeaker || isTarget) {
        whispers.push({ turn: entry.turn, text: entry.text, kind: entry.kind });
      }
    }
  }

  return {
    reports,
    exposures,
    treatments,
    whispers,
    memories: character ? [...character.memories] : [],
    demeanor: character?.alive ? demeanorClue(state, characterId) : undefined,
    demeanour: character?.alive ? describeStrain(character) || undefined : undefined,
  };
}

export function describeMemories(c: Character): string[] {
  return c.memories.map((m) => m.summary);
}

export function describeQuirks(c: Character): string[] {
  return (c.perceived.quirks ?? []).map((q) => {
    const def = getQuirk(q);
    return `${def.label}: ${def.hint}`;
  });
}
