/**
 * The forest's tile art, painted into a 16x16 PixelGrid per tile.
 *
 * Painters here take a grid, a seed and, where the art depends on them, the
 * neighbours. No canvas: tile-kit.ts owns the blit and tiles.ts the layer, so a
 * test reads every pixel back as data.
 *
 * Everything solid is lit from the upper left: highlight up and left, darkest
 * down and right, three or four tones per sprite. The palette stays the dark,
 * moody green the forest always had; detail comes from texture and light
 * inside each sprite, not from brighter colours.
 */

import { isGrass, TILE, type TileId } from '../sim/tilemap';
import { pixelEllipse, pixelRect, pixelTriangleUp, setPixel, type PixelGrid } from './pixel-grid';
import {
  breakBorder, canopy, hash01, line, paintBigQuarter, paintPool, pick, shadedBlob, trunk, tuft, wholeBig, FRONT_ROWS, TILE_GRID,
  type Border, type PoolTones, type TileAt, type TilePainters, type TileTheme, type Tones,
} from './tile-kit';

/** Art pixels per tile side. */
const N = TILE_GRID;

/** The forest floor. Every solid sprite stands on it. */
export const GRASS = '#1a2a1a';

/** Open pond water: the flat body, and the colour the live pass starts from. */
export const WATER_BODY = '#1a4a8a';

/** The light grass of a meadow, a flower bed or a clump of tall grass. */
export const MEADOW_BASE = '#233a21';

/** Soft contact shadow under anything standing on the ground. */
const SHADOW = 'rgba(0,0,0,0.45)';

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

/** A pond: the open water, and the mud, wet edge, stones and tufts of its bank. */
const POND: PoolTones = {
  body: WATER_BODY, mud: '#43341f', wet: '#66705a', stone: '#5a5244', growth: GROUND.tuft,
};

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

