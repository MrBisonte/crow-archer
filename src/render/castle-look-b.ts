/**
 * Castle look B: a great hall still in use.
 *
 * Somebody sweeps this floor. Dressed slabs with blue stone insets at their
 * corners, a clean red runner edged in gold, marble columns and carved lions,
 * basins with a kerb, and along the walls tapestries, shelves and wine. The
 * stone stays cold grey; gold, red and blue are spent on small things, so a
 * body crossing the floor is still the brightest mark on it.
 */

import { TILE, type TileId } from '../sim/tilemap';
import {
  bigArt, blockSeed, CAP_ROWS, cellHash, coursesOf, depthInside, dimmed, driftAt, flagAt, memberOf, N, onTopRim, paintPlane, rockRole,
  runnerMember, runnerWay, stamp, stampQuarter, touches, wallShadow, wallView, type Inks, type Laying, type RunnerWay,
} from './castle-parts';
import { pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import {
  cornerCell, CORNERS, FRONT_ROWS, hash01, openSides, pick, sideRect,
  type AnimatedPalette, type Side, type TilePainter, type TilePainters, type TileSite, type TileTheme,
} from './tile-kit';

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

/** The slabs: a pale and a dark grey laid in turn, each with a neighbour one step away. */
const SLAB = {
  pale: ['#383b45', '#353842', '#3a3d47'], dark: ['#2c2f38', '#2a2d36', '#2e313a'],
  paleLit: '#454954', darkLit: '#383b46', palePolish: '#3e414c', darkPolish: '#31343e',
  paleVein: '#30333c', darkVein: '#25272f', joint: '#1f2128',
  inset: '#1e2740', insetLit: '#33446c', insetMid: '#26324f',
} as const;

const MOSAIC = {
  joint: '#23242c', band: '#3f414b', bandLit: '#4a4c57', wine: '#452a32', wineLit: '#57343d', slate: '#33353f', slateLit: '#41444f',
  pale: '#5b5a63', gold: '#76603a',
} as const;

const BASIN = { body: '#1d4a70', kerb: '#666c79', kerbLit: '#878e9b', kerbShade: '#434853', wall: '#14304a', tile: '#2f6a94' } as const;

const RUNNER = { hem: '#2f0c10', gold: '#a87c34', goldLit: '#cfa652', deep: '#5a151b', field: '#7a1d24', weave: '#872830' } as const;

const STRAW = { bed: '#3a3425', back: '#524830', body: '#695b38', lit: '#857340', tip: '#a59054' } as const;

const CHAR = { base: '#1c1b1f', deep: '#121115', ash: '#2f2d30', pale: '#434043', ember: '#7a3416' } as const;

/** The letters every sprite of this look is drawn with. */
const INKS: Inks = {
  s: '#1d1f27',
  1: '#1b1d24', 2: '#333741', 3: '#4e5360', 4: '#6d7381', 5: '#9298a5', 6: '#bcc1ca',
  k: '#1a0f0a', d: '#3a2114', m: '#5c3620', l: '#7e4e2c', h: '#a46c3c',
  i: '#30343c', I: '#626975', J: '#a6adb8',
  o: '#76551f', O: '#b0843a', Q: '#e6c268',
  u: '#1c2a50', U: '#30498a', V: '#5b7cbc',
  r: '#54121a', R: '#8c2129', P: '#b8453f',
  w: '#8b887f', W: '#beb9ab', X: '#e2dccb',
  g: '#28492c', G: '#437342', H: '#66995a',
  f: '#c9581c', F: '#eea03a', Y: '#fbe08a',
};

const ink = (q: string): string => INKS[q]!;

// ---------------------------------------------------------------------------
// Ground
// ---------------------------------------------------------------------------

/** Art pixels between two joints. One and a half tiles, so the slabs never line up with the tile grid. */
const PITCH = 24;

/** How far the blue inset reaches from each crossing of the joints. */
const INSET = 4;

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** The blue lozenge on a crossing, by a cell's distance from it, or null outside it. */
function insetCell(dx: number, dy: number): string | null {
  const d = Math.abs(dx) + Math.abs(dy);
  if (d > INSET) return null;
  if (d === INSET) return SLAB.joint;
  if (d === INSET - 1 && dx + dy < 0) return SLAB.insetLit;
  return d < 2 ? SLAB.insetMid : SLAB.inset;
}

/** Which of the two stones a slab is cut from. */
type Tone = 'pale' | 'dark';

/** How much a floor shows: all its veins and specks, or only its slabs, under an object that should be looked at instead. */
type Detail = 'full' | 'quiet';

/** A vein through a slab: a line that wanders as it falls, on half the slabs that carry no carving. */
function onVein(id: number, x: number, y: number): boolean {
  if (hash01(id, 1100) > 0.5) return false;
  const lean = hash01(id, 1101) * 1.6 - 0.8, start = 4 + hash01(id, 1102) * 14;
  const jog = Math.floor(hash01(id * 13 + (y >> 2), 1103) * 3) - 1;
  return x === Math.floor(start + (y - 10) * lean) + jog;
}

/** The line cut a hand's breadth inside a slab's edge, its corners cut across. */
function onCarving(x: number, y: number): boolean {
  const side = PITCH - 2, dx = Math.min(x, side - x), dy = Math.min(y, side - y);
  if (dx < 4 || dy < 4) return false;
  return dx + dy < 11 ? dx + dy === 10 : dx === 4 || dy === 4;
}

/** One cell of a slab's face: lit upper and left edges, a vein, two broken streaks of polish. */
function slabCell(id: number, x: number, y: number, tone: Tone, detail: Detail): string {
  const pale = tone === 'pale';
  if ((y === 0 || x === 0) && hash01(id * 7 + ((x + y) >> 3), 1110) < 0.75) return pale ? SLAB.paleLit : SLAB.darkLit;
  if (detail === 'quiet') return SLAB[tone][pick(id, 1113, 3)]!;
  const speck = cellHash((x + id * 3) >> 2, y + id * 5, 1114);
  const cut = hash01(id, 1115) < 0.36 ? onCarving(x, y) : onVein(id, x, y) || speck < 0.012;
  if (cut) return pale ? SLAB.paleVein : SLAB.darkVein;
  const streak = mod(x + y - Math.floor(hash01(id, 1111) * 30), 30);
  if (speck > 0.99 || (streak < 3 && hash01(id * 5 + (y >> 2), 1112) < 0.25)) return pale ? SLAB.palePolish : SLAB.darkPolish;
  return SLAB[tone][pick(id, 1113, 3)]!;
}

/** One cell of the hall's floor, by its place on the map. */
function floorCell(wx: number, wy: number, detail: Detail): string {
  const x = mod(wx + 7, PITCH), y = mod(wy + 5, PITCH);
  const inset = insetCell(x > PITCH / 2 ? x - PITCH : x, y > PITCH / 2 ? y - PITCH : y);
  if (inset) return inset;
  if (x === 0 || y === 0) return SLAB.joint;
  const cx = Math.floor((wx + 7) / PITCH), cy = Math.floor((wy + 5) / PITCH);
  return slabCell(cx * 131 + cy * 977, x - 1, y - 1, (cx + cy) % 2 === 0 ? 'pale' : 'dark', detail);
}

const bareFloor = (grid: PixelGrid, site: TileSite, detail: Detail = 'full'): void =>
  paintPlane(grid, site, (wx, wy) => floorCell(wx, wy, detail));

/** Cells of floor a basin's kerb takes beside the water. */
const KERB = 2;

/** One cell of kerb: its flat top, a joint every ten cells, and the step down to the floor. */
const kerbCell = (depth: number, wx: number, wy: number): string =>
  depth === KERB || mod((wx >> 1) + (wy >> 1), 5) === 0 ? BASIN.kerbShade : BASIN.kerb;

/** The kerb of a basin where it runs over onto this tile, and the shadows that fall on it. */
function finish(grid: PixelGrid, site: TileSite): void {
  if (touches(site.at, TILE.WATER)) layKerb(grid, site);
  wallShadow(grid, site);
}

function layKerb(grid: PixelGrid, site: TileSite): void {
  const depth = depthInside(memberOf(site.at, (t) => t !== TILE.WATER), KERB + 1);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = depth[y]![x]!;
      if (d <= KERB) setPixel(grid, x, y, kerbCell(d, site.col * N + x, site.row * N + y));
    }
}

