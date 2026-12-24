/**
 * The charge in the sapper's hand, and the throwing arm that holds it out.
 *
 * Drawn live, not baked, because it follows the aim: a charge held out toward
 * where it will be thrown is the only warning anyone gets. Where the body's
 * pose bakes the arm in (the overhand throw), the rig says where the charge
 * sits in the hand instead, or that the hand is empty.
 *
 * Plotted in whole cells on the body's own lattice, the way the archer's bow
 * is (`./archer-bow.ts`), so the charge has the same hard edge as the sprite
 * holding it. One painter for the single-player game, a match and the
 * character-select preview: each sets up the same mirrored transform and hands
 * over the pose's rig from `SAPPER_ART.rig`.
 *
 * The thrown dynamite, the barrage and the shock round in flight have their
 * own painters; this one only draws what is still in the hand.
 */

import type { Pt, SapperRig } from './heroes/sapper';
import { cell, plotLine } from './cell-plot';

/** Cells from the elbow to the fist: the forearm, which is what turns to the aim. */
const FOREARM = 5;
/** Cells from the fist to the charge's centre. */
const GRIP = 3;

/** The charge's iron, lit to dark, and the brass collar its fuse leaves from. */
const IRON_LIT = '#9A9EA6';
const IRON = '#5C6068';
const IRON_DARK = '#2E3036';
const BRASS = '#C29A3E';
const BRASS_LIT = '#F2D27A';
const FUSE = '#3A3028';

/**
 * The ember. Drawn in its own colour, never washed: a fuse washed grey on a
 * downed body still has to read as lit, and a white one in a hit flash would
 * read as the flash rather than as fire.
 */
export const EMBER = '#FF7A1A';
const EMBER_CORE = '#FFE08A';

/** Whether the fuse is burning: a charge ready to throw, or one on its cooldown. */
export type Fuse = 'lit' | 'dead';

/** What the throwing arm is drawn from, whatever is in its hand. */
export interface ArmPose {
  /** Aim angle in the mirrored local frame, not the world angle. */
  readonly aim: number;
  /** Applied to every colour but the ember's, so a hit flash or a downed body washes the charge too. */
  readonly wash: (colour: string) => string;
  /** Where the body this frame holds the charge. See `SAPPER_ART.rig`. */
  readonly rig: SapperRig;
}

export interface ChargePose extends ArmPose {
  readonly fuse: Fuse;
  /** Seconds on any steady clock. Makes the ember gutter. */
  readonly t: number;
}

/**
 * A limb two cells wide with a lit run laid a row above it and a shaded run a
 * row below: on a level run, four rows, two lit, one body, one shaded.
 */
function plotLimb(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, ramp: SapperRig['sleeve'], wash: (c: string) => string): void {
  ctx.fillStyle = wash(ramp.dark);
  plotLine(ctx, { x: a.x, y: a.y + 1 }, { x: b.x, y: b.y + 1 }, 2);
  ctx.fillStyle = wash(ramp.body);
  plotLine(ctx, a, b, 2);
  ctx.fillStyle = wash(ramp.lit);
  plotLine(ctx, { x: a.x, y: a.y - 1 }, { x: b.x, y: b.y - 1 }, 2);
}

/** Where the charge's centre is this frame, or null when the hand is empty. Pure, so it is tested as numbers. */
export function chargeCentre(p: Pick<ChargePose, 'aim' | 'rig'>): Pt | null {
  const hold = p.rig.hold;
  switch (hold.kind) {
    case 'empty':
      return null;
    case 'cocked':
      return hold.hand;
    case 'aimed': {
      const cos = Math.cos(p.aim), sin = Math.sin(p.aim);
      return { x: hold.elbow.x + cos * (FOREARM + GRIP), y: hold.elbow.y + sin * (FOREARM + GRIP) - 1 };
    }
  }
}

