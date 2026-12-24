import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MAP_GEN, MAP_RULES, type MapKind } from '../sim/arena-map';
import { mulberry32 } from '../sim/rng';
import { TILE, type TileId, TileMap } from '../sim/tilemap';
import { FRONT_ROWS } from './forest-tiles';
import {
  ANIMATED_THEMES,
  AnimatedTileOverlay,
  CASTLE_TILE_PAINTERS,
  CAVERN_TILE_PAINTERS,
  SHORE,
  StaticTileLayer,
  TILE_PAINTERS,
  TILE_THEMES,
  TILE_TOP_THEMES,
} from './tiles';

/** Every map there is, read off the rules table rather than typed out again. */
const EVERY_MAP = Object.keys(MAP_RULES) as MapKind[];

/** Mirrors entities.test.ts's fake canvas context: logs commands, draws nothing. */
type Entry =
  | { kind: 'call'; name: string; args: readonly unknown[] }
  | { kind: 'set'; name: string; value: unknown };

interface Recorder {
  ctx: CanvasRenderingContext2D;
  log: Entry[];
}

const NO_OP_METHODS = ['beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect', 'arc', 'ellipse', 'quadraticCurveTo'];

function fakeContext(): Recorder {
  const log: Entry[] = [];
  const target: Record<string, unknown> = {};
  for (const name of NO_OP_METHODS) {
    target[name] = (...args: unknown[]): void => { log.push({ kind: 'call', name, args }); };
  }
  const proxy = new Proxy(target, {
    set(obj, prop, value): boolean {
      if (typeof prop === 'string') log.push({ kind: 'set', name: prop, value });
      return Reflect.set(obj, prop, value);
    },
  });
  return { ctx: proxy as unknown as CanvasRenderingContext2D, log };
}

const stylesOf = (rec: Recorder): string[] =>
  rec.log.flatMap((e) =>
    e.kind === 'set' && (e.name === 'fillStyle' || e.name === 'strokeStyle') && typeof e.value === 'string'
      ? [e.value]
      : []);

/** A tile alone on the grid: every neighbour is off the edge. */
const NOTHING_AROUND = (): TileId | undefined => undefined;

/** The painter type TILE_THEMES holds, which tiles.ts keeps to itself. */
type TilePainter = NonNullable<(typeof TILE_THEMES)['forest'][TileId]>;

const GENERATABLE_TILES = [TILE.EMPTY, TILE.ROCK, TILE.WATER, TILE.TREE, TILE.ASH, TILE.HUT];

/**
 * Tiles no generator emits but a run can still put on the map. A missing
 * painter here is invisible rather than loud — StaticTileLayer skips a tile it
 * has no painter for — so a sapling with no art is a hole in the ground that
 * blocks nothing and shows nothing.
 */
const GROWN_TILES = [TILE.SAPLING];

