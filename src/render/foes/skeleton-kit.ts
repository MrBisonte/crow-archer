/**
 * What the skeleton and the rat share: the palette letters, the two painting
 * primitives, the grid cache, the canvas blit, and the pose a contact
 * attacker is in.
 *
 * The rat is a skeleton in the simulation (`spawnSkeleton('rat')`): it walks
 * the same path, touches the player the same way and dies the same way. So
 * the two posed foes read one runtime state through one set of rules, and
 * only their drawings differ (`./skeletons.ts`, `./rats.ts`).
 */

import { makePixelGrid, pixelRect, setPixel, type PixelGrid } from '../pixel-grid';
import { spriteCanvas, spriteFlashCanvas } from '../pixel-sprite';
import { poseKey, release, windup, NO_ATTACK, RELEASE_POSE_SECS, type Attack, type Pose } from '../pose';
import type { Tint } from '../heroes/hero-art';

/** One letter per tone. `.` in a stamp is transparent. */
export type Palette = Readonly<Record<string, string>>;

/**
 * The colour a stamp letter with no palette entry is painted in.
 *
 * Loud on purpose: a typo in a stamp shows as a magenta cell on the sheet,
 * and the tests fail on any grid that contains it, so nothing throws at draw
 * time and nothing goes missing silently.
 */
export const MISSING = '#FF00FF';

/** A point in grid cells. */
export interface Cell { readonly x: number; readonly y: number }

/** Stamps letter rows into the grid with the top-left at (x, y). */
export function stamp(g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette): void {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch !== '.') setPixel(g, x + dx, y + dy, pal[ch] ?? MISSING);
    }
  });
}

/** Letter rows turned a quarter counter-clockwise: the top of the drawing ends up on the left. */
export function turnLeft(rows: readonly string[]): string[] {
  const w = Math.max(...rows.map((r) => r.length));
  const out: string[] = [];
  for (let x = w - 1; x >= 0; x--) out.push(rows.map((r) => r[x] ?? '.').join(''));
  return out;
}

/**
 * A straight rod from `a` to `b`, two cells thick: the lit tone along its
 * upper-left edge and `dark` along the lower-right.
 *
 * Two cells is the floor here for the reason `THIN` is in the aura module:
 * the canvas only ever scales down, and a one-cell line arrives as dashes. A
 * square brush rather than a horizontal run keeps it two thick at any angle.
 */
export function rod(g: PixelGrid, a: Cell, b: Cell, lit: string, dark: string): void {
  const pts = line(a, b);
  for (const p of pts) pixelRect(g, p.x, p.y, 2, 2, dark);
  for (const p of pts) setPixel(g, p.x, p.y, lit);
}

/** The cells of a line from `a` to `b`, inclusive, one per step on the long axis. */
export function line(a: Cell, b: Cell): Cell[] {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
  const out: Cell[] = [];
  for (let i = 0; i <= n; i++) {
    out.push({ x: Math.round(a.x + ((b.x - a.x) * i) / n), y: Math.round(a.y + ((b.y - a.y) * i) / n) });
  }
  return out;
}

/** A point `len` cells from `from` at `angle` radians (0 is +x, positive turns down). */
export const reach = (from: Cell, angle: number, len: number): Cell => ({
  x: Math.round(from.x + Math.cos(angle) * len),
  y: Math.round(from.y + Math.sin(angle) * len),
});

/** A fresh grid of the given size. */
export const blank = (s: { readonly w: number; readonly h: number }): PixelGrid => makePixelGrid(s.w, s.h);

/**
 * A grid builder wrapped in a module-level cache keyed by everything that
 * varies: the kind and the pose.
 *
 * `stamps.get` returns a cached canvas without calling its painter, so a grid
 * built per frame is built and thrown away every frame. See `CLAUDE.md`.
 */
