/**
 * The shapes both castle looks are built from: floors laid across tile borders,
 * how deep a cell lies inside a patch, shadows, sprites drawn as text, and the
 * rule that tells a wall from a lone stone.
 *
 * No palette lives here. Each look brings its own colours, so either look file
 * can be deleted and this one still serves the other.
 */

import { TILE, type TileId } from '../sim/tilemap';
import { makePixelGrid, setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import { hash01, quarterOf, TILE_GRID, type TileAt, type TileSite } from './tile-kit';

/** Art pixels per tile side. */
export const N = TILE_GRID;

// ---------------------------------------------------------------------------
// Floors larger than a tile
// ---------------------------------------------------------------------------

/** One row of a repeat of courses: which course it is in, how far down it, and that course's height. */
interface CourseRow {
  readonly course: number;
  readonly y: number;
  readonly h: number;
}

/** The rows of a repeat of courses, worked out once from the courses' heights. */
export const coursesOf = (heights: readonly number[]): Pick<Laying, 'rows' | 'courses'> => ({
  rows: heights.flatMap((h, course) => Array.from({ length: h }, (_, y) => ({ course, y, h }))),
  courses: heights.length,
});

/** How a floor of flagstones is laid: courses of uneven height, joints that stagger. */
export interface Laying {
  /** The course under each row of one repeat. A repeat that is no multiple of 16 keeps joints off the tile grid. */
  readonly rows: readonly CourseRow[];
  readonly courses: number;
  /** Mean width of a stone, and how far each joint may move from its place. */
  readonly width: number;
  readonly jitter: number;
  readonly salt: number;
}

/** The stone under one cell, and where in it the cell lies. The joint is its last row and last column. */
export interface Flag {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The flagstone under a cell, in map art pixels. */
export function flagAt(wx: number, wy: number, lay: Laying): Flag {
  const repeat = Math.floor(wy / lay.rows.length);
  const { course: inRepeat, y, h } = lay.rows[wy - repeat * lay.rows.length]!;
  const course = repeat * lay.courses + inRepeat;
  const shift = Math.floor(hash01(course, lay.salt) * lay.width);
  const joint = (k: number): number =>
    k * lay.width - shift + Math.floor(hash01(course * 131 + k, lay.salt + 1) * lay.jitter);
  let k = Math.floor((wx + shift) / lay.width);
  if (wx < joint(k)) k--;
  const left = joint(k);
  return { id: course * 131 + k, x: wx - left, y, w: joint(k + 1) - left, h };
}

/** A smooth value in 0..1 that changes over about `size` cells: where damp, moss or wear gathers. */
export function driftAt(wx: number, wy: number, size: number, salt: number): number {
  const gx = Math.floor(wx / size), gy = Math.floor(wy / size);
  const fx = wx / size - gx, fy = wy / size - gy;
  const at = (i: number, j: number): number => hash01((gx + i) * 613 + (gy + j) * 7919, salt);
  const top = at(0, 0) * (1 - fx) + at(1, 0) * fx, low = at(0, 1) * (1 - fx) + at(1, 1) * fx;
  return top * (1 - fy) + low * fy;
}

/** A stable number in [0, 1) for one cell of the map. */
export const cellHash = (wx: number, wy: number, salt: number): number => hash01(wx * 1031 + wy * 7177, salt);

/** Paints every cell of a tile from a function of its place on the whole map. */
export function paintPlane(grid: PixelGrid, site: TileSite, colour: (wx: number, wy: number) => string): void {
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) setPixel(grid, x, y, colour(site.col * N + x, site.row * N + y));
}

// ---------------------------------------------------------------------------
// Depth inside a patch
// ---------------------------------------------------------------------------

/** Whether the neighbour at an offset belongs to the same patch as the tile being painted. */
export type Member = (dr: number, dc: number) => boolean;

const NEAR: readonly (readonly [number, number])[] = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

/** Whether any of the eight neighbours is of a kind. */
export const touches = (at: TileAt, kind: TileId): boolean => NEAR.some(([r, c]) => at(r, c) === kind);

/** A block of cells outside the patch, by its first and last column and row. */
type Outside = readonly [x0: number, x1: number, y0: number, y1: number];

/** The cells cut off a corner where two open sides meet: one shortening row per step down. */
function cutCorner(dr: number, dc: number, cut: number): Outside[] {
  return Array.from({ length: cut }, (_, i) => {
    const y = dr < 0 ? i : N - 1 - i, reach = cut - 1 - i;
    return dc < 0 ? [0, reach, y, y] : [N - 1 - reach, N - 1, y, y];
  });
}

/** Everything outside the patch near a tile: whole neighbours, and the corners cut off the tile itself. */
function outsideOf(member: Member, cut: number): Outside[] {
  const tiles = NEAR.filter(([r, c]) => !member(r, c)).map(([r, c]): Outside => [c * N, c * N + N - 1, r * N, r * N + N - 1]);
  const corners = NEAR.filter(([r, c]) => r !== 0 && c !== 0 && !member(r, 0) && !member(0, c));
  return [...tiles, ...corners.flatMap(([r, c]) => cutCorner(r, c, cut))];
}

/**
 * How many cells each cell of the tile lies from the nearest cell outside its
 * patch: 1 on the edge, 0 in a cut corner, never more than `max`. Borders drawn
 * by this number turn corners, inside and outside, without a case for each.
 * The distance is taken to blocks and not cell by cell: every tile of a map is
 * painted at once when a match starts.
 */
export function depthInside(member: Member, max: number, cut = 0): readonly (readonly number[])[] {
  const outside = outsideOf(member, cut);
  const depth = (x: number, y: number): number => {
    let best = max;
    for (const [x0, x1, y0, y1] of outside) {
      const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1);
      if (dx < max && dy < max) best = Math.min(best, Math.floor(Math.hypot(dx, dy) + 0.3));
    }
    return best;
  };
  return Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_v, x) => depth(x, y)));
}