/** The round charge: seven cells across, lit on its upper left, a brass collar on top. */
function plotCharge(ctx: CanvasRenderingContext2D, c: Pt, wash: (c: string) => string): void {
  const x = Math.round(c.x) - 3, y = Math.round(c.y) - 3;
  ctx.fillStyle = wash(IRON_DARK);
  ctx.fillRect(x, y + 2, 7, 3);
  ctx.fillRect(x + 1, y + 1, 5, 5);
  ctx.fillRect(x + 2, y, 3, 7);
  ctx.fillStyle = wash(IRON);
  ctx.fillRect(x, y + 2, 5, 2);
  ctx.fillRect(x + 1, y + 1, 4, 3);
  ctx.fillRect(x + 2, y, 3, 2);
  ctx.fillStyle = wash(IRON_LIT);
  ctx.fillRect(x + 1, y + 2, 2, 1);
  ctx.fillRect(x + 2, y + 1, 2, 1);
  // The collar the fuse leaves from.
  ctx.fillStyle = wash(BRASS);
  ctx.fillRect(x + 2, y - 1, 4, 2);
  ctx.fillStyle = wash(BRASS_LIT);
  ctx.fillRect(x + 2, y - 1, 2, 1);
}

/** The fuse, up and back from the collar, and its ember when it burns. */
function plotFuse(ctx: CanvasRenderingContext2D, c: Pt, p: ChargePose): void {
  const x = Math.round(c.x) + 1, y = Math.round(c.y) - 4;
  ctx.fillStyle = p.wash(FUSE);
  ctx.fillRect(x, y - 2, 2, 2);
  ctx.fillRect(x + 1, y - 3, 2, 1);
  if (p.fuse === 'dead') return;
  // Gutters between two sizes, never steady.
  const flare = Math.sin(p.t * 11) > 0 ? 3 : 2;
  ctx.fillStyle = EMBER;
  ctx.fillRect(x + 2 - (flare - 2), y - 5 - (flare - 2), flare, flare);
  ctx.fillStyle = EMBER_CORE;
  ctx.fillRect(x + 2, y - 4, 1, 1);
}

/**
 * Paints the throwing arm when it is live, then the charge in its hand.
 *
 * Expects the caller's transform to already be at the body's origin and
 * mirrored for facing. Leaves `fillStyle` dirty; every caller is already
 * inside its own save/restore pair.
 */
export function paintSapperCharge(ctx: CanvasRenderingContext2D, p: ChargePose): void {
  const centre = chargeCentre(p);
  if (!centre) return;
  const fist = plotThrowingArm(ctx, p);
  plotCharge(ctx, centre, p.wash);
  plotFuse(ctx, centre, p);
  // The fist closes over the charge's near side.
  if (fist) plotFist(ctx, fist, p);
}

/**
 * The live arm with no charge in it, for a hand that holds something else.
 * Returns where the fist is, or `null` when this pose bakes the arm in and
 * the hand is busy throwing.
 */
export function paintSapperArm(ctx: CanvasRenderingContext2D, p: ArmPose): Pt | null {
  const fist = plotThrowingArm(ctx, p);
  if (fist) plotFist(ctx, fist, p);
  return fist;
}

/** The upper arm and the forearm out along the aim, while the arm is live. Returns the fist. */
function plotThrowingArm(ctx: CanvasRenderingContext2D, p: ArmPose): Pt | null {
  const hold = p.rig.hold;
  if (hold.kind !== 'aimed') return null;
  const fist = { x: hold.elbow.x + Math.cos(p.aim) * FOREARM, y: hold.elbow.y + Math.sin(p.aim) * FOREARM };
  plotLimb(ctx, hold.shoulder, hold.elbow, p.rig.sleeve, p.wash);
  plotLimb(ctx, hold.elbow, fist, p.rig.fore, p.wash);
  return fist;
}

function plotFist(ctx: CanvasRenderingContext2D, fist: Pt, p: ArmPose): void {
  ctx.fillStyle = p.wash(p.rig.fore.body);
  cell(ctx, fist.x, fist.y, 3);
  ctx.fillStyle = p.wash(p.rig.fore.lit);
  ctx.fillRect(Math.round(fist.x) - 1, Math.round(fist.y) - 1, 2, 1);
}
