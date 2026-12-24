/**
 * The bastion's two looks read as data, never as a picture.
 *
 * What a later pass can break here without anyone seeing it in the code: a
 * seam line creeps back along every tile, a wall stops standing up, the four
 * tiles of a tower stop being one tower, a variant can no longer be reached, or
 * the ground grows as bright as the bodies on it. There is a test for each, run
 * over both looks, so the look the game does not draw stays whole as well.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { towerSites } from '../sim/bastion-terrain';
import { TILE, tilePassable, type TileId } from '../sim/tilemap';
import { BASTION_LOOK_A, COVER_A, LITTER_A, RUBBLE_A, TOWER_A, TOWER_LOOKS_A } from './bastion-look-a';
import { BASTION_LOOK_B, COVER_B, LITTER_B, RUBBLE_B, TOWER_B, TOWER_LOOKS_B } from './bastion-look-b';
import { castWallShadow, fillsOf, isRampart, mapNoise, patchField, rampartSides, SHADOW, towerLook } from './bastion-parts';
import { BASTION_THEME, paintBastionGround } from './bastion-tiles';
import { gridColours, invalidColours } from './grid-testkit';
import { luma, makePixelGrid, pixelRect, type PixelGrid } from './pixel-grid';
import { FRONT_ROWS, paintTile, TILE_GRID, type TileAt, type TileSite, type TileTheme } from './tile-kit';

const N = TILE_GRID;
const EVERY_TILE = Object.values(TILE) as TileId[];

const LOOKS = [
  { name: 'the limestone keep', theme: BASTION_LOOK_A, rubble: RUBBLE_A, cover: COVER_A, litter: LITTER_A, tower: TOWER_A, towers: TOWER_LOOKS_A },
  { name: 'the timber fort', theme: BASTION_LOOK_B, rubble: RUBBLE_B, cover: COVER_B, litter: LITTER_B, tower: TOWER_B, towers: TOWER_LOOKS_B },
];

const G = TILE.EMPTY, R = TILE.ROCK, H = TILE.HUT, M = TILE.MEADOW, P = TILE.PATH;

/** A site on a small map given as rows of tiles, set at any place on the real one. */
function siteOn(map: readonly (readonly TileId[])[], r: number, c: number, row = r, col = c): TileSite {
  return { seed: row * 97 + col * 31, row, col, at: (dr, dc) => map[r + dr]?.[c + dc] };
}

const paint = (theme: TileTheme, tile: TileId, site: TileSite): PixelGrid => {
  const grid = makePixelGrid(N, N);
  theme.tiles[tile]!(grid, site);
  return grid;
};

const everywhere = (tile: TileId): TileAt => () => tile;

/** The site at (row, col) of an endless field of one kind. */
const field = (tile: TileId, row: number, col: number): TileSite => ({ seed: row * 97 + col * 31, row, col, at: everywhere(tile) });

const meanLuma = (grids: readonly PixelGrid[]): number => {
  const all = grids.flatMap((g) => g.flatMap((r) => r.flatMap((c) => (c ? [luma(c)] : []))));
  return all.reduce((a, b) => a + b, 0) / all.length;
};

/** 60 tiles of open field, spread over the map. */
const SPOTS = Array.from({ length: 60 }, (_, i) => [1 + ((i * 7) % 31), 1 + ((i * 11) % 53)] as const);

/** A corner of everything the bastion places, walls, a tower, patches and the track, so every edge rule is met. */
const YARD: readonly (readonly TileId[])[] = [
  [R, R, R, R, R, R, R, R],
  [R, P, P, P, P, P, M, G],
  [R, G, H, H, R, R, M, M],
  [R, M, H, H, R, R, TILE.TALL_GRASS, G],
  [R, M, G, TILE.FLOWERS, R, R, G, R],
  [R, TILE.TREE, G, M, G, G, R, G],
  [R, G, TILE.WATER, G, TILE.OAK, TILE.OAK, G, G],
  [R, TILE.ASH, TILE.SAPLING, G, TILE.OAK, TILE.OAK, R, R],
];

