/**
 * What both looks of the cavern are built from: patterns in map space, the
 * outline of a rock mass, soft-edged patches, the line a path follows, and
 * small sprites written as text.
 *
 * Nothing here holds a colour. A look owns its palette; this file owns shape.
 *
 * Patterns are sampled in map pixels (column * 16 + x), not tile pixels. A ledge
 * or a crack therefore runs across as many tiles as it likes, and the 16x16 grid
 * the map is stored in does not show.
 */

import { TILE, type TileId } from '../sim/tilemap';
import { setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import { hash01, quarterOf, TILE_GRID, type TileAt, type TilePainters, type TileSite } from './tile-kit';

/** Art pixels per tile side. */
export const N = TILE_GRID;

// ---------------------------------------------------------------------------
// Patterns in map space
// ---------------------------------------------------------------------------

/** A stable number in [0, 1) for one point of a lattice. */
export const latticeHash = (ix: number, iy: number, salt: number): number =>
  hash01(Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663), salt);

/** Eases a fraction, so value noise has no creases along its lattice lines. */
const ease = (t: number): number => t * t * (3 - 2 * t);

/** Smooth noise in [0, 1) at a map pixel, with features about `cell` pixels wide. */
export function smoothNoise(x: number, y: number, cell: number, salt: number): number {
  const gx = x / cell, gy = y / cell;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const tx = ease(gx - ix), ty = ease(gy - iy);
  const a = latticeHash(ix, iy, salt), b = latticeHash(ix + 1, iy, salt);
  const c = latticeHash(ix, iy + 1, salt), d = latticeHash(ix + 1, iy + 1, salt);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/** Where a map pixel lies in a field of irregular plates. */
export interface Plate {
  /** The plate's own number in [0, 1), for choices made once per plate. */
  readonly id: number;
  /** How much nearer this plate's centre is than the next one's: near 0 on a joint. */
  readonly joint: number;
  /** Offset from the plate's centre, in map pixels. */
  readonly dx: number;
  readonly dy: number;
}

/** The plate under a map pixel, for plates about `w` by `h` pixels. */
export function plateAt(x: number, y: number, w: number, h: number, salt: number): Plate {
  const cx = Math.floor(x / w), cy = Math.floor(y / h);
  let near = Infinity, next = Infinity, dx = 0, dy = 0, nx = 0, ny = 0;
  for (let iy = cy - 1; iy <= cy + 1; iy++)
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      const ox = x - (ix + 0.15 + latticeHash(ix, iy, salt) * 0.7) * w;
      const oy = y - (iy + 0.15 + latticeHash(ix, iy, salt + 1) * 0.7) * h;
      const d = ox * ox + ((oy * w) / h) ** 2;
      if (d < near) { next = near; near = d; dx = ox; dy = oy; nx = ix; ny = iy; }
      else if (d < next) next = d;
    }
  return { id: latticeHash(nx, ny, salt + 2), joint: Math.sqrt(next) - Math.sqrt(near), dx, dy };
}

/** Cells of margin a remembered pattern keeps around its tile, for painters that compare a cell with the ones near it. */
const MARGIN = 3;

/**
 * A pattern worked out once per cell of a tile and a margin around it. Ledges
 * and beds are found by comparing neighbouring cells, which would otherwise
 * sample the same noise five times over.
 */
export function remembered(site: TileSite, f: (mx: number, my: number) => number): (mx: number, my: number) => number {
  const ox = site.col * N - MARGIN, oy = site.row * N - MARGIN, w = N + MARGIN * 2;
  const known = new Array<number | undefined>(w * w);
  return (mx, my) => (known[(my - oy) * w + mx - ox] ??= f(mx, my));
}

/** A colour for each cell of a tile, row by row. */
export type TileColours = readonly string[];

/** Columns a map row may hold in a kept pattern's key; wider than any map. */
const KEY_COLS = 4096;

/**
 * A pattern that depends only on where it lies, worked out once per tile and
 * kept. A blast repaints the 3x3 around every tile it opens, so the same floor
 * and the same rock top are asked for over and over; without this the frame a
 * wall falls in is a frame dropped. It holds one array per map position.
 */
