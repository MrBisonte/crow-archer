/**
 * The wizard's staff, its arm and its orb, drawn live rather than baked into
 * his grid.
 *
 * It was baked, and the multiplayer renderer painted a live staff over the top
 * of it: two staffs, the baked one pointing wherever the art happened to leave
 * it while the real one tracked the aim. Single-player had the opposite half of
 * the same bug — one baked staff that never moved, and an orb glow pinned to
 * the fixed cell the orb used to occupy.
 *
 * So the staff is not a pose, it is a weapon, and it gets what the archer's bow
 * got: one painter, called by every surface, taking the *local* aim angle and
 * the pose's rig (`WIZARD_ART.rig`), so the arm leaves the shoulder the body
 * was drawn with. The sprite is authored facing +x and mirrored by a negative
 * scale, so by the time this runs the canvas may already be flipped under it.
 *
 * It is plotted in whole cells, not stroked, so it has the same hard edge as
 * the body that holds it. Only the orb's glow and the cooldown ring are soft:
 * one is a light source and the other is a meter.
 */

import type { WizardRig } from './heroes/wizard';
import { litSide } from './knight-weapon';

/** Cells of shaft behind the grip, and from the grip to the head. */
const BUTT = 9;
const REACH = 13;

/** The orb's colours. The orb keeps its own colour under the wash: it is a light. */
const ORB = '#8888FF';
const ORB_LIT = '#C8D0FF';
const ORB_DARK = '#4A4AC8';
const ORB_CORE = '#F4F6FF';
/** Iron, for B's ferrule and the claws that hold the crystal. */
const IRON = '#8A8E9A';
const IRON_DARK = '#4A4E5A';

export interface StaffPose {
  /** Local aim angle, already mirrored for the heading. */
  readonly aim: number;
  /** Seconds, for the orb's pulse. */
  readonly t: number;
  /**
   * How far through the bolt cooldown, 0 to 1, or null when nothing is
   * charging. Single-player draws the ring; multiplayer has no cooldown to
   * report and passes null rather than a zero that would draw an empty ring.
   */
  readonly cooldown: number | null;
  /** The pose's own colour wash — hit flash, corpse grey, team shade. */
  readonly wash: (c: string) => string;
  /** Where the body this frame holds the staff from. See `WIZARD_ART.rig`. */
  readonly rig: WizardRig;
}

interface Pt { readonly x: number; readonly y: number }

/** Every point the staff is drawn through, in the body's local frame. Pure, so it is tested as numbers. */
export interface StaffGeometry {
  readonly shoulder: Pt;
  readonly elbow: Pt;
  readonly grip: Pt;
  readonly butt: Pt;
  /** The centre of the orb or crystal. */
  readonly head: Pt;
  /** The angle the staff points along: the aim, or the rig's droop. */
  readonly angle: number;
}