describe.each(LOOKS)('$name', ({ theme, rubble, cover, litter, tower, towers }) => {
  it('paints every kind of tile there is, and draws a top only over tall grass', () => {
    expect(new Set(Object.keys(theme.tiles).map(Number))).toEqual(new Set(EVERY_TILE));
    expect(Object.keys(theme.tops).map(Number)).toEqual([TILE.TALL_GRASS]);
  });

  // The rules tiles.test.ts holds the look in play to, held over both.
  it('fills every cell of every tile in hex, under 80 fills, the same way twice', () => {
    for (const [r, row] of YARD.entries()) for (const [c, tile] of row.entries())
      for (let k = 0; k < 40; k++) {
        const site = siteOn(YARD, r, c, r + k * 3, c + k * 5);
        const grid = paint(theme, tile, site);
        expect(grid.flat().includes(null), `tile ${tile} at ${r},${c}`).toBe(false);
        expect(invalidColours(grid)).toEqual([]);
        expect(fillsOf(grid), `tile ${tile} at ${r},${c}, place ${k}`).toBeLessThan(80);
        expect(paint(theme, tile, site)).toEqual(grid);
      }
  });

  it('draws the top of tall grass over the lower rows only, on ground that is walked on', () => {
    expect(tilePassable(TILE.TALL_GRASS)).toBe(true);
    for (let seed = 0; seed < 60; seed++) {
      const grid = makePixelGrid(N, N);
      theme.tops[TILE.TALL_GRASS]!(grid, { ...field(TILE.TALL_GRASS, 3, 5), seed });
      expect(grid.flat().some((c) => c !== null)).toBe(true);
      expect(grid.slice(0, N - FRONT_ROWS).flat().every((c) => c === null)).toBe(true);
    }
  });

  it('paints a pool in the colour the live pass starts from', () => {
    expect(new Set(paint(theme, TILE.WATER, field(TILE.WATER, 4, 4)).flat())).toEqual(new Set([theme.live.waterBase[0]]));
  });

  it('draws a sapling as neither the ash it stands on nor the cover it becomes', () => {
    const [ash, sapling, tree] = [TILE.ASH, TILE.SAPLING, TILE.TREE].map((t) => JSON.stringify(paint(theme, t, field(G, 5, 5))));
    expect(sapling).not.toBe(ash);
    expect(sapling).not.toBe(tree);
  });

  // The old floor drew a dark line down the first row and column of every tile.
  // On ground that flows, a border between two tiles changes colour no more
  // often than any line inside one.
  it.each([['open earth', G], ['a wide patch', M]])('shows no seam between tiles of %s', (_name, tile) => {
    const across = Array<number>(N).fill(0), down = Array<number>(N).fill(0);
    for (const [row, col] of SPOTS) {
      const here = paint(theme, tile, field(tile, row, col));
      const left = paint(theme, tile, field(tile, row, col - 1)), above = paint(theme, tile, field(tile, row - 1, col));
      for (let i = 0; i < N; i++)
        for (let k = 0; k < N; k++) {
          if (here[i]![k] !== (k === 0 ? left[i]![N - 1] : here[i]![k - 1])) across[k]!++;
          if (here[k]![i] !== (k === 0 ? above[N - 1]![i] : here[k - 1]![i])) down[k]!++;
        }
    }
    for (const changes of [across, down]) {
      const inside = changes.slice(1).reduce((a, b) => a + b, 0) / (N - 1);
      expect(changes[0]!).toBeLessThan(inside * 1.4);
    }
  });

  it('keeps the open ground far darker than linen and bone, and no patch near them', () => {
    const ground = (tile: TileId): number => meanLuma(SPOTS.map(([r, c]) => paint(theme, tile, field(tile, r, c))));
    expect(ground(G)).toBeLessThan(85);
    expect(ground(P)).toBeLessThan(100);
    expect(ground(M)).toBeLessThan(110);
  });

  it('makes a wall much brighter than the ground beside it', () => {
    const wall = meanLuma(SPOTS.map(([r, c]) => paint(theme, R, field(R, r, c))));
    const ground = meanLuma(SPOTS.map(([r, c]) => paint(theme, G, field(G, r, c))));
    expect(wall - ground).toBeGreaterThan(25);
  });

  it('shows a wall\'s front only where ground lies below it', () => {
    const wall = [[R, R, R], [R, R, R], [R, R, R]];
    const foot = [[R, R, R], [R, R, R], [G, G, G]];
    const grassFoot = [[R, R, R], [R, R, R], [M, M, M]];
    const lower = (g: PixelGrid): string => JSON.stringify(g.slice(N / 2));
    // At many places, since what stands on the walk alone would tell some of them apart.
    for (const [row, col] of SPOTS) {
      const at = (map: readonly (readonly TileId[])[]): PixelGrid => paint(theme, R, siteOn(map, 1, 1, row, col));
      expect(lower(at(foot)), `at ${row},${col}`).not.toBe(lower(at(wall)));
      expect(at(grassFoot)).toEqual(at(foot));
      // A wall's foot stands on the ground: its last row is its darkest.
      expect(meanLuma([[at(foot)[N - 1]!]])).toBeLessThan(meanLuma([at(foot).slice(N / 2, N - 1)]));
    }
  });

  it('puts battlements on a wall\'s open sides and leaves a wall that goes on clear', () => {
    const inner = [[R, R, R], [R, R, R], [R, R, R]];
    const west = [[G, R, R], [G, R, R], [G, R, R]], east = [[R, R, G], [R, R, G], [R, R, G]];
    const side = (map: readonly (readonly TileId[])[], x0: number): string =>
      JSON.stringify(paint(theme, R, siteOn(map, 1, 1, 14, 20)).map((row) => row.slice(x0, x0 + 5)));
    expect(side(west, 0)).not.toBe(side(inner, 0));
    expect(side(west, N - 5)).toBe(side(inner, N - 5));
    expect(side(east, N - 5)).not.toBe(side(inner, N - 5));
    expect(side(east, 0)).toBe(side(inner, 0));
  });

  it('can reach every loose rock and every piece of cover by seed', () => {
    const holds = (grid: PixelGrid, art: PixelGrid, oy: number): boolean =>
      art.every((row, y) => row.every((c, x) => c === null || c === SHADOW || grid[y + oy]?.[x] === c));
    for (const [tile, arts, oy] of [[R, rubble, 1], [TILE.TREE, cover, 0]] as const) {
      const drawn = Array.from({ length: 80 }, (_, seed) => paint(theme, tile, { ...field(G, 6, 6), seed }));
      arts.forEach((art, i) => expect(drawn.some((g) => holds(g, art, oy)), `variant ${i} of tile ${tile}`).toBe(true));
    }
  });

  it('scatters litter in more ways than there are pieces, all of them reached', () => {
    const drawn = Array.from({ length: 300 }, (_, seed) => paint(theme, TILE.FLOWERS, { ...field(G, 6, 6), seed }));
    const holdsAt = (g: PixelGrid, art: PixelGrid, ox: number, oy: number): boolean =>
      art.every((row, y) => row.every((c, x) => c === null || c === SHADOW || g[y + oy]?.[x + ox] === c));
    litter.forEach((art, i) => {
      const seen = drawn.some((g) => [1, 2, 3, 4].some((ox) => [1, 2, 3].some((oy) => holdsAt(g, art, ox, oy))));
      expect(seen, `piece ${i}`).toBe(true);
    });
    expect(new Set(drawn.map((g) => JSON.stringify(g))).size).toBeGreaterThan(litter.length * 3);
  });

  it('joins the four quarters of a tower into the one drawing, whatever its look', () => {
    const map = [[G, G, G, G], [G, H, H, G], [G, H, H, G], [G, G, G, G]];
    for (let look = 0; look < towers; look++) {
      const whole = tower(look);
      const quarters = [[1, 1], [1, 2], [2, 1], [2, 2]].map(([r, c]) => paint(theme, H, siteOn(map, r!, c!, r! + look + towers - 1, c! + 2)));
      whole.forEach((row, y) => row.forEach((c, x) => {
        if (c === null || c === SHADOW) return;
        const q = quarters[(y < N ? 0 : 2) + (x < N ? 0 : 1)]!;
        if (q[y % N]![x % N] !== c) expect.fail(`look ${look}: cell ${x},${y} is ${q[y % N]![x % N]}, not ${c}`);
      }));
    }
  });

  it('opens the tower\'s door across its two southern tiles', () => {
    for (let look = 0; look < towers; look++) {
      const row = tower(look)[26]!, frame = row[13];
      // The frame closes the door at both ends, three columns either side of the seam.
      expect(row[18], `look ${look}`).toBe(frame);
      for (const x of [14, 15, 16, 17]) expect(row[x], `look ${look}, column ${x}`).not.toBe(frame);
    }
  });

  it('draws a different tower at every site of the siege', () => {
    const looks = towerSites(33, 55).map(({ row, col }) =>
      towerLook({ ...field(G, row, col), at: (dr, dc) => (dr >= 0 && dr < 2 && dc >= 0 && dc < 2 ? H : G) }, towers));
    expect(new Set(looks).size).toBe(looks.length);
    expect(new Set(Array.from({ length: towers }, (_, i) => JSON.stringify(tower(i)))).size).toBe(towers);
  });

  it('builds its walls and its towers out of the same material', () => {
    const wall = gridColours(paint(theme, R, siteOn([[R, R, G], [R, R, G], [R, R, G]], 1, 1, 14, 20)));
    const built = gridColours(tower(0));
    expect([...wall].filter((c) => built.has(c)).length).toBeGreaterThan(2);
  });
});

