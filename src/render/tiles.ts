/**
 * Tile rendering. Static tile art is painted once into an offscreen layer and
 * blitted per frame. Only water, tree flicker, and ash embers draw live on top.
 */

import type { MapKind } from '../sim/arena-map';
import { TILE, type TileId, type TileMap } from '../sim/tilemap';
import { BASTION_THEME } from './bastion-tiles';
import { CASTLE_THEME } from './castle-tiles';
import { CAVERN_THEME } from './cavern-tiles';
import {
  GRASS, WATER_BODY, paintFlowers, paintForestGround, paintForestRock, paintForestTree, paintMeadow, paintOak,
  paintPath, paintTallGrass, paintTallGrassFront, paintWater,
} from './forest-tiles';
import { MAZE_THEME } from './maze-tiles';
import { setPixel, pixelRect, pixelEllipse, pixelTriangleUp } from './pixel-grid';
import { TILE_GRID, paintTile, waterSpans, type AnimatedPalette, type TilePainters, type TileSite, type TileTheme } from './tile-kit';

/** Grid geometry the renderer needs. Injected so render code has no global config. */
export interface TileLayout {
  tileSize: number;
  hudHeight: number;
}

/** Adding a tile type means adding a painter here, not editing a loop. */
export const TILE_PAINTERS: TilePainters = {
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
  [TILE.ASH]: (grid, { seed }) => {
    // Charred ground, passable but scorched
    pixelRect(grid, 0, 0, 16, 16, '#141410');
    pixelRect(grid, 0, 0, 16, 1, '#100f0c');
    pixelRect(grid, 0, 0, 1, 16, '#100f0c');
    if (seed % 5 === 0) pixelRect(grid, (seed % 11) + 2, (seed % 9) + 2, 2, 2, '#1e1a10');
    if (seed % 7 === 0) pixelRect(grid, (seed % 9) + 4, (seed % 7) + 6, 2, 1, '#1e1a10');
    if (seed % 3 === 0) setPixel(grid, (seed % 12) + 3, (seed % 10) + 9, '#26221a');
    // What is left of the trunk that burned, on some tiles. Ash is where a
    // tree used to be, and nothing in the tile said so.
    if (seed % 4 === 2) {
      const sx = (seed % 8) + 4;
      pixelRect(grid, sx, 9, 2, 4, '#2a2018');
      pixelRect(grid, sx, 9, 2, 1, '#3a2c20');
    }
  },
  // Cover on its way back (sim/regrowth.ts): the TREE tile's silhouette at a
  // third the height, on ground still charred from what burned. Deliberately
  // small and dark — a player has to be able to tell at a glance that this is
  // something they can still walk through and still burn.
  [TILE.SAPLING]: (grid, { seed }) => {
    pixelRect(grid, 0, 0, 16, 16, '#141410');
    if (seed % 5 === 0) pixelRect(grid, (seed % 11) + 2, (seed % 9) + 2, 2, 2, '#1e1a10');
    pixelRect(grid, 7, 11, 2, 4, '#4a3a1e');
    pixelEllipse(grid, 8, 10, 3, 2.5, '#1e7a1e');
    pixelEllipse(grid, 7, 9, 1.5, 1.5, '#27962a');
  },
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

const FOREST_PALETTE: AnimatedPalette = {
  waterBase: [WATER_BODY, '#2356a0'],
  waterRipple: ['#2d62b0', '#1a3e7a'],
  treeFlicker: (a) => `rgba(80,200,80,${a.toFixed(2)})`,
};

const FOREST_THEME: TileTheme = {
  tiles: TILE_PAINTERS,
  // The front blades of tall grass, over a walker's feet.
  tops: { [TILE.TALL_GRASS]: (grid, { seed }) => paintTallGrassFront(grid, seed) },
  live: FOREST_PALETTE,
};

/** Each map's art, one row per MapKind. */
const THEMES: Record<MapKind, TileTheme> = {
  forest: FOREST_THEME,
  castle: CASTLE_THEME,
  maze: MAZE_THEME,
  cavern: CAVERN_THEME,
  bastion: BASTION_THEME,
};

/** One part of every map's theme, as a table by map. */
const partOf = <K extends keyof TileTheme>(part: K): Record<MapKind, TileTheme[K]> => ({
  forest: THEMES.forest[part],
  castle: THEMES.castle[part],
  maze: THEMES.maze[part],
  cavern: THEMES.cavern[part],
  bastion: THEMES.bastion[part],
});

/** Which painter table draws each map's tiles. */
export const TILE_THEMES = partOf('tiles');

/** What each map draws in front of the bodies (StaticTileLayer.tops). */
export const TILE_TOP_THEMES = partOf('tops');

/** Each map's live colours. */
export const ANIMATED_THEMES = partOf('live');

/**
 * Offscreen canvas holding the static art of every tile. Repaints only what a
 * TileMap change invalidates. The per-frame cost is a single drawImage.
 */
export class StaticTileLayer {
  readonly canvas: HTMLCanvasElement;
  /**
   * What a tile shows in front of the bodies standing on it: the front blades
   * of tall grass over a walker's feet. Drawn by `drawTops` after the bodies.
   */
  readonly tops: HTMLCanvasElement;
  private map: TileMap;
  private layout: TileLayout;
  private g: CanvasRenderingContext2D | null;
  private topG: CanvasRenderingContext2D | null;
  private painters: TilePainters;
  private topPainters: TilePainters;

  constructor(
    map: TileMap,
    layout: TileLayout,
    painters: TilePainters = TILE_PAINTERS,
    topPainters: TilePainters = {},
  ) {
    this.map = map;
    this.layout = layout;
    this.painters = painters;
    this.topPainters = topPainters;
    this.canvas = document.createElement('canvas');
    this.canvas.width = map.cols * layout.tileSize;
    this.canvas.height = map.rows * layout.tileSize;
    this.g = this.canvas.getContext('2d');
    this.tops = document.createElement('canvas');
    this.tops.width = this.canvas.width;
    this.tops.height = this.canvas.height;
    this.topG = this.tops.getContext('2d');
    map.onReset(() => this.repaintAll());
    // Hut art depends on neighbours, so repaint the 3x3 window around a change.
    map.onChange((r, c) => this.repaintWindow(r, c));
  }

  repaintAll(): void {
    for (let r = 0; r < this.map.rows; r++)
      for (let c = 0; c < this.map.cols; c++) this.paintTile(r, c);
  }

  /**
   * Switches which art draws this map's tiles, for a layer built once at
   * startup rather than per match, single player's own tileLayer. A repaint
   * is not optional here: without one the canvas keeps showing the old theme
   * until the next unrelated tile change happens to touch it.
   */
  setPainters(painters: TilePainters, topPainters: TilePainters = {}): void {
    this.usePainters(painters, topPainters);
    this.repaintAll();
  }

  /**
   * The same swap without the repaint, for a caller that is about to cause
   * one anyway. Regenerating a map resets the TileMap right after choosing a
   * theme, and that reset repaints everything; going through setPainters
   * there would paint all 693 tiles twice for one map.
   */
  usePainters(painters: TilePainters, topPainters: TilePainters = {}): void {
    this.painters = painters;
    this.topPainters = topPainters;
  }

  repaintWindow(r: number, c: number): void {
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < this.map.rows && nc >= 0 && nc < this.map.cols) this.paintTile(nr, nc);
      }
  }

  paintTile(r: number, c: number): void {
    const ts = this.layout.tileSize, x = c * ts, y = r * ts;
    this.g?.clearRect(x, y, ts, ts);
    this.topG?.clearRect(x, y, ts, ts);
    const tile = this.map.get(r, c);
    if (tile === undefined) return;
    const site: TileSite = { seed: r * 97 + c * 31, row: r, col: c, at: (dr, dc) => this.map.get(r + dr, c + dc) };
    const painter = this.painters[tile];
    if (painter && this.g) paintTile(this.g, x, y, ts, painter, site);
    const top = this.topPainters[tile];
    if (top && this.topG) paintTile(this.topG, x, y, ts, top, site);
  }

  draw(target: CanvasRenderingContext2D): void {
    target.drawImage(this.canvas, 0, this.layout.hudHeight);
  }

  /** The tops layer, after the bodies, so tall grass stands in front of feet. */
  drawTops(target: CanvasRenderingContext2D): void {
    target.drawImage(this.tops, 0, this.layout.hudHeight);
  }
}

