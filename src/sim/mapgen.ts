/** Procedural terrain generation. Pure: all randomness injected. */

import type { Rng } from './rng';
import { TILE, tilePassable, type TileGrid, type TileId } from './tilemap';

/** Coherent 2-D noise in [-1, 1]. Null when no noise source is available. */
export type Noise2D = (x: number, y: number) => number;

/*
 * The arena's fixed furniture, as three predicates rather than three copies of
 * the same arithmetic. Every map crows live on owes them the same three
 * guarantees, and the second map to want them is the point at which "the
 * generator that happens to be first" stops being the right home.
 *
 * Pure and rng-free on purpose: `generateGrid` below still consumes its random
 * numbers in exactly the order it always did, so extracting these left every
 * existing seed generating the map it generated before.
 */

/**
 * The two columns down the right edge, left passable on every map. Crows spawn
 * off the right of the canvas and fly in, and an aggro one paths the rest of
 * the way with A*, so a map that walls this off gives them nothing to enter
 * through.
 */
export const isCrowCorridor = (c: number, cols: number): boolean => c >= cols - 2;

/**
 * The solid rim: top row, bottom row and left column, stopping short of the
 * crow corridor. The right edge is deliberately unwalled — that is the
 * corridor's whole job.
 */
export const isArenaBorder = (r: number, c: number, rows: number, cols: number): boolean =>
  (r === 0 || r === rows - 1 || c === 0) && !isCrowCorridor(c, cols);

/**
 * The block a run starts in, kept clear of anything solid so a fresh spawn
 * never lands inside terrain.
 */
export const isSpawnZone = (r: number, c: number, rows: number): boolean =>
  c >= 1 && c <= 4 && Math.abs(r - Math.floor(rows / 2)) <= 3;

/**
 * What has to surround an oak. `apart` only keeps it off the next oak, which is
 * what lets `oakCells` tell their quarters apart. `walkable` also wants every
 * tile around it passable, so a big solid object can never close a way through.
 */
export type OakRing = 'apart' | 'walkable';

/**
 * A map's ground detail: how much of the open ground each kind takes, and how
 * many oaks and paths a map gets. Shares are of the open ground the plain map
 * leaves. The names are the forest's, as in TILE; every theme draws its own art
 * for them.
 */
export interface GroundDecor {
  /** Share of the open ground laid as light grass patches. */
  readonly meadow: number;
  /** Share laid as tall grass. */
  readonly tallGrass: number;
  /** Share laid as flowers. */
  readonly flowers: number;
  /** Fewest and most 2x2 oaks. */
  readonly oaks: readonly [number, number];
  /** What has to surround each oak. */
  readonly oakRing: OakRing;
  /** Fewest and most paths, each from a hut toward the farther wall. */
  readonly paths: readonly [number, number];
  /** How much a path winds. Zero takes the shortest way. */
  readonly pathWander: number;
}

/** The forest's medium amounts, chosen by Alex (2026-12-24). */
export const FOREST_DECOR: GroundDecor = {
  meadow: 0.15,
  tallGrass: 0.05,
  flowers: 0.03,
  oaks: [3, 5],
  oakRing: 'apart',
  paths: [1, 2],
  pathWander: 3,
};

/**
 * Builds the terrain grid. Border walls with an open crow corridor on the
 * right, a clear player spawn zone, three independent noise layers for water,
 * rock, and forest, then 1-2 destructible 2x2 huts. With `decor`, the map's
 * oaks, paths and ground detail go on the open ground after that, consuming
 * random numbers only after everything above, so a seed keeps every rock, tree,
 * pond and hut it had.
 *
 * With a null noise source, tiles scatter randomly instead of clustering
 * (same graceful fallback the CDN version had).
 */