describe('TILE_THEMES', () => {
  it("has 'forest' as exactly today's TILE_PAINTERS, so every unthemed caller is unaffected", () => {
    expect(TILE_THEMES.forest).toBe(TILE_PAINTERS);
  });

  // Every tile, every theme, not just the two hand-listed ones: a map whose
  // table is missing a row draws nothing at all where that tile stands, and
  // StaticTileLayer's `if (!painter) return` makes that a silent hole rather
  // than a crash.
  it.each(EVERY_MAP)('gives %s a painter for every tile a map can actually contain', (kind) => {
    for (const tile of [...GENERATABLE_TILES, ...GROWN_TILES]) {
      expect(TILE_THEMES[kind][tile]).toBeTypeOf('function');
    }
  });

  // The stage has to be legible or it is just a slower tree. Every theme draws
  // its sapling as neither the ash it came from nor the tree it becomes.
  it.each(EVERY_MAP)('draws %s\'s sapling as neither its ash nor its tree', (kind) => {
    const paint = (tile: number): string[] => {
      const rec = fakeContext();
      TILE_THEMES[kind][tile as keyof (typeof TILE_THEMES)[typeof kind]]!(
        rec.ctx, 0, 0, 5, { tileSize: 32, hudHeight: 0 }, false, false, NOTHING_AROUND,
      );
      return stylesOf(rec);
    };
    expect(paint(TILE.SAPLING)).not.toEqual(paint(TILE.ASH));
    expect(paint(TILE.SAPLING)).not.toEqual(paint(TILE.TREE));
  });

  it.each(EVERY_MAP)('gives %s an animated palette to go with those painters', (kind) => {
    const palette = ANIMATED_THEMES[kind];
    expect(palette.waterBase).toHaveLength(2);
    expect(palette.waterRipple).toHaveLength(2);
    expect(palette.treeFlicker(0.5)).toBeTypeOf('string');
  });

  it("draws a rock tile differently between themes, since a pillar isn't a boulder", () => {
    const paintRock = (painters: typeof TILE_PAINTERS): string[] => {
      const rec = fakeContext();
      painters[TILE.ROCK]!(rec.ctx, 0, 0, 1, { tileSize: 32, hudHeight: 0 }, false, false, NOTHING_AROUND);
      return stylesOf(rec);
    };
    const forest = paintRock(TILE_PAINTERS);
    const castle = paintRock(CASTLE_TILE_PAINTERS);
    const cavern = paintRock(CAVERN_TILE_PAINTERS);
    expect(castle).not.toEqual(forest);
    // The one a spread could get wrong: CAVERN_TILE_PAINTERS starts from the
    // castle's table, so an overridden row that failed to override would
    // compile, run, and draw a pillar in a cave.
    expect(cavern).not.toEqual(castle);
    expect(cavern).not.toEqual(forest);
  });

  it('gives the cavern its own art for everything it can generate, not the castle borrowed', () => {
    const paint = (painters: typeof TILE_PAINTERS, tile: number): string[] => {
      const rec = fakeContext();
      painters[tile as keyof typeof painters]!(
        rec.ctx, 0, 0, 3, { tileSize: 32, hudHeight: 0 }, false, false, NOTHING_AROUND,
      );
      return stylesOf(rec);
    };
    // What CavernTerrain actually emits. HUT is deliberately the castle's,
    // because a cavern never generates one.
    for (const tile of [TILE.EMPTY, TILE.ROCK, TILE.WATER, TILE.TREE, TILE.ASH]) {
      expect(paint(CAVERN_TILE_PAINTERS, tile), `tile ${tile} still draws the castle's art`)
        .not.toEqual(paint(CASTLE_TILE_PAINTERS, tile));
    }
    expect(paint(CAVERN_TILE_PAINTERS, TILE.HUT)).toEqual(paint(CASTLE_TILE_PAINTERS, TILE.HUT));
  });
});

