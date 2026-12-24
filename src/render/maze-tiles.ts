/**
 * The labyrinth's tile art: the brick warren under the castle.
 *
 * Old red-brown brick, laid by the thousand and left to the damp. Brick on the
 * walls and along their tops, broken flagstones on the floor, a gutter that
 * still drains, moss where the paving stays wet and roots that found a way in.
 *
 * Everything is lit from the upper left. The floor stays the darkest thing on
 * the map, the tops of the walls the lightest.
 *
 * `MazeTerrain` places walls, floor and the ground kinds, and the maze is
 * indestructible, so TREE, HUT, OAK, WATER, ASH and SAPLING never appear in a
 * run. The table is total all the same, and takes the forest's for those.
 */

import { TILE } from '../sim/tilemap';
import {
  armsOf, capField, contact, coursed, eachCap, fadeRim, flagstones, lineReach, patchDepth, runOf, standsOut, thrifty,
  wallReach, type Coursed, type Courses, type Flags,
} from './maze-parts';
import { FOREST_THEME } from './forest-tiles';
import { stamp, type Palette } from './paint-kit';
import { pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import {
  CAP_ROWS, eachCell, FRONT_ROWS, hash01, latticeSeed, pick, remembered, shade, showsFront, smoothNoise, TILE_GRID, type Field, type TilePainter,
  type TilePainters, type TileSite, type TileTheme, type Tones,
} from './tile-kit';

const N = TILE_GRID;

/** Brick in the front of a wall, darkest first. */
const BRICK = { joint: '#2c1912', dark: '#4c2c20', mid: '#613928', light: '#754732', hi: '#8e5b40', deep: '#170e0b' } as const;

/** The same brick on top of a wall, in the light. */
const TOP = { joint: '#573a29', dark: '#7a5439', mid: '#8b6243', light: '#9b7150', hi: '#c49a6e' } as const;

/** The rim of a wall's top: lit up and left, dark on the right, and the lip over the front. */
const RIM = { lit: TOP.hi, dark: '#5f3f2b', lip: '#b28758' } as const;

/** Broken flagstones over earth. */
const FLOOR = { joint: '#1c1410', soft: '#261d16', stones: ['#32261f', '#372b23', '#2e231d', '#342923'], worn: ['#3b2e24', '#423429', '#342820', '#3d3125'], lit: '#4f3e32', crack: '#201813' } as const;

const MOSS = { deep: '#1f2514', body: '#303a1c', lit: '#415026', tip: '#5c6e34' } as const;

/** Moss up on the wall tops, where the light is. */
const TOP_MOSS = { deep: '#434a27', body: '#565e32', lit: '#6b7440', tip: '#848c50' } as const;

const ROOT = { dark: '#3f2e1f', body: '#7a6040', lit: '#a98a5e' } as const;

const GUTTER = { curb: '#4a3022', lit: '#63422e', dark: '#2a1a12', water: '#151b14', wet: '#29331f', glint: '#526344' } as const;

const IRON: Tones = { dark: '#1d1a19', mid: '#35302d', light: '#544c46', hi: '#7b7067' };

// ---------------------------------------------------------------------------
// Floor
// ---------------------------------------------------------------------------

const FLAGS: Flags = { w: 12, h: 9, gap: 1.5, salt: 71 };

/** Brick paving, where the old flags were taken up: courses across the map, a mend here and there. */
const MEND: Courses = { height: 4, length: 8, salt: 72 };
const MEND_TONES = ['#3d281f', '#462e23', '#37241d', '#4a3126'] as const;

/** The brick of a mend at a cell, or null where the flags still lie; the edge is ragged by whole bricks. */
function mendField(site: TileSite): Field<Coursed | null> {
  const known = new Map<number, boolean>();
  return (x, y) => {
    const gx = site.col * N + x, gy = site.row * N + y;
    const b = coursed(MEND, gx, gy);
    let mended = known.get(b.stone);
    if (mended === undefined) {
      mended = smoothNoise(gx - b.u, gy - b.v, 34, 73) > 0.66 && hash01(b.stone, 74) > 0.08;
      known.set(b.stone, mended);
    }
    return mended ? b : null;
  };
}

/** The colour of one cell of a brick mend. */
function mendTone(b: Coursed): string {
  if (b.joint) return FLOOR.joint;
  return b.v === 1 && hash01(b.stone, 75) < 0.5 ? '#573a2c' : MEND_TONES[pick(b.stone, 76, 4)]!;
}

/** Flagstones: joints of packed earth, worn shallow where feet go, a lit edge on some stones. */
function paintStones(grid: PixelGrid, site: TileSite): void {
  const laid = flagstones(FLAGS, site), mend = mendField(site), dark = contact(site.at), reach = wallReach(site.at);
  eachCell(site, (x, y) => {
    const brick = mend(x, y);
    if (brick) { setPixel(grid, x, y, shade(mendTone(brick), dark(x, y))); return; }
    const { stone, joint } = laid(x, y);
    const edge = !joint && hash01(stone, 5) < 0.6 && laid(x, y - 1).joint;
    const trod = reach(x, y) > 5;
    const body = (trod ? FLOOR.worn : FLOOR.stones)[pick(stone, 4, 4)]!;
    const c = joint ? (trod && hash01(stone, 6) < 0.4 ? FLOOR.soft : FLOOR.joint) : edge ? FLOOR.lit : body;
    setPixel(grid, x, y, shade(c, dark(x, y)));
  });
}

/** A mark laid on the floor only where no wall shades it, so it never floats over a shadow. */
function mark(grid: PixelGrid, site: TileSite, x: number, y: number, w: number, c: string): void {
  const dark = contact(site.at);
  for (let i = 0; i < w; i++) if (x + i < N) setPixel(grid, x + i, y, shade(c, dark(x + i, y)));
}

/** What lies on a plain floor tile, one per seed: mostly nothing. */
const LITTER = ['none', 'none', 'none', 'none', 'crack', 'crack', 'puddle', 'pebbles', 'pebbles', 'chip'] as const;

/** One of LITTER. */
type Litter = (typeof LITTER)[number];

const LITTER_PAINTERS: Record<Litter, (grid: PixelGrid, site: TileSite) => void> = {
  none: () => undefined,
  crack: (g, s) => {
    let x = 3 + pick(s.seed, 20, 8), y = 3 + pick(s.seed, 21, 4);
    for (let i = 0; i < 7; i++) {
      mark(g, s, x, y, 1, FLOOR.crack);
      y++;
      x += pick(s.seed, 22 + i, 3) - 1;
    }
  },
  puddle: (g, s) => {
    const x = 3 + pick(s.seed, 23, 6), y = 6 + pick(s.seed, 24, 5);
    mark(g, s, x + 1, y, 5, GUTTER.water);
    mark(g, s, x, y + 1, 7, GUTTER.water);
    mark(g, s, x + 2, y + 2, 4, GUTTER.water);
    mark(g, s, x + 2, y + 1, 3, GUTTER.wet);
  },
  pebbles: (g, s) => {
    for (let i = 0; i < 3; i++) {
      const x = 2 + pick(s.seed, 30 + i, 11), y = 4 + pick(s.seed, 34 + i, 10);
      mark(g, s, x + 1, y + 1, 1, FLOOR.joint);
      mark(g, s, x, y, 2, i === 0 ? '#4a3a2c' : '#3e3025');
    }
  },
  chip: (g, s) => {
    const x = 3 + pick(s.seed, 38, 8), y = 5 + pick(s.seed, 39, 7);
    mark(g, s, x, y + 1, 4, FLOOR.joint);
    mark(g, s, x, y, 3, '#4d2f22');
    mark(g, s, x, y, 1, '#613c2b');
  },
};

/** The floor every other kind of ground lies on. */
function paintFloor(grid: PixelGrid, site: TileSite): void {
  paintStones(grid, site);
  LITTER_PAINTERS[LITTER[pick(site.seed, 19, LITTER.length)]!](grid, site);
}

/** Moss over the paving: a carpet with a ragged edge, thin enough in places to show the stone. */
function paintMoss(grid: PixelGrid, site: TileSite, floor: number): void {
  const inside = (t: number | undefined): boolean =>
    t === undefined || t === TILE.MEADOW || t === TILE.FLOWERS || t === TILE.TALL_GRASS || t === TILE.ROCK;
  const depth = patchDepth(site.at, inside), dark = contact(site.at);
  const lush = remembered((x, y) => {
    const gx = site.col * N + x, gy = site.row * N + y;
    return depth(x, y) > 1 + 6 * smoothNoise(gx, gy, 5, 81) && smoothNoise(gx, gy, 6, 82) > floor;
  });
  eachCell(site, (x, y, gx, gy) => {
    if (!lush(x, y)) return;
    const c = !lush(x, y + 1) ? MOSS.deep : smoothNoise(gx, gy, 4, 83) > 0.62 ? MOSS.lit : MOSS.body;
    setPixel(grid, x, y, shade(c, dark(x, y)));
  });
  for (let i = 0; i < 3; i++) {
    const x = 1 + pick(site.seed, 60 + i, 13), y = 2 + pick(site.seed, 64 + i, 12);
    if (!lush(x, y) || !lush(x + 1, y)) continue;
    mark(grid, site, x, y, 2, MOSS.tip);
  }
}

const paintMeadow: TilePainter = (grid, site) => {
  paintStones(grid, site);
  paintMoss(grid, site, 0.28);
};

/** A brick gutter with a thread of dark water, one line through the corridors, a sump where it ends. */
const paintGutter: TilePainter = (grid, site) => {
  paintStones(grid, site);
  const arms = armsOf(site.at), dark = contact(site.at);
  eachCell(site, (x, y, gx, gy) => {
    const d = lineReach(arms, x, y);
    if (d > 4) return;
    const lit = lineReach(arms, x, y - 1) > 4 || lineReach(arms, x - 1, y) > 4;
    const across = lineReach(arms, x, 7) > 4;
    const seam = ((across ? gy : gx) % 6) === 0;
    const c = d > 2 ? (seam ? GUTTER.dark : lit ? GUTTER.lit : GUTTER.curb) : GUTTER.water;
    setPixel(grid, x, y, shade(c, dark(x, y)));
  });
  gutterWater(grid, site);
};

/** Ripples in the gutter, and the grate over the sump at an end. */
function gutterWater(grid: PixelGrid, site: TileSite): void {
  const arms = armsOf(site.at);
  const count = Number(arms.up) + Number(arms.down) + Number(arms.left) + Number(arms.right);
  if (count <= 1) {
    for (const x of [6, 8]) pixelRect(grid, x, 5, 1, 6, IRON.light);
    pixelRect(grid, 5, 7, 6, 1, IRON.mid);
    return;
  }
  for (let i = 0; i < 3; i++) {
    const k = pick(site.seed, 90 + i, 14), off = 6 + pick(site.seed, 94 + i, 3);
    if (arms.up && arms.down) pixelRect(grid, off, k, 1, 2, i === 0 ? GUTTER.glint : GUTTER.wet);
    else if (arms.left && arms.right) pixelRect(grid, k, off, 2, 1, i === 0 ? GUTTER.glint : GUTTER.wet);
  }
}

// ---------------------------------------------------------------------------
// Small things on the floor
// ---------------------------------------------------------------------------

const SCRAP: Palette = {
  o: '#140e0a', b: '#4c2c20', B: '#6b402d', h: '#87553b',
  c: '#8a6a4c', C: '#b08d66', s: '#6e6350', S: '#9a8d74',
  i: '#2a2624', I: '#4b443f', g: '#6f655c',
};

/** Rubble, mushrooms and what prisoners left, drawn as letters; two of these to a tile. */
const SCRAPS: readonly (readonly string[])[] = [
  ['.CC....', 'CCcc.C.', '.ss.Ccc', '.so..s.'],
  ['hBB...', 'Bbbo..', '.oohBB', '...Bbo'],
  ['.gI....', 'I..I.gI', 'I..iIoi', '.Ii..Ii'],
  ['S....S', 'SSssSS', 's.oo.s'],
  ['..hBBB', '..Bbbo', 'hB.oo.', 'bbo...'],
  ['.CCC..', 'CcccC.', '..s...', '..so..'],
];

/** Where the two scraps of a tile may lie. */
const SCRAP_SLOTS: readonly (readonly [number, number])[] = [[1, 3], [8, 4], [2, 10], [8, 10]];

const paintScraps: TilePainter = (grid, site) => {
  paintStones(grid, site);
  paintMoss(grid, site, 0.5);
  const first = pick(site.seed, 40, SCRAPS.length), slot = pick(site.seed, 41, SCRAP_SLOTS.length);
  const other = (first + 1 + pick(site.seed, 42, SCRAPS.length - 1)) % SCRAPS.length;
  for (const [i, kind] of [first, other].entries()) {
    const [x, y] = SCRAP_SLOTS[(slot + i * 3) % SCRAP_SLOTS.length]!;
    stamp(grid, SCRAPS[kind]!, x, y, SCRAP);
  }
};

const WEED = { back: '#222a14', body: '#3f4c22', lit: '#5a6a30', tip: '#727e42' } as const;

/** One weed: a stalk with leaves to either side, `h` high from its foot. */
function weed(grid: PixelGrid, x: number, foot: number, h: number, seed: number): void {
  const lean = pick(seed, x, 3) - 1;
  for (let i = 0; i < h; i++) {
    const sx = x + (i > h - 3 ? lean : 0);
    setPixel(grid, sx, foot - i, i > h - 2 ? WEED.tip : WEED.lit);
    if (i % 2 === 1 && i < h - 1) {
      setPixel(grid, sx - 1, foot - i - 1, WEED.body);
      setPixel(grid, sx + 1, foot - i, WEED.back);
    }
  }
}

/** Where weeds root, as [x, foot]. */
const WEED_SLOTS: readonly (readonly [number, number])[] = [[4, 7], [11, 6], [8, 11], [3, 14], [13, 13]];

const paintWeeds: TilePainter = (grid, site) => {
  paintStones(grid, site);
  paintMoss(grid, site, 0);
  for (const [i, [x, foot]] of WEED_SLOTS.entries())
    weed(grid, x + pick(site.seed, 100 + i, 3) - 1, foot, 4 + pick(site.seed, 110 + i, 3), site.seed + i);
};

const paintWeedsFront: TilePainter = (grid, { seed }) => {
  for (let i = 0; i < 3; i++) weed(grid, 2 + i * 5 + pick(seed, 140 + i, 2), N - 1, 3 + pick(seed, 150 + i, FRONT_ROWS - 3), seed + i);
};

// ---------------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------------

/** Bricks in a front: two rows and a joint, laid in a running bond over the whole map. */
const FRONT_BOND: Courses = { height: 3, length: 7, salt: 11 };

/** One brick of a front, by its own seed: most mid, some fired darker or lighter. */
function brickTone(stone: number, topRow: boolean): string {
  const v = hash01(stone, 3);
  if (v < 0.18) return topRow ? BRICK.mid : BRICK.dark;
  if (v > 0.82) return topRow ? BRICK.hi : BRICK.light;
  return topRow ? BRICK.light : BRICK.mid;
}

/** The front of a wall: three courses under the shadow of the lip, damp at the foot. */
function paintBrickFront(grid: PixelGrid, site: TileSite): void {
  pixelRect(grid, 0, CAP_ROWS, N, 1, BRICK.deep);
  for (let y = CAP_ROWS + 1; y < N; y++)
    for (let x = 0; x < N; x++) {
      const b = coursed(FRONT_BOND, site.col * N + x, site.row * 9 + y - CAP_ROWS + 1);
      const c = b.joint ? BRICK.joint : brickTone(b.stone, b.v === 1);
      const wet = y > 12 && smoothNoise(site.col * N + x, site.row * N, 9, 12) > 0.45;
      setPixel(grid, x, y, wet ? shade(c, 0.72) : c);
    }
}

/** What a front can carry. Named once each; FRONT_ODDS says how often. */
export const BRICK_FRONTS = ['plain', 'gap', 'drain', 'chains', 'skull', 'roots', 'lamp'] as const;

/** One of BRICK_FRONTS. */
export type BrickFront = (typeof BRICK_FRONTS)[number];

/** What a front that stands out carries, by weight. */
const FRONT_ODDS: readonly BrickFront[] = ['roots', 'roots', 'roots', 'gap', 'gap', 'drain', 'drain', 'chains', 'skull', 'lamp'];

/** What this front carries. A gutter that runs into the wall always meets a drain. */
export function brickFront(site: TileSite): BrickFront {
  const { at } = site;
  if (at(1, 0) === TILE.PATH && at(1, -1) !== TILE.PATH && at(1, 1) !== TILE.PATH) return 'drain';
  if (!standsOut(site, 15)) return 'plain';
  return FRONT_ODDS[pick(site.seed, 13, FRONT_ODDS.length)]!;
}

const WALL_BITS: Palette = {
  k: '#0f0a08', d: BRICK.deep, b: BRICK.dark, B: BRICK.light, h: BRICK.hi,
  i: IRON.dark, I: IRON.light, H: IRON.hi, s: '#8e8064', S: '#bfb08c', w: GUTTER.wet, g: GUTTER.glint, W: '#d8c9a0',
};

/** Things built into a front or hung on it, from the row under the lip down. */
const FRONT_STAMPS: Record<'gap' | 'drain' | 'chains' | 'skull' | 'lamp', readonly string[]> = {
  gap: ['.......', '.kkkk..', 'kkkkkk.', 'hBkkkkk', '..kkkhB', '..hB...'],
  drain: ['..hBBBBh..', '.hBkkkkBb.', '.BkkIkkkb.', '.BkIkIkIb.', '.BkIkIkIb.', '.BkIkIkIb.', '.BwIwIwIb.', '..wgwwgw..', '...wgw....'],
  chains: ['.HI......HI.', '.kH......kH.', '.HI......HI.', '.kH......kH.', '.HI......HI.', 'HHHIk..HHHIk', 'H.kIk..H.kIk', 'IIIIk..IIIIk', '.kkk....kkk.'],
  skull: ['.hBBBBBh.', 'hkkkkkkkb', 'BkkSSSkkb', 'BkSSSSskb', 'BkdSdSskb', 'BkSSSsskb', 'BkksSskkb', 'hBBBBBBBb'],
  lamp: ['..hBBBB..', '.hkkkkkB.', 'hkkkSkkkB', 'BkkWWkkkb', 'BkkWsksWb', 'BkSWsWsWb', 'BsSSSsSSb', 'hBBBBBBBb'],
};

/** Roots that came through under the lip and hang down the front, longer or shorter by seed. */
function frontRoots(grid: PixelGrid, seed: number): void {
  for (let i = 0; i < 4; i++) {
    let x = 1 + i * 4 + pick(seed, 120 + i, 3);
    const len = 3 + pick(seed, 124 + i, 6);
    for (let k = 0; k < len; k++) {
      setPixel(grid, x + 1, CAP_ROWS + k, k > len - 3 ? BRICK.deep : ROOT.dark);
      setPixel(grid, x, CAP_ROWS + k, k > len - 2 ? ROOT.body : ROOT.lit);
      if (pick(seed, 130 + i * 9 + k, 3) === 0) x += pick(seed, 131 + i * 9 + k, 2) === 0 ? 1 : -1;
    }
  }
}

/** Moss that climbs a front from its foot where the damp drifts, over as many tiles as it likes. */
function frontMoss(grid: PixelGrid, site: TileSite): void {
  for (let x = 0; x < N; x++) {
    const gx = site.col * N + x;
    const strand = pick(latticeSeed(gx, site.row), 86, 4);
    const high = Math.round(20 * (smoothNoise(gx, site.row * 40, 17, 84) - 0.6)) + strand - 1;
    if (high < 1 || smoothNoise(gx, site.row * 40, 17, 84) < 0.52) continue;
    for (let i = 0; i < Math.min(high, 8); i++)
      setPixel(grid, x, N - 1 - i, i === high - 1 ? MOSS.tip : strand % 2 === 0 ? MOSS.lit : MOSS.body);
  }
}

/** Paints what the front carries over its bricks. */
function furnishFront(grid: PixelGrid, site: TileSite, what: BrickFront): void {
  switch (what) {
    case 'plain': return;
    case 'roots': frontRoots(grid, site.seed); return;
    case 'gap': case 'drain': case 'chains': case 'skull': case 'lamp': {
      const rows = FRONT_STAMPS[what];
      const spare = 2 + pick(site.seed, 14, N - 3 - rows[0]!.length);
      stamp(grid, rows, spare, CAP_ROWS + 1, WALL_BITS);
    }
  }
}

/** Bricks across the inside of a wall's top. */
const TOP_BOND: Courses = { height: 4, length: 6, salt: 31 };

/** Depth of the outer course that edges a wall's top. */
const EDGE = 3;

/** Bricks of a wall's top, from which each picks its tone. */
const TOP_TONES = [TOP.dark, TOP.mid, TOP.mid, TOP.light] as const;

/** The top of a run across the screen: one row of bricks on edge, the way a wall is closed. */
function edgeBrick(site: TileSite, x: number): string {
  const gx = site.col * N + x;
  return gx % 4 === 0 ? TOP.joint : TOP_TONES[pick(latticeSeed(Math.floor(gx / 4), site.row), 34, 4)]!;
}

/** Cells from here to the edge of a wall's top in one direction; one more than EDGE when it is farther. */
function edgeAt(cap: Field<boolean>, x: number, y: number, dx: number, dy: number): number {
  for (let i = 1; i <= EDGE; i++) if (!cap(x + dx * i, y + dy * i)) return i;
  return EDGE + 1;
}

/** The colour of one cell of a wall's top: a long brick along each edge, short ones between. */
function topBrick(site: TileSite, cap: Field<boolean>, x: number, y: number): string {
  const gx = site.col * N + x, gy = site.row * N + y;
  const right = edgeAt(cap, x, y, 1, 0), low = edgeAt(cap, x, y, 0, 1);
  const side = Math.min(edgeAt(cap, x, y, -1, 0), right), end = Math.min(edgeAt(cap, x, y, 0, -1), low);
  if (Math.min(side, end) <= EDGE) {
    // The far edges start half a brick on, so the two sides of a wall never line up.
    const along = (side < end ? gy : gx) + (right <= EDGE || low <= EDGE ? 4 : 0);
    if (Math.min(side, end) === EDGE || along % 9 === 0) return TOP.joint;
    return TOP_TONES[pick(latticeSeed(Math.floor(along / 9), side < end ? site.col : site.row), 32, 4)]!;
  }
  const b = coursed(TOP_BOND, gx, gy);
  return b.joint ? TOP.joint : TOP_TONES[pick(b.stone, 33, 4)]!;
}

/** Cushions of moss on a wall's top: broken at the edge, a lit rim up and left, a shade down and right. */
function topMoss(grid: PixelGrid, site: TileSite): void {
  const mossy = remembered((x, y) => {
    const gx = site.col * N + x, gy = site.row * N + y;
    const broad = 0.72 * smoothNoise(gx, gy, 11, 85);
    return broad > 0.35 && broad + 0.28 * smoothNoise(gx, gy, 3.5, 87) > 0.64;
  });
  eachCap(site, (x, y) => {
    if (!mossy(x, y)) return;
    const lit = !mossy(x, y - 1) || !mossy(x - 1, y), low = !mossy(x, y + 1);
    const speck = hash01(latticeSeed(site.col * N + x, site.row * N + y), 88);
    setPixel(grid, x, y, low ? TOP_MOSS.deep : lit ? TOP_MOSS.lit : speck < 0.09 ? TOP_MOSS.tip : TOP_MOSS.body);
  });
}

/** Draws the rim of a wall's top wherever it ends against floor or a front. */
function capRim(grid: PixelGrid, site: TileSite): void {
  const cap = capField(site.at);
  eachCap(site, (x, y) => {
    if (!cap(x, y + 1)) setPixel(grid, x, y, RIM.lip);
    else if (!cap(x + 1, y)) setPixel(grid, x, y, RIM.dark);
    else if (!cap(x, y - 1) || !cap(x - 1, y)) setPixel(grid, x, y, RIM.lit);
  });
}

/** The top of a wall: brick, its rim, and moss that spreads over tiles. */
function paintBrickTop(grid: PixelGrid, site: TileSite): void {
  const edgewise = runOf(site.at) === 'across' && showsFront(site.at), cap = capField(site.at);
  eachCap(site, (x, y) => setPixel(grid, x, y, edgewise ? edgeBrick(site, x) : topBrick(site, cap, x, y)));
  capRim(grid, site);
  topMoss(grid, site);
  fadeRim(grid, site);
}

const paintWall: TilePainter = (grid, site) => {
  if (showsFront(site.at)) {
    paintBrickFront(grid, site);
    frontMoss(grid, site);
    furnishFront(grid, site, brickFront(site));
  }
  paintBrickTop(grid, site);
};

// ---------------------------------------------------------------------------

const TILES: TilePainters = {
  ...FOREST_THEME.tiles,
  [TILE.EMPTY]: thrifty(paintFloor),
  [TILE.ROCK]: thrifty(paintWall),
  [TILE.PATH]: thrifty(paintGutter),
  [TILE.MEADOW]: thrifty(paintMeadow),
  [TILE.FLOWERS]: thrifty(paintScraps),
  [TILE.TALL_GRASS]: thrifty(paintWeeds),
};

/** The brick warren, complete. */
export const MAZE_THEME: TileTheme = { tiles: TILES, tops: { [TILE.TALL_GRASS]: paintWeedsFront }, live: FOREST_THEME.live };
