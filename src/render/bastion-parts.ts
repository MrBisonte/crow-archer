/**
 * What both bastion looks are built with: ground that flows across tile
 * borders, the reading of which rock is a rampart and which is loose rubble,
 * and the stamping of an object larger than its marks onto that ground.
 *
 * Nothing here holds a colour. A look hands its own palette in, so either look
 * can be deleted without a change to this file.
 */

import { TILE, type TileId } from '../sim/tilemap';
import { makePixelGrid, pixelRect, setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import {
  FRONT_ROWS, hash01, pick, QUARTERS, quarterOf, TILE_GRID, type TileAt, type TilePainter, type TileSite,
} from './tile-kit';

/** Art pixels per tile side. */
const N = TILE_GRID;

// ---------------------------------------------------------------------------
// Patterns larger than one tile
// ---------------------------------------------------------------------------

/** One number for a point of a lattice, the same whichever tile asks for it. */
export const latticeSeed = (x: number, y: number): number => Math.imul(x, 73856093) ^ Math.imul(y, 19349663);

/**
 * Reads a value in [0, 1) at a cell of the tile, or of a neighbour up to REACH
 * cells beyond the border.
 */
export type CellField = (x: number, y: number) => number;

/** How far past the tile's border a field may be read: half a tile, where the next centre is. */
const REACH = N / 2;

/** Whether a field can be read at a cell. */
export const readable = (x: number, y: number): boolean => Math.min(x, y) >= -REACH && Math.max(x, y) < N + REACH;

const ease = (t: number): number => t * t * (3 - 2 * t);

/**
 * Soft noise over the whole map, read at this tile's cells. `stretch` widens a
 * lump along the row, for marks that run the way the assault walks. Its lattice
 * is fixed to the map and not to the tile, so a stain crosses a border unbroken.
 */
export function mapNoise(site: TileSite, size: number, salt: number, stretch = 1): CellField {
  const w = size * stretch;
  const x0 = Math.floor((site.col * N - REACH) / w), y0 = Math.floor((site.row * N - REACH) / size);
  const across = Math.ceil((N + 2 * REACH) / w) + 2, down = Math.ceil((N + 2 * REACH) / size) + 2;
  const knots = Array.from({ length: down }, (_, j) =>
    Array.from({ length: across }, (_, i) => hash01(latticeSeed(x0 + i, y0 + j), salt)));
  return (x, y) => {
    const u = (site.col * N + x) / w - x0, v = (site.row * N + y) / size - y0;
    const i = Math.floor(u), j = Math.floor(v), fx = ease(u - i), fy = ease(v - j);
    const near = knots[j]!, far = knots[j + 1]!;
    return (near[i]! * (1 - fx) + near[i + 1]! * fx) * (1 - fy) + (far[i]! * (1 - fx) + far[i + 1]! * fx) * fy;
  };
}

/** A slow curve along a row or a column, in [0, 1), the same for every tile it crosses. */
export function wander(along: number, size: number, salt: number): number {
  const i = Math.floor(along / size), e = ease(along / size - i);
  return hash01(latticeSeed(i, salt), 9) * (1 - e) + hash01(latticeSeed(i + 1, salt), 9) * e;
}

/** The tones of bare ground: the body, a stain either way, and an old rut with its lit lower lip. */
export interface GroundTones {
  readonly base: string;
  readonly dark: string;
  readonly light: string;
  readonly rut: string;
  readonly rutLit: string;
}

/** Bare ground with two soft tones of stain, longer than they are deep, across tile borders. */
export function stainedGround(grid: PixelGrid, site: TileSite, t: GroundTones): void {
  const stain = mapNoise(site, 9, 1, 1.6), grain = mapNoise(site, 4, 2, 1.5);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const n = stain(x, y) * 0.75 + grain(x, y) * 0.25;
      setPixel(grid, x, y, n < 0.36 ? t.dark : n > 0.64 ? t.light : t.base);
    }
}

/** Height in art pixels of the strip each pair of old wheel marks wanders in, and the gap between its wheels. */
const FURROW_STRIP = 44, AXLE = 7;

