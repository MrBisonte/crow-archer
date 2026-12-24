/**
 * The knight's spear arm and his weapon, drawn live rather than baked into the
 * body grid: the spear or the fire sword turns to the aim and drives out
 * through a thrust, and the arm follows the hand.
 *
 * Plotted in whole cells, not stroked, so the weapon has the same hard edge as
 * the sprite holding it. One painter for every surface: the single-player
 * game, a match and the character-select preview each set up the mirrored
 * transform at the body's origin and hand over the pose's rig from
 * `KNIGHT_ARTS[kind].rig`, so the arm leaves the shoulder the body was drawn
 * with.
 */

import type { KnightRig, RigPoint } from './heroes/knight';

/** The weapon in the hand. */
export type KnightWeapon =
  /** The spear. `reach` is the reach the hit is decided by; the tip lands about there. */
  | { readonly kind: 'spear'; readonly reach: number; readonly tip: SpearTip }
  /** The fire sword. `blade` is its length in pixels; `t` drives the heat shimmer. */
  | { readonly kind: 'fireSword'; readonly blade: number; readonly t: number };

/** How the spearhead is lit: plain steel, or the white flash over the frames a thrust can land. */
export type SpearTip = 'steel' | 'flash';

export interface KnightWeaponPose {
  /** Aim angle in the mirrored local frame, not the world angle. */
  readonly aim: number;
  /** Pixels the weapon has driven out along the aim, through a thrust. */
  readonly push: number;
  readonly weapon: KnightWeapon;
  readonly rig: KnightRig;
  /** The hit flash or the down wash, applied to every colour. */
  readonly wash: (colour: string) => string;
}

/** The forearm, elbow to fist, at rest. */
const FOREARM = 9;
/** How much of a thrust's push the arm itself takes; the spear slides through the fist for the rest. */
const ARM_SHARE = 0.4;
/** How far the spear's butt runs back behind the fist. */
const BUTT = 12;
/** The spearhead's length. */
const HEAD = 13;
/**
 * How far in front of the origin the fist sits at rest, which the shaft
 * length gives back so the tip lands where the reach says it does.
 */
const GRIP_FORWARD = 6;

const WOOD = '#6A4420';
const WOOD_LIT = '#A87A44';
const WOOD_DARK = '#40280E';
const BINDING = '#2E1C0C';
const HEAD_STEEL = '#B8C2D2';
const HEAD_LIT = '#F0F4FA';
const HEAD_DARK = '#6A7488';
const FLASH = '#FFFFFF';
/** The outline every live part is ringed in, the body's own ink, so arm and haft read against the body. */
const INK = '#07080E';

const BLADE_HOT = '#FF3A0E';
const BLADE_CORE = '#FFC23A';
const BLADE_EDGE = '#A81E06';
const GUARD = '#8A8E98';
const GRIP = '#4A2C10';
const EMBER = '#FF7A1F';

interface Pt { readonly x: number; readonly y: number }

/** A square mark `w` cells wide centred on a point, snapped to the cell lattice. */
function cell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  const h = Math.floor(w / 2);
  ctx.fillRect(Math.round(x) - h, Math.round(y) - h, w, w);
}

/** A straight run of cells `w` wide from `a` to `b`. */
function plotLine(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, w: number): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
  for (let i = 0; i <= n; i++) cell(ctx, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, w);
}

const along = (p: Pt, d: Pt, k: number): Pt => ({ x: p.x + d.x * k, y: p.y + d.y * k });

/**
 * The side of a line that faces the light, as a unit offset: up and to the
 * left whatever the aim, so a lit edge never ends up underneath. `d` is the
 * line's direction, a unit vector. Every live weapon lights its edges by this
 * one rule: the bow, the crossbow and the staff import it from here.
 */
export function litSide(d: Pt): Pt {
  const n = { x: d.y, y: -d.x };
  return n.x + n.y <= 0 ? n : { x: -n.x, y: -n.y };
}

