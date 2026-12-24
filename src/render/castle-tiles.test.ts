/**
 * The castle's tiles read as data, held to the castle's own rules beside the
 * ones tiles.test.ts holds every map to: walls stand up only where floor lies below them, a carpet
 * reaches the door it leads to, and no joint falls on the tile grid.
 */

import { describe, expect, it } from 'vitest';

import { MAP_COLS, MAP_ROWS } from '../sim/arena-map';
import { TILE, type TileId } from '../sim/tilemap';
import { coursesOf, depthInside, flagAt, runnerMember } from './castle-parts';
import { CASTLE_THEME, hangingOf, wreckOf } from './castle-tiles';
import { around, painted, siteAt, variants } from './grid-testkit';
import { luma, type PixelGrid } from './pixel-grid';
import { CAP_ROWS, showsFront, type TileAt } from './tile-kit';

const N = 16;

const row = (g: PixelGrid, y: number): (string | null)[] => [...g[y]!];
const column = (g: PixelGrid, x: number): (string | null)[] => g.map((r) => r[x]!);
const meanLuma = (g: PixelGrid): number => g.flat().reduce((sum, c) => sum + luma(c!), 0) / (N * N);

/** Real seeds: every tile position of the map. */
const SITES = Array.from({ length: MAP_ROWS * MAP_COLS }, (_, i) => [Math.floor(i / MAP_COLS), i % MAP_COLS] as const);
const SEEDS = SITES.map(([r, c]) => r * 97 + c * 31);

describe('the castle theme', () => {
  const { tiles } = CASTLE_THEME;

  describe('variety', () => {
    it('has five lone stones, six pieces of cover, and litter that seldom repeats', () => {
      expect(variants(tiles[TILE.ROCK]!, around(TILE.EMPTY))).toBe(5);
      expect(variants(tiles[TILE.TREE]!, around(TILE.EMPTY))).toBe(6);
      expect(variants(tiles[TILE.FLOWERS]!, around(TILE.EMPTY))).toBeGreaterThan(100);
    });

    it('leaves some wall fronts bare and dresses the rest at least four ways', () => {
      const seen = new Set(SEEDS.map(hangingOf));
      expect(seen).toContain(-1);
      expect(seen.size).toBeGreaterThanOrEqual(5);
    });
  });

  describe('walls', () => {
    /** The dark line under a wall's top, which only a wall with a front has. */
    const hasLip = (g: PixelGrid): boolean =>
      new Set(row(g, CAP_ROWS).slice(1, N - 1)).size === 1 && luma(g[CAP_ROWS]![8]!) < luma(g[CAP_ROWS - 1]![8]!) - 60;

    it('shows a front only where the tile below is not more wall', () => {
      for (const [r, c] of SITES.slice(0, 300)) {
        const over = (below: TileId | undefined): PixelGrid =>
          painted(tiles[TILE.ROCK]!, siteAt(r, c, around(TILE.ROCK, { '1,0': below })));
        expect(hasLip(over(TILE.EMPTY)), `${r},${c} over floor`).toBe(true);
        expect(hasLip(over(TILE.WATER)), `${r},${c} over water`).toBe(true);
        expect(hasLip(over(TILE.ROCK)), `${r},${c} over wall`).toBe(false);
        expect(hasLip(over(undefined)), `${r},${c} on the bottom rim`).toBe(false);
      }
    });

    it('is brighter than any floor, so solid reads at a glance', () => {
      const wall = around(TILE.EMPTY, { '0,1': TILE.ROCK, '0,-1': TILE.ROCK });
      for (const [r, c] of SITES.slice(60, 160))
        expect(meanLuma(painted(tiles[TILE.ROCK]!, siteAt(r, c, wall))))
          .toBeGreaterThan(meanLuma(painted(tiles[TILE.EMPTY]!, siteAt(r, c, around(TILE.EMPTY)))) + 20);
    });
  });

  it.each([TILE.EMPTY, TILE.MEADOW, TILE.FLOWERS, TILE.PATH, TILE.TALL_GRASS])(
    'keeps walked-on tile %i dark enough for a body to stand out', (tile) => {
      for (const [r, c] of SITES.slice(0, 200))
        expect(meanLuma(painted(tiles[tile]!, siteAt(r, c, around(tile)))), `${r},${c}`).toBeLessThan(75);
    });

  it('puts no joint on the tile grid: no line of a tile is a joint on most tiles', () => {
    const joint = '#1d1f24';
    const floors = SITES.map(([r, c]) => painted(tiles[TILE.EMPTY]!, siteAt(r, c, around(TILE.EMPTY))));
    const share = (lineOf: (g: PixelGrid) => (string | null)[]): number =>
      floors.filter((g) => lineOf(g).filter((q) => q === joint).length > N / 2).length / floors.length;
    for (let k = 0; k < N; k++) {
      expect(share((g) => row(g, k)), `row ${k}`).toBeLessThan(0.4);
      expect(share((g) => column(g, k)), `column ${k}`).toBeLessThan(0.4);
    }
    expect(share((g) => row(g, 0))).toBeLessThan(0.15);
    expect(share((g) => column(g, 0))).toBeLessThan(0.15);
  });

  describe('the 2x2 objects', () => {
    const block = (kind: TileId, top: number, left: number): PixelGrid[] =>
      [[0, 0], [0, 1], [1, 0], [1, 1]].map(([r, c]) => painted(tiles[kind]!, siteAt(top + r!, left + c!, blockAt(kind, r!, c!))));

    /** The neighbours of the quarter `r`, `c` of a block standing on open floor. */
    const blockAt = (kind: TileId, r: number, c: number): TileAt => (dr, dc) => {
      const y = r + dr, x = c + dc;
      return y >= 0 && y < 2 && x >= 0 && x < 2 ? kind : TILE.EMPTY;
    };

    it('gives all four quarters the same object, and has two of them', () => {
      const seen = new Set<number>();
      for (const [top, left] of SITES.filter(([r, c]) => r < MAP_ROWS - 1 && c < MAP_COLS - 1)) {
        const picks = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([r, c]) =>
          wreckOf(siteAt(top + r!, left + c!, blockAt(TILE.OAK, r!, c!))));
        expect(new Set(picks).size, `${top},${left}`).toBe(1);
        seen.add(picks[0]!);
      }
      expect(seen).toEqual(new Set([0, 1]));
    });

    it.each([['the burnable object', TILE.OAK], ['the chapel', TILE.HUT]] as const)('joins the quarters of %s across both seams', (_n, kind) => {
      for (const [top, left] of [[4, 6], [5, 9], [9, 20], [12, 31]] as const) {
        const [tl, tr, bl, br] = block(kind, top, left) as [PixelGrid, PixelGrid, PixelGrid, PixelGrid];
        expect(new Set([tl, tr, bl, br].map((g) => JSON.stringify(g))).size).toBe(4);
        // The object crosses both seams, so there the cells differ from bare floor on both sides.
        const floor = (r: number, c: number): PixelGrid => painted(tiles[TILE.EMPTY]!, siteAt(top + r, left + c, around(TILE.EMPTY)));
        const covered = (g: (string | null)[], f: (string | null)[]): number => g.filter((q, i) => q !== f[i]).length;
        expect(covered(column(bl, 15), column(floor(1, 0), 15))).toBeGreaterThan(8);
        expect(covered(column(br, 0), column(floor(1, 1), 0))).toBeGreaterThan(8);
        expect(covered(row(tl, 15), row(floor(0, 0), 15))).toBeGreaterThan(8);
        expect(covered(row(tr, 15), row(floor(0, 1), 15))).toBeGreaterThan(8);
      }
    });
  });

  it('lays a carpet that runs on into more carpet and shows floor on either side of it', () => {
    for (const [r, c] of SITES.slice(100, 180)) {
      const g = painted(tiles[TILE.PATH]!, siteAt(r, c, around(TILE.EMPTY, { '-1,0': TILE.PATH, '1,0': TILE.PATH })));
      const floor = painted(tiles[TILE.EMPTY]!, siteAt(r, c, around(TILE.EMPTY)));
      const red = (q: string | null): boolean => parseInt(q!.slice(1, 3), 16) > parseInt(q!.slice(5, 7), 16) + 20;
      expect(column(g, 0).some(red), `${r},${c}`).toBe(false);
      expect(column(g, N - 1).some(red), `${r},${c}`).toBe(false);
      expect(floor.flat().some(red)).toBe(false);
      expect(g.flat().filter(red).length, `${r},${c}`).toBeGreaterThan(N * 3);
    }
  });
});