describe('StaticTileLayer', () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement(tag: string): unknown {
          if (tag !== 'canvas') throw new Error(`only canvases, not <${tag}>`);
          return { width: 0, height: 0, getContext: (): CanvasRenderingContext2D => fakeContext().ctx };
        },
      },
    });
  });

  afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

  it('defaults to TILE_PAINTERS when no theme is given', () => {
    const map = new TileMap(2, 2);
    expect(() => new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 })).not.toThrow();
  });

  it('accepts a theme explicitly', () => {
    const map = new TileMap(2, 2);
    expect(() => new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, CASTLE_TILE_PAINTERS)).not.toThrow();
  });

  it('switches theme and repaints without throwing, for a layer built once at startup', () => {
    const map = new TileMap(2, 2);
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 });
    expect(() => layer.setPainters(CASTLE_TILE_PAINTERS)).not.toThrow();
  });

  it('swaps theme without painting anything, for a caller about to repaint anyway', () => {
    const map = new TileMap(2, 2);
    const rec = fakeContext();
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 });
    Reflect.set(layer, 'g', rec.ctx);
    layer.usePainters(CASTLE_TILE_PAINTERS);
    expect(rec.log).toHaveLength(0);
    // and the swap still took, so the next repaint uses the new art
    layer.repaintAll();
    expect(rec.log.length).toBeGreaterThan(0);
  });

  // A full-map repaint is a game-start cost, so it has a draw-call budget.
  // Painting each cell individually blew this to ~250 per tile and made
  // starting a match visibly slow; runs of one colour go out as one rect.
  it('paints a tile in a bounded number of fills, not one per pixel', () => {
    const map = new TileMap(1, 1);
    const rec = fakeContext();
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 });
    Reflect.set(layer, 'g', rec.ctx);
    map.reset([[TILE.HUT]]); // the busiest tile: bricks, roof, door and window
    const fills = rec.log.filter((e) => e.kind === 'call' && e.name === 'fillRect').length;
    expect(fills).toBeLessThan(80);
  });

  it('hands a painter its neighbours, and the grid edge as nothing', () => {
    const map = new TileMap(3, 3);
    map.reset([
      [TILE.ROCK, TILE.WATER, TILE.TREE],
      [TILE.EMPTY, TILE.FLOWERS, TILE.PATH],
      [TILE.ASH, TILE.OAK, TILE.MEADOW],
    ]);
    const seen: Record<string, TileId | undefined> = {};
    const spy: TilePainter = (_g, _x, _y, _seed, _layout, _hutAbove, _hutLeft, at) => {
      for (const [dr, dc] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const)
        seen[`${dr},${dc}`] = at(dr, dc);
    };
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, { [TILE.FLOWERS]: spy });
    layer.repaintAll();
    expect(seen).toEqual({
      '-1,-1': TILE.ROCK, '-1,0': TILE.WATER, '-1,1': TILE.TREE,
      '0,-1': TILE.EMPTY, '0,1': TILE.PATH,
      '1,-1': TILE.ASH, '1,0': TILE.OAK, '1,1': TILE.MEADOW,
    });
    const corner: Record<string, TileId | undefined> = {};
    const edgeSpy: TilePainter = (_g, _x, _y, _s, _l, _a, _b, at) => { corner.up = at(-1, 0); corner.left = at(0, -1); };
    new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, { [TILE.ROCK]: edgeSpy }).repaintAll();
    expect(corner).toEqual({ up: undefined, left: undefined });
  });

  it('paints a second layer from the top painters, and repaints it with the tile', () => {
    const map = new TileMap(2, 2);
    const ground = fakeContext();
    const tops = fakeContext();
    const marker: TilePainter = (g) => { g.fillRect(1, 2, 3, 4); };
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, {}, { [TILE.TALL_GRASS]: marker });
    Reflect.set(layer, 'g', ground.ctx);
    Reflect.set(layer, 'topG', tops.ctx);
    map.set(1, 1, TILE.TALL_GRASS);
    const topFills = tops.log.filter((e) => e.kind === 'call' && e.name === 'fillRect');
    expect(topFills).toHaveLength(1);
    expect(ground.log.filter((e) => e.kind === 'call' && e.name === 'fillRect')).toHaveLength(0);
    // Burnt, the tile's top is cleared and nothing is drawn back.
    map.set(1, 1, TILE.ASH);
    expect(tops.log.filter((e) => e.kind === 'call' && e.name === 'fillRect')).toHaveLength(1);
    expect(tops.log.some((e) => e.kind === 'call' && e.name === 'clearRect'
      && (e.args as number[])[0] === 32 && (e.args as number[])[1] === 32)).toBe(true);
  });

  it('has top painters only in the forest, the one theme with tall grass', () => {
    expect(Object.keys(TILE_TOP_THEMES.forest).map(Number)).toEqual([TILE.TALL_GRASS]);
    for (const kind of EVERY_MAP.filter((k) => k !== 'forest')) expect(TILE_TOP_THEMES[kind]).toEqual({});
  });

  it('paints every tile once per map reset, not once per listener', () => {
    const rows = 4, cols = 4;
    const map = new TileMap(rows, cols);
    const rec = fakeContext();
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 });
    Reflect.set(layer, 'g', rec.ctx);
    // Water is a flat fill: exactly one clearRect and one fillRect per tile,
    // so any extra pass shows up as a clean multiple.
    map.reset(Array.from({ length: rows }, () => Array.from({ length: cols }, () => TILE.WATER)));
    const clears = rec.log.filter((e) => e.kind === 'call' && e.name === 'clearRect').length;
    expect(clears).toBe(rows * cols);
  });
});

