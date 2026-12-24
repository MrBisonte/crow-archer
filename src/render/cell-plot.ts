/**
 * Square marks plotted straight onto a 2D context, on the cell lattice: the
 * brush every live weapon (the bow, the crossbow, the staff, the spear, the
 * charge) is painted with.
 *
 * A weapon turns to the aim every frame, so it is not baked into a grid; it
 * is plotted with these instead, in the same cells the body's grid uses.
 */

/** A point in canvas pixels, one per cell. */
export interface Pt { readonly x: number; readonly y: number }

/**
 * The narrowest mark that reaches the screen. The canvas only ever scales
 * DOWN, and a fractional factor deletes whole pixel rows, so a mark one cell
 * wide arrives as dashes or as nothing. See `CLAUDE.md`, Sprites.
 */
export const THIN = 2;

/** A square of `w` cells centred on a point, snapped to the cell lattice. Any width. */
export function square(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  const h = Math.floor(w / 2);
  ctx.fillRect(Math.round(x) - h, Math.round(y) - h, w, w);
}

/** A square mark `w` cells wide centred on a point. Throws below `THIN`. */
export function cell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  if (w < THIN) throw new Error(`mark ${w} cells wide; THIN (${THIN}) is the floor, and a narrower cell is an overlay`);
  square(ctx, x, y, w);
}

/**
 * One cell laid over a wider mark already painted under it: a lit edge or a
 * glint. The one place a cell narrower than `THIN` is allowed, because the
 * mark under it still reaches the screen if the overlay does not.
 */
export function overlay(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  square(ctx, x, y, 1);
}

/** The cells a straight run from `a` to `b` steps through. */
export function linePoints(a: Pt, b: Pt): Pt[] {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
  return out;
}

/** A one-cell run laid over a wider mark already painted under it. See `overlay`. */
export function plotOverlay(ctx: CanvasRenderingContext2D, a: Pt, b: Pt): void {
  for (const q of linePoints(a, b)) overlay(ctx, q.x, q.y);
}

/** A straight run of cells `w` wide from `a` to `b`. Throws below `THIN`. */
export function plotLine(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, w: number): void {
  for (const q of linePoints(a, b)) cell(ctx, q.x, q.y, w);
}
