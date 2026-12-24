/**
 * The brushes every posed character is painted with, in one place.
 *
 * Heroes, guards, soldiers, the commander, skeletons, rats and crows all build
 * their grids from letter rows coloured through a palette. The primitives they
 * share live here, so a fix to one is a fix to all of them.
 */

import { setPixel, shadeHex, type PixelGrid } from './pixel-grid';

/** One letter per tone. `.` in a stamp is transparent. */
export type Palette = Readonly<Record<string, string>>;

/**
 * The colour a stamp letter with no palette entry is painted in.
 *
 * Loud on purpose: a typo in a stamp shows as a magenta cell on the sheet,
 * and the tests fail on any grid that contains it, so nothing throws at draw
 * time and nothing goes missing silently.
 */
export const MISSING = '#FF00FF';

/** A palette letter's colour, or `MISSING` for a letter the palette lacks. */
export const tone = (pal: Palette, ch: string): string => pal[ch] ?? MISSING;

/** The letters a stamp uses that its palette has no colour for. Empty is the pass. */
export function unknownLetters(rows: readonly string[], pal: Palette): string[] {
  const out = new Set<string>();
  for (const row of rows) for (const ch of row) if (ch !== '.' && !pal[ch]) out.add(ch);
  return [...out];
}

/** No sideways slide: every row of a stamp starts in the same column. */
const NO_SHEAR = (): number => 0;

/**
 * Stamps letter rows into the grid with the top-left at (x, y).
 *
 * `shear` slides each row sideways by `shear(dy)` columns, rounded, so a part
 * can swing from a fixed top without being drawn twice.
 */
export function stamp(
  g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette,
  shear: (dy: number) => number = NO_SHEAR,
): void {
  rows.forEach((row, dy) => {
    const sx = Math.round(shear(dy));
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch !== '.') setPixel(g, x + dx + sx, y + dy, tone(pal, ch));
    }
  });
}

/**
 * A palette with the team trim filled in: `*` is the trim and `#` the trim
 * scaled toward black by `shade`, so a strap or a hem can turn a fold.
 */
export function withTrim(pal: Palette, trim: string, shade: number): Palette {
  return { ...pal, '*': trim, '#': shadeHex(trim, shade) };
}
