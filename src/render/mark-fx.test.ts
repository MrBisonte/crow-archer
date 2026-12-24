import { describe, expect, it } from 'vitest';
import { filledCells, brokenCell } from './cells-testing';
import { FRAMES, SIDE, markCells } from './mark-fx';

const CENTRE = SIDE / 2;

describe('the ranger mark', () => {
  it('paints every frame, with no mark one cell wide and nothing on the stamp edge', () => {
    for (let frame = 0; frame < FRAMES; frame++) {
      const cells = filledCells(markCells(frame), SIDE);
      expect(cells.length, `frame ${frame}`).toBeGreaterThan(8);
      expect(brokenCell(cells, SIDE), `frame ${frame}`).toBeNull();
    }
  });

  // Nothing of the mark may sit on the middle of the body. That it frames the
  // drawn heroes is held in body-box.test.ts.
  it('keeps the brackets off the body it marks', () => {
    for (let frame = 0; frame < FRAMES; frame++) {
      for (const [x, y] of filledCells(markCells(frame), SIDE)) {
        expect(Math.hypot(x + 0.5 - CENTRE, y + 0.5 - CENTRE)).toBeGreaterThan(5);
      }
    }
  });

  it('puts the brackets on all four corners', () => {
    const cells = filledCells(markCells(0), SIDE);
    const quadrants = new Set(cells.map(([x, y]) => `${x < CENTRE ? 'w' : 'e'}${y < CENTRE ? 'n' : 's'}`));
    expect([...quadrants].sort()).toEqual(['en', 'es', 'wn', 'ws']);
  });
});