/**
 * Pairs of old wheel marks running the way the siege comes, east to west. Each
 * pair wanders over many tiles and fades out where the ground was trampled.
 */
export function furrows(grid: PixelGrid, site: TileSite, t: GroundTones): void {
  const fade = mapNoise(site, 26, 3, 2);
  const first = Math.floor((site.row * N - AXLE - 1) / FURROW_STRIP) - 1;
  for (let strip = first; strip < first + 4; strip++)
    for (let x = 0; x < N; x++) {
      const y = Math.round(strip * FURROW_STRIP + 10 + wander(site.col * N + x, 38, strip) * 24) - site.row * N;
      if (fade(x, Math.max(0, Math.min(N - 1, y))) < 0.56) continue;
      for (const wheel of [y, y + AXLE]) {
        if (wheel < 0 || wheel >= N) continue;
        setPixel(grid, x, wheel, t.rut);
        setPixel(grid, x, wheel + 1, t.rutLit);
      }
    }
}

/** Whether a tile is walked on, so ground runs under it and marks may spill onto it. */
const isOpen = (t: TileId | undefined): boolean =>
  t !== undefined && t !== TILE.ROCK && t !== TILE.HUT && t !== TILE.TREE && t !== TILE.OAK && t !== TILE.WATER;

/**
 * How far inside a patch each cell lies: above 0.5 is in it. The value blends
 * between tile centres, so the outline of a patch is a curve that ignores the
 * tiles, and both sides of a border work out the same curve.
 *
 * Something solid beside the patch counts as whatever ground is nearest to it,
 * so a patch runs up to a wall instead of shrinking from it.
 */
export function patchField(at: TileAt, inPatch: (t: TileId | undefined) => boolean): CellField {
  const kind = (dr: number, dc: number): TileId | undefined => {
    for (const [r, c] of [[dr, dc], [0, dc], [dr, 0]] as const) if (isOpen(at(r, c))) return at(r, c);
    return at(0, 0);
  };
  const inside = [-1, 0, 1].map((dr) => [-1, 0, 1].map((dc) => (inPatch(kind(dr, dc)) ? 1 : 0)));
  return (x, y) => {
    const u = (x + 0.5 - N / 2) / N, v = (y + 0.5 - N / 2) / N;
    const near = inside[1]!, far = inside[v < 0 ? 0 : 2]!, c = u < 0 ? 0 : 2, fu = Math.abs(u), fv = Math.abs(v);
    return (near[1]! * (1 - fu) + near[c]! * fu) * (1 - fv) + (far[1]! * (1 - fu) + far[c]! * fu) * fv;
  };
}

/** `patchField` with its outline made ragged: the noise is the map's, so the outline still joins across a border. */
export function raggedPatch(site: TileSite, inPatch: (t: TileId | undefined) => boolean, salt: number, rough: number): CellField {
  const inside = patchField(site.at, inPatch), ragged = mapNoise(site, 4, salt);
  return (x, y) => inside(x, y) + (ragged(x, y) - 0.5) * rough;
}

/** Whether any of the nine tiles in reach is of a kind, so a painter may skip a layer it cannot show. */
export function inReach(at: TileAt, test: (t: TileId | undefined) => boolean): boolean {
  return [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => test(at(dr, dc))));
}

/** Paints one small mark with its corner at (x, y); `seed` is the mark's own. */
export type MarkPainter = (grid: PixelGrid, x: number, y: number, seed: number) => void;

/**
 * Scatters marks from this tile and the eight around it, each clipped at the
 * border, so a stone or a print may lie across two tiles. Marks start only on
 * open ground.
 */
export function scatterMarks(grid: PixelGrid, site: TileSite, salt: number, perTile: number, mark: MarkPainter): void {
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if ((dr !== 0 || dc !== 0) && !isOpen(site.at(dr, dc))) continue;
      const seed = latticeSeed(site.col + dc, site.row + dr);
      const count = Math.floor(perTile + hash01(seed, salt));
      for (let i = 0; i < count; i++) {
        const s = seed + i * 7919;
        mark(grid, dc * N + pick(s, salt + 1, N), dr * N + pick(s, salt + 2, N), Math.imul(s, 31) + salt);
      }
    }
}