export function keptPerTile(patternOf: (site: TileSite) => (mx: number, my: number) => string): (site: TileSite) => TileColours {
  const kept = new Map<number, TileColours>();
  return (site) => {
    const key = site.row * KEY_COLS + site.col;
    const known = kept.get(key);
    if (known) return known;
    const colours: string[] = [], colourAt = patternOf(site);
    eachCell(site, (_x, _y, mx, my) => colours.push(colourAt(mx, my)));
    kept.set(key, colours);
    return colours;
  };
}

/** The map pixel of a tile's top-left cell. */
export const originOf = (site: TileSite): readonly [number, number] => [site.col * N, site.row * N];

/** Runs `paint` for each cell of a tile, with the map pixel it stands on. */
export function eachCell(site: TileSite, paint: (x: number, y: number, mx: number, my: number) => void): void {
  const [ox, oy] = originOf(site);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) paint(x, y, ox + x, oy + y);
}

// ---------------------------------------------------------------------------
// Outlines: which cells of a tile belong to a patch or a rock mass
// ---------------------------------------------------------------------------

/** Which of the eight neighbours are outside a patch. Off the grid counts as inside. */
export interface Openings {
  readonly n: boolean; readonly e: boolean; readonly s: boolean; readonly w: boolean;
  readonly nw: boolean; readonly ne: boolean; readonly sw: boolean; readonly se: boolean;
}

/** Tells whether a neighbour belongs to the same patch. */
export type Belongs = (t: TileId) => boolean;

export function openingsOf(at: TileAt, belongs: Belongs): Openings {
  const out = (dr: number, dc: number): boolean => {
    const t = at(dr, dc);
    return t !== undefined && !belongs(t);
  };
  return {
    n: out(-1, 0), e: out(0, 1), s: out(1, 0), w: out(0, -1),
    nw: out(-1, -1), ne: out(-1, 1), sw: out(1, -1), se: out(1, 1),
  };
}

/** How far a patch's edge wanders in from its tiles, and how round its corners are, in pixels. */
export interface Outline {
  readonly wander: number;
  readonly corner: number;
  /** The corner radius along the bottom, where a standing thing meets the ground. */
  readonly foot: number;
  /** How far the edge wanders along the bottom; less than elsewhere for what stands on the ground. */
  readonly sole: number;
  readonly salt: number;
}

/**
 * How far in the edge sits at one point along a side. Runs on across tiles. The
 * noise is stretched, because left alone it stays near its middle and the edge
 * comes out straight.
 */
const wanderAt = (along: number, side: number, reach: number, salt: number): number => {
  const n = (smoothNoise(along, side * 97, 4, salt) - 0.5) * 1.7 + 0.5;
  return Math.floor(Math.max(0, Math.min(0.99, n)) * (reach + 1));
};

/** Whether a cell `i`, `j` in from a convex corner falls outside its rounding. */
const cutsCorner = (i: number, j: number, r: number): boolean =>
  i < r && j < r && (r - i - 0.5) ** 2 + (r - j - 0.5) ** 2 > r * r;

/** Tells which cells of a tile lie inside its patch: a ragged edge, round corners, whole where the patch goes on. */
export function outlineOf(site: TileSite, open: Openings, o: Outline): (x: number, y: number) => boolean {
  const [ox, oy] = originOf(site);
  return (x, y) => {
    const n = y - wanderAt(ox + x, site.row, o.wander, o.salt);
    const s = N - 1 - y - wanderAt(ox + x, site.row + 0.5, o.sole, o.salt);
    const w = x - wanderAt(oy + y, site.col + 200, o.wander, o.salt);
    const e = N - 1 - x - wanderAt(oy + y, site.col + 200.5, o.wander, o.salt);
    if ((open.n && n < 0) || (open.s && s < 0) || (open.w && w < 0) || (open.e && e < 0)) return false;
    if (open.n && open.w && cutsCorner(w, n, o.corner)) return false;
    if (open.n && open.e && cutsCorner(e, n, o.corner)) return false;
    if (open.s && open.w && cutsCorner(w, s, o.foot)) return false;
    if (open.s && open.e && cutsCorner(e, s, o.foot)) return false;
    if (!open.n && !open.w && open.nw && x + y < 2) return false;
    return !(!open.n && !open.e && open.ne && N - 1 - x + y < 2);
  };
}

