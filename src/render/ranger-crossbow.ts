/**
 * The ranger's crossbow and the arm that holds it, drawn live rather than
 * baked into his body grid, for the reason the archer's bow is: it turns to
 * the aim, kicks on a shot and hangs on a fall, and a baked sprite can only
 * answer one of those.
 *
 * Plotted in whole cells on the body's own lattice, like `archer-bow.ts`: a
 * stroked weapon on a pixel body is the one soft shape on it.
 *
 * One home for every surface. The single-player game, a match and the
 * character-select preview each set up the same mirrored transform (translate
 * to the body, `scale(facing, 1)`, an aim already flipped into that local
 * frame) and hand this function the pose's rig from `RANGER_ART.rig`, so the
 * arm leaves the shoulder the body was drawn with.
 *
 * Shape: a stock along the aim with the hand on its grip, a steel prod
 * crosswise at the front, the string drawn back to the nut and a bolt on the
 * rail when loaded. Crosswise limbs are what reads as a crossbow and not a
 * bow at this size.
 */

import type { RangerRig } from './heroes/ranger';
import { litSide } from './knight-weapon';

/** Whether a bolt sits on the rail. A spent crossbow's string has snapped forward to the prod. */
export type CrossbowLoad = 'loaded' | 'spent';

export interface CrossbowPose {
  /** Aim angle in the mirrored local frame, not the world angle. */
  readonly aim: number;
  readonly load: CrossbowLoad;
  /** This side's trim colour. Binds the prod. */
  readonly trim: string;
  /** Applied to every colour, so a hit flash or a downed body washes the crossbow too. */
  readonly wash: (colour: string) => string;
  /** Where the body this frame holds the crossbow from. See `RANGER_ART.rig`. */
  readonly rig: RangerRig;
}

/** How far the grip sits from the shoulder along the aim: the length of the arm. */
const REACH = 9;
/** How far the stock runs behind the grip, and ahead of it to the prod. */
const BUTT = 5;
const NOSE = 8;
/** Half the prod's span, across the aim. */
const PROD = 5;
/** How far the prod's tips sweep back from its centre. */
const SWEEP = 2;
/** Where the nut that holds a drawn string sits, ahead of the grip. */
const NUT = 1;

const WOOD = '#7A4E26';
const WOOD_LIT = '#B07A42';
const WOOD_DARK = '#4A2C12';
const STEEL = '#A4AEBA';
const STEEL_DARK = '#4E5664';
const STRING = '#B8AA88';
const SHAFT = '#D8BC88';
const HEAD = '#C8D2DC';

interface Pt { readonly x: number; readonly y: number }

/** Every point the crossbow is drawn through, in the body's local frame. Pure, so it is tested as numbers. */
export interface CrossbowGeometry {
  readonly shoulder: Pt;
  readonly grip: Pt;
  readonly butt: Pt;
  readonly nose: Pt;
  readonly tipA: Pt;
  readonly tipB: Pt;
  /** Where the string meets the rail: the nut when drawn, the prod when spent. */
  readonly nock: Pt;
  /** The loaded bolt's head, or null when spent. */
  readonly boltHead: Pt | null;
}

/** Where the crossbow is, for a pose. `null` when the body is holding nothing. */
export function crossbowGeometry(p: CrossbowPose): CrossbowGeometry | null {
  const hold = p.rig.hold;
  if (hold.kind === 'none') return null;
  const aim = hold.kind === 'hang' ? hold.angle : p.aim + hold.bias;
  const kick = hold.kind === 'aim' ? hold.kick : 0;
  const reach = hold.kind === 'hang' ? REACH - 3 : REACH;
  const cos = Math.cos(aim), sin = Math.sin(aim);
  const along = (o: Pt, d: number): Pt => ({ x: o.x + cos * d, y: o.y + sin * d });
  // Across the aim, for the prod's two arms.
  const px = -sin, py = cos;
  const shoulder = p.rig.shoulder;
  const grip = along(shoulder, reach - kick);
  const butt = along(grip, -BUTT);
  const nose = along(grip, NOSE);
  const tipA = { x: nose.x + px * PROD - cos * SWEEP, y: nose.y + py * PROD - sin * SWEEP };
  const tipB = { x: nose.x - px * PROD - cos * SWEEP, y: nose.y - py * PROD - sin * SWEEP };
  const loaded = p.load === 'loaded' && hold.kind === 'aim';
  const nock = loaded ? along(grip, NUT) : along(nose, -SWEEP);
  const boltHead = loaded ? along(nose, 3) : null;
  return { shoulder, grip, butt, nose, tipA, tipB, nock, boltHead };
}

/**
 * The narrowest mark that reaches the screen. The canvas only ever scales
 * DOWN, and a fractional factor deletes whole pixel rows, so a mark one cell
 * wide arrives as dashes or as nothing. See `CLAUDE.md`, Sprites.
 */
const THIN = 2;

/** A square of `w` cells centred on a point, snapped to the cell lattice. */
function fill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  const h = Math.floor(w / 2);
  ctx.fillRect(Math.round(x) - h, Math.round(y) - h, w, w);
}