// ---------------------------------------------------------------------------
// Rock: rampart or rubble
// ---------------------------------------------------------------------------

/** Rock, or beyond the map, where the rim wall goes on. */
const isMass = (t: TileId | undefined): boolean => t === undefined || t === TILE.ROCK;

/**
 * Whether the rock on this tile is part of a rampart. The generator builds
 * walls two tiles thick, or one thick along the edge of the map, and scatters
 * loose rock one tile at a time: rock that fills any 2x2 block is a rampart.
 */
export function isRampart(at: TileAt): boolean {
  return [-1, 1].some((dr) => [-1, 1].some((dc) => isMass(at(dr, 0)) && isMass(at(0, dc)) && isMass(at(dr, dc))));
}

/**
 * Which piece of gear stands on a rampart tile, or null for most of them. The
 * barriers stand on the same tiles of every map, so these salts were searched
 * for a spread that puts gear on all three sections and no two alike in a row.
 */
export function rampartGear(seed: number, pieces: number): number | null {
  return pick(seed, 457, 5) < 2 ? pick(seed, 458, pieces) : null;
}

/** The sides of a rampart tile where the wall ends and ground begins. */
export interface RampartSides {
  readonly top: boolean;
  readonly right: boolean;
  /** Ground below: this side shows the wall's front face. */
  readonly bottom: boolean;
  readonly left: boolean;
}

/** Which sides of a rampart tile are open. Loose rubble against a wall leaves that side open. */
export function rampartSides(at: TileAt): RampartSides {
  const goesOn = (dr: number, dc: number): boolean => {
    if (!isMass(at(dr, dc))) return false;
    const flanks: readonly (readonly [number, number])[] = dr === 0 ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]];
    return flanks.some(([r, c]) => isMass(at(r, c)) && isMass(at(dr + r, dc + c)));
  };
  return { top: !goesOn(-1, 0), right: !goesOn(0, 1), bottom: !goesOn(1, 0), left: !goesOn(0, -1) };
}

// ---------------------------------------------------------------------------
// Shadow and stamps
// ---------------------------------------------------------------------------

/** Darkens a cell already painted, so what lies there still shows in the shadow. */
export function shadeCell(grid: PixelGrid, x: number, y: number, k: number): void {
  const c = grid[y]?.[x];
  if (c) setPixel(grid, x, y, shadeHex(c, k));
}

function shadeRect(grid: PixelGrid, x0: number, y0: number, w: number, h: number, k: number): void {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) shadeCell(grid, x, y, k);
}

/** How dark a wall's shadow is, how dark its thin end is, and how dark the line where a wall meets lit ground. */
const CAST = 0.6, CAST_END = 0.8, CONTACT = 0.78;

/**
 * The shadow a rampart throws on the ground beside it. Light comes from the
 * upper left, so it falls below a wall and to its right; the lit side keeps
 * only a thin contact line. The ground sees one tile of rock and not how thick
 * the wall is, so rock that runs past this tile both ways casts the full
 * shadow, and rock that ends here, or a pair of loose stones, a short soft one.
 */
export function castWallShadow(grid: PixelGrid, at: TileAt): void {
  const run = (cells: readonly (readonly [number, number])[]): number => cells.filter(([r, c]) => at(r, c) === TILE.ROCK).length;
  const beside = (dr: number, dc: number): number =>
    at(dr, dc) !== TILE.ROCK ? 0 : dr === 0 ? run([[-1, dc], [1, dc]]) : run([[dr, -1], [dr, 1]]);
  const over = beside(-1, 0), left = beside(0, -1), above = over === 0 ? 0 : over + 2;
  if (above) shadeRect(grid, 0, 0, N, above, over === 2 ? CAST : (CAST + CAST_END) / 2);
  if (left === 2) shadeRect(grid, 0, above, 4, N - above, CAST);
  if (left === 1) shadeRect(grid, 0, above, 2, N - above, CAST_END);
  if (beside(0, 1) === 2) shadeRect(grid, N - 1, 0, 1, N, CONTACT);
  if (beside(1, 0) === 2) shadeRect(grid, 0, N - 1, N, 1, CONTACT);
}

