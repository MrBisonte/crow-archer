/**
 * What every map's tile art is built from: the shape of a painter, the blit,
 * and the shapes more than one map draws.
 *
 * A map's own file (forest-tiles.ts, castle-tiles.ts and so on) holds its
 * palette and its painters and nothing else. tiles.ts owns the offscreen layer
 * and the table of which map uses which file.
 */

import { TILE, type TileId } from '../sim/tilemap';
import { makePixelGrid, pixelEllipse, pixelRect, setPixel, shadeHex, type PixelGrid } from './pixel-grid';

/** Logical resolution every tile paints at, blown up to fill the real tile
 * size — chunkier than a character sprite on purpose: tiles repeat across
 * the whole map, and coarser pixels read cleaner at a glance than fine
 * detail would tiled dozens of times. */
export const TILE_GRID = 16;

const N = TILE_GRID;

/**
 * The tile at an offset from the one being painted, or undefined off the grid.
 * Neighbour-aware art (a pool's bank, an oak's quarter, a wall's front) reads
 * its neighbours through this. A change repaints the 3x3 window around it, so
 * art that reads only the eight neighbours stays current.
 */
export type TileAt = (dr: number, dc: number) => TileId | undefined;

/** Where one tile stands, and what its art may depend on. */
export interface TileSite {
  /** The tile's own number, for choices that differ from tile to tile. */
  readonly seed: number;
  /** Position on the map, for a pattern larger than one tile. */
  readonly row: number;
  readonly col: number;
  readonly at: TileAt;
}

/** Paints one tile's art into a TILE_GRID square grid. Every cell must be filled, except in a top. */
export type TilePainter = (grid: PixelGrid, site: TileSite) => void;

/** A painter per tile kind. */
export type TilePainters = Partial<Record<TileId, TilePainter>>;

/** The live-animated colours a theme needs: water's two-phase base and its
 * ripple bands, and the tint the TREE tile's slot flickers (a canopy
 * highlight in the forest, embers on a crate elsewhere). Ash keeps one look
 * across themes — charred rubble reads the same regardless of what burned. */
export interface AnimatedPalette {
  waterBase: readonly [string, string];
  waterRipple: readonly [string, string];
  treeFlicker: (alpha: number) => string;
}

/** Rows of a tile a top may cover, counted up from the bottom: a walker's feet, never the body. */
export const FRONT_ROWS = 6;

/** Everything one map's art is. */
export interface TileTheme {
  /** The painter of every tile kind a map can hold. */
  readonly tiles: TilePainters;
  /** What a tile draws in front of the bodies standing on it. */
  readonly tops: TilePainters;
  readonly live: AnimatedPalette;
}

/** The map pixel of a tile's top-left cell. */
export const originOf = (site: TileSite): readonly [number, number] => [site.col * N, site.row * N];

/** Runs `paint` for each cell of a tile, with the map pixel it stands on. */
export function eachCell(site: TileSite, paint: (x: number, y: number, mx: number, my: number) => void): void {
  const [ox, oy] = originOf(site);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) paint(x, y, ox + x, oy + y);
}

/**
 * Draws one tile at (x, y), `ts` px a side. The commonest colour goes down as
 * one rect for the whole tile, then only the other runs, and a run repeated on
 * the rows below it is one taller rect. Contact shadows are rgba cells: they
 * land on that first fill, so they darken the ground under them rather than the
 * empty layer.
 */
export function paintTile(
  g: CanvasRenderingContext2D, x: number, y: number, ts: number, painter: TilePainter, site: TileSite,
): void {
  const grid = makePixelGrid(N, N);
  painter(grid, site);
  blitMerged(g, grid, x, y, ts / N);
}

