/**
 * The brushes the garrison's posed art is painted with: letter stamps, shaded
 * limbs and straight shafts, all in whole cells.
 *
 * The archer's module has its own private copies of the first two. These are
 * their equivalents for the soldiers and the commander, kept apart because
 * `src/render/heroes/archer.ts` is a shared file in this round; when the
 * merger folds them, this is the module both can import.
 */

import { setPixel, pixelRect, type PixelGrid } from './pixel-grid';

/** One letter per tone. `.` in a stamp is transparent. */
export type Palette = Readonly<Record<string, string>>;

/** A point in grid cells. */
export interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb or a shaft: the lit edge, the body, the shaded edge. */
export interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/** The letters a stamp uses that its palette has no colour for. Empty is the pass. */
export function unknownLetters(rows: readonly string[], pal: Palette): string[] {
  const out = new Set<string>();
  for (const row of rows) for (const ch of row) if (ch !== '.' && !pal[ch]) out.add(ch);
  return [...out];
}

/**
 * Stamps letter rows into the grid with the top-left at (x, y).
 *
 * A letter the palette lacks paints nothing; `unknownLetters` is how a test
 * catches one, so a typo fails the suite rather than throwing in a frame.
 */
export function stamp(g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette): void {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const c = pal[row[dx]!];
      if (c) setPixel(g, x + dx, y + dy, c);
    }
  });
}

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
 * A limb from `from` to `to` bending through `mid`, `w` cells thick.
 *
 * Lit down its left edge and shaded down its right, the way the light falls.
 * Walks row by row on the long axis, so a limb never comes out thinner than
 * `w` however it is angled.
 */
export function limb(g: PixelGrid, from: Cell, mid: Cell, to: Cell, w: number, r: Ramp): void {
  for (const seg of [[from, mid], [mid, to]] as const) {
    for (const c of lineCells(seg[0], seg[1])) {
      const x0 = c.x - Math.floor(w / 2);
      pixelRect(g, x0, c.y, w, 1, r.body);
      setPixel(g, x0, c.y, r.lit);
      if (w > 2) setPixel(g, x0 + w - 1, c.y, r.dark);
    }
  }
}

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