describe('AnimatedTileOverlay', () => {
  it('leaves a shore band on every side of a pond tile that faces land', () => {
    const map = new TileMap(3, 3);
    const overlay = new AnimatedTileOverlay(map, { tileSize: 32, hudHeight: 0 });
    map.reset([
      [TILE.WATER, TILE.WATER, TILE.EMPTY],
      [TILE.WATER, TILE.WATER, TILE.EMPTY],
      [TILE.EMPTY, TILE.EMPTY, TILE.EMPTY],
    ]);
    const rec = fakeContext();
    overlay.draw(rec.ctx, 0, true);
    const fills = rec.log.flatMap((e) => (e.kind === 'call' && e.name === 'fillRect' ? [e.args as number[]] : []));
    // The base fill comes first, one rect per water tile.
    const base = fills.slice(0, 4).map((a) => a.join(','));
    expect(base).toEqual([
      '0,0,32,32',
      `32,0,${32 - SHORE},32`,
      `0,32,32,${32 - SHORE}`,
      `32,32,${32 - SHORE},${32 - SHORE}`,
    ]);
  });

  it('draws with the default palette without throwing', () => {
    const map = new TileMap(2, 2);
    map.set(0, 0, TILE.WATER);
    const overlay = new AnimatedTileOverlay(map, { tileSize: 32, hudHeight: 0 });
    const rec = fakeContext();
    expect(() => overlay.draw(rec.ctx, 0, true)).not.toThrow();
  });

  it('switches palette without throwing, and keeps drawing after', () => {
    const map = new TileMap(2, 2);
    map.set(0, 0, TILE.WATER);
    const overlay = new AnimatedTileOverlay(map, { tileSize: 32, hudHeight: 0 });
    overlay.setPalette(ANIMATED_THEMES.castle);
    const rec = fakeContext();
    expect(() => overlay.draw(rec.ctx, 0, true)).not.toThrow();
  });

  // "Does not throw" would pass just as happily with the palette ignored. The
  // cavern is the theme where that would show: it is the only one whose water
  // and fungus both really generate, so its colours are the ones a player sees.
  it.each(EVERY_MAP)("paints %s's water and tree flicker in that theme's own colours", (kind) => {
    const map = new TileMap(2, 2);
    const overlay = new AnimatedTileOverlay(map, { tileSize: 32, hudHeight: 0 });
    overlay.setPalette(ANIMATED_THEMES[kind]);
    // After the overlay exists, so onChange rebuilds its coordinate lists. Set
    // first and they stay empty, and every assertion below passes for the
    // wrong reason: the water styles are assigned outside the loop that reads
    // them, so an overlay with no water still records them.
    map.set(0, 0, TILE.WATER);
    map.set(1, 1, TILE.TREE);
    const rec = fakeContext();
    overlay.draw(rec.ctx, 0, true);
    const styles = stylesOf(rec);
    expect(styles).toContain(ANIMATED_THEMES[kind].waterBase[0]);
    expect(styles).toContain(ANIMATED_THEMES[kind].waterRipple[0]);
    // The flicker's alpha is driven by the frame phase, so match the colour it
    // is an alpha of rather than pinning a number this test would have to
    // recompute the animation to know.
    const flicker = ANIMATED_THEMES[kind].treeFlicker(0);
    const rgb = flicker.slice(0, flicker.lastIndexOf(',') + 1);
    expect(styles.some((s) => s.startsWith(rgb)), `nothing drew in ${rgb}…)`).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Themed tile art
// ---------------------------------------------------------------------------

/** Tile art paints in hex, plus the rgba() contact shadows, which have to
 * blend with whatever ground is already under them rather than replace it. */
const PAINT_COLOUR = /^(#[0-9A-Fa-f]{6}|rgba\(\d+,\s*\d+,\s*\d+,\s*(0|1|0?\.\d+)\))$/;

const TILE_NAMES: Partial<Record<TileId, string>> = {
  [TILE.EMPTY]: 'EMPTY', [TILE.ROCK]: 'ROCK', [TILE.WATER]: 'WATER',
  [TILE.TREE]: 'TREE', [TILE.ASH]: 'ASH', [TILE.HUT]: 'HUT',
};

/** Most of a tile's texture is gated on `seed`, so one seed sees almost none
 * of its palette. Both hut-neighbour flags matter for the same reason. */
const SEEDS = Array.from({ length: 24 }, (_, i) => i);

const paintOnce = (
  painter: TilePainter, seed: number, above = false, left = false, at = 0,
): Recorder => {
  const rec = fakeContext();
  painter(rec.ctx, at, at, seed, { tileSize: 16, hudHeight: 0 }, above, left, NOTHING_AROUND);
  return rec;
};

const paletteOf = (painter: TilePainter): Set<string> => {
  const seen = new Set<string>();
  for (const seed of SEEDS)
    for (const above of [false, true])
      for (const left of [false, true])
        for (const c of stylesOf(paintOnce(painter, seed, above, left))) seen.add(c);
  return seen;
};

const rectsOf = (rec: Recorder): readonly (readonly number[])[] =>
  rec.log.flatMap((e) =>
    e.kind === 'call' && e.name === 'fillRect' && e.args.every((a) => typeof a === 'number')
      ? [e.args as readonly number[]]
      : []);

/**
 * Distinct fill colours each themed painter drew with before the detail pass.
 *
 * WATER and HUT are deliberately not widened. Water is a flat fill because the
 * live AnimatedTileOverlay paints its colour and its ripples over the top, and
 * the hut and the shrine were already the most detailed tiles in their themes.
 * They are in the table so that "unchanged" reads as a decision and not as
 * something that was missed.
 *
 * Partial rather than Record<MapKind, ...>: cavern arrived on a separate
 * branch after this pass, so there is no "before" to widen against. The loop
 * below runs only the themes with an entry here.
 */
const PALETTE_BEFORE: Partial<Record<MapKind, Partial<Record<TileId, number>>>> = {
  forest: { [TILE.EMPTY]: 5, [TILE.ROCK]: 5, [TILE.WATER]: 1, [TILE.TREE]: 5, [TILE.ASH]: 4, [TILE.HUT]: 10 },
  castle: { [TILE.EMPTY]: 4, [TILE.ROCK]: 3, [TILE.WATER]: 1, [TILE.TREE]: 4, [TILE.ASH]: 3, [TILE.HUT]: 8 },
  maze:   { [TILE.EMPTY]: 4, [TILE.ROCK]: 4, [TILE.WATER]: 1, [TILE.TREE]: 4, [TILE.ASH]: 3, [TILE.HUT]: 8 },
};

const LEFT_ALONE = new Set<TileId>([TILE.WATER, TILE.HUT]);

describe('themed tile art', () => {
  // Only the themes the detail pass actually snapshotted: cavern arrived on a
  // separate branch and gets its own coverage above, not a fabricated before.
  for (const theme of Object.keys(PALETTE_BEFORE) as MapKind[]) {
    describe(theme, () => {
      for (const tile of GENERATABLE_TILES) {
        const name = TILE_NAMES[tile] ?? String(tile);
        const painter = TILE_THEMES[theme][tile];

        it(`paints ${name} in canvas colours, inside its own tile, the same way twice`, () => {
          expect(painter).toBeTypeOf('function');
          for (const colour of paletteOf(painter!)) expect(colour).toMatch(PAINT_COLOUR);

          // Every tile shares one layer canvas, so a rect that runs past the
          // tile's own box does not clip — it paints over the neighbour.
          for (const seed of SEEDS) {
            for (const [rx, ry, rw, rh] of rectsOf(paintOnce(painter!, seed, false, false, 48))) {
              expect(rx).toBeGreaterThanOrEqual(48);
              expect(ry).toBeGreaterThanOrEqual(48);
              expect(rx! + rw!).toBeLessThanOrEqual(64);
              expect(ry! + rh!).toBeLessThanOrEqual(64);
            }
            // Seeded texture has to be a function of the seed and nothing else,
            // or a repaint of one tile disagrees with the layer around it.
            expect(stylesOf(paintOnce(painter!, seed))).toEqual(stylesOf(paintOnce(painter!, seed)));
          }
        });

        const before = PALETTE_BEFORE[theme]![tile]!;
        const widened = !LEFT_ALONE.has(tile);
        it(`${widened ? 'widens' : 'holds'} ${name}'s palette`, () => {
          const now = paletteOf(painter!).size;
          if (widened) expect(now).toBeGreaterThan(before);
          else expect(now).toBe(before);
        });
      }
    });
  }
});

/**
 * The overlay used to rebuild its whole coordinate list on every tile written,
 * and TileMap.set fires once per tile, so a mass terrain event cost changes x
 * area. It now takes the coordinates onChange hands it. That is only safe while
 * the incremental path lands in exactly the state a full rescan would, which is
 * what these compare — including the cases a naive delete-and-insert gets wrong:
 * a tile leaving the animated set, and one arriving into it.
 */
describe('AnimatedTileOverlay stays in step with a full rebuild', () => {
  const LAYOUT = { tileSize: 32, hudHeight: 48 };

  /** Draw ops, order-independent: the lists are sets of cells, not sequences. */
  function paintedBy(map: TileMap, built: AnimatedTileOverlay): string[] {
    const rec = fakeContext();
    built.draw(rec.ctx, 1.25, true);
    return rec.log
      .map((e) => (e.kind === 'call' ? `${e.name}(${JSON.stringify(e.args)})` : `${e.name}=${String(e.value)}`))
      .sort();
  }

  const EDITS: readonly (readonly [string, (m: TileMap) => void])[] = [
    ['a tree burning to ash', (m) => { m.set(1, 1, TILE.TREE); m.set(1, 1, TILE.ASH); }],
    ['water arriving where rock was', (m) => { m.set(2, 3, TILE.ROCK); m.set(2, 3, TILE.WATER); }],
    ['an animated tile leaving the set', (m) => { m.set(0, 2, TILE.WATER); m.set(0, 2, TILE.EMPTY); }],
    ['a whole row of trees going to ash', (m) => {
      for (let c = 0; c < 4; c++) m.set(3, c, TILE.TREE);
      for (let c = 0; c < 4; c++) m.set(3, c, TILE.ASH);
    }],
    ['the same cell rewritten many times', (m) => {
      for (const t of [TILE.WATER, TILE.TREE, TILE.ASH, TILE.WATER, TILE.EMPTY, TILE.TREE]) m.set(2, 2, t);
    }],
  ];

  it.each(EDITS)('matches a rebuild after %s', (_label, edit) => {
    const live = new TileMap(5, 5);
    const overlay = new AnimatedTileOverlay(live, LAYOUT);
    edit(live);

    // The same edits, then one full rescan. The constructor only subscribes,
    // it does not seed from a map that already has tiles on it, so the rescan
    // has to be asked for.
    const settled = new TileMap(5, 5);
    edit(settled);
    const rebuilt = new AnimatedTileOverlay(settled, LAYOUT);
    rebuilt.rebuild();

    expect(paintedBy(live, overlay)).toEqual(paintedBy(settled, rebuilt));
  });

  it('still rescans on reset, which replaces every tile at once', () => {
    const live = new TileMap(3, 3);
    const overlay = new AnimatedTileOverlay(live, LAYOUT);
    live.set(0, 0, TILE.WATER);

    const grid = [
      [TILE.TREE, TILE.EMPTY, TILE.ASH],
      [TILE.EMPTY, TILE.WATER, TILE.EMPTY],
      [TILE.ASH, TILE.EMPTY, TILE.TREE],
    ];
    live.reset(grid);

    const fresh = new TileMap(3, 3);
    fresh.reset(grid);
    const rebuilt = new AnimatedTileOverlay(fresh, LAYOUT);
    rebuilt.rebuild();
    expect(paintedBy(live, overlay)).toEqual(paintedBy(fresh, rebuilt));
  });
});

// ---------------------------------------------------------------------------
// The forest's own tiles: paths, grass kinds and the 2x2 oak
// ---------------------------------------------------------------------------

/** Every tile id there is, read off TILE rather than typed out again. */
const EVERY_TILE = Object.values(TILE) as TileId[];

/** What the forest generator really emits, through the same door a run uses. */
const forestEmits = (): Set<TileId> => {
  const seen = new Set<TileId>();
  for (const seed of [1, 2, 3, 4, 5])
    for (const row of MAP_GEN.forest.generate(33, 55, mulberry32(seed), null)) for (const t of row) seen.add(t);
  return seen;
};

/** A neighbourhood where every neighbour is `fill`, except the offsets named. */
const around = (fill: TileId | undefined, named: Record<string, TileId | undefined> = {}) =>
  (dr: number, dc: number): TileId | undefined => (`${dr},${dc}` in named ? named[`${dr},${dc}`] : fill);

/** Neighbourhoods that exercise every edge, corner and quarter rule. */
const NEIGHBOURHOODS = [
  NOTHING_AROUND,
  around(TILE.EMPTY),
  around(TILE.MEADOW, { '-1,0': TILE.EMPTY, '0,-1': TILE.PATH, '1,1': TILE.EMPTY }),
  around(TILE.PATH, { '0,1': TILE.EMPTY, '1,0': TILE.MEADOW }),
  around(TILE.WATER, { '-1,0': TILE.EMPTY, '0,-1': TILE.EMPTY }),
  around(TILE.EMPTY, { '-1,0': TILE.OAK, '0,-1': TILE.OAK, '-1,-1': TILE.OAK }),
  around(TILE.EMPTY, { '0,1': TILE.OAK, '1,0': TILE.OAK, '1,1': TILE.OAK }),
];

describe('forest tiles', () => {
  it('has a painter for every tile the forest generator emits, and for what a run grows', () => {
    const needed = new Set([...forestEmits(), TILE.ASH, TILE.SAPLING]);
    for (const tile of [TILE.PATH, TILE.MEADOW, TILE.FLOWERS, TILE.TALL_GRASS, TILE.OAK]) expect(needed).toContain(tile);
    for (const tile of needed) expect(TILE_PAINTERS[tile], `tile ${tile}`).toBeTypeOf('function');
    expect(new Set(Object.keys(TILE_PAINTERS).map(Number))).toEqual(new Set(EVERY_TILE));
  });

  // The budget the hut test above sets, held for every forest tile in every
  // neighbourhood, since richer art is exactly what spends it.
  it.each(EVERY_TILE)('paints tile %i in fewer than 80 fills, whatever is around it', (tile) => {
    for (const seed of SEEDS.map((s) => s * 131 + 7))
      for (const at of NEIGHBOURHOODS) {
        const rec = fakeContext();
        TILE_PAINTERS[tile]!(rec.ctx, 0, 0, seed, { tileSize: 32, hudHeight: 0 }, false, false, at);
        expect(rectsOf(rec).length, `seed ${seed}`).toBeLessThan(80);
      }
  });

  it.each(EVERY_TILE)('paints tile %i in canvas colours, inside its own tile, the same way twice', (tile) => {
    for (const seed of SEEDS)
      for (const at of NEIGHBOURHOODS) {
        const draw = (): Recorder => {
          const rec = fakeContext();
          TILE_PAINTERS[tile]!(rec.ctx, 48, 48, seed, { tileSize: 16, hudHeight: 0 }, false, false, at);
          return rec;
        };
        const rec = draw();
        for (const colour of stylesOf(rec)) expect(colour).toMatch(PAINT_COLOUR);
        for (const [rx, ry, rw, rh] of rectsOf(rec)) {
          expect(Math.min(rx!, ry!)).toBeGreaterThanOrEqual(48);
          expect(Math.max(rx! + rw!, ry! + rh!)).toBeLessThanOrEqual(64);
        }
        expect(stylesOf(draw())).toEqual(stylesOf(rec));
      }
  });

  it('paints the front blades of tall grass only over the lower rows of its tile', () => {
    const top = TILE_TOP_THEMES.forest[TILE.TALL_GRASS]!;
    const scale = 2;
    for (const seed of SEEDS) {
      const rec = fakeContext();
      top(rec.ctx, 0, 0, seed, { tileSize: 16 * scale, hudHeight: 0 }, false, false, NOTHING_AROUND);
      const rects = rectsOf(rec);
      expect(rects.length).toBeGreaterThan(0);
      for (const [, ry] of rects) expect(ry!).toBeGreaterThanOrEqual((16 - FRONT_ROWS) * scale);
    }
  });

  it('paints open water in the colour the live pass starts from', () => {
    const rec = fakeContext();
    TILE_PAINTERS[TILE.WATER]!(rec.ctx, 0, 0, 3, { tileSize: 32, hudHeight: 0 }, false, false, NOTHING_AROUND);
    expect(stylesOf(rec)).toEqual([ANIMATED_THEMES.forest.waterBase[0]]);
  });
});
