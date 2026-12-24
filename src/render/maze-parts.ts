/**
 * What both looks of the labyrinth are built from: where a wall shows its top
 * and where its front, the contact shade it throws, and masonry laid across
 * tile borders.
 *
 * Everything here is geometry and seeds. A look owns its colours and its
 * objects, so deleting one look leaves this file and the other look alone.
 */

import { TILE, type TileId } from '../sim/tilemap';
import { setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import { hash01, pick, TILE_GRID, type TileAt, type TilePainter, type TileSite } from './tile-kit';

const N = TILE_GRID;

// ---------------------------------------------------------------------------
// Seeds that outlive one tile
// ---------------------------------------------------------------------------

/** One seed from two whole numbers, for a stone or a brick that spans tiles. */
export const seedOf = (a: number, b: number): number => Math.imul(a, 73856093) ^ Math.imul(b, 19349663);

/**
 * Smooth noise in [0, 1) over the whole map, in art pixels. Moss, damp and dust
 * follow it, so a patch grows across tiles and never stops at a tile border.
 */
export function drift(gx: number, gy: number, span: number, salt: number): number {
  const cx = Math.floor(gx / span), cy = Math.floor(gy / span);
  const fx = eased(gx / span - cx), fy = eased(gy / span - cy);
  const top = hash01(seedOf(cx, cy), salt) * (1 - fx) + hash01(seedOf(cx + 1, cy), salt) * fx;
  const low = hash01(seedOf(cx, cy + 1), salt) * (1 - fx) + hash01(seedOf(cx + 1, cy + 1), salt) * fx;
  return top * (1 - fy) + low * fy;
}

/** A step from 0 to 1 with no corner at either end, so the knots of the noise do not show as a grid. */
const eased = (t: number): number => t * t * (3 - 2 * t);

const _shades = new Map<number, Map<string, string>>();

/** A colour scaled toward black, kept: every floor cell beside a wall asks for one. */
export function shade(c: string, k: number): string {
  if (k === 1) return c;
  let byColour = _shades.get(k);
  if (!byColour) { byColour = new Map(); _shades.set(k, byColour); }
  let out = byColour.get(c);
  if (!out) { out = shadeHex(c, k); byColour.set(c, out); }
  return out;
}

/** What a cell of a tile holds, asked by column and row. */
export type Field<T> = (x: number, y: number) => T;

/** Cells of a remembered field, from -1 to 16 both ways. */
const SPAN = N + 2;

/**
 * A field that works each cell out once. An edge test asks for a cell and its
 * four neighbours, so without this a map of moss is computed five times over,
 * and a map is painted in the frame a match starts.
 */
export function remembered<T>(of: Field<T>): Field<T> {
  const known: (T | undefined)[] = new Array<T | undefined>(SPAN * SPAN);
  return (x, y) => {
    const i = (y + 1) * SPAN + x + 1;
    let v = known[i];
    if (v === undefined) { v = of(x, y); known[i] = v; }
    return v;
  };
}

// ---------------------------------------------------------------------------
// Walls: the top, the front, and what the floor below makes of them
// ---------------------------------------------------------------------------

/** Rows of a wall tile that show its top when floor lies below it; the rest is its front. */
export const CAP_ROWS = 6;

/** The first row of a front, under the lip of the top. */
export const FRONT_TOP = CAP_ROWS;

/** Whether a neighbour is wall. Off the grid counts as wall, so the map's rim draws no edge. */
export const isWall = (t: TileId | undefined): boolean => t === undefined || t === TILE.ROCK;

/** Whether a wall tile shows its front: only where floor lies below it. */
export const showsFront = (at: TileAt): boolean => !isWall(at(1, 0));

/** The rows that show a wall's top in each of the nine tiles around a site, by row and column offset plus one. */
function capRows(at: TileAt): readonly (readonly number[])[] {
  return [-1, 0, 1].map((dr) => [-1, 0, 1].map((dc) => {
    if (!isWall(at(dr, dc))) return 0;
    // The tile below a lower neighbour is out of reach; only its top rows are ever asked for.
    return dr === 1 || isWall(at(dr + 1, dc)) ? N : CAP_ROWS;
  }));
}

/**
 * Which cells show the top of a wall. Cells run from -16 to 31, so a tile can
 * ask about its neighbours: a wall running down past a wall that runs across
 * has an edge against that wall's front, and none against its top.
 */
export function capField(at: TileAt): Field<boolean> {
  const rows = capRows(at);
  return (x, y) => {
    const dr = y < 0 ? 0 : y < N ? 1 : 2, dc = x < 0 ? 0 : x < N ? 1 : 2;
    return y - (dr - 1) * N < rows[dr]![dc]!;
  };
}

/** How a wall runs through a tile, which decides the way its top is laid. */
export type Run = 'across' | 'down' | 'corner' | 'solid';

/** The four diagonal neighbours; with the tile and the two between, each closes a 2x2 block. */
const CORNER_STEPS = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;

/**
 * The run of a wall tile: across, down, a corner stone where runs meet or end
 * alone, or solid where the wall is two tiles thick, which only the rim is.
 */
export function runOf(at: TileAt): Run {
  if (CORNER_STEPS.some(([dr, dc]) => isWall(at(dr, 0)) && isWall(at(0, dc)) && isWall(at(dr, dc)))) return 'solid';
  const across = isWall(at(0, -1)) || isWall(at(0, 1));
  const down = isWall(at(-1, 0)) || isWall(at(1, 0));
  if (across === down) return 'corner';
  return across ? 'across' : 'down';
}

/** Calls `paint` for every cell of this tile that shows the wall's top. */
export function eachCap(site: TileSite, paint: (x: number, y: number) => void): void {
  const rows = showsFront(site.at) ? CAP_ROWS : N;
  for (let y = 0; y < rows; y++) for (let x = 0; x < N; x++) paint(x, y);
}

/** The colours along the rim of a wall's top. */
export interface Rim {
  /** Toward the light: the upper and the left edge. */
  readonly lit: string;
  /** Away from it: the right edge. */
  readonly dark: string;
  /** The lip over the front. */
  readonly lip: string;
}

/** Draws the rim of a wall's top wherever it ends against floor or a front. */
export function capRim(grid: PixelGrid, site: TileSite, rim: Rim): void {
  const cap = capField(site.at);
  eachCap(site, (x, y) => {
    if (!cap(x, y + 1)) setPixel(grid, x, y, rim.lip);
    else if (!cap(x + 1, y)) setPixel(grid, x, y, rim.dark);
    else if (!cap(x, y - 1) || !cap(x - 1, y)) setPixel(grid, x, y, rim.lit);
  });
}

/**
 * How dark the floor is under a wall, as a factor: a deep line where the front
 * of the wall above stands, a softer one below it, and a thin one beside a wall
 * on the left. The light comes from the upper left, so a wall on the right or
 * below shades nothing.
 */
export function contact(at: TileAt): Field<number> {
  const above = isWall(at(-1, 0)), left = isWall(at(0, -1)), corner = !above && !left && isWall(at(-1, -1));
  return (x, y) => {
    if (above && y < 2) return 0.5;
    if (left && x < 1) return 0.55;
    if (above && y < 4) return 0.76;
    if (left && x < 3) return 0.78;
    return corner && x < 2 && y < 3 ? 0.78 : 1;
  };
}

/**
 * Art pixels from a cell to the nearest wall around its tile, at most 16. Feet
 * keep to the middle of a corridor, so stone is worn there and dirt gathers
 * against the walls.
 */
export function wallReach(at: TileAt): Field<number> {
  const up = isWall(at(-1, 0)), down = isWall(at(1, 0)), left = isWall(at(0, -1)), right = isWall(at(0, 1));
  return (x, y) => Math.min(up ? y : N, down ? N - 1 - y : N, left ? x : N, right ? N - 1 - x : N);
}

// ---------------------------------------------------------------------------
// Stone laid across tiles
// ---------------------------------------------------------------------------

/** One cell of laid stone: which stone it is, and whether it is the joint around it. */
export interface Laid {
  readonly stone: number;
  readonly joint: boolean;
}

/** Irregular flagstones: one point per cell of a loose grid, each stone the cells nearest it. */
export interface Flags {
  readonly w: number;
  readonly h: number;
  /** Width of the joint between two stones, in art pixels. */
  readonly gap: number;
  readonly salt: number;
}

/** Irregular flagstones over one tile. The points belong to the map, so stones cross tile borders. */
export function flagstones(f: Flags, site: TileSite): Field<Laid> {
  const ox = site.col * N, oy = site.row * N;
  const points: { x: number; y: number; stone: number }[] = [];
  for (let j = Math.floor((oy - 1) / f.h) - 1; j <= Math.floor((oy + N) / f.h) + 1; j++)
    for (let i = Math.floor((ox - 1) / f.w) - 1; i <= Math.floor((ox + N) / f.w) + 1; i++) {
      const stone = seedOf(i, j) + f.salt;
      const shift = j % 2 === 0 ? 0 : f.w / 2;
      points.push({ x: (i + 0.2 + 0.6 * hash01(stone, 1)) * f.w + shift, y: (j + 0.2 + 0.6 * hash01(stone, 2)) * f.h, stone });
    }
  return remembered((x, y) => {
    let near = Infinity, next = Infinity, stone = 0;
    for (const p of points) {
      // Square-cornered distance: stones come out as worn slabs, not as cells of a honeycomb.
      const dx = Math.abs(p.x - ox - x) / f.w, dy = Math.abs(p.y - oy - y) / f.h;
      const d = Math.max(dx, dy) + 0.35 * Math.min(dx, dy);
      if (d < near) { next = near; near = d; stone = p.stone; } else if (d < next) next = d;
    }
    return { stone, joint: (next - near) * Math.min(f.w, f.h) < f.gap };
  });
}

/** Dressed stone in courses: joints level across the map, uprights set by seed in each course. */
export interface Courses {
  /** Course heights, repeated down the map; each includes the joint above it. */
  readonly rows: readonly number[];
  /** Mean length of a stone, joint included. */
  readonly length: number;
  /** How far an upright may move, in art pixels; 0 is a regular bond. */
  readonly play: number;
  readonly salt: number;
}

/** A stone of a course: which one, and the cell's place in it. The joint is its first row and column. */
export interface Coursed extends Laid {
  readonly u: number;
  readonly v: number;
  readonly w: number;
  readonly h: number;
}

/** The stone at a cell of a coursed wall or floor, both counted over the whole map. */
export function coursed(c: Courses, along: number, up: number): Coursed {
  let period = 0;
  for (const h of c.rows) period += h;
  const turn = Math.floor(up / period);
  let v = up - turn * period, row = 0;
  while (v >= c.rows[row]!) { v -= c.rows[row]!; row++; }
  const course = turn * c.rows.length + row, h = c.rows[row]!;
  const shift = c.play === 0 ? (course & 1) * (c.length >> 1) : pick(course, c.salt, c.length);
  let i = Math.floor((along - shift) / c.length);
  let from = upright(c, course, shift, i);
  if (along < from) { i--; from = upright(c, course, shift, i); }
  const u = along - from, w = upright(c, course, shift, i + 1) - from;
  return { stone: seedOf(i, course) + c.salt, joint: u === 0 || v === 0, u, v, w, h };
}

/** Where stone `i` of a course begins, its joint included. */
const upright = (c: Courses, course: number, shift: number, i: number): number =>
  i * c.length + shift + (c.play === 0 ? 0 : pick(seedOf(i, course), c.salt + 1, c.play + 1));

// ---------------------------------------------------------------------------
// Patches and lines on the floor
// ---------------------------------------------------------------------------

/**
 * How deep inside its patch a cell is, in art pixels, with corners rounded: 0
 * at the border, at most 16. `inside` says which neighbours belong to the patch.
 */
export function patchDepth(at: TileAt, inside: (t: TileId | undefined) => boolean): Field<number> {
  const out = (dr: number, dc: number): boolean => !inside(at(dr, dc));
  const left = out(0, -1), right = out(0, 1), up = out(-1, 0), down = out(1, 0);
  const corners = CORNER_STEPS.filter(([dr, dc]) => out(dr, dc));
  return (x, y) => {
    const dx = Math.min(left ? x : N, right ? N - 1 - x : N);
    const dy = Math.min(up ? y : N, down ? N - 1 - y : N);
    let d = dx < 7 && dy < 7 ? 7 - Math.hypot(7 - dx, 7 - dy) : Math.min(dx, dy);
    for (const [dr, dc] of corners) d = Math.min(d, Math.hypot(dc < 0 ? x : N - 1 - x, dr < 0 ? y : N - 1 - y));
    return Math.max(0, d);
  };
}

/** The sides of a PATH tile the line runs on through. */
export interface Arms {
  readonly up: boolean;
  readonly right: boolean;
  readonly down: boolean;
  readonly left: boolean;
}

/** The arms of the line through this tile, read from its neighbours. */
export function armsOf(at: TileAt): Arms {
  const on = (dr: number, dc: number): boolean => at(dr, dc) === TILE.PATH;
  return { up: on(-1, 0), right: on(0, 1), down: on(1, 0), left: on(0, -1) };
}

/**
 * Art pixels from a cell to the middle line of the path: 0.5 beside the middle,
 * growing outward. The line runs from the tile's centre to each side it goes on
 * through, so bends, forks and ends all come from one measure.
 */
export function lineReach(arms: Arms, x: number, y: number): number {
  const px = x - 7.5, py = y - 7.5;
  let d = Math.max(Math.abs(px), Math.abs(py));
  if (arms.up && py <= 0) d = Math.min(d, Math.abs(px));
  if (arms.down && py >= 0) d = Math.min(d, Math.abs(px));
  if (arms.left && px <= 0) d = Math.min(d, Math.abs(py));
  if (arms.right && px >= 0) d = Math.min(d, Math.abs(py));
  return d;
}

// ---------------------------------------------------------------------------
// Shade under standing things
// ---------------------------------------------------------------------------

/** Darkens one cell already painted, so a shadow keeps the stone under it. */
export function dim(grid: PixelGrid, x: number, y: number, k: number): void {
  const c = grid[y]?.[x];
  if (c) setPixel(grid, x, y, shade(c, k));
}

/** A flat oval shadow on whatever floor is already painted. */
export function footShade(grid: PixelGrid, cx: number, cy: number, rx: number, ry: number): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) dim(grid, x, y, 0.5);
}

