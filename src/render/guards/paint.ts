/**
 * The drawing primitives only the guards use: rods, shaded balls, and a
 * quarter turn for a body that has fallen. Stamps, limbs and ramps are
 * `../paint-kit.ts`'s.
 *
 * Everything is in grid cells, lit from the upper left. A palette is a map
 * from one letter to one `#rrggbb` colour; a part is drawn once in letters and
 * coloured per kind.
 */

import { setPixel, type PixelGrid } from '../pixel-grid';
import { segment, type Cell } from '../paint-kit';

/**
 * A shaft two cells thick: a spear, a lance, a staff. One cell would be
 * deleted by the canvas scaling down, so the floor is two, lit and dark.
 */
export function rod(g: PixelGrid, a: Cell, b: Cell, lit: string, dark: string): void {
  segment(g, a, b, 2, { lit, body: dark, dark });
}

/**
 * A filled ellipse in four tones, lit from the upper left: `hi` on the cap of
 * the light, `body` across the middle, `mid` and `dark` turning away from it.
 */
export function ball(
  g: PixelGrid, cx: number, cy: number, rx: number, ry: number,
  hi: string, body: string, mid: string, dark: string,
): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;
      const light = -(dx + dy) * 0.7071;
      setPixel(g, x, y, light > 0.5 ? hi : light > -0.15 ? body : light > -0.6 ? mid : dark);
    }
}

/** A grid's filled cells turned a quarter counter-clockwise about `pivot`, into `into`, offset by `at`. */
export function layDown(from: PixelGrid, into: PixelGrid, pivot: Cell, at: Cell): void {
  for (const [y, row] of from.entries())
    for (const [x, c] of row.entries()) {
      if (!c) continue;
      // (x, y) relative to the pivot turns to (dy, -dx): the head, above the
      // pivot, ends up to its left.
      setPixel(into, at.x + (y - pivot.y), at.y - (x - pivot.x), c);
    }
}
