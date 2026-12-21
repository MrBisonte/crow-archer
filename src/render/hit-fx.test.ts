import { describe, expect, it } from 'vitest';
import { AIM_STEPS, FRAMES, SIDE, aimStep, flareCells, type HitFxKind } from './hit-fx';

const KINDS: readonly HitFxKind[] = ['steel', 'fire', 'block'];

/** Every filled cell of one frame, as [x, y]. */
function filled(kind: HitFxKind, step: number, frame: number): [number, number][] {
  const cell = flareCells(kind, step, frame);
  const out: [number, number][] = [];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) if (cell(x, y) !== null) out.push([x, y]);
  return out;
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
          const on = new Set(filled(kind, step, frame).map(([x, y]) => y * SIDE + x));
          const has = (x: number, y: number): boolean => on.has(y * SIDE + x);
          const block = (x: number, y: number): boolean => has(x, y) && has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1);
          for (const i of on) {
            const x = i % SIDE, y = Math.floor(i / SIDE);
            const where = `${kind} step ${step} frame ${frame} cell ${x},${y}`;
            expect(block(x, y) || block(x - 1, y) || block(x, y - 1) || block(x - 1, y - 1), where).toBe(true);
            expect(x > 0 && y > 0 && x < SIDE - 1 && y < SIDE - 1, where).toBe(true);
          }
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
