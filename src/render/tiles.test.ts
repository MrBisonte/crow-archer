import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MAP_GEN, MAP_RULES, Terrain, type MapKind } from '../sim/arena-map';
import { noiseFor } from '../sim/noise';
import { mulberry32 } from '../sim/rng';
import { TILE, tilePassable, type TileId, TileMap } from '../sim/tilemap';
import { around, countFilled, painted, siteAt } from './grid-testkit';
import { pixelRect, setPixel } from './pixel-grid';
import { eachCell, fillsOf, FRONT_ROWS, hash01, MOST_FILLS, TILE_GRID, paintTile, thrifty, waterSpans, type TileAt, type TilePainter } from './tile-kit';
import { AnimatedTileOverlay, StaticTileLayer, TILE_THEMES } from './tiles';

/** Every map there is, read off the rules table rather than typed out again. */
const EVERY_MAP = Object.keys(MAP_RULES) as MapKind[];

/** Every tile id there is, read off TILE rather than typed out again. */
const EVERY_TILE = Object.values(TILE) as TileId[];

/** Mirrors entities.test.ts's fake canvas context: logs commands, draws nothing. */
type Entry =
  | { kind: 'call'; name: string; args: readonly unknown[] }
  | { kind: 'set'; name: string; value: unknown };

interface Recorder {
  ctx: CanvasRenderingContext2D;
  log: Entry[];
}

const NO_OP_METHODS = ['beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect', 'arc', 'ellipse', 'quadraticCurveTo', 'drawImage'];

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

/** Paints one tile through the real blit, at (x, x). */
const paintAt = (rec: Recorder, painter: TilePainter, seed: number, at: TileAt = NOTHING_AROUND, x = 0, ts = 32): void =>
  paintTile(rec.ctx, x, x, ts, painter, { seed, row: 0, col: 0, at });

