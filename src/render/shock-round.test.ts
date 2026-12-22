import { describe, expect, it } from 'vitest';
import { filledCells, brokenCell } from './cells-testing';
import { AIM_STEPS, FRAMES, SIDE, aimStep, shockCells } from './shock-round';

describe('the shock round', () => {
  it('snaps a heading to one of sixteen', () => {
    expect([0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.1].map(aimStep)).toEqual([0, 4, 8, 12, 0]);
  });

  it('paints every frame, with no mark one cell wide and nothing on the stamp edge', () => {
    for (const team of [0, 1] as const) {
      for (let step = 0; step < AIM_STEPS; step++) {
        for (let frame = 0; frame < FRAMES; frame++) {
          const cells = filledCells(shockCells(team, step, frame), SIDE);
          const where = `team ${team} step ${step} frame ${frame}`;
          expect(cells.length, where).toBeGreaterThan(8);
          expect(brokenCell(cells, SIDE), where).toBeNull();
        }
      }
    }
  });

  it('puts the white head ahead of the round, along its heading', () => {
    for (const [step, axis, sign] of [[0, 0, 1], [4, 1, 1], [8, 0, -1]] as const) {
      const cell = shockCells(0, step, 0);
      const head = filledCells(cell, SIDE).filter(([x, y]) => cell(x, y) === '#FFFFFF');
      expect(head.length).toBeGreaterThan(0);
      for (const c of head) expect((c[axis] + 0.5 - SIDE / 2) * sign).toBeGreaterThan(0);
    }
  });

  it('draws the body in the firing side\'s colour', () => {
    const colours = (team: 0 | 1) => new Set(filledCells(shockCells(team, 0, 0), SIDE).map(([x, y]) => shockCells(team, 0, 0)(x, y)));
    expect(colours(0)).not.toEqual(colours(1));
  });
});
