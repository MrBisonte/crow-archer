import { TILE } from '../sim/tilemap';
import { pixelEllipse, pixelRect, pixelTriangleUp, setPixel } from './pixel-grid';
import { TILE_GRID, type AnimatedPalette, type TilePainter, type TilePainters, type TileTheme } from './tile-kit';

/** The plain floor, which every kind without art of its own still shows. */
const paintFloor: TilePainter = (grid, { seed }) => {
  pixelRect(grid, 0, 0, 16, 16, '#3a3a3c');
  pixelRect(grid, 0, 0, 16, 1, '#2c2c2e');
  pixelRect(grid, 0, 0, 1, 16, '#2c2c2e');
  if (seed % 5 === 0) pixelRect(grid, (seed % 11) + 2, (seed % 9) + 2, 2, 2, '#333335');
  if (seed % 8 === 0) pixelRect(grid, (seed % 9) + 4, (seed % 7) + 6, 2, 2, '#424244');
  // A hairline crack and the odd chip. Deliberately not the maze's
  // flagstone lattice: the floor is most of what a player sees, so it is
  // most of what tells them at a glance which map they are standing on.
  if (seed % 6 === 2) pixelRect(grid, (seed % 8) + 3, (seed % 10) + 3, 4, 1, '#2e2e30');
  if (seed % 9 === 4) setPixel(grid, (seed % 12) + 2, (seed % 11) + 2, '#48484a');
};

/**
 * The castle map's own art for the same tile ids. ROCK keeps meaning "blocks
 * shots and movement" and TREE keeps meaning "burns to ash" — only what they
 * look like changes, so none of Terrain's collision or destruction code has
 * to know a theme exists.
 */
