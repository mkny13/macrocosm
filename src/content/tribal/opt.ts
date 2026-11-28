import type { BriefingInput } from '../schema.ts';

// ---- Life on the move (issue #5): herds, water, fords, passes, fire, sickness, what to carry. ----
type Eff = NonNullable<BriefingInput['options'][number]['success']>;
export const opt = (
  id: string,
  label: string,
  clarity: number,
  difficulty: number,
  delegates: ('elder' | 'warleader' | 'huntmaster' | 'speaker')[],
  tempts: (
    | 'duty'
    | 'kin'
    | 'faith'
    | 'craft'
    | 'recognition'
    | 'glory'
    | 'wealth'
    | 'power'
    | 'tradition'
  )[],
  effects: { s: Eff; p: Eff; f: Eff; d?: Eff },
  done: string,
): BriefingInput['options'][number] => ({
  id,
  label,
  clarity,
  difficulty,
  delegates,
  tempts,
  success: effects.s,
  partial: effects.p,
  failure: effects.f,
  ...(effects.d ? { divert: effects.d } : {}),
  done,
});