/** Two blades, the lit one taller: a smaller mark than a tuft, so the floor does not repeat one shape. */
function sprig(grid: PixelGrid, x: number, y: number): void {
  setPixel(grid, x, y, GROUND.tuft);
  pixelRect(grid, x + 1, y - 1, 1, 2, GROUND.tuftLit);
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

/** Ground a fire has been over, and what lies in it. */
const CHAR = { base: '#141410', rim: '#100f0c', cinder: '#1e1a10', speck: '#26221a', stump: '#2a2018', cut: '#3a2c20' } as const;

const isBurnt = (t: TileId | undefined): boolean => t === TILE.ASH || t === TILE.SAPLING;

/** How burnt ground meets what did not burn: ragged, so a burnt patch has a shape of its own. */
const CHAR_BORDER: Border = {
  differs: (t) => t !== undefined && !isBurnt(t),
  outer: (t) => (isGrass(t) ? MEADOW_BASE : GRASS),
  rim: CHAR.rim,
  depth: [0, 4],
};

/** Charred ground with a cinder here and there, under ash and under a sapling. */
function charredGround(grid: PixelGrid, seed: number, at: TileAt): void {
  pixelRect(grid, 0, 0, N, N, CHAR.base);
  if (pick(seed, 200, 3) === 0) pixelRect(grid, 2 + pick(seed, 201, 11), 2 + pick(seed, 202, 9), 2, 2, CHAR.cinder);
  breakBorder(grid, seed, at, CHAR_BORDER);
}

/** What fire leaves: charred ground, passable, and on some tiles the stump of what burned. */
export function paintAsh(grid: PixelGrid, seed: number, at: TileAt): void {
  charredGround(grid, seed, at);
  if (pick(seed, 203, 3) === 0) pixelRect(grid, 4 + pick(seed, 204, 8), 5 + pick(seed, 205, 6), 2, 1, CHAR.speck);
  if (pick(seed, 206, 4) > 0) return;
  const x = 4 + pick(seed, 207, 7);
  pixelRect(grid, x, 8, 2, 4, CHAR.stump);
  pixelRect(grid, x, 8, 2, 1, CHAR.cut);
}

/**
 * Cover on its way back (sim/regrowth.ts): a tree at a third the height, on
 * ground still charred. Small and dark on purpose: a player has to tell at a
 * glance that they can still walk through it and still burn it.
 */
export function paintSapling(grid: PixelGrid, seed: number, at: TileAt): void {
  charredGround(grid, seed, at);
  pixelRect(grid, 7, 11, 2, 4, '#4a3a1e');
  pixelEllipse(grid, 8, 10, 3, 2.5, '#1e7a1e');
  pixelEllipse(grid, 7, 9, 1.5, 1.5, '#27962a');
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

/** Open water, with a bank on each side that faces land. */
export function paintWater(grid: PixelGrid, seed: number, at: TileAt): void {
  paintPool(grid, seed, at, POND, (g) => paintForestGround(g, seed));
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

/** Canopy lobes of the whole oak, back to front, as [x, y, rx, ry] in its 32x32 art. */
const OAK_LOBES: readonly (readonly [number, number, number, number])[] = [
  [23, 17, 5.5, 4], [9, 17, 5.5, 4], [16, 18, 6, 3.5],
  [25.5, 10.5, 5, 5], [6.5, 10.5, 5, 5], [21, 12.5, 5.5, 5], [11, 12.5, 5.5, 5],
  [20, 6, 5.5, 4.5], [11.5, 6, 5.5, 4.5], [16, 10, 5, 4.5],
];

/** The whole 32x32 oak; each tile copies its quarter. */
const wholeOak = wholeBig((g) => {
  pixelRect(g, 0, 0, N * 2, N * 2, GRASS);
  pixelEllipse(g, 16.5, 28.5, 12, 3.2, SHADOW);
  oakTrunk(g);
  pixelEllipse(g, 16, 12, 15, 10.5, OAK_DEEP);
  canopy(g, { cx: 16, cy: 12, rx: 15, ry: 10.5, lit: OAK, shade: OAK_SHADE }, OAK_LOBES);
  for (let i = 0; i < 14; i++) {
    const x = 4 + pick(i, 400, 24), y = 3 + pick(i, 401, 16);
    if (g[y]?.[x] === OAK.mid) setPixel(g, x, y, OAK.dark);
  }
});

/** The oak's trunk: broad, flared at the foot, lit on its left. */
function oakTrunk(g: PixelGrid): void {
  trunk(g, 13, 18, 6, 11, BARK);
  pixelRect(g, 14, 18, 1, 10, BARK.hi);
  pixelRect(g, 11, 27, 2, 2, BARK.mid);
  pixelRect(g, 19, 27, 2, 2, BARK.dark);
  for (const [x, y] of [[16, 21], [15, 24], [17, 26]] as const) setPixel(g, x, y, BARK.dark);
}

/** The quarter of the oak that stands on this tile. */
export function paintOak(grid: PixelGrid, at: TileAt): void {
  paintBigQuarter(grid, wholeOak(), at);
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

// ---------------------------------------------------------------------------
// The theme
// ---------------------------------------------------------------------------

/** Adding a tile type means adding a painter here, not editing a loop. */
const TILES: TilePainters = {
  [TILE.EMPTY]: (grid, { seed }) => paintForestGround(grid, seed),
  [TILE.ROCK]: (grid, { seed }) => paintForestRock(grid, seed),
  // The body is the flat colour the live overlay (AnimatedTileOverlay) starts
  // from; it covers the cells of waterSpans and no others, so the bank painted
  // here shows around it. Multiplayer has no overlay, so there
  // this is the whole pond.
  [TILE.WATER]: (grid, { seed, at }) => paintWater(grid, seed, at),
  [TILE.TREE]: (grid, { seed }) => paintForestTree(grid, seed),
  [TILE.OAK]: (grid, { at }) => paintOak(grid, at),
  [TILE.PATH]: (grid, { seed, at }) => paintPath(grid, seed, at),
  [TILE.MEADOW]: (grid, { seed, at }) => paintMeadow(grid, seed, at),
  [TILE.FLOWERS]: (grid, { seed, at }) => paintFlowers(grid, seed, at),
  [TILE.TALL_GRASS]: (grid, { seed, at }) => paintTallGrass(grid, seed, at),
  [TILE.ASH]: (grid, { seed, at }) => paintAsh(grid, seed, at),
  [TILE.SAPLING]: (grid, { seed, at }) => paintSapling(grid, seed, at),
  [TILE.HUT]: (grid, { at }) => {
    const hutAbove = at(-1, 0) === TILE.HUT, hutLeft = at(0, -1) === TILE.HUT;
    // Ground beneath, then the outer wall, clay and stone
    pixelRect(grid, 0, 0, 16, 16, GRASS);
    pixelRect(grid, 1, 1, 14, 14, '#b89060');
    // Stone brick rows, 3 mortar lines
    for (let my = 0; my < 3; my++) pixelRect(grid, 1, 4 + my * 4, 14, 1, '#7a5c38');
    // Offset vertical mortar per row, for a brick pattern
    for (let my = 0; my < 4; my++) pixelRect(grid, my % 2 === 0 ? 5 : 9, 1 + my * 4, 1, 4, '#7a5c38');
    // Roof: top row of the hut cluster only, dark terracotta peak
    if (!hutAbove) {
      pixelTriangleUp(grid, 8, 4, 8, 5, '#7a3010');
      pixelRect(grid, 6, 1, 4, 1, '#c06030'); // ridge highlight
    }
    // Door: bottom-left tile of the cluster only, centred
    if (!hutLeft && hutAbove) {
      pixelRect(grid, 5, 7, 6, 9, '#3a1f08');   // door frame
      pixelRect(grid, 6, 8, 4, 8, '#5c3215');   // door fill
      setPixel(grid, 9, 12, '#c8a030');         // knob
    }
    // Small window on the other tiles
    if (hutAbove && hutLeft) {
      pixelRect(grid, 4, 5, 8, 6, '#3a1f08');
      pixelRect(grid, 5, 6, 6, 4, '#7ab8d8');
      pixelRect(grid, 7, 6, 1, 4, '#3a1f08');   // cross pane
      pixelRect(grid, 5, 8, 6, 1, '#3a1f08');
    }
    pixelRect(grid, 0, 0, 16, 1, '#5a3a18');
    pixelRect(grid, 0, 0, 1, 16, '#5a3a18');
  },
};

/** The forest. A map that never holds a kind borrows its painter from here. */
export const FOREST_THEME: TileTheme = {
  tiles: TILES,
  // The front blades of tall grass, over a walker's feet.
  tops: { [TILE.TALL_GRASS]: (grid, { seed }) => paintTallGrassFront(grid, seed) },
  live: {
    waterBase: [WATER_BODY, '#2356a0'],
    waterRipple: ['#2d62b0', '#1a3e7a'],
    treeFlicker: (a) => `rgba(80,200,80,${a.toFixed(2)})`,
  },
};
