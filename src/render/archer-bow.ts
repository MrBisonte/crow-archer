/**
 * The archer's bow and bow arm, drawn live rather than baked into his body grid.
 *
 * It is live because it moves for three different reasons and a baked sprite
 * can only answer one of them: it swings to wherever the mouse is aiming, the
 * string pulls back through a whole second of a held power shot, and it snaps
 * forward when a shot goes. Baking that would be one grid per aim angle per
 * draw step, which is not a sprite sheet, it is a video.
 *
 * It is plotted in whole cells, not stroked. The body is pixel art, and a
 * stroked bow on it was the one smooth, antialiased shape on the hero. Every
 * mark here is a `fillRect` on the body's own cell lattice, so the bow has the
 * same hard edge as the sprite it is held by.
 *
 * One home for every surface. The single-player game, a match and the
 * character-select preview each set up the same mirrored transform (translate
 * to the body, `scale(facing, 1)`, and an aim already flipped into that local
 * frame), and each hands this function the pose's rig from `ARCHER_ART.rig`,
 * so the arm leaves the shoulder the body was drawn with.
 */

import type { ArcherRig } from './heroes/archer';
import { litSide } from './knight-weapon';
import { LIT_ABOVE, cell, overlay, plotHand, plotLine, plotLitLimb, plotOverlay, type Pt } from './cell-plot';

/** How far the grip sits from the bow shoulder along the aim: the length of a straight bow arm. */
const REACH = 13;

/** Half the stave's length, across the aim. */
const LIMB = 14;

/**
 * How far the limb tips sit behind the grip at rest, toward the archer.
 *
 * The hand holds the stave, so the stave passes through the grip and the tips
 * curl back from it. The string runs between the tips, this far behind the
 * hand, which is where it rests before a draw.
 */
const CURL = 3;

/** How far back the nock travels at a full draw. */
const PULL = 13;

/**
 * The bow's frame, for anything drawn on it from outside: the power shot's
 * gathering sits on the nock, and its release leaves the grip.
 */
export const BOW_FRAME = { reach: REACH, curl: CURL, pull: PULL } as const;

/** How far past the grip the nocked arrow's head reaches. */
const ARROW = 6;

/**
 * How far the limb tips bend back at a full draw.
 *
 * The tips have to move or the draw reads as a string being stretched off a
 * rigid frame. A real bow spends the draw bending.
 */
const BEND = 4.5;

/** How far past rest the string snaps on a release, before it settles. */
const OVERSHOOT = 4;

/**
 * Colours. A bow is wood and hemp, and it is painted as wood and hemp.
 *
 * The string once took the team trim with a glow behind it, which made a lit
 * bar the archer appeared to be holding. Team readability does not need the
 * string: the body carries the trim, and the grip binding carries a little more.
 */
const STAVE = '#7A5322';
const STAVE_LIT = '#B88A48';
const STRING = '#CFC3A4';
const STRING_TAUT = '#F2EAD2';
const SHAFT = '#D8BC88';
const SHAFT_DARK = '#9A7A4A';
const HEAD = '#C8D0DC';
const FLETCH = '#D23A2A';
const SKIN_DARK = '#A8704A';

export interface BowPose {
  /** Aim angle in the mirrored local frame, not the world angle. */
  readonly aim: number;
  /** 0..1, how far the string is drawn. The power shot's `archerDrawFrac`. */
  readonly draw: number;
  /**
   * 0..1, decaying, set the instant a shot leaves. Drives the snap forward.
   * Separate from `draw` because a release is not a draw running backwards:
   * the string overshoots past rest and settles, which is what sells a loose.
   */
  readonly recoil: number;
  /** This side's trim colour. Binds the grip; the string is hemp. */
  readonly trim: string;
  /** Applied to every colour, so a hit flash or a downed body washes the bow too. */
  readonly wash: (colour: string) => string;
  /** Where the body this frame holds the bow from. See `ARCHER_ART.rig`. */
  readonly rig: ArcherRig;
}


/** Every point the bow is drawn through, in the body's local frame. Pure, so it is tested as numbers. */
export interface BowGeometry {
  readonly shoulder: Pt;
  readonly grip: Pt;
  readonly tipA: Pt;
  readonly tipB: Pt;
  /** The stave's control point: the belly of the curve, straightening as the draw deepens. */
  readonly belly: Pt;
  readonly nock: Pt;
  /** The nocked arrow's head, or null when nothing is drawn. */
  readonly arrowHead: Pt | null;
}

/** Where the bow is, for a pose. `null` when the body is not holding one. */
export function bowGeometry(p: BowPose): BowGeometry | null {
  const shoulder = p.rig.bowShoulder;
  if (!shoulder) return null;
  const aim = p.rig.bowAim ?? p.aim;
  const cos = Math.cos(aim), sin = Math.sin(aim);
  // Across the aim, for the limbs and the string's two ends.
  const px = -sin, py = cos;
  const grip = { x: shoulder.x + cos * REACH, y: shoulder.y + sin * REACH };
  const back = CURL + p.draw * BEND;
  const tipA = { x: grip.x + px * LIMB - cos * back, y: grip.y + py * LIMB - sin * back };
  const tipB = { x: grip.x - px * LIMB - cos * back, y: grip.y - py * LIMB - sin * back };
  // The control point that puts the curve's middle on the grip, so the hand is on the wood.
  const belly = { x: grip.x + cos * back, y: grip.y + sin * back };
  // Back through the draw, then forward past rest on the release, settling from there.
  const pull = CURL + p.draw * PULL - p.recoil * OVERSHOOT;
  const nock = { x: grip.x - cos * pull, y: grip.y - sin * pull };
  const arrowHead = p.draw > 0.02 ? { x: grip.x + cos * ARROW, y: grip.y + sin * ARROW } : null;
  return { shoulder, grip, tipA, tipB, belly, nock, arrowHead };
}