interface AnimatedTile {
  x: number;
  y: number;
  seed: number;
}

/** A pool tile, with the open water in each of its art rows, as [from, to) columns. */
interface PoolTile extends AnimatedTile {
  spans: readonly (readonly [number, number])[];
}

/** One rect per run of rows that are open water between the same two columns, in canvas px. */
function fillSpans(target: CanvasRenderingContext2D, { x, y, spans }: PoolTile, px: number): void {
  for (let row = 0; row < spans.length;) {
    const [from, to] = spans[row]!, first = row;
    while (row < spans.length && spans[row]![0] === from && spans[row]![1] === to) row++;
    if (to > from) target.fillRect(x + from * px, y + first * px, (to - from) * px, (row - first) * px);
  }
}

/** A ripple two canvas pixels high, as much of it as lies on the open water of both rows it touches. */
function ripple(target: CanvasRenderingContext2D, { x, y, spans }: PoolTile, px: number, dx: number, dy: number, w: number): void {
  const rows = [spans[Math.floor(dy / px)]!, spans[Math.floor((dy + 1) / px)]!];
  const from = Math.max(dx, ...rows.map((s) => s[0] * px)), to = Math.min(dx + w, ...rows.map((s) => s[1] * px));
  if (to > from) target.fillRect(x + from, y + dy, to - from, 2);
}

