/**
 * The contract every posed hero implements, and the one blit both runtimes use.
 *
 * A hero module exports a `HeroArt`: its sprite size, the grid row that sits
 * on the body's origin, and `grid(pose, trim)`. The single-player game,
 * a match and the character-select preview all draw a posed hero through
 * `heroCanvas`, so a pose drawn on one surface is the same pose on the others.
 *
 * Every hero is on this contract: each hero module exports a `HeroArt`.
 */

import type { PixelGrid } from '../pixel-grid';
import { posedCanvas, type Placed, type Tint } from '../posed-canvas';
import { poseKey, type Pose } from '../pose';
import { memoBy } from '../paint-kit';

/** How far toward black a hero's trim shade (`#`) is from the trim itself (`*`). */
export const HERO_TRIM_SHADE = 0.6;

/** A posed hero's drawing. `R` is what its live weapon needs from the body. */
export interface HeroArt<R> {
  /** The hero's name, and the first part of every cache key it makes. */
  readonly name: string;
  readonly sprite: { readonly w: number; readonly h: number };
  /**
   * The grid row drawn on the body's origin. The feet stand below it: eight
   * rows on the 44-row heroes, twelve on the knight's 50-row sprite.
   */
  readonly originRow: number;
  /** The body in `pose`, with `trim` on its team marker. Memoized by the module. */
  grid(pose: Pose, trim: string): PixelGrid;
  /** Where the live weapon attaches in `pose`, in pixels from the origin, facing +x. */
  rig(pose: Pose): R;
}

/**
 * `memoBy` for a hero's grid builder, keyed by the pose and the trim.
 */
export function memoGrids(
  build: (pose: Pose, trim: string) => PixelGrid,
): (pose: Pose, trim: string) => PixelGrid {
  return memoBy((pose: Pose, trim: string) => `${poseKey(pose)}|${trim}`, build);
}

/** The cached canvas for a posed hero, and where to draw it relative to the origin. */
export function heroCanvas<R>(
  art: HeroArt<R>, pose: Pose, trim: string, tint: Tint, scale = 1,
): Placed {
  return posedCanvas({
    key: `${art.name}|${poseKey(pose)}`, colourKey: `|${trim}`, grid: art.grid(pose, trim),
    sprite: art.sprite, origin: { col: art.sprite.w / 2, row: art.originRow }, tint, scale,
  });
}