/** A square mark `w` cells wide centred on a point. Throws below `THIN`. */
function cell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  if (w < THIN) throw new Error(`crossbow mark ${w} cells wide; THIN (${THIN}) is the floor, and a narrower cell is an overlay`);
  fill(ctx, x, y, w);
}

/**
 * One cell laid over a wider mark already painted under it: a lit edge or a
 * glint. The one place a cell narrower than `THIN` is allowed, because the
 * mark under it still reaches the screen if the overlay does not.
 */
function overlay(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  fill(ctx, x, y, 1);
}

/** The cells a straight run from `a` to `b` steps through. */
function linePoints(a: Pt, b: Pt): Pt[] {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
  return out;
}

/** A one-cell run laid over a wider mark already painted under it. See `overlay`. */
function plotOverlay(ctx: CanvasRenderingContext2D, a: Pt, b: Pt): void {
  for (const q of linePoints(a, b)) overlay(ctx, q.x, q.y);
}

/** A straight run of cells `w` wide from `a` to `b`. Throws below `THIN`; exported so a test can see it refuse. */
export function plotLine(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, w: number): void {
  for (const q of linePoints(a, b)) cell(ctx, q.x, q.y, w);
}

/** The arm from the shoulder to the grip: a sleeve three cells thick, lit on its upper edge, a cuff at the wrist. */
function plotArm(ctx: CanvasRenderingContext2D, from: Pt, to: Pt, rig: RangerRig, wash: (c: string) => string): void {
  ctx.fillStyle = wash(rig.sleeve.dark);
  plotLine(ctx, { x: from.x, y: from.y + 1 }, { x: to.x, y: to.y + 1 }, 2);
  ctx.fillStyle = wash(rig.sleeve.body);
  plotLine(ctx, from, to, 2);
  ctx.fillStyle = wash(rig.sleeve.lit);
  plotOverlay(ctx, { x: from.x, y: from.y - 1 }, { x: to.x, y: to.y - 1 });
  // The cuff, the last two cells before the hand.
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1;
  ctx.fillStyle = wash(rig.cuff);
  cell(ctx, to.x - (dx / len) * 2, to.y - (dy / len) * 2, 2);
}

/** A fist, three cells, shaded on its lower edge. */
function plotHand(ctx: CanvasRenderingContext2D, at: Pt, rig: RangerRig, wash: (c: string) => string): void {
  ctx.fillStyle = wash(rig.skin);
  cell(ctx, at.x, at.y, 3);
  ctx.fillStyle = wash(rig.skinDark);
  ctx.fillRect(Math.round(at.x) - 1, Math.round(at.y) + 1, 3, 1);
}

/**
 * Paints the crossbow arm, the crossbow, its string and, when loaded, the bolt.
 *
 * Expects the caller's transform to already be at the body's origin and
 * mirrored for facing. Leaves `fillStyle` dirty; every caller is already inside
 * its own save/restore pair.
 */
export function paintRangerCrossbow(ctx: CanvasRenderingContext2D, p: CrossbowPose): void {
  const geo = crossbowGeometry(p);
  if (!geo) return;
  const { shoulder, grip, butt, nose, tipA, tipB, nock, boltHead } = geo;
  const dx = nose.x - butt.x, dy = nose.y - butt.y, len = Math.hypot(dx, dy) || 1;
  const cos = dx / len, sin = dy / len;
  // Which face of the stock is toward the light, up and to the left whatever the aim.
  const lit = litSide({ x: cos, y: sin });
  const side = (q: Pt, k: number): Pt => ({ x: q.x + lit.x * k, y: q.y + lit.y * k });

  // The stock: two cells of walnut, a lit edge, a dark butt plate.
  ctx.fillStyle = p.wash(WOOD);
  plotLine(ctx, butt, nose, 2);
  ctx.fillStyle = p.wash(WOOD_LIT);
  plotOverlay(ctx, side(butt, 1), side(nose, 1));
  ctx.fillStyle = p.wash(WOOD_DARK);
  cell(ctx, butt.x, butt.y, 2);

  // The prod: a steel bar crosswise, its tips swept back.
  ctx.fillStyle = p.wash(STEEL_DARK);
  plotLine(ctx, tipA, nose, 2);
  plotLine(ctx, nose, tipB, 2);
  ctx.fillStyle = p.wash(STEEL);
  plotOverlay(ctx, side(tipA, 0.6), side(nose, 0.6));
  plotOverlay(ctx, side(nose, 0.6), side(tipB, 0.6));

  // The string, from both tips to the nut, or straight across when spent. Two
  // cells, the floor.
  ctx.fillStyle = p.wash(STRING);
  plotLine(ctx, tipA, nock, 2);
  plotLine(ctx, nock, tipB, 2);

  if (boltHead) {
    ctx.fillStyle = p.wash(SHAFT);
    plotLine(ctx, nock, boltHead, 2);
    ctx.fillStyle = p.wash(HEAD);
    cell(ctx, boltHead.x, boltHead.y, 2);
  }

  // The side, bound round the prod's centre: small, and unlit.
  ctx.fillStyle = p.wash(p.trim);
  cell(ctx, nose.x - cos, nose.y - sin, 2);

  // The arm and the hand on the grip, over the stock.
  plotArm(ctx, shoulder, grip, p.rig, p.wash);
  plotHand(ctx, grip, p.rig, p.wash);
}