/** Where the staff is, for a pose. `null` when the body is not holding it. */
export function staffGeometry(aim: number, rig: WizardRig): StaffGeometry | null {
  const { shoulder, elbow } = rig;
  if (!shoulder || !elbow) return null;
  const angle = rig.staffAim ?? aim;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const grip = { x: elbow.x + cos * rig.reach, y: elbow.y + sin * rig.reach };
  return {
    shoulder, elbow, grip, angle,
    butt: { x: grip.x - cos * BUTT, y: grip.y - sin * BUTT },
    head: { x: grip.x + cos * REACH, y: grip.y + sin * REACH },
  };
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
  if (w < THIN) throw new Error(`staff mark ${w} cells wide; THIN (${THIN}) is the floor, and a narrower cell is an overlay`);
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

/** One sleeve segment three cells thick, its upper edge lit and its lower edge shaded. */
function plotSleeve(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, rig: WizardRig, wash: (c: string) => string): void {
  ctx.fillStyle = wash(rig.sleeve.dark);
  plotLine(ctx, { x: a.x, y: a.y + 1 }, { x: b.x, y: b.y + 1 }, 3);
  ctx.fillStyle = wash(rig.sleeve.body);
  plotLine(ctx, a, b, 3);
  ctx.fillStyle = wash(rig.sleeve.lit);
  plotOverlay(ctx, { x: a.x - 1, y: a.y - 1 }, { x: b.x - 1, y: b.y - 1 });
}

/**
 * The staff arm: the upper arm hanging from the shoulder to the elbow, the
 * forearm out to the grip, a cuff at the wrist and the hand closed over the
 * grip. Shared with the broom, which is held in the same hand.
 */
export function paintWizardArm(
  ctx: CanvasRenderingContext2D, shoulder: Pt, elbow: Pt, grip: Pt, rig: WizardRig, wash: (c: string) => string,
): void {
  const dx = grip.x - elbow.x, dy = grip.y - elbow.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const wrist = { x: grip.x - (dx / len) * 2, y: grip.y - (dy / len) * 2 };
  plotSleeve(ctx, shoulder, elbow, rig, wash);
  plotSleeve(ctx, elbow, wrist, rig, wash);
  ctx.fillStyle = wash(rig.cuff);
  cell(ctx, wrist.x, wrist.y + 1, 3);
  ctx.fillStyle = wash(rig.skin);
  cell(ctx, grip.x, grip.y, 3);
  ctx.fillStyle = wash(rig.skinDark);
  ctx.fillRect(Math.round(grip.x) - 1, Math.round(grip.y) + 1, 3, 1);
}

/**
 * Paints the staff arm and the staff along `p.aim`, with its head lit.
 *
 * Expects the caller's transform to already be at the body's origin and
 * mirrored for facing. Leaves `fillStyle` and the stroke state dirty; every
 * caller is already inside its own save/restore pair.
 */
export function paintWizardStaff(ctx: CanvasRenderingContext2D, p: StaffPose): void {
  const geo = staffGeometry(p.aim, p.rig);
  if (!geo) return;
  const { shoulder, elbow, grip, butt, head, angle } = geo;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const wood = p.rig.wood;

  // The shaft: dark wood under a lit edge on whichever face is toward the
  // light, which is up and to the left whatever the aim.
  const neck = { x: head.x - cos * 2, y: head.y - sin * 2 };
  ctx.fillStyle = p.wash(wood.dark);
  plotLine(ctx, { x: butt.x, y: butt.y + 1 }, { x: neck.x, y: neck.y + 1 }, 2);
  ctx.fillStyle = p.wash(wood.body);
  plotLine(ctx, butt, neck, 2);
  const lit = litSide({ x: cos, y: sin });
  ctx.fillStyle = p.wash(wood.lit);
  plotOverlay(ctx, { x: butt.x + lit.x * 0.8, y: butt.y + lit.y * 0.8 }, { x: neck.x + lit.x * 0.8, y: neck.y + lit.y * 0.8 });

  if (p.rig.head === 'orb') paintOrbHead(ctx, head, cos, sin, p);
  else paintCrystalHead(ctx, head, butt, cos, sin, p);

  paintWizardArm(ctx, shoulder, elbow, grip, p.rig, p.wash);

  if (p.cooldown !== null) {
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = ORB;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 7, -Math.PI / 2, -Math.PI / 2 + p.cooldown * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** The pulse of the light the head gives off, 0..1. */
const pulseOf = (t: number): number => 0.5 + 0.5 * Math.sin(t * 4.5);

/** A round disc of cells of radius `r` centred on a cell. */
function disc(ctx: CanvasRenderingContext2D, at: Pt, r: number): void {
  const x = Math.round(at.x), y = Math.round(at.y);
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.round(Math.sqrt(r * r - dy * dy + r * 0.8));
    ctx.fillRect(x - half, y + dy, half * 2 + 1, 1);
  }
}

/**
 * A halo round the head, in translucent cells so it stays on the lattice. It
 * breathes on the wall clock: the one part of a standing wizard never still.
 */
function paintGlow(ctx: CanvasRenderingContext2D, at: Pt, t: number): void {
  const k = pulseOf(t);
  ctx.fillStyle = `rgba(136,136,255,${(0.14 + 0.12 * k).toFixed(2)})`;
  disc(ctx, at, 6);
  ctx.fillStyle = `rgba(170,180,255,${(0.18 + 0.16 * k).toFixed(2)})`;
  disc(ctx, at, 4);
}

/**
 * Look A's head: a crook of wood curled round a round orb. The orb is five
 * cells across, lit on its upper left with a white core.
 */
function paintOrbHead(ctx: CanvasRenderingContext2D, at: Pt, cos: number, sin: number, p: StaffPose): void {
  paintGlow(ctx, at, p.t);
  // The crook: two prongs of wood either side of the orb's base.
  const px = -sin, py = cos;
  ctx.fillStyle = p.wash(p.rig.wood.body);
  for (const s of [-1, 1]) {
    plotLine(ctx, { x: at.x - cos * 2 + px * s * 2, y: at.y - sin * 2 + py * s * 2 },
      { x: at.x + px * s * 3, y: at.y + py * s * 3 }, 2);
  }
  const x = Math.round(at.x), y = Math.round(at.y);
  ctx.fillStyle = ORB_DARK;
  disc(ctx, at, 3);
  ctx.fillStyle = ORB;
  ctx.fillRect(x - 2, y - 2, 4, 4);
  ctx.fillRect(x - 3, y - 1, 1, 2);
  ctx.fillRect(x - 1, y - 3, 2, 1);
  ctx.fillStyle = ORB_LIT;
  ctx.fillRect(x - 2, y - 2, 2, 2);
  ctx.fillStyle = ORB_CORE;
  ctx.fillRect(x - 2, y - 2, 1, 1);
}

/**
 * Look B's head: an iron ferrule and claws holding a long cut crystal along
 * the aim. The butt is shod in iron too, for a staff that is also a weapon.
 */
function paintCrystalHead(ctx: CanvasRenderingContext2D, at: Pt, butt: Pt, cos: number, sin: number, p: StaffPose): void {
  paintGlow(ctx, { x: at.x + cos, y: at.y + sin }, p.t);
  ctx.fillStyle = p.wash(IRON_DARK);
  plotLine(ctx, butt, { x: butt.x + cos * 2, y: butt.y + sin * 2 }, 2);
  // The ferrule and two claws either side of the crystal's base, each claw
  // two cells, the floor.
  const px = -sin, py = cos;
  ctx.fillStyle = p.wash(IRON);
  plotLine(ctx, { x: at.x - cos * 3, y: at.y - sin * 3 }, { x: at.x - cos * 1, y: at.y - sin * 1 }, 3);
  for (const s of [-1, 1]) {
    plotLine(ctx, { x: at.x - cos + px * s * 2, y: at.y - sin + py * s * 2 },
      { x: at.x + cos + px * s * 2, y: at.y + sin + py * s * 2 }, 2);
  }
  // The crystal: a long diamond along the aim, its lit face up.
  const tip = { x: at.x + cos * 5, y: at.y + sin * 5 };
  ctx.fillStyle = ORB_DARK;
  plotLine(ctx, at, tip, 3);
  ctx.fillStyle = ORB;
  plotLine(ctx, at, { x: at.x + cos * 4, y: at.y + sin * 4 }, 2);
  ctx.fillStyle = ORB_LIT;
  plotOverlay(ctx, { x: at.x + cos, y: at.y + sin }, { x: at.x + cos * 3, y: at.y + sin * 3 });
  ctx.fillStyle = ORB_CORE;
  overlay(ctx, tip.x, tip.y);
}
