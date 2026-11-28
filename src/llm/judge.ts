// The season's free-form orders, judged by a language model and applied by the engine within
// hard caps (the `judged` action, D-041 amendment). The judge sees the truth: each advisor's
// real skill, honesty and aims, their objection if they had one, and a roll of fortune from
// the page so that outcomes do not lean on the model's taste for happy endings.

import {
  type Character,
  type GameState,
  getMotivator,
  JUDGED_CAP,
  type JudgedAction,
  type JudgedEffects,
  OFFICE_TITLE,
  type Outcome,
} from '../engine/index.ts';
import type { FreeOrder } from './audience.ts';
import { voiceOf } from './persona.ts';

export interface JudgeInput {
  order: FreeOrder;
  fortune: number;
}

const OUTCOMES: Outcome[] = ['success', 'partial', 'failure'];

function advisorLine(state: GameState, c: Character): string {
  const t = c.traits;
  const m = getMotivator(c.motivator);
  return `${c.name}, ${OFFICE_TITLE[c.office]}: skill ${t.competence}/100, loyalty ${t.loyalty}/100, honesty ${t.honesty}/100, ambition ${t.ambition}/100, driven by ${m.name}${c.plotting > 0 ? ', secretly plotting against the chief' : ''}${c.burnout ? ', exhausted' : c.fatigue > 50 ? ', tired' : ''}. Voice: ${voiceOf(state, c)}`;
}

export function buildJudgePrompt(state: GameState, items: JudgeInput[]): string {
  const r = state.resources;
  const lines = items.map(({ order, fortune }) => {
    const c = state.characters.find((x) => x.id === order.advisorId);
    return `- order_id "${order.id}"
  Given to: ${c ? advisorLine(state, c) : 'someone now gone'}
  ${order.optionLabel ? `On a matter, the chief chose the course "${order.optionLabel}". The game resolves that course itself; judge ONLY what the chief's extra words add to it or change about it, not the course's own results.\n  ` : ''}The chief's words: "${order.instructions}"${order.objection ? `\n  The advisor objected: "${order.objection}". The chief insisted.` : ''}
  Fortune roll: ${fortune} of 100 (low is bad luck, high is good luck).`;
  });
  const caps = JUDGED_CAP;
  return `You are the hidden judge of a strategy game set about 12,000 years ago among Levantine foragers (no metal, no farming, no writing, no horses). The chief gave orders in their own words this season. Decide what really happened with each, fairly and without favor, then write what the advisor reports.

THE BAND NOW (true numbers)
Food ${r.food}, people ${r.population}, fighters ${r.warriors}, cohesion ${r.cohesion}/100, knowledge ${r.knowledge}. The rival band's strength is ${state.rivalStrength}.

ORDERS
${lines.join('\n')}

HOW TO JUDGE
- Ask whether the order is possible at all in this world and season. Impossible or absurd orders fail, and may cost something (food, cohesion, the advisor's goodwill).
- Skill and the fortune roll decide most of it. A skilled advisor with a fair roll usually succeeds; a clumsy one with a bad roll usually fails. A disloyal or plotting advisor may do the work badly on purpose or bend it to their own ends.
- An objection matters. If the advisor's warning was sound, the order is more likely to go wrong, and if it does they feel proven right. If the warning was only self-serving, it may succeed anyway, and they lose face.
- Nothing comes from nothing. Rationing, waiting or care cannot add food; only hunting, gathering, trade or luck can. Count costs before gains.
- Effects are small and concrete. Most orders move one or two numbers. Never more than: food ${caps.food}, people ${caps.population}, fighters ${caps.warriors}, cohesion ${caps.cohesion}, knowledge ${caps.knowledge}, rival ${caps.rivalStrength}, and the advisor's loyalty, favor and power ${caps.delegate} each, up or down. Costs are real: hunting parties eat, raids bleed, demands sour moods.
- The report is what the advisor tells the chief, in the advisor's own voice, one to three sentences, starting with their name and a colon. An honest advisor reports the truth. A dishonest one inflates success or hides failure, and then reported_effects differ from true_effects. Truthful reports have reported_effects equal to the resource part of true_effects.

Reply with only a JSON array, one object per order, in this shape:
[{"order_id": "...", "outcome": "success" | "partial" | "failure", "true_effects": {"food": 0, "population": 0, "warriors": 0, "cohesion": 0, "knowledge": 0, "rival": 0, "loyalty": 0, "favor": 0, "power": 0}, "reported_effects": {"food": 0, "population": 0, "warriors": 0, "cohesion": 0, "knowledge": 0}, "report": "Name: ..."}]
Leave out any number that does not change.`;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0);

function effects(raw: unknown, withDelegate: boolean): JudgedEffects {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const fx: JudgedEffects = {
    resources: {
      food: num(o.food),
      population: num(o.population),
      warriors: num(o.warriors),
      cohesion: num(o.cohesion),
      knowledge: num(o.knowledge),
    },
  };
  if (withDelegate) {
    fx.rivalStrength = num(o.rival);
    fx.delegate = { loyalty: num(o.loyalty), favor: num(o.favor), power: num(o.power) };
  }
  return fx;
}

/** Turns the judge's answer into engine actions. Anything malformed is dropped. */
export function parseJudgement(raw: unknown, orders: FreeOrder[]): JudgedAction[] {
  if (!Array.isArray(raw)) return [];
  const out: JudgedAction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const j = item as Record<string, unknown>;
    const order = orders.find((o) => o.id === j.order_id);
    if (!order) continue;
    const outcome = OUTCOMES.includes(j.outcome as Outcome) ? (j.outcome as Outcome) : 'failure';
    const report = typeof j.report === 'string' ? j.report.trim() : '';
    if (!report) continue;
    out.push({
      type: 'judged',
      characterId: order.advisorId,
      order: order.instructions,
      outcome,
      trueEffects: effects(j.true_effects, true),
      reportedEffects: effects(j.reported_effects, false),
      report,
    });
  }
  return out;
}
