import { describe, expect, it } from 'vitest';
import { brokenCell, filledCells } from './cells-testing';
import { AIM_STEPS, FRAMES, SIDE, aimStep, flareCells, type HitFxKind } from './hit-fx';

const KINDS: readonly HitFxKind[] = ['steel', 'fire', 'block'];

/** Every filled cell of one frame, as [x, y]. */
function filled(kind: HitFxKind, step: number, frame: number): [number, number][] {
  return filledCells(flareCells(kind, step, frame), SIDE);
}

describe('the hit flare', () => {
  it('snaps a blow to one of eight directions, and a block to one', () => {
    expect([0, 0.3, Math.PI / 2, Math.PI, -Math.PI / 2].map((a) => aimStep('steel', a))).toEqual([0, 0, 2, 4, 6]);
    expect(aimStep('block', 2)).toBe(0);
  });

  // a-hairline-mark-is-deleted-not-thinned: the canvas scales down to 0.69, and
  // a one-cell mark loses whole rows on the way to the screen.
  it('paints no mark one cell wide, and nothing on the edge of its stamp', () => {
    for (const kind of KINDS) {
      for (let step = 0; step < AIM_STEPS; step++) {
        for (let frame = 0; frame < FRAMES; frame++) {
          expect(brokenCell(filled(kind, step, frame), SIDE), `${kind} step ${step} frame ${frame}`).toBeNull();
        }
      }
    }
  });

  it.each([
    { kind: 'steel', step: 0, axis: 0, sign: 1, way: 'east' },
    { kind: 'fire', step: 4, axis: 0, sign: -1, way: 'west' },
    { kind: 'block', step: 0, axis: 1, sign: -1, way: 'up' },
  ] as const)('points $way for $kind on step $step', ({ kind, step, axis, sign }) => {
    const centre = SIDE / 2;
    const ahead = filled(kind, step, 2).filter((c) => (c[axis] + 0.5 - centre) * sign > 2).length;
    const behind = filled(kind, step, 2).filter((c) => (c[axis] + 0.5 - centre) * sign < -2).length;
    expect(ahead).toBeGreaterThan(behind * 3);
  });
});