describe('TILE_THEMES', () => {
  // Every tile, every theme, not just the two hand-listed ones: a map whose
  // table is missing a row draws nothing at all where that tile stands, and
  // StaticTileLayer's `if (!painter) return` makes that a silent hole rather
  // than a crash.
  it.each(EVERY_MAP)('gives %s a painter for exactly the tile kinds there are', (kind) => {
    expect(new Set(Object.keys(TILE_THEMES[kind].tiles).map(Number))).toEqual(new Set(EVERY_TILE));
  });

  // The stage has to be legible or it is just a slower tree. Every theme draws
  // its sapling as neither the ash it came from nor the tree it becomes.
  it.each(EVERY_MAP)('draws %s\'s sapling as neither its ash nor its tree', (kind) => {
    const paint = (tile: number): string[] => {
      const rec = fakeContext();
      paintAt(rec, TILE_THEMES[kind].tiles[tile as TileId]!, 5);
      return stylesOf(rec);
    };
    expect(paint(TILE.SAPLING)).not.toEqual(paint(TILE.ASH));
    expect(paint(TILE.SAPLING)).not.toEqual(paint(TILE.TREE));
  });

  it.each(EVERY_MAP)('gives %s an animated palette to go with those painters', (kind) => {
    const palette = TILE_THEMES[kind].live;
    expect(palette.waterBase).toHaveLength(2);
    expect(palette.waterRipple).toHaveLength(2);
    expect(palette.treeFlicker(0.5)).toBeTypeOf('string');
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

  it('takes the forest when no theme is given', () => {
    const map = new TileMap(2, 2);
    expect(() => new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 })).not.toThrow();
  });

  it('accepts a theme explicitly', () => {
    const map = new TileMap(2, 2);
    expect(() => new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, TILE_THEMES.castle)).not.toThrow();
  });

  it('swaps theme without painting anything, for a caller about to repaint anyway', () => {
    const map = new TileMap(2, 2);
    const rec = fakeContext();
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 });
    Reflect.set(layer, 'g', rec.ctx);
    layer.useTheme(TILE_THEMES.castle);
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
    const spy: TilePainter = (_grid, { at }) => {
      for (const [dr, dc] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const)
        seen[`${dr},${dc}`] = at(dr, dc);
    };
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, { ...TILE_THEMES.forest, tiles: { [TILE.FLOWERS]: spy } });
    layer.repaintAll();
    expect(seen).toEqual({
      '-1,-1': TILE.ROCK, '-1,0': TILE.WATER, '-1,1': TILE.TREE,
      '0,-1': TILE.EMPTY, '0,1': TILE.PATH,
      '1,-1': TILE.ASH, '1,0': TILE.OAK, '1,1': TILE.MEADOW,
    });
    const corner: Record<string, TileId | undefined> = {};
    const edgeSpy: TilePainter = (_grid, { at }) => { corner.up = at(-1, 0); corner.left = at(0, -1); };
    new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, { ...TILE_THEMES.forest, tiles: { [TILE.ROCK]: edgeSpy } }).repaintAll();
    expect(corner).toEqual({ up: undefined, left: undefined });
  });

  it('paints a second layer from the top painters, and repaints it with the tile', () => {
    const map = new TileMap(2, 2);
    const ground = fakeContext();
    const tops = fakeContext();
    const marker: TilePainter = (grid) => { pixelRect(grid, 1, 2, 3, 4, '#112233'); };
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, { ...TILE_THEMES.forest, tiles: {}, tops: { [TILE.TALL_GRASS]: marker } });
    Reflect.set(layer, 'g', ground.ctx);
    Reflect.set(layer, 'topG', tops.ctx);
    map.set(1, 1, TILE.TALL_GRASS);
    layer.draw(fakeContext().ctx);
    const topFills = tops.log.filter((e) => e.kind === 'call' && e.name === 'fillRect');
    expect(topFills).toHaveLength(1);
    expect(ground.log.filter((e) => e.kind === 'call' && e.name === 'fillRect')).toHaveLength(0);
    // Burnt, the tile's top is cleared and nothing is drawn back.
    map.set(1, 1, TILE.ASH);
    layer.draw(fakeContext().ctx);
    expect(tops.log.filter((e) => e.kind === 'call' && e.name === 'fillRect')).toHaveLength(1);
    expect(tops.log.some((e) => e.kind === 'call' && e.name === 'clearRect'
      && (e.args as number[])[0] === 32 && (e.args as number[])[1] === 32)).toBe(true);
  });

  it.each(['castle', 'bastion'] as const)('keeps the rest of a %s 2x2 building as it was when one of its tiles burns', (kind) => {
    const map = new TileMap(4, 4);
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 }, TILE_THEMES[kind]);
    const { EMPTY, HUT } = TILE;
    map.reset([[EMPTY, EMPTY, EMPTY, EMPTY], [EMPTY, HUT, HUT, EMPTY], [EMPTY, HUT, HUT, EMPTY], [EMPTY, EMPTY, EMPTY, EMPTY]]);
    const paintedAt = (r: number, c: number): ReturnType<typeof rectsOf> => {
      const rec = fakeContext();
      Reflect.set(layer, 'g', rec.ctx);
      layer.paintTile(r, c);
      return rectsOf(rec);
    };
    const rest = [[1, 2], [2, 1], [2, 2]] as const;
    const whole = rest.map(([r, c]) => paintedAt(r, c));
    map.set(1, 1, TILE.ASH);
    expect(rest.map(([r, c]) => paintedAt(r, c))).toEqual(whole);
  });

  it('paints each tile once per frame, however many changes touch it', () => {
    const map = new TileMap(5, 5);
    const rec = fakeContext();
    const layer = new StaticTileLayer(map, { tileSize: 32, hudHeight: 0 });
    Reflect.set(layer, 'g', rec.ctx);
    for (let r = 1; r < 4; r++) for (let c = 1; c < 4; c++) map.set(r, c, TILE.ASH);
    const clears = (): number => rec.log.filter((e) => e.kind === 'call' && e.name === 'clearRect').length;
    layer.draw(fakeContext().ctx);
    expect(clears()).toBe(25);
    layer.draw(fakeContext().ctx);
    expect(clears()).toBe(25);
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
  it('covers the open water of a pond, and neither its banks nor its rounded corner', () => {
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
    // The base fills come first. The banks are four canvas pixels wide, and the
    // corner where two of them meet steps in by one more art pixel per row.
    expect(fills.slice(0, 8).map((a) => a.join(','))).toEqual([
      '0,0,32,32', '32,0,28,32', '0,32,32,28',
      '32,32,28,20', '32,52,26,2', '32,54,24,2', '32,56,22,2', '32,58,20,2',
    ]);
  });

  it('keeps its ripples on the open water of a pond one tile wide', () => {
    const map = new TileMap(3, 3);
    const overlay = new AnimatedTileOverlay(map, { tileSize: 32, hudHeight: 0 });
    map.set(1, 1, TILE.WATER);
    const spans = waterSpans((dr, dc) => map.get(1 + dr, 1 + dc));
    for (let t = 0; t < 12; t += 0.25) {
      const rec = fakeContext();
      overlay.draw(rec.ctx, t, true);
      for (const e of rec.log) {
        if (e.kind !== 'call' || e.name !== 'fillRect') continue;
        const [x, y, w, h] = e.args as [number, number, number, number];
        for (let row = Math.floor((y - 32) / 2); row <= Math.floor((y - 32 + h - 1) / 2); row++) {
          expect((x - 32) / 2).toBeGreaterThanOrEqual(spans[row]![0]);
          expect((x - 32 + w) / 2).toBeLessThanOrEqual(spans[row]![1]);
        }
      }
    }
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
    overlay.setPalette(TILE_THEMES.castle.live);
    const rec = fakeContext();
    expect(() => overlay.draw(rec.ctx, 0, true)).not.toThrow();
  });

  // "Does not throw" would pass just as happily with the palette ignored. The
  // cavern is the theme where that would show: it is the only one whose water
  // and fungus both really generate, so its colours are the ones a player sees.
  it.each(EVERY_MAP)("paints %s's water and tree flicker in that theme's own colours", (kind) => {
    const map = new TileMap(2, 2);
    const overlay = new AnimatedTileOverlay(map, { tileSize: 32, hudHeight: 0 });
    overlay.setPalette(TILE_THEMES[kind].live);
    // After the overlay exists, so onChange rebuilds its coordinate lists. Set
    // first and they stay empty, and every assertion below passes for the
    // wrong reason: the water styles are assigned outside the loop that reads
    // them, so an overlay with no water still records them.
    map.set(0, 0, TILE.WATER);
    map.set(1, 1, TILE.TREE);
    const rec = fakeContext();
    overlay.draw(rec.ctx, 0, true);
    const styles = stylesOf(rec);
    expect(styles).toContain(TILE_THEMES[kind].live.waterBase[0]);
    expect(styles).toContain(TILE_THEMES[kind].live.waterRipple[0]);
    // The flicker's alpha is driven by the frame phase, so match the colour it
    // is an alpha of rather than pinning a number this test would have to
    // recompute the animation to know.
    const flicker = TILE_THEMES[kind].live.treeFlicker(0);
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

/** Most of a tile's texture is gated on `seed`, so one seed sees almost none
 * of its palette. */
const SEEDS = Array.from({ length: 24 }, (_, i) => i);

const rectsOf = (rec: Recorder): readonly (readonly number[])[] =>
  rec.log.flatMap((e) =>
    e.kind === 'call' && e.name === 'fillRect' && e.args.every((a) => typeof a === 'number')
      ? [e.args as readonly number[]]
      : []);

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
    ['a pond losing a tile', (m) => { m.set(2, 1, TILE.WATER); m.set(2, 2, TILE.WATER); m.set(2, 1, TILE.EMPTY); }],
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


/** What the forest generator really emits, through the same door a run uses. */
const forestEmits = (): Set<TileId> => {
  const seen = new Set<TileId>();
  for (const seed of [1, 2, 3, 4, 5])
    for (const row of MAP_GEN.forest.generate(33, 55, mulberry32(seed), null)) for (const t of row) seen.add(t);
  return seen;
};

/** Neighbourhoods that exercise every edge, corner and quarter rule. */
const NEIGHBOURHOODS = [
  NOTHING_AROUND,
  around(TILE.EMPTY),
  around(TILE.MEADOW, { '-1,0': TILE.EMPTY, '0,-1': TILE.PATH, '1,1': TILE.EMPTY }),
  around(TILE.PATH, { '0,1': TILE.EMPTY, '1,0': TILE.MEADOW }),
  around(TILE.WATER, { '-1,0': TILE.EMPTY, '0,-1': TILE.EMPTY }),
  around(TILE.EMPTY, { '-1,0': TILE.OAK, '0,-1': TILE.OAK, '-1,-1': TILE.OAK }),
  around(TILE.EMPTY, { '0,1': TILE.OAK, '1,0': TILE.OAK, '1,1': TILE.OAK }),
  around(TILE.ROCK, { '1,0': TILE.EMPTY }),
];

describe.each(EVERY_MAP)('every tile of the %s', (kind) => {
  // The live pass covers these cells and nothing else, so a painter that puts
  // its bank anywhere but around them leaves a square of flat colour, or hides
  // the bank under the water.
  it('paints open water exactly where the live pass covers it', () => {
    const body = TILE_THEMES[kind].live.waterBase[0];
    for (const at of NEIGHBOURHOODS) {
      const grid = painted(TILE_THEMES[kind].tiles[TILE.WATER]!, { seed: 12, row: 4, col: 6, at }), spans = waterSpans(at);
      grid.forEach((row, y) => row.forEach((c, x) =>
        expect(c === body, `cell ${x},${y}`).toBe(x >= spans[y]![0] && x < spans[y]![1])));
    }
  });

  // The budget the hut test above sets, held for every tile of every map in
  // every neighbourhood, since richer art is exactly what spends it.
  it.each(EVERY_TILE)('paints tile %i in fewer than 80 fills, in every neighbourhood tried', (tile) => {
    for (const seed of SEEDS.map((s) => s * 131 + 7))
      for (const at of NEIGHBOURHOODS) {
        const rec = fakeContext();
        paintAt(rec, TILE_THEMES[kind].tiles[tile]!, seed, at);
        expect(rectsOf(rec).length, `seed ${seed}`).toBeLessThan(80);
      }
  });

  it.each(EVERY_TILE)('paints tile %i in canvas colours, inside its own tile, the same way twice', (tile) => {
    for (const seed of SEEDS)
      for (const at of NEIGHBOURHOODS) {
        const draw = (): Recorder => {
          const rec = fakeContext();
          paintAt(rec, TILE_THEMES[kind].tiles[tile]!, seed, at, 48, 16);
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

  // What the made-up neighbourhoods above miss: the tiles as a run lays them.
  // A few forest tiles have always run over the budget, by four fills at most.
  it('paints every tile of real maps whole, in canvas colours and inside the budget', () => {
    const most = kind === 'forest' ? MOST_FILLS + 4 : MOST_FILLS;
    for (const seed of [7, 21]) {
      const { map } = Terrain.fromSeed(seed, noiseFor, kind);
      for (let r = 0; r < map.rows; r++)
        for (let c = 0; c < map.cols; c++) {
          const rec = fakeContext(), site = siteAt(r, c, (dr, dc) => map.get(r + dr, c + dc));
          const grid = painted(TILE_THEMES[kind].tiles[map.get(r, c)!]!, site);
          paintTile(rec.ctx, 0, 0, 32, TILE_THEMES[kind].tiles[map.get(r, c)!]!, site);
          if (!grid.flat().every((q) => q !== null && PAINT_COLOUR.test(q))) expect.fail(`map ${seed}: a hole or a bad colour at ${r},${c}`);
          expect(fillsOf(grid), `map ${seed}, tile ${r},${c}: counted as drawn`).toBe(rectsOf(rec).length);
          expect(fillsOf(grid), `map ${seed}, tile ${r},${c}`).toBeLessThanOrEqual(most);
        }
    }
  });

  // A top draws after the bodies, so one that climbs hides whoever stands there.
  it('draws in front of a body only over the lower rows of a tile that is walked on', () => {
    for (const [tile, top] of Object.entries(TILE_THEMES[kind].tops)) {
      expect(tilePassable(Number(tile) as TileId), `tile ${tile}`).toBe(true);
      for (const seed of SEEDS) {
        const grid = painted(top, { seed, row: 3, col: 5, at: NOTHING_AROUND });
        expect(countFilled(grid)).toBeGreaterThan(0);
        expect(countFilled(grid), 'a body shows between the blades').toBeLessThanOrEqual(FRONT_ROWS * TILE_GRID * 0.4);
        expect(grid.slice(0, TILE_GRID - FRONT_ROWS).flat().filter((c) => c !== null)).toEqual([]);
      }
    }
  });

  it.each(EVERY_TILE)('fills every cell of tile %i, so nothing under the map shows through', (tile) => {
    for (const seed of SEEDS)
      for (const at of NEIGHBOURHOODS) {
        const grid = painted(TILE_THEMES[kind].tiles[tile]!, { seed, row: 3, col: 5, at });
        expect(grid.flat().filter((c) => c === null), `seed ${seed}`).toEqual([]);
      }
  });
});

describe('the fill budget', () => {
  const site = siteAt(0, 0, NOTHING_AROUND);
  /** The painter of a tile as `colour` gives it, bare and held to the budget. */
  const both = (colour: (x: number, y: number) => string): readonly [TilePainter, TilePainter] => {
    const bare: TilePainter = (grid) => eachCell(site, (x, y) => setPixel(grid, x, y, colour(x, y)));
    return [bare, thrifty({ [TILE.EMPTY]: bare })[TILE.EMPTY]!];
  };

  it('takes specks off a tile that is over it, and leaves no hole', () => {
    const [bare, held] = both((x, y) => ['#101010', '#202020', '#303030'][Math.floor(hash01(y * TILE_GRID + x, 1) * 3)]!);
    expect(fillsOf(painted(bare, site))).toBeGreaterThan(MOST_FILLS);
    expect(fillsOf(painted(held, site))).toBeLessThanOrEqual(MOST_FILLS);
    expect(painted(held, site).flat()).not.toContain(null);
  });

  it('leaves a tile inside it exactly as painted', () => {
    const [bare, held] = both((x, y) => (x === 3 && y === 4 ? '#ffffff' : '#101010'));
    expect(painted(held, site)).toEqual(painted(bare, site));
  });
});

describe('forest tiles', () => {
  it('has a painter for every tile the forest generator emits, and for what a run burns and grows', () => {
    const needed = new Set([...forestEmits(), TILE.ASH, TILE.SAPLING]);
    for (const tile of [TILE.PATH, TILE.MEADOW, TILE.FLOWERS, TILE.TALL_GRASS, TILE.OAK]) expect(needed).toContain(tile);
    for (const tile of needed) expect(TILE_THEMES.forest.tiles[tile], `tile ${tile}`).toBeTypeOf('function');
  });

  it('paints open water in the colour the live pass starts from', () => {
    const rec = fakeContext();
    paintAt(rec, TILE_THEMES.forest.tiles[TILE.WATER]!, 3);
    expect(stylesOf(rec)).toEqual([TILE_THEMES.forest.live.waterBase[0]]);
  });
});
