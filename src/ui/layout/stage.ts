import type { Era } from '../../engine/index.ts';

/** The layout presets grow with the polity (D-046): fire -> hall -> court -> desk. */
export type Stage = 'fire' | 'hall' | 'court' | 'desk';

const STAGE_OF_ERA: Record<Era, Stage> = {
  tribal: 'fire',
  chiefdom: 'fire',
};

/** Pure UI function of `state.era`; the stage is never stored in GameState. */
export function stageOf(era: Era): Stage {
  return STAGE_OF_ERA[era];
}
