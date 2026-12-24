/**
 * The castle's tile art, as the rest of the renderer sees it: one theme.
 *
 * Two complete looks stand beside this file, and this line is the only thing
 * that chooses between them. castle-look-a.ts is a great hall in ruin,
 * castle-look-b.ts the same hall still in use. Neither imports the other, so
 * dropping one is deleting its file.
 *
 * The rules of the slots are the simulation's and hold in both: ROCK blocks
 * shots and movement, TREE burns to ash, and only what they look like changes.
 */

import { CASTLE_LOOK_A } from './castle-look-a';
import type { TileTheme } from './tile-kit';

/** The castle's tiles, tops and live colours. */
export const CASTLE_THEME: TileTheme = CASTLE_LOOK_A;