export function generateGrid(
  rows: number,
  cols: number,
  rng: Rng,
  noise: Noise2D | null,
  density = 1,
  decor?: GroundDecor,
): TileGrid {
  // How much of the clutter to keep. One is the single-player map, which was
  // built for crows flying a corridor and is dense enough that a third of it
  // stops an arrow. A duel wants cover, not a thicket, so the battle map passes
  // less and the thresholds move towards one in proportion.
  const cut = (base: number) => 1 - (1 - base) * density;
  const waterAt = cut(0.76);
  const rockAt = cut(0.77);
  const treeAt = cut(0.76);
  const grid: TileGrid = [];
  const sx = rng() * 200;
  const sy = rng() * 200;
  const n2d = noise
    ? (c: number, r: number, scale: number, ox: number, oy: number) =>
        (noise(c * scale + ox + sx, r * scale + oy + sy) + 1) / 2
    : () => rng();

  const midRow = Math.floor(rows / 2);
  for (let r = 0; r < rows; r++) {
    const row = new Array<TileId>(cols).fill(TILE.EMPTY);
    grid[r] = row;
    for (let c = 0; c < cols; c++) {
      // Hard border walls: top row, bottom row, left col; crow corridor stays open
      if (isArenaBorder(r, c, rows, cols)) {
        row[c] = rng() < 0.6 ? TILE.ROCK : TILE.TREE;
        continue;
      }
      if (isSpawnZone(r, c, rows)) continue;
      if (isCrowCorridor(c, cols)) continue;
      // Each biome has its own noise layer at its own scale; offsets decorrelate.
      const nW = n2d(c, r, 0.1, 0, 0);
      const nR = n2d(c, r, 0.18, 47, 19);
      const nT = n2d(c, r, 0.15, 83, 61);
      // Priority: water > rock > tree (water wins ties so ponds stay contiguous)
      if (nW > waterAt) row[c] = TILE.WATER;
      else if (nR > rockAt) row[c] = TILE.ROCK;
      else if (nT > treeAt) row[c] = TILE.TREE;
    }
  }

  placeHuts(grid, rows, cols, rng, midRow);
  if (decor) decorate(grid, rng, noise, decor);
  return grid;
}

/** Open ground the decor may change: not the spawn block, not the corridor. */
const decorable = (grid: TileGrid, r: number, c: number, rows: number, cols: number): boolean =>
  grid[r]?.[c] === TILE.EMPTY && !isSpawnZone(r, c, rows) && !isCrowCorridor(c, cols);

/** A whole number in [lo, hi], from one draw. */
const between = (rng: Rng, [lo, hi]: readonly [number, number]): number => lo + Math.floor(rng() * (hi - lo + 1));

/**
 * Lays a map's ground detail over the open ground of a finished grid. Every
 * generator calls it last, so what it draws from `rng` moves nothing already
 * standing. Changes only EMPTY tiles.
 */
export function decorate(grid: TileGrid, rng: Rng, noise: Noise2D | null, decor: GroundDecor): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const open = grid.flat().filter((t) => t === TILE.EMPTY).length;
  placeOaks(grid, rows, cols, rng, between(rng, decor.oaks), decor.oakRing);
  layPaths(grid, rows, cols, rng, between(rng, decor.paths), decor.pathWander);
  // Each layer is its own noise field at its own scale, so patches are broad,
  // tall grass comes in clumps and flowers in small beds. Without noise the
  // ranking is random, which keeps the amounts and loses only the clustering.
  const sx = rng() * 200;
  const sy = rng() * 200;
  const field = (scale: number, ox: number) => (r: number, c: number): number =>
    noise ? noise(c * scale + ox + sx, r * scale + ox + sy) : rng();
  layGround(grid, rows, cols, TILE.MEADOW, Math.round(open * decor.meadow), field(0.12, 131));
  layGround(grid, rows, cols, TILE.TALL_GRASS, Math.round(open * decor.tallGrass), field(0.22, 257));
  layGround(grid, rows, cols, TILE.FLOWERS, Math.round(open * decor.flowers), field(0.35, 389));
}