/**
 * Live pass for the few tiles that animate. Keeps flat coordinate lists, so the
 * per-frame loop touches only animated tiles, never the whole grid.
 */
export class AnimatedTileOverlay {
  // Keyed by cell so one changed tile is one delete and one insert. These were
  // arrays rebuilt in full on every change; see the constructor.
  private water = new Map<number, PoolTile>();
  private trees = new Map<number, AnimatedTile>();
  private ash = new Map<number, AnimatedTile>();
  private map: TileMap;
  private layout: TileLayout;
  private palette: AnimatedPalette;

  constructor(map: TileMap, layout: TileLayout, palette: AnimatedPalette = FOREST_PALETTE) {
    this.map = map;
    this.layout = layout;
    this.palette = palette;
    map.onReset(() => this.rebuild());
    // Per changed tile, not per change. This was `() => this.rebuild()`, a full
    // rows x cols rescan for every single tile written — and TileMap.set fires
    // the callback once per tile, so a mass terrain event cost changes x area.
    // The boss entrance turns every TREE to ASH in one frame. StaticTileLayer
    // above already takes the coordinates it is handed; this now does too.
    map.onChange((r, c, old, tile) => {
      this.listFor(old)?.delete(this.cellOf(r, c));
      this.seat(r, c, tile);
      // A pond's shore follows which neighbours are water, so a tile turning to
      // or from water re-seats the water around it.
      if ((old === TILE.WATER) !== (tile === TILE.WATER))
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const)
          if (this.map.get(r + dr, c + dc) === TILE.WATER) this.seat(r + dr, c + dc, TILE.WATER);
    });
  }

  rebuild(): void {
    this.water.clear();
    this.trees.clear();
    this.ash.clear();
    for (let r = 0; r < this.map.rows; r++)
      for (let c = 0; c < this.map.cols; c++) this.seat(r, c, this.map.get(r, c));
  }

  /** Stable identity for a cell, so a tile can be found again to remove it. */
  private cellOf(r: number, c: number): number {
    return r * this.map.cols + c;
  }

  /** Which list a tile animates in, or null if it does not animate at all. */
  private listFor(tile: TileId | undefined): Map<number, AnimatedTile> | null {
    if (tile === TILE.WATER) return this.water;
    if (tile === TILE.TREE) return this.trees;
    if (tile === TILE.ASH) return this.ash;
    return null;
  }

  /** Records a cell in the list its tile animates in, if it animates. */
  private seat(r: number, c: number, tile: TileId | undefined): void {
    const ts = this.layout.tileSize, cell = this.cellOf(r, c);
    const seat: AnimatedTile = { x: c * ts, y: r * ts + this.layout.hudHeight, seed: r * 97 + c * 31 };
    if (tile === TILE.WATER) this.water.set(cell, { ...seat, spans: waterSpans((dr, dc) => this.map.get(r + dr, c + dc)) });
    else this.listFor(tile)?.set(cell, seat);
  }

  /**
   * Switches which colours the live pass animates with. No rebuild needed:
   * draw() reads the palette fresh every call, rebuild() only maintains the
   * water/trees/ash coordinate lists, which do not depend on it.
   */
  setPalette(palette: AnimatedPalette): void {
    this.palette = palette;
  }

  draw(target: CanvasRenderingContext2D, t: number, phase: boolean): void {
    const px = this.layout.tileSize / TILE_GRID;
    const [base0, base1] = this.palette.waterBase;
    const [ripple0, ripple1] = this.palette.waterRipple;
    // Water: phase-flipped base plus three ripple bands per tile
    target.fillStyle = phase ? base0 : base1;
    for (const w of this.water.values()) fillSpans(target, w, px);
    target.fillStyle = phase ? ripple0 : ripple1;
    for (const w of this.water.values()) {
      const wp = t * 1.8 + (w.seed % 10) * 0.7;
      ripple(target, w, px, 4 + Math.round(2*Math.sin(wp)),      8  + Math.round(Math.sin(wp*0.7)),    11);
      ripple(target, w, px, 18 + Math.round(2*Math.sin(wp+1.5)), 17 + Math.round(Math.sin(wp*0.9+.5)), 8);
      ripple(target, w, px, 7 + Math.round(2*Math.sin(wp+2.8)),  23 + Math.round(Math.sin(wp*0.6+1)),  13);
    }
    // Tree slot's flicker: a canopy highlight in the forest, ember glow elsewhere
    for (const tr of this.trees.values()) {
      const tfl = 0.7 + 0.3 * Math.sin(t * 2.5 + tr.seed * 0.8);
      target.fillStyle = this.palette.treeFlicker(tfl * 0.18);
      target.beginPath();
      target.arc(tr.x + 14, tr.y + 10, 5, 0, Math.PI * 2);
      target.fill();
    }
    // Ash embers, slowly fading orange dots
    for (const a of this.ash.values()) {
      const emb = 0.12 + 0.10 * Math.sin(t * 1.5 + a.seed * 0.6);
      target.fillStyle = `rgba(160,60,0,${emb.toFixed(2)})`;
      target.fillRect(a.x + (a.seed % 20) + 4, a.y + (a.seed % 18) + 5, 2, 2);
    }
  }
}

/**
 * The vignette gradient never changes for a fixed-size canvas, so bake it once.
 * The canvas is full size with only the below-HUD region filled, so geometry
 * and blit offset match a direct gradient fill exactly.
 */
export function makeVignette(width: number, height: number, hudHeight: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const g = cv.getContext('2d');
  if (g) {
    // Keyed to the diagonal, not the height. Height alone works only while the
    // arena stays near its shipped 1.47:1 — the outer radius has to reach the
    // side edges, and at 1.84:1 `height * 0.80` stops 150px short of them,
    // leaving a hard black band down each side rather than a fade. The ratios
    // are chosen to reproduce the shipped 1056x720 within a pixel: 255.6 and
    // 575.1 against the 252 and 576 they replace.
    const reach = Math.hypot(width, height);
    const vg = g.createRadialGradient(
      width / 2, height / 2, reach * 0.20,
      width / 2, height / 2, reach * 0.45);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.52)');
    g.fillStyle = vg;
    g.fillRect(0, hudHeight, width, height - hudHeight);
  }
  return cv;
}