/** The colour most cells hold, when every cell is an opaque hex colour; else null. */
function commonestOpaque(grid: PixelGrid): string | null {
  const counts = new Map<string, number>();
  for (const row of grid)
    for (const c of row) {
      if (c === null) return null;
      if (c.startsWith('#')) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  let best: string | null = null, most = 0;
  for (const [c, n] of counts) if (n > most) { best = c; most = n; }
  return best;
}

/** A rect of one colour, built up row by row while each next row repeats its run. */
export interface RunRect { readonly x0: number; readonly x1: number; readonly y0: number; y1: number; readonly c: string }

/** The rects a painted tile blits to, in drawing order: the base over the whole tile, then the merged runs. */
export function tileRects(grid: PixelGrid): RunRect[] {
  const base = commonestOpaque(grid);
  const out: RunRect[] = [];
  if (base) out.push({ x0: 0, x1: grid[0]!.length, y0: 0, y1: grid.length, c: base });
  let above: (RunRect | undefined)[] = [];
  for (const [y, row] of grid.entries()) {
    const here: (RunRect | undefined)[] = [];
    for (let x = 0; x < row.length;) {
      const c = row[x]!;
      let end = x + 1;
      while (end < row.length && row[end] === c) end++;
      if (c !== null && c !== base) {
        const up = above[x];
        const rect = up && up.x1 === end && up.c === c ? up : { x0: x, x1: end, y0: y, y1: y, c };
        if (rect !== up) out.push(rect);
        rect.y1 = y + 1;
        here[x] = rect;
      }
      x = end;
    }
    above = here;
  }
  return out;
}

/** The most rects a tile should cost to blit. tiles.test.ts samples every map for it; a rare forest or castle tile runs a few over. */
export const MOST_FILLS = 79;

/** How many rects a painted tile costs to blit. */
export const fillsOf = (grid: PixelGrid): number => tileRects(grid).length;

/** Paints a rect over with what stands beside it, on its left or, at the tile's edge, on its right. */
function dissolve(grid: PixelGrid, r: RunRect): void {
  for (let y = r.y0; y < r.y1; y++) {
    const beside = grid[y]?.[r.x0 - 1] ?? grid[y]?.[r.x1];
    if (beside) for (let x = r.x0; x < r.x1; x++) setPixel(grid, x, y, beside);
  }
}

/**
 * Takes a painted tile's smallest specks off, a few at a time, until it fits the
 * fill budget. Detail that follows noise over the whole map gives one tile now
 * and then an unlucky share of it. Most tiles pass as they are.
 */
function trim(grid: PixelGrid): void {
  for (let pass = 0; pass < N; pass++) {
    const [, ...runs] = tileRects(grid);
    const over = runs.length + 1 - MOST_FILLS;
    if (over <= 0) return;
    const area = (r: RunRect): number => (r.x1 - r.x0) * (r.y1 - r.y0);
    runs.sort((a, b) => area(a) - area(b) || a.y0 - b.y0 || a.x0 - b.x0);
    for (const r of runs.slice(0, over + 2)) dissolve(grid, r);
  }
}

/** The same painters, each held to the fill budget. */
export function thrifty(painters: TilePainters): TilePainters {
  const held: TilePainters = {};
  for (const [tile, paint] of Object.entries(painters))
    held[Number(tile) as TileId] = (grid, site) => { paint(grid, site); trim(grid); };
  return held;
}

/** The rich painter, or the plainer one where the rich one costs more fills than a tile may. */
export const within = (rich: TilePainter, plainer: TilePainter): TilePainter => (grid, site) => {
  rich(grid, site);
  if (fillsOf(grid) > MOST_FILLS) plainer(grid, site);
};

/** Blits a grid as the base fill plus merged runs; see paintTile. */
function blitMerged(g: CanvasRenderingContext2D, grid: PixelGrid, x: number, y: number, scale: number): void {
  for (const r of tileRects(grid)) {
    g.fillStyle = r.c;
    g.fillRect(x + r.x0 * scale, y + r.y0 * scale, (r.x1 - r.x0) * scale, (r.y1 - r.y0) * scale);
  }
}

/** Four tones of one lit material, darkest first. */
export interface Tones {
  dark: string;
  mid: string;
  light: string;
  hi: string;
}

// ---------------------------------------------------------------------------
// Seeded choice
// ---------------------------------------------------------------------------

/**
 * A stable number in [0, 1) from a tile's seed and a salt naming the choice.
 * `seed % k` repeats along the map's diagonals, because the seed is linear in
 * row and column; a hash does not, so a field of ground does not form stripes.
 */
export function hash01(seed: number, salt: number): number {
  let h = Math.imul(seed ^ Math.imul(salt + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** One seed from two whole numbers, for something that spans tiles: the same whichever tile asks. */
export const latticeSeed = (x: number, y: number): number => Math.imul(x, 73856093) ^ Math.imul(y, 19349663);

/** A step from 0 to 1 with no corner at either end, so the knots of a noise do not show as a grid. */
export const eased = (t: number): number => t * t * (3 - 2 * t);

/**
 * Smooth noise in [0, 1) at a map pixel, with features about `cell` pixels wide.
 * What follows it grows across tiles and never stops at a tile border.
 */
export function smoothNoise(x: number, y: number, cell: number, salt: number): number {
  const gx = x / cell, gy = y / cell, ix = Math.floor(gx), iy = Math.floor(gy);
  const tx = eased(gx - ix), ty = eased(gy - iy);
  const a = hash01(latticeSeed(ix, iy), salt), b = hash01(latticeSeed(ix + 1, iy), salt);
  const c = hash01(latticeSeed(ix, iy + 1), salt), d = hash01(latticeSeed(ix + 1, iy + 1), salt);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/** What a cell holds, asked by column and row. */
export type Field<T> = (x: number, y: number) => T;

/** Cells of margin a remembered field keeps around its tile, for painters that compare a cell with the ones near it. */
const MARGIN = 3;

/**
 * A field worked out once per cell of a tile and a margin around it, with the
 * tile's first cell at (x0, y0). An edge test asks for a cell and its four
 * neighbours, so without this the same noise is sampled five times over.
 */
export function remembered<T>(of: Field<T>, x0 = 0, y0 = 0): Field<T> {
  const w = N + MARGIN * 2, known = new Array<T | undefined>(w * w);
  return (x, y) => (known[(y - y0 + MARGIN) * w + x - x0 + MARGIN] ??= of(x, y));
}

const _shades = new Map<number, Map<string, string>>();

/** A colour scaled toward black, kept: a repaint asks for the same few thousands of times. */
export function shade(c: string, k: number): string {
  let byColour = _shades.get(k);
  if (!byColour) { byColour = new Map(); _shades.set(k, byColour); }
  let out = byColour.get(c);
  if (!out) { out = shadeHex(c, k); byColour.set(c, out); }
  return out;
}

/** Darkens a cell already painted in a hex colour, so what lies there still shows in the shadow. */
export function dim(grid: PixelGrid, x: number, y: number, k: number): void {
  const c = grid[y]?.[x];
  if (c?.startsWith('#')) setPixel(grid, x, y, shade(c, k));
}

/** A whole number in [0, n) from the seed and a salt. */
export const pick = (seed: number, salt: number, n: number): number => Math.floor(hash01(seed, salt) * n);

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

/** One round mass lit from the upper left: dark rim, mid body, light cap, a glint. */
export function shadedBlob(grid: PixelGrid, cx: number, cy: number, rx: number, ry: number, t: Tones): void {
  pixelEllipse(grid, cx, cy, rx, ry, t.dark);
  pixelEllipse(grid, cx - 0.5, cy - 0.6, rx - 0.8, ry - 0.9, t.mid);
  pixelEllipse(grid, cx - rx * 0.3, cy - ry * 0.35, rx * 0.5, ry * 0.45, t.light);
  setPixel(grid, cx - rx * 0.45, cy - ry * 0.55, t.hi);
}

/** A trunk with its lit left side and shaded right, and roots either side. */
export function trunk(grid: PixelGrid, x: number, y: number, w: number, h: number, t: Tones): void {
  pixelRect(grid, x, y, w, h, t.mid);
  pixelRect(grid, x, y, 1, h, t.light);
  pixelRect(grid, x + w - 1, y, 1, h, t.dark);
  pixelRect(grid, x - 2, y + h - 1, 2, 1, t.dark);
  pixelRect(grid, x + w, y + h - 1, 2, 1, t.dark);
}

/** Three blades of differing height: a tuft standing on the ground. */
export function tuft(grid: PixelGrid, x: number, y: number, side: string, lit: string): void {
  pixelRect(grid, x, y - 1, 1, 2, side);
  pixelRect(grid, x + 1, y - 2, 1, 3, lit);
  pixelRect(grid, x + 2, y - 1, 1, 2, side);
}

/** A canopy of lobes lit as one mass: lobes on its lower-right side take the shade tones. */
export interface Canopy {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  lit: Tones;
  shade: Tones;
}

/** Paints canopy lobes, given as [x, y, rx, ry] back to front. */
export function canopy(grid: PixelGrid, k: Canopy, lobes: readonly (readonly [number, number, number, number])[]): void {
  for (const [x, y, rx, ry] of lobes) {
    const far = (x - k.cx) / k.rx + (y - k.cy) / k.ry > 0.35;
    shadedBlob(grid, x, y, rx, ry, far ? k.shade : k.lit);
  }
}

/** A 1px line between two points, for branches. */
export function line(grid: PixelGrid, x0: number, y0: number, x1: number, y1: number, c: string): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= steps; i++) setPixel(grid, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, c);
}

// ---------------------------------------------------------------------------
// Edges: which neighbours differ, and the ragged border toward them
// ---------------------------------------------------------------------------

/** A side of a tile. */
export type Side = 'top' | 'right' | 'bottom' | 'left';

/** The four sides, clockwise from the top. */
export const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];

const STEP: Record<Side, readonly [number, number]> = { top: [-1, 0], right: [0, 1], bottom: [1, 0], left: [0, -1] };

/** One corner of a tile, named by the two sides that meet there. */
export interface Corner {
  v: 'top' | 'bottom';
  h: 'left' | 'right';
}

export const CORNERS: readonly Corner[] = [
  { v: 'top', h: 'left' }, { v: 'top', h: 'right' }, { v: 'bottom', h: 'left' }, { v: 'bottom', h: 'right' },
];

/** The cell `i` across and `j` down from a corner, measured inward. */
export const cornerCell = (k: Corner, i: number, j: number): readonly [number, number] =>
  [k.h === 'right' ? N - 1 - i : i, k.v === 'bottom' ? N - 1 - j : j];

/** The diagonal neighbour beyond a corner. */
const beyond = (at: TileAt, k: Corner): TileId | undefined => at(STEP[k.v][0], STEP[k.h][1]);

/**
 * A band along one side: `len` pixels along it from `along`, `depthLen` deep
 * from `depth0` pixels in from the edge.
 */
export function sideRect(
  grid: PixelGrid, side: Side, along: number, len: number, depth0: number, depthLen: number, c: string,
): void {
  if (side === 'top') pixelRect(grid, along, depth0, len, depthLen, c);
  else if (side === 'bottom') pixelRect(grid, along, N - depth0 - depthLen, len, depthLen, c);
  else if (side === 'left') pixelRect(grid, depth0, along, depthLen, len, c);
  else pixelRect(grid, N - depth0 - depthLen, along, depthLen, len, c);
}

const SIDE_SALT: Record<Side, number> = { top: 0, right: 1, bottom: 2, left: 3 };

/**
 * Lets the neighbour's ground into this tile along one side, in segments of
 * differing depth, with a one-pixel rim of `rim` between the two. A straight
 * edge at every tile boundary is what made a patch read as squares.
 */
export function raggedEdge(grid: PixelGrid, side: Side, seed: number, outer: string, b: Border): void {
  const salt = 500 + SIDE_SALT[side] * 32;
  for (let along = 0, i = 0; along < N; i++) {
    const len = Math.min(N - along, 2 + pick(seed, salt + i, 4));
    const depth = b.depth[0] + pick(seed, salt + 8 + i, b.depth[1] - b.depth[0] + 1);
    sideRect(grid, side, along, len, 0, depth, outer);
    sideRect(grid, side, along, len, depth, 1, b.rim);
    along += len;
  }
}

/** Rounds a corner where two open sides meet: a triangle of `outer`, rimmed. */
export function roundCorner(grid: PixelGrid, k: Corner, outer: string, rim: string): void {
  for (let i = 0; i < 6; i++)
    for (let j = 0; i + j < 6; j++) {
      const [x, y] = cornerCell(k, i, j);
      if (i + j < 5) setPixel(grid, x, y, outer);
      else if (grid[y]?.[x] !== outer) setPixel(grid, x, y, rim);
    }
}

/** A nub of `outer` in a corner whose two sides continue but whose diagonal does not. */
export function notchCorner(grid: PixelGrid, k: Corner, outer: string, rim: string): void {
  const [x, y] = cornerCell(k, 0, 0);
  setPixel(grid, x, y, outer);
  for (const [i, j] of [[1, 0], [0, 1]] as const) {
    const [cx, cy] = cornerCell(k, i, j);
    setPixel(grid, cx, cy, rim);
  }
}

/** How a patch meets what surrounds it. */
export interface Border {
  /** Whether a neighbour is not part of this patch. Off the grid counts as part. */
  differs: (t: TileId | undefined) => boolean;
  /** The ground let in from a differing neighbour. */
  outer: (t: TileId | undefined) => string;
  rim: string;
  /** How far the neighbour's ground reaches in, fewest and most pixels. */
  depth: readonly [number, number];
}

/** Breaks every side and corner of a patch that faces something else. */
export function breakBorder(grid: PixelGrid, seed: number, at: TileAt, b: Border): void {
  const open = (s: Side): boolean => b.differs(at(...STEP[s]));
  for (const side of SIDES) if (open(side)) raggedEdge(grid, side, seed, b.outer(at(...STEP[side])), b);
  for (const k of CORNERS) {
    if (open(k.v) && open(k.h)) roundCorner(grid, k, b.outer(at(...STEP[k.v])), b.rim);
    else if (!open(k.v) && !open(k.h) && b.differs(beyond(at, k))) notchCorner(grid, k, b.outer(beyond(at, k)), b.rim);
  }
}

// ---------------------------------------------------------------------------
// Neighbours: walls and pools
// ---------------------------------------------------------------------------

/** Whether a neighbour is wall. Off the grid counts as wall, so the map's rim draws no edge. */
export const isWall = (t: TileId | undefined): boolean => t === undefined || t === TILE.ROCK;

/** Whether a wall tile shows its front: only where floor lies below it. */
export const showsFront = (at: TileAt): boolean => !isWall(at(1, 0));

/** Rows of a wall tile its top takes when the front shows. The other ten are the front. */
export const CAP_ROWS = 6;

/** Whether a rock tile stands alone: no wall on any of its four sides. */
export const standsAlone = (at: TileAt): boolean => SIDES.every((s) => !isWall(at(...STEP[s])));

/** Whether a wall tile is part of a 2x2 block of wall. */
export const inThickWall = (at: TileAt): boolean =>
  [-1, 1].some((dr) => [-1, 1].some((dc) => isWall(at(dr, 0)) && isWall(at(0, dc)) && isWall(at(dr, dc))));

/**
 * Distance in pixels from a cell to the nearest of the eight neighbours that
 * `is` accepts by its offset; Infinity with none. The distance is taken to
 * whole tiles and not cell by cell: a map is painted in the frame a match starts.
 */
export function distanceTo(is: (dr: number, dc: number) => boolean): Field<number> {
  const boxes: (readonly [number, number])[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) if ((dr !== 0 || dc !== 0) && is(dr, dc)) boxes.push([dr * N, dc * N]);
  return (x, y) => boxes.reduce((best, [by, bx]) => {
    const dx = Math.max(bx - x, x - (bx + N - 1), 0), dy = Math.max(by - y, y - (by + N - 1), 0);
    return Math.min(best, Math.hypot(dx, dy));
  }, Infinity);
}

/**
 * The sides of a tile that meet something other than its own kind. Off the grid
 * counts as more of the same, so nothing draws an edge against the map's rim.
 *
 * For a pool these are the sides with a bank; the live water pass uses the same
 * rule. For a wall they are the faces a player sees: an open bottom side shows
 * the wall's front, and a wall with more wall below it shows only its top.
 */
export function openSides(at: TileAt, kind: TileId): ReadonlySet<Side> {
  return new Set(SIDES.filter((s) => {
    const t = at(...STEP[s]);
    return t !== undefined && t !== kind;
  }));
}

/** Width of a pool's bank in art pixels, along each side that faces land. */
export const BANK_PX = 2;

/** Where two banks meet, how many more cells each row of water gives up, from the bank inward. */
const WATER_CUT = [4, 3, 2, 1] as const;

/** There too, how many cells of each row are floor, from the tile's edge inward. */
const FLOOR_CUT = [6, 4, 3, 2, 1, 1] as const;

/**
 * The cells of open water in each row of a pool's tile, as [from, to) columns.
 * The bank on the land sides is not among them, nor is what the bank rounds off
 * where two of those meet. The live pass covers exactly these cells.
 */
export function waterSpans(at: TileAt): readonly (readonly [number, number])[] {
  const land = openSides(at, TILE.WATER);
  const cutOn = (v: 'top' | 'bottom', y: number): number =>
    land.has(v) ? WATER_CUT[(v === 'top' ? y : N - 1 - y) - BANK_PX] ?? 0 : 0;
  return Array.from({ length: N }, (_, y) => {
    if ((land.has('top') && y < BANK_PX) || (land.has('bottom') && y >= N - BANK_PX)) return [0, 0];
    const cut = BANK_PX + cutOn('top', y) + cutOn('bottom', y);
    return [land.has('left') ? cut : 0, land.has('right') ? N - cut : N];
  });
}

/**
 * Rounds a pool's outer corners, over banks already painted: the floor comes in
 * as far as FLOOR_CUT, and the bank turns between it and the open water.
 */
export function roundBanks(grid: PixelGrid, at: TileAt, floor: (g: PixelGrid) => void, rim: Pick<PoolTones, 'mud' | 'wet'>): void {
  const land = openSides(at, TILE.WATER), spans = waterSpans(at);
  const corners = CORNERS.filter((k) => land.has(k.v) && land.has(k.h));
  if (corners.length === 0) return;
  const under = makePixelGrid(N, N);
  floor(under);
  const isFloor = (i: number, j: number): boolean => i < (FLOOR_CUT[j] ?? 0);
  for (const k of corners)
    for (let j = 0; j < FLOOR_CUT.length; j++)
      for (let i = 0; i < FLOOR_CUT.length; i++) {
        const [x, y] = cornerCell(k, i, j), [from, to] = spans[y]!;
        if (x >= from && x < to) continue;
        const edge = isFloor(i - 1, j) || isFloor(i, j - 1);
        setPixel(grid, x, y, isFloor(i, j) ? under[y]![x]! : edge ? rim.mud : rim.wet);
      }
}

/** The colours of a pool and its bank. */
export interface PoolTones {
  /** Open water: the flat body, and the colour the live pass starts from. */
  body: string;
  mud: string;
  wet: string;
  stone: string;
  /** Whatever grows or gathers on the bank. */
  growth: string;
}

/** Open water, with a bank and a wet edge on each side that faces land, rounded where two meet. */
export function paintPool(grid: PixelGrid, seed: number, at: TileAt, tones: PoolTones, floor: (g: PixelGrid) => void): void {
  pixelRect(grid, 0, 0, N, N, tones.body);
  for (const side of openSides(at, TILE.WATER)) bank(grid, side, seed, tones);
  roundBanks(grid, at, floor, tones);
}

/** One side's bank: mud against the land, the wet edge against the water, a stone or two. */
function bank(grid: PixelGrid, side: Side, seed: number, tones: PoolTones): void {
  const salt = 200 + SIDE_SALT[side] * 8;
  sideRect(grid, side, 0, N, 0, 1, tones.mud);
  sideRect(grid, side, 0, N, 1, 1, tones.wet);
  sideRect(grid, side, 2 + pick(seed, salt, 11), 1, 0, 1, tones.stone);
  sideRect(grid, side, 3 + pick(seed, salt + 1, 9), 2, 0, 1, tones.growth);
  sideRect(grid, side, 2 + pick(seed, salt + 2, 12), 2, 1, 1, tones.mud);
}

// ---------------------------------------------------------------------------
// The 2x2 object
// ---------------------------------------------------------------------------

/** The four tiles of one 2x2 object. */
export const QUARTERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;

/** One of QUARTERS. */
export type Quarter = (typeof QUARTERS)[number];

/**
 * Which quarter of its 2x2 block a tile is. The generators keep other tiles
 * around every OAK and every HUT, so the same kind above means a bottom quarter
 * and the same kind to the left means a right quarter.
 */
export function quarterOf(at: TileAt, kind: TileId): Quarter {
  const bottom = at(-1, 0) === kind, right = at(0, -1) === kind;
  if (bottom) return right ? 'bottomRight' : 'bottomLeft';
  return right ? 'topRight' : 'topLeft';
}

/** Where each quarter starts in its whole 32x32 drawing, as [x, y]. */
export const QUARTER_ORIGIN: Record<Quarter, readonly [number, number]> = {
  topLeft: [0, 0], topRight: [N, 0], bottomLeft: [0, N], bottomRight: [N, N],
};

/** One number for all four tiles of a 2x2 object: the seed of its top-left tile. */
export function blockSeed({ at, row, col }: TileSite, kind: TileId): number {
  const [ox, oy] = QUARTER_ORIGIN[quarterOf(at, kind)];
  return (row - oy / N) * 97 + (col - ox / N) * 31;
}

/** A whole 32x32 object, painted on first use and kept. */
export function wholeBig(build: (g: PixelGrid) => void): () => PixelGrid {
  let whole: PixelGrid | null = null;
  return () => {
    if (whole) return whole;
    const g = makePixelGrid(N * 2, N * 2);
    build(g);
    whole = g;
    return g;
  };
}

/** The quarter of a whole 32x32 object that stands on this tile, as a grid of its own. */
export function bigQuarter(whole: PixelGrid, at: TileAt, kind: TileId): PixelGrid {
  const [ox, oy] = QUARTER_ORIGIN[quarterOf(at, kind)];
  return whole.slice(oy, oy + N).map((row) => row.slice(ox, ox + N));
}

/** Paints that quarter over the tile's ground. */
export function paintBigQuarter(grid: PixelGrid, whole: PixelGrid, at: TileAt, kind: TileId = TILE.OAK): void {
  bigQuarter(whole, at, kind).forEach((row, y) => row.forEach((c, x) => { if (c) setPixel(grid, x, y, c); }));
}