/** The `count` open tiles that rank highest in `rank` become `tile`. */
function layGround(
  grid: TileGrid, rows: number, cols: number, tile: TileId, count: number,
  rank: (r: number, c: number) => number,
): void {
  const spots: Array<{ r: number; c: number; v: number }> = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (decorable(grid, r, c, rows, cols)) spots.push({ r, c, v: rank(r, c) });
  spots.sort((a, b) => b.v - a.v || a.r - b.r || a.c - b.c);
  for (const { r, c } of spots.slice(0, count)) {
    const row = grid[r];
    if (row) row[c] = tile;
  }
}

/** Whether a tile may stand in an oak's ring; see OakRing. */
const RING_ALLOWS: Record<OakRing, (t: TileId | undefined) => boolean> = {
  apart: (t) => t !== TILE.OAK,
  walkable: tilePassable,
};

/**
 * 2x2 oaks on open ground, each with the ring its map asks for. Placed like
 * huts: a bounded number of tries, so a crowded map simply gets fewer.
 */
function placeOaks(grid: TileGrid, rows: number, cols: number, rng: Rng, wanted: number, ring: OakRing): void {
  let placed = 0;
  for (let tries = 0; placed < wanted && tries < 200; tries++) {
    const r0 = 1 + Math.floor(rng() * (rows - 3));
    const c0 = 1 + Math.floor(rng() * (cols - 4));
    let ok = true;
    for (let dr = -1; dr <= 2 && ok; dr++)
      for (let dc = -1; dc <= 2 && ok; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        const inside = dr >= 0 && dr < 2 && dc >= 0 && dc < 2;
        if (inside) ok = decorable(grid, r, c, rows, cols);
        else ok = RING_ALLOWS[ring](grid[r]?.[c]);
      }
    if (!ok) continue;
    for (let dr = 0; dr < 2; dr++)
      for (let dc = 0; dc < 2; dc++) {
        const row = grid[r0 + dr];
        if (row) row[c0 + dc] = TILE.OAK;
      }
    placed++;
  }
}

/**
 * Dirt paths from the huts to the farther of the top and bottom walls, so a
 * hut near a wall still gets a road across the map rather than a doorstep. Each path
 * is the cheapest route over open ground, where every tile costs one plus a
 * random amount up to `wander`, so routes wind instead of running straight. A
 * path leaves from any open tile around its hut. When a hut is walled in, or
 * there is no hut, the path starts from a random open tile instead, a few
 * tries over; a path that still cannot reach its wall is left out.
 */
function layPaths(grid: TileGrid, rows: number, cols: number, rng: Rng, wanted: number, wander: number): void {
  const huts: Array<[number, number]> = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (grid[r]?.[c] === TILE.HUT && grid[r - 1]?.[c] !== TILE.HUT && grid[r]?.[c - 1] !== TILE.HUT) huts.push([r, c]);
  const weight = Array.from({ length: rows * cols }, () => 1 + rng() * wander);
  const open = (r: number, c: number): boolean =>
    decorable(grid, r, c, rows, cols) || grid[r]?.[c] === TILE.PATH;
  // The rows just inside the top and bottom walls, however thick a map's walls are.
  const openRows = Array.from({ length: rows }, (_, r) => r).filter((r) => grid[r]?.some((_, c) => open(r, c)));
  const firstOpen = openRows[0] ?? 1;
  const lastOpen = openRows[openRows.length - 1] ?? rows - 2;
  const around = ([r0, c0]: readonly [number, number]): Array<[number, number]> => {
    const ring: Array<[number, number]> = [];
    for (let dr = -1; dr <= 2; dr++)
      for (let dc = -1; dc <= 2; dc++)
        if ((dr < 0 || dr > 1 || dc < 0 || dc > 1) && open(r0 + dr, c0 + dc)) ring.push([r0 + dr, c0 + dc]);
    return ring;
  };
  for (let p = 0; p < wanted; p++) {
    const hut = huts[p];
    let route: Array<[number, number]> = [];
    for (let attempt = 0; route.length === 0 && attempt < 6; attempt++) {
      const from: Array<[number, number]> = hut && attempt === 0
        ? around(hut)
        : [[2 + Math.floor(rng() * (rows - 4)), 5 + Math.floor(rng() * (cols - 10))]];
      const row0 = from[0]?.[0] ?? 0;
      route = cheapestRoute(rows, cols, from, row0 < rows / 2 ? lastOpen : firstOpen, open, weight);
    }
    for (const [r, c] of route) {
      const row = grid[r];
      if (row) row[c] = TILE.PATH;
    }
  }
}