/** Open floor. Beside a basin it keeps its veins back, so the kerb is what shows there. */
function ground(grid: PixelGrid, site: TileSite): void {
  bareFloor(grid, site, touches(site.at, TILE.WATER) ? 'quiet' : 'full');
  finish(grid, site);
}

/** The same floor with its veins left out, under an object. */
function quietGround(grid: PixelGrid, site: TileSite): void {
  bareFloor(grid, site, 'quiet');
  finish(grid, site);
}

// ---------------------------------------------------------------------------
// The mosaic
// ---------------------------------------------------------------------------

/** Cells from one joint of the mosaic to the next. */
const SETT = 9;

/** One cell of the mosaic's field: wine and slate setts in turn, a gold star in the wine, a pale stud in the slate. */
function mosaicCell(wx: number, wy: number): string {
  const x = mod(wx, SETT), y = mod(wy, SETT);
  if (x === SETT - 1 || y === SETT - 1) return MOSAIC.joint;
  const cx = Math.floor(wx / SETT), cy = Math.floor(wy / SETT), wine = mod(cx + cy, 2) === 0;
  if (y === 0 || x === 0) return wine ? MOSAIC.wineLit : MOSAIC.slateLit;
  const d = Math.floor(Math.abs(x - 3.5)) + Math.floor(Math.abs(y - 3.5));
  if (cellHash(cx, cy, 1121) < 0.12) return wine ? MOSAIC.wine : MOSAIC.slate;
  if (wine) return d === 0 ? MOSAIC.gold : d === 1 ? MOSAIC.pale : MOSAIC.wine;
  return d === 0 ? MOSAIC.pale : MOSAIC.slate;
}

/** A patch of the mosaic by its depth from the edge: a dark joint, a pale stone band, a joint, the field. */
function inlayCell(depth: number, wx: number, wy: number): string | null {
  if (depth === 0) return null;
  if (depth === 1 || depth === 4) return MOSAIC.joint;
  if (depth < 4) return cellHash(wx >> 2, wy >> 2, 1122) < 0.2 ? MOSAIC.bandLit : MOSAIC.band;
  return mosaicCell(wx, wy);
}

const inlaid = (t: TileId): boolean => t === TILE.MEADOW;

/** Mosaic let into the floor, its band following every corner of the patch. */
const paintMosaic: TilePainter = (grid, site) => {
  bareFloor(grid, site, 'quiet');
  const depth = depthInside(memberOf(site.at, inlaid), 5, 5);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = inlayCell(depth[y]![x]!, site.col * N + x, site.row * N + y);
      if (c) setPixel(grid, x, y, c);
    }
  finish(grid, site);
};

// ---------------------------------------------------------------------------
// Scatter
// ---------------------------------------------------------------------------

/** What a feast leaves on the floor. Each entry is a small drawing. */
const LITTER: readonly (readonly string[])[] = [
  ['...Y....', '...F..Y.', '...X..F.', '.Y.X..X.', '.F.X..X.', '.X.X..X.', '.X.X..X.', 'wwwwwwww'],
  ['.UVVVVu.', '.UXXXWu.', 'UVXWXWu.', 'UVWXWWuk', 'UUUUUUuk', '.kkkkkks'],
  ['QXXO....', 'QOOo....', '.Qo.....', '.Oo.....', 'QOOos...', '.sss.Qo.', '..Qo.os.', '..os....'],
  ['..P...R.', '.RP..RP.', '..r.....', '.....PR.', '...R..r.', '.RP.....', '..r.....'],
  ['......J.', '.....JI.', '....JI..', 'Q..JI...', '.QJI....', '.oQss...', 'O..Os...'],
  ['oXXXXXXo', 'oWWWWWWo', '.wXXXWws', '.wwwwXws', '.wXXWWws', '.wwwRRws', 'oWWWPRWo', '.sssssss'],
  ['..JII...', '.JIIIi..', '.IIIIi..', '.kkkIi..', '.IIIIiRr', '.IIIii..', '..ssss..'],
];