// ---------------------------------------------------------------------------
// Spacing and the map's edge
// ---------------------------------------------------------------------------

/**
 * Whether a tile is the one of its neighbourhood to carry something special:
 * its number is higher than both neighbours' along the row. Two in a row can
 * never both be, so a long wall never shows the same niche side by side.
 */
export function standsOut(site: TileSite, salt: number): boolean {
  const n = (c: number): number => hash01(seedOf(site.row, c), salt);
  const own = n(site.col);
  return own > n(site.col - 1) && own > n(site.col + 1);
}

/**
 * Darkens a wall's top toward the map's rim: full light up to the last tile,
 * then falling away in steps with a ragged edge. The rim is two
 * tiles of solid wall, and lit in full it is the brightest thing on the screen.
 */
export function fadeRim(grid: PixelGrid, site: TileSite): void {
  const { at } = site;
  const left = at(0, -1) === undefined, right = at(0, 1) === undefined, up = at(-1, 0) === undefined, down = at(1, 0) === undefined;
  if (!left && !right && !up && !down) return;
  eachCap(site, (x, y) => {
    const out = Math.min(left ? x : N, right ? N - 1 - x : N, up ? y : N, down ? N - 1 - y : N);
    const d = out + 5 * drift(site.col * N + x, site.row * N + y, 4, 91);
    dim(grid, x, y, d < 6 ? 0.3 : d < 11 ? 0.45 : d < 16 ? 0.62 : 0.8);
  });
}

