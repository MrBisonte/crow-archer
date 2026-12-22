import { describe, expect, it } from 'vitest';
import { filledCells, brokenCell } from './cells-testing';
import { AIM_STEPS, FRAMES, SIDE, aimStep, shockCells, type ShockLook } from './shock-round';

const LOOKS: readonly ShockLook[] = ['dart', 'zigzag'];

describe('the shock round', () => {
  it('snaps a heading to one of sixteen', () => {
    expect([0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.1].map(aimStep)).toEqual([0, 4, 8, 12, 0]);
  });

  it('paints every frame, with no mark one cell wide and nothing on the stamp edge', () => {
    for (const look of LOOKS) {
      for (const team of [0, 1] as const) {
        for (let step = 0; step < AIM_STEPS; step++) {
          for (let frame = 0; frame < FRAMES; frame++) {
            const cells = filledCells(shockCells(look, team, step, frame), SIDE);
            const where = `${look} team ${team} step ${step} frame ${frame}`;
            expect(cells.length, where).toBeGreaterThan(8);
            expect(brokenCell(cells, SIDE), where).toBeNull();
          }
        }
      }
    }
  });

  it.each(LOOKS)('puts the white head of %s ahead of the round, along its heading', (look) => {
    for (const [step, axis, sign] of [[0, 0, 1], [4, 1, 1], [8, 0, -1]] as const) {
      const cell = shockCells(look, 0, step, 0);
      const head = filledCells(cell, SIDE).filter(([x, y]) => cell(x, y) === '#FFFFFF');
      expect(head.length).toBeGreaterThan(0);
      for (const c of head) expect((c[axis] + 0.5 - SIDE / 2) * sign).toBeGreaterThan(0);
    }
  });

  it('draws the body in the firing side\'s colour', () => {
    const colours = (team: 0 | 1) => new Set(filledCells(shockCells('dart', team, 0, 0), SIDE).map(([x, y]) => shockCells('dart', team, 0, 0)(x, y)));
    expect(colours(0)).not.toEqual(colours(1));
  });
});
