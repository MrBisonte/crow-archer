/**
 * The rules both looks of the maze keep. tiles.test.ts holds the look in use to
 * the rules of every map; the ones here run over both, and add what only the
 * maze has: walls that stand up, and stone laid across tiles.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { Terrain } from '../sim/arena-map';
import { noiseFor } from '../sim/noise';
import { TILE, tilePassable, type TileId, type TileMap } from '../sim/tilemap';
import { BRICK_FRONTS, brickFront, MAZE_LOOK_A } from './maze-look-a';
import { BONE_FRONTS, boneFront, MAZE_LOOK_B } from './maze-look-b';
import { capField, CAP_ROWS, flagstones, FRONT_TOP, lineReach, MOST_FILLS, showsFront, thrifty } from './maze-parts';
import { MAZE_THEME } from './maze-tiles';
import { luma, makePixelGrid, setPixel, type PixelGrid } from './pixel-grid';
import { FRONT_ROWS, hash01, paintTile, TILE_GRID as N, type TileAt, type TilePainter, type TileSite, type TileTheme } from './tile-kit';

const LOOKS: readonly (readonly [string, TileTheme])[] = [['A', MAZE_LOOK_A], ['B', MAZE_LOOK_B]];

const EVERY_TILE = Object.values(TILE) as TileId[];

/** Real mazes, as a run carves them. */
const MAZES: readonly TileMap[] = [7, 21].map((seed) => Terrain.fromSeed(seed, noiseFor, 'maze').map);

const siteOf = (map: TileMap, row: number, col: number): TileSite =>
  ({ seed: row * 97 + col * 31, row, col, at: (dr, dc) => map.get(row + dr, col + dc) });

/** Every site of the test mazes that holds one kind of tile. */
const sitesOf = (tile: TileId): TileSite[] => MAZES.flatMap((map) => {
  const out: TileSite[] = [];
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) if (map.get(r, c) === tile) out.push(siteOf(map, r, c));
  return out;
});

const painted = (paint: TilePainter, site: TileSite): PixelGrid => {
  const grid = makePixelGrid(N, N);
  paint(grid, site);
  return grid;
};

/** What a tile costs to blit, counted at the canvas. */
function fillsOf(paint: TilePainter, site: TileSite): number {
  let fills = 0;
  const ctx = { fillStyle: '', fillRect: () => { fills++; } };
  paintTile(ctx as unknown as CanvasRenderingContext2D, 0, 0, 32, paint, site);
  return fills;
}

/** A neighbourhood of one kind, except the offsets named. */
const around = (fill: TileId | undefined, named: Record<string, TileId | undefined> = {}): TileAt =>
  (dr, dc) => (`${dr},${dc}` in named ? named[`${dr},${dc}`] : fill);

const rowLuma = (grid: PixelGrid, y: number): number => grid[y]!.reduce((sum, c) => sum + luma(c!), 0) / N;

