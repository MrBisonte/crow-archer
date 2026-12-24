/**
 * The brushes only the garrison's posed art uses: straight shafts and a body
 * laid on the ground, all in whole cells. Stamps and limbs are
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

/**
 * Copies a standing drawing onto the ground, turned a quarter counter-clockwise:
 * the top of the drawing goes to the left and its front (+x) faces up.
 *
 * Rows `top..bottom` of `src` become columns `x0..` of `g`; column `back` of
 * `src` lands on row `floor`. This is how a body that fell on its back is
 * drawn from the same parts it stood in.
 */
export function layDown(
  g: PixelGrid, src: PixelGrid, top: number, bottom: number, back: number, x0: number, floor: number,
): void {
  for (let y = top; y <= bottom; y++) {
    const row = src[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (c) setPixel(g, x0 + (y - top), floor - (x - back), c);
    }
  }
}
