/**
 * Castle look A: a great hall in ruin.
 *
 * The roof fell long ago. Big uneven flagstones have cracked and sunk, moss
 * creeps along their joints, the red runner is threadbare, and whoever held the
 * place last plugged its breaches with boards, crates and sacks. Cold blue-grey
 * stone carries the map; the only warm things in it are wood, bone and the rag
 * of the carpet.
 */

import { TILE, type TileId } from '../sim/tilemap';
import {
  blockSeed, bigArt, CAP_ROWS, cellHash, coursesOf, depthInside, dimmed, driftAt, flagAt, N, onTopRim, paintPlane, rockRole,
  runnerMember, stamp, stampQuarter, wallShadow, wallView, type Flag, type Inks, type Laying,
} from './castle-parts';
import { makePixelGrid, pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import {
  breakBorder, FRONT_ROWS, hash01, openSides, pick, sideRect, CORNERS, cornerCell, SIDES,
  type AnimatedPalette, type Border, type Side, type TilePainter, type TilePainters, type TileSite, type TileTheme,
} from './tile-kit';

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

/** The floor: five close greys for five kinds of stone, their lit edges, and what lies between them. */
const FLOOR = {
  stones: ['#32343d', '#2e3038', '#363841', '#30333a', '#33353f'],
  lit: '#40444e', worn: '#3a3d47', pit: '#282a31',
  joint: '#1d1f24', crack: '#212329', earth: '#26241f', gravel: '#3b3a36',
} as const;

const MOSS = { deep: '#252d20', body: '#2f3828', lit: '#3d4831', tip: '#525f3f' } as const;

/** Flooded floor. The body is the colour the live pass starts from. */
const WATER = { body: '#16323a', broken: '#454a52', brokenLit: '#646a73', under: '#0f2229', slime: '#33452f' } as const;

const CLOTH = { field: '#561b20', worn: '#47181c', edge: '#2e1013', gold: '#80642f', goldDim: '#5e4926', thread: '#743033' } as const;

const BLADE = { back: '#262d1f', body: '#434a2d', lit: '#5f6438', tip: '#838048' } as const;

const CHAR = { base: '#1b191a', deep: '#121112', ash: '#2d2a2a', pale: '#3d3a39', ember: '#6b2d14' } as const;

/** The letters every sprite of this look is drawn with. */
const INKS: Inks = {
  s: '#1b1c21',
  1: '#15171b', 2: '#2a2d34', 3: '#434851', 4: '#5e646f', 5: '#7e8591', 6: '#a4aab4',
  g: MOSS.body, G: MOSS.tip,
  k: '#1a120c', d: '#38271a', m: '#553c26', l: '#735331', h: '#93703f',
  i: '#2b2e34', I: '#5b616b', J: '#9aa0a8',
  r: '#44141a', R: '#6b1f24', P: '#8a3532',
  b: '#7f7863', B: '#b3ab90',
  c: '#4d412b', C: '#6c5d3f', D: '#8d7d56',
  y: '#c98a35', Y: '#f0cf78',
};

// ---------------------------------------------------------------------------
// Ground
// ---------------------------------------------------------------------------

const FLAGS: Laying = { ...coursesOf([13, 17, 11, 15, 19, 12]), width: 23, jitter: 9, salt: 900 };

/** Whether a cell lies in a joint between stones, or in a corner that broke off. */
function inJoint(f: Flag): boolean {
  if (f.x === f.w - 1 || f.y === f.h - 1) return true;
  const right = f.x > f.w / 2, low = f.y > f.h / 2;
  const chip = Math.floor(hash01(f.id, right ? (low ? 911 : 912) : (low ? 913 : 914)) * 6) - 2;
  return (right ? f.w - 2 - f.x : f.x) + (low ? f.h - 2 - f.y : f.y) < chip;
}

/** Whether a cell lies on the crack that runs down through one stone in three. */
function onCrack(f: Flag): boolean {
  if (hash01(f.id, 920) > 0.34) return false;
  const start = f.w * (0.25 + hash01(f.id, 921) * 0.5), lean = hash01(f.id, 922) - 0.5;
  const jog = Math.floor(hash01(f.id * 17 + (f.y >> 1), 923) * 3) - 1;
  return f.x === Math.floor(start + f.y * lean) + jog;
}

/** The grey of one stone's face. */
const faceOf = (f: Flag): string => FLOOR.stones[Math.floor(hash01(f.id, 933) * FLOOR.stones.length)]!;

/** One cell of sound floor: a stone's face, its lit edge, a pit or a worn spot. */
function stoneCell(f: Flag, wx: number, wy: number): string {
  if (onCrack(f)) return FLOOR.crack;
  if ((f.y === 0 && hash01(f.id * 13 + (f.x >> 2), 930) < 0.7) || (f.x === 0 && hash01(f.id * 13 + (f.y >> 2), 931) < 0.5))
    return FLOOR.lit;
  const speck = cellHash(wx >> 1, wy, 932);
  if (speck < 0.022) return FLOOR.pit;
  if (speck > 0.972) return FLOOR.worn;
  return faceOf(f);
}

/** One cell of bare earth where a stone is gone. */
function earthCell(wx: number, wy: number): string {
  const v = cellHash(wx >> 1, wy >> 1, 934);
  return v < 0.1 ? FLOOR.gravel : v < 0.24 ? FLOOR.joint : FLOOR.earth;
}

/** Cells from a stone's nearest edge. */
const rimOf = (f: Flag): number => Math.min(f.x, f.y, f.w - 2 - f.x, f.h - 2 - f.y);

/** One cell of the ruined floor, by its place on the map, so stones cross tile borders. */
function floorCell(wx: number, wy: number): string {
  const f = flagAt(wx, wy, FLAGS);
  const damp = driftAt(wx, wy, 52, 940);
  if (inJoint(f)) return damp > 0.62 && cellHash(wx >> 2, wy >> 2, 942) < damp ? MOSS.deep : FLOOR.joint;
  const rim = rimOf(f);
  if (hash01(f.id, 935) < 0.03 && rim > driftAt(wx, wy, 5, 936) * 5 - 1) return earthCell(wx, wy);
  if (damp > 0.66 && rim < 2 && cellHash(wx >> 1, wy >> 1, 941) < (damp - 0.55) * 2.2) return rim === 0 ? MOSS.body : MOSS.deep;
  return stoneCell(f, wx, wy);
}

/** The floor under an object: joints and lit edges only, since the object is what should be looked at. */
function quietCell(wx: number, wy: number): string {
  const f = flagAt(wx, wy, FLAGS);
  if (f.x === f.w - 1 || f.y === f.h - 1) return FLOOR.joint;
  return f.y === 0 ? FLOOR.lit : faceOf(f);
}

/** The quiet floor with the shadows that fall on it. */
function quietGround(grid: PixelGrid, site: TileSite): void {
  paintPlane(grid, site, quietCell);
  wallShadow(grid, site);
}

/** The floor alone, before any shadow falls on it. */
const bareFloor = (grid: PixelGrid, site: TileSite): void => paintPlane(grid, site, floorCell);

/** The floor under anything that stands or lies on a tile. */
function ground(grid: PixelGrid, site: TileSite): void {
  bareFloor(grid, site);
  wallShadow(grid, site);
}

/** A cell that a border painter marks as "the floor shows here". */
const OUTSIDE = '#000001';

/**
 * Lays one tile of a patch over the floor with a ragged edge: the patch is
 * painted on a grid of its own, its border broken there, and what is left of it
 * put down. The floor pattern under it stays whole.
 */
function overlay(grid: PixelGrid, site: TileSite, same: (t: TileId) => boolean, rim: string, cell: (wx: number, wy: number, under: string) => string): void {
  const mask = makePixelGrid(N, N);
  pixelRect(mask, 0, 0, N, N, '#ffffff');
  const border: Border = { differs: (t) => t !== undefined && !same(t), outer: () => OUTSIDE, rim, depth: [0, 4] };
  breakBorder(mask, site.seed, site.at, border);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const m = mask[y]![x]!;
      if (m === OUTSIDE) continue;
      setPixel(grid, x, y, m === rim ? rim : cell(site.col * N + x, site.row * N + y, grid[y]![x]!));
    }
}

