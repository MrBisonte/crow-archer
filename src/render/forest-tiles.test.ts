/**
 * The forest tiles read as data: a 16x16 array of colour strings per tile.
 *
 * Each test pins one fact the art depends on that a later pass can quietly
 * break: a look that stops being reachable by seed, a pond bank that shows on a
 * side facing more water, a seam line that comes back and draws the tile grid,
 * a ragged edge that goes straight, or front grass that climbs over a body.
 */

import { describe, expect, it } from 'vitest';

import { TILE, type TileId } from '../sim/tilemap';
import {
  GRASS,
  MEADOW_BASE,
  ROCK_SHAPES,
  TREE_LOOKS,
  WATER_BODY,
  paintAsh,
  paintFlowers,
  paintForestGround,
  paintForestRock,
  paintForestTree,
  paintMeadow,
  paintOak,
  paintPath,
  paintTallGrass,
  paintTallGrassFront,
  paintWater,
  rockShape,
  treeLook,
} from './forest-tiles';
import { countFilled } from './grid-testkit';
import { makePixelGrid, type PixelGrid } from './pixel-grid';
import { BANK_PX, FRONT_ROWS, QUARTERS, openSides, quarterOf, type Quarter, type Side, type TileAt } from './tile-kit';

const N = 16;
/** Real tile seeds, r * 97 + c * 31, walked down the columns of the 55x33 map. */
const SEEDS = Array.from({ length: 400 }, (_, i) => (i % 33) * 97 + Math.floor(i / 33) * 31);

const grid16 = (): PixelGrid => makePixelGrid(N, N);
const paint = (fn: (g: PixelGrid) => void): PixelGrid => { const g = grid16(); fn(g); return g; };
const key = (g: PixelGrid): string => g.map((row) => row.join(',')).join('|');

/** A neighbourhood from a map of offsets to tiles; anything unnamed is `fill`. */
const around = (fill: TileId | undefined, named: Record<string, TileId | undefined> = {}) =>
  (dr: number, dc: number): TileId | undefined => (`${dr},${dc}` in named ? named[`${dr},${dc}`] : fill);

const STEP: Record<Side, string> = { top: '-1,0', right: '0,1', bottom: '1,0', left: '0,-1' };

/** The pixels of one tile edge, outermost line first. */
const edgeLine = (g: PixelGrid, side: Side, depth = 0): (string | null)[] =>
  Array.from({ length: N }, (_, i) => {
    if (side === 'top') return g[depth]![i]!;
    if (side === 'bottom') return g[N - 1 - depth]![i]!;
    if (side === 'left') return g[i]![depth]!;
    return g[i]![N - 1 - depth]!;
  });

describe('forest burnt ground', () => {
  const BURNT = around(TILE.ASH, { '0,-1': TILE.SAPLING });

  it('draws no seam between burnt tiles, a sapling among them', () => {
    for (const seed of SEEDS) {
      const g = paint((q) => paintAsh(q, seed, BURNT));
      for (const side of ['top', 'left'] as const) expect(new Set(edgeLine(g, side)).size).toBe(1);
      expect(edgeLine(g, 'top')[0]).toBe(edgeLine(g, 'bottom')[0]);
    }
  });

  it('lets the grass in along a side that did not burn, never in a straight line', () => {
    const g = paint((q) => paintAsh(q, 31, around(TILE.ASH, { '-1,0': TILE.EMPTY })));
    const reach = Array.from({ length: N }, (_, x) => g.findIndex((row) => row[x] !== GRASS));
    expect(new Set(reach).size).toBeGreaterThan(1);
  });
});

describe('forest trees', () => {
  it('reaches exactly the four looks by seed', () => {
    expect(new Set(SEEDS.map(treeLook))).toEqual(new Set(TREE_LOOKS));
    expect([...TREE_LOOKS].sort()).toEqual(['broadleaf', 'dead', 'pine', 'young']);
  });

  it('paints each look differently', () => {
    const byLook = new Map(TREE_LOOKS.map((look) => [look, SEEDS.find((s) => treeLook(s) === look)!]));
    const keys = TREE_LOOKS.map((look) => key(paint((g) => paintForestTree(g, byLook.get(look)!))));
    expect(new Set(keys).size).toBe(4);
  });
});

describe('forest rocks', () => {
  it('reaches exactly the four boulder shapes by seed, each painted differently', () => {
    expect(new Set(SEEDS.map(rockShape))).toEqual(new Set(ROCK_SHAPES));
    const keys = ROCK_SHAPES.map((shape) =>
      key(paint((g) => paintForestRock(g, SEEDS.find((s) => rockShape(s) === shape)!))));
    expect(new Set(keys).size).toBe(4);
  });
});

