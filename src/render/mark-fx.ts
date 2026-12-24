/**
 * The ranger's mark on a body: everybody's hits on it count for more while it
 * lasts. Until now nothing drew it, in either runtime, so a mark cost the
 * ranger a full meter and told the fight nothing.
 *
 * Painted the way `hit-fx.ts` paints a flare: the look is a function of the
 * cell, rasterised once per frame into a stamp through `stamps`, hard-edged, no
 * glow. It does not turn, so there is no heading to snap.
 */

import { type CellShape, fillRuns, rasteriseSolid, stamps } from './stamps';

/** Still frames of the pulse. */
export const FRAMES = 2;

/** How fast the pulse flips between its frames, per second. */
const PULSE_HZ = 3;

/** The stamp's side, in cells. */
export const SIDE = 40;

/** World px per stamp cell, the grain of a blast and a flare. */
const CHUNK = 2;

/** How far above the origin the mark is centred, in world px: the middle of a hero, whose origin is by the feet. */
export const MARK_RISE = 12;

const FILL = '#FF3B30';
const EDGE = '#6A120C';

/**
 * Four corner brackets around the body, two cells thick, closing in one cell
 * on the second frame. The box is wider and taller than the tallest hero, so
 * the brackets frame the body from over the hat to under the feet.
 */
function brackets(frame: number): CellShape {
  const w = 8 - frame;
  const h = 14 - frame;
  const arm = 4;
  return (u, v) => {
    const ax = Math.abs(u);
    const ay = Math.abs(v);
    const inBox = ax < w + 1 && ay < h + 1;
    if (!inBox) return null;
    const onSide = ax >= w - 1 && ay >= h - arm;
    const onTop = ay >= h - 1 && ax >= w - arm;
    if (!onSide && !onTop) return null;
    // The outer cell of each arm is the dark edge, so the mark reads on any ground.
    return ax >= w || ay >= h ? EDGE : FILL;
  };
}

/** One frame of the mark, by column and row, `null` where empty. Pure, for tests. */
export function markCells(frame: number): (x: number, y: number) => string | null {
  return rasteriseSolid(SIDE, 0, brackets(frame));
}

function markStamp(frame: number): HTMLCanvasElement {
  return stamps.get(`mark|${frame}`, SIDE, SIDE, (g, w, h) => fillRuns(g, w, h, markCells(frame)));
}

/**
 * Draws the mark round a body whose origin is at (`x`, `y`), in the frame the
 * body is drawn in. One `drawImage` once baked.
 */
export function paintMark(ctx: CanvasRenderingContext2D, x: number, y: number, loopT: number): void {
  const frame = Math.floor(loopT * PULSE_HZ) % FRAMES;
  const img = markStamp(frame);
  const size = SIDE * CHUNK;
  const smoothing = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, Math.round(x - size / 2), Math.round(y - MARK_RISE - size / 2), size, size);
  ctx.imageSmoothingEnabled = smoothing;
}
