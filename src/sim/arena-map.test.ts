import { describe, expect, it } from 'vitest';

import {
  MAP_COLS, MAP_GEN, MAP_ROWS, MAP_RULES, TILE_SIZE, Terrain, type MapKind,
} from './arena-map';
import { pickSpawns } from './spawns';
import { TILE, TileMap, type TileGrid, type TileId } from './tilemap';

/**
 * Every map there is, read off the rules table rather than typed out again, so
 * a new one joins these tests by existing instead of by being remembered.
 */
const EVERY_MAP = Object.keys(MAP_RULES) as MapKind[];

/** No noise source, which the generator supports and which keeps tests quick. */
const flat: () => null = () => null;

/** A map that is empty everywhere except where a test puts something. */
function blank(kind: MapKind = 'forest'): Terrain {
  const map = new TileMap(MAP_ROWS, MAP_COLS);
  return new Terrain(map, kind);
}

/** A deep copy, so a test can hold what a grid looked like before something hit it. */
const copyOf = (grid: TileGrid): TileGrid => grid.map((row) => [...row]);

/** The middle of the arena, where any generated map has something to break. */
const middle = { x: (MAP_COLS * TILE_SIZE) / 2, y: (MAP_ROWS * TILE_SIZE) / 2 };

describe('Terrain', () => {
  describe('built from a seed', () => {
    it('gives the same map for the same seed, on any machine', () => {
      const a = Terrain.fromSeed(12345, flat);
      const b = Terrain.fromSeed(12345, flat);
      expect(a.map.grid).toEqual(b.map.grid);
    });

    it('gives a different map for a different seed', () => {
      const a = Terrain.fromSeed(1, flat);
      const b = Terrain.fromSeed(2, flat);
      expect(a.map.grid).not.toEqual(b.map.grid);
    });

    it('is the size the arena expects', () => {
      const t = Terrain.fromSeed(7, flat);
      expect(t.map.rows).toBe(MAP_ROWS);
      expect(t.map.cols).toBe(MAP_COLS);
    });

    it('defaults to the forest map, unchanged for every existing caller', () => {
      const a = Terrain.fromSeed(7, flat);
      const b = Terrain.fromSeed(7, flat, 'forest');
      expect(a.map.grid).toEqual(b.map.grid);
    });

    it('gives a different map for a different kind, same seed', () => {
      const forest = Terrain.fromSeed(7, flat, 'forest');
      const castle = Terrain.fromSeed(7, flat, 'castle');
      expect(forest.map.grid).not.toEqual(castle.map.grid);
    });

    // One seed, every map, all different: a kind that quietly fell back to
    // another map's generator would still be deterministic and still be the
    // right size, and only this notices.
    it('gives every map its own grid from one seed', () => {
      const grids = EVERY_MAP.map((kind) => JSON.stringify(Terrain.fromSeed(7, flat, kind).map.grid));
      expect(new Set(grids).size).toBe(EVERY_MAP.length);
    });

    it.each(EVERY_MAP)('builds %s the same way twice, on any machine', (kind) => {
      expect(Terrain.fromSeed(4242, flat, kind).map.grid)
        .toEqual(Terrain.fromSeed(4242, flat, kind).map.grid);
    });
  });

  describe('MAP_GEN', () => {
    it.each(EVERY_MAP)('has a generator for %s', (kind) => {
      expect(typeof MAP_GEN[kind].generate).toBe('function');
    });
  });

  describe('which map built it', () => {
    it('remembers the kind it was seeded with, for the rules that outlive generation', () => {
      expect(Terrain.fromSeed(7, flat, 'maze').kind).toBe('maze');
    });

    it('calls a hand-built grid a forest, so existing callers keep their rules', () => {
      const t = new Terrain(new TileMap(MAP_ROWS, MAP_COLS));
      expect(t.kind).toBe('forest');
    });
  });

  describe('asking what is where', () => {
    it('reads a point in pixels as the tile covering it', () => {
      const t = blank();
      t.map.set(3, 5, TILE.ROCK);
      expect(t.tileAt(5 * TILE_SIZE + 1, 3 * TILE_SIZE + 1)).toBe(TILE.ROCK);
    });

    it('has nothing outside the grid', () => {
      expect(blank().tileAt(-1, -1)).toBeUndefined();
    });
  });

  describe('walking', () => {
    it('lets a body cross open ground', () => {
      expect(blank().walkable(100, 100)).toBe(true);
    });

    it('lets a body cross ash, which is what a burnt hut leaves', () => {
      const t = blank();
      t.map.set(2, 2, TILE.ASH);
      expect(t.walkable(2 * TILE_SIZE + 4, 2 * TILE_SIZE + 4)).toBe(true);
    });

    it.each([
      ['rock', TILE.ROCK],
      ['a tree', TILE.TREE],
      ['a hut', TILE.HUT],
      ['water', TILE.WATER],
    ])('stops a body at %s', (_name, tile) => {
      const t = blank();
      t.map.set(2, 2, tile);
      expect(t.walkable(2 * TILE_SIZE + 4, 2 * TILE_SIZE + 4)).toBe(false);
    });
  });

  describe('shooting', () => {
    it('lets an arrow cross open ground', () => {
      expect(blank().blocksShot(100, 100)).toBe(false);
    });

    it('lets an arrow cross water, which a body cannot wade', () => {
      const t = blank();
      t.map.set(2, 2, TILE.WATER);
      const x = 2 * TILE_SIZE + 4;
      expect(t.walkable(x, x)).toBe(false);
      expect(t.blocksShot(x, x)).toBe(false);
    });

    it.each([
      ['rock', TILE.ROCK],
      ['a tree', TILE.TREE],
      ['a hut', TILE.HUT],
      ['an oak', TILE.OAK],
    ])('stops an arrow at %s', (_name, tile) => {
      const t = blank();
      t.map.set(2, 2, tile);
      expect(t.blocksShot(2 * TILE_SIZE + 4, 2 * TILE_SIZE + 4)).toBe(true);
    });
  });

  describe('burning', () => {
    /** The centre of a tile, which is what burnArea measures against. */
    const at = (row: number, col: number) => ({
      x: col * TILE_SIZE + TILE_SIZE / 2,
      y: row * TILE_SIZE + TILE_SIZE / 2,
    });

    /** A 2x2 oak with its top-left quarter at (r, c). */
    const plantOak = (t: Terrain, r: number, c: number): void => {
      for (const [dr, dc] of [[0, 0], [0, 1], [1, 0], [1, 1]]) t.map.set(r + dr!, c + dc!, TILE.OAK);
    };

    it('clears a whole oak when the blast covers one quarter of it', () => {
      const t = blank();
      plantOak(t, 4, 4);
      const p = at(5, 5);
      t.destroyArea(p.x, p.y, 20);
      for (const [r, c] of [[4, 4], [4, 5], [5, 4], [5, 5]]) expect(t.map.get(r!, c!)).toBe(TILE.EMPTY);
    });

    it.each([
      ['a light grass patch', TILE.MEADOW],
      ['flowers', TILE.FLOWERS],
      ['tall grass', TILE.TALL_GRASS],
    ])('chars %s to ash, and leaves a dirt path as it is', (_name, grass) => {
      const t = blank();
      t.map.set(4, 4, grass);
      t.map.set(4, 5, TILE.PATH);
      const p = at(4, 4);
      t.destroyArea(p.x, p.y, 40);
      expect(t.map.get(4, 4)).toBe(TILE.ASH);
      expect(t.map.get(4, 5)).toBe(TILE.PATH);
    });

    it.each([
      ['a hut', TILE.HUT],
      ['a tree', TILE.TREE],
      ['rock', TILE.ROCK],
    ])('clears %s to open ground, as the legacy blast does', (_name, tile) => {
      const t = blank();
      t.map.set(4, 4, tile);
      const p = at(4, 4);
      t.destroyArea(p.x, p.y, 40);
      expect(t.tileAt(p.x, p.y)).toBe(TILE.EMPTY);
      expect(t.walkable(p.x, p.y)).toBe(true);
    });

    it('leaves water alone, because a pond is not rubble', () => {
      const t = blank();
      t.map.set(4, 4, TILE.WATER);
      const p = at(4, 4);
      t.destroyArea(p.x, p.y, 90);
      expect(t.tileAt(p.x, p.y)).toBe(TILE.WATER);
    });

    it('clears a whole radius, not just the tile it went off on', () => {
      const t = blank();
      for (let dc = -2; dc <= 2; dc++) t.map.set(4, 4 + dc, TILE.TREE);
      const p = at(4, 4);
      t.destroyArea(p.x, p.y, 90);
      for (let dc = -2; dc <= 2; dc++) {
        expect(t.tileAt(at(4, 4 + dc).x, at(4, 4 + dc).y)).toBe(TILE.EMPTY);
      }
    });

    it('leaves what the blast did not reach', () => {
      const t = blank();
      t.map.set(4, 10, TILE.TREE);
      const p = at(4, 4);
      t.destroyArea(p.x, p.y, 90);
      expect(t.tileAt(at(4, 10).x, at(4, 10).y)).toBe(TILE.TREE);
    });

    it.each<[string, MapKind, TileId]>([
      ['a hut', 'forest', TILE.HUT],
      ['a tree', 'forest', TILE.TREE],
      ['rock', 'forest', TILE.ROCK],
      ['a hut', 'castle', TILE.HUT],
      ['a tree', 'castle', TILE.TREE],
      ['rock', 'castle', TILE.ROCK],
      ['a hut', 'cavern', TILE.HUT],
      ['a tree', 'cavern', TILE.TREE],
      ['rock', 'cavern', TILE.ROCK],
    ])('still clears %s on %s, which MAP_RULES leaves destructible', (_name, kind, tile) => {
      const t = blank(kind);
      t.map.set(4, 4, tile);
      const p = at(4, 4);
      t.destroyArea(p.x, p.y, 40);
      expect(t.tileAt(p.x, p.y)).toBe(TILE.EMPTY);
      expect(t.walkable(p.x, p.y)).toBe(true);
    });

    // Cover that grows back has to be stoppable while it is doing it, or
    // regrowth happens to the player rather than being something they play
    // against. See sim/regrowth.ts.
    it('clears a sapling too, so cover can be stopped on its way back', () => {
      const t = blank();
      t.map.set(4, 4, TILE.SAPLING);
      const p = at(4, 4);
      t.destroyArea(p.x, p.y, 40);
      expect(t.tileAt(p.x, p.y)).toBe(TILE.EMPTY);
    });

    it('leaves a maze exactly as it was carved, walls and all', () => {
      const t = Terrain.fromSeed(4242, flat, 'maze');
      const before = copyOf(t.map.grid);
      t.destroyArea(middle.x, middle.y, 200);
      expect(t.map.grid).toEqual(before);
    });

    it('would have torn that same grid open on a destructible map', () => {
      // Guards the test above from passing because the blast found no walls.
      const t = blank();
      t.map.reset(copyOf(Terrain.fromSeed(4242, flat, 'maze').map.grid));
      const before = copyOf(t.map.grid);
      t.destroyArea(middle.x, middle.y, 200);
      expect(t.map.grid).not.toEqual(before);
    });
  });

  describe('burnTile', () => {
    /** The centre of a tile, which is what burnTile measures against. */
    const at = (row: number, col: number) => ({
      x: col * TILE_SIZE + TILE_SIZE / 2,
      y: row * TILE_SIZE + TILE_SIZE / 2,
    });

    it.each([
      ['a hut', TILE.HUT],
      ['a tree', TILE.TREE],
      ['a sapling, which is a tree that has not finished', TILE.SAPLING],
    ])('chars %s to open ground, and says so', (_name, tile) => {
      const t = blank();
      t.map.set(4, 4, tile);
      const p = at(4, 4);
      expect(t.burnTile(p.x, p.y)).toBe(true);
      expect(t.tileAt(p.x, p.y)).toBe(TILE.EMPTY);
    });

    it('burns a whole oak from the quarter the arrow hit', () => {
      const t = blank();
      for (const [r, c] of [[4, 4], [4, 5], [5, 4], [5, 5]]) t.map.set(r!, c!, TILE.OAK);
      const p = at(4, 5);
      expect(t.burnTile(p.x, p.y)).toBe(true);
      for (const [r, c] of [[4, 4], [4, 5], [5, 4], [5, 5]]) expect(t.map.get(r!, c!)).toBe(TILE.EMPTY);
    });

    it('does not catch rock, the one exception a blast does not make', () => {
      const t = blank();
      t.map.set(4, 4, TILE.ROCK);
      const p = at(4, 4);
      expect(t.burnTile(p.x, p.y)).toBe(false);
      expect(t.tileAt(p.x, p.y)).toBe(TILE.ROCK);
    });

    it('leaves open ground and water alone, and says nothing burned', () => {
      const t = blank();
      const p = at(4, 4);
      expect(t.burnTile(p.x, p.y)).toBe(false);
      t.map.set(5, 5, TILE.WATER);
      const w = at(5, 5);
      expect(t.burnTile(w.x, w.y)).toBe(false);
      expect(t.tileAt(w.x, w.y)).toBe(TILE.WATER);
    });

    it('only ever takes the one tile, not a radius', () => {
      const t = blank();
      for (let dc = -1; dc <= 1; dc++) t.map.set(4, 4 + dc, TILE.TREE);
      const p = at(4, 4);
      t.burnTile(p.x, p.y);
      expect(t.tileAt(at(4, 3).x, at(4, 3).y)).toBe(TILE.TREE);
      expect(t.tileAt(at(4, 5).x, at(4, 5).y)).toBe(TILE.TREE);
    });

    it.each([
      ['a hut', TILE.HUT],
      ['a tree', TILE.TREE],
    ])('burns %s on a maze not at all, and says so', (_name, tile) => {
      // Something that burns anywhere else, planted on a maze: a carved maze is
      // only rock and open ground, which would refuse to burn on its own and
      // would prove nothing about MAP_RULES.
      const t = blank('maze');
      t.map.set(4, 4, tile);
      const p = at(4, 4);
      expect(t.burnTile(p.x, p.y)).toBe(false);
      expect(t.tileAt(p.x, p.y)).toBe(tile);
    });

    it('leaves a whole carved maze alone under a fire arrow on every tile', () => {
      const t = Terrain.fromSeed(4242, flat, 'maze');
      const before = copyOf(t.map.grid);
      for (let r = 0; r < MAP_ROWS; r++) {
        for (let c = 0; c < MAP_COLS; c++) {
          const p = at(r, c);
          expect(t.burnTile(p.x, p.y)).toBe(false);
        }
      }
      expect(t.map.grid).toEqual(before);
    });
  });

  describe('drowning', () => {
    it('sinks a thrown thing in water', () => {
      const t = blank();
      t.map.set(3, 3, TILE.WATER);
      expect(t.drowns(3 * TILE_SIZE + 4, 3 * TILE_SIZE + 4)).toBe(true);
    });

    it('does not sink one on open ground or on rock', () => {
      const t = blank();
      t.map.set(3, 3, TILE.ROCK);
      expect(t.drowns(3 * TILE_SIZE + 4, 3 * TILE_SIZE + 4)).toBe(false);
      expect(t.drowns(100, 100)).toBe(false);
    });
  });
});