export function memoFoe<K extends string>(
  build: (pose: Pose, kind: K) => PixelGrid,
): (pose: Pose, kind: K) => PixelGrid {
  const cache = new Map<string, PixelGrid>();
  return (pose, kind) => {
    const key = `${kind}|${poseKey(pose)}`;
    let grid = cache.get(key);
    if (!grid) {
      grid = build(pose, kind);
      cache.set(key, grid);
    }
    return grid;
  };
}

/** A posed foe's drawing: its frame, the cell on its origin, and its grids. */
export interface FoeArt<K extends string> {
  /** The first part of every cache key it makes. */
  readonly name: string;
  readonly sprite: { readonly w: number; readonly h: number };
  /**
   * The grid column drawn on the body's origin. Not always the frame's
   * centre: a frame can carry more room on the side a weapon swings to.
   */
  readonly originCol: number;
  /** The grid row drawn on the body's origin. */
  readonly originRow: number;
  /**
   * Ground one full walk cycle covers, in pixels. The walk phase is derived
   * from distance walked, so a faster body's legs turn over faster.
   */
  readonly strideCyclePx: number;
  /** The body in `pose`. Memoized. */
  grid(pose: Pose, kind: K): PixelGrid;
  /** Where the glowing eyes sit in `pose`, in pixels from the origin, facing +x. */
  eyes(pose: Pose, kind: K): readonly Cell[];
}

/** The cached canvas for a posed foe, and where to draw it relative to the origin. */
export function foeCanvas<K extends string>(
  art: FoeArt<K>, pose: Pose, kind: K, tint: Tint,
): { canvas: HTMLCanvasElement; dx: number; dy: number } {
  const { w, h } = art.sprite;
  const grid = art.grid(pose, kind);
  const key = `${art.name}|${kind}|${poseKey(pose)}`;
  const canvas = tint.kind === 'flat'
    ? spriteFlashCanvas(key, grid, w, h, tint.colour)
    : spriteCanvas(key, grid, w, h);
  return { canvas, dx: -art.originCol, dy: -art.originRow };
}

/** Converts a grid cell to pixels from the origin, for a sprite with its origin on `originCol`, `originRow`. */
export const fromOrigin = (c: Cell, originCol: number, originRow: number): Cell => ({ x: c.x - originCol, y: c.y - originRow });

// ── The contact attack ─────────────────────────────────────────────────────

/**
 * Seconds one swing takes while a foe stays in reach: three wind-up frames,
 * then the release frame for `RELEASE_POSE_SECS`.
 *
 * The damage itself is the simulation's and is not timed by this: a skeleton
 * hurts on contact and the player's invulnerability window spaces the blows.
 * The swing only has to read as the thing doing it.
 */
export const SWING_SECS = 0.56;

/** Seconds of a swing spent winding up, before the strike. */
const WIND_SECS = SWING_SECS - RELEASE_POSE_SECS;

/** The attack a foe that has been in reach for `secsInReach` seconds is in. Swings repeat. */
export function swingAttack(secsInReach: number): Attack {
  if (!(secsInReach > 0)) return NO_ATTACK;
  const t = secsInReach % SWING_SECS;
  return t < WIND_SECS ? windup(t / WIND_SECS) : release(t - WIND_SECS);
}

// ── Remains ────────────────────────────────────────────────────────────────

/**
 * Seconds a killed foe's remains stay on the floor, counted from the kill.
 *
 * Long enough to read the fall and the heap it ends in; short enough that a
 * cleared wave does not leave the castle floor carpeted.
 */
export const REMAINS_SECS = 2.4;

/** Seconds at the end of `REMAINS_SECS` over which the remains fade out. */
export const REMAINS_FADE_SECS = 0.5;

/** How opaque remains are `secsDown` seconds after the kill: solid, then a fade, then gone. */
export function remainsAlpha(secsDown: number): number {
  const left = REMAINS_SECS - secsDown;
  if (left <= 0) return 0;
  return Math.min(1, left / REMAINS_FADE_SECS);
}