/** What a cell of a rock tile shows: the ground beside the mass, its top, or its front. */
export type Zone = 'out' | 'top' | 'front';

/** One tile of a rock mass, worked out before any colour goes down. */
export interface Mass {
  readonly open: Openings;
  /** The zone of a cell; one step off the tile reads as whatever goes on there. */
  zone(x: number, y: number): Zone;
  /** The first row of the front in each column, or N where the tile shows none. */
  readonly lip: readonly number[];
}

/** Rows of front a mass shows where floor lies below it, at the tile's middle. */
const FRONT_HEIGHT = 10;

/** The fewest rows of top a front leaves above it, so a rock one tile deep still shows one. */
const LEAST_TOP = 5;

/** How far the lip rises toward an outer corner and drops toward an inner one, by distance from it. */
const LIP_RISE = [3, 2, 1] as const;
const LIP_DROP = [8, 6, 4, 3, 2, 1] as const;

/**
 * The row the front starts at in one column. It rises at an outer corner and
 * drops to the tile's foot at an inner one, so a mass reads as round rather
 * than as steps of a staircase.
 */
function lipRow(x: number, mx: number, open: Openings, salt: number): number {
  const base = N - FRONT_HEIGHT + Math.floor(smoothNoise(mx, 31, 5, salt) * 2.6) - 1;
  const e = N - 1 - x;
  const left = open.w ? -(LIP_RISE[x] ?? 0) : open.sw ? 0 : (LIP_DROP[x] ?? 0);
  const right = open.e ? -(LIP_RISE[e] ?? 0) : open.se ? 0 : (LIP_DROP[e] ?? 0);
  return Math.max(LEAST_TOP, Math.min(N, base + left + right));
}

/** Works out one tile of a rock mass from its neighbours. */
export function massOf(site: TileSite, o: Outline): Mass {
  const open = openingsOf(site.at, (t) => t === TILE.ROCK);
  const inside = outlineOf(site, open, o);
  const [ox] = originOf(site);
  const lip = Array.from({ length: N }, (_, x) => (open.s ? lipRow(x, ox + x, open, o.salt + 9) : N));
  const zones = Array.from({ length: N }, (_, y) =>
    Array.from({ length: N }, (_, x): Zone => (!inside(x, y) ? 'out' : y >= lip[x]! ? 'front' : 'top')));
  const zone = (x: number, y: number): Zone => {
    if ((y < 0 && open.n) || (y >= N && open.s) || (x < 0 && open.w) || (x >= N && open.e)) return 'out';
    const cx = Math.max(0, Math.min(N - 1, x)), cy = Math.max(0, Math.min(N - 1, y));
    return zones[cy]![cx]!;
  };
  return { open, zone, lip };
}

/** The colours of a rock mass. */
export interface MassPaint {
  /** The top's far edges, up and left, where the light falls. */
  readonly rim: string;
  /** Its right edge, turned from the light. */
  readonly lee: string;
  readonly top: (site: TileSite) => TileColours;
  /** The front at a map pixel, `down` rows below the lip and `up` rows above the foot. */
  readonly front: (mx: number, my: number, down: number, up: number) => string;
}