describe.each(LOOKS)('look %s of the maze', (_name, look) => {
  it('has a painter for exactly the tile kinds there are', () => {
    expect(new Set(Object.keys(look.tiles).map(Number))).toEqual(new Set(EVERY_TILE));
  });

  it('paints every tile of a carved maze whole, in canvas colours, inside the fill budget', () => {
    for (const map of MAZES)
      for (let r = 0; r < map.rows; r++)
        for (let c = 0; c < map.cols; c++) {
          const paint = look.tiles[map.get(r, c)!]!, site = siteOf(map, r, c);
          expect(fillsOf(paint, site), `tile ${r},${c}`).toBeLessThan(80);
          const cells = painted(paint, site).flat();
          expect(cells.every((x) => x !== null && /^#[0-9a-f]{6}$/i.test(x)), `tile ${r},${c}`).toBe(true);
        }
  });

  it.each(EVERY_TILE)('paints tile %i whole and inside the budget with anything around it', (tile) => {
    const hoods = [around(undefined), around(TILE.EMPTY), around(TILE.ROCK), around(tile), around(TILE.EMPTY, { '-1,0': TILE.ROCK, '0,-1': tile })];
    for (let i = 0; i < 40; i++)
      for (const at of hoods) {
        const site = { seed: i * 131 + 7, row: i % 9, col: i % 13, at };
        expect(fillsOf(look.tiles[tile]!, site), `seed ${site.seed}`).toBeLessThan(80);
        expect(painted(look.tiles[tile]!, site).flat()).not.toContain(null);
      }
  });

  it('draws in front of a body only over the lower rows of a tile that is walked on', () => {
    expect(Object.keys(look.tops).map(Number)).toEqual([TILE.TALL_GRASS]);
    for (const [tile, top] of Object.entries(look.tops)) {
      expect(tilePassable(Number(tile) as TileId)).toBe(true);
      for (let seed = 0; seed < 60; seed++) {
        const grid = painted(top, { seed, row: 3, col: 5, at: around(TILE.EMPTY) });
        expect(grid.flat().some((c) => c !== null)).toBe(true);
        expect(grid.slice(0, N - FRONT_ROWS).flat().filter((c) => c !== null)).toEqual([]);
      }
    }
  });

  it('keeps sapling, ash and tree apart, and starts open water in the live colour', () => {
    const site: TileSite = { seed: 5, row: 1, col: 1, at: around(TILE.EMPTY) };
    const [sapling, ash, tree] = [TILE.SAPLING, TILE.ASH, TILE.TREE].map((t) => painted(look.tiles[t]!, site));
    expect(sapling).not.toEqual(ash);
    expect(sapling).not.toEqual(tree);
    const water = painted(look.tiles[TILE.WATER]!, { ...site, at: around(TILE.WATER) });
    expect(new Set(water.flat())).toEqual(new Set([look.live.waterBase[0]]));
  });

  it('shows the front of a wall only where floor lies below it', () => {
    const wall = look.tiles[TILE.ROCK]!;
    for (let col = 0; col < 40; col++) {
      const at = (below: TileId): TileAt => around(TILE.EMPTY, { '0,-1': TILE.ROCK, '0,1': TILE.ROCK, '1,0': below, '1,-1': below, '1,1': below });
      const front = painted(wall, { seed: col * 31, row: 6, col, at: at(TILE.EMPTY) });
      const top = painted(wall, { seed: col * 31, row: 6, col, at: at(TILE.ROCK) });
      // The row under the lip lies in its shadow, but for the roots and moss that hang through it.
      const inShadow = (grid: PixelGrid): number => grid[FRONT_TOP]!.filter((c) => luma(c!) < 30).length;
      expect(inShadow(front), `col ${col}`).toBeGreaterThanOrEqual(N / 4);
      expect(inShadow(top), `col ${col}`).toBe(0);
      expect(rowLuma(front, CAP_ROWS - 1), `col ${col}`).toBeGreaterThan(rowLuma(front, FRONT_TOP + 1));
    }
  });

  it('keeps every wall lighter on top than the floor is anywhere', () => {
    const mean = (grid: PixelGrid, rows: number): number =>
      Array.from({ length: rows }, (_, y) => rowLuma(grid, y)).reduce((a, b) => a + b, 0) / rows;
    // The outer tile of the rim fades into the dark on purpose.
    const inner = sitesOf(TILE.ROCK).filter((s) => s.row > 1 && s.col > 1 && s.row < 31 && s.col < 53);
    const darkestTop = Math.min(...inner.map((s) => mean(painted(look.tiles[TILE.ROCK]!, s), CAP_ROWS)));
    const lightestFloor = Math.max(...sitesOf(TILE.EMPTY).map((s) => mean(painted(look.tiles[TILE.EMPTY]!, s), N)));
    expect(darkestTop).toBeGreaterThan(lightestFloor * 1.3);
  });

  it('draws no seam along the top row or the left column of its floor tiles', () => {
    const rows = new Array<number>(N).fill(0), cols = new Array<number>(N).fill(0);
    // With no wall near: the contact shade of one darkens those very cells.
    for (const s of sitesOf(TILE.EMPTY))
      painted(look.tiles[TILE.EMPTY]!, { ...s, at: around(TILE.EMPTY) }).forEach((row, y) => row.forEach((c, x) => { rows[y]! += luma(c!); cols[x]! += luma(c!); }));
    // Joints run through every line now and then; a seam would make the first
    // line the darkest or the lightest of all.
    for (const [first, ...rest] of [rows, cols]) {
      expect(first).toBeGreaterThan(Math.min(...rest) * 0.98);
      expect(first).toBeLessThan(Math.max(...rest) * 1.02);
    }
  });

  it('darkens the floor against the wall above it and the wall on its left', () => {
    const floor = look.tiles[TILE.EMPTY]!;
    const lit = painted(floor, { seed: 3, row: 4, col: 4, at: around(TILE.EMPTY) });
    const above = painted(floor, { seed: 3, row: 4, col: 4, at: around(TILE.EMPTY, { '-1,0': TILE.ROCK }) });
    const left = painted(floor, { seed: 3, row: 4, col: 4, at: around(TILE.EMPTY, { '0,-1': TILE.ROCK }) });
    expect(rowLuma(above, 0)).toBeLessThan(rowLuma(lit, 0) * 0.7);
    expect(luma(left[9]![0]!)).toBeLessThan(luma(lit[9]![0]!) * 0.9);
  });

  it.each([TILE.HUT, TILE.OAK])('builds the 2x2 object %i from four quarters no seed can change', (tile) => {
    const quarter = (dr: number, dc: number, seed: number): PixelGrid => {
      const at: TileAt = (r, c) => (r + dr >= 0 && r + dr < 2 && c + dc >= 0 && c + dc < 2 ? tile : TILE.EMPTY);
      return painted(look.tiles[tile]!, { seed, row: 4 + dr, col: 4 + dc, at });
    };
    const four = [[0, 0], [0, 1], [1, 0], [1, 1]] as const;
    expect(new Set(four.map(([r, c]) => JSON.stringify(quarter(r, c, 1)))).size).toBe(4);
    for (const [r, c] of four) expect(quarter(r, c, 1)).toEqual(quarter(r, c, 999));
  });
});

describe('what the fronts of the walls carry', () => {
  const fronts = sitesOf(TILE.ROCK).filter((s) => showsFront(s.at));

  it('reaches every brick front and every bone front in carved mazes', () => {
    expect(new Set(fronts.map(brickFront))).toEqual(new Set(BRICK_FRONTS));
    expect(new Set(fronts.map(boneFront))).toEqual(new Set(BONE_FRONTS));
  });

  it('never stands two niches side by side', () => {
    for (const s of fronts) {
      const next: TileSite = { ...s, col: s.col + 1, seed: s.seed + 31 };
      const bone = [boneFront(s), boneFront(next)];
      if (bone.includes('bones')) continue;
      expect(bone, `tile ${s.row},${s.col}`).toContain('plain');
    }
  });

  it('meets a gutter that runs into the wall with a drain', () => {
    const at = around(TILE.EMPTY, { '1,0': TILE.PATH, '0,-1': TILE.ROCK, '0,1': TILE.ROCK });
    for (let col = 0; col < 30; col++) expect(brickFront({ seed: col, row: 2, col, at })).toBe('drain');
  });
});

describe('masonry across tiles', () => {
  it('lays the same flagstone on both sides of a tile border', () => {
    const flags = { w: 12, h: 9, gap: 1.5, salt: 71 };
    for (let col = 0; col < 20; col++) {
      const here = flagstones(flags, { seed: 0, row: 3, col, at: around(TILE.EMPTY) });
      const right = flagstones(flags, { seed: 0, row: 3, col: col + 1, at: around(TILE.EMPTY) });
      for (let y = 0; y < N; y++) expect(here(N, y)).toEqual(right(0, y));
    }
  });

  it('gives a wall running down an edge against the front beside it, and none against its top', () => {
    // A T: a run across, with a wall leaving it downward.
    const cap = capField(around(TILE.ROCK, { '-1,-1': TILE.EMPTY, '-1,0': TILE.EMPTY, '-1,1': TILE.EMPTY, '1,-1': TILE.EMPTY, '1,1': TILE.EMPTY }));
    expect(cap(-1, CAP_ROWS - 1)).toBe(true);
    expect(cap(-1, CAP_ROWS)).toBe(false);
    expect(cap(0, N - 1)).toBe(true);
    expect(cap(5, N)).toBe(true);
    expect(cap(5, -1)).toBe(false);
  });

  it('runs the path to every side it goes on through, and to no other', () => {
    const bend = { up: true, right: true, down: false, left: false };
    expect(lineReach(bend, 7, 0)).toBeLessThan(1);
    expect(lineReach(bend, 15, 7)).toBeLessThan(1);
    expect(lineReach(bend, 7, 15)).toBeGreaterThan(7);
    expect(lineReach(bend, 0, 7)).toBeGreaterThan(7);
  });
});

describe('the fill budget', () => {
  const site: TileSite = { seed: 1, row: 0, col: 0, at: around(TILE.EMPTY) };

  it('takes specks off a tile that is over it, and leaves no hole', () => {
    const noise: TilePainter = (grid) => {
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) setPixel(grid, x, y, ['#101010', '#202020', '#303030'][Math.floor(hash01(y * N + x, 1) * 3)]!);
    };
    expect(fillsOf(noise, site)).toBeGreaterThan(80);
    expect(fillsOf(thrifty(noise), site)).toBeLessThanOrEqual(MOST_FILLS);
    expect(painted(thrifty(noise), site).flat()).not.toContain(null);
  });

  it('leaves a tile inside it exactly as painted', () => {
    const plain: TilePainter = (grid) => {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) setPixel(grid, x, y, x === 3 && y === 4 ? '#ffffff' : '#101010');
    };
    expect(painted(thrifty(plain), site)).toEqual(painted(plain, site));
  });
});

describe('the two looks', () => {
  it('stand alone, so either file can be deleted by itself', () => {
    for (const [own, other] of [['a', 'b'], ['b', 'a']] as const) {
      const source = readFileSync(new URL(`./maze-look-${own}.ts`, import.meta.url), 'utf8');
      expect(source).not.toMatch(new RegExp(`'\\./(maze-look-${other}|maze-tiles|castle-tiles)'`));
    }
  });

  it('are two designs, and the game uses one of them', () => {
    expect(LOOKS.map(([, look]) => look)).toContain(MAZE_THEME);
    for (const tile of EVERY_TILE) {
      const site: TileSite = { seed: 12, row: 3, col: 4, at: around(TILE.EMPTY) };
      expect(painted(MAZE_LOOK_A.tiles[tile]!, site), `tile ${tile}`).not.toEqual(painted(MAZE_LOOK_B.tiles[tile]!, site));
    }
  });
});