const overgrown = (t: TileId): boolean => t === TILE.MEADOW || t === TILE.TALL_GRASS;

/** One cell of overgrown floor: what is left of each flagstone stands as an island in the moss. */
function mossCell(wx: number, wy: number): string {
  const f = flagAt(wx, wy, FLAGS);
  const rim = rimOf(f);
  const eaten = 1 + Math.floor(driftAt(wx, wy, 7, 951) * 5);
  if (rim >= eaten && hash01(f.id, 952) > 0.3) return rim === eaten && f.y < f.h / 2 ? FLOOR.lit : stoneCell(f, wx, wy);
  const v = cellHash(wx >> 1, wy, 953);
  return v < 0.08 ? MOSS.lit : v < 0.16 ? MOSS.deep : MOSS.body;
}

/** Floor the moss has taken: broken stones in green, a few weeds. */
const paintMeadow: TilePainter = (grid, site) => {
  bareFloor(grid, site);
  overlay(grid, site, overgrown, MOSS.deep, mossCell);
  const weeds = pick(site.seed, 954, 2);
  for (let i = 0; i < weeds; i++) weed(grid, 3 + pick(site.seed, 955 + i, 10), 5 + pick(site.seed, 958 + i, 9));
  wallShadow(grid, site);
};

/** A small weed: three leaves, the middle one tall and lit. */
function weed(grid: PixelGrid, x: number, y: number): void {
  pixelRect(grid, x, y - 2, 1, 3, MOSS.tip);
  setPixel(grid, x - 1, y - 1, MOSS.lit);
  setPixel(grid, x + 1, y, MOSS.lit);
}

// ---------------------------------------------------------------------------
// Scatter
// ---------------------------------------------------------------------------

/** What lies about on the floor. Each entry is a small drawing. */
const LITTER: readonly (readonly string[])[] = [
  ['.bBBb...', 'bBBBBb..', 'bkBkBb..', '.BBBb...', '.kbks...', '..ss.b.B', '....bbb.', '...b..b.'],
  ['B......b', 'bBBBBBbb', 'b.sssss.', '.....b.B', '..B.bBb.', '.bBbb.ss', 'b..ss...'],
  ['......J.', '.....JI.', '....JI..', 'h..JI...', '.hJI....', '.lhss...', 'l..h....'],
  ['..mmmm..', '.mRRRlm.', 'mRRIJRlm', 'mRRiIrlk', 'mlRrrldk', '.mllldks', '..kkkks.'],
  ['..55....', '.54432..', '.43322s.', '..sss.54', '.55...32', '54432.s.', '43322s..', '.sss....'],
  ['..CDC...', '.CDCCc..', '.DCc.cs.', '..c..s..', 'C...Cc..', 'cs.Cccs.', '....ss..'],
  ['..JJII..', '.JIIIIi.', 'JIIIIIii', 'IkkkkkIi', 'IIIkIIii', '.IIkIii.', '.sssssss'],
];

/** Litter is walked over, so it is painted a quarter darker than the same things standing up. */
const LITTER_INKS = dimmed(INKS, 0.74);

/** How many finds there are. */
export const LITTER_COUNT = LITTER.length;

/** Which find lies on a tile, evenly spread. */
export const litterOf = (seed: number): number => pick(seed, 960, LITTER_COUNT);