/** A plate limb two cells thick, lit along the edge toward the light. */
function plotPlateLimb(ctx: CanvasRenderingContext2D, a: RigPoint, b: RigPoint, p: KnightWeaponPose): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const lit = litSide(d);
  ctx.fillStyle = p.wash(INK);
  plotLine(ctx, a, b, 4);
  ctx.fillStyle = p.wash(p.rig.steel[1]!);
  plotLine(ctx, along(a, lit, -1), along(b, lit, -1), 2);
  ctx.fillStyle = p.wash(p.rig.steel[2]!);
  plotLine(ctx, a, b, 2);
  ctx.fillStyle = p.wash(p.rig.steel[3]!);
  plotLine(ctx, along(a, lit, 0.7), along(b, lit, 0.7), 1);
}

/** The gauntlet closed on the haft, over it: a lit knuckle row and a brass cuff. */
function plotFist(ctx: CanvasRenderingContext2D, at: Pt, d: Pt, p: KnightWeaponPose): void {
  const lit = litSide(d);
  ctx.fillStyle = p.wash(INK);
  cell(ctx, at.x, at.y, 6);
  ctx.fillStyle = p.wash(p.rig.steel[1]!);
  cell(ctx, at.x, at.y, 4);
  ctx.fillStyle = p.wash(p.rig.steel[2]!);
  cell(ctx, at.x + lit.x * 0.5, at.y + lit.y * 0.5, 3);
  ctx.fillStyle = p.wash(p.rig.steel[4]!);
  cell(ctx, at.x + lit.x * 1.2, at.y + lit.y * 1.2, 1);
  ctx.fillStyle = p.wash(p.rig.brass);
  plotLine(ctx, along(along(at, d, -3), lit, 1), along(along(at, d, -3), lit, -1), 2);
}

/** The spear from its butt to its leaf head, the grip at `g`. */
function plotSpear(ctx: CanvasRenderingContext2D, g: Pt, d: Pt, reach: number, tip: SpearTip, p: KnightWeaponPose): void {
  const lit = litSide(d);
  const shaft = Math.max(10, reach - GRIP_FORWARD - HEAD);
  const end = along(g, d, shaft);
  const butt = along(g, d, -BUTT);
  // The haft: ringed in ink, a dark underside, wood, and a lit edge on top.
  ctx.fillStyle = p.wash(INK);
  plotLine(ctx, along(butt, d, -1), along(end, d, 1), 4);
  ctx.fillStyle = p.wash(WOOD_DARK);
  plotLine(ctx, along(butt, lit, -0.8), along(end, lit, -0.8), 2);
  ctx.fillStyle = p.wash(WOOD);
  plotLine(ctx, butt, end, 2);
  ctx.fillStyle = p.wash(WOOD_LIT);
  plotLine(ctx, along(butt, lit, 0.6), along(end, lit, 0.6), 1);
  // Leather bindings, two cells across the haft so they survive a scale down.
  ctx.fillStyle = p.wash(BINDING);
  for (const k of [10, shaft - 4]) plotLine(ctx, along(along(g, d, k), lit, 1), along(along(g, d, k), lit, -1), 2);
  // The ferrule on the butt.
  ctx.fillStyle = p.wash(HEAD_DARK);
  plotLine(ctx, butt, along(butt, d, 3), 3);
  // The leaf head: a socket, a blade that swells and comes to a point.
  const flash = tip === 'flash';
  ctx.fillStyle = p.wash(INK);
  for (let k = -1; k <= HEAD + 1; k++) {
    const t = Math.max(0, Math.min(1, k / HEAD));
    const c = along(end, d, k);
    cell(ctx, c.x, c.y, headWidth(t) + 2);
  }
  if (flash) { ctx.shadowColor = FLASH; ctx.shadowBlur = 8; }
  ctx.fillStyle = p.wash(flash ? FLASH : HEAD_STEEL);
  for (let k = 0; k <= HEAD; k++) {
    const c = along(end, d, k);
    cell(ctx, c.x, c.y, headWidth(k / HEAD));
  }
  ctx.shadowBlur = 0;
  // The fuller's lit and shaded faces, in a second pass so the next step of
  // the blade does not paint over them.
  if (flash) return;
  for (let k = 2; k < HEAD - 1; k++) {
    if (headWidth(k / HEAD) < 3) continue;
    const c = along(end, d, k);
    ctx.fillStyle = p.wash(HEAD_LIT);
    cell(ctx, c.x + lit.x, c.y + lit.y, 1);
    ctx.fillStyle = p.wash(HEAD_DARK);
    cell(ctx, c.x - lit.x, c.y - lit.y, 1);
  }
}