describe('pickSpawns', () => {
  const terrain = () => Terrain.fromSeed(20260810, flat);

  it('gives one spawn per seat', () => {
    expect(pickSpawns(terrain(), 3)).toHaveLength(3);
  });

  it('puts every seat somewhere it can stand', () => {
    const t = terrain();
    for (const s of pickSpawns(t, 4)) expect(t.walkable(s.x, s.y)).toBe(true);
  });

  it('keeps the two sides apart, so nobody starts inside the other team', () => {
    const [a, b] = pickSpawns(terrain(), 2);
    expect(Math.abs(a!.x - b!.x)).toBeGreaterThan(MAP_COLS * TILE_SIZE * 0.4);
  });

  it('gives every seat its own spot in a full four-player match', () => {
    const spots = pickSpawns(terrain(), 4).map((s) => `${s.x},${s.y}`);
    expect(new Set(spots).size).toBe(4);
  });

  it('is the same on both machines, given the same map', () => {
    expect(pickSpawns(terrain(), 4)).toEqual(pickSpawns(terrain(), 4));
  });

  it('walks out of a blocked anchor rather than spawning inside rock', () => {
    const t = blank();
    // Bury the first anchor's tile and its whole neighbourhood.
    const col = Math.floor(0.18 * MAP_COLS);
    const row = Math.floor(0.28 * MAP_ROWS);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      t.map.set(row + dr, col + dc, TILE.ROCK);
    }
    const [spawn] = pickSpawns(t, 1);
    expect(t.walkable(spawn!.x, spawn!.y)).toBe(true);
  });
});
