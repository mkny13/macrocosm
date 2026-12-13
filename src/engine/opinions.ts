import { getBriefing, type OptionDef } from '../content/index.ts';
import { living } from './characters.ts';
import { candor } from './habits.ts';
import { clamp, Rng } from './rng.ts';
import { type OpinionKind, opinionText } from './text.ts';
import type { Character, GameState, Opinion, Pending } from './types.ts';

const MAX_OPINIONS = 2;
const CHANCE: Record<OpinionKind, number> = { undercut: 80, agenda: 60, honest: 45 };

function opinionChance(kind: OpinionKind, state: GameState): number {
  const base = CHANCE[kind];
  if (kind === 'agenda') return base;
  return clamp(base + candor(state), 5, 95);
}

/** What an option is worth to the tribe: expected resource gain plus how clearly it can be done. */
export function optionValue(o: OptionDef): number {
  const gain = Object.values(o.success.resources ?? {}).reduce((s, v) => s + (v ?? 0), 0);
  return gain * 10 + o.clarity - o.difficulty;
}

function bestFirst(options: OptionDef[]): OptionDef[] {
  return [...options].sort((a, b) => optionValue(b) - optionValue(a) || a.id.localeCompare(b.id));
}

/**
 * Attaches 0-2 second opinions to a freshly drawn briefing. Uses its own Rng, seeded from the game
 * seed and the matter's id, so the main stream (and every balance band) is untouched and the same
 * save always yields the same opinions.
 */
export function attachOpinions(
  state: GameState,
  item: Pending,
  presenter: Character | undefined,
): void {
  const b = getBriefing(item.briefingId);
  const options = item.options ?? b.options;
  if (item.candidates || b.appointment) return;
  item.opinions = [];
  if (options.length < 2) return;
  const ranked = bestFirst(options);
  const top = ranked[0] as OptionDef;
  const rng = Rng.fromSeed((state.seed ^ Math.imul(state.nextId, 0x9e3779b1)) | 0);

  const cands: { c: Character; kind: OpinionKind; option: OptionDef }[] = [];
  for (const c of living(state)) {
    if (c.id === presenter?.id) continue;
    if (presenter && c.rivalId === presenter.id) {
      cands.push({ c, kind: 'undercut', option: ranked.find((o) => o.id !== top.id) ?? top });
      continue;
    }
    const tempting = ranked.find((o) => o.tempts.includes(c.motivator));
    if (c.traits.ambition >= 60 && tempting) {
      cands.push({ c, kind: 'agenda', option: tempting });
    } else if (c.traits.honesty >= 50) {
      // The incompetent mean well and still get it wrong.
      const option = c.traits.competence >= 40 ? top : rng.pick(options);
      cands.push({ c, kind: 'honest', option });
    }
  }
  // Shuffle with the private rng, then keep those who choose to speak.
  const order = cands
    .map((x) => ({ x, k: rng.int(0, 1_000_000) }))
    .sort((a, b) => a.k - b.k)
    .map((e) => e.x);
  const out: Opinion[] = [];
  for (const { c, kind, option } of order) {
    if (out.length >= MAX_OPINIONS) break;
    if (!rng.chance(opinionChance(kind, state))) continue;
    out.push({
      advisorId: c.id,
      optionId: option.id,
      kind,
      text: opinionText(state, c, kind, presenter, option, rng),
    });
  }
  item.opinions = out;
}
