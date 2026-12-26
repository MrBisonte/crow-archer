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

/** Points round a circle at (`cx`, `cy`), or along the part of it from `from` to `to` (radians), a cell and a half apart. */
export function arcPoints(cx: number, cy: number, r: number, from = 0, to = Math.PI * 2): Pt[] {
  const n = Math.max(1, Math.ceil((Math.abs(to - from) * r) / 1.5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
}

/** Keeps `on` points of every `on + off`: a run turned into dashes, moved `crawl` points along it. */
export function dashed(at: readonly Pt[], on: number, off: number, crawl = 0): Pt[] {
  const every = on + off, shift = (((-Math.floor(crawl)) % every) + every) % every;
  return at.filter((_, i) => (i + shift) % every < on);
}

/**
 * Many square marks `w` cells wide in one fill. Where two overlap, a
 * see-through colour is laid down once and not twice, which separate marks
 * would not do. Throws below `THIN`.
 */
export function blocks(ctx: CanvasRenderingContext2D, at: readonly Pt[], w: number, colour: string): void {
  if (w < THIN) throw new Error(`mark ${w} cells wide; THIN (${THIN}) is the floor`);
  const h = Math.floor(w / 2);
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (const p of at) ctx.rect(Math.round(p.x) - h, Math.round(p.y) - h, w, w);
  ctx.fill();
}

/** A one-cell run laid over a wider mark already painted under it. See `overlay`. */
export function plotOverlay(ctx: CanvasRenderingContext2D, a: Pt, b: Pt): void {
  for (const q of linePoints(a, b)) overlay(ctx, q.x, q.y);
}

/** A straight run of cells `w` wide from `a` to `b`. Throws below `THIN`. */
export function plotLine(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, w: number): void {
  for (const q of linePoints(a, b)) cell(ctx, q.x, q.y, w);
}

// ── Limbs and hands ──────────────────────────────────────────────────────────

/** The three tones of a limb, its upper edge to its lower. */
export interface LimbTones { readonly lit: string; readonly body: string; readonly dark: string }

/** The lit edge one row above the limb's line: where the archer and the ranger light a sleeve. */
export const LIT_ABOVE: Pt = { x: 0, y: -1 };

/**
 * A limb `w` cells thick from `a` to `b` with its upper edge lit, the way the
 * body's limbs are: the shade one row below the line, the body on it, then a
 * one-cell lit run offset by `litAt`. Every tone goes through `wash`.
 */
export function plotLitLimb(
  ctx: CanvasRenderingContext2D, a: Pt, b: Pt, w: number, tones: LimbTones, litAt: Pt, wash: (c: string) => string,
): void {
  ctx.fillStyle = wash(tones.dark);
  plotLine(ctx, { x: a.x, y: a.y + 1 }, { x: b.x, y: b.y + 1 }, w);
  ctx.fillStyle = wash(tones.body);
  plotLine(ctx, a, b, w);
  ctx.fillStyle = wash(tones.lit);
  plotOverlay(ctx, { x: a.x + litAt.x, y: a.y + litAt.y }, { x: b.x + litAt.x, y: b.y + litAt.y });
}

/** A fist three cells across in `skin`, its lower row in `shade`. */
export function plotHand(ctx: CanvasRenderingContext2D, at: Pt, skin: string, shade: string): void {
  ctx.fillStyle = skin;
  cell(ctx, at.x, at.y, 3);
  ctx.fillStyle = shade;
  ctx.fillRect(Math.round(at.x) - 1, Math.round(at.y) + 1, 3, 1);
}