describe('the 2x2 oak', () => {
  const OAK = TILE.OAK;
  /** What surrounds each quarter of an oak standing on open grass. */
  const AROUND: Record<Quarter, TileAt> = {
    topLeft: around(TILE.EMPTY, { '0,1': OAK, '1,0': OAK, '1,1': OAK }),
    topRight: around(TILE.EMPTY, { '0,-1': OAK, '1,0': OAK, '1,-1': OAK }),
    bottomLeft: around(TILE.EMPTY, { '-1,0': OAK, '0,1': OAK, '-1,1': OAK }),
    bottomRight: around(TILE.EMPTY, { '-1,0': OAK, '0,-1': OAK, '-1,-1': OAK }),
  };
  it('works out its quarter from the oak tiles above and to the left', () => {
    for (const q of QUARTERS) expect(quarterOf(AROUND[q], OAK)).toBe(q);
  });

  it('paints four different quarters', () => {
    const keys = QUARTERS.map((q) => key(paint((g) => paintOak(g, AROUND[q]))));
    expect(new Set(keys).size).toBe(4);
  });

  it('joins its quarters into one picture: the shared edges continue across', () => {
    const q = Object.fromEntries(QUARTERS.map((name) => [name, paint((g) => paintOak(g, AROUND[name]))]));
    // A canopy straddles the vertical seam, so the two columns either side of
    // it mostly agree. Two separately drawn trees would meet as grass on both.
    const agree = (a: (string | null)[], b: (string | null)[]): number => a.filter((c, i) => c === b[i]).length;
    expect(agree(edgeLine(q.topLeft!, 'right'), edgeLine(q.topRight!, 'left'))).toBeGreaterThan(N / 2);
    expect(edgeLine(q.topLeft!, 'right').filter((c) => c === GRASS).length).toBeLessThan(4);
    expect(edgeLine(q.topLeft!, 'bottom').filter((c) => c === GRASS).length).toBeLessThan(4);
  });
});

describe('the pond bank', () => {
  it('counts a side as land only when it is on the grid and not water', () => {
    const landSides = (at: TileAt): ReadonlySet<Side> => openSides(at, TILE.WATER);
    expect(landSides(around(TILE.WATER, { '-1,0': TILE.EMPTY, '0,1': undefined }))).toEqual(new Set(['top']));
    expect(landSides(around(undefined))).toEqual(new Set());
    expect(landSides(around(TILE.MEADOW))).toEqual(new Set(['top', 'right', 'bottom', 'left']));
  });

  /** Open water with land on the sides named. */
  const landOn = (sides: readonly Side[]): TileAt =>
    around(TILE.WATER, Object.fromEntries(sides.map((s) => [STEP[s], TILE.EMPTY])));

  const SIDE_SETS: Side[][] = [[], ['top'], ['left'], ['top', 'left'], ['right', 'bottom'], ['top', 'right', 'bottom', 'left']];
  it.each(SIDE_SETS.map((s) => [s.join('+') || 'none', s] as const))('shows only on the land-facing sides: %s', (_n, sides) => {
    const g = paint((gr) => paintWater(gr, 5, landOn(sides)));
    for (const side of ['top', 'right', 'bottom', 'left'] as Side[]) {
      const outer = edgeLine(g, side, 0).slice(4, 12);
      if (sides.includes(side)) expect(outer.every((c) => c !== WATER_BODY), side).toBe(true);
      else expect(outer.every((c) => c === WATER_BODY), side).toBe(true);
      // Beyond the band it is open water, but for the corners.
      expect(edgeLine(g, side, BANK_PX).slice(6, 10).every((c) => c === WATER_BODY)).toBe(true);
    }
  });

  it('rounds the outer corner where two bank sides meet, and only there', () => {
    const both = paint((g) => paintWater(g, 5, landOn(['top', 'left'])));
    const ground = paint((g) => paintForestGround(g, 5));
    expect(both[0]!.slice(0, 6)).toEqual(ground[0]!.slice(0, 6));
    const one = paint((g) => paintWater(g, 5, landOn(['top'])));
    expect(one[0]!.slice(0, 6)).not.toEqual(ground[0]!.slice(0, 6));
  });

  it('paints one flat colour with no land around it', () => {
    const g = paint((gr) => paintWater(gr, 5, landOn([])));
    expect(new Set(g.flat())).toEqual(new Set([WATER_BODY]));
  });
});