/** Paints the cells of one rock tile that belong to the mass; the rest stay as they were. */
export function layMass(grid: PixelGrid, site: TileSite, mass: Mass, paint: MassPaint): void {
  const top = paint.top(site);
  eachCell(site, (x, y, mx, my) => {
    const zone = mass.zone(x, y);
    if (zone === 'out') return;
    if (zone === 'front') {
      let up = 0;
      while (y + up + 1 < N && mass.zone(x, y + up + 1) === 'front') up++;
      setPixel(grid, x, y, paint.front(mx, my, y - mass.lip[x]!, up));
    } else if (mass.zone(x, y - 1) === 'out' || mass.zone(x - 1, y) === 'out') setPixel(grid, x, y, paint.rim);
    else setPixel(grid, x, y, mass.zone(x + 1, y) === 'out' ? paint.lee : top[y * N + x]!);
  });
}

/** Whether a rock tile stands alone: no rock on any of its four sides, and none beyond the grid. */
export function standsAlone(at: TileAt): boolean {
  return ([[-1, 0], [1, 0], [0, -1], [0, 1]] as const).every(([dr, dc]) => {
    const t = at(dr, dc);
    return t !== undefined && t !== TILE.ROCK;
  });
}

// ---------------------------------------------------------------------------
// What stands beside a floor tile
// ---------------------------------------------------------------------------

/** Distance in pixels from a cell to the nearest neighbour tile that passes `is`; Infinity with none. */
export function distanceTo(at: TileAt, is: Belongs): (x: number, y: number) => number {
  const boxes: (readonly [number, number])[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const t = dr === 0 && dc === 0 ? undefined : at(dr, dc);
      if (t !== undefined && is(t)) boxes.push([dr * N, dc * N]);
    }
  return (x, y) => boxes.reduce((best, [by, bx]) => {
    const dx = Math.max(bx - x, x - (bx + N - 1), 0), dy = Math.max(by - y, y - (by + N - 1), 0);
    return Math.min(best, Math.hypot(dx, dy));
  }, Infinity);
}

/** How far a mass throws its contact shadow: right and down, away from the light. */
const CAST = { x: 2, y: 3 } as const;

/** Whether a cell lies in the contact shadow of a rock mass up or left of it. `rag` moves the shadow's edge in or out. */
function inRockShadow(at: TileAt, x: number, y: number, rag: number): boolean {
  const over = (v: number): number => (v < 0 ? -1 : 0);
  const dr = over(y - CAST.y + rag), dc = over(x - CAST.x + rag);
  return (dr !== 0 && at(dr, 0) === TILE.ROCK) || (dc !== 0 && at(0, dc) === TILE.ROCK)
    || (dr !== 0 && dc !== 0 && at(dr, dc) === TILE.ROCK);
}

/** How dark a rock mass's contact shadow leaves the ground. */
const ROCK_SHADOW_KEEP = 0.62;

/** Lays the contact shadow of the rock around a tile over its ground, so a mass sits on the floor instead of lying in it. */
export function layRockShadow(grid: PixelGrid, site: TileSite): void {
  const at: TileAt = site.at;
  if (at(-1, 0) !== TILE.ROCK && at(0, -1) !== TILE.ROCK && at(-1, -1) !== TILE.ROCK) return;
  eachCell(site, (x, y, mx, my) => {
    const rag = Math.floor(smoothNoise(mx, my, 3, 77) * 4) - 1;
    if (inRockShadow(at, x, y, rag)) dim(grid, x, y, ROCK_SHADOW_KEEP);
  });
}

const shades = new Map<string, string>();

/** A colour scaled toward black, remembered: a repaint asks for the same few thousands of times. */
function shade(hex: string, k: number): string {
  const key = `${hex}${k}`;
  const known = shades.get(key);
  if (known !== undefined) return known;
  const made = shadeHex(hex, k);
  shades.set(key, made);
  return made;
}

/** Darkens one cell that already has a colour, keeping the ground's own texture under a shadow. */
export function dim(grid: PixelGrid, x: number, y: number, k: number): void {
  const c = grid[y]?.[x];
  if (c?.startsWith('#')) setPixel(grid, x, y, shade(c, k));
}

// ---------------------------------------------------------------------------
// The line a path follows
// ---------------------------------------------------------------------------

/** A point in tile pixels. */
type Point = readonly [number, number];