/** Litter is walked over, so it is painted a quarter darker than the same things standing up. */
const LITTER_INKS = dimmed(INKS, 0.74);

/** How many finds there are. */
export const LITTER_COUNT = LITTER.length;

/** Which find lies on a tile, evenly spread. */
export const litterOf = (seed: number): number => pick(seed, 1130, LITTER_COUNT);

/** Candles, a book, a goblet and coins, petals, a dropped sword, a scroll, a helmet. */
const paintScatter: TilePainter = (grid, site) => {
  quietGround(grid, site);
  const { seed } = site;
  stamp(grid, LITTER[litterOf(seed)]!, LITTER_INKS, 1 + pick(seed, 1131, 7), 1 + pick(seed, 1132, 7));
};

// ---------------------------------------------------------------------------
// Rushes
// ---------------------------------------------------------------------------

/** One row of rushes across a tile, `base` its lowest cell: stalks two apart, each head nodding to one side. */
function rushRow(grid: PixelGrid, seed: number, base: number): void {
  for (let i = 0; i < 7; i++) {
    const roll = pick(seed, 1160 + base * 8 + i, 12), h = 4 + (roll % 4), x = 1 + i * 2 + (roll > 7 ? 1 : 0);
    pixelRect(grid, x, base - h + 1, 1, h, i % 3 === 1 ? STRAW.body : i % 3 === 0 ? STRAW.lit : STRAW.back);
    setPixel(grid, x + (roll % 5 < 2 ? -1 : 1), base - h, i % 3 === 2 ? STRAW.lit : STRAW.tip);
  }
}

/** Rushes standing knee high in their litter, golden and dry, parted by whoever walks through. */
const paintRushes: TilePainter = (grid, site) => {
  bareFloor(grid, site, 'quiet');
  const depth = depthInside(memberOf(site.at, (t) => t === TILE.TALL_GRASS), 2, 5);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if (depth[y]![x]! > 1) setPixel(grid, x, y, STRAW.bed);
  rushRow(grid, site.seed, 8);
  rushRow(grid, site.seed, 14);
  finish(grid, site);
};

/** The stalks in front of a walker's feet. */
const paintRushesFront: TilePainter = (grid, { seed }) => {
  for (let i = 0; i < 3; i++) {
    const x = 1 + i * 5 + pick(seed, 1170 + i, 5), h = 2 + pick(seed, 1173 + i, FRONT_ROWS - 1);
    pixelRect(grid, x, N - h, 1, h, STRAW.lit);
    setPixel(grid, x, N - h, STRAW.tip);
    if (h > 3) setPixel(grid, x + 1, N - h + 2, STRAW.body);
  }
};

// ---------------------------------------------------------------------------
// The runner
// ---------------------------------------------------------------------------

/** Cells between two lozenges along the runner. */
const REPEAT = 12;

/** The gold figure along the middle of the runner, or null where the field shows. */
function figureCell(way: RunnerWay, x: number, y: number, wx: number, wy: number): string | null {
  const across = way === 'across' ? y - 7.5 : x - 7.5, along = way === 'across' ? wx : wy;
  const u = way === 'turn' ? y - 7.5 : mod(along, REPEAT) - REPEAT / 2;
  const d = Math.floor(Math.abs(across)) + Math.floor(Math.abs(u));
  if (d === 3) return RUNNER.gold;
  if (d < 1) return RUNNER.goldLit;
  return null;
}

/** A cell of carpet by its depth from the floor beside it: floor, hem, two gold lines round a red one, field. */
function carpetCell(depth: number, wx: number, wy: number): string | null {
  if (depth <= 1) return null;
  if (depth === 2) return RUNNER.hem;
  if (depth === 3) return mod(wx + wy, 8) === 0 ? RUNNER.goldLit : RUNNER.gold;
  if (depth === 4) return RUNNER.deep;
  return cellHash(wx, wy >> 1, 1180) < 0.07 ? RUNNER.weave : RUNNER.field;
}

/** A red runner edged in gold, a lozenge every twelve cells, its corners turned properly. */
const paintRunner: TilePainter = (grid, site) => {
  bareFloor(grid, site);
  const member = runnerMember(site.at), way = runnerWay(member), depth = depthInside(member, 5);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const wx = site.col * N + x, wy = site.row * N + y, d = depth[y]![x]!;
      const c = (d === 5 && figureCell(way, x, y, wx, wy)) || carpetCell(d, wx, wy);
      if (c) setPixel(grid, x, y, c);
    }
  finish(grid, site);
};

// ---------------------------------------------------------------------------
// Water
// ---------------------------------------------------------------------------

/** One side of a basin: the kerb's inner edge, then a course of glazed tile at the waterline. */
function basinSide(grid: PixelGrid, side: Side): void {
  const far = side === 'top' || side === 'left';
  sideRect(grid, side, 0, N, 0, 1, far ? BASIN.kerb : BASIN.kerbLit);
  sideRect(grid, side, 0, N, 1, 1, far ? BASIN.wall : BASIN.kerbShade);
  if (far) for (let i = 1; i < N; i += 4) sideRect(grid, side, i, 2, 1, 1, BASIN.tile);
}

