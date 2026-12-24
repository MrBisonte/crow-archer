/**
 * What every map's tile art is built from: the shape of a painter, the blit,
 * and the shapes more than one map draws.
 *
 * A map's own file (forest-tiles.ts, castle-tiles.ts and so on) holds its
 * palette and its painters and nothing else. tiles.ts owns the offscreen layer
 * and the table of which map uses which file.
 */

import { TILE, type TileId } from '../sim/tilemap';
import { makePixelGrid, pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';

/** Logical resolution every tile paints at, blown up to fill the real tile
 * size — chunkier than a character sprite on purpose: tiles repeat across
 * the whole map, and coarser pixels read cleaner at a glance than fine
 * detail would tiled dozens of times. */
export const TILE_GRID = 16;

const N = TILE_GRID;

/**
 * Width in canvas px of the bank a pool tile keeps along each side that faces
 * land. The live water pass leaves it uncovered, so the static WATER painter's
 * bank shows; two art pixels at TILE_GRID 16.
 */
export const SHORE = 4;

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
interface RunRect { x0: number; x1: number; y0: number; y1: number; c: string }

/** Blits a grid as the base fill plus merged runs; see paintTile. */
function blitMerged(g: CanvasRenderingContext2D, grid: PixelGrid, x: number, y: number, scale: number): void {
  const base = commonestOpaque(grid);
  const w = grid[0]?.length ?? 0;
  const out: RunRect[] = [];
  if (base) out.push({ x0: 0, x1: w, y0: 0, y1: grid.length, c: base });
  let open = new Map<string, RunRect>();
  for (const [ry, row] of grid.entries()) {
    const next = new Map<string, RunRect>();
    for (let rx = 0; rx < row.length;) {
      const c = row[rx] ?? null;
      let end = rx + 1;
      while (end < row.length && row[end] === c) end++;
      if (c !== null && c !== base) {
        const key = `${rx},${end},${c}`;
        const rect = open.get(key) ?? { x0: rx, x1: end, y0: ry, y1: ry, c };
        if (!open.has(key)) out.push(rect);
        rect.y1 = ry + 1;
        next.set(key, rect);
      }
      rx = end;
    }
    open = next;
  }
  for (const r of out) {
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

/** Width of a pool's bank in art pixels: SHORE canvas px at two canvas px per art pixel. */
export const BANK_PX = 2;

/** The colours of a pool and its bank. */
export interface PoolTones {
  /** Open water: the flat body, and the colour the live pass starts from. */
  body: string;
  /** What shows in a corner the bank rounds off. */
  ground: string;
  mud: string;
  wet: string;
  stone: string;
  /** Whatever grows or gathers on the bank. */
  growth: string;
}

/** Open water, with a bank and a lighter wet edge on each side that faces land. */
export function paintPool(grid: PixelGrid, seed: number, at: TileAt, tones: PoolTones): void {
  const land = openSides(at, TILE.WATER);
  pixelRect(grid, 0, 0, N, N, tones.body);
  for (const side of land) bank(grid, side, seed, tones);
  for (const k of CORNERS) {
    if (!land.has(k.v) || !land.has(k.h)) continue;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1]] as const) {
      const [x, y] = cornerCell(k, i, j);
      setPixel(grid, x, y, tones.ground);
    }
    const [x, y] = cornerCell(k, 1, 1);
    setPixel(grid, x, y, tones.mud);
  }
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

const QUARTER_ORIGIN: Record<Quarter, readonly [number, number]> = {
  topLeft: [0, 0], topRight: [N, 0], bottomLeft: [0, N], bottomRight: [N, N],
};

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

/** The quarter of a whole 32x32 object that stands on this tile. */
export function paintBigQuarter(grid: PixelGrid, whole: PixelGrid, at: TileAt, kind: TileId = TILE.OAK): void {
  const [ox, oy] = QUARTER_ORIGIN[quarterOf(at, kind)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = whole[oy + y]?.[ox + x];
      if (c) setPixel(grid, x, y, c);
    }
}