/** The four ways a path can leave a tile: the step to the next one, and the middle of the edge between. */
const EXITS: readonly { dr: number; dc: number; edge: Point }[] = [
  { dr: -1, dc: 0, edge: [7.5, -0.5] }, { dr: 0, dc: 1, edge: [15.5, 7.5] },
  { dr: 1, dc: 0, edge: [7.5, 15.5] }, { dr: 0, dc: -1, edge: [-0.5, 7.5] },
];

/** How freely a path crosses the edge between two tiles: laid straight, or wandering. */
export type Course = 'straight' | 'meander';

/**
 * Where on the edge between two tiles the path crosses. Both tiles work it out
 * from the same edge, so the two halves meet.
 */
function crossing(site: TileSite, e: (typeof EXITS)[number], course: Course): Point {
  if (course === 'straight') return e.edge;
  const off = Math.round(latticeHash(site.row * 2 + e.dr, site.col * 2 + e.dc, 300) * 7 - 3.5);
  return e.dr === 0 ? [e.edge[0], e.edge[1] + off] : [e.edge[0] + off, e.edge[1]];
}

/**
 * Where a path leaves this tile. A path that ends against rock runs on into it,
 * so a trickle springs from the wall and a rail goes into it.
 */
export function pathExits(site: TileSite, course: Course): readonly Point[] {
  const on = EXITS.filter((e) => site.at(e.dr, e.dc) === TILE.PATH);
  if (on.length === 1) {
    const far = EXITS.find((e) => e.dr === -on[0]!.dr && e.dc === -on[0]!.dc);
    if (far && site.at(far.dr, far.dc) === TILE.ROCK) on.push(far);
  }
  return on.map((e) => crossing(site, e, course));
}

/** Points along a curve from `a` to `b` that bends toward `via`. */
export function curve(a: Point, via: Point, b: Point, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * via[0] + t * t * b[0], u * u * a[1] + 2 * u * t * via[1] + t * t * b[1]];
  });
}

// ---------------------------------------------------------------------------
// Sprites written as text
// ---------------------------------------------------------------------------

/** A small picture: one string per row, one letter per pixel, '.' for nothing and ',' for shadow. */
export type Sprite = readonly string[];

/** The colour of each letter a sprite uses. */
export type Inks = Readonly<Record<string, string>>;

/** How dark a sprite's contact shadow leaves the ground under it. */
const SHADOW_KEEP = 0.55;

/** Stamps a sprite with its top-left corner at (x, y). A letter without an ink paints nothing. */
export function stamp(grid: PixelGrid, sprite: Sprite, inks: Inks, x = 0, y = 0): void {
  sprite.forEach((row, j) => [...row].forEach((letter, i) => {
    if (letter === ',') dim(grid, x + i, y + j, SHADOW_KEEP);
    else if (inks[letter]) setPixel(grid, x + i, y + j, inks[letter]!);
  }));
}

/**
 * Where the clumps of a tile stand, back to front, by their sprites' corners.
 * Never all four corners: that reads as a square.
 */
export const CLUMP_LAYOUTS: readonly (readonly (readonly [number, number])[])[] = [
  [[4, 0], [0, 6], [7, 8]], [[0, 1], [7, 3], [3, 8]], [[6, 0], [1, 4], [7, 8]], [[2, 1], [7, 6], [0, 8]],
];

/** Pixel offset of each quarter inside its 32x32 picture. */
const QUARTER_AT = { topLeft: [0, 0], topRight: [N, 0], bottomLeft: [0, N], bottomRight: [N, N] } as const;

/** The number shared by the four tiles of one 2x2 object, so all four pick the same variant. */
export function bigSeed(site: TileSite, kind: TileId): number {
  const [qx, qy] = QUARTER_AT[quarterOf(site.at, kind)];
  return (site.row - qy / N) * 97 + (site.col - qx / N) * 31;
}

/** The colour a 32x32 picture uses for its contact shadow: laid by darkening the ground under it. */
export const CAST_SHADE = 'rgba(0,0,0,0.45)';