/** Bones, a snapped sword, a lost shield, rubble, a broken pot: one large find, and pebbles beside it. */
const paintScatter: TilePainter = (grid, site) => {
  quietGround(grid, site);
  const { seed } = site;
  const art = LITTER[litterOf(seed)]!;
  stamp(grid, art, LITTER_INKS, 1 + pick(seed, 961, 7), 1 + pick(seed, 962, 7));
  for (let i = 0; i < 3; i++) {
    const x = pick(seed, 963 + i, 14), y = pick(seed, 966 + i, 14);
    if (FIND_COLOURS.has(grid[y]![x]!)) continue;
    pixelRect(grid, x, y, 2, 1, INKS['3']!);
    setPixel(grid, x + 1, y + 1, FLOOR.pit);
  }
};

/** Colours a pebble may not land on, so it never splits the find. */
const FIND_COLOURS: ReadonlySet<string> = new Set(Object.values(LITTER_INKS));

// ---------------------------------------------------------------------------
// Tall weeds
// ---------------------------------------------------------------------------

/** Where a stand of weeds roots, as [x, bottom row]. */
const STANDS: readonly (readonly [number, number])[] = [[3, 6], [12, 6], [7, 9], [14, 12], [2, 13], [9, 15]];

/** One stand: a lit stalk with a seed head, a shorter leaf leaning out either side. */
function stalks(grid: PixelGrid, x: number, base: number, h: number): void {
  pixelRect(grid, x - 1, base - h + 3, 1, h - 2, BLADE.back);
  pixelRect(grid, x + 1, base - h + 2, 1, h - 1, BLADE.body);
  pixelRect(grid, x, base - h + 1, 1, h, BLADE.lit);
  setPixel(grid, x, base - h, BLADE.tip);
  setPixel(grid, x + 2, base - h + 1, BLADE.lit);
}

/** Dry weeds as high as a knee, grown up through the broken floor. */
const paintTallWeeds: TilePainter = (grid, site) => {
  bareFloor(grid, site);
  overlay(grid, site, overgrown, MOSS.deep, (wx, wy) => (cellHash(wx >> 2, wy >> 1, 971) < 0.05 ? MOSS.body : MOSS.deep));
  STANDS.forEach(([x, base], i) =>
    stalks(grid, x + pick(site.seed, 970 + i, 3) - 1, base, 5 + pick(site.seed, 976 + i, 2)));
  wallShadow(grid, site);
};

/** The stalks in front of a walker's feet. */
const paintWeedsFront: TilePainter = (grid, { seed }) => {
  for (let i = 0; i < 3; i++) {
    const x = 2 + i * 5 + pick(seed, 980 + i, 2), h = 3 + pick(seed, 983 + i, FRONT_ROWS - 3);
    pixelRect(grid, x, N - h, 1, h, BLADE.lit);
    setPixel(grid, x, N - h, BLADE.tip);
    pixelRect(grid, x + 1, N - h + 2, 1, h - 2, BLADE.body);
    setPixel(grid, x - 1, N - h + 1, BLADE.body);
  }
};

// ---------------------------------------------------------------------------
// The runner
// ---------------------------------------------------------------------------

/** What a cell of carpet is by its depth from the floor beside it: a cell of floor, hem, gold, a dark line, field. */
function carpetCell(depth: number, wx: number, wy: number): string | null {
  if (depth <= 1) return null;
  const wear = driftAt(wx, wy, 9, 985);
  if (wear > 0.86 || (depth === 2 && cellHash(wx >> 1, wy >> 1, 986) < 0.3)) return null;
  if (depth === 2) return CLOTH.edge;
  if (depth === 3 || depth === 5) return depth === 5 ? CLOTH.edge : wear > 0.55 ? CLOTH.goldDim : CLOTH.gold;
  if (wear > 0.8) return CLOTH.edge;
  const v = cellHash(wx, wy >> 1, 987);
  return v < 0.08 ? CLOTH.thread : wear > 0.5 || v > 0.9 ? CLOTH.worn : CLOTH.field;
}

/** A threadbare red runner over the flags: gold rubbed off, holes where the floor shows. */
const paintRunner: TilePainter = (grid, site) => {
  bareFloor(grid, site);
  const depth = depthInside(runnerMember(site.at), 6, 0);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = carpetCell(depth[y]![x]!, site.col * N + x, site.row * N + y);
      if (c) setPixel(grid, x, y, c);
    }
  wallShadow(grid, site);
};

// ---------------------------------------------------------------------------
// Water
// ---------------------------------------------------------------------------

/** One side of a flooded hole: the broken edge of the floor, then the drop into the water. */
function brokenEdge(grid: PixelGrid, side: Side, seed: number): void {
  const salt = 990 + SIDES.indexOf(side) * 12;
  const lit = side === 'bottom' || side === 'right';
  sideRect(grid, side, 0, N, 0, 1, lit ? WATER.brokenLit : WATER.broken);
  sideRect(grid, side, 0, N, 1, 1, WATER.under);
  for (let i = 0, along = pick(seed, salt, 3); along < N; i++) {
    const len = 4 + pick(seed, salt + 1 + i, 4);
    sideRect(grid, side, along, Math.min(len, N - along), 1, 1, lit ? WATER.broken : INKS['2']!);
    sideRect(grid, side, along, 1, 0, 1, FLOOR.joint);
    along += len + 1 + pick(seed, salt + 6 + i, 3);
  }
  if (pick(seed, salt + 11, 2) === 0) sideRect(grid, side, 2 + pick(seed, salt + 10, 9), 3, 0, 2, WATER.slime);
}

/** Where the floor fell in and flooded. */
const paintFlood: TilePainter = (grid, { seed, at }) => {
  pixelRect(grid, 0, 0, N, N, WATER.body);
  const land = openSides(at, TILE.WATER);
  for (const side of land) brokenEdge(grid, side, seed);
  for (const k of CORNERS) {
    if (!land.has(k.v) || !land.has(k.h)) continue;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1]] as const) setPixel(grid, ...cornerCell(k, i, j), FLOOR.stones[1]);
    setPixel(grid, ...cornerCell(k, 1, 1), WATER.broken);
  }
};

// ---------------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------------

