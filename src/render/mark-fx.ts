/**
 * The ranger's mark on a body: everybody's hits on it count for more while it
 * lasts. Until now nothing drew it, in either runtime, so a mark cost the
 * ranger a full meter and told the fight nothing.
 *
 * Painted the way `hit-fx.ts` paints a flare: each look is a function of the
 * cell, rasterised once per frame into a stamp through `stamps`, hard-edged, no
 * glow. It does not turn, so there is no heading to snap.
 *
 * Two looks are kept while Alex picks one on screen; the loser is deleted with
 * its switch.
 */

import { type CellShape, fillRuns, rasteriseSolid, stamps } from './stamps';

/** The two candidate looks. */
export type MarkLook = 'brackets' | 'chevron';

/** Which look is drawn. Temporary, until the pick. */
let current: MarkLook = 'brackets';

/** Sets the look every mark is drawn in. Temporary, until the pick. */
export function setMarkLook(look: MarkLook): void {
  current = look;
}

/** Still frames of the pulse. */
export const FRAMES = 2;

/** How fast the pulse flips between its frames, per second. */
const PULSE_HZ = 3;

/** The stamp's side, in cells, centred on the body. */
export const SIDE = 40;

/** World px per stamp cell, the grain of a blast and a flare. */
const CHUNK = 2;

const FILL = '#FF3B30';
const EDGE = '#6A120C';

/**
 * Four corner brackets around the body, two cells thick, closing in one cell
 * on the second frame. The box is wider than the body and taller, so the
 * brackets sit clear of the sprite and of the health bar above it.
 */
function brackets(frame: number): CellShape {
  const w = 7 - frame;
  const h = 9 - frame;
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

/**
 * A downward chevron above the head, pointing at the body, bobbing one cell
 * between frames. It sits above the health bar.
 */
function chevron(frame: number): CellShape {
  const tipY = -13 - frame;
  return (u, v) => {
    const dy = tipY - v;
    if (dy < 0 || dy > 5) return null;
    const ax = Math.abs(u);
    // Two arms rising from the tip, each a band two cells thick.
    const along = Math.abs(ax - dy);
    if (along >= 1.6) return null;
    return along < 0.6 && dy > 0.5 ? FILL : dy < 1 ? FILL : EDGE;
  };
}

const LOOKS: Readonly<Record<MarkLook, (frame: number) => CellShape>> = { brackets, chevron };

/** One frame of one look, by column and row, `null` where empty. Pure, for tests. */
export function markCells(look: MarkLook, frame: number): (x: number, y: number) => string | null {
  return rasteriseSolid(SIDE, 0, LOOKS[look](frame));
}

function markStamp(look: MarkLook, frame: number): HTMLCanvasElement {
  return stamps.get(`mark|${look}|${frame}`, SIDE, SIDE, (g, w, h) => fillRuns(g, w, h, markCells(look, frame)));
}

/**
 * Draws the mark centred on a body at (`x`, `y`), in the frame the body is
 * drawn in. One `drawImage` once baked.
 */
export function paintMark(ctx: CanvasRenderingContext2D, x: number, y: number, loopT: number): void {
  const frame = Math.floor(loopT * PULSE_HZ) % FRAMES;
  const img = markStamp(current, frame);
  const size = SIDE * CHUNK;
  const smoothing = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, Math.round(x - size / 2), Math.round(y - size / 2), size, size);
  ctx.imageSmoothingEnabled = smoothing;
}
