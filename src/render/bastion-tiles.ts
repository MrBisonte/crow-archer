/**
 * The bastion map's tile art: a fortress ground under a ten-wave siege.
 *
 * Two whole looks exist, each in a file of its own that does not know the
 * other: the limestone keep (bastion-look-a.ts) and the timber fort in the thaw
 * (bastion-look-b.ts). This file names the one the game draws. Dropping a look
 * is deleting its file; what both are built with is in bastion-parts.ts.
 */

import { TILE } from '../sim/tilemap';
import { BASTION_LOOK_A } from './bastion-look-a';
import type { PixelGrid } from './pixel-grid';
import { TILE_GRID, type TileTheme } from './tile-kit';

/** The bastion's tiles, tops and live colours. */
export const BASTION_THEME: TileTheme = BASTION_LOOK_A;

/** Art pixels per tile side. */
export const BASTION_TILE_GRID = TILE_GRID;

/** Columns the numbered tiles of `paintBastionGround` are laid out in. */
const FIELD_COLS = 40;

/**
 * Open ground number `n` of a field with nothing else on it. The guards are
 * drawn to stand clear of this floor, and guard-grids.test.ts measures it here.
 */
export function paintBastionGround(grid: PixelGrid, n: number): void {
  const row = Math.floor(n / FIELD_COLS), col = n % FIELD_COLS;
  BASTION_THEME.tiles[TILE.EMPTY]?.(grid, { seed: n, row, col, at: () => TILE.EMPTY });
}