const WALL = {
  caps: ['#686e79', '#5f6570', '#717783', '#646a75'],
  capLit: '#8f95a0', capJoint: '#40444d', capPit: '#555a65',
  brick: ['#535965', '#4b515c', '#5b616e'], brickLit: '#6b717d', mortar: '#30333b',
  lip: '#1a1c21', foot: '#23262c', hole: '#111317',
} as const;

const CAPS: Laying = { ...coursesOf([6, 10]), width: 11, jitter: 5, salt: 1000 };

/** One cell of a wall's top: uneven coping stones, lit along their upper edge. */
function capCell(wx: number, wy: number): string {
  const f = flagAt(wx, wy, CAPS);
  if (f.x === f.w - 1 || f.y === f.h - 1) return WALL.capJoint;
  if (f.y === 0 && hash01(f.id, 1003) < 0.6) return WALL.capLit;
  if (cellHash(wx >> 1, wy, 1004) < 0.025) return WALL.capPit;
  if (driftAt(wx, wy, 18, 1005) > 0.72 && cellHash(wx >> 2, wy >> 1, 1006) < 0.6) return MOSS.lit;
  return WALL.caps[Math.floor(hash01(f.id, 1007) * WALL.caps.length)]!;
}

/** One cell of a wall's front, `y` rows below its lip: three courses of blocks, staggered. */
function brickCell(wx: number, wy: number, y: number): string {
  const course = Math.floor((y - 1) / 3), inRow = (y - 1) % 3;
  if (inRow === 2) return WALL.mortar;
  const x = wx + course * 5 + (wy >> 4) * 3, block = Math.floor(x / 8);
  if (x % 8 === 7) return WALL.mortar;
  const id = block * 31 + course * 7 + (wy >> 4) * 101;
  if (hash01(id, 1010) < 0.05) return WALL.hole;
  if (inRow === 0 && hash01(id, 1011) < 0.35 && x % 8 < 5) return WALL.brickLit;
  return WALL.brick[Math.floor(hash01(id, 1012) * WALL.brick.length)]!;
}

/** What may hang on or grow over a wall's front, drawn from its lip down. Most fronts stay bare. */
const HANGINGS: readonly (readonly string[])[] = [
  ['.hhhhhhhh.', '.PRRRRRrr.', '.PRyyyRrr.', '.PRyyyRrr.', '.PRRyRRrr.', '.PRyyyRr..', '.PR.RRr...', '..r..r....'],
  ['GG.GGgG.GG', 'gG.gG.g.Gg', '.G..G.g.g.', '.g..G...g.', '....g.....'],
  ['....I.....', '...I.I....', '...I.I..I.', '....I..I.I', '....i..I.I', '........I.'],
  ['..........', '..211112..', '..111111..', '..1i11i1..', '..1i11i1..', '..1i11i1..', '..444444..'],
  ['.....1....', '....1.....', '....11....', '......1...', '.....1....', '....1.1...', '...1...1..'],
];

/** Chooses a front's dressing: none on half of them. */
export const hangingOf = (seed: number): number => (pick(seed, 1015, 2) === 0 ? -1 : pick(seed, 1016, HANGINGS.length));

/** The open sides of a wall's top: lit toward the light, dark away from it, and nibbled where the stone broke. */
function capEdges(grid: PixelGrid, sides: ReadonlySet<Side>, rows: number, seed: number): void {
  if (sides.has('top')) for (let x = 0; x < N; x++) if (hash01(seed * 16 + (x >> 2), 1020) < 0.8) setPixel(grid, x, 0, WALL.capLit);
  if (sides.has('left')) pixelRect(grid, 0, 0, 1, rows, WALL.capLit);
  if (sides.has('right')) pixelRect(grid, N - 1, 0, 1, rows, WALL.capJoint);
}

/** Damage to a wall's top: a bite with rubble in it, a crack across, fallen stones. */
const BITES: readonly (readonly string[])[] = [
  ['..........', '.33333....', '3222223...', '3244433333', '.333333...'],
  ['..1.......', '...1......', '..1.1.....', '.1...11...', '......1...'],
  ['..........', '..66......', '.6543.65..', '.5432.43..', '..11..11..'],
  ['..3.......', '..3..66...', '.3..6543..', '.33.5432..', '...3.11...'],
];

/** Rounds the outer corners of a wall's end, so a stump of wall is not a cut block. */
function wornCorners(grid: PixelGrid, site: TileSite, sides: ReadonlySet<Side>): void {
  if (!sides.has('top')) return;
  for (const [side, x0, step] of [['left', 0, 1], ['right', N - 1, -1]] as const) {
    if (!sides.has(side)) continue;
    for (const [i, j] of [[0, 0], [1, 0], [2, 0], [0, 1]] as const) {
      const x = x0 + i * step;
      setPixel(grid, x, j, quietCell(site.col * N + x, site.row * N + j));
    }
  }
}

/** A wall: its top, and its front where floor lies below. */
function paintWall(grid: PixelGrid, site: TileSite): void {
  const { at, seed } = site;
  const sides = openSides(at, TILE.ROCK);
  paintPlane(grid, site, capCell);
  const view = wallView(at);
  if (pick(seed, 1021, 3) === 0)
    stamp(grid, BITES[pick(seed, 1022, BITES.length)]!, INKS, 1 + pick(seed, 1023, 5), view === 'top' ? 2 + pick(seed, 1024, 8) : 0);
  if (view === 'top') { capEdges(grid, sides, N, seed); wornCorners(grid, site, sides); return; }
  for (let y = CAP_ROWS; y < N; y++)
    for (let x = 0; x < N; x++) {
      const wx = site.col * N + x, wy = site.row * N + y;
      setPixel(grid, x, y, y === CAP_ROWS ? WALL.lip : brickCell(wx, wy, y - CAP_ROWS));
    }
  pixelRect(grid, 0, CAP_ROWS - 1, N, 1, WALL.capLit);
  capEdges(grid, sides, CAP_ROWS, seed);
  wornCorners(grid, site, sides);
  if (sides.has('left')) pixelRect(grid, 0, CAP_ROWS + 1, 1, 9, WALL.brickLit);
  if (sides.has('right')) pixelRect(grid, N - 1, CAP_ROWS + 1, 1, 9, WALL.foot);
  pixelRect(grid, 0, N - 1, N, 1, WALL.foot);
  const art = HANGINGS[hangingOf(seed)];
  if (art) stamp(grid, art, INKS, 3, CAP_ROWS + 1);
}

