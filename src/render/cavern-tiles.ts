/**
 * The cavern's tile art. Two complete looks exist while one is being chosen:
 * the living cave (cavern-look-a.ts) and the crystal mine (cavern-look-b.ts).
 * This file names the one the game draws, and is the only one tiles.ts imports.
 *
 * Both stay cold and underground, the living cave blue and the mine violet,
 * because the castle is a neutral grey, the maze a warm brown and the bastion a
 * pale limestone, and colour is what tells a player at a glance which map this is.
 *
 * The shapes the two share are in cavern-parts.ts, out of this file so that a
 * look can import them without importing its own importer.
 */

import { CAVERN_LOOK_A } from './cavern-look-a';
import type { TileTheme } from './tile-kit';

/** The cavern's tiles, tops and live colours. */
export const CAVERN_THEME: TileTheme = CAVERN_LOOK_A;
