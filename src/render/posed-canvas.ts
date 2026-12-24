/**
 * A posed body's grid as a cached canvas, and where to draw it.
 *
 * Heroes, bosses, skeletons, rats, crows, guards and soldiers are all drawn
 * the same way: one grid per pose, cached as a canvas, in its own colours or
 * as one flat colour, drawn so that a chosen cell lands on the body's origin.
 * Each art module names its key and its origin cell; the rest is here.
 */

import { spriteCanvas, spriteFlashCanvas } from './pixel-sprite';
import type { PixelGrid } from './pixel-grid';

/** How the body is coloured this frame: its own colours, or one flat colour (a hit flash, a corpse). */
export type Tint =
  | { readonly kind: 'true' }
  | { readonly kind: 'flat'; readonly colour: string };

/** The body in its own colours. */
export const TRUE_COLOURS: Tint = { kind: 'true' };

/** The body as one flat colour. For JavaScript callers, where a literal kind widens to a string. */
export const flatTint = (colour: string): Tint => ({ kind: 'flat', colour });

/** The flat white of a hit flash. */
export const WHITE_FLASH: Tint = flatTint('#ffffff');

/** A cached canvas and where to draw it, in pixels from the body's origin. */
export interface Placed {
  readonly canvas: HTMLCanvasElement;
  readonly dx: number;
  readonly dy: number;
}

/** What `posedCanvas` draws. */
export interface PosedSprite {
  /** The cache key of the drawing's shape. */
  readonly key: string;
  /**
   * Appended to `key` for the true-colour canvas only: what changes the
   * colours and not the shape, such as a team trim. A flat tint ignores it.
   */
  readonly colourKey?: string;
  readonly grid: PixelGrid;
  readonly sprite: { readonly w: number; readonly h: number };
  /** The grid column and row drawn on the body's origin. */
  readonly origin: { readonly col: number; readonly row: number };
  readonly tint: Tint;
  /** Canvas pixels per cell. */
  readonly scale?: number;
}

/** The cached canvas for a posed grid, placed so its origin cell lands on the body's origin. */
export function posedCanvas(s: PosedSprite): Placed {
  const { key, colourKey = '', grid, sprite: { w, h }, origin, tint, scale = 1 } = s;
  const canvas = tint.kind === 'flat'
    ? spriteFlashCanvas(key, grid, w, h, tint.colour, scale)
    : spriteCanvas(key + colourKey, grid, w, h, scale);
  return { canvas, dx: -origin.col * scale, dy: -origin.row * scale };
}