/** A basin of clear water in a stone kerb. */
const paintBasin: TilePainter = (grid, { at }) => {
  pixelRect(grid, 0, 0, N, N, BASIN.body);
  const land = openSides(at, TILE.WATER);
  for (const side of land) basinSide(grid, side);
  for (const k of CORNERS) {
    if (!land.has(k.v) || !land.has(k.h)) continue;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) setPixel(grid, ...cornerCell(k, i, j), BASIN.kerb);
  }
};

// ---------------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------------

const WALL = {
  cap: ['#7b818f', '#767c8a', '#7f8592'], capLit: '#a6acb8', capGroove: '#565c69', capJoint: '#4c515d',
  stone: ['#565b68', '#505562', '#5b606d'], stoneLit: '#6d7380', mortar: '#343842', lip: '#20232a', plinth: '#474c58', foot: '#272a32',
} as const;

/** The coping: even slabs, one course to each half tile. */
const COPING: Laying = { ...coursesOf([8]), width: 15, jitter: 1, salt: 1188 };

/** One cell of a wall's top: dressed coping with a groove inside its open edges. */
function capCell(depth: number, wx: number, wy: number): string {
  if (depth === 2) return WALL.capGroove;
  const f = flagAt(wx, wy, COPING);
  if (f.x === f.w - 1 || f.y === f.h - 1) return WALL.capJoint;
  if (f.y === 0 && depth > 2) return WALL.capLit;
  return WALL.cap[pick(f.id, 1189, 3)]!;
}

/** One cell of a wall's front, `y` rows below its lip: two courses of large ashlar on a plinth. */
function ashlarCell(wx: number, y: number): string {
  if (y > 8) return WALL.foot;
  if (y > 7) return WALL.plinth;
  const course = y < 4 ? 0 : 1, inRow = y < 4 ? y - 1 : y - 4;
  const x = mod(wx + course * 6, 12);
  if (x === 11 || (course === 0 && inRow === 2) || (course === 1 && inRow === 3)) return WALL.mortar;
  if (inRow === 0) return WALL.stoneLit;
  return WALL.stone[pick(Math.floor((wx + course * 6) / 12) * 17 + course, 1191, 3)]!;
}

/** What hangs on a wall's front, drawn from its lip down. */
const HANGINGS: readonly (readonly string[])[] = [
  ['OOOOOOOOOO', '.PRRRRRRr.', '.PRRQQRRr.', '.PRQQQQRr.', '.PRRQQRRr.', '.PRRQQRRr.', '.OOOOOOOo.', '.O.O.O.O..'],
  ['OOOOOOOOOO', '.VUUUUUUu.', '.VUUWWUUu.', '.VUWWWWUu.', '.VUUWWUUu.', '.VUUWWUUu.', '.OOOOOOOo.', '.O.O.O.O..'],
  ['....FY....', '...fYYF...', '....FF....', '...OIIo...', '....Ii....', '....Ii....', '.....i....'],
  ['...5666...', '..511114..', '..5VURP4..', '..5VURP4..', '..5QOVU4..', '..5QOVU4..', '..444444..'],
  ['.J......J.', '..JJ..JJ..', '..VVQOUu..', '..VVQOUu..', '..QQQOOo..', '..VVQOUu..', '.J.VQO..J.', 'O...QO...O'],
];

/** Which hanging a front has, or -1 for bare stone: two fronts in five are bare. */
export const hangingOf = (seed: number): number => (pick(seed, 1192, 5) < 2 ? -1 : pick(seed, 1193, HANGINGS.length));

/** Lights and shades the open edges of a wall's top. */
function capEdges(grid: PixelGrid, sides: ReadonlySet<Side>, rows: number): void {
  if (sides.has('right')) pixelRect(grid, N - 1, 0, 1, rows, WALL.capJoint);
  if (sides.has('left')) pixelRect(grid, 0, 0, 1, rows, WALL.capLit);
  if (sides.has('top')) pixelRect(grid, 0, 0, N, 1, WALL.capLit);
}

/** A wall: its coping, and its dressed front where floor lies below. */
function paintWall(grid: PixelGrid, site: TileSite): void {
  const sides = openSides(site.at, TILE.ROCK), view = wallView(site.at);
  const depth = depthInside(memberOf(site.at, (t) => t === TILE.ROCK), 3);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) setPixel(grid, x, y, capCell(depth[y]![x]!, site.col * N + x, site.row * N + y));
  if (view === 'top') { capEdges(grid, sides, N); return; }
  for (let y = CAP_ROWS; y < N; y++)
    for (let x = 0; x < N; x++) setPixel(grid, x, y, y === CAP_ROWS ? WALL.lip : ashlarCell(site.col * N + x, y - CAP_ROWS));
  capEdges(grid, sides, CAP_ROWS);
  pixelRect(grid, 0, CAP_ROWS - 1, N, 1, WALL.capLit);
  if (sides.has('left')) pixelRect(grid, 0, CAP_ROWS + 1, 1, 8, WALL.stoneLit);
  if (sides.has('right')) pixelRect(grid, N - 1, CAP_ROWS + 1, 1, 8, WALL.mortar);
  const art = HANGINGS[hangingOf(site.seed)];
  if (art) stamp(grid, art, INKS, 3, CAP_ROWS + 1);
}

// ---------------------------------------------------------------------------
// Lone stones
// ---------------------------------------------------------------------------

/** What stands alone on the hall's floor. */
export const MONUMENTS = ['column', 'knight', 'lion', 'brazier', 'planter'] as const;

/** One of MONUMENTS. */
export type Monument = (typeof MONUMENTS)[number];

/** Which monument a lone rock is: a third are columns, which hold the roof up. */
export function monumentOf(seed: number): Monument {
  const v = hash01(seed, 1200);
  return v < 0.34 ? 'column' : v < 0.52 ? 'knight' : v < 0.7 ? 'lion' : v < 0.86 ? 'brazier' : 'planter';
}

