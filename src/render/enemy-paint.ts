/**
 * The garrison's shaft: the shared rod (`./paint-kit.ts`), held by its lit
 * edge. Every other brush the garrison is painted with is the paint kit's.
 */

import type { PixelGrid } from './pixel-grid';
import { rod, type Cell } from './paint-kit';

/**
 * A straight shaft two cells thick, a spear, a sword blade or a banner pole,
 * with its lit cell on the line from `a` to `b` and its dark one beyond it.
 */
export function shaft(g: PixelGrid, a: Cell, b: Cell, lit: string, dark: string): void {
  rod(g, a, b, [lit, dark], 0);
}

