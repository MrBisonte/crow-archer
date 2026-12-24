/**
 * The castle's two looks read as data. Both are held to the rules every map's
 * tiles keep (tiles.test.ts holds only the one in CASTLE_THEME), and to the
 * castle's own: walls stand up only where floor lies below them, a carpet
 * reaches the door it leads to, and no joint falls on the tile grid.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { MAP_COLS, MAP_ROWS, Terrain } from '../sim/arena-map';
import { noiseFor } from '../sim/noise';
import { TILE, tilePassable, type TileId } from '../sim/tilemap';
import * as a from './castle-look-a';
import * as b from './castle-look-b';
import { CAP_ROWS, coursesOf, depthInside, flagAt, rockRole, runnerMember, runnerWay, wallView } from './castle-parts';
import { CASTLE_THEME } from './castle-tiles';
import { countFilled } from './grid-testkit';
import { luma, makePixelGrid, type PixelGrid } from './pixel-grid';
import { BANK_PX, FRONT_ROWS, paintTile, type TileAt, type TileSite, type TileTheme } from './tile-kit';

const N = 16;
const EVERY_TILE = Object.values(TILE) as TileId[];

/** What each look brings: its theme, and the choices it makes by seed. */
interface Look {
  readonly theme: TileTheme;
  readonly file: string;
  readonly otherFile: string;
  readonly lone: { all: readonly string[]; of: (seed: number) => string };
  readonly cover: { all: readonly string[]; of: (seed: number) => string };
  readonly big: (site: TileSite) => number;
  readonly hanging: (seed: number) => number;
  readonly litter: { count: number; of: (seed: number) => number };
}

const LOOKS: readonly (readonly [string, Look])[] = [
  ['A', {
    theme: a.CASTLE_LOOK_A, file: 'castle-look-a.ts', otherFile: 'castle-look-b',
    lone: { all: a.RUINS, of: a.ruinOf }, cover: { all: a.PILES, of: a.pileOf },
    big: a.wreckOf, hanging: a.hangingOf, litter: { count: a.LITTER_COUNT, of: a.litterOf },
  }],
  ['B', {
    theme: b.CASTLE_LOOK_B, file: 'castle-look-b.ts', otherFile: 'castle-look-a',
    lone: { all: b.MONUMENTS, of: b.monumentOf }, cover: { all: b.FURNITURE, of: b.furnitureOf },
    big: b.tableOf, hanging: b.hangingOf, litter: { count: b.LITTER_COUNT, of: b.litterOf },
  }],
];

/** A neighbourhood from a map of offsets to tiles; anything unnamed is `fill`. */
const around = (fill: TileId | undefined, named: Record<string, TileId | undefined> = {}): TileAt =>
  (dr, dc) => (`${dr},${dc}` in named ? named[`${dr},${dc}`] : fill);

const siteAt = (row: number, col: number, at: TileAt): TileSite => ({ seed: row * 97 + col * 31, row, col, at });

const paint = (theme: TileTheme, tile: TileId, site: TileSite): PixelGrid => {
  const grid = makePixelGrid(N, N);
  theme.tiles[tile]!(grid, site);
  return grid;
};

const key = (g: PixelGrid): string => g.map((row) => row.join(',')).join('|');
const row = (g: PixelGrid, y: number): (string | null)[] => [...g[y]!];
const column = (g: PixelGrid, x: number): (string | null)[] => g.map((r) => r[x]!);
const meanLuma = (g: PixelGrid): number => g.flat().reduce((sum, c) => sum + luma(c!), 0) / (N * N);

/** How many rects one tile costs through the real blit. */
function fillsOf(theme: TileTheme, tile: TileId, site: TileSite): number {
  let fills = 0;
  const ctx = { fillStyle: '', fillRect: () => { fills++; } } as unknown as CanvasRenderingContext2D;
  paintTile(ctx, 0, 0, 32, theme.tiles[tile]!, site);
  return fills;
}

/** Real seeds: every tile position of the map. */
const SITES = Array.from({ length: MAP_ROWS * MAP_COLS }, (_, i) => [Math.floor(i / MAP_COLS), i % MAP_COLS] as const);
const SEEDS = SITES.map(([r, c]) => r * 97 + c * 31);

const NEIGHBOURHOODS: readonly TileAt[] = [
  around(undefined),
  around(TILE.EMPTY),
  around(TILE.MEADOW, { '-1,0': TILE.EMPTY, '0,-1': TILE.PATH, '1,1': TILE.EMPTY }),
  around(TILE.PATH, { '0,1': TILE.EMPTY, '1,0': TILE.MEADOW }),
  around(TILE.WATER, { '-1,0': TILE.EMPTY, '0,-1': TILE.EMPTY }),
  around(TILE.EMPTY, { '-1,0': TILE.OAK, '0,-1': TILE.OAK, '-1,-1': TILE.OAK }),
  around(TILE.EMPTY, { '0,1': TILE.OAK, '1,0': TILE.OAK, '1,1': TILE.OAK }),
  around(TILE.ROCK, { '1,0': TILE.EMPTY }),
];

