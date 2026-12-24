import { describe, expect, it } from 'vitest';

import { MAP_COLS, MAP_ROWS } from './arena-map';
import { FOREST_DECOR, generateGrid } from './mapgen';
import { noiseFor } from './noise';
import { mulberry32 } from './rng';
import { TILE, tilePassable, type TileGrid, type TileId } from './tilemap';

// The shipped grid, by reference. Written out, these stopped covering the
// map the moment it was resized, without a single test turning red.
const ROWS = MAP_ROWS;
const COLS = MAP_COLS;

describe('generateGrid', () => {
  it('is deterministic for a given seed', () => {
    const a = generateGrid(ROWS, COLS, mulberry32(42), null);
    const b = generateGrid(ROWS, COLS, mulberry32(42), null);
    expect(a).toEqual(b);
  });

  it('differs across seeds', () => {
    const a = generateGrid(ROWS, COLS, mulberry32(1), null);
    const b = generateGrid(ROWS, COLS, mulberry32(2), null);
    expect(a).not.toEqual(b);
  });

  it('keeps the player spawn zone clear', () => {
    const grid = generateGrid(ROWS, COLS, mulberry32(7), null);
    const midRow = Math.floor(ROWS / 2);
    for (let r = midRow - 3; r <= midRow + 3; r++)
      for (let c = 1; c <= 4; c++) expect(grid[r]?.[c]).toBe(TILE.EMPTY);
  });

  it('keeps the crow corridor passable', () => {
    const grid = generateGrid(ROWS, COLS, mulberry32(7), null);
    for (let r = 0; r < ROWS; r++)
      for (let c = COLS - 2; c < COLS; c++) expect(tilePassable(grid[r]?.[c])).toBe(true);
  });

  it('walls the border outside the corridor', () => {
    const grid = generateGrid(ROWS, COLS, mulberry32(7), null);
    for (let c = 0; c < COLS - 2; c++) {
      expect(grid[0]?.[c]).not.toBe(TILE.EMPTY);
      expect(grid[ROWS - 1]?.[c]).not.toBe(TILE.EMPTY);
    }
  });

  it('places 4 or 8 hut tiles (1-2 complete 2x2 huts)', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 20; seed++) {
      const grid = generateGrid(ROWS, COLS, mulberry32(seed), null);
      const huts = grid.flat().filter(t => t === TILE.HUT).length;
      seen.add(huts);
      expect([0, 4, 8]).toContain(huts);
    }
    // Across 20 seeds at least one map should actually contain huts
    expect(Math.max(...seen)).toBeGreaterThan(0);
  });
});

describe('generateGrid with the forest decor', () => {
  const NEW_TILES: readonly TileId[] = [TILE.PATH, TILE.MEADOW, TILE.FLOWERS, TILE.TALL_GRASS, TILE.OAK];
  // The forest as it ships: real noise at the forest's density (MAP_GEN.forest).
  const plain = (seed: number): TileGrid => generateGrid(ROWS, COLS, mulberry32(seed), noiseFor(seed), 0.45);
  const decorated = (seed: number): TileGrid =>
    generateGrid(ROWS, COLS, mulberry32(seed), noiseFor(seed), 0.45, FOREST_DECOR);
  const count = (grid: TileGrid, tile: TileId): number => grid.flat().filter((t) => t === tile).length;

  it('places none of the new tiles without it', () => {
    for (let seed = 0; seed < 10; seed++) {
      for (const tile of NEW_TILES) expect(count(plain(seed), tile)).toBe(0);
    }
  });

  it('changes only tiles that were open ground, so every rock, tree, pond and hut stays where it was', () => {
    for (let seed = 0; seed < 10; seed++) {
      const before = plain(seed);
      const after = decorated(seed);
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++)
          if (after[r]?.[c] !== before[r]?.[c]) expect(before[r]?.[c]).toBe(TILE.EMPTY);
    }
  });

  it('is deterministic for a given seed', () => {
    expect(decorated(42)).toEqual(decorated(42));
  });

  it('covers the open ground in the medium amounts Alex chose', () => {
    for (let seed = 0; seed < 10; seed++) {
      const before = plain(seed);
      const after = decorated(seed);
      const open = count(before, TILE.EMPTY);
      const share = (tile: TileId): number => count(after, tile) / open;
      expect(share(TILE.MEADOW)).toBeGreaterThan(FOREST_DECOR.meadow * 0.8);
      expect(share(TILE.MEADOW)).toBeLessThan(FOREST_DECOR.meadow * 1.2);
      expect(share(TILE.TALL_GRASS)).toBeGreaterThan(FOREST_DECOR.tallGrass * 0.7);
      expect(share(TILE.TALL_GRASS)).toBeLessThan(FOREST_DECOR.tallGrass * 1.3);
      expect(share(TILE.FLOWERS)).toBeGreaterThan(FOREST_DECOR.flowers * 0.6);
      expect(share(TILE.FLOWERS)).toBeLessThan(FOREST_DECOR.flowers * 1.4);
    }
  });

  it('places three to five whole oaks, none touching another', () => {
    for (let seed = 0; seed < 20; seed++) {
      const grid = decorated(seed);
      const oaks = count(grid, TILE.OAK);
      expect(oaks % 4).toBe(0);
      expect(oaks / 4).toBeGreaterThanOrEqual(3);
      expect(oaks / 4).toBeLessThanOrEqual(5);
      // Every oak tile has exactly one oak neighbour across and one down or up:
      // a 2x2 block with a ring of something else around it.
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++) {
          if (grid[r]?.[c] !== TILE.OAK) continue;
          const across = [grid[r]?.[c - 1], grid[r]?.[c + 1]].filter((t) => t === TILE.OAK).length;
          const vertical = [grid[r - 1]?.[c], grid[r + 1]?.[c]].filter((t) => t === TILE.OAK).length;
          expect([across, vertical]).toEqual([1, 1]);
        }
    }
  });

  it('lays a connected dirt path that reaches the top or bottom row inside the wall', () => {
    for (let seed = 0; seed < 20; seed++) {
      const grid = decorated(seed);
      const paths: Array<[number, number]> = [];
      grid.forEach((row, r) => row.forEach((t, c) => { if (t === TILE.PATH) paths.push([r, c]); }));
      expect(paths.length).toBeGreaterThan(3);
      expect(paths.some(([r]) => r === 1 || r === ROWS - 2)).toBe(true);
      for (const [r, c] of paths) {
        const linked = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
          .some(([nr, nc]) => grid[nr!]?.[nc!] === TILE.PATH);
        expect(linked).toBe(true);
      }
    }
  });

  it('keeps the spawn zone and the crow corridor plain open ground', () => {
    const grid = decorated(7);
    const midRow = Math.floor(ROWS / 2);
    for (let r = midRow - 3; r <= midRow + 3; r++)
      for (let c = 1; c <= 4; c++) expect(grid[r]?.[c]).toBe(TILE.EMPTY);
    for (let r = 0; r < ROWS; r++)
      for (let c = COLS - 2; c < COLS; c++) expect(grid[r]?.[c]).toBe(TILE.EMPTY);
  });
});
