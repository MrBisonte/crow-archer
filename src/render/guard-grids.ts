/**
 * The bastion retinue's pixel art: one grid per guard kind, pose, rank and
 * team trim, built once and kept.
 *
 * Guards are drawn on the pose contract the heroes use (`./pose.ts`): a walk of
 * six frames, an idle breath of four, an attack of four, a recoil and a fall of
 * four that ends on the ground. Each kind has its own attack:
 *
 * ```
 * kind          size   attack                        parts
 * archer        32x34  nock, draw, anchor, loose     ./guards/kits.ts
 * foot_soldier  32x34  brace, raise, strike, follow  ./guards/kits.ts
 * priest        32x34  bless, lift, light, lower     ./guards/kits.ts
 * knight        48x41  collect, lower, thrust, ride  ./guards/mounted.ts
 * ```
 *
 * The sizes are 1.4x the 16x24 and 34x28 grids the retinue shipped at, on the
 * same ground point: a guard on foot stands its soles six rows under its
 * origin row, the mount its hooves ten, as before. The mount's grid has two
 * rows of headroom over that, for the plume and the lance.
 *
 * The retinue is dressed as a militia (`./guards/palettes.ts`). The team trim
 * tints the trim cells only, so a retinue wears its hero's colour.
 *
 * The rank is drawn into the grid as gold studs on a dark strap down the back,
 * one per rank, so it mirrors with the body and is counted rather than
 * compared. This file draws what it is told: `sim/guards.ts` decides who is
 * promoted, and a rank on a knight is drawn whether or not the rules allow one.
 *
 * Everything is drawn facing +x; the caller mirrors the whole sprite.
 */

import type { GuardKind } from '../sim/guards';
import { MAX_RANK } from '../sim/guards';
import type { PixelGrid } from './pixel-grid';
import { poseKey, type Pose } from './pose';
import { FOOT_ORIGIN_ROW, FOOT_SPRITE } from './guards/figure';
import { buildFootGuard } from './guards/foot';
import { MOUNTED_ORIGIN_ROW, MOUNTED_SPRITE, buildMountedGuard } from './guards/mounted';
import { paletteFor } from './guards/palettes';
import { memoBy, type Palette } from './paint-kit';
import { posedCanvas, type Placed, type Tint } from './posed-canvas';

export { GUARD_RHYTHM, QUIET, guardAttack, struckBeat, struckSecs, telegraphBeat } from './guards/rhythm';
export { RANK_GOLD, CROSS_RED } from './guards/palettes';

/** Per-kind sprite bounds. The mounted knight is wider and taller than the rest. */
export const GUARD_SPRITES: Readonly<Record<GuardKind, { readonly w: number; readonly h: number }>> = {
  archer: FOOT_SPRITE,
  foot_soldier: FOOT_SPRITE,
  knight: MOUNTED_SPRITE,
  priest: FOOT_SPRITE,
};

/** The grid row drawn on the body's origin, per kind. */
export const GUARD_ORIGIN_ROWS: Readonly<Record<GuardKind, number>> = {
  archer: FOOT_ORIGIN_ROW,
  foot_soldier: FOOT_ORIGIN_ROW,
  knight: MOUNTED_ORIGIN_ROW,
  priest: FOOT_ORIGIN_ROW,
};

/**
 * The rank actually drawn, for a `rank` that may be anything a caller has.
 *
 * Clamped, not rejected: a rank above the ladder means the top of it, and a
 * renderer that throws over a number it could clamp would take the frame loop
 * down for art. Floored, because a stud is countable and half of one is not.
 */
export const clampRank = (rank: number): number =>
  Number.isNaN(rank) ? 0 : Math.max(0, Math.min(MAX_RANK, Math.floor(rank)));

type Builder = (pose: Pose, pal: Palette, rank: number) => PixelGrid;

/** One row per kind, so a new kind in `sim/guards.ts` does not compile until it has a picture. */
const GUARD_BUILDERS: Readonly<Record<GuardKind, Builder>> = {
  archer: (pose, pal, rank) => buildFootGuard('archer', pose, pal, rank),
  foot_soldier: (pose, pal, rank) => buildFootGuard('foot_soldier', pose, pal, rank),
  priest: (pose, pal, rank) => buildFootGuard('priest', pose, pal, rank),
  knight: buildMountedGuard,
};

/** The sprite cache key for one guard drawing: everything the grid varies by. */
export function guardKey(kind: GuardKind, pose: Pose, rank: number, trim: string): string {
  return `guard|${kind}|${poseKey(pose)}|${clampRank(rank)}|${trim}`;
}

/**
 * The grid for one guard, memoized by `guardKey`.
 *
 * `stamps.get` returns a cached canvas without calling its painter, so a grid
 * built per frame is built and thrown away every frame. See `CLAUDE.md`.
 */
export const guardGrid: (kind: GuardKind, pose: Pose, rank: number, trim: string) => PixelGrid = memoBy(
  guardKey,
  (kind, pose, rank, trim) => GUARD_BUILDERS[kind](pose, paletteFor(kind, trim), clampRank(rank)),
);

/** The cached canvas for one guard, and where to draw it relative to the origin. */
export function guardCanvas(kind: GuardKind, pose: Pose, rank: number, trim: string, tint: Tint): Placed {
  const sprite = GUARD_SPRITES[kind];
  return posedCanvas({
    key: guardKey(kind, pose, rank, trim), grid: guardGrid(kind, pose, rank, trim), sprite,
    origin: { col: sprite.w / 2, row: GUARD_ORIGIN_ROWS[kind] }, tint,
  });
}
