/**
 * The drawing primitives the guards are built from: letter stamps, shaded
 * limbs and rods, and a quarter turn for a body that has fallen.
 *
 * Everything is in grid cells, lit from the upper left. A palette is a map
 * from one letter to one `#rrggbb` colour; a part is drawn once in letters and
 * coloured per look.
 *
 * The archer's module has its own private `stamp` and `limb`. These are a
 * second copy, kept local because `heroes/archer.ts` is not this module's to
 * change; a shared home for both is the obvious extraction.
 */

import { setPixel, pixelRect, type PixelGrid } from '../pixel-grid';

/** One letter per tone. `.` is transparent in a stamp. */
export type Palette = Readonly<Record<string, string>>;

/** A point in grid cells. */
export interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb or a rod: the lit edge, the body, the shaded edge. */
export interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/**
 * What a stamp paints for a letter its palette lacks. Loud on purpose, and
 * never a colour any palette uses: the test suite fails any grid holding it.
 */
export const MISSING = '#FF00FF';

/** Stamps letter rows into the grid with its top-left at (x, y). */
export function stamp(g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette): void {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx];
      if (ch === undefined || ch === '.') continue;
      setPixel(g, x + dx, y + dy, pal[ch] ?? MISSING);
    }
  });
}

/** The ramp of three palette letters. */
export function ramp(pal: Palette, lit: string, body: string, dark: string): Ramp {
  return { lit: pal[lit] ?? MISSING, body: pal[body] ?? MISSING, dark: pal[dark] ?? MISSING };
}

/** A palette letter's colour. */
export const tone = (pal: Palette, ch: string): string => pal[ch] ?? MISSING;

/**
 * A segment `w` cells thick, lit down its left edge and shaded down its right.
 * Walks the long axis, so it never comes out thinner than `w` at any angle.
 */
export function segment(g: PixelGrid, a: Cell, b: Cell, w: number, r: Ramp): void {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
  const steep = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / n);
    const y = Math.round(a.y + ((b.y - a.y) * i) / n);
    if (steep) {
      const x0 = x - Math.floor(w / 2);
      pixelRect(g, x0, y, w, 1, r.body);
      setPixel(g, x0, y, r.lit);
      if (w > 2) setPixel(g, x0 + w - 1, y, r.dark);
    } else {
      const y0 = y - Math.floor(w / 2);
      pixelRect(g, x, y0, 1, w, r.body);
      setPixel(g, x, y0, r.lit);
      if (w > 2) setPixel(g, x, y0 + w - 1, r.dark);
    }
  }
}

/** A limb from `from` to `to` bending through `mid`. */
export function limb(g: PixelGrid, from: Cell, mid: Cell, to: Cell, w: number, r: Ramp): void {
  segment(g, from, mid, w, r);
  segment(g, mid, to, w, r);
}

/**
 * A shaft two cells thick: a spear, a lance, a staff. One cell would be
 * deleted by the canvas scaling down, so the floor is two, lit and dark.
 */
export function rod(g: PixelGrid, a: Cell, b: Cell, lit: string, dark: string): void {
  segment(g, a, b, 2, { lit, body: dark, dark });
}

/** A rectangle with its top row and left column lit and its right column shaded. */
export function slab(g: PixelGrid, x: number, y: number, w: number, h: number, r: Ramp): void {
  pixelRect(g, x, y, w, h, r.body);
  pixelRect(g, x, y, w, 1, r.lit);
  pixelRect(g, x, y, 1, h, r.lit);
  pixelRect(g, x + w - 1, y + 1, 1, h - 1, r.dark);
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

/** A `#rrggbb` colour scaled toward black. */
export function shadeHex(hex: string, k: number): string {
  let out = '#';
  for (let i = 1; i < 7; i += 2) {
    out += Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0');
  }
  return out.toUpperCase();
}
