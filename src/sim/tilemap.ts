/** Tile grid state. Pure, no DOM; renderers subscribe to change events. */

/**
 * Every tile a map can hold.
 *
 * The names are the forest's, and stay the forest's in every theme: TREE is a
 * stacked crate in the castle and a fungus cluster in the cavern, HUT is a
 * shrine. What a name pins down is the slot's rules — TREE is cover that burns,
 * HUT is cover that does not — and only the art changes per map. Renaming them
 * to something theme-neutral would cost every call site its meaning to buy a
 * word.
 *
 * SAPLING is that slot half grown: what burnt ground becomes on its way back to
 * TREE. See sim/regrowth.ts.
 *
 * PATH, MEADOW, FLOWERS and TALL_GRASS are forest ground that is walked over
 * like EMPTY. The three grass kinds burn to ash and grow back as what burned
 * ({@link isGrass}); a path is bare earth and does not. OAK is one quarter of a
 * 2x2 tree: cover like TREE, and it burns as a whole ({@link oakCells}). Only
 * the forest generator places them today (Alex's forest art round, 2026-12-24).
 */
export const TILE = {
  EMPTY: 0,
  ROCK: 1,
  WATER: 2,
  TREE: 3,
  ASH: 4,
  HUT: 5,
  SAPLING: 6,
  PATH: 7,
  MEADOW: 8,
  FLOWERS: 9,
  TALL_GRASS: 10,
  OAK: 11,
} as const;

export type TileId = (typeof TILE)[keyof typeof TILE];

export type TileGrid = TileId[][];

export type TileChangeListener = (r: number, c: number, oldTile: TileId, newTile: TileId) => void;

/**
 * Can a body stand here?
 *
 * A sapling is passable, and that is the whole point of it existing rather
 * than ash turning straight back into a tree. Cover coming back is a thing the
 * player should be able to see arriving and walk through — or burn — before it
 * closes the line they were shooting down.
 */
export const tilePassable = (t: TileId | undefined): boolean =>
  t === TILE.EMPTY || t === TILE.ASH || t === TILE.SAPLING
  || t === TILE.PATH || isGrass(t);

/**
 * Does this tile stop an arrow? Rock, trees, huts and oaks are tall enough to
 * catch one; water and every kind of ground are flown over. One home for the
 * question both runtimes ask at every shot, bounce and blast.
 */
export const tileStopsShots = (t: TileId | undefined): boolean =>
  t === TILE.ROCK || t === TILE.TREE || t === TILE.HUT || t === TILE.OAK;

/**
 * Ground that burns and grows back as itself: a light grass patch, flowers and
 * tall grass. Walked over, never solid, so a blast or a fire patch is what chars
 * it, never an arrow.
 */
export const isGrass = (t: TileId | undefined): boolean =>
  t === TILE.MEADOW || t === TILE.FLOWERS || t === TILE.TALL_GRASS;

/**
 * The four cells of the oak that holds (r, c), top-left first, or none when the
 * tile is not an oak. The generator keeps a ring of non-oak tiles around every
 * oak, so the quarter's own neighbours say which quarter it is.
 */
export function oakCells(map: TileMap, r: number, c: number): Array<readonly [number, number]> {
  if (map.get(r, c) !== TILE.OAK) return [];
  const top = map.get(r - 1, c) === TILE.OAK ? r - 1 : r;
  const left = map.get(r, c - 1) === TILE.OAK ? c - 1 : c;
  return [[top, left], [top, left + 1], [top + 1, left], [top + 1, left + 1]];
}

/**
 * Owns the tile grid and is the only mutation path for it. Renderers subscribe
 * to change/reset events so per-tile repaints know exactly what to redraw.
 */
export class TileMap {
  readonly rows: number;
  readonly cols: number;
  grid: TileGrid;
  private changeFns: TileChangeListener[] = [];
  private resetFns: (() => void)[] = [];

  constructor(rows: number, cols: number) {
    this.rows = rows;
    this.cols = cols;
    this.grid = Array.from({ length: rows }, () => new Array<TileId>(cols).fill(TILE.EMPTY));
  }

  get(r: number, c: number): TileId | undefined {
    return this.grid[r]?.[c];
  }

  set(r: number, c: number, tile: TileId): void {
    const row = this.grid[r];
    if (row === undefined || c < 0 || c >= this.cols) return;
    const old = row[c];
    if (old === undefined || old === tile) return;
    row[c] = tile;
    for (const fn of this.changeFns) fn(r, c, old, tile);
  }

  reset(grid: TileGrid): void {
    this.grid = grid;
    for (const fn of this.resetFns) fn();
  }

  onChange(fn: TileChangeListener): void {
    this.changeFns.push(fn);
  }

  onReset(fn: () => void): void {
    this.resetFns.push(fn);
  }
}