const MONUMENT_ART: Record<Monument, readonly string[]> = {
  column: [
    '.66666666665543.',
    '.55555555554321.',
    '..OQQQOOOOOooo..',
    '..653653542431..',
    '..653653542431..',
    '..653653542431..',
    '..653653542431..',
    '..653653542431..',
    '..653653542431..',
    '..653653542431..',
    '..653653542431..',
    '..653653542431s.',
    '..344333322221ss',
    '.66666666655431s',
    '.44444444433321s',
    '..ssssssssssssss',
  ],
  knight: [
    '......566...J...',
    '......511...J...',
    '......566...J...',
    '....55666443J...',
    '...566666544J...',
    '..UUUQQU544QQQ..',
    '..UUUQQU544.o...',
    '..QQQQQQ544.o...',
    '..UUUQQU443.....',
    '...UUQQ5443.....',
    '....UQQ5443ss...',
    '....5555443ss...',
    '..QQQQOOOOooo...',
    '.66666666554431s',
    '.44444444433321s',
    '..ssssssssssssss',
  ],
  lion: [
    '................',
    '....5555........',
    '...566654.......',
    '..5166554.......',
    '..66665543......',
    '..1556655443....',
    '....56665544....',
    '....566665544...',
    '....566666554...',
    '....5655666544..',
    '....5655666544..',
    '...56655666544s.',
    '..QQQQOOOOOooo..',
    '.66666666554431s',
    '.44444444433321s',
    '..ssssssssssssss',
  ],
  brazier: [
    '.......F........',
    '......FF..f.....',
    '....f.FYF.f.....',
    '....fFYYFFf.....',
    '....fFYYFFf.....',
    '..JJJFFFFFIIIi..',
    '..IIIIIIIIiiii..',
    '...OQQOOOOooo...',
    '....IIIIIiii....',
    '......JIi.......',
    '......JIi.......',
    '......JIi.......',
    '.....JIIiis.....',
    '...JJIsssiiss...',
    '...IIsssssiiss..',
    '.....ssssssss...',
  ],
  planter: [
    '.....GGG........',
    '...GHHHGGg......',
    '..GHHHGGGGgg....',
    '..GHHGGGgGGg....',
    '.GHHGGGGGGGgg...',
    '.GGGgGGGGGGgg...',
    '..GGGGGgGGgg....',
    '...gggggggg.....',
    '.666666666554...',
    '.555555554432...',
    '..32222222211...',
    '..6666OQ55431s..',
    '..6666OQ55431ss.',
    '..45555554321ss.',
    '..45555554321ss.',
    '...ssssssssssss.',
  ],
};

/** A rock: dressed wall where it joins others or the rim, a monument where it stands alone. */
const paintRock: TilePainter = (grid, site) => {
  if (rockRole(site.at) === 'wall') { paintWall(grid, site); return; }
  quietGround(grid, site);
  stamp(grid, MONUMENT_ART[monumentOf(site.seed)], INKS);
};

// ---------------------------------------------------------------------------
// Cover that burns
// ---------------------------------------------------------------------------

/** What furniture and stores stand about the hall. */
export const FURNITURE = ['cask', 'chest', 'shelf', 'sideboard', 'armsRack', 'bales'] as const;

/** One of FURNITURE. */
export type Furniture = (typeof FURNITURE)[number];

/** Which piece a cover tile is, evenly spread. */
export const furnitureOf = (seed: number): Furniture => FURNITURE[pick(seed, 1210, FURNITURE.length)]!;

