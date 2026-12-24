/**
 * The shapes the castle's tiles are built from: floors laid across tile borders,
 * how deep a cell lies inside a patch, shadows, sprites drawn as text, and the
 * rule that tells a wall from a lone stone.
 *
 * No palette lives here: castle-tiles.ts owns the colours, this file the shapes.
 */

import { TILE, type TileId } from '../sim/tilemap';
import type { Palette } from './paint-kit';
import { setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import { dim, distanceTo, hash01, TILE_GRID, type TileAt, type TileSite } from './tile-kit';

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

/**
 * How many cells each cell of the tile lies from the nearest cell outside its
 * patch: 1 on the edge, never more than `max`. Borders drawn by this number turn
 * corners, inside and outside, without a case for each.
 */
export function depthInside(member: Member, max: number): readonly (readonly number[])[] {
  const far = distanceTo((dr, dc) => !member(dr, dc));
  return Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_v, x) => Math.min(max, Math.floor(far(x, y) + 0.3))));
}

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

// ---------------------------------------------------------------------------
// Walls and lone stones
// ---------------------------------------------------------------------------

/** Whether a tile lies on the map's top row, where cover stands in the line of the wall. */
export const onTopRim = (at: TileAt): boolean => at(-1, 0) === undefined && at(1, 0) !== undefined;

// ---------------------------------------------------------------------------
// Shadow
// ---------------------------------------------------------------------------

/** How much of its light a floor keeps in shadow. */
const SHADOW = 0.62;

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
    for (let x = 0; x < N; x++) for (let y = 0; y < 2; y++) dim(grid, x, y, SHADOW);
  if (!castsShadow(at(0, -1), at(-1, -1), at(1, -1), col === 1)) return;
  const start = at(-1, -1) === at(0, -1) || row === 0 ? 0 : 3;
  for (let y = start; y < N; y++) for (let x = 0; x < 3; x++) dim(grid, x, y, SHADOW);
}

// ---------------------------------------------------------------------------
// Sprites drawn as text
// ---------------------------------------------------------------------------

/** The same letters with less light: for what lies on the floor and is walked over, so it never outshines a body or an arrow. */
export const dimmed = (inks: Palette, keep: number): Palette =>
  Object.fromEntries(Object.entries(inks).map(([letter, c]) => [letter, shadeHex(c, keep)]));