describe('rampart or rubble', () => {
  const at = (map: readonly (readonly TileId[])[], r: number, c: number): TileAt => siteOn(map, r, c).at;

  it('takes rock that fills a 2x2 block for a rampart, and a lone rock or a pair for rubble', () => {
    const barrier = [[G, G, G, G], [G, R, R, G], [G, R, R, G], [G, G, G, G]];
    expect(isRampart(at(barrier, 1, 1))).toBe(true);
    expect(isRampart(at(barrier, 2, 2))).toBe(true);
    expect(isRampart(at([[G, G, G], [G, R, G], [G, G, G]], 1, 1))).toBe(false);
    expect(isRampart(at([[G, G, G, G], [G, R, R, G], [G, G, G, G]], 1, 1))).toBe(false);
    expect(isRampart(at([[G, G, G, G], [G, R, R, G], [G, G, R, G], [G, G, G, G]], 1, 2))).toBe(false);
  });

  it('takes the one-tile rim of the map for a rampart, open only toward the field', () => {
    const rim = [[R, R, R], [R, G, G], [R, G, G]];
    expect(isRampart(at(rim, 0, 1))).toBe(true);
    expect(rampartSides(at(rim, 0, 1))).toEqual({ top: false, right: false, bottom: true, left: false });
    expect(rampartSides(at(rim, 1, 0))).toEqual({ top: false, right: true, bottom: false, left: false });
  });

  it('keeps the front of a wall whose foot has loose rock lying against it', () => {
    const map = [[R, R, R, R], [R, R, R, R], [G, R, G, G], [G, G, G, G]];
    expect(rampartSides(at(map, 1, 1)).bottom).toBe(true);
  });
});

