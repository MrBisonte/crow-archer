/**
 * Both looks of the cavern read as data: a 16x16 array of colour strings per
 * tile. tiles.test.ts holds the shipped look to the rules of every map; this
 * file holds both looks to them, and pins what a cave needs besides: one rock
 * mass under any neighbours, a front only where floor lies below, edges that
 * run on from tile to tile, and no trace of the tile grid.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { MAP_GEN } from '../sim/arena-map';
import { mulberry32 } from '../sim/rng';
import { TILE, tilePassable, type TileId } from '../sim/tilemap';
import { CAVERN_LOOK_A } from './cavern-look-a';
import { CAVERN_LOOK_B } from './cavern-look-b';
import {
  FILL_BUDGET, fillsOf, groundTones, massOf, pathExits, remembered, settle, smoothNoise, standsAlone, thrifty, type Outline,
} from './cavern-parts';
import { CAVERN_THEME } from './cavern-tiles';
import { luma, makePixelGrid, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import { BANK_PX, FRONT_ROWS, paintTile, TILE_GRID, type TileAt, type TileSite, type TileTheme } from './tile-kit';

const N = TILE_GRID;
const EVERY_TILE = Object.values(TILE) as TileId[];
const LOOKS: readonly (readonly [string, TileTheme])[] = [['A', CAVERN_LOOK_A], ['B', CAVERN_LOOK_B]];

/** A neighbourhood from a map of offsets to tiles; anything unnamed is `fill`. */
const around = (fill: TileId | undefined, named: Record<string, TileId | undefined> = {}): TileAt =>
  (dr, dc) => (`${dr},${dc}` in named ? named[`${dr},${dc}`] : fill);

const siteAt = (row: number, col: number, at: TileAt): TileSite => ({ seed: row * 97 + col * 31, row, col, at });

const paint = (look: TileTheme, tile: TileId, site: TileSite): PixelGrid => {
  const g = makePixelGrid(N, N);
  look.tiles[tile]!(g, site);
  return g;
};

const key = (g: PixelGrid): string => g.map((row) => row.join(',')).join('|');

const RING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const;

/** Every way rock and floor can lie around one tile. */
const EVERY_RING: readonly TileAt[] = Array.from({ length: 256 }, (_, bits) =>
  around(undefined, Object.fromEntries(RING.map(([dr, dc], i) => [`${dr},${dc}`, bits & (1 << i) ? TILE.ROCK : TILE.EMPTY]))));

/** A real cavern, and a site for each of its tiles. */
function cavern(seed: number): { tile: TileId; site: TileSite }[] {
  const grid = MAP_GEN.cavern.generate(33, 55, mulberry32(seed), null);
  return grid.flatMap((line, row) => line.map((tile, col) => ({ tile, site: siteAt(row, col, (dr, dc) => grid[row + dr]?.[col + dc]) })));
}

/** How many rects the real blit spends on a tile. */
function fillsOnCanvas(look: TileTheme, tile: TileId, site: TileSite): number {
  let fills = 0;
  const ctx = { fillStyle: '', fillRect: () => { fills++; } } as unknown as CanvasRenderingContext2D;
  paintTile(ctx, 0, 0, 32, look.tiles[tile]!, site);
  return fills;
}

it('ships look A, and neither look knows the other', () => {
  expect(CAVERN_THEME).toBe(CAVERN_LOOK_A);
  const source = (name: string): string => readFileSync(new URL(`./cavern-look-${name}.ts`, import.meta.url), 'utf8');
  expect(source('a')).not.toContain("from './cavern-look");
  expect(source('b')).not.toContain("from './cavern-look");
});

