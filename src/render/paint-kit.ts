/**
 * The brushes every posed character is painted with, in one place.
 *
 * Heroes, guards, soldiers, the commander, skeletons, rats and crows all build
 * their grids from letter rows coloured through a palette. The primitives they
 * share live here, so a fix to one is a fix to all of them.
 */

import { setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import { poseKey, type Pose } from './pose';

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

// ── Lines ────────────────────────────────────────────────────────────────────

/** A point in grid cells. */
export interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb or a rod: the lit edge, the body, the shaded edge. */
export interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/** The ramp of three palette letters. */
export function ramp(pal: Palette, lit: string, body: string, dark: string): Ramp {
  return { lit: tone(pal, lit), body: tone(pal, body), dark: tone(pal, dark) };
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

/** The cell `len` cells from `from` along `angle` (radians, 0 is +x, positive turns down). */
export function along(from: Cell, angle: number, len: number): Cell {
  return { x: Math.round(from.x + Math.cos(angle) * len), y: Math.round(from.y + Math.sin(angle) * len) };
}

/**
 * A straight rod from `a` to `b`: the tones of `across` laid side by side
 * across the line, the first of them `before` cells to its upper left.
 *
 * Across is left to right on a run of 45 degrees or steeper and top to bottom
 * on a flatter one, so a rod turned through any angle keeps its first tone,
 * the lit one, toward the light. It walks the long axis, so it is as many
 * cells thick as it has tones at every angle. Two tones is the least a rod
 * that stands alone may have: the canvas deletes a one-cell line on the way to
 * the screen (`CLAUDE.md`, Sprites).
 */
export function rod(g: PixelGrid, a: Cell, b: Cell, across: readonly string[], before: number): void {
  const steep = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
  for (const { x, y } of lineCells(a, b)) {
    across.forEach((colour, i) => {
      const off = i - before;
      setPixel(g, steep ? x + off : x, steep ? y : y + off, colour);
    });
  }
}

/** A rod `w` cells thick centred on its line: the ramp's lit edge, its body, and past two cells its shaded edge. */
export function segment(g: PixelGrid, a: Cell, b: Cell, w: number, r: Ramp): void {
  const across = Array.from({ length: w }, (_, i) => (i === 0 ? r.lit : i === w - 1 && w > 2 ? r.dark : r.body));
  rod(g, a, b, across, Math.floor(w / 2));
}

/** A limb from `from` to `to` bending through `mid`: two segments, one ramp. */
export function limb(g: PixelGrid, from: Cell, mid: Cell, to: Cell, w: number, r: Ramp): void {
  segment(g, from, mid, w, r);
  segment(g, mid, to, w, r);
}

/**
 * A grid's filled cells turned a quarter counter-clockwise about `pivot`,
 * into `into`, offset by `at`: the top of the drawing goes to the left and
 * its front (+x) faces up. This is how a body that fell on its back is drawn
 * from the same parts it stood in. Pass a slice of rows to lay down part of it.
 */
export function layDown(from: PixelGrid, into: PixelGrid, pivot: Cell, at: Cell): void {
  for (const [y, row] of from.entries())
    for (const [x, c] of row.entries()) {
      if (!c) continue;
      // (x, y) relative to the pivot turns to (dy, -dx): the head, above the
      // pivot, ends up to its left.
      setPixel(into, at.x + (y - pivot.y), at.y - (x - pivot.x), c);
    }
}

// ── Caches ───────────────────────────────────────────────────────────────────

/**
 * A builder wrapped in a module-level cache keyed by everything that varies.
 *
 * `stamps.get` returns a cached canvas without calling its painter, so a grid
 * built per frame is built and thrown away every frame. See `CLAUDE.md`.
 */
export function memoBy<A extends unknown[], V>(
  keyOf: (...args: A) => string, build: (...args: A) => V,
): (...args: A) => V {
  const cache = new Map<string, V>();
  return (...args) => {
    const key = keyOf(...args);
    let v = cache.get(key);
    if (v === undefined) {
      v = build(...args);
      cache.set(key, v);
    }
    return v;
  };
}

/** `memoBy` for a foe's builder, keyed by the kind and the pose. */
export function memoFoe<K extends string, V>(build: (pose: Pose, kind: K) => V): (pose: Pose, kind: K) => V {
  return memoBy((pose: Pose, kind: K) => `${kind}|${poseKey(pose)}`, build);
}