/** The cells a quadratic curve steps through, sampled finely enough to leave no gap. */
function quadPoints(a: Pt, c: Pt, b: Pt): Pt[] {
  const n = Math.max(2, Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y)) * 2);
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, m = 1 - t;
    out.push({ x: m * m * a.x + 2 * m * t * c.x + t * t * b.x, y: m * m * a.y + 2 * m * t * c.y + t * t * b.y });
  }
  return out;
}

/** A quadratic curve of cells `w` wide. Throws below `THIN`. */
function plotQuad(ctx: CanvasRenderingContext2D, a: Pt, c: Pt, b: Pt, w: number): void {
  for (const q of quadPoints(a, c, b)) cell(ctx, q.x, q.y, w);
}

/** A limb three cells thick with its upper edge lit, the way the body's limbs are. */
function plotArm(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, rig: ArcherRig, wash: (c: string) => string): void {
  plotLitLimb(ctx, a, b, 2, rig.sleeve, LIT_ABOVE, wash);
}

/**
 * The bow arm alone, out along the aim, for a hand that holds something else
 * once the arrows are gone. Returns where the fist is, or `null` in a pose
 * with no live arm.
 */
export function paintArcherArm(ctx: CanvasRenderingContext2D, p: Pick<BowPose, 'aim' | 'rig' | 'wash'>): Pt | null {
  const from = p.rig.bowShoulder;
  if (!from) return null;
  const fist = { x: from.x + Math.cos(p.aim) * REACH, y: from.y + Math.sin(p.aim) * REACH };
  plotArm(ctx, from, fist, p.rig, p.wash);
  plotHand(ctx, fist, p.wash(p.rig.skin), p.wash(SKIN_DARK));
  return fist;
}

/**
 * Paints the bow arm, the bow, the string and, while drawn, the arrow and the
 * string hand.
 *
 * Expects the caller's transform to already be at the body's origin and
 * mirrored for facing. Leaves `fillStyle` dirty; every caller is already inside
 * its own save/restore pair.
 */
export function paintArcherBow(ctx: CanvasRenderingContext2D, p: BowPose): void {
  const geo = bowGeometry(p);
  if (!geo) return;
  const { shoulder, grip, tipA, tipB, belly, nock, arrowHead } = geo;
  const aim = p.rig.bowAim ?? p.aim;
  const cos = Math.cos(aim), sin = Math.sin(aim);

  // The bow arm, straight from the shoulder to the grip, a leather bracer
  // over the last of it.
  plotArm(ctx, shoulder, grip, p.rig, p.wash);
  ctx.fillStyle = p.wash(p.rig.bracer);
  plotLine(ctx, { x: grip.x - cos * 5, y: grip.y - sin * 5 }, { x: grip.x - cos * 2, y: grip.y - sin * 2 }, 3);

  // The stave, a dark curve with a lit edge on whichever face is toward the
  // light, which is up and to the left whatever the aim. The stave runs
  // across the aim, so its faces are along it.
  ctx.fillStyle = p.wash(STAVE);
  plotQuad(ctx, tipA, belly, tipB, 2);
  const lit = litSide({ x: -sin, y: cos });
  const off = (q: Pt): Pt => ({ x: q.x + lit.x * 0.6, y: q.y + lit.y * 0.6 });
  ctx.fillStyle = p.wash(STAVE_LIT);
  for (const q of quadPoints(off(tipA), off(belly), off(tipB))) overlay(ctx, q.x, q.y);

  // The string, under the arrow and the hands. Two cells, the floor.
  ctx.fillStyle = p.wash(p.draw > 0.35 ? STRING_TAUT : STRING);
  plotLine(ctx, tipA, nock, 2);
  plotLine(ctx, nock, tipB, 2);

  if (arrowHead) {
    // The nocked arrow: a shaft two cells thick from the nock to the head, lit
    // one row up the way the arm is, and the fletching at the nock.
    ctx.fillStyle = p.wash(SHAFT_DARK);
    plotLine(ctx, nock, arrowHead, 2);
    ctx.fillStyle = p.wash(SHAFT);
    plotOverlay(ctx, { x: nock.x, y: nock.y - 1 }, { x: arrowHead.x, y: arrowHead.y - 1 });
    ctx.fillStyle = p.wash(FLETCH);
    plotLine(ctx, nock, { x: nock.x + cos * 3, y: nock.y + sin * 3 }, 2);
    ctx.fillStyle = p.wash(HEAD);
    plotLine(ctx, arrowHead, { x: arrowHead.x + cos * 3, y: arrowHead.y + sin * 3 }, 2);
    // The draw hand at the nock, its forearm back to the drawing elbow.
    plotArm(ctx, p.rig.drawElbow, nock, p.rig, p.wash);
    plotHand(ctx, nock, p.wash(p.rig.skin), p.wash(SKIN_DARK));
  }

  // The bow hand over the grip, and the trim binding above it: the side read
  // off the weapon, unlit and small.
  ctx.fillStyle = p.wash(p.trim);
  cell(ctx, grip.x + sin * 2.5, grip.y - cos * 2.5, 2);
  plotHand(ctx, grip, p.wash(p.rig.skin), p.wash(SKIN_DARK));
}