describe('forest ground', () => {
  it('draws no seam line along the top row or the left column', () => {
    for (const seed of SEEDS.slice(0, 120)) {
      const g = paint((gr) => paintForestGround(gr, seed));
      expect(edgeLine(g, 'top').filter((c) => c === GRASS).length, `seed ${seed}`).toBeGreaterThan(N / 2);
      expect(edgeLine(g, 'left').filter((c) => c === GRASS).length, `seed ${seed}`).toBeGreaterThan(N / 2);
    }
  });

  it('varies from tile to tile, so a field of it does not repeat', () => {
    const keys = new Set(SEEDS.slice(0, 60).map((s) => key(paint((g) => paintForestGround(g, s)))));
    expect(keys.size).toBeGreaterThanOrEqual(58);
  });
});

/** Depth of the run of `colour` from the edge inward, per position along it. */
const depthProfile = (g: PixelGrid, side: Side, colour: string): number[] =>
  Array.from({ length: N }, (_, i) => {
    let d = 0;
    while (d < N && edgeLine(g, side, d)[i] === colour) d++;
    return d;
  });

describe('meadow and path edges', () => {
  const LUSH_PAINTERS = [['meadow', paintMeadow], ['flowers', paintFlowers], ['tall grass', paintTallGrass]] as const;

  it.each(LUSH_PAINTERS)('%s breaks its edge only where the neighbour is not grass', (_n, painter) => {
    for (const seed of SEEDS.slice(0, 40)) {
      const g = paint((gr) => painter(gr, seed, around(TILE.MEADOW, { [STEP.top]: TILE.EMPTY })));
      expect(edgeLine(g, 'bottom').includes(GRASS), `seed ${seed} bottom`).toBe(false);
      expect(edgeLine(g, 'left').slice(4).includes(GRASS), `seed ${seed} left`).toBe(false);
    }
  });

  it('breaks a meadow edge irregularly, never as a straight line', () => {
    let ragged = 0;
    for (const seed of SEEDS.slice(0, 40)) {
      const g = paint((gr) => paintMeadow(gr, seed, around(TILE.MEADOW, { [STEP.top]: TILE.EMPTY })));
      if (new Set(depthProfile(g, 'top', GRASS)).size >= 2) ragged++;
    }
    expect(ragged).toBe(40);
  });

  it('paints meadow lighter than the grass around it', () => {
    const lum = (hex: string): number => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    expect(lum(MEADOW_BASE)).toBeGreaterThan(lum(GRASS) + 20);
  });

  it('softens a path edge toward the ground beside it, and not toward more path', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const g = paint((gr) => paintPath(gr, seed, around(TILE.PATH, { [STEP.left]: TILE.EMPTY, [STEP.right]: TILE.MEADOW })));
      expect(edgeLine(g, 'left').includes(GRASS), `seed ${seed}`).toBe(true);
      expect(edgeLine(g, 'right').includes(MEADOW_BASE), `seed ${seed}`).toBe(true);
      expect(edgeLine(g, 'top').slice(4, 12).some((c) => c === GRASS || c === MEADOW_BASE)).toBe(false);
    }
  });
});

describe('flowers', () => {
  it('blooms in 2x2 blocks of two or three colours', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const g = paint((gr) => paintFlowers(gr, seed, around(TILE.FLOWERS)));
      const hues = new Set<string>();
      for (let y = 0; y < N - 1; y++)
        for (let x = 0; x < N - 1; x++) {
          const block = [g[y]![x], g[y]![x + 1], g[y + 1]![x], g[y + 1]![x + 1]];
          // A bloom is its base colour in three cells and its highlight top-left.
          if (block[1] === block[2] && block[2] === block[3] && block[0] !== block[1] && isBloom(block[1]!)) hues.add(block[1]!);
        }
      expect(hues.size, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(hues.size, `seed ${seed}`).toBeLessThanOrEqual(3);
    }
  });
});

/** Bloom colours are the only saturated non-green pixels on a flower tile. */
const isBloom = (hex: string): boolean => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r! > 100 || b! > 100 || (r! > g! && r! > 80);
};

describe('tall grass in front of a body', () => {
  it('paints only the lower rows, and covers at most two fifths of them', () => {
    for (const seed of SEEDS.slice(0, 120)) {
      const g = paint((gr) => paintTallGrassFront(gr, seed));
      expect(countFilled(g.slice(0, N - FRONT_ROWS)), `seed ${seed}`).toBe(0);
      const front = countFilled(g.slice(N - FRONT_ROWS));
      expect(front, `seed ${seed}`).toBeGreaterThan(0);
      expect(front / (FRONT_ROWS * N), `seed ${seed}`).toBeLessThanOrEqual(0.4);
    }
  });
});