describe('castle shapes', () => {
  it('sees a wall from the front only over an open tile that is on the map', () => {
    expect(showsFront(around(TILE.ROCK, { '1,0': TILE.TREE }))).toBe(true);
    expect(showsFront(around(TILE.ROCK))).toBe(false);
    expect(showsFront(around(TILE.ROCK, { '1,0': undefined }))).toBe(false);
  });

  it('runs a carpet up to the shrine or wall it ends at, and stops it short of open floor', () => {
    const last = runnerMember(around(TILE.EMPTY, { '1,0': TILE.PATH, '-1,0': TILE.HUT, '0,1': TILE.ROCK }));
    expect(last(-1, 0)).toBe(true);
    expect(last(1, 0)).toBe(true);
    expect(last(0, 1)).toBe(false);
    expect(runnerMember(around(TILE.EMPTY, { '1,0': TILE.PATH }))(-1, 0)).toBe(false);
  });

  it('lays flagstones without gaps or overlaps, in the same place from every tile', () => {
    const lay = { ...coursesOf([13, 17, 11]), width: 23, jitter: 9, salt: 900 };
    for (let wy = 0; wy < 90; wy++)
      for (let wx = 1; wx < 200; wx++) {
        const f = flagAt(wx, wy, lay), before = flagAt(wx - 1, wy, lay);
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x).toBeLessThan(f.w);
        if (f.id === before.id) expect(f.x).toBe(before.x + 1);
        else expect([f.x, before.x]).toEqual([0, before.w - 1]);
      }
  });

  it('measures depth from the nearest open side, round an inside corner too', () => {
    const open = (dr: number, dc: number): boolean => !(dr === -1 || dc === -1);
    const d = depthInside(open, 5);
    expect(d[0]![0]).toBe(1);
    expect(d[0]![10]).toBe(1);
    expect(d[3]![12]).toBe(4);
    expect(d[12]![12]).toBe(5);
    expect(depthInside((dr, dc) => !(dr === -1 && dc === -1), 5)[0]![0]).toBe(1);
  });
});
