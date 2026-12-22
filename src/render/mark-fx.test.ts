import { describe, expect, it } from 'vitest';
import { filledCells, brokenCell } from './cells-testing';
import { FRAMES, SIDE, markCells, type MarkLook } from './mark-fx';

const LOOKS: readonly MarkLook[] = ['brackets', 'chevron'];
const CENTRE = SIDE / 2;

describe('the ranger mark', () => {
  it('paints every frame, with no mark one cell wide and nothing on the stamp edge', () => {
    for (const look of LOOKS) {
      for (let frame = 0; frame < FRAMES; frame++) {
        const cells = filledCells(markCells(look, frame), SIDE);
        expect(cells.length, `${look} frame ${frame}`).toBeGreaterThan(8);
        expect(brokenCell(cells, SIDE), `${look} frame ${frame}`).toBeNull();
      }
    }
  });

  // PLAYER_RADIUS is 8 world px, 4 cells. Nothing of the mark may sit on the body.
  it.each(LOOKS)('keeps %s off the body it marks', (look) => {
    for (let frame = 0; frame < FRAMES; frame++) {
      for (const [x, y] of filledCells(markCells(look, frame), SIDE)) {
        expect(Math.hypot(x + 0.5 - CENTRE, y + 0.5 - CENTRE)).toBeGreaterThan(5);
      }
    }
  });

  it('puts the chevron above the head and its health bar', () => {
    // The health bar's top is 16 world px above the body's centre: 8 cells.
    for (let frame = 0; frame < FRAMES; frame++) {
      for (const [, y] of filledCells(markCells('chevron', frame), SIDE)) expect(y + 1 - CENTRE).toBeLessThan(-8);
    }
  });

  it('puts the brackets on all four corners', () => {
    const cells = filledCells(markCells('brackets', 0), SIDE);
    const quadrants = new Set(cells.map(([x, y]) => `${x < CENTRE ? 'w' : 'e'}${y < CENTRE ? 'n' : 's'}`));
    expect([...quadrants].sort()).toEqual(['en', 'es', 'wn', 'ws']);
  });
});