/** Lays the quarter of a 32x32 picture that stands on this tile over the ground already there. */
export function layQuarter(grid: PixelGrid, whole: PixelGrid, at: TileAt, kind: TileId): void {
  const [qx, qy] = QUARTER_AT[quarterOf(at, kind)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = whole[qy + y]?.[qx + x];
      if (c === CAST_SHADE) dim(grid, x, y, SHADOW_KEEP);
      else if (c) setPixel(grid, x, y, c);
    }
}

// ---------------------------------------------------------------------------
// Keeping a tile cheap to paint
// ---------------------------------------------------------------------------

/** Rects a tile may cost to blit. tiles.test.ts allows under 80. */
export const FILL_BUDGET = 78;

/** Every colour of a grid with the cells it covers. */
function coloursOf(grid: PixelGrid): Map<string, number> {
  const count = new Map<string, number>();
  for (const row of grid) for (const c of row) if (c) count.set(c, (count.get(c) ?? 0) + 1);
  return count;
}

/** How many rects tile-kit's blit spends on a grid: the commonest colour, then each run that does not repeat the row above. */
export function fillsOf(grid: PixelGrid): number {
  let base = '', most = 0;
  for (const [c, n] of coloursOf(grid)) if (n > most) { base = c; most = n; }
  let fills = 1;
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      if (row[x] && row[x] !== base && !isRun(grid[y - 1], x, end, row[x]!)) fills++;
      x = end;
    }
  });
  return fills;
}

/** Whether a row holds a run of one colour from `x` to just before `end`, and no further either way. */
function isRun(row: readonly (string | null)[] | undefined, x: number, end: number, c: string): boolean {
  if (!row || row[x - 1] === c || row[end] === c) return false;
  for (let i = x; i < end; i++) if (row[i] !== c) return false;
  return true;
}

/** How far apart two colours are, squared, over their channels. */
function apart(a: string, b: string): number {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  return ((p >> 16) - (q >> 16)) ** 2 + (((p >> 8) & 255) - ((q >> 8) & 255)) ** 2 + ((p & 255) - (q & 255)) ** 2;
}

/** Which family of ground a colour belongs to; a colour in none stands on the ground. */
export type GroundTones = ReadonlyMap<string, number>;

/** The families of a look's ground, each with the shades a shadow turns it into. */
export function groundTones(...families: readonly (readonly string[])[]): GroundTones {
  return new Map(families.flatMap((tones, i) =>
    tones.flatMap((c) => [c, shade(c, SHADOW_KEEP), shade(c, ROCK_SHADOW_KEEP)].map((t) => [t, i] as const))));
}

/**
 * The rarer of two near-equal tones and the one that takes its place: the swap a
 * player is least likely to see. A tone folds only within its family, so no floor
 * takes on the colour of what stands on it.
 */
function leastSeen(count: ReadonlyMap<string, number>, ground: GroundTones): readonly [string, string] | null {
  let best: readonly [string, string] | null = null, least = Infinity;
  for (const [a, n] of count)
    for (const [b, m] of count) {
      if (a === b || n > m || ground.get(a) !== ground.get(b)) continue;
      const cost = apart(a, b) * n;
      if (cost < least) { least = cost; best = [a, b]; }
    }
  return best;
}

/**
 * Folds the closest tones of a tile together until it fits the budget. Strong
 * contrast is what gives a thing its shape, and it is the last to go.
 */
export function settle(grid: PixelGrid, ground: GroundTones): void {
  while (fillsOf(grid) > FILL_BUDGET) {
    const swap = leastSeen(coloursOf(grid), ground);
    if (!swap) return;
    for (const row of grid) for (const [x, c] of row.entries()) if (c === swap[0]) row[x] = swap[1];
  }
}

/** The same painters, each held to the budget. */
export function thrifty(painters: TilePainters, ground: GroundTones): TilePainters {
  const held: TilePainters = {};
  for (const [tile, paint] of Object.entries(painters))
    held[Number(tile) as TileId] = (grid, site) => { paint(grid, site); settle(grid, ground); };
  return held;
}