// ---------------------------------------------------------------------------
// Lone stones
// ---------------------------------------------------------------------------

/** What a stone standing alone was. */
export const RUINS = ['column', 'stump', 'drum', 'statue', 'heap'] as const;

/** One of RUINS. */
export type Ruin = (typeof RUINS)[number];

/** Which ruin a lone stone is, evenly spread. */
export const ruinOf = (seed: number): Ruin => RUINS[pick(seed, 1030, RUINS.length)]!;

const RUIN_ART: Record<Ruin, readonly string[]> = {
  column: [
    '.6666655.554432.',
    '.55555555544321.',
    '..222222222211..',
    '...6535542431...',
    '...6535542431...',
    '...6535542431...',
    '...65355g2431...',
    '...6535524431...',
    '...6535242431...',
    '...6532542431...',
    '...6535542431ss.',
    '...6535542431ss.',
    '..3333333g2211ss',
    '.66666665g54431s',
    '.44444444333321s',
    '..ssssssssssssss',
  ],
  stump: [
    '................',
    '................',
    '....4..66.......',
    '...66665.44.....',
    '...6666655332...',
    '...6535542431...',
    '...6535542431...',
    '...6535542431...',
    '...6535542431...',
    '...6535gG2431ss.',
    '..33333gG22211ss',
    '.66666666554431s',
    '.44444G44333321s',
    '..ssssssssss66ss',
    '.65s.......s54s.',
    '.43s............',
  ],
  drum: [
    '................',
    '................',
    '..........554...',
    '.........56643..',
    '....4444445432..',
    '..566555555544..',
    '.56666444444442.',
    '.56565555555553.',
    '.56566333333332.',
    '.46665444444442.',
    '.345533333333321',
    '..34422222g2221s',
    '...211gG11111sss',
    '..sssssssssssss.',
    '...55.sssss.....',
    '...32s..........',
  ],
  statue: [
    '......566.......',
    '......5654......',
    '......455.......',
    '.44..56664......',
    '.3442566654332..',
    '.3442566654332..',
    '..34256665432...',
    '...3256665432...',
    '....565654......',
    '....565654......',
    '...55656554.....',
    '...55656554ss...',
    '..333333g22ss...',
    '.66666666554431s',
    '.44444gG4433321s',
    '..ssssssssssssss',
  ],
  heap: [
    '................',
    '................',
    '.......66.......',
    '......66543.....',
    '.....665543.....',
    '..66.665543.....',
    '.6655444332.....',
    '.66554433.66....',
    '.665544336655433',
    '..44333366655443',
    '.666554466655443',
    '.555444455544332',
    '..3333333322211s',
    '...22222222gG1ss',
    '..ssssssssssssss',
    '....sssssssss...',
  ],
};

/** A rock: wall where it joins others or the rim, a ruin of something where it stands alone. */
const paintRock: TilePainter = (grid, site) => {
  if (rockRole(site.at) === 'wall') { paintWall(grid, site); return; }
  quietGround(grid, site);
  stamp(grid, RUIN_ART[ruinOf(site.seed)], INKS);
};

// ---------------------------------------------------------------------------
// Cover that burns
// ---------------------------------------------------------------------------

/** What cover the last defenders piled up. */
export const PILES = ['crate', 'barrels', 'sacks', 'stack', 'table', 'rack'] as const;

/** One of PILES. */
export type Pile = (typeof PILES)[number];

/** Which pile a cover tile is, evenly spread. */
export const pileOf = (seed: number): Pile => PILES[pick(seed, 1040, PILES.length)]!;

