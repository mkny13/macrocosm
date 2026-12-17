import { describe, expect, it } from 'vitest';
import { stageOf } from '../../src/ui/layout/stage.ts';

describe('stageOf', () => {
  it('maps tribal to fire and chiefdom to hall', () => {
    expect(stageOf('tribal')).toBe('fire');
    expect(stageOf('chiefdom')).toBe('hall');
  });
});