/**
 * The cheapest 4-connected route from any of `starts` to any tile of row `goalRow`,
 * over tiles `open` allows, as Dijkstra finds it. Empty when there is none.
 * The grid is 55 by 33, so a linear scan for the next tile is fast enough.
 */
function cheapestRoute(
  rows: number, cols: number, starts: ReadonlyArray<readonly [number, number]>, goalRow: number,
  open: (r: number, c: number) => boolean, weight: readonly number[],
): Array<[number, number]> {
  const cost = new Array<number>(rows * cols).fill(Infinity);
  const from = new Array<number>(rows * cols).fill(-1);
  const done = new Array<boolean>(rows * cols).fill(false);
  for (const [r, c] of starts) if (open(r, c)) cost[r * cols + c] = 0;
  for (;;) {
    let best = -1;
    for (let i = 0; i < cost.length; i++)
      if (!done[i] && cost[i]! < Infinity && (best < 0 || cost[i]! < cost[best]!)) best = i;
    if (best < 0) return [];
    done[best] = true;
    const r = Math.floor(best / cols);
    const c = best % cols;
    if (r === goalRow) {
      const route: Array<[number, number]> = [];
      for (let i = best; i >= 0; i = from[i]!) route.push([Math.floor(i / cols), i % cols]);
      return route;
    }
    for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]] as const) {
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || !open(nr, nc)) continue;
      const j = nr * cols + nc;
      const next = cost[best]! + weight[j]!;
      if (next < cost[j]!) { cost[j] = next; from[j] = best; }
    }
  }
}

/** Columns kept clear of huts on the west edge, where the player spawns. */
const HUT_WEST_MARGIN = 5;

function placeHuts(grid: TileGrid, rows: number, cols: number, rng: Rng, midRow: number): void {
  const numHuts = rng() < 0.6 ? 2 : 1;
  let placed = 0;
  let tries = 0;
  while (placed < numHuts && tries < 60) {
    tries++;
    // Huts sit between the spawn block and the crow corridor. The row draw
    // below already scales; this was a fixed 5..19, so on a wider grid every
    // hut still landed in the western third and the rest of the map had none.
    // Six tenths of the buildable ground, which is 15 columns on the shipped
    // 33 — the same band, expressed as a share of the grid instead of a count.
    const hutBand = Math.round((cols - HUT_WEST_MARGIN - 3) * 0.6);
    const hc = HUT_WEST_MARGIN + Math.floor(rng() * hutBand);
    const hr = 1 + Math.floor(rng() * (rows - 4));
    if (hc <= 4 && hr >= midRow - 3 && hr <= midRow + 3) continue;
    if (hc >= cols - 3) continue;
    // Need a 2x2 footprint of EMPTY tiles, plus at least a 1-tile gap around it
    let ok = true;
    for (let dr = -1; dr <= 2 && ok; dr++)
      for (let dc = -1; dc <= 2 && ok; dc++) {
        const t = grid[hr + dr]?.[hc + dc];
        if (t === undefined) continue;
        if (dr >= 0 && dr < 2 && dc >= 0 && dc < 2) {
          if (t !== TILE.EMPTY) ok = false;
        } else if (t === TILE.HUT) {
          ok = false;
        }
      }
    if (!ok) continue;
    for (let dr = 0; dr < 2; dr++)
      for (let dc = 0; dc < 2; dc++) {
        const row = grid[hr + dr];
        if (row) row[hc + dc] = TILE.HUT;
      }
    placed++;
  }
}
