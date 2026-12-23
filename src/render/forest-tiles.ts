/**
 * The forest's tile art, painted into a 16x16 PixelGrid per tile.
 *
 * Painters here take a grid, a seed and, where the art depends on them, the
 * neighbours. No canvas: tiles.ts owns the blit and the offscreen layer, so a
 * test reads every pixel back as data.
 *
 * Everything solid is lit from the upper left: highlight up and left, darkest
 * down and right, three or four tones per sprite. The palette stays the dark,
 * moody green the forest always had; detail comes from texture and light
 * inside each sprite, not from brighter colours.
 */

import { isGrass, TILE, type TileId } from '../sim/tilemap';
import { makePixelGrid, pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import type { TileAt } from './tiles';

/** Art pixels per tile side. Matches TILE_GRID in tiles.ts. */
const N = 16;

/** The forest floor. Every solid sprite stands on it. */
export const GRASS = '#1a2a1a';

/** Open pond water: the flat body, and the colour the live pass starts from. */
export const WATER_BODY = '#1a4a8a';

/** The light grass of a meadow, a flower bed or a clump of tall grass. */
export const MEADOW_BASE = '#233a21';

/** Soft contact shadow under anything standing on the ground. */
const SHADOW = 'rgba(0,0,0,0.45)';

/** Four tones of one lit material, darkest first. */
interface Tones {
  dark: string;
  mid: string;
  light: string;
  hi: string;
}

const GROUND = {
  dark: '#152315', light: '#1f321e', fleck: '#233d22',
  tuft: '#254a25', tuftLit: '#2c5a2c', leaf: '#3a3018', stone: '#2c352b',
} as const;

const MEADOW = { rim: '#1e321d', mottle: '#283f25', tuft: '#2f4f2b', tuftLit: '#3c6434' } as const;

const BLADE = { back: '#142c14', body: '#2a5026', lit: '#3a6830', tip: '#4f8040' } as const;

const EARTH = {
  base: '#3a2f20', rut: '#2f261a', worn: '#45392a', rim: '#2b2c1c',
  pebble: '#5a5244', pebbleHi: '#6e6656', pebbleShade: '#241d14',
} as const;

const BANK = { mud: '#43341f', wet: '#66705a', stone: '#5a5244' } as const;

const BARK: Tones = { dark: '#3a1f0c', mid: '#5c3317', light: '#6e4420', hi: '#83552b' };
const DEAD_BARK: Tones = { dark: '#30261a', mid: '#4e4030', light: '#685644', hi: '#82705a' };
const LEAF: Tones = { dark: '#145a18', mid: '#1e7a1e', light: '#27962a', hi: '#3aae36' };
const LEAF_DEEP = '#0f4512';
/** The same leaves on the canopy's far, lower-right side, one step darker. */
const LEAF_SHADE: Tones = { dark: LEAF_DEEP, mid: LEAF.dark, light: LEAF.mid, hi: LEAF.light };
const PINE: Tones = { dark: '#0e3e26', mid: '#16583a', light: '#1f7046', hi: '#2e8a56' };
const YOUNG: Tones = { dark: '#1a6a1e', mid: '#2a8a2a', light: '#3aa63a', hi: '#58c04c' };
const OAK: Tones = { dark: '#134a16', mid: '#1f6a22', light: '#2f8a2c', hi: '#48a83e' };
const OAK_DEEP = '#0c3410';
const OAK_SHADE: Tones = { dark: OAK_DEEP, mid: OAK.dark, light: OAK.mid, hi: OAK.light };
const STONE: Tones = { dark: '#474744', mid: '#5f5f5a', light: '#7a7a73', hi: '#9a9a90' };
const STONE_DEEP = '#2f2f2c';
const MOSS = { body: '#2e4c2a', lit: '#3f6434' } as const;

/** Flower colours, each a base and the highlight its top-left pixel takes. */
const BLOOMS: readonly { base: string; hi: string }[] = [
  { base: '#c4a640', hi: '#e0c868' },
  { base: '#8a5eae', hi: '#a884c8' },
  { base: '#bcb8a6', hi: '#dedac8' },
  { base: '#ac4e4a', hi: '#cc706a' },
];

// ---------------------------------------------------------------------------
// Seeded choice
// ---------------------------------------------------------------------------

/**
 * A stable number in [0, 1) from a tile's seed and a salt naming the choice.
 * `seed % k` repeats along the map's diagonals, because the seed is linear in
 * row and column; a hash does not, so a field of ground does not form stripes.
 */
function hash01(seed: number, salt: number): number {
  let h = Math.imul(seed ^ Math.imul(salt + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A whole number in [0, n) from the seed and a salt. */
const pick = (seed: number, salt: number, n: number): number => Math.floor(hash01(seed, salt) * n);

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

/** One round mass lit from the upper left: dark rim, mid body, light cap, a glint. */
function shadedBlob(grid: PixelGrid, cx: number, cy: number, rx: number, ry: number, t: Tones): void {
  pixelEllipse(grid, cx, cy, rx, ry, t.dark);
  pixelEllipse(grid, cx - 0.5, cy - 0.6, rx - 0.8, ry - 0.9, t.mid);
  pixelEllipse(grid, cx - rx * 0.3, cy - ry * 0.35, rx * 0.5, ry * 0.45, t.light);
  setPixel(grid, cx - rx * 0.45, cy - ry * 0.55, t.hi);
}

/** A trunk with its lit left side and shaded right, and roots either side. */
function trunk(grid: PixelGrid, x: number, y: number, w: number, h: number, t: Tones): void {
  pixelRect(grid, x, y, w, h, t.mid);
  pixelRect(grid, x, y, 1, h, t.light);
  pixelRect(grid, x + w - 1, y, 1, h, t.dark);
  pixelRect(grid, x - 2, y + h - 1, 2, 1, t.dark);
  pixelRect(grid, x + w, y + h - 1, 2, 1, t.dark);
}

/** Three blades of differing height: a tuft standing on the ground. */
function tuft(grid: PixelGrid, x: number, y: number, side: string, lit: string): void {
  pixelRect(grid, x, y - 1, 1, 2, side);
  pixelRect(grid, x + 1, y - 2, 1, 3, lit);
  pixelRect(grid, x + 2, y - 1, 1, 2, side);
}

/** Two blades, the lit one taller: a smaller mark than a tuft, so the floor does not repeat one shape. */
function sprig(grid: PixelGrid, x: number, y: number): void {
  setPixel(grid, x, y, GROUND.tuft);
  pixelRect(grid, x + 1, y - 1, 1, 2, GROUND.tuftLit);
}

/** A canopy of lobes lit as one mass: lobes on its lower-right side take the shade tones. */
interface Canopy {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  lit: Tones;
  shade: Tones;
}

/** Paints canopy lobes, given as [x, y, rx, ry] back to front. */
function canopy(grid: PixelGrid, k: Canopy, lobes: readonly (readonly [number, number, number, number])[]): void {
  for (const [x, y, rx, ry] of lobes) {
    const far = (x - k.cx) / k.rx + (y - k.cy) / k.ry > 0.35;
    shadedBlob(grid, x, y, rx, ry, far ? k.shade : k.lit);
  }
}

/** A 1px line between two points, for branches. */
function line(grid: PixelGrid, x0: number, y0: number, x1: number, y1: number, c: string): void {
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
interface Corner {
  v: 'top' | 'bottom';
  h: 'left' | 'right';
}

const CORNERS: readonly Corner[] = [
  { v: 'top', h: 'left' }, { v: 'top', h: 'right' }, { v: 'bottom', h: 'left' }, { v: 'bottom', h: 'right' },
];

/** The cell `i` across and `j` down from a corner, measured inward. */
const cornerCell = (k: Corner, i: number, j: number): readonly [number, number] =>
  [k.h === 'right' ? N - 1 - i : i, k.v === 'bottom' ? N - 1 - j : j];

/** The diagonal neighbour beyond a corner. */
const beyond = (at: TileAt, k: Corner): TileId | undefined => at(STEP[k.v][0], STEP[k.h][1]);

/**
 * A band along one side: `len` pixels along it from `along`, `depthLen` deep
 * from `depth0` pixels in from the edge.
 */
function sideRect(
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
function raggedEdge(grid: PixelGrid, side: Side, seed: number, outer: string, b: Border): void {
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
function roundCorner(grid: PixelGrid, k: Corner, outer: string, rim: string): void {
  for (let i = 0; i < 6; i++)
    for (let j = 0; i + j < 6; j++) {
      const [x, y] = cornerCell(k, i, j);
      if (i + j < 5) setPixel(grid, x, y, outer);
      else if (grid[y]?.[x] !== outer) setPixel(grid, x, y, rim);
    }
}

/** A nub of `outer` in a corner whose two sides continue but whose diagonal does not. */
function notchCorner(grid: PixelGrid, k: Corner, outer: string, rim: string): void {
  const [x, y] = cornerCell(k, 0, 0);
  setPixel(grid, x, y, outer);
  for (const [i, j] of [[1, 0], [0, 1]] as const) {
    const [cx, cy] = cornerCell(k, i, j);
    setPixel(grid, cx, cy, rim);
  }
}

/** How a patch meets what surrounds it. */
interface Border {
  /** Whether a neighbour is not part of this patch. Off the grid counts as part. */
  differs: (t: TileId | undefined) => boolean;
  /** The ground let in from a differing neighbour. */
  outer: (t: TileId | undefined) => string;
  rim: string;
  /** How far the neighbour's ground reaches in, fewest and most pixels. */
  depth: readonly [number, number];
}

/** Breaks every side and corner of a patch that faces something else. */
function breakBorder(grid: PixelGrid, seed: number, at: TileAt, b: Border): void {
  const open = (s: Side): boolean => b.differs(at(...STEP[s]));
  for (const side of SIDES) if (open(side)) raggedEdge(grid, side, seed, b.outer(at(...STEP[side])), b);
  for (const k of CORNERS) {
    if (open(k.v) && open(k.h)) roundCorner(grid, k, b.outer(at(...STEP[k.v])), b.rim);
    else if (!open(k.v) && !open(k.h) && b.differs(beyond(at, k))) notchCorner(grid, k, b.outer(beyond(at, k)), b.rim);
  }
}

// ---------------------------------------------------------------------------
// Ground: grass, meadow, flowers, tall grass, path
// ---------------------------------------------------------------------------

/** Plain forest floor: stains, flecks, the odd tuft, leaf or stone. No seam lines. */
export function paintForestGround(grid: PixelGrid, seed: number): void {
  pixelRect(grid, 0, 0, N, N, GRASS);
  groundStains(grid, seed);
  const tufts = pick(seed, 40, 2) === 0 ? 0 : pick(seed, 41, 4) === 0 ? 2 : 1;
  for (let i = 0; i < tufts; i++) tuft(grid, 1 + pick(seed, 42 + i, 12), 3 + pick(seed, 44 + i, 12), GROUND.tuft, GROUND.tuftLit);
  if (pick(seed, 45, 3) === 0) sprig(grid, pick(seed, 32, 15), 2 + pick(seed, 33, 13));
  if (pick(seed, 46, 6) === 0) pixelRect(grid, pick(seed, 47, 14), pick(seed, 48, 15), 2, 1, GROUND.leaf);
  if (pick(seed, 49, 7) === 0) pixelRect(grid, pick(seed, 30, 14), pick(seed, 31, 15), 2, 1, GROUND.stone);
}

/** Soft two-row stains anywhere in the tile, its edges included, so neighbours never line up. */
function groundStains(grid: PixelGrid, seed: number): void {
  for (let i = 0; i < 3; i++) {
    const x = pick(seed, 10 + i, 15), y = pick(seed, 14 + i, 15), w = 2 + pick(seed, 18 + i, 3);
    const c = i === 2 ? GROUND.light : GROUND.dark;
    pixelRect(grid, x, y, w, 1, c);
    pixelRect(grid, x + 1, y + 1, w - 1, 1, c);
  }
  for (let i = 0; i < 2; i++) setPixel(grid, pick(seed, 22 + i, 16), pick(seed, 24 + i, 16), GROUND.fleck);
}

/** How a light-grass patch meets the plain floor: ragged, rimmed, up to four pixels deep. */
const LUSH_BORDER: Border = {
  differs: (t) => t !== undefined && !isGrass(t),
  outer: () => GRASS,
  rim: MEADOW.rim,
  depth: [0, 4],
};

/** The light grass under a meadow, a flower bed or tall grass, mottled. */
function lushGround(grid: PixelGrid, seed: number): void {
  pixelRect(grid, 0, 0, N, N, MEADOW_BASE);
  for (let i = 0; i < 2; i++) pixelRect(grid, pick(seed, 60 + i, 13), pick(seed, 62 + i, 14), 3, 1, MEADOW.mottle);
}

/** A meadow: light grass with tufts, its edge broken where the plain floor begins. */
export function paintMeadow(grid: PixelGrid, seed: number, at: TileAt): void {
  lushGround(grid, seed);
  const tufts = 1 + pick(seed, 64, 3);
  for (let i = 0; i < tufts; i++) tuft(grid, 2 + pick(seed, 65 + i, 11), 4 + pick(seed, 68 + i, 11), MEADOW.tuft, MEADOW.tuftLit);
  breakBorder(grid, seed, at, LUSH_BORDER);
}

/** Where a bloom cluster may sit; two or three of these per tile. */
const BLOOM_SLOTS: readonly (readonly [number, number])[] = [[1, 2], [9, 1], [2, 9], [10, 10], [6, 6]];

/** The three blooms of a cluster, offset from its corner. */
const CLUSTER: readonly (readonly [number, number])[] = [[0, 0], [3, 1], [1, 3]];

/** A flower bed: light grass with two or three clusters of 2x2 blooms, drawn over its border. */
export function paintFlowers(grid: PixelGrid, seed: number, at: TileAt): void {
  pixelRect(grid, 0, 0, N, N, MEADOW_BASE);
  breakBorder(grid, seed, at, LUSH_BORDER);
  const clusters = 2 + pick(seed, 80, 2);
  const first = pick(seed, 81, BLOOMS.length), step = 1 + pick(seed, 82, BLOOMS.length - 1);
  const start = pick(seed, 83, BLOOM_SLOTS.length);
  const slots = Array.from({ length: clusters }, (_, i) => BLOOM_SLOTS[(start + i * 2) % BLOOM_SLOTS.length]!);
  for (const [x, y] of slots) for (const [dx, dy] of CLUSTER) pixelRect(grid, x + dx + 1, y + dy + 1, 2, 2, MEADOW.tuft);
  slots.forEach(([x, y], i) => {
    const b = BLOOMS[(first + i * step) % BLOOMS.length]!;
    for (const [dx, dy] of CLUSTER) {
      pixelRect(grid, x + dx, y + dy, 2, 2, b.base);
      setPixel(grid, x + dx, y + dy, b.hi);
    }
  });
}

/** Where a clump of tall grass roots, as [x, bottom row]; jittered by seed. */
const CLUMP_SLOTS: readonly (readonly [number, number])[] = [[3, 6], [11, 5], [7, 10], [14, 11], [2, 14], [10, 15]];

/** Dense clumps of blades over light grass, spilling over its border. The front ones are paintTallGrassFront's. */
export function paintTallGrass(grid: PixelGrid, seed: number, at: TileAt): void {
  lushGround(grid, seed);
  breakBorder(grid, seed, at, LUSH_BORDER);
  CLUMP_SLOTS.forEach(([x, base], i) => {
    const h = 5 + pick(seed, 100 + i, 3);
    grassClump(grid, x + pick(seed, 110 + i, 3) - 1, base, h, i % 2 === 0 ? BLADE.back : BLADE.body);
  });
}

/**
 * A clump: a tall lit centre blade, a shorter blade either side whose tips
 * lean out, and a dark back blade behind on the left.
 */
function grassClump(grid: PixelGrid, x: number, base: number, h: number, side: string): void {
  pixelRect(grid, x - 2, base - h + 4, 1, h - 3, BLADE.back);
  pixelRect(grid, x - 1, base - h + 2, 1, h - 1, side);
  pixelRect(grid, x + 1, base - h + 3, 1, h - 2, side);
  pixelRect(grid, x, base - h + 1, 1, h, BLADE.lit);
  setPixel(grid, x, base - h, BLADE.tip);
  setPixel(grid, x - 2, base - h + 1, BLADE.lit);
  setPixel(grid, x + 2, base - h + 2, BLADE.lit);
}

/** Rows of the tile the front blades may cover, counted up from the bottom. */
export const FRONT_ROWS = 6;

/**
 * The blades that stand in front of a body's feet, drawn after the bodies:
 * three small clumps along the bottom of the tile. Sparse on purpose: it
 * hides part of a foot, never the body standing there.
 */
export function paintTallGrassFront(grid: PixelGrid, seed: number): void {
  for (let i = 0; i < 3; i++) {
    const x = 2 + i * 5 + pick(seed, 140 + i, 2);
    const h = 3 + pick(seed, 150 + i, FRONT_ROWS - 3);
    pixelRect(grid, x - 1, N - h + 2, 1, h - 2, BLADE.body);
    pixelRect(grid, x + 1, N - h + 2, 1, h - 2, BLADE.body);
    pixelRect(grid, x, N - h + 1, 1, h - 1, BLADE.lit);
    setPixel(grid, x, N - h, BLADE.tip);
  }
}

/** How a path meets the ground beside it: that ground let in, one or two pixels. */
const PATH_BORDER: Border = {
  differs: (t) => t !== undefined && t !== TILE.PATH,
  outer: (t) => (isGrass(t) ? MEADOW_BASE : GRASS),
  rim: EARTH.rim,
  depth: [1, 2],
};

/** Packed earth in two tones, worn ruts along the way it runs, a few pebbles. */
export function paintPath(grid: PixelGrid, seed: number, at: TileAt): void {
  pixelRect(grid, 0, 0, N, N, EARTH.base);
  pathRuts(grid, seed, at);
  for (let i = 0; i < 2; i++) pixelRect(grid, pick(seed, 160 + i, 13), pick(seed, 162 + i, 14), 3, 2, EARTH.worn);
  const pebbles = 1 + pick(seed, 164, 3);
  for (let i = 0; i < pebbles; i++) pebble(grid, 2 + pick(seed, 165 + i, 12), 2 + pick(seed, 168 + i, 12));
  breakBorder(grid, seed, at, PATH_BORDER);
}

/** Two darker lines worn along the path, across the tile or down it. */
function pathRuts(grid: PixelGrid, seed: number, at: TileAt): void {
  const across = at(0, -1) === TILE.PATH || at(0, 1) === TILE.PATH;
  const down = at(-1, 0) === TILE.PATH || at(1, 0) === TILE.PATH;
  if (across === down) return;
  const off = pick(seed, 170, 2);
  for (const k of [5 + off, 10 + off]) {
    if (across) pixelRect(grid, 0, k, N, 1, EARTH.rut);
    else pixelRect(grid, k, 0, 1, N, EARTH.rut);
  }
}

/** A pebble: lit top-left, its shadow below-right. */
function pebble(grid: PixelGrid, x: number, y: number): void {
  setPixel(grid, x + 1, y + 1, EARTH.pebbleShade);
  pixelRect(grid, x, y, 2, 1, EARTH.pebble);
  setPixel(grid, x, y, EARTH.pebbleHi);
}

// ---------------------------------------------------------------------------
// Water: the open body and the bank where it meets land
// ---------------------------------------------------------------------------

/** Width of the bank in art pixels: SHORE canvas px at two canvas px per art pixel. */
export const BANK_PX = 2;

/** Sides that face land: on the grid and not water. The live water pass uses the same rule. */
export function landSides(at: TileAt): ReadonlySet<Side> {
  return new Set(SIDES.filter((s) => {
    const t = at(...STEP[s]);
    return t !== undefined && t !== TILE.WATER;
  }));
}

/** Open water, with a bank of mud and a lighter wet edge on each land side. */
export function paintWater(grid: PixelGrid, seed: number, land: ReadonlySet<Side>): void {
  pixelRect(grid, 0, 0, N, N, WATER_BODY);
  for (const side of land) bank(grid, side, seed);
  for (const k of CORNERS) {
    if (!land.has(k.v) || !land.has(k.h)) continue;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1]] as const) {
      const [x, y] = cornerCell(k, i, j);
      setPixel(grid, x, y, GRASS);
    }
    const [x, y] = cornerCell(k, 1, 1);
    setPixel(grid, x, y, BANK.mud);
  }
}

/** One side's bank: mud against the land, the wet edge against the water, a stone or two. */
function bank(grid: PixelGrid, side: Side, seed: number): void {
  const salt = 200 + SIDE_SALT[side] * 8;
  sideRect(grid, side, 0, N, 0, 1, BANK.mud);
  sideRect(grid, side, 0, N, 1, 1, BANK.wet);
  sideRect(grid, side, 2 + pick(seed, salt, 11), 1, 0, 1, BANK.stone);
  sideRect(grid, side, 3 + pick(seed, salt + 1, 9), 2, 0, 1, GROUND.tuft);
  sideRect(grid, side, 2 + pick(seed, salt + 2, 12), 2, 1, 1, BANK.mud);
}

// ---------------------------------------------------------------------------
// Trees: four looks on one footprint
// ---------------------------------------------------------------------------

/** The looks a TREE tile can have, one per seed. */
export const TREE_LOOKS = ['broadleaf', 'pine', 'young', 'dead'] as const;

/** One of TREE_LOOKS. */
export type TreeLook = (typeof TREE_LOOKS)[number];

/** Which look a tree has: mostly broadleaf and pine, some young, a few dead. */
export function treeLook(seed: number): TreeLook {
  const v = hash01(seed, 7);
  return v < 0.4 ? 'broadleaf' : v < 0.7 ? 'pine' : v < 0.87 ? 'young' : 'dead';
}

const TREE_PAINTERS: Record<TreeLook, (grid: PixelGrid, seed: number) => void> = {
  broadleaf: paintBroadleaf,
  pine: paintPine,
  young: paintYoung,
  dead: paintDeadTree,
};

/** A tree tile: the floor, then the look its seed picks. */
export function paintForestTree(grid: PixelGrid, seed: number): void {
  pixelRect(grid, 0, 0, N, N, GRASS);
  TREE_PAINTERS[treeLook(seed)](grid, seed);
}

/** Canopy lobes, back to front, as [x, y, rx, ry]; mirrored on half the seeds. */
const BROADLEAF_LOBES: readonly (readonly [number, number, number, number])[] = [
  [10.5, 8, 3.2, 2.6], [5.5, 7.5, 3, 2.6], [10, 4.5, 3, 2.8], [6, 4, 3.2, 3],
];

/** A round broadleaf: a trunk under a canopy of lit leaf clumps. */
function paintBroadleaf(grid: PixelGrid, seed: number): void {
  pixelEllipse(grid, 8, 14, 5.5, 1.8, SHADOW);
  trunk(grid, 7, 9, 3, 6, BARK);
  setPixel(grid, 8, 12, BARK.dark);
  pixelEllipse(grid, 8, 6.5, 6.5, 5.5, LEAF_DEEP);
  const flip = pick(seed, 8, 2) === 1;
  const lobes = BROADLEAF_LOBES.map(([x, y, rx, ry]) => [flip ? N - x : x, y, rx, ry] as const);
  canopy(grid, { cx: 8, cy: 6.5, rx: 6.5, ry: 5.5, lit: LEAF, shade: LEAF_SHADE }, lobes);
}

/** One tier of a pine, as [apex row, base row, half-width at the base]. */
const PINE_TIERS: readonly (readonly [number, number, number])[] = [[6, 12, 6], [3, 9, 4.5], [0, 6, 3]];

/** A pine: three tiers, each lit on its left flank and shaded on its right and underside. */
function paintPine(grid: PixelGrid, seed: number): void {
  pixelEllipse(grid, 8, 14.5, 4.5, 1.5, SHADOW);
  trunk(grid, 7, 12, 2, 3, BARK);
  const cx = 7 + pick(seed, 9, 2);
  for (const [top, base, half] of PINE_TIERS)
    for (let y = top; y <= base; y++) pineRow(grid, cx, y, Math.round((half * (y - top + 1)) / (base - top + 1)), y === base);
  setPixel(grid, cx, 0, PINE.hi);
}

/** One row of a pine tier: light, mid and dark thirds, the bottom row in shadow. */
function pineRow(grid: PixelGrid, cx: number, y: number, w: number, underside: boolean): void {
  if (underside) { pixelRect(grid, cx - w, y, w * 2 + 1, 1, PINE.dark); return; }
  pixelRect(grid, cx - w, y, w * 2 + 1, 1, PINE.mid);
  pixelRect(grid, cx - w, y, Math.max(1, w - 1), 1, PINE.light);
  if (w > 0) pixelRect(grid, cx + Math.ceil(w / 2), y, w - Math.ceil(w / 2) + 1, 1, PINE.dark);
  if (w > 2) setPixel(grid, cx - w + 1, y, PINE.hi);
}

/** A young tree: a thin trunk and a small fresh canopy, a tuft at its foot. */
function paintYoung(grid: PixelGrid, seed: number): void {
  pixelEllipse(grid, 8, 14.5, 3.5, 1.2, SHADOW);
  pixelRect(grid, 7, 8, 1, 7, BARK.light);
  pixelRect(grid, 8, 8, 1, 7, BARK.dark);
  const dx = pick(seed, 10, 3) - 1;
  shadedBlob(grid, 8 + dx, 6, 4, 3.8, YOUNG);
  shadedBlob(grid, 5.5 + dx, 9, 2, 1.6, YOUNG);
  tuft(grid, 10, 14, GROUND.tuft, GROUND.tuftLit);
}

/** A dead tree: a snapped trunk, bare forked branches shaded underneath, a knot hole. */
function paintDeadTree(grid: PixelGrid, seed: number): void {
  pixelEllipse(grid, 8, 14.5, 5, 1.6, SHADOW);
  const flip = pick(seed, 11, 2) === 1 ? -1 : 1;
  const bx = (x: number): number => 8 + (x - 8) * flip;
  for (const [x0, y0, x1, y1, c] of DEAD_BRANCHES) {
    line(grid, bx(x0), y0 + 1, bx(x1), y1 + 1, DEAD_BARK.dark);
    line(grid, bx(x0), y0, bx(x1), y1, c);
  }
  trunk(grid, 6, 4, 3, 11, DEAD_BARK);
  pixelRect(grid, 6, 3, 2, 1, DEAD_BARK.hi);
  setPixel(grid, 7, 9, KNOT);
  setPixel(grid, 6, 12, MOSS.body);
  setPixel(grid, 6, 11, MOSS.lit);
}

/** Dead branches as [x0, y0, x1, y1, colour], each drawn over a dark underside: lit on the left, shaded on the right. */
const DEAD_BRANCHES: readonly (readonly [number, number, number, number, string])[] = [
  [6, 8, 3, 5, DEAD_BARK.light], [3, 5, 2, 2, DEAD_BARK.light], [8, 6, 12, 2, DEAD_BARK.mid],
  [10, 4, 13, 4, DEAD_BARK.mid], [8, 10, 11, 8, DEAD_BARK.mid],
];

/** The dark of a knot hole in dead wood. */
const KNOT = '#211910';

// ---------------------------------------------------------------------------
// The 2x2 oak
// ---------------------------------------------------------------------------

/** The four tiles of one oak. */
export const OAK_QUARTERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;

/** One of OAK_QUARTERS. */
export type OakQuarter = (typeof OAK_QUARTERS)[number];

/**
 * Which quarter of its oak a tile is. The generator keeps a ring of non-oak
 * tiles around every oak, so an oak above means a bottom quarter and an oak to
 * the left means a right quarter.
 */
export function oakQuarter(at: TileAt): OakQuarter {
  const bottom = at(-1, 0) === TILE.OAK, right = at(0, -1) === TILE.OAK;
  if (bottom) return right ? 'bottomRight' : 'bottomLeft';
  return right ? 'topRight' : 'topLeft';
}

const QUARTER_ORIGIN: Record<OakQuarter, readonly [number, number]> = {
  topLeft: [0, 0], topRight: [N, 0], bottomLeft: [0, N], bottomRight: [N, N],
};

/** Canopy lobes of the whole oak, back to front, as [x, y, rx, ry] in its 32x32 art. */
const OAK_LOBES: readonly (readonly [number, number, number, number])[] = [
  [23, 17, 5.5, 4], [9, 17, 5.5, 4], [16, 18, 6, 3.5],
  [25.5, 10.5, 5, 5], [6.5, 10.5, 5, 5], [21, 12.5, 5.5, 5], [11, 12.5, 5.5, 5],
  [20, 6, 5.5, 4.5], [11.5, 6, 5.5, 4.5], [16, 10, 5, 4.5],
];

/** The whole 32x32 oak, built once; each tile copies its quarter. */
let wholeOakGrid: PixelGrid | null = null;

function wholeOak(): PixelGrid {
  if (wholeOakGrid) return wholeOakGrid;
  const g = makePixelGrid(N * 2, N * 2);
  pixelRect(g, 0, 0, N * 2, N * 2, GRASS);
  pixelEllipse(g, 16.5, 28.5, 12, 3.2, SHADOW);
  oakTrunk(g);
  pixelEllipse(g, 16, 12, 15, 10.5, OAK_DEEP);
  canopy(g, { cx: 16, cy: 12, rx: 15, ry: 10.5, lit: OAK, shade: OAK_SHADE }, OAK_LOBES);
  for (let i = 0; i < 14; i++) {
    const x = 4 + pick(i, 400, 24), y = 3 + pick(i, 401, 16);
    if (g[y]?.[x] === OAK.mid) setPixel(g, x, y, OAK.dark);
  }
  wholeOakGrid = g;
  return g;
}

/** The oak's trunk: broad, flared at the foot, lit on its left. */
function oakTrunk(g: PixelGrid): void {
  trunk(g, 13, 18, 6, 11, BARK);
  pixelRect(g, 14, 18, 1, 10, BARK.hi);
  pixelRect(g, 11, 27, 2, 2, BARK.mid);
  pixelRect(g, 19, 27, 2, 2, BARK.dark);
  for (const [x, y] of [[16, 21], [15, 24], [17, 26]] as const) setPixel(g, x, y, BARK.dark);
}

/** One quarter of the oak, copied out of the whole. */
export function paintOakQuarter(grid: PixelGrid, quarter: OakQuarter): void {
  const [ox, oy] = QUARTER_ORIGIN[quarter];
  const oak = wholeOak();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = oak[oy + y]?.[ox + x];
      if (c) setPixel(grid, x, y, c);
    }
}

// ---------------------------------------------------------------------------
// Rocks: four boulder shapes
// ---------------------------------------------------------------------------

/** The boulder shapes a ROCK tile can have, one per seed. */
export const ROCK_SHAPES = ['round', 'slab', 'pair', 'standing'] as const;

/** One of ROCK_SHAPES. */
export type RockShape = (typeof ROCK_SHAPES)[number];

/** Which shape a boulder has, evenly spread over the four. */
export function rockShape(seed: number): RockShape {
  return ROCK_SHAPES[pick(seed, 12, ROCK_SHAPES.length)]!;
}

const ROCK_PAINTERS: Record<RockShape, (grid: PixelGrid) => void> = {
  round: (g) => {
    pixelEllipse(g, 8, 14, 6, 1.6, SHADOW);
    shadedBlob(g, 8, 9, 6, 5.2, STONE);
    line(g, 10, 6, 9, 10, STONE_DEEP);
  },
  slab: (g) => {
    pixelEllipse(g, 8, 14.3, 7.2, 1.6, SHADOW);
    pixelEllipse(g, 8, 10.5, 7, 4, STONE.dark);
    pixelEllipse(g, 7.6, 10, 6.3, 3.2, STONE.mid);
    pixelEllipse(g, 7, 8.8, 5, 1.8, STONE.light);
    pixelRect(g, 4, 8, 2, 1, STONE.hi);
    line(g, 10, 10, 11, 12, STONE_DEEP);
  },
  pair: (g) => {
    pixelEllipse(g, 8.5, 14, 7, 1.7, SHADOW);
    shadedBlob(g, 6.5, 8.5, 5, 5, STONE);
    shadedBlob(g, 12, 12, 3, 2.6, STONE);
  },
  standing: (g) => {
    pixelEllipse(g, 8, 14.2, 5.5, 1.6, SHADOW);
    shadedBlob(g, 7.5, 8, 4.5, 6.2, STONE);
    line(g, 9, 4, 10, 8, STONE.dark);
    shadedBlob(g, 12.5, 12.6, 2.2, 1.8, STONE);
  },
};

/** A boulder tile: the floor, the shape its seed picks, moss at its foot on some. */
export function paintForestRock(grid: PixelGrid, seed: number): void {
  pixelRect(grid, 0, 0, N, N, GRASS);
  ROCK_PAINTERS[rockShape(seed)](grid);
  if (pick(seed, 13, 3) === 0) {
    pixelRect(grid, 3, 12, 3, 1, MOSS.body);
    setPixel(grid, 3, 12, MOSS.lit);
  }
}