describe('ground that ignores the tile grid', () => {
  it('reads the same noise from both sides of a border', () => {
    const here = mapNoise(field(G, 5, 5), 9, 1, 1.6), right = mapNoise(field(G, 5, 6), 9, 1, 1.6), below = mapNoise(field(G, 6, 5), 9, 1, 1.6);
    for (let i = 0; i < N; i++) {
      expect(here(N, i)).toBeCloseTo(right(0, i), 10);
      expect(here(i, N)).toBeCloseTo(below(i, 0), 10);
    }
  });

  it('draws one outline for a patch, whichever tile paints it', () => {
    const map = [[G, M, G, G], [M, M, G, M], [G, M, M, G], [G, G, G, G]];
    const isM = (t: TileId | undefined): boolean => t === M;
    const inside = (r: number, c: number) => patchField(siteOn(map, r, c).at, isM);
    for (let i = 0; i < N; i++) {
      expect(inside(1, 1)(N, i)).toBeCloseTo(inside(1, 2)(0, i), 10);
      expect(inside(1, 1)(i, N)).toBeCloseTo(inside(2, 1)(i, 0), 10);
    }
  });

  it('runs a patch up to a wall instead of drawing back from it', () => {
    const map = [[R, R, R], [M, M, M], [M, M, M]];
    expect(patchField(siteOn(map, 1, 1).at, (t) => t === M)(8, 0)).toBe(1);
    // Where the patch ends beside a wall, it ends at the same column all the way up to it.
    const ends = patchField(siteOn([[R, R, R], [M, M, G], [M, M, G]], 1, 1).at, (t) => t === M);
    for (let y = 0; y < N; y++) expect(ends(N - 1, y)).toBeCloseTo(ends(N - 1, N / 2), 10);
  });
});

