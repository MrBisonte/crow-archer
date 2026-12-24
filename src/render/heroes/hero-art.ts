/**
 * The contract every posed hero implements, and the one blit both runtimes use.
 *
 * A hero module exports a `HeroArt`: its sprite size, the grid row that sits
 * on the body's origin, and `grid(pose, trim, look)`. The single-player game,
 * a match and the character-select preview all draw a posed hero through
 * `heroCanvas`, so a pose drawn on one surface is the same pose on the others.
 *
 * Heroes not yet redrawn keep their three-frame stride and their own painters;
 * a hero joins this contract when its module exports a `HeroArt`.
 */

import type { PixelGrid } from '../pixel-grid';
import { spriteCanvas, spriteFlashCanvas } from '../pixel-sprite';
import { poseKey, type Pose } from '../pose';
import type { Look } from './looks';

/** A posed hero's drawing. `R` is what its live weapon needs from the body. */
export interface HeroArt<R> {
  /** The hero's name, and the first part of every cache key it makes. */
  readonly name: string;
  readonly sprite: { readonly w: number; readonly h: number };
  /**
   * The grid row drawn on the body's origin. The feet stand eight rows below
   * it on every hero, so a taller sprite has a larger origin row.
   */
  readonly originRow: number;
  /** The body in `pose`, with `trim` on its team marker. Memoized by the module. */
  grid(pose: Pose, trim: string, look: Look): PixelGrid;
  /** Where the live weapon attaches in `pose`, in pixels from the origin, facing +x. */
  rig(pose: Pose, look: Look): R;
}

/**
 * Wraps a grid builder in a module-level cache keyed by everything that varies.
 *
 * `stamps.get` returns a cached canvas without calling its painter, so a grid
 * built per frame is built and thrown away every frame. See `CLAUDE.md`.
 */
export function memoGrids(
  build: (pose: Pose, trim: string, look: Look) => PixelGrid,
): (pose: Pose, trim: string, look: Look) => PixelGrid {
  const cache = new Map<string, PixelGrid>();
  return (pose, trim, look) => {
    const key = `${look}|${poseKey(pose)}|${trim}`;
    let grid = cache.get(key);
    if (!grid) {
      grid = build(pose, trim, look);
      cache.set(key, grid);
    }
    return grid;
  };
}

/** How the body is coloured this frame: its own colours, or one flat colour (a hit flash, a corpse). */
export type Tint =
  | { readonly kind: 'true' }
  | { readonly kind: 'flat'; readonly colour: string };

export const TRUE_COLOURS: Tint = { kind: 'true' };

/** The cached canvas for a posed hero, and where to draw it relative to the origin. */
export function heroCanvas<R>(
  art: HeroArt<R>, pose: Pose, trim: string, look: Look, tint: Tint, scale = 1,
): { canvas: HTMLCanvasElement; dx: number; dy: number } {
  const { w, h } = art.sprite;
  const grid = art.grid(pose, trim, look);
  const key = `${art.name}|${look}|${poseKey(pose)}`;
  const canvas = tint.kind === 'flat'
    ? spriteFlashCanvas(key, grid, w, h, tint.colour, scale)
    : spriteCanvas(`${key}|${trim}`, grid, w, h, scale);
  return { canvas, dx: -(w * scale) / 2, dy: -art.originRow * scale };
}

/** Draws a posed hero with its origin at the context's current origin. */
export function paintHero<R>(
  ctx: CanvasRenderingContext2D, art: HeroArt<R>, pose: Pose, trim: string, look: Look, tint: Tint,
): void {
  const { canvas, dx, dy } = heroCanvas(art, pose, trim, look, tint);
  ctx.drawImage(canvas, dx, dy);
}
