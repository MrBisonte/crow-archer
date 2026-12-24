import { describe, expect, it } from 'vitest';

import { paintedBox } from './body-box';
import { heroBox } from './characters';
import { FRAMES, MARK_RISE, SIDE, markCells } from './mark-fx';
import { filledCells } from './cells-testing';

describe('the painted box of a body', () => {
  it('spans the painted cells, measured from the origin row', () => {
    const grid = [
      [null, null, null, null],
      [null, '#111111', null, null],
      [null, '#111111', '#111111', null],
      [null, null, null, null],
    ];
    // Rows 1 and 2, columns 1 and 2, with row 3 on the origin.
    expect(paintedBox(grid, 3)).toEqual({ cy: -1, rx: 1, ry: 1 });
    expect(paintedBox([[null]], 0)).toEqual({ cy: 0, rx: 0, ry: 0 });
  });
});

describe('the ranger mark frames the hero it is on', () => {
  for (const hero of ['archer', 'wizard', 'knight', 'ranger', 'sapper'] as const) {
    it(hero, () => {
      const box = heroBox(hero);
      for (let frame = 0; frame < FRAMES; frame++) {
        const cells = filledCells(markCells(frame), SIDE);
        const ys = cells.map(([, y]) => (y - SIDE / 2) * 2 - MARK_RISE);
        const xs = cells.map(([x]) => (x - SIDE / 2) * 2);
        // Brackets above the hat and under the feet, and outside both sides.
        expect(Math.min(...ys), `top, frame ${frame}`).toBeLessThan(box.cy - box.ry);
        expect(Math.max(...ys) + 2, `bottom, frame ${frame}`).toBeGreaterThan(box.cy + box.ry);
        expect(Math.max(...xs) + 2, `side, frame ${frame}`).toBeGreaterThanOrEqual(box.rx);
      }
    });
  }
});
