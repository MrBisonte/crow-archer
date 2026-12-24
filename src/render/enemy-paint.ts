/**
 * The brushes the garrison's posed art is painted with: shaded limbs and
 * straight shafts, all in whole cells. Letter stamps are `./paint-kit.ts`'s.
 */

import { setPixel, type PixelGrid } from './pixel-grid';

/** A point in grid cells. */
export interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb or a shaft: the lit edge, the body, the shaded edge. */
export interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/** Cells along a straight line from `a` to `b`, inclusive, one per step of the long axis. */
export function lineCells(a: Cell, b: Cell): Cell[] {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
  const out: Cell[] = [];
  for (let i = 0; i <= n; i++) {
    out.push({ x: Math.round(a.x + ((b.x - a.x) * i) / n), y: Math.round(a.y + ((b.y - a.y) * i) / n) });
  }
  return out;
}

/**
 * A limb from `from` to `to` bending through `mid`, `w` cells thick: the
 * guards' limb. A steep segment is laid across in a row and a flat one down in
 * a column, so a limb never comes out thinner than `w` however it is angled.
 */
export { limb } from './guards/paint';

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

/** A point `len` cells from `from` along `angle` (radians, 0 = +x, negative = up). */
export function along(from: Cell, angle: number, len: number): Cell {
  return { x: Math.round(from.x + Math.cos(angle) * len), y: Math.round(from.y + Math.sin(angle) * len) };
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