describe.each(LOOKS)('cavern look %s', (_name, look) => {
  it('has a painter for exactly the tile kinds there are', () => {
    expect(new Set(Object.keys(look.tiles).map(Number))).toEqual(new Set(EVERY_TILE));
  });

  it('fills every cell of every tile of a real map in under 80 rects', () => {
    for (const seed of [1, 2]) {
      for (const { tile, site } of cavern(seed)) {
        expect(paint(look, tile, site).flat().includes(null), `tile ${tile} at ${site.row},${site.col}`).toBe(false);
        expect(fillsOnCanvas(look, tile, site), `tile ${tile} at ${site.row},${site.col}`).toBeLessThan(80);
      }
    }
  });

  it('fills every cell of burnt, regrown and unused kinds too', () => {
    for (const tile of [TILE.ASH, TILE.SAPLING, TILE.HUT, TILE.TREE, TILE.PATH])
      for (let i = 0; i < 60; i++) {
        const site = siteAt(i % 7, i, i % 2 ? around(tile, { '1,0': TILE.EMPTY }) : around(TILE.EMPTY));
        expect(paint(look, tile, site).flat().includes(null)).toBe(false);
        expect(fillsOnCanvas(look, tile, site)).toBeLessThan(80);
      }
  });

  it('draws a rock under any of the 256 rings of neighbours, whole and in budget', () => {
    EVERY_RING.forEach((at, i) => {
      const site = siteAt(3 + (i % 16), 5 + (i >> 4), at);
      expect(paint(look, TILE.ROCK, site).flat().includes(null), `ring ${i}`).toBe(false);
      expect(fillsOnCanvas(look, TILE.ROCK, site), `ring ${i}`).toBeLessThan(80);
    });
  });

  /** Seeds enough to meet every variant, on one spot so only the variant differs. */
  const variants = (tile: TileId, at: TileAt): number =>
    new Set(Array.from({ length: 300 }, (_, seed) => key(paint(look, tile, { seed: seed * 31, row: 4, col: 4, at })))).size;

  it('reaches six kinds of fungus and four lone rocks by seed', () => {
    expect(variants(TILE.TREE, around(TILE.EMPTY))).toBe(6);
    expect(variants(TILE.ROCK, around(TILE.EMPTY))).toBe(4);
  });

  it('reaches at least four variants of whatever else repeats', () => {
    for (const tile of [TILE.EMPTY, TILE.FLOWERS, TILE.TALL_GRASS, TILE.MEADOW, TILE.SAPLING, TILE.ASH])
      expect(variants(tile, around(tile)), `tile ${tile}`).toBeGreaterThanOrEqual(4);
  });

  it('draws in front of a body only over the lower rows of a tile that is walked on', () => {
    for (const [tile, top] of Object.entries(look.tops)) {
      expect(tilePassable(Number(tile) as TileId)).toBe(true);
      for (let seed = 0; seed < 60; seed++) {
        const g = makePixelGrid(N, N);
        top(g, siteAt(seed, 3, around(TILE.EMPTY)));
        expect(g.slice(0, N - FRONT_ROWS).flat().every((c) => c === null)).toBe(true);
        expect(g.flat().some((c) => c !== null)).toBe(true);
      }
    }
  });

  it('draws no seam along the top row or the left column of the floor', () => {
    const mean = (cells: readonly (string | null)[]): number => cells.reduce((sum, c) => sum + luma(c!), 0) / cells.length;
    const top: (string | null)[] = [], left: (string | null)[] = [], all: (string | null)[] = [];
    for (let i = 0; i < 400; i++) {
      const g = paint(look, TILE.EMPTY, siteAt(i % 20, Math.floor(i / 20), around(TILE.EMPTY)));
      top.push(...g[0]!); left.push(...g.map((row) => row[0]!)); all.push(...g.flat());
    }
    expect(Math.abs(mean(top) - mean(all))).toBeLessThan(1);
    expect(Math.abs(mean(left) - mean(all))).toBeLessThan(1);
  });

  it('keeps the floor darker than anything solid that stands on it', () => {
    const brightest = (tile: TileId, i: number): number =>
      Math.max(...paint(look, tile, siteAt(6, i, around(TILE.EMPTY))).flat().map((c) => luma(c!)));
    const meanFloor = paint(look, TILE.EMPTY, siteAt(6, 6, around(TILE.EMPTY))).flat().reduce((s, c) => s + luma(c!), 0) / (N * N);
    expect(meanFloor).toBeLessThan(48);
    for (let i = 0; i < 40; i++) for (const tile of [TILE.TREE, TILE.ROCK]) expect(brightest(tile, i)).toBeGreaterThan(meanFloor + 80);
  });

  it('paints open water flat in the live colour, and leaves the bank to the two outer pixels', () => {
    const open = paint(look, TILE.WATER, siteAt(5, 5, around(TILE.WATER)));
    expect(new Set(open.flat())).toEqual(new Set([look.live.waterBase[0]]));
    const lone = paint(look, TILE.WATER, siteAt(5, 5, around(TILE.EMPTY)));
    const inner = lone.slice(BANK_PX, N - BANK_PX).flatMap((row) => row.slice(BANK_PX, N - BANK_PX));
    expect(new Set(inner)).toEqual(new Set([look.live.waterBase[0]]));
    expect([...lone[0]!, ...lone[N - 1]!].includes(look.live.waterBase[0])).toBe(false);
  });

  const BLOCK: readonly (readonly [number, number, Record<string, TileId>])[] = [
    [0, 0, { '0,1': TILE.OAK, '1,0': TILE.OAK, '1,1': TILE.OAK }], [0, 1, { '0,-1': TILE.OAK, '1,0': TILE.OAK, '1,-1': TILE.OAK }],
    [1, 0, { '-1,0': TILE.OAK, '0,1': TILE.OAK, '-1,1': TILE.OAK }], [1, 1, { '-1,0': TILE.OAK, '0,-1': TILE.OAK, '-1,-1': TILE.OAK }],
  ];
  /** What stands on a block, without its floor: where the bright cells of its four quarters lie. */
  const objectAt = (row: number, col: number): string =>
    BLOCK.map(([dr, dc, named]) => key(paint(look, TILE.OAK, siteAt(row + dr, col + dc, around(TILE.EMPTY, named)))
      .map((line) => line.map((c) => (luma(c!) > 84 ? 'x' : ''))))).join('/');

  it('has three great objects, and draws one of them whole on each block', () => {
    // Quarters that each chose for themselves would give up to 81 mixtures.
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) seen.add(objectAt(2 + (i % 10), 2 + i));
    expect(seen.size).toBe(3);
  });
});

