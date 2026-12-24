import { TILE } from '../sim/tilemap';
import { CASTLE_THEME } from './castle-tiles';
import { pixelRect, setPixel } from './pixel-grid';
import { type AnimatedPalette, type TilePainter, type TilePainters, type TileTheme } from './tile-kit';

/** The plain floor, which every kind without art of its own still shows. */
const paintFloor: TilePainter = (grid, { seed }) => {
  pixelRect(grid, 0, 0, 16, 16, '#2a2622');
  // Flagstone seams on a 8x8 lattice, offset per row so joints stagger.
  const off = (seed % 2) * 8;
  pixelRect(grid, 0, 0, 16, 1, '#211e1a');
  pixelRect(grid, 0, 8, 16, 1, '#211e1a');
  pixelRect(grid, off, 0, 1, 8, '#211e1a');
  pixelRect(grid, (off + 8) % 16, 8, 1, 8, '#211e1a');
  if (seed % 6 === 0) pixelRect(grid, (seed % 11) + 2, (seed % 9) + 2, 2, 1, '#332e28');
  if (seed % 9 === 0) setPixel(grid, (seed % 13) + 1, (seed % 12) + 3, '#3c352c');
  // A chipped slab here and there, worn deeper than the grit above it
  if (seed % 7 === 3) pixelRect(grid, (seed % 9) + 3, (seed % 10) + 4, 3, 1, '#241f1a');
};

/**
 * The labyrinth: mortared block walls and worn flagstone.
 *
 * Walls, floor and the ground kinds are all `MazeTerrain` places, and nothing
 * in a run adds another: the maze is indestructible, so it never holds ASH. The
 * castle's art covers the rest so the table is total.
 *
 * A wall fills its tile edge to edge, unlike the castle's pillar. In a maze the
 * wall is the level, and art that reads as an object standing in a room makes
 * a corridor look like a colonnade.
 */
const TILES: TilePainters = {
  ...CASTLE_THEME.tiles,
  [TILE.EMPTY]: paintFloor,
  [TILE.PATH]: paintFloor,
  [TILE.MEADOW]: paintFloor,
  [TILE.FLOWERS]: paintFloor,
  [TILE.TALL_GRASS]: paintFloor,
  [TILE.OAK]: paintFloor,
  [TILE.ROCK]: (grid, { seed }) => {
    pixelRect(grid, 0, 0, 16, 16, '#4a443c');
    // Three courses of block, running bond, so a long wall does not tile
    // into obvious vertical stripes.
    for (let course = 0; course < 3; course++) {
      const top = course * 6;
      pixelRect(grid, 0, top, 16, 5, '#5c554a');
      // Every course catches the light on its own top edge, so a wall reads
      // as stacked blocks rather than as one field ruled into squares.
      pixelRect(grid, 0, top, 16, 1, '#655d51');
      pixelRect(grid, 0, top + 5, 16, 1, '#332f29');
      const jog = course % 2 === 0 ? 5 : 11;
      pixelRect(grid, jog, top, 1, 5, '#332f29');
    }
    // Damp catching the light along the top edge, moss in the joints.
    pixelRect(grid, 0, 0, 16, 1, '#6d6558');
    if (seed % 4 === 0) pixelRect(grid, (seed % 12) + 1, (seed % 2) * 6 + 5, 3, 1, '#3f4a30');
  },
};

/**
 * Mostly inert today: `MazeTerrain` emits no water and no trees, so nothing
 * here has anything to animate. It exists because the table is total, and
 * because torchlight amber is the right answer if the maze ever gets either.
 */
const LIVE: AnimatedPalette = {
  waterBase: ['#101c22', '#14222a'],
  waterRipple: ['#1c3038', '#0c1418'],
  treeFlicker: (a) => `rgba(220,140,50,${a.toFixed(2)})`,
};

/** The maze's tiles, tops and live colours. */
export const MAZE_THEME: TileTheme = { tiles: TILES, tops: {}, live: LIVE };
