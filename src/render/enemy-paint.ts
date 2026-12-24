/**
 * The brush only the garrison's posed art uses: a straight shaft, in whole
 * cells. Stamps, limbs and the quarter turn for a fallen body are
 * `./paint-kit.ts`'s.
 */

import { setPixel, type PixelGrid } from './pixel-grid';
import { lineCells, type Cell } from './paint-kit';

/**
 * A straight shaft two cells thick: a spear, a bow stave, a banner pole.
 *
 * Two cells because one would be a hairline the canvas deletes on the way to
 * the screen (`CLAUDE.md`, Sprites). The lit cell goes on the side toward the
 * upper left, so a shaft turned through any angle keeps the light on it.
 */
export function shaft(g: PixelGrid, a: Cell, b: Cell, lit: string, dark: string): void {
  const steep = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
  for (const c of lineCells(a, b)) {
    if (steep) {
      setPixel(g, c.x, c.y, lit);
      setPixel(g, c.x + 1, c.y, dark);
    } else {
      setPixel(g, c.x, c.y, lit);
      setPixel(g, c.x, c.y + 1, dark);
    }
  }
}