describe('a rock mass', () => {
  const OUTLINE: Outline = { wander: 2, corner: 6, foot: 3, sole: 1, salt: 40 };
  const FLOOR_BELOW = around(TILE.ROCK, { '1,0': TILE.EMPTY, '1,-1': TILE.EMPTY, '1,1': TILE.EMPTY });
  const zones = (site: TileSite): string[] => {
    const mass = massOf(site, OUTLINE);
    return Array.from({ length: N * N }, (_, i) => mass.zone(i % N, Math.floor(i / N)));
  };

  it('shows a front exactly where open floor lies below, over a lit top', () => {
    EVERY_RING.forEach((at, i) => {
      const seen = zones(siteAt(4, 6, at));
      expect(seen.includes('front'), `ring ${i}`).toBe(at(1, 0) !== TILE.ROCK);
      expect(seen.includes('top'), `ring ${i}`).toBe(true);
    });
  });

  it('stands its front seven rows or more in the middle of the tile', () => {
    for (let col = 0; col < 60; col++) {
      const { lip } = massOf(siteAt(4, col, FLOOR_BELOW), OUTLINE);
      for (const row of lip) expect(N - row).toBeGreaterThanOrEqual(7);
    }
  });

  it('fills a tile wholly surrounded by rock, and draws no edge against the rim of the map', () => {
    expect(new Set(zones(siteAt(4, 6, around(TILE.ROCK))))).toEqual(new Set(['top']));
    expect(new Set(zones(siteAt(0, 0, around(undefined))))).toEqual(new Set(['top']));
  });

  it('wanders along its edge, and carries it on into the next tile without a step', () => {
    const top = around(TILE.ROCK, { '-1,0': TILE.EMPTY, '-1,-1': TILE.EMPTY, '-1,1': TILE.EMPTY });
    const edge = (col: number): number[] => {
      const mass = massOf(siteAt(4, col, top), OUTLINE);
      return Array.from({ length: N }, (_, x) => Array.from({ length: N }, (_2, y) => mass.zone(x, y)).indexOf('top'));
    };
    const run = Array.from({ length: 400 }, (_, col) => edge(col)).flat();
    expect(new Set(run).size).toBeGreaterThanOrEqual(3);
    // Compared as rates, because an edge that starts afresh in each tile still
    // steps by two pixels at most: it only does so more often at the seams.
    const steps = (atSeam: boolean): number => {
      const sizes = run.slice(1).map((depth, i) => Math.abs(depth - run[i]!)).filter((_, i) => ((i + 1) % N === 0) === atSeam);
      return sizes.reduce((sum, s) => sum + s, 0) / sizes.length;
    };
    expect(steps(true)).toBeLessThan(steps(false) * 1.6);
  });

  it('counts a rock as alone only with floor on all four sides', () => {
    expect(standsAlone(around(TILE.EMPTY))).toBe(true);
    expect(standsAlone(around(TILE.EMPTY, { '0,1': TILE.ROCK }))).toBe(false);
    expect(standsAlone(around(TILE.EMPTY, { '-1,0': undefined }))).toBe(false);
  });
});