const PILE_ART: Record<Pile, readonly string[]> = {
  crate: [
    '................',
    '..hhhhhhhhhhhhk.',
    '.hllmlllllmlllk.',
    '.hllmlllddmlllk.',
    '.hmmmmmmmdmmmmk.',
    '.hllllmlllllmlk.',
    '.kkkkkkkkkkkkkk.',
    '.llmmkmmmkmmllks',
    '.lhmmkmmmkmmhlks',
    '.lmhmkmmmkmhmlks',
    '.lmmhhhhhhhmmlks',
    '.lmhmkmmmkmhmlks',
    '.lhmmkmdmkmmhlks',
    '.llddkdddkddllks',
    '.kkkkkkkkkkkkkks',
    '..ssssssssssssss',
  ],
  barrels: [
    '.........hhhh...',
    '........hdmmdl..',
    '........hllllmk.',
    '..hhhh.hllmmmddk',
    '.hdmmdlIIIiiiiik',
    '.hllllmkllmmmddk',
    'hllmmmddkllmmddk',
    'IIIiiiiikllmmddk',
    'hllmmmddkIIiiiik',
    'hllmmmddkllmmddk',
    'hllmmmddkllmmdk.',
    'IIIiiiiikkkkkks.',
    'hllmmmddkssssss.',
    '.llmmddkssssss..',
    '..kkkkkssss.....',
    '....sssss.......',
  ],
  sacks: [
    '.....DDcDC......',
    '......DCc.......',
    '.....mmmmm......',
    '....DDCCCCc.....',
    '...DDCCCCCcc....',
    '...DDCCCCCcc....',
    '.DcDDCCCCccDcDC.',
    '..DCDCCCccccDC..',
    '.mmmmkkkkkmmmmm.',
    'DDCCCCckDDCCCCcc',
    'DDCCCCckDDCCCCcc',
    'DDCCCCckDDCCCCcc',
    'DDCCCcckDDCCCCcc',
    'CCCCCcckCCCCCccc',
    '.kkkkkkkkkkkkkks',
    '..sssssssssssss.',
  ],
  stack: [
    '....hhhhhhhk....',
    '...hllmllldk....',
    '...kkkkkkkkk....',
    '...lmmkmmkmk....',
    '...lhhhhhhhk....',
    '...lmmkmmkmk....',
    'hhhlmmkmmkmkhhhk',
    'hllkkkkkkkkkllmk',
    'kkkkkkkkkkkkkkkk',
    'lmmkmmdklmdkmmdk',
    'lmmkmmdklmdkmmdk',
    'lhhhhhhklhhhhhhk',
    'lmmkmmdklmdkmmdk',
    'lmmkmmdklmdkmmdk',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
  table: [
    '..hk........hk..',
    '..lk........lk..',
    '..lk........lk..',
    'hhhhhhhhhhhhhhhk',
    'lllmlllldlllmllk',
    'mmmmmmmmdmmmmmmk',
    'kkkkkkkkkkkkkkkk',
    'llllmlllldlllllk',
    'mmmmmmmmmdmmmmmk',
    'kkkkkkkkkkkkkkkk',
    'lmlllllllllmlllk',
    'mmmmmmJmmmmmmmmk',
    'mmmmmmkJhhBmmmmk',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
    '.ssssssssssssss.',
  ],
  rack: [
    '..J...J....J....',
    '.JIJ.JIJ..JIJ...',
    '..l...l....l....',
    '.hhhhhhhhhhhhhk.',
    '.lllllllllllllk.',
    '.klkRRRRkkklkkk.',
    '.klRRPPRrkklkkk.',
    '.klRPJJRrkklkkk.',
    '.klRPJJRrkklkkk.',
    '.klRRRRrrkklkkk.',
    '.hhhRRrrhhhhhhk.',
    '.llllrrlllllllk.',
    '.lk.........lk..',
    '.lks........lks.',
    '.kkss.......kkss',
    '..sssssssssssss.',
  ],
};

/** Boards over a breach in the hall's north wall, as high as the wall beside them. */
const BARRICADES: readonly (readonly string[])[] = [
  [
    'kkhkkkkhkkkkhkkk',
    'kkllkkkllkkkllkk',
    'hkllkhkllkhkllkh',
    'lkllklkllklkllkl',
    'hhhhhhhhhhhhhhhh',
    'llllllllmlllllll',
    'dddddddddddddddd',
    'lkllklkllklkllkl',
    'lkllklkllklkllkl',
    'hhhhhhhhhhhhhhhh',
    'llllmlllllllllll',
    'dddddddddddddddd',
    'lkllklkllklkllkl',
    'dkddkdkddkdkddkd',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
  [
    'hhhhhhhhhhhhhhhh',
    'llllllmlllllllll',
    'kkkkkkkkkkkkkkkk',
    'lhmmmmmmmmmmmhlk',
    'lmhmmmmmmmmmhmlk',
    'lmmhhmmmmmhhmmlk',
    'lmmmmhhhhhmmmmlk',
    'lmmhhmmmmmhhmmlk',
    'lhhmmmmmmmmmhhlk',
    'kkkkkkkkkkkkkkkk',
    'lmmmmmmdmmmmmmlk',
    'hhhhhhhhhhhhhhhh',
    'lmmmmmmdmmmmmmlk',
    'dddddddddddddddk',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
  [
    'kkkkhhkkkkkhhkkk',
    'kkklmmdkkklmmdkk',
    'hhhhhhhhhhhhhhhh',
    'llllllmlllllmlll',
    'kkkkkkkkkkkkkkkk',
    'kDDDCCkkDDDDCCkk',
    'DDCCCCckDCCCCCck',
    'CCCCCcckCCCCCcck',
    'kkkkkkkkkkkkkkkk',
    'kkDDDDCCkkDDDCCk',
    'cDCCCCCckDCCCCCc',
    'cCCCCCcckCCCCCcc',
    'kkkkkkkkkkkkkkkk',
    'dddddddddddddddd',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
];

/** Cover: a pile on the floor, or boards across a breach in the north wall. */
const paintCover: TilePainter = (grid, site) => {
  quietGround(grid, site);
  const art = onTopRim(site.at) ? BARRICADES[pick(site.seed, 1041, BARRICADES.length)]! : PILE_ART[pileOf(site.seed)];
  stamp(grid, art, INKS);
};

// ---------------------------------------------------------------------------
// The 2x2 objects
// ---------------------------------------------------------------------------

const ink = (q: string): string => INKS[q]!;

/** A spoked wheel seen from the side. */
function wheel(g: PixelGrid, cx: number, cy: number, r: number): void {
  pixelEllipse(g, cx, cy, r, r, ink('k'));
  pixelEllipse(g, cx - 0.3, cy - 0.3, r - 0.6, r - 0.6, ink('l'));
  pixelEllipse(g, cx, cy, r - 1.8, r - 1.8, ink('k'));
  pixelRect(g, cx - 1, cy - r + 2, 1, r * 2 - 4, ink('m'));
  pixelRect(g, cx - r + 2, cy - 1, r * 2 - 4, 1, ink('m'));
  pixelRect(g, cx - 2, cy - 2, 3, 3, ink('I'));
  setPixel(g, cx - 2, cy - 2, ink('J'));
}

/** How far the wagon has sunk toward its broken corner, by column. */
const sunk = (x: number): number => Math.floor(x / 9);

/** One upright of the wagon's body: the far board, the load space, the near board, all sunk alike. */
function wagonSlice(g: PixelGrid, x: number): void {
  const y = 6 + sunk(x), post = x === 2 || x === 29 || x === 15;
  pixelRect(g, x, y, 1, 2, ink(post ? 'h' : 'l'));
  pixelRect(g, x, y + 2, 1, 7, ink('k'));
  pixelRect(g, x, y + 8, 1, 1, ink('h'));
  pixelRect(g, x, y + 9, 1, 3, ink(post ? 'h' : 'm'));
  pixelRect(g, x, y + 12, 1, 1, ink('k'));
  pixelRect(g, x, y + 13, 1, 3, ink(post ? 'l' : 'm'));
  pixelRect(g, x, y + 16, 1, 1, ink('k'));
}

/** What the wagon still carries, standing up out of its bed: sacks, a cask, a rolled carpet. */
const LOAD: readonly string[] = [
  '....cC......hhhh.......',
  '...DDCCc...hdmmdl......',
  '..DDCCCcc..hlllmk...PR.',
  '..DCCCCcck.hllmdk..PRRr',
  '.DDCcDDCck.IIIiik.PRRRr',
  'DDCCDDCCCckhllmdkPRRRr.',
  'DCCCDCCCCckhllmdkRRRr..',
  'DCCCCCCCcckIIIiikRRr...',
  'cCCcckCCcckhllmdkrr....',
];

/** A supply wagon that lost a wheel: its body sunk to one corner, the wheel flat on the floor beside it. */
const wagon = bigArt((g) => {
  pixelEllipse(g, 17, 28, 14.5, 3.4, ink('s'));
  for (let x = 2; x < 30; x++) wagonSlice(g, x);
  for (const [y, row] of LOAD.entries())
    for (const [x, q] of [...row].entries()) if (q !== '.') setPixel(g, x + 4, y + 5 + sunk(x + 4) - 3, ink(q));
  wheel(g, 9, 23, 7);
  pixelEllipse(g, 24, 28, 6.5, 3.4, ink('k'));
  pixelEllipse(g, 24, 27.3, 5.9, 2.8, ink('l'));
  pixelEllipse(g, 24, 27.6, 4.2, 1.7, ink('d'));
  pixelRect(g, 20, 27, 8, 1, ink('m'));
  pixelRect(g, 23, 26, 2, 2, ink('I'));
});

/** How far the split table sags at a column: nothing at its ends, five cells at the break. */
const sagOf = (x: number): number => Math.max(0, Math.floor(6 - Math.abs(x - 15.5) * 0.5));

/** One column of the split table: boards, the torn red cloth along the middle, the edge below. */
function tableSlice(g: PixelGrid, x: number): void {
  const y = 5 + sagOf(x);
  pixelRect(g, x, y, 1, 14, ink('l'));
  for (const b of [4, 9]) setPixel(g, x, y + b, ink('d'));
  setPixel(g, x, y, ink('h'));
  if (x > 1 && x < 29) {
    pixelRect(g, x, y + 5, 1, 5, ink('R'));
    setPixel(g, x, y + 5, ink('P'));
    if (pick(x, 1055, 4) > 0) setPixel(g, x, y + 10, ink('r'));
  }
  pixelRect(g, x, y + 14, 1, 1, ink('h'));
  pixelRect(g, x, y + 15, 1, 2, ink('m'));
  setPixel(g, x, y + 17, ink('k'));
}

/** The lords' table, broken across the middle: plates and a candlestick still on it, a bench thrown down. */
const splitTable = bigArt((g) => {
  pixelEllipse(g, 17, 27, 15, 4, ink('s'));
  for (const x of [2, 27]) { pixelRect(g, x, 20, 3, 8, ink('m')); pixelRect(g, x + 2, 20, 1, 8, ink('k')); }
  for (let x = 0; x < 32; x++) if (x < 15 || x > 16) tableSlice(g, x);
  for (let y = 10; y < 27; y++) pixelRect(g, 14 + pick(y, 1056, 3), y, 1 + pick(y, 1057, 2), 1, ink('k'));
  for (const [x, y] of [[13, 11], [17, 14], [13, 19], [17, 23]] as const) pixelRect(g, x, y, 2, 1, ink('h'));
  for (const [x, y] of [[4, 6], [23, 13]] as const) {
    pixelEllipse(g, x + 2, y + 1.5, 2.6, 1.6, ink('I'));
    pixelEllipse(g, x + 1.8, y + 1.3, 1.6, 0.9, ink('J'));
  }
  pixelRect(g, 25, 3, 1, 5, ink('y'));
  pixelRect(g, 23, 3, 5, 1, ink('y'));
  for (const x of [23, 25, 27]) pixelRect(g, x, 1, 1, 2, ink('B'));
  pixelRect(g, 9, 28, 14, 1, ink('h'));
  pixelRect(g, 9, 29, 14, 1, ink('m'));
  pixelRect(g, 9, 30, 14, 1, ink('k'));
});

/** The wrecks a 2x2 tile can be. */
const WRECKS = [wagon, splitTable] as const;

/** Which wreck stands on a block, the same number on all four tiles. */
export const wreckOf = (site: TileSite): number => pick(blockSeed(site, TILE.OAK), 1050, WRECKS.length);

const paintWreck: TilePainter = (grid, site) => {
  quietGround(grid, site);
  stampQuarter(grid, WRECKS[wreckOf(site)]!(), site.at, TILE.OAK);
};

/** The gable of the ruined chapel: a stone triangle, its right shoulder fallen in. */
function chapelGable(g: PixelGrid): void {
  for (let y = 3; y < 13; y++) {
    const half = Math.round((y - 2) * 1.35);
    const right = y < 9 ? Math.min(half, 3 + pick(y, 1061, 3)) : half;
    pixelRect(g, 16 - half, y, half + right, 1, ink('3'));
    pixelRect(g, 16 - half, y, 2, 1, ink('6'));
    pixelRect(g, 18 - half, y, 1, 1, ink('4'));
    pixelRect(g, 15 + right, y, 1, 1, ink('1'));
  }
  pixelRect(g, 15, 0, 2, 4, ink('5'));
  pixelRect(g, 13, 1, 6, 1, ink('5'));
  pixelEllipse(g, 15.5, 9.5, 2.6, 2.6, ink('5'));
  pixelEllipse(g, 15.5, 9.5, 1.7, 1.7, ink('1'));
}

/** The front of the ruined chapel: rough courses, an open arch, a pillar either side. */
function chapelFront(g: PixelGrid): void {
  pixelRect(g, 2, 13, 28, 16, ink('3'));
  pixelRect(g, 1, 12, 30, 2, ink('5'));
  pixelRect(g, 1, 14, 30, 1, ink('1'));
  for (const y of [18, 22, 26]) pixelRect(g, 2, y, 28, 1, ink('2'));
  for (const [x, y] of [[9, 15], [24, 19], [8, 23], [23, 15], [24, 23]] as const) pixelRect(g, x, y, 1, 3, ink('2'));
  for (const x of [3, 25]) {
    pixelRect(g, x, 15, 4, 14, ink('5'));
    pixelRect(g, x, 15, 1, 14, ink('6'));
    pixelRect(g, x + 2, 15, 2, 14, ink('3'));
    pixelRect(g, x - 1, 27, 6, 2, ink('4'));
  }
  pixelEllipse(g, 16, 19, 6, 5, ink('5'));
  pixelRect(g, 10, 19, 12, 10, ink('5'));
  pixelEllipse(g, 16, 19.5, 4.6, 4, ink('1'));
  pixelRect(g, 12, 19, 8, 10, ink('1'));
}

/** A small ruined chapel: broken gable, open door with a candle left in it, ivy up one side. */
const chapel = bigArt((g) => {
  pixelRect(g, 3, 29, 29, 3, ink('s'));
  pixelRect(g, 30, 15, 2, 14, ink('s'));
  chapelGable(g);
  chapelFront(g);
  pixelRect(g, 8, 29, 16, 1, ink('5'));
  pixelRect(g, 7, 30, 18, 1, ink('3'));
  pixelRect(g, 14, 23, 4, 6, ink('2'));
  pixelRect(g, 14, 23, 4, 1, ink('4'));
  pixelRect(g, 15, 21, 1, 2, ink('B'));
  setPixel(g, 15, 20, ink('Y'));
  for (let i = 0; i < 26; i++) {
    const y = 11 + pick(i, 1063, 17), x = 1 + pick(i, 1064, 5 - Math.floor((y - 11) / 6));
    pixelRect(g, x, y, 2, 1, i % 3 === 0 ? MOSS.tip : MOSS.lit);
  }
});

const paintChapel: TilePainter = (grid, site) => {
  quietGround(grid, site);
  stampQuarter(grid, chapel(), site.at, TILE.HUT);
};

// ---------------------------------------------------------------------------
// Burnt ground
// ---------------------------------------------------------------------------

const burnt = (t: TileId): boolean => t === TILE.ASH || t === TILE.SAPLING;

/** One cell of scorched floor: the joints still show, soot over the stones. */
function charCell(wx: number, wy: number): string {
  const f = flagAt(wx, wy, FLAGS);
  if (f.x === f.w - 1 || f.y === f.h - 1) return CHAR.deep;
  const v = cellHash(wx >> 1, wy, 1070);
  return v < 0.02 ? CHAR.pale : v < 0.06 ? CHAR.ash : v > 0.97 ? CHAR.deep : CHAR.base;
}

/** Soot over the floor, ragged where it ends. */
function scorch(grid: PixelGrid, site: TileSite): void {
  quietGround(grid, site);
  overlay(grid, site, burnt, CHAR.deep, charCell);
}

/** What fire leaves: a charred board or two, a heap of ash. */
const CINDERS: readonly (readonly string[])[] = [
  ['.....zz.', '...zzxx.', '.zzxx...', 'zxx..e..', '........'],
  ['zz......', '.xzz..z.', '...xzzx.', '.e...x..'],
  ['..aAa...', '.aAAaax.', 'aaaaaaxx', '.xexxx..'],
  ['z.z..z..', 'x.x..x..', 'x.xzzx..', '..e.....'],
];

const CINDER_INKS: Inks = { z: '#3a302b', x: '#0c0b0b', e: CHAR.ember, a: CHAR.ash, A: CHAR.pale };

const paintAsh: TilePainter = (grid, site) => {
  scorch(grid, site);
  const { seed } = site;
  stamp(grid, CINDERS[pick(seed, 1072, CINDERS.length)]!, CINDER_INKS, 2 + pick(seed, 1073, 6), 3 + pick(seed, 1074, 8));
};

/** Cover coming back: a few fresh boards and the low start of a crate. Knee high, so it reads as walked over. */
const NEW_BOARDS: readonly string[] = [
  '..hh......',
  '.hllm.....',
  '.k.hhhhhh.',
  '...llllllk',
  '...kkkkkkk',
  'hhhhhl....',
  'kkkkkk....',
];

const paintRebuilt: TilePainter = (grid, site) => {
  scorch(grid, site);
  stamp(grid, NEW_BOARDS, INKS, 2 + pick(site.seed, 1075, 3), 7);
};

// ---------------------------------------------------------------------------
// The theme
// ---------------------------------------------------------------------------

const TILES: TilePainters = {
  [TILE.EMPTY]: ground,
  [TILE.ROCK]: paintRock,
  [TILE.WATER]: paintFlood,
  [TILE.TREE]: paintCover,
  [TILE.ASH]: paintAsh,
  [TILE.SAPLING]: paintRebuilt,
  [TILE.HUT]: paintChapel,
  [TILE.PATH]: paintRunner,
  [TILE.MEADOW]: paintMeadow,
  [TILE.FLOWERS]: paintScatter,
  [TILE.TALL_GRASS]: paintTallWeeds,
  [TILE.OAK]: paintWreck,
};

const LIVE: AnimatedPalette = {
  waterBase: [WATER.body, '#193840'],
  waterRipple: ['#25494f', '#10272e'],
  treeFlicker: (a) => `rgba(190,150,90,${(a * 0.5).toFixed(2)})`,
};

/** The ruined great hall. */
export const CASTLE_LOOK_A: TileTheme = {
  tiles: TILES, tops: { [TILE.TALL_GRASS]: paintWeedsFront }, live: LIVE,
};
