/**
 * How big a body is on screen, read off its own drawing.
 *
 * Ice, a net and a poison haze go over a body, so they are sized and centred
 * from what is painted rather than from a number typed beside each of them. A
 * sprite that grows takes its overlays with it.
 */

import type { PixelGrid } from './pixel-grid';

/** The painted part of a body, in pixels from its origin: its middle row, and half its size. */
export interface BodyBox {
  /** The middle of the body, up is negative. */
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

/** The box of every painted cell of `grid`, whose row `originRow` sits on the body's origin. */
export function paintedBox(grid: PixelGrid, originRow: number): BodyBox {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  grid.forEach((row, y) => row.forEach((c, x) => {
    if (c === null) return;
    left = Math.min(left, x); right = Math.max(right, x + 1);
    top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }));
  if (left > right) return { cy: 0, rx: 0, ry: 0 };
  return { cy: (top + bottom) / 2 - originRow, rx: (right - left) / 2, ry: (bottom - top) / 2 };
}
