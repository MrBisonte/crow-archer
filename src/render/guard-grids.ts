/**
 * The bastion retinue's pixel art: one grid per guard kind, pose, look, rank
 * and team trim, built once and kept.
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
 * Two looks, `a` the sworn household and `b` the militia (`./guards/palettes.ts`),
 * picked for the whole retinue at once by `?looks=guards:b`. The team trim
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
import type { Look } from './heroes/looks';
import { FOOT_ORIGIN_ROW, FOOT_SPRITE } from './guards/figure';
import { buildFootGuard } from './guards/foot';
import { MOUNTED_ORIGIN_ROW, MOUNTED_SPRITE, buildMountedGuard } from './guards/mounted';
import { paletteFor } from './guards/palettes';
import type { Palette } from './guards/paint';

export { GUARD_RHYTHM, QUIET, guardAttack, struckBeat, struckSecs, telegraphBeat } from './guards/rhythm';
export { RANK_GOLD, CROSS_RED } from './guards/palettes';

/** The name the look switch knows the retinue by: `?looks=guards:b`. */
export const GUARD_LOOK_NAME = 'guards';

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

type Builder = (pose: Pose, look: Look, pal: Palette, rank: number) => PixelGrid;

/** One row per kind, so a new kind in `sim/guards.ts` does not compile until it has a picture. */
const GUARD_BUILDERS: Readonly<Record<GuardKind, Builder>> = {
  archer: (pose, look, pal, rank) => buildFootGuard('archer', pose, look, pal, rank),
  foot_soldier: (pose, look, pal, rank) => buildFootGuard('foot_soldier', pose, look, pal, rank),
  priest: (pose, look, pal, rank) => buildFootGuard('priest', pose, look, pal, rank),
  knight: buildMountedGuard,
};

/** The sprite cache key for one guard drawing: everything the grid varies by. */
export function guardKey(kind: GuardKind, pose: Pose, rank: number, trim: string, look: Look): string {
  return `guard|${kind}|${look}|${poseKey(pose)}|${clampRank(rank)}|${trim}`;
}

const cache = new Map<string, PixelGrid>();

/**
 * The grid for one guard, memoized.
 *
 * `stamps.get` returns a cached canvas without calling its painter, so a grid
 * built per frame is built and thrown away every frame. See `CLAUDE.md`.
 */
export function guardGrid(kind: GuardKind, pose: Pose, rank: number, trim: string, look: Look): PixelGrid {
  const key = guardKey(kind, pose, rank, trim, look);
  let grid = cache.get(key);
  if (!grid) {
    grid = GUARD_BUILDERS[kind](pose, look, paletteFor(kind, look, trim), clampRank(rank));
    cache.set(key, grid);
  }
  return grid;
}