/** The leaf head's width at `t` along it: a socket, a swell, a point. */
function headWidth(t: number): number {
  return t < 0.2 ? 2 : Math.max(1, Math.round(5 * Math.sin(Math.PI * Math.min(1, (t - 0.1) * 1.05))));
}

/** The fire sword from its pommel to its point, the grip at `g`. */
function plotFireSword(ctx: CanvasRenderingContext2D, g: Pt, d: Pt, blade: number, t: number, p: KnightWeaponPose): void {
  const lit = litSide(d);
  ctx.fillStyle = p.wash(INK);
  plotLine(ctx, along(g, d, -8), along(g, d, 3), 4);
  plotLine(ctx, along(along(g, d, 3), lit, 5), along(along(g, d, 3), lit, -5), 4);
  ctx.fillStyle = p.wash(GRIP);
  plotLine(ctx, along(g, d, -6), along(g, d, 2), 2);
  ctx.fillStyle = p.wash(GUARD);
  plotLine(ctx, along(along(g, d, 3), lit, 4), along(along(g, d, 3), lit, -4), 2);
  cell(ctx, along(g, d, -7).x, along(g, d, -7).y, 3);
  ctx.shadowColor = EMBER;
  ctx.shadowBlur = 12 + 4 * Math.sin(t * 10);
  const width = (k: number): number => (k > blade - 4 ? Math.max(1, blade - k + 1) : 4);
  ctx.fillStyle = p.wash(BLADE_HOT);
  for (let k = 0; k <= blade; k++) {
    const c = along(g, d, 5 + k);
    cell(ctx, c.x, c.y, width(k));
  }
  ctx.shadowBlur = 0;
  // The cooler edge and the white-hot core, in a second pass so the next step
  // of the blade does not paint over them.
  for (let k = 0; k <= blade - 3; k++) {
    const c = along(g, d, 5 + k);
    ctx.fillStyle = p.wash(BLADE_EDGE);
    cell(ctx, c.x - lit.x * 1.5, c.y - lit.y * 1.5, 1);
    ctx.fillStyle = p.wash(BLADE_CORE);
    cell(ctx, c.x + lit.x * 0.5, c.y + lit.y * 0.5, 1);
  }
}

/**
 * Paints the spear arm and the weapon in its fist, or the weapon alone where
 * the body has let go of it.
 *
 * Expects the caller's transform to already be at the body's origin and
 * mirrored for facing. Leaves `fillStyle` dirty; every caller is already inside
 * its own save/restore pair.
 */
export function paintKnightWeapon(ctx: CanvasRenderingContext2D, p: KnightWeaponPose): void {
  const aim = p.rig.aim ?? p.aim;
  const hand = p.rig.hand;
  if (hand.kind === 'dropped') {
    const d = { x: Math.cos(hand.angle), y: Math.sin(hand.angle) };
    plotWeapon(ctx, hand.at, d, p);
    return;
  }
  const d = { x: Math.cos(aim), y: Math.sin(aim) };
  const fist = along(hand.elbow, d, FOREARM + p.push * ARM_SHARE);
  const grip = along(fist, d, p.push * (1 - ARM_SHARE));
  plotPlateLimb(ctx, hand.shoulder, hand.elbow, p);
  plotWeapon(ctx, grip, d, p);
  plotPlateLimb(ctx, hand.elbow, fist, p);
  // The couter, the round plate over the elbow.
  ctx.fillStyle = p.wash(p.rig.steel[2]!);
  cell(ctx, hand.elbow.x, hand.elbow.y, 3);
  ctx.fillStyle = p.wash(p.rig.steel[4]!);
  cell(ctx, hand.elbow.x - 1, hand.elbow.y - 1, 1);
  plotFist(ctx, fist, d, p);
}

function plotWeapon(ctx: CanvasRenderingContext2D, g: Pt, d: Pt, p: KnightWeaponPose): void {
  const w = p.weapon;
  if (w.kind === 'spear') plotSpear(ctx, g, d, w.reach, w.tip, p);
  else plotFireSword(ctx, g, d, w.blade, w.t, p);
}