// ---------------------------------------------------------------------------
// The fill budget
// ---------------------------------------------------------------------------

/** The most rects a tile may cost to blit: one under the budget tiles.test.ts holds every map to. */
export const MOST_FILLS = 79;

/** A run of one colour in a row, and how many cells its rect holds with the same runs under it. */
interface Rect { x: number; y: number; w: number; h: number; c: string }

/** The rects a painted tile blits to, its commonest colour left out: the merge tile-kit.ts makes. */
function rectsOf(grid: PixelGrid): Rect[] {
  const counts = new Map<string, number>();
  for (const row of grid) for (const c of row) if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  let base = '', most = 0;
  for (const [c, n] of counts) if (n > most) { base = c; most = n; }
  const out: Rect[] = [];
  let above: (Rect | undefined)[] = [];
  for (const [y, row] of grid.entries()) {
    const here: (Rect | undefined)[] = [];
    for (let x = 0; x < row.length;) {
      const c = row[x]!;
      let end = x + 1;
      while (end < row.length && row[end] === c) end++;
      if (c && c !== base) {
        const up = above[x];
        const rect = up && up.w === end - x && up.c === c ? up : { x, y, w: end - x, h: 0, c };
        if (rect !== up) out.push(rect);
        rect.h++;
        here[x] = rect;
      }
      x = end;
    }
    above = here;
  }
  return out;
}

/** Paints a rect over with what stands beside it, on its left or, at the tile's edge, on its right. */
function dissolve(grid: PixelGrid, r: Rect): void {
  for (let y = r.y; y < r.y + r.h; y++) {
    const beside = grid[y]?.[r.x - 1] ?? grid[y]?.[r.x + r.w];
    if (beside) for (let x = r.x; x < r.x + r.w; x++) setPixel(grid, x, y, beside);
  }
}

/**
 * Holds a painter to the fill budget. Detail here follows noise over the whole
 * map, so now and then one tile draws an unlucky share of it; that tile loses
 * its smallest specks, a few at a time, until it fits. Most tiles pass as they are.
 */
export function thrifty(paint: TilePainter): TilePainter {
  return (grid, site) => {
    paint(grid, site);
    for (let pass = 0; pass < N; pass++) {
      const rects = rectsOf(grid);
      const over = rects.length + 1 - MOST_FILLS;
      if (over <= 0) return;
      rects.sort((a, b) => a.w * a.h - b.w * b.h || a.y - b.y || a.x - b.x);
      for (const r of rects.slice(0, over + 2)) dissolve(grid, r);
    }
  };
}