/** Marks the cells of a drawing where its shadow falls; `stamp` paints them in the look's own shadow tone. */
export const SHADOW = '%';

/**
 * Copies a drawing onto the ground already painted, its corner at (ox, oy).
 * Empty cells keep the ground. Shadow cells take the one tone `shadow`: a
 * shadow that followed every stain under it would cost a fill for each.
 */
export function stamp(grid: PixelGrid, art: PixelGrid, ox: number, oy: number, shadow: string): void {
  art.forEach((row, y) => row.forEach((c, x) => {
    if (c) setPixel(grid, x + ox, y + oy, c === SHADOW ? shadow : c);
  }));
}

/** A drawing written as rows of letters, one colour a letter; a dot is empty and `%` is shadow. */
export function sketch(rows: readonly string[], ink: Readonly<Record<string, string>>): PixelGrid {
  const g = makePixelGrid(Math.max(...rows.map((r) => r.length)), rows.length);
  rows.forEach((row, y) => [...row].forEach((k, x) => {
    const c = k === SHADOW ? SHADOW : ink[k];
    if (c) setPixel(g, x, y, c);
  }));
  return g;
}

/** Keeps each drawing a builder makes, by its number, so a map repaint builds every variant once. */
export function memoArt(build: (variant: number) => PixelGrid): (variant: number) => PixelGrid {
  const made = new Map<number, PixelGrid>();
  return (variant) => {
    const known = made.get(variant);
    if (known) return known;
    const art = build(variant);
    made.set(variant, art);
    return art;
  };
}

// ---------------------------------------------------------------------------
// Tall grass and soot
// ---------------------------------------------------------------------------

/** The tones of a clump of stalks. */
export interface StalkTones {
  readonly back: string;
  readonly body: string;
  readonly lit: string;
  readonly head: string;
}

/** Where a clump of stalks roots, as [x, bottom row]; jittered by seed. */
const CLUMPS: readonly (readonly [number, number])[] = [[4, 7], [12, 6], [8, 11], [14, 13], [3, 15]];

/** Clumps of tall stalks bent by the wind, a seed head on the tallest. */
export function stalks(grid: PixelGrid, seed: number, t: StalkTones): void {
  CLUMPS.forEach(([cx, base], i) => {
    const x = cx + pick(seed, 110 + i, 3) - 1, h = 5 + pick(seed, 100 + i, 3);
    pixelRect(grid, x - 1, base - h + 2, 1, h - 1, t.body);
    pixelRect(grid, x, base - h + 1, 1, h, t.lit);
    pixelRect(grid, x + 1, base - h + 3, 1, h - 2, t.back);
    pixelRect(grid, x + 1, base - h, 1, 2, t.head);
    pixelRect(grid, x - 2, base - h + 1, 1, 2, t.head);
  });
}

/** The stalks in front of a walker's feet: three short clumps along the bottom edge, never as high as a body. */
export function stalksFront(grid: PixelGrid, seed: number, t: StalkTones): void {
  for (let i = 0; i < 3; i++) {
    const x = 2 + i * 5 + pick(seed, 140 + i, 2), h = 3 + pick(seed, 150 + i, FRONT_ROWS - 3);
    pixelRect(grid, x - 1, N - h + 2, 1, h - 2, t.body);
    pixelRect(grid, x, N - h + 1, 1, h - 1, t.lit);
    pixelRect(grid, x + 1, N - h + 2, 1, h - 2, t.back);
    setPixel(grid, x + 1, N - h, t.head);
  }
}

/** The tones of soot on burnt ground, and of the ash flecks over it. */
export interface SootTones {
  readonly soot: string;
  readonly deep: string;
  readonly ash: string;
}

/** Soot over ground already painted, thin toward the tile's edges so the ground shows between burnt tiles. */
export function sootOver(grid: PixelGrid, site: TileSite, t: SootTones): void {
  const soot = mapNoise(site, 5, 12);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const edge = Math.min(x, y, N - 1 - x, N - 1 - y);
      if (soot(x, y) + edge * 0.12 > 0.42) setPixel(grid, x, y, soot(x, y) > 0.6 ? t.deep : t.soot);
    }
  for (let i = 0; i < 3; i++) pixelRect(grid, 2 + pick(site.seed, 160 + i, 11), 3 + pick(site.seed, 164 + i, 10), 2, 1, t.ash);
}