describe('the shadow of a wall', () => {
  const shaded = (map: readonly (readonly TileId[])[]): PixelGrid => {
    const grid = makePixelGrid(N, N);
    pixelRect(grid, 0, 0, N, N, '#808080');
    castWallShadow(grid, siteOn(map, 1, 1).at);
    return grid;
  };

  it('falls below a wall and to its right, and not on the lit side', () => {
    expect(luma(shaded([[R, R, R], [G, G, G], [G, G, G]])[1]![8]!)).toBeLessThan(90);
    expect(luma(shaded([[R, G, G], [R, G, G], [R, G, G]])[8]![1]!)).toBeLessThan(90);
    expect(luma(shaded([[G, G, R], [G, G, R], [G, G, R]])[8]![N - 3]!)).toBeCloseTo(128, 5);
  });

  it('is not thrown by one loose rock', () => {
    expect(new Set(shaded([[G, R, G], [G, G, G], [G, G, G]]).flat())).toEqual(new Set(['#808080']));
  });
});

describe('the look in play', () => {
  it('can be dropped by deleting its file: neither look knows the other', () => {
    const source = (look: string): string => readFileSync(new URL(`./bastion-look-${look}.ts`, import.meta.url), 'utf8');
    expect(source('a')).not.toContain("'./bastion-look-b'");
    expect(source('b')).not.toContain("'./bastion-look-a'");
  });

  it('is one of the two, whole', () => {
    expect(LOOKS.map((l) => l.theme)).toContain(BASTION_THEME);
  });

  it('hands the guards\' contrast test the floor the game draws', () => {
    const grid = makePixelGrid(N, N);
    paintBastionGround(grid, 87);
    expect(grid).toEqual(paint(BASTION_THEME, G, { seed: 87, row: 2, col: 7, at: everywhere(G) }));
  });
});

describe('the fill count', () => {
  it('agrees with the rects the blit really draws', () => {
    for (const { theme } of LOOKS)
      for (const [r, row] of YARD.entries()) for (const [c, tile] of row.entries()) {
        let fills = 0;
        const site = siteOn(YARD, r, c);
        const ctx = { fillStyle: '', fillRect: () => { fills++; } } as unknown as CanvasRenderingContext2D;
        paintTile(ctx, 0, 0, 32, theme.tiles[tile]!, site);
        expect(fillsOf(paint(theme, tile, site)), `tile ${tile}`).toBe(fills);
      }
  });
});
