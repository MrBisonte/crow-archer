/**
 * The profile stride every hero walks on: where the feet land each frame, and
 * the cloth leg and boot painters that hang off it. Moved here unchanged from
 * character-grids.ts so that each hero can live in a file of its own.
 */

import { setPixel, pixelRect, type AnimFrame, type PixelGrid } from '../pixel-grid';

/** The row the boots land on, and the row the two legs have to read as two. */
export const BOOT_ROW = 30;

// ── The profile stride, shared by every hero who walks ───────────────────────
//
// Five builders draw the same two legs under five different bodies. The rules
// they have to obey are not stylistic — each one is a specific way the walk
// breaks — so they are stated once here and parameterised by the little that
// genuinely varies: how wide the hero stands, how far the feet throw, and what
// colour the cloth is.

/**
 * How wide the closed frame may be before `pixelOutline` welds the legs.
 *
 * The pass fills any empty cell orthogonally touching a filled one, from both
 * sides, so two columns of daylight become two columns of outline and the legs
 * fuse for exactly one frame of the cycle — the frame nobody screenshots.
 * Three is the floor, and `strideOf` refuses a stance that cannot hold it.
 */
export const MIN_LEG_GAP = 3;

/** A cloth leg is two columns. Plate is thicker; see `strideOf`'s arithmetic. */
const SHIN_W = 2;

/** Where both feet have landed this frame. */
export interface Stride {
  /** The trailing foot's column. */
  readonly back: number;
  /** The leading foot's column. */
  readonly front: number;
  /** This frame's throw, for anything that swings against the legs. */
  readonly swing: number;
  /**
   * How thick these legs are.
   *
   * Carried on the stride rather than passed to `paintLeg` separately, because
   * it is the same number `strideOf` checked the closed frame against. Two
   * copies of it is how a leg gets drawn wider than the gap it was cleared for.
   */
  readonly shin: number;
}

/**
 * One frame of a stride, as the two columns the feet landed on.
 *
 * Both feet swing about a *shared* centre and opposite ways, so the extremes
 * are mirror images of one another — which is what a stride is. `buildGuardBody`
 * records the alternative and why it fails: swing each foot about its own top
 * and they converge instead of splaying, meeting for one frame of the cycle as
 * a single thick leg. Invisible in a still, unmissable in motion.
 *
 * `throw_` is deliberately a parameter rather than a constant. A stride is the
 * clearest thing a body says about its speed, and the roster spans 150 px/s to
 * 250, so the ranger throws further than the knight and the arithmetic below is
 * what keeps either from welding.
 *
 * Throws rather than clamping on a stance too narrow for its throw: a silently
 * shortened stride is a hero whose walk stops reading, which is the whole
 * failure this module exists to avoid.
 */
export function strideOf(
  frame: AnimFrame, back: number, front: number, throw_: number, shin: number = SHIN_W,
): Stride {
  const closed = front - back - 2 * throw_ - shin;
  if (closed < MIN_LEG_GAP) {
    throw new Error(
      `stride throws ${throw_} from a stance ${front - back} wide on ${shin}-wide shins, ` +
      `closing to ${closed} columns of daylight; pixelOutline welds anything ` +
      `under ${MIN_LEG_GAP}`,
    );
  }
  const swing = frame === 'a' ? throw_ : frame === 'b' ? -throw_ : 0;
  return { back: back - swing, front: front + swing, swing, shin };
}

/**
 * One leg, `SHIN_W` thick, tapering from the hip to wherever the foot landed.
 *
 * Two columns and not three. At a two-column throw the closed frame leaves
 * three columns between two-wide shins; three-wide shins leave one, and
 * `pixelOutline` closes that from both sides. A slimmer shin is also simply a
 * better silhouette at this size.
 */
export function paintLeg(
  g: PixelGrid, s: Stride, hipX: number, footX: number, topY: number, bootRow: number,
  body: string, lit: string,
): void {
  for (let y = topY; y < bootRow; y++) {
    const t = (y - topY) / (bootRow - 1 - topY);
    const x = Math.round(hipX + (footX - hipX) * t);
    pixelRect(g, x - 1, y, s.shin, 1, body);
    setPixel(g, x - 1, y, lit);
    // A knee patch on the way down, so the shin is not one flat run.
    if (y === topY + 3) setPixel(g, x, y, lit);
  }
}

/**
 * A pair of boots, each hung *outside* its ankle rather than centred on it.
 *
 * Centred boots eat a column of the gap from each side, which on the closed
 * frame is the whole gap: the legs part cleanly and then the feet fuse instead,
 * which looks like a bug in the legs and is not.
 */
export function paintBoots(
  g: PixelGrid, s: Stride, bootRow: number, boot: string, lit: string, w = 3,
): void {
  pixelRect(g, s.back - w + 1, bootRow - 1, w, 2, boot);
  pixelRect(g, s.front, bootRow - 1, w, 2, boot);
  pixelRect(g, s.back - w + 1, bootRow - 1, w, 1, lit);
  pixelRect(g, s.front, bootRow - 1, w, 1, lit);
}