/** Members are the tiles of one kind, and whatever lies off the map. */
export const memberOf = (at: TileAt, same: (t: TileId) => boolean): Member => (dr, dc) => {
  const t = at(dr, dc);
  return t === undefined || same(t);
};

// ---------------------------------------------------------------------------
// The carpet runner's shape
// ---------------------------------------------------------------------------

const ORTHO: readonly (readonly [number, number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** Whether something solid stands on a tile, so a carpet ends against it. */
const isBlock = (t: TileId | undefined): boolean =>
  t === undefined || t === TILE.ROCK || t === TILE.HUT || t === TILE.TREE;

/**
 * The tiles a runner continues into: more carpet, and at its last tile the
 * shrine or the wall it runs to. Without the second half a carpet would stop
 * short of the door it leads to.
 */
export function runnerMember(at: TileAt): Member {
  const arms = ORTHO.filter(([r, c]) => at(r, c) === TILE.PATH);
  const [only] = arms;
  return (dr, dc) => {
    if (at(dr, dc) === TILE.PATH) return true;
    return arms.length === 1 && only !== undefined && dr === -only[0] && dc === -only[1] && isBlock(at(dr, dc));
  };
}

/** Which way a runner goes across a tile. */
export type RunnerWay = 'down' | 'across' | 'turn';

/** The way a runner goes, from the sides it continues on. */
export function runnerWay(member: Member): RunnerWay {
  const down = member(-1, 0) || member(1, 0), across = member(0, -1) || member(0, 1);
  if (down === across) return 'turn';
  return down ? 'down' : 'across';
}

// ---------------------------------------------------------------------------
// Walls and lone stones
// ---------------------------------------------------------------------------

/** What a ROCK tile is: part of a wall, or a pillar or statue standing alone. */
export type RockRole = 'wall' | 'lone';

/** A rock is wall when rock joins it on a side, or when it stands on the map's rim. */
export function rockRole(at: TileAt): RockRole {
  return ORTHO.some(([r, c]) => at(r, c) === undefined || at(r, c) === TILE.ROCK) ? 'wall' : 'lone';
}

/** What a player sees of a wall tile: its top alone, or its top over its front. */
export type WallView = 'top' | 'topAndFront';

/** A wall shows its front only where the tile below is on the map and is not more wall. */
export function wallView(at: TileAt): WallView {
  const below = at(1, 0);
  return below === undefined || below === TILE.ROCK ? 'top' : 'topAndFront';
}

/** Rows of a wall tile its top takes when the front shows. The other ten are the front. */
export const CAP_ROWS = 6;

/** Whether a tile lies on the map's top row, where cover stands in the line of the wall. */
export const onTopRim = (at: TileAt): boolean => at(-1, 0) === undefined && at(1, 0) !== undefined;

// ---------------------------------------------------------------------------
// Shadow
// ---------------------------------------------------------------------------

/** How much of its light a floor keeps in shadow. */
const SHADOW = 0.62;

/** Darkens one cell of what is already painted. */
function shadeCell(grid: PixelGrid, x: number, y: number): void {
  const c = grid[y]?.[x];
  if (c?.startsWith('#')) setPixel(grid, x, y, shadeHex(c, SHADOW));
}

/** Whether a neighbour is tall enough to throw a shadow past its own tile. */
function castsShadow(t: TileId | undefined, beside: TileId | undefined, alongside: TileId | undefined, rim: boolean): boolean {
  if (t === TILE.HUT) return true;
  return t === TILE.ROCK && (rim || beside === TILE.ROCK || alongside === TILE.ROCK);
}

/**
 * The shadow walls and shrines throw on the floor to the right of them and
 * below them. The light stands at the upper left, so nothing falls left or up.
 * A lone pillar throws its own, inside its tile.
 */
export function wallShadow(grid: PixelGrid, site: TileSite): void {
  const { at, row, col } = site;
  if (castsShadow(at(-1, 0), at(-1, -1), at(-1, 1), row === 1))
    for (let x = 0; x < N; x++) for (let y = 0; y < 2; y++) shadeCell(grid, x, y);
  if (!castsShadow(at(0, -1), at(-1, -1), at(1, -1), col === 1)) return;
  const start = at(-1, -1) === at(0, -1) || row === 0 ? 0 : 3;
  for (let y = start; y < N; y++) for (let x = 0; x < 3; x++) shadeCell(grid, x, y);
}

// ---------------------------------------------------------------------------
// Sprites drawn as text
// ---------------------------------------------------------------------------

/** One colour per letter. A dot is always empty. */
export type Inks = Readonly<Record<string, string>>;

/** The same letters with less light: for what lies on the floor and is walked over, so it never outshines a body or an arrow. */
export const dimmed = (inks: Inks, keep: number): Inks =>
  Object.fromEntries(Object.entries(inks).map(([letter, c]) => [letter, shadeHex(c, keep)]));

/** Puts a sprite drawn as text on a grid. Dots leave what is under them. */
export function stamp(grid: PixelGrid, art: readonly string[], inks: Inks, x0 = 0, y0 = 0): void {
  for (const [j, line] of art.entries())
    for (let i = 0; i < line.length; i++) {
      const x = x0 + i, y = y0 + j;
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const ink = inks[line[i] ?? '.'];
      if (ink) setPixel(grid, x, y, ink);
    }
}

const QUARTER_AT = {
  topLeft: [0, 0], topRight: [N, 0], bottomLeft: [0, N], bottomRight: [N, N],
} as const;

/** Copies this tile's quarter of a 32x32 object onto the floor already painted. */
export function stampQuarter(grid: PixelGrid, whole: PixelGrid, at: TileAt, kind: TileId): void {
  const [ox, oy] = QUARTER_AT[quarterOf(at, kind)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const ink = whole[oy + y]?.[ox + x];
      if (ink) setPixel(grid, x, y, ink);
    }
}

/** One number for all four tiles of a 2x2 object: the seed of its top-left tile. */
export function blockSeed({ at, row, col }: TileSite, kind: TileId): number {
  const q = quarterOf(at, kind);
  const top = q === 'bottomLeft' || q === 'bottomRight' ? row - 1 : row;
  const left = q === 'topRight' || q === 'bottomRight' ? col - 1 : col;
  return top * 97 + left * 31;
}

/** A 32x32 object drawn by a function, painted on first use and kept. */
export function bigArt(build: (g: PixelGrid) => void): () => PixelGrid {
  let whole: PixelGrid | null = null;
  return () => {
    if (whole) return whole;
    whole = makePixelGrid(N * 2, N * 2);
    build(whole);
    return whole;
  };
}