// ---------------------------------------------------------------------------
// The tower
// ---------------------------------------------------------------------------

/**
 * Which of a look's towers stands here, the same for all four of its tiles.
 * Counted from the row and not hashed: the towers stand in one file down the
 * west side, so neighbours in it always differ, where a hash may repeat.
 */
export function towerLook(site: TileSite, looks: number): number {
  const q = quarterOf(site.at, TILE.HUT);
  return (site.row - (q === 'bottomLeft' || q === 'bottomRight' ? 1 : 0) + looks) % looks;
}

/** Stamps the quarter of a 32x32 drawing that stands on this tile. */
export function stampQuarter(grid: PixelGrid, whole: PixelGrid, at: TileAt, kind: TileId, shadow: string): void {
  const i = QUARTERS.indexOf(quarterOf(at, kind));
  stamp(grid, whole, i % 2 === 1 ? -N : 0, i > 1 ? -N : 0, shadow);
}

/** A rect filled in one tone with its top row lit and its bottom row in shade: one dressed block or board. */
export function block(grid: PixelGrid, x: number, y: number, w: number, h: number, body: string, lit: string, shade: string): void {
  pixelRect(grid, x, y, w, h, body);
  pixelRect(grid, x, y, w, 1, lit);
  pixelRect(grid, x, y + h - 1, w, 1, shade);
}

// ---------------------------------------------------------------------------
// The fill budget
// ---------------------------------------------------------------------------

/** Most rects one tile may cost to blit; the shared tile test refuses 80. */
export const FILL_LIMIT = 78;

/** Whether a row holds one colour from `x` to `end` and another on either side: exactly one run. */
function isRun(row: readonly (string | null)[] | undefined, x: number, end: number): boolean {
  if (!row || row[x - 1] === row[x] || row[end] === row[x]) return false;
  for (let i = x + 1; i < end; i++) if (row[i] !== row[x]) return false;
  return true;
}

/** How many rects the blit in tile-kit.ts needs for a grid: a run repeated on the row below is one rect. */
export function fillsOf(grid: PixelGrid): number {
  const cells = new Map<string | null, number>();
  for (const c of grid.flat()) cells.set(c, (cells.get(c) ?? 0) + 1);
  const base = [...cells].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  let fills = 1;
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const c = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === c) end++;
      const above = grid[y - 1];
      if (c !== base && !(above?.[x] === c && isRun(above, x, end))) fills++;
      x = end;
    }
  });
  return fills;
}

/** What a look's walked and standing tiles are painted over. */
export interface GroundArt {
  /** The ground with room left on it for an object. */
  readonly bed: TilePainter;
  /** The ground with all its small marks. */
  readonly open: TilePainter;
  /** One flat tone of that ground, for a tile that would cost too many rects. */
  readonly plain: string;
}

/**
 * The two wrappers every walked or standing tile goes through, so a wall's
 * shadow falls on all of them alike. Over the fill budget, open ground gives up
 * its small marks, and an object the stains under it, never a part of itself.
 */
export function groundedArt({ bed, open, plain }: GroundArt): { standing: (paint: TilePainter) => TilePainter; walked: TilePainter } {
  const over = (ground: TilePainter, paint: TilePainter): TilePainter => (grid, site) => {
    ground(grid, site);
    paint(grid, site);
    castWallShadow(grid, site.at);
  };
  const flat: TilePainter = (grid) => pixelRect(grid, 0, 0, N, N, plain);
  const within = (rich: TilePainter, plainer: TilePainter): TilePainter => (grid, site) => {
    rich(grid, site);
    if (fillsOf(grid) > FILL_LIMIT) plainer(grid, site);
  };
  const nothing: TilePainter = () => {};
  return {
    walked: within(over(open, nothing), over(bed, nothing)),
    standing: (paint) => within(over(bed, paint), over(flat, paint)),
  };
}