const FURNITURE_ART: Record<Furniture, readonly string[]> = {
  cask: [
    '....hhhhhhhh....',
    '..hhIIIIIIIIdd..',
    '.hhIllmllmllIdd.',
    '.hIlllmllmlllIdk',
    'hhIlllmllmlllIdk',
    'hIllllmllmllmmIk',
    'hIllllmllmllmmIk',
    'hIhhhhhhhhhhhmIk',
    'hIllllmOQmllmmIk',
    'hIllllmoOmllmmIk',
    'hhIlllmoomllmIdk',
    '.hIlllmllmllmIdk',
    '.mdImmmllmmmIdks',
    '.lmkIIIIIIIIkmks',
    '.kkkkkkkkkkkkkks',
    '..ssssssssssssss',
  ],
  chest: [
    '................',
    '................',
    '..hhhhhhhhhhhhd.',
    '.hllJlllllJllldk',
    '.llmImmmmmImmmdk',
    '.llmImmmmmImmmdk',
    '.mmmimmmmmimmddk',
    '.QOOOOOQQOOOOook',
    '.kkkkkQooQkkkkkk',
    '.lmmImoooomImmdk',
    '.lmmImmoommImmdk',
    '.lmmImmmmmmImmdk',
    '.OOOOOOOOOOOOook',
    '.kkkkkkkkkkkkkks',
    '..ssssssssssssss',
    '................',
  ],
  shelf: [
    'hhhhhhhhhhhhhhhk',
    'llllllllllllllmk',
    'lkkkkkkkkkkkkkmk',
    'lRUUkOGRRUkWRUmk',
    'lRUUwOGRRUkWRUmk',
    'lrUUwOgRRUkWrUmk',
    'hhhhhhhhhhhhhhhk',
    'lkkkkkkkkkkkkkmk',
    'lUGRRwUOkkRRGVmk',
    'lUGRRwUOkQRRGVmk',
    'lUgRRwUOQORRgVmk',
    'hhhhhhhhhhhhhhhk',
    'lmmmmmOmmOmmmmdk',
    'lmmmmmmmmmmmmmdk',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
  sideboard: [
    '....Y..Y..Y.....',
    '....X..X..X.....',
    '....X..X..X.....',
    '....OOOQOOo.....',
    '.XXXXXXOXXXXXXw.',
    '.XGRPXoOoXJJIXw.',
    '.XRPRXXXXXIIXXw.',
    '.OOOOOOOOOOOOOo.',
    '.RPRRRRPRRRRRrr.',
    '.RPRRRRPRRRRRrr.',
    '.RPRRQQQQRRRRrr.',
    '.RPRRRQQRRRRRrr.',
    '.RPRRRRPRRRRRrr.',
    '.OOOOOOOOOOOOOo.',
    '.ksssssssssssks.',
    '..ssssssssssss..',
  ],
  armsRack: [
    '..J....J....J...',
    '.JJI..JJI..JJI..',
    '.JJI..JJI..JJI..',
    '..l....l....l...',
    'hhhhhhhhhhhhhhhk',
    'lkVVVVUUkkJkkJmk',
    'lkVUQQUukkJkkJmk',
    'lkVQQQQukkJkkJmk',
    'lkVUQQUukkJkkJmk',
    'lkUUQQuukQQQkOmk',
    'hhhUQQuhhhhhhhhk',
    'llllUullllllllmk',
    'lk............mk',
    'lk............mk',
    'kksssssssssssskk',
    '..ssssssssssssss',
  ],
  bales: [
    '...PPPPPPPPPR...',
    '..PRRROORRRRrr..',
    '..RRRROoRRRRrr..',
    '..rRRROoRRRrrr..',
    '..kkkkkkkkkkkk..',
    '.VVVVVVVVVVVVUu.',
    '.VUUUOOUUUUOOUu.',
    '.UUUUOoUUUUOouu.',
    '.uUUUOoUUUUOouu.',
    '.kkkkkkkkkkkkkk.',
    'XXXXXXXXXXXXXXXw',
    'XWWWOOWWWWWOOWWw',
    'WWWWOoWWWWWOowww',
    'wWWWOoWWWWWOowwk',
    'kkkkkkkkkkkkkkkk',
    '.sssssssssssssss',
  ],
};

/** Joinery built into the north wall, as high as the wall beside it. */
const FITTINGS: readonly (readonly string[])[] = [
  [
    'hhhhhhhhhhhhhhhh',
    'llllllllllllllll',
    'dddddddddddddddd',
    'mkRUUkOGRRUkWRkm',
    'mkRUUwOGRRUkWRkm',
    'mkrUUwOgRRUkWrkm',
    'hhhhhhhhhhhhhhhh',
    'mkGRRwUOkkRRGVkm',
    'mkGRRwUOkQRRGVkm',
    'mkgRRwUOQORRgVkm',
    'hhhhhhhhhhhhhhhh',
    'mkUVkRRWGOUURRkm',
    'mkUVkRRWGOUURRkm',
    'hhhhhhhhhhhhhhhh',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
  [
    'hhhhhhhhhhhhhhhh',
    'llllllllllllllll',
    'dddddddddddddddd',
    'mhhhhhhkhhhhhhkm',
    'mhllllmkhllllmkm',
    'mhlddlmkhlddlmkm',
    'mhlddlmkhlddlmkm',
    'mhlddlmkhlddlmkm',
    'mhllllOkOllllmkm',
    'mhlddlmkhlddlmkm',
    'mhlddlmkhlddlmkm',
    'mhllllmkhllllmkm',
    'mmmmmmmkmmmmmmkm',
    'dddddddddddddddd',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
  [
    'hhhhhhhhhhhhhhhh',
    'llllllllllllllll',
    'dddddddddddddddd',
    'mkkkkkkmkkkkkkkm',
    'mkgGkgGmkrRkrRkm',
    'mkggkggmkrrkrrkm',
    'mhhhhhhhhhhhhhhm',
    'mkkkkkkmkkkkkkkm',
    'mkrRkrRmkgGkgGkm',
    'mkrrkrrmkggkggkm',
    'mhhhhhhhhhhhhhhm',
    'mkgGkgGmkgGkrRkm',
    'mkggkggmkggkrrkm',
    'hhhhhhhhhhhhhhhh',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
  [
    'hhhhhhhhhhhhhhhh',
    'OOOOOOOOOOOOOOOO',
    'dddddddddddddddd',
    'PRRrPRRrPRRrPRRr',
    'PRRrPRRrPRRrPRRr',
    'PRRrPRRrPRRrPRRr',
    'PRRrPRRrPRRrPRRr',
    'QOOoQOOoQOOoQOOo',
    'PRRrPRRrPRRrPRRr',
    'PRRrPRRrPRRrPRRr',
    'PRRrPRRrPRRrPRRr',
    'PRRrPRRrPRRrPRRr',
    'QOOoQOOoQOOoQOOo',
    'kkkkkkkkkkkkkkkk',
    'kkkkkkkkkkkkkkkk',
    'ssssssssssssssss',
  ],
];

/** Cover: a piece of furniture on the floor, or joinery in the line of the north wall. */
const paintCover: TilePainter = (grid, site) => {
  quietGround(grid, site);
  const art = onTopRim(site.at) ? FITTINGS[pick(site.seed, 1211, FITTINGS.length)]! : FURNITURE_ART[furnitureOf(site.seed)];
  stamp(grid, art, INKS);
};

// ---------------------------------------------------------------------------
// The 2x2 objects
// ---------------------------------------------------------------------------

/** A plate, lit on its upper left, with food on it. */
function plate(g: PixelGrid, x: number, y: number, food: string): void {
  pixelEllipse(g, x + 2, y + 1.5, 2.5, 1.6, ink('I'));
  pixelRect(g, x + 1, y, 2, 1, ink('J'));
  pixelRect(g, x + 1, y + 1, 2, 1, ink(food));
}

/** A three-armed candlestick, its flames in the look's own yellow. */
function candelabra(g: PixelGrid, x: number, y: number): void {
  pixelRect(g, x - 3, y, 7, 1, ink('O'));
  pixelRect(g, x, y, 1, 4, ink('Q'));
  pixelRect(g, x - 1, y + 4, 3, 1, ink('o'));
  for (const dx of [-3, 0, 3]) {
    pixelRect(g, x + dx, y - 2, 1, 2, ink('X'));
    setPixel(g, x + dx, y - 3, ink('F'));
  }
}

/** The high table, laid for a feast: white cloth, a red runner, a roast, benches before it. */
const banquet = bigArt((g) => {
  pixelEllipse(g, 17, 27, 15, 4.5, ink('s'));
  pixelRect(g, 1, 5, 30, 14, ink('W'));
  pixelRect(g, 1, 5, 30, 1, ink('X'));
  pixelRect(g, 1, 5, 1, 14, ink('X'));
  pixelRect(g, 1, 10, 30, 4, ink('R'));
  pixelRect(g, 1, 10, 30, 1, ink('O'));
  pixelRect(g, 1, 14, 30, 1, ink('O'));
  pixelRect(g, 1, 19, 30, 6, ink('w'));
  for (let x = 3; x < 31; x += 6) pixelRect(g, x, 19, 3, 6, ink('W'));
  pixelRect(g, 1, 18, 30, 1, ink('X'));
  pixelRect(g, 1, 24, 30, 1, ink('O'));
  pixelRect(g, 2, 25, 28, 1, ink('k'));
  for (const [x, y, food] of [[13, 6, 'G'], [3, 15, 'P'], [14, 15, 'l'], [24, 15, 'h']] as const) plate(g, x, y, food);
  pixelEllipse(g, 16.5, 11.5, 5, 2.6, ink('J'));
  pixelEllipse(g, 16.5, 10.6, 3.6, 2.3, ink('l'));
  pixelRect(g, 14, 9, 3, 1, ink('h'));
  candelabra(g, 6, 5);
  candelabra(g, 25, 5);
  for (const x of [10, 21]) pixelRect(g, x, 15, 1, 3, ink('O'));
  for (const x of [3, 18]) {
    pixelRect(g, x, 27, 11, 1, ink('h'));
    pixelRect(g, x, 28, 11, 1, ink('m'));
    pixelRect(g, x + 1, 29, 1, 2, ink('d'));
    pixelRect(g, x + 9, 29, 1, 2, ink('d'));
  }
});

/** The war table: a round top on a drum, a map of the realm across it, the armies set out in lead. */
const warTable = bigArt((g) => {
  pixelEllipse(g, 17.5, 26, 14, 5.5, ink('s'));
  pixelRect(g, 10, 20, 12, 9, ink('m'));
  pixelRect(g, 10, 20, 2, 9, ink('l'));
  pixelRect(g, 19, 20, 3, 9, ink('d'));
  pixelRect(g, 8, 28, 16, 2, ink('d'));
  pixelRect(g, 8, 28, 16, 1, ink('l'));
  pixelEllipse(g, 16, 15, 15, 10, ink('k'));
  pixelEllipse(g, 16, 13.6, 15, 10, ink('m'));
  pixelEllipse(g, 16, 13, 15, 10, ink('h'));
  pixelEllipse(g, 16.3, 13.4, 14, 9.2, ink('l'));
  for (const y of [7, 19]) pixelRect(g, 9, y, 15, 1, ink('m'));
  pixelRect(g, 7, 8, 18, 10, ink('W'));
  pixelRect(g, 7, 8, 18, 1, ink('X'));
  pixelRect(g, 7, 17, 18, 1, ink('w'));
  for (const [x, y, w, h, q] of [[9, 10, 4, 3, 'G'], [15, 13, 6, 3, 'G'], [17, 9, 6, 2, 'V'], [16, 11, 2, 2, 'V'], [9, 14, 3, 2, 'h']] as const)
    pixelRect(g, x, y, w, h, ink(q));
  for (const [x, y, q] of [[10, 9, 'R'], [13, 12, 'R'], [20, 12, 'U'], [22, 14, 'U'], [14, 15, 'R']] as const) {
    pixelRect(g, x, y, 1, 2, ink(q));
    pixelRect(g, x, y + 2, 2, 1, ink('k'));
  }
  pixelRect(g, 4, 11, 1, 3, ink('X'));
  setPixel(g, 4, 10, ink('F'));
  pixelRect(g, 26, 14, 3, 1, ink('J'));
  pixelRect(g, 25, 15, 1, 1, ink('O'));
});

/** The tables a 2x2 tile can be. */
const TABLES = [banquet, warTable] as const;

/** Which table stands on a block, the same number on all four tiles. */
export const tableOf = (site: TileSite): number => pick(blockSeed(site, TILE.OAK), 1220, TABLES.length);

const paintTable: TilePainter = (grid, site) => {
  quietGround(grid, site);
  stampQuarter(grid, TABLES[tableOf(site)]!(), site.at, TILE.OAK);
};

/** The chapel's roof: courses of blue slate narrowing to a gilded ridge, a cross on top. */
function chapelRoof(g: PixelGrid): void {
  for (let y = 5; y < 14; y++) {
    const half = 7 + Math.round((y - 4) * 0.95);
    pixelRect(g, 16 - half, y, half * 2, 1, y % 3 === 2 ? ink('u') : ink('U'));
    pixelRect(g, 16 - half, y, 2, 1, ink('V'));
    pixelRect(g, 14 + half, y, 2, 1, ink('u'));
    if (y % 3 === 0) for (let x = 18 - half + (y % 2) * 2; x < 12 + half; x += 4) pixelRect(g, x, y, 2, 1, ink('V'));
  }
  pixelRect(g, 9, 4, 14, 1, ink('Q'));
  pixelRect(g, 9, 5, 14, 1, ink('o'));
  pixelRect(g, 0, 13, 32, 1, ink('Q'));
  pixelRect(g, 0, 14, 32, 1, ink('1'));
  pixelRect(g, 15, 0, 2, 5, ink('Q'));
  pixelRect(g, 13, 1, 6, 2, ink('O'));
  pixelRect(g, 13, 1, 6, 1, ink('Q'));
}

/** The chapel's front: pale ashlar between buttresses, a glass on either side of gilded doors. */
function chapelFront(g: PixelGrid): void {
  pixelRect(g, 1, 15, 30, 14, ink('4'));
  for (const y of [18, 22, 26]) pixelRect(g, 1, y, 30, 1, ink('3'));
  for (const x of [1, 28]) {
    pixelRect(g, x, 15, 3, 14, ink('5'));
    pixelRect(g, x, 15, 1, 14, ink('6'));
    pixelRect(g, x + 2, 15, 1, 14, ink('3'));
  }
  for (const x of [6, 23]) {
    pixelRect(g, x - 1, 17, 5, 8, ink('6'));
    pixelRect(g, x, 17, 3, 7, ink('1'));
    pixelRect(g, x, 18, 1, 5, ink('V'));
    pixelRect(g, x + 1, 17, 1, 3, ink('P'));
    pixelRect(g, x + 1, 20, 1, 3, ink('Q'));
    pixelRect(g, x + 2, 18, 1, 5, ink('U'));
  }
  pixelEllipse(g, 16, 20, 5.5, 5, ink('6'));
  pixelRect(g, 11, 20, 11, 9, ink('6'));
  pixelEllipse(g, 16, 20.5, 4.3, 4, ink('m'));
  pixelRect(g, 12, 20, 8, 9, ink('m'));
  pixelRect(g, 12, 20, 1, 9, ink('l'));
  pixelRect(g, 16, 17, 1, 12, ink('k'));
  for (const y of [21, 26]) pixelRect(g, 12, y, 8, 1, ink('O'));
  setPixel(g, 15, 24, ink('Q'));
  setPixel(g, 17, 24, ink('Q'));
}

/** The chapel, kept up: blue roof, coloured glass, gilded doors, two steps. */
const chapel = bigArt((g) => {
  pixelRect(g, 2, 29, 30, 3, ink('s'));
  chapelRoof(g);
  chapelFront(g);
  pixelRect(g, 9, 29, 14, 1, ink('6'));
  pixelRect(g, 8, 30, 16, 1, ink('4'));
});

const paintChapel: TilePainter = (grid, site) => {
  quietGround(grid, site);
  stampQuarter(grid, chapel(), site.at, TILE.HUT);
};

// ---------------------------------------------------------------------------
// Burnt ground
// ---------------------------------------------------------------------------

const burnt = (t: TileId): boolean => t === TILE.ASH || t === TILE.SAPLING;

/** One cell of scorched floor: the slabs' joints still show through the soot. */
function charCell(wx: number, wy: number): string {
  if (mod(wx + 7, PITCH) === 0 || mod(wy + 5, PITCH) === 0) return CHAR.deep;
  const v = cellHash(wx >> 1, wy, 1230);
  return v < 0.02 ? CHAR.pale : v < 0.06 ? CHAR.ash : v > 0.97 ? CHAR.deep : CHAR.base;
}

/** Soot over the floor, thinner toward its edge. */
function scorch(grid: PixelGrid, site: TileSite): void {
  bareFloor(grid, site, 'quiet');
  const depth = depthInside(memberOf(site.at, burnt), 5, 6);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const wx = site.col * N + x, wy = site.row * N + y;
      if (depth[y]![x]! > driftAt(wx, wy, 4, 1231) * 5) setPixel(grid, x, y, charCell(wx, wy));
    }
}

/** What fire leaves of fine things: a charred chair back, an ash heap, a curl of burnt cloth, a hoop. */
const CINDERS: readonly (readonly string[])[] = [
  ['z....z..', 'xzzzzx..', 'x.z..x..', 'xzzzzx.e', 'x....x..'],
  ['..aAa...', '.aAAaax.', 'aaaaaaxx', '.xexxx..'],
  ['.oz.....', '.zzz..e.', '..xzzz..', '....xxo.'],
  ['..iii...', '.i..xi..', 'i..e..i.', '.i...i..', '..iii...'],
];

const CINDER_INKS: Inks = { z: '#40332d', x: '#0d0c0d', e: CHAR.ember, a: CHAR.ash, A: CHAR.pale, i: '#3a3d45', o: '#5a4422' };

const paintAsh: TilePainter = (grid, site) => {
  scorch(grid, site);
  const { seed } = site;
  stamp(grid, CINDERS[pick(seed, 1232, CINDERS.length)]!, CINDER_INKS, 2 + pick(seed, 1233, 6), 3 + pick(seed, 1234, 8));
  finish(grid, site);
};

/** Cover coming back: a low trestle of fresh wood with a bolt of cloth on it. */
const NEW_TRESTLE: readonly string[] = [
  '..VVu.XXw.',
  '.hhhhhhhhk',
  '.llllllllk',
  '..l.....l.',
  '.hlk...hlk',
];

const paintRefit: TilePainter = (grid, site) => {
  scorch(grid, site);
  stamp(grid, NEW_TRESTLE, INKS, 2 + pick(site.seed, 1235, 3), 9);
  finish(grid, site);
};

// ---------------------------------------------------------------------------
// The theme
// ---------------------------------------------------------------------------

const TILES: TilePainters = {
  [TILE.EMPTY]: ground,
  [TILE.ROCK]: paintRock,
  [TILE.WATER]: paintBasin,
  [TILE.TREE]: paintCover,
  [TILE.ASH]: paintAsh,
  [TILE.SAPLING]: paintRefit,
  [TILE.HUT]: paintChapel,
  [TILE.PATH]: paintRunner,
  [TILE.MEADOW]: paintMosaic,
  [TILE.FLOWERS]: paintScatter,
  [TILE.TALL_GRASS]: paintRushes,
  [TILE.OAK]: paintTable,
};

const LIVE: AnimatedPalette = {
  waterBase: [BASIN.body, '#22547e'],
  waterRipple: ['#3a789f', '#163c5e'],
  treeFlicker: (a) => `rgba(240,190,100,${(a * 0.6).toFixed(2)})`,
};

/** The great hall in use. */
export const CASTLE_LOOK_B: TileTheme = {
  tiles: TILES, tops: { [TILE.TALL_GRASS]: paintRushesFront }, live: LIVE,
};
