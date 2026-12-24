import { describe, expect, it } from 'vitest';

import { TILE, TileMap, isGrass, oakCells, tilePassable, tileStopsShots, type TileGrid } from './tilemap';

describe('tilePassable', () => {
  it.each([
    ['open ground', TILE.EMPTY],
    ['ash, which is what a burnt tree leaves', TILE.ASH],
    ['a sapling, so cover coming back can still be walked through', TILE.SAPLING],
    ['a dirt path', TILE.PATH],
    ['a light grass patch', TILE.MEADOW],
    ['flowers', TILE.FLOWERS],
    ['tall grass', TILE.TALL_GRASS],
  ])('lets a body cross %s', (_name, tile) => {
    expect(tilePassable(tile)).toBe(true);
  });

  it.each([
    ['rock', TILE.ROCK],
    ['water', TILE.WATER],
    ['a tree', TILE.TREE],
    ['a hut', TILE.HUT],
    ['an oak', TILE.OAK],
  ])('stops a body at %s', (_name, tile) => {
    expect(tilePassable(tile)).toBe(false);
  });

  it('stops a body off the grid, where there is no tile at all', () => {
    expect(tilePassable(undefined)).toBe(false);
  });
});

describe('tileStopsShots', () => {
  it('is true for the tiles tall enough to catch an arrow, and for nothing else', () => {
    const stops = Object.values(TILE).filter((t) => tileStopsShots(t));
    expect(new Set(stops)).toEqual(new Set([TILE.ROCK, TILE.TREE, TILE.HUT, TILE.OAK]));
  });
});

describe('isGrass', () => {
  it('names the three ground tiles that burn and grow back as themselves', () => {
    const grass = Object.values(TILE).filter((t) => isGrass(t));
    expect(new Set(grass)).toEqual(new Set([TILE.MEADOW, TILE.FLOWERS, TILE.TALL_GRASS]));
  });
});

describe('oakCells', () => {
  const withOak = (): TileMap => {
    const map = new TileMap(6, 6);
    for (const [r, c] of [[2, 3], [2, 4], [3, 3], [3, 4]] as const) map.set(r, c, TILE.OAK);
    return map;
  };

  it.each([[2, 3], [2, 4], [3, 3], [3, 4]])('finds all four cells from the quarter at %i,%i', (r, c) => {
    expect(oakCells(withOak(), r, c)).toEqual([[2, 3], [2, 4], [3, 3], [3, 4]]);
  });

  it('is empty for a tile that is not an oak', () => {
    expect(oakCells(withOak(), 0, 0)).toEqual([]);
  });
});

describe('TileMap', () => {
  it('set fires onChange with old and new tile', () => {
    const m = new TileMap(4, 4);
    const events: [number, number, number, number][] = [];
    m.onChange((r, c, oldT, newT) => events.push([r, c, oldT, newT]));
    m.set(1, 1, TILE.ROCK);
    expect(events).toEqual([[1, 1, TILE.EMPTY, TILE.ROCK]]);
    expect(m.get(1, 1)).toBe(TILE.ROCK);
  });

  it('set to the same tile is a no-op', () => {
    const m = new TileMap(4, 4);
    m.set(1, 1, TILE.ROCK);
    const events: unknown[] = [];
    m.onChange((...e) => events.push(e));
    m.set(1, 1, TILE.ROCK);
    expect(events).toHaveLength(0);
  });

  it('set ignores out-of-bounds', () => {
    const m = new TileMap(4, 4);
    const events: unknown[] = [];
    m.onChange((...e) => events.push(e));
    m.set(-1, 0, TILE.ROCK);
    m.set(0, 99, TILE.ROCK);
    expect(events).toHaveLength(0);
  });

  it('reset fires onReset and swaps the grid', () => {
    const m = new TileMap(4, 4);
    let resets = 0;
    m.onReset(() => resets++);
    const grid: TileGrid = Array.from({ length: 4 }, () => new Array(4).fill(TILE.WATER));
    m.reset(grid);
    expect(resets).toBe(1);
    expect(m.get(3, 3)).toBe(TILE.WATER);
  });
});