describe('the castle theme', () => {
  it('is look A until the owner picks', () => {
    expect(CASTLE_THEME).toBe(a.CASTLE_LOOK_A);
  });
});

describe.each(LOOKS)('castle look %s', (_name, look) => {
  const { theme } = look;

  it('stands alone: it does not import the other look', () => {
    const source = readFileSync(new URL(look.file, import.meta.url), 'utf8');
    expect(source).not.toContain(look.otherFile);
  });

  it('paints exactly the tile kinds there are', () => {
    expect(new Set(Object.keys(theme.tiles).map(Number))).toEqual(new Set(EVERY_TILE));
  });

  it.each(EVERY_TILE)('fills every cell of tile %i with plain hex, whatever is around it', (tile) => {
    for (const at of NEIGHBOURHOODS)
      for (let i = 0; i < 40; i++)
        for (const c of paint(theme, tile, siteAt(i % 33, (i * 7) % 55, at)).flat()) expect(c).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it.each(EVERY_TILE)('paints tile %i in fewer than 80 fills in every made-up neighbourhood', (tile) => {
    for (const at of NEIGHBOURHOODS)
      for (let i = 0; i < 24; i++) {
        const site: TileSite = { seed: i * 131 + 7, row: 0, col: 0, at };
        expect(fillsOf(theme, tile, site), `seed ${site.seed}`).toBeLessThan(80);
      }
  });

  it('stays under 80 fills on the tiles of real maps', () => {
    for (const seed of [7, 21, 42, 99]) {
      const { map } = Terrain.fromSeed(seed, noiseFor, 'castle');
      for (const [r, c] of SITES) {
        const tile = map.get(r, c)!;
        const fills = fillsOf(theme, tile, siteAt(r, c, (dr, dc) => map.get(r + dr, c + dc)));
        expect(fills, `map ${seed}, tile ${tile} at ${r},${c}`).toBeLessThan(80);
      }
    }
  });

  it('draws tops only over the lower rows of a tile that is walked on', () => {
    expect(Object.keys(theme.tops).map(Number)).toEqual([TILE.TALL_GRASS]);
    for (const [tile, top] of Object.entries(theme.tops)) {
      expect(tilePassable(Number(tile) as TileId)).toBe(true);
      for (const seed of SEEDS.slice(0, 200)) {
        const grid = makePixelGrid(N, N);
        top(grid, { seed, row: 3, col: 5, at: around(undefined) });
        expect(countFilled(grid.slice(0, N - FRONT_ROWS)), `seed ${seed}`).toBe(0);
        const share = countFilled(grid) / (FRONT_ROWS * N);
        expect(share).toBeGreaterThan(0);
        expect(share, `seed ${seed}`).toBeLessThanOrEqual(0.4);
      }
    }
  });

  it('draws its sapling as neither its ash nor its cover', () => {
    const at = around(TILE.ASH);
    const [sapling, ash, tree] = [TILE.SAPLING, TILE.ASH, TILE.TREE].map((t) => key(paint(theme, t, siteAt(4, 9, at))));
    expect(sapling).not.toBe(ash);
    expect(sapling).not.toBe(tree);
  });

  describe('variety', () => {
    it('reaches every lone stone by seed, each painted differently', () => {
      expect(new Set(SEEDS.map(look.lone.of))).toEqual(new Set(look.lone.all));
      const keys = look.lone.all.map((kind) => {
        const [r, c] = SITES[SEEDS.findIndex((s) => look.lone.of(s) === kind)]!;
        return key(paint(theme, TILE.ROCK, siteAt(r, c, around(TILE.EMPTY))));
      });
      expect(new Set(keys).size).toBe(look.lone.all.length);
    });

    it('reaches every piece of cover by seed, each painted differently', () => {
      expect(look.cover.all.length).toBeGreaterThanOrEqual(4);
      expect(new Set(SEEDS.map(look.cover.of))).toEqual(new Set(look.cover.all));
      const keys = look.cover.all.map((kind) => {
        const [r, c] = SITES[SEEDS.findIndex((s) => look.cover.of(s) === kind)]!;
        return key(paint(theme, TILE.TREE, siteAt(r, c, around(TILE.EMPTY))));
      });
      expect(new Set(keys).size).toBe(look.cover.all.length);
    });

    it('leaves some wall fronts bare and dresses the rest at least four ways', () => {
      const seen = new Set(SEEDS.map(look.hanging));
      expect(seen).toContain(-1);
      expect(seen.size).toBeGreaterThanOrEqual(5);
    });

    it('reaches every find of its floor litter', () => {
      expect(new Set(SEEDS.map(look.litter.of))).toEqual(new Set(Array.from({ length: look.litter.count }, (_, i) => i)));
      expect(look.litter.count).toBeGreaterThanOrEqual(4);
    });
  });

  describe('walls', () => {
    /** The dark line under a wall's top, which only a wall with a front has. */
    const hasLip = (g: PixelGrid): boolean =>
      new Set(row(g, CAP_ROWS).slice(1, N - 1)).size === 1 && luma(g[CAP_ROWS]![8]!) < luma(g[CAP_ROWS - 1]![8]!) - 60;

    it('shows a front only where the tile below is not more wall', () => {
      for (const [r, c] of SITES.slice(0, 300)) {
        const over = (below: TileId | undefined): PixelGrid =>
          paint(theme, TILE.ROCK, siteAt(r, c, around(TILE.ROCK, { '1,0': below })));
        expect(hasLip(over(TILE.EMPTY)), `${r},${c} over floor`).toBe(true);
        expect(hasLip(over(TILE.WATER)), `${r},${c} over water`).toBe(true);
        expect(hasLip(over(TILE.ROCK)), `${r},${c} over wall`).toBe(false);
        expect(hasLip(over(undefined)), `${r},${c} on the bottom rim`).toBe(false);
      }
    });

    it('is brighter than any floor, so solid reads at a glance', () => {
      const wall = around(TILE.EMPTY, { '0,1': TILE.ROCK, '0,-1': TILE.ROCK });
      for (const [r, c] of SITES.slice(60, 160))
        expect(meanLuma(paint(theme, TILE.ROCK, siteAt(r, c, wall))))
          .toBeGreaterThan(meanLuma(paint(theme, TILE.EMPTY, siteAt(r, c, around(TILE.EMPTY)))) + 20);
    });
  });

  it.each([TILE.EMPTY, TILE.MEADOW, TILE.FLOWERS, TILE.PATH, TILE.TALL_GRASS])(
    'keeps walked-on tile %i dark enough for a body to stand out', (tile) => {
      for (const [r, c] of SITES.slice(0, 200))
        expect(meanLuma(paint(theme, tile, siteAt(r, c, around(tile)))), `${r},${c}`).toBeLessThan(75);
    });

  it('puts no joint on the tile grid: no line of a tile is a joint on most tiles', () => {
    const joint = theme === a.CASTLE_LOOK_A ? '#1d1f24' : '#1f2128';
    const floors = SITES.map(([r, c]) => paint(theme, TILE.EMPTY, siteAt(r, c, around(TILE.EMPTY))));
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
      [[0, 0], [0, 1], [1, 0], [1, 1]].map(([r, c]) => paint(theme, kind, siteAt(top + r!, left + c!, blockAt(kind, r!, c!))));

    /** The neighbours of the quarter `r`, `c` of a block standing on open floor. */
    const blockAt = (kind: TileId, r: number, c: number): TileAt => (dr, dc) => {
      const y = r + dr, x = c + dc;
      return y >= 0 && y < 2 && x >= 0 && x < 2 ? kind : TILE.EMPTY;
    };

    it('gives all four quarters the same object, and has two of them', () => {
      const seen = new Set<number>();
      for (const [top, left] of SITES.filter(([r, c]) => r < MAP_ROWS - 1 && c < MAP_COLS - 1)) {
        const picks = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([r, c]) =>
          look.big(siteAt(top + r!, left + c!, blockAt(TILE.OAK, r!, c!))));
        expect(new Set(picks).size, `${top},${left}`).toBe(1);
        seen.add(picks[0]!);
      }
      expect(seen).toEqual(new Set([0, 1]));
    });

    it.each([['the burnable object', TILE.OAK], ['the chapel', TILE.HUT]] as const)('joins the quarters of %s across both seams', (_n, kind) => {
      for (const [top, left] of [[4, 6], [5, 9], [9, 20], [12, 31]] as const) {
        const [tl, tr, bl, br] = block(kind, top, left) as [PixelGrid, PixelGrid, PixelGrid, PixelGrid];
        expect(new Set([tl, tr, bl, br].map(key)).size).toBe(4);
        // The object crosses both seams, so there the cells differ from bare floor on both sides.
        const floor = (r: number, c: number): PixelGrid => paint(theme, TILE.EMPTY, siteAt(top + r, left + c, around(TILE.EMPTY)));
        const covered = (g: (string | null)[], f: (string | null)[]): number => g.filter((q, i) => q !== f[i]).length;
        expect(covered(column(bl, 15), column(floor(1, 0), 15))).toBeGreaterThan(8);
        expect(covered(column(br, 0), column(floor(1, 1), 0))).toBeGreaterThan(8);
        expect(covered(row(tl, 15), row(floor(0, 0), 15))).toBeGreaterThan(8);
        expect(covered(row(tr, 15), row(floor(0, 1), 15))).toBeGreaterThan(8);
      }
    });
  });

  describe('water', () => {
    it('is the colour the live pass starts from, with a bank only where land is', () => {
      const body = theme.live.waterBase[0];
      const open = paint(theme, TILE.WATER, siteAt(5, 5, around(TILE.WATER)));
      expect(new Set(open.flat())).toEqual(new Set([body]));
      const shore = paint(theme, TILE.WATER, siteAt(5, 5, around(TILE.WATER, { '-1,0': TILE.EMPTY })));
      for (let y = 0; y < BANK_PX; y++) expect(row(shore, y)).not.toContain(body);
      expect(new Set(shore.slice(BANK_PX).flat())).toEqual(new Set([body]));
    });
  });

  it('lays a carpet that runs on into more carpet and shows floor on either side of it', () => {
    for (const [r, c] of SITES.slice(100, 180)) {
      const g = paint(theme, TILE.PATH, siteAt(r, c, around(TILE.EMPTY, { '-1,0': TILE.PATH, '1,0': TILE.PATH })));
      const floor = paint(theme, TILE.EMPTY, siteAt(r, c, around(TILE.EMPTY)));
      const red = (q: string | null): boolean => parseInt(q!.slice(1, 3), 16) > parseInt(q!.slice(5, 7), 16) + 20;
      expect(column(g, 0).some(red), `${r},${c}`).toBe(false);
      expect(column(g, N - 1).some(red), `${r},${c}`).toBe(false);
      expect(floor.flat().some(red)).toBe(false);
      expect(g.flat().filter(red).length, `${r},${c}`).toBeGreaterThan(N * 3);
    }
  });
});

describe('the kerb of look B', () => {
  it('runs over onto floor beside a basin, on that side only', () => {
    for (const [r, c] of SITES.slice(200, 240)) {
      const beside = paint(b.CASTLE_LOOK_B, TILE.EMPTY, siteAt(r, c, around(TILE.EMPTY, { '0,1': TILE.WATER })));
      const kerb = [...column(beside, N - 1), ...column(beside, N - 2)].map((q) => luma(q!));
      const floor = beside.flatMap((line) => line.slice(0, N - 2)).map((q) => luma(q!));
      expect(Math.min(...kerb), `${r},${c}`).toBeGreaterThan(Math.max(...floor) - 12);
    }
  });
});

describe('castle shapes', () => {
  it('takes a rock for wall beside rock or on the rim, and for a lone stone elsewhere', () => {
    expect(rockRole(around(TILE.EMPTY))).toBe('lone');
    expect(rockRole(around(TILE.EMPTY, { '1,1': TILE.ROCK }))).toBe('lone');
    expect(rockRole(around(TILE.EMPTY, { '0,1': TILE.ROCK }))).toBe('wall');
    expect(rockRole(around(TILE.EMPTY, { '-1,0': undefined }))).toBe('wall');
  });

  it('sees a wall from the front only over an open tile that is on the map', () => {
    expect(wallView(around(TILE.ROCK, { '1,0': TILE.TREE }))).toBe('topAndFront');
    expect(wallView(around(TILE.ROCK))).toBe('top');
    expect(wallView(around(TILE.ROCK, { '1,0': undefined }))).toBe('top');
  });

  it('runs a carpet up to the shrine or wall it ends at, and stops it short of open floor', () => {
    const last = runnerMember(around(TILE.EMPTY, { '1,0': TILE.PATH, '-1,0': TILE.HUT, '0,1': TILE.ROCK }));
    expect(last(-1, 0)).toBe(true);
    expect(last(1, 0)).toBe(true);
    expect(last(0, 1)).toBe(false);
    expect(runnerMember(around(TILE.EMPTY, { '1,0': TILE.PATH }))(-1, 0)).toBe(false);
  });

  it('names the way a carpet goes from the sides it continues on', () => {
    const way = (...ways: string[]): string => runnerWay((dr, dc) => ways.includes(`${dr},${dc}`));
    expect(way('-1,0', '1,0')).toBe('down');
    expect(way('0,1')).toBe('across');
    expect(way('-1,0', '0,1')).toBe('turn');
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

  it('measures depth from the nearest open side, round corners inside and out', () => {
    const open = (dr: number, dc: number): boolean => !(dr === -1 || dc === -1);
    const d = depthInside(open, 5, 4);
    expect(d[0]![0]).toBe(0);
    expect(d[0]![10]).toBe(1);
    expect(d[3]![12]).toBe(4);
    expect(d[12]![12]).toBe(5);
    expect(depthInside((dr, dc) => !(dr === -1 && dc === -1), 5)[0]![0]).toBe(1);
  });
});