const TILES: TilePainters = {
  [TILE.EMPTY]: paintFloor,
  [TILE.PATH]: paintFloor,
  [TILE.MEADOW]: paintFloor,
  [TILE.FLOWERS]: paintFloor,
  [TILE.TALL_GRASS]: paintFloor,
  [TILE.OAK]: paintFloor,
  // A pillar, not a boulder: a vertical shaft with a capital and a base.
  [TILE.ROCK]: (grid, { seed }) => {
    pixelRect(grid, 0, 0, 16, 16, '#3a3a3c');
    pixelEllipse(grid, 8, 15, 6, 1.4, 'rgba(0,0,0,0.30)');
    pixelRect(grid, 4, 2, 8, 12, '#6a6a6e');
    // Fluting and a shaded side. A flat shaft reads as a slab, and a hall
    // of slabs has no depth in it at all.
    pixelRect(grid, 5, 3, 1, 10, '#7c7c82');
    pixelRect(grid, 8, 3, 1, 10, '#5a5a5e');
    pixelRect(grid, 10, 3, 2, 10, '#4e4e52');
    pixelRect(grid, 2 + (seed % 2), 1, 12 - (seed % 2), 2, '#84848a');
    pixelRect(grid, 2 + (seed % 2), 13, 12 - (seed % 2), 2, '#84848a');
    // Capital and base each throw a line onto the shaft, so they read as
    // slabs resting on it rather than as more of it
    pixelRect(grid, 4, 3, 8, 1, '#5a5a5e');
    pixelRect(grid, 4, 12, 8, 1, '#5a5a5e');
  },
  // A still, dark pool, not a sunlit pond — flat fill, same as the forest's water.
  [TILE.WATER]: (grid) => {
    pixelRect(grid, 0, 0, TILE_GRID, TILE_GRID, '#0e2a3a');
  },
  // A stacked wooden crate, so "burns to ash" still makes sense here.
  [TILE.TREE]: (grid) => {
    pixelRect(grid, 0, 0, 16, 16, '#3a3a3c');
    pixelEllipse(grid, 8, 13, 5, 2, 'rgba(0,0,0,0.30)');
    pixelRect(grid, 3, 4, 10, 8, '#5c4326');
    // Plank courses, a lit lid rim and nail heads at the bracing corners:
    // the diagonals below already say "crate", these say "boards".
    pixelRect(grid, 3, 4, 10, 1, '#7a5a34');
    pixelRect(grid, 3, 7, 10, 1, '#4a351e');
    pixelRect(grid, 3, 11, 10, 1, '#4a351e');
    for (let i = 0; i < 8; i++) {
      setPixel(grid, 3 + i, 4 + i, '#3a2a16');
      setPixel(grid, 12 - i, 4 + i, '#3a2a16');
    }
    for (const [nx, ny] of [[3, 4], [12, 4], [3, 11], [12, 11]] as const) setPixel(grid, nx, ny, '#8a8a90');
  },
  [TILE.ASH]: (grid, { seed }) => {
    pixelRect(grid, 0, 0, 16, 16, '#242224');
    pixelRect(grid, 0, 0, 16, 1, '#1a1818');
    pixelRect(grid, 0, 0, 1, 16, '#1a1818');
    if (seed % 5 === 0) pixelRect(grid, (seed % 11) + 2, (seed % 9) + 2, 2, 2, '#302c2a');
    if (seed % 7 === 0) pixelRect(grid, (seed % 9) + 4, (seed % 7) + 6, 2, 1, '#302c2a');
    // A charred board left in the scorch, the castle's answer to the
    // forest's burnt stump
    if (seed % 4 === 1) pixelRect(grid, (seed % 9) + 3, (seed % 8) + 5, 3, 2, '#3a3634');
  },
  // Half a crate: the garrison restacking what burned. The TREE slot is
  // burnable cover in every theme, so what grows back is whatever that theme
  // makes cover out of, and a castle makes it out of crates.
  [TILE.SAPLING]: (grid, { seed }) => {
    pixelRect(grid, 0, 0, 16, 16, '#242224');
    if (seed % 5 === 0) pixelRect(grid, (seed % 11) + 2, (seed % 9) + 2, 2, 2, '#302c2a');
    pixelRect(grid, 4, 10, 8, 5, '#5c4326');
    for (let i = 0; i < 5; i++) setPixel(grid, 4 + i, 10 + i, '#3a2a16');
  },
  // A shrine, not a hut: same 2x2/neighbour-aware silhouette (peak, archway,
  // sconce in place of roof, door, window), stone instead of clay.
  [TILE.HUT]: (grid, { at }) => {
    const hutAbove = at(-1, 0) === TILE.HUT, hutLeft = at(0, -1) === TILE.HUT;
    pixelRect(grid, 0, 0, 16, 16, '#3a3a3c');
    pixelRect(grid, 1, 1, 14, 14, '#54545a');
    for (let my = 0; my < 3; my++) pixelRect(grid, 1, 4 + my * 4, 14, 1, '#38383c');
    for (let my = 0; my < 4; my++) pixelRect(grid, my % 2 === 0 ? 5 : 9, 1 + my * 4, 1, 4, '#38383c');
    if (!hutAbove) {
      pixelTriangleUp(grid, 8, 4, 8, 5, '#3a2050');
      pixelRect(grid, 6, 1, 4, 1, '#7a50a8');
    }
    if (!hutLeft && hutAbove) {
      pixelRect(grid, 5, 7, 6, 9, '#181418');
      pixelRect(grid, 6, 8, 4, 8, '#2c2430');
    }
    if (hutAbove && hutLeft) {
      pixelRect(grid, 4, 5, 8, 6, '#181418');
      pixelRect(grid, 5, 6, 6, 4, '#7a50a8');
      pixelRect(grid, 7, 6, 1, 4, '#181418');
      pixelRect(grid, 5, 8, 6, 1, '#181418');
    }
    pixelRect(grid, 0, 0, 16, 1, '#26262a');
    pixelRect(grid, 0, 0, 1, 16, '#26262a');
  },
};

const LIVE: AnimatedPalette = {
  waterBase: ['#0e2a3a', '#123244'],
  waterRipple: ['#1a4256', '#0a1e2a'],
  treeFlicker: (a) => `rgba(200,150,60,${a.toFixed(2)})`,
};

/** The castle's tiles, tops and live colours. */
export const CASTLE_THEME: TileTheme = { tiles: TILES, tops: {}, live: LIVE };
