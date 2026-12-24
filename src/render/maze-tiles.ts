/**
 * The labyrinth's tile art: which of its two looks the game uses.
 *
 * Each look is complete by itself and neither imports the other; what they
 * share is in maze-parts.ts. To choose the other look, change the import and
 * the line below, then delete the file that is no longer named.
 *
 * `MazeTerrain` places walls, floor and the ground kinds, and the maze is
 * indestructible, so TREE, HUT, OAK, WATER, ASH and SAPLING never appear in a
 * run. Both looks draw them all the same, because the table is total.
 */

import { MAZE_LOOK_A } from './maze-look-a';
import type { TileTheme } from './tile-kit';

/** The maze's tiles, tops and live colours. */
export const MAZE_THEME: TileTheme = MAZE_LOOK_A;