describe('the line of a path', () => {
  it('meets itself across the edge between two tiles', () => {
    for (let col = 0; col < 40; col++) {
      const here = pathExits(siteAt(5, col, around(TILE.EMPTY, { '0,1': TILE.PATH })), 'meander')[0]!;
      const next = pathExits(siteAt(5, col + 1, around(TILE.EMPTY, { '0,-1': TILE.PATH })), 'meander')[0]!;
      expect(here[1]).toBe(next[1]);
      expect(here[1]).toBeGreaterThanOrEqual(3);
      expect(here[1]).toBeLessThanOrEqual(12);
    }
  });

  it('runs on into the rock it ends against, and stops short of open floor', () => {
    const down = { '1,0': TILE.PATH };
    expect(pathExits(siteAt(5, 5, around(TILE.EMPTY, { ...down, '-1,0': TILE.ROCK })), 'straight')).toEqual([[7.5, 15.5], [7.5, -0.5]]);
    expect(pathExits(siteAt(5, 5, around(TILE.EMPTY, down)), 'straight')).toEqual([[7.5, 15.5]]);
  });
});

describe('keeping a tile cheap', () => {
  const GROUND = groundTones(['#101010', '#141414']);

  /** A checkerboard of near-equal ground with a few cells of something bright. */
  const costly = (): PixelGrid => {
    const g = makePixelGrid(N, N);
    pixelRect(g, 0, 0, N, N, '#101010');
    for (let i = 0; i < N * N; i++) if ((i + Math.floor(i / N)) % 2 === 0) setPixel(g, i % N, Math.floor(i / N), '#141414');
    pixelRect(g, 6, 6, 3, 3, '#181818');
    return g;
  };

  it('folds the closest tones until the tile fits, and leaves the object on it alone', () => {
    const g = costly();
    expect(fillsOf(g)).toBeGreaterThan(FILL_BUDGET);
    settle(g, GROUND);
    expect(fillsOf(g)).toBeLessThanOrEqual(FILL_BUDGET);
    // #181818 is as near to #141414 as that is to #101010, but it is no ground.
    expect(g.flat().filter((c) => c === '#181818')).toHaveLength(9);
  });

  it('counts what the real blit draws', () => {
    for (const [, look] of LOOKS)
      for (const { tile, site } of cavern(3).slice(0, 600)) expect(fillsOf(paint(look, tile, site))).toBe(fillsOnCanvas(look, tile, site));
  });

  it('holds every painter of a table to it', () => {
    const held = thrifty({ [TILE.EMPTY]: (grid) => costly().forEach((row, y) => row.forEach((c, x) => setPixel(grid, x, y, c!))) }, GROUND);
    const g = makePixelGrid(N, N);
    held[TILE.EMPTY]!(g, siteAt(0, 0, around(TILE.EMPTY)));
    expect(fillsOf(g)).toBeLessThanOrEqual(FILL_BUDGET);
  });

  it('works a remembered pattern out once per cell, with the same answer', () => {
    let calls = 0;
    const f = (mx: number, my: number): number => { calls++; return smoothNoise(mx, my, 9, 1); };
    const kept = remembered(siteAt(2, 3, around(TILE.EMPTY)), f);
    const first = kept(50, 34);
    expect(kept(50, 34)).toBe(first);
    expect(first).toBe(smoothNoise(50, 34, 9, 1));
    expect(calls).toBe(1);
  });
});
