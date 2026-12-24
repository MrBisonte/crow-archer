/**
 * The mounted knight: horse and rider as one grid, 48x41, facing +x.
 *
 * One grid rather than two stacked draws: the two never move apart while the
 * knight lives, and the fall is drawn as one picture. The hooves stand on row
 * 39, ten rows under the origin row 29, the ground point of the 34x28 mount
 * (hooves on row 26, ten under the origin row 16). The body is 1.4x the old
 * 28 rows; the two rows over it are headroom for the plume and the lance.
 *
 * The lance is carried slanted up and forward, never level, so at rest the
 * retinue's rider cannot be mistaken for the enemy commander, whose lance is
 * couched. It comes down level only in the thrust.
 *
 * ```
 * look A  grey destrier in a cream caparison with a trim hem; great helm with a trim plume
 * look B  bay rouncey with a trim saddle cloth; iron cap and padded jack
 * ```
 *
 * The horse walks on four legs a quarter cycle apart (near hind, near fore,
 * far hind, far fore), so each of the six walk frames is its own drawing.
 */

import { makePixelGrid, selectiveOutline, setPixel, pixelRect, type PixelGrid } from '../pixel-grid';
import type { Pose } from '../pose';
import type { Look } from '../heroes/looks';
import { ball, layDown, limb, ramp, rod, stamp, tone, type Cell, type Palette, type Ramp } from './paint';
import { EYE_SHUT, EYE_WINCE, IRON_CAP, JACK, SURCOAT, paintHand, paintRank, type Head } from './parts';
import type { Eye } from './figure';
import { GUARD_INK } from './foot';

export const MOUNTED_SPRITE = { w: 48, h: 41 } as const;
export const MOUNTED_ORIGIN_ROW = 29;
/** The row the hooves stand on. */
export const HOOF_ROW = 39;

/** The household knight's great helm. Its eye slit is in steel shade, not the outline ink. */
const GREAT_HELM: Head = {
  eye: { x: 9, y: 5 },
  rows: [
    '....zZZZz....',
    '...zZZZzzv...',
    '..zZZzzzzzv..',
    '..zZzzzzzvvV.',
    '..zZzzzzzzvV.',
    '..zzzzzVVVVV.',
    '..zzzzzzvvvV.',
    '..zzzzzzVvVV.',
    '..vzzzzzzvvV.',
    '..VvvvvvvvVV.',
    '...VVVVVVV...',
  ],
};

const add = (a: Cell, x: number, y: number): Cell => ({ x: a.x + x, y: a.y + y });

// ── The horse's pose ────────────────────────────────────────────────────────

/** One leg: how far its hoof sits forward of rest, and how high it is lifted. */
interface HoofAt { readonly dx: number; readonly lift: number }

/** Everything about the horse that moves between poses. */
interface Mount {
  /** Rows the whole horse sits lower: a stumble, a fall. */
  readonly drop: number;
  /** Rows the forehand rises (positive) or sinks (negative) relative to the quarters. */
  readonly rear: number;
  /** Where the poll is, relative to rest. */
  readonly head: Cell;
  /** near hind, near fore, far hind, far fore */
  readonly legs: readonly [HoofAt, HoofAt, HoofAt, HoofAt];
  /** Columns the tail trails. */
  readonly tail: number;
}

const STILL_LEGS: Mount['legs'] = [{ dx: 0, lift: 0 }, { dx: 0, lift: 0 }, { dx: 0, lift: 0 }, { dx: 0, lift: 0 }];

/** Phase offsets of the four legs in a walk, as fractions of a cycle. */
const LEG_PHASE = [0, 0.25, 0.5, 0.75] as const;
const HOOF_THROW = 3;

function walkMount(f: number): Mount {
  const legs = LEG_PHASE.map((ph) => {
    const a = (f / 6 + ph) * Math.PI * 2;
    return { dx: Math.round(Math.cos(a) * HOOF_THROW), lift: Math.max(0, Math.round(-Math.sin(a) * 3)) };
  }) as unknown as Mount['legs'];
  const nod = f % 3 === 0 ? 1 : 0;
  return { drop: 0, rear: 0, head: { x: 0, y: nod }, legs, tail: [2, 3, 2, 1, 0, 1][f]! };
}

function idleMount(f: number): Mount {
  // A breath, a nod toward the ground and back, the tail swishing.
  return { drop: 0, rear: 0, head: { x: 0, y: [0, 1, 2, 1][f]! }, legs: STILL_LEGS, tail: [0, 1, 2, 1][f]! };
}

/** The thrust: the horse collects, then lunges with the lance. */
const ATTACK_MOUNT: readonly Mount[] = [
  { drop: 0, rear: 1, head: { x: -1, y: -1 }, legs: STILL_LEGS, tail: 1 },
  { drop: 0, rear: 0, head: { x: 0, y: 0 }, legs: [{ dx: -1, lift: 0 }, { dx: 1, lift: 0 }, { dx: 1, lift: 0 }, { dx: -1, lift: 0 }], tail: 2 },
  { drop: 0, rear: -1, head: { x: 2, y: 1 }, legs: [{ dx: -2, lift: 0 }, { dx: 3, lift: 1 }, { dx: 1, lift: 0 }, { dx: 1, lift: 0 }], tail: 4 },
  { drop: 0, rear: 0, head: { x: 1, y: 1 }, legs: [{ dx: -1, lift: 0 }, { dx: 2, lift: 0 }, { dx: 1, lift: 0 }, { dx: 0, lift: 0 }], tail: 3 },
];

/** Shied at a blow: forehand up, head thrown back, a fore hoof off the ground. */
const HIT_MOUNT: Mount = {
  drop: 0, rear: 2, head: { x: -2, y: -2 }, legs: [{ dx: 1, lift: 0 }, { dx: 1, lift: 3 }, { dx: 0, lift: 0 }, { dx: -1, lift: 1 }], tail: 4,
};

/** The stumble: head drops, the fore knees start to go. */
const STUMBLE_MOUNT: Mount = {
  drop: 1, rear: -2, head: { x: 1, y: 4 }, legs: [{ dx: 0, lift: 0 }, { dx: -1, lift: 0 }, { dx: 0, lift: 0 }, { dx: -1, lift: 0 }], tail: 1,
};

/** Down on the fore knees, quarters still up. */
const KNEEL_MOUNT: Mount = {
  drop: 2, rear: -5, head: { x: 1, y: 7 }, legs: [{ dx: 0, lift: 0 }, { dx: -2, lift: 0 }, { dx: 0, lift: 0 }, { dx: -2, lift: 0 }], tail: 0,
};

// ── Painting the horse ──────────────────────────────────────────────────────

/** Where a horse at rest has its parts. The pose moves them. */
const HORSE = {
  barrel: { x: 22, y: 26 },
  rump: { x: 13, y: 24 },
  chest: { x: 32, y: 25 },
  withers: { x: 31, y: 20 },
  poll: { x: 40, y: 11 },
  /** Where each leg leaves the body, near hind, near fore, far hind, far fore. */
  hips: [{ x: 14, y: 28 }, { x: 32, y: 29 }, { x: 11, y: 28 }, { x: 29, y: 29 }] as const,
} as const;

function coat(pal: Palette): readonly [string, string, string, string] {
  return [tone(pal, '1'), tone(pal, '2'), tone(pal, '3'), tone(pal, '4')];
}

/** The vertical offset of a point on the horse, given how far forward it is: the forehand rears or sinks about the quarters. */
const tilt = (m: Mount, x: number): number => m.drop - Math.round(m.rear * Math.max(0, (x - 12) / 22));

/** One leg from its hip to its hoof: an upper limb, a knee or hock, a cannon, a hoof. */
function paintHorseLeg(g: PixelGrid, pal: Palette, hip: Cell, hoof: HoofAt, side: 'near' | 'far', end: 'fore' | 'hind', m: Mount): void {
  const top = { x: hip.x, y: hip.y + tilt(m, hip.x) };
  const ground = HOOF_ROW - hoof.lift;
  const foot = { x: hip.x + hoof.dx, y: ground - 1 };
  // A knee bends forward, a hock backward; a lifted leg folds more.
  const fold = end === 'fore' ? 1 + hoof.lift : -1 - Math.round(hoof.lift / 2);
  const joint = { x: Math.round((top.x + foot.x) / 2) + fold, y: Math.round(top.y + (foot.y - top.y) * 0.5) };
  const r: Ramp = side === 'near' ? ramp(pal, '1', '2', '3') : ramp(pal, '3', '3', '4');
  limb(g, top, add(joint, 0, -1), joint, 3, r);
  limb(g, joint, add(foot, 0, -1), foot, 2, r);
  pixelRect(g, foot.x - 1, ground - 1, 3, 1, tone(pal, side === 'near' ? '2' : '4'));
  pixelRect(g, foot.x - 1, ground, 3, 1, tone(pal, '7'));
}

/** The horse's neck and head, from the withers up to the poll and down the face to the muzzle. */
function paintForehand(g: PixelGrid, pal: Palette, m: Mount, look: Look): void {
  const [c1, c2, c3, c4] = coat(pal);
  const w = add(HORSE.withers, 0, tilt(m, HORSE.withers.x));
  const p = add(HORSE.poll, m.head.x, m.head.y + tilt(m, HORSE.poll.x));
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = w.x + (p.x - w.x) * t, y = w.y + (p.y - w.y) * t;
    ball(g, x, y + 2, 4.6 - 2 * t, 4.2 - 1.6 * t, c1, c2, c3, c4);
  }
  // The head: down and forward from the poll to the muzzle.
  const muzzle = add(p, 5, 6);
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    ball(g, p.x + (muzzle.x - p.x) * t, p.y + (muzzle.y - p.y) * t, 2.8 - 0.6 * t, 2.6 - 0.4 * t, c1, c2, c3, c4);
  }
  pixelRect(g, muzzle.x - 1, muzzle.y, 3, 2, tone(pal, '3'));
  setPixel(g, muzzle.x + 1, muzzle.y, tone(pal, '4'));
  // Ear and eye. The eye is the horse's darkest coat tone, never the outline ink.
  pixelRect(g, p.x - 1, p.y - 4, 2, 3, c2);
  setPixel(g, p.x - 1, p.y - 4, c1);
  setPixel(g, p.x + 1, p.y + 1, tone(pal, '6'));
  // The mane, along the crest of the neck, two cells deep.
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(w.x + (p.x - w.x) * t - 2), y = Math.round(w.y + (p.y - w.y) * t - 2 + 2 * (1 - t));
    pixelRect(g, x, y, 2, 2, tone(pal, look === 'a' ? '3' : '5'));
    setPixel(g, x, y, tone(pal, look === 'a' ? '2' : '6'));
  }
  // The bridle: a brow band and a noseband in leather.
  pixelRect(g, p.x, p.y - 1, 2, 1, tone(pal, 'm'));
  pixelRect(g, muzzle.x - 2, muzzle.y - 2, 2, 3, tone(pal, 'm'));
}

/** The barrel, quarters and chest, and the tail. */
function paintBarrel(g: PixelGrid, pal: Palette, m: Mount, look: Look): void {
  const [c1, c2, c3, c4] = coat(pal);
  const at = (c: Cell): Cell => add(c, 0, tilt(m, c.x));
  const rump = at(HORSE.rump);
  // Tail first, so its root is buried in the quarters.
  const root = add(rump, -5, -3);
  limb(g, root, { x: root.x - 2 - m.tail, y: root.y + 5 }, { x: root.x - 1 - m.tail, y: HOOF_ROW - 6 - m.drop }, 3,
    ramp(pal, look === 'a' ? '2' : '5', look === 'a' ? '3' : '6', look === 'a' ? '4' : '6'));
  const b = at(HORSE.barrel);
  ball(g, b.x, b.y, 12, 5.2, c1, c2, c3, c4);
  ball(g, rump.x, rump.y, 6.4, 6, c1, c2, c3, c4);
  const ch = at(HORSE.chest);
  ball(g, ch.x, ch.y, 5, 5.8, c1, c2, c3, c4);
}

/** Look A's caparison: cream cloth over the barrel, its hem dagged in the trim. */
function paintCaparison(g: PixelGrid, pal: Palette, m: Mount): void {
  for (let x = 9; x <= 36; x++) {
    const top = 20 + tilt(m, x) + (x < 14 ? 14 - x : 0) / 2;
    const hem = 29 + tilt(m, x) + ((x >> 1) % 2);
    for (let y = Math.round(top); y <= hem; y++) {
      const lit = y < top + 2 || x < 12;
      setPixel(g, x, y, tone(pal, lit ? 'C' : x > 33 ? 'd' : 'c'));
    }
    setPixel(g, x, hem, tone(pal, '#'));
    setPixel(g, x, hem - 1, tone(pal, '*'));
  }
}

/** Look B's saddle cloth: a square of the trim under a plain saddle. */
function paintSaddleCloth(g: PixelGrid, pal: Palette, m: Mount): void {
  const y = 20 + tilt(m, 20);
  pixelRect(g, 15, y, 11, 6, tone(pal, '*'));
  pixelRect(g, 15, y + 5, 11, 1, tone(pal, '#'));
  pixelRect(g, 25, y, 1, 6, tone(pal, '#'));
}

// ── The rider ───────────────────────────────────────────────────────────────

/** What the rider does in a pose: lean, the eye, where the lance hand is and where the tip points. */
interface Rider {
  readonly lean: number;
  readonly drop: number;
  readonly eye: Eye;
  readonly hand: Cell;
  readonly tip: Cell;
}

const REST_RIDER: Rider = { lean: 0, drop: 0, eye: 'open', hand: { x: 30, y: 19 }, tip: { x: 39, y: 2 } };

const ATTACK_RIDER: readonly Rider[] = [
  { lean: -1, drop: 0, eye: 'open', hand: { x: 28, y: 17 }, tip: { x: 34, y: 2 } },
  { lean: 0, drop: 0, eye: 'open', hand: { x: 29, y: 18 }, tip: { x: 45, y: 8 } },
  { lean: 2, drop: 1, eye: 'open', hand: { x: 33, y: 18 }, tip: { x: 47, y: 16 } },
  { lean: 1, drop: 1, eye: 'open', hand: { x: 32, y: 19 }, tip: { x: 46, y: 23 } },
];

const RIDER_HEAD: Cell = { x: 15, y: 2 };
const RIDER_TORSO: Cell = { x: 17, y: 12 };
const RIDER_RANK: Cell = { x: 18, y: 13 };

function paintLance(g: PixelGrid, pal: Palette, hand: Cell, tip: Cell): void {
  const dx = tip.x - hand.x, dy = tip.y - hand.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const butt = { x: Math.round(hand.x - ux * 8), y: Math.round(hand.y - uy * 8) };
  rod(g, butt, tip, tone(pal, 'R'), tone(pal, 'q'));
  // A steel point, and the vamplate guarding the hand.
  for (let k = 0; k < 3; k++) pixelRect(g, Math.round(tip.x - ux * k), Math.round(tip.y - uy * k), 2, 2, tone(pal, k === 0 ? 'Z' : 'z'));
  ball(g, hand.x + ux * 2, hand.y + uy * 2, 1.8, 1.8, tone(pal, 'Z'), tone(pal, 'z'), tone(pal, 'v'), tone(pal, 'V'));
  // The pennon, in the trim, streaming back from below the point.
  const base = { x: tip.x - ux * 4, y: tip.y - uy * 4 };
  for (let i = 0; i < 6; i++) {
    const x = Math.round(base.x - i - ux * i * 0.3), y = Math.round(base.y - uy * i * 0.6 + 1);
    pixelRect(g, x, y, 1, Math.max(2, 4 - Math.floor(i / 2)), tone(pal, i % 2 ? '#' : '*'));
  }
}

function paintRider(g: PixelGrid, pal: Palette, look: Look, r: Rider, m: Mount, rank: number, layer: 'behind' | 'front'): void {
  const y = tilt(m, 22) + r.drop;
  const u = { x: r.lean, y };
  if (layer === 'behind') {
    // The far arm on the reins, behind the body.
    const sh = add({ x: 20, y: 15 }, u.x, u.y);
    limb(g, sh, add(sh, 3, 4), add({ x: 28, y: 20 }, 0, y), 3, look === 'a' ? ramp(pal, 'N', 'N', 'V') : ramp(pal, 'c', 'd', 'D'));
    return;
  }
  // The near leg down the flank, in plate or in hose, and its stirrup.
  const hip = { x: 21, y: 21 + y };
  const legR = look === 'a' ? ramp(pal, 'Z', 'z', 'v') : ramp(pal, 'P', 'p', 'o');
  limb(g, hip, { x: 26, y: 24 + y }, { x: 25, y: 29 + y }, 3, legR);
  pixelRect(g, 24, 29 + y, 4, 2, tone(pal, 'b'));
  pixelRect(g, 24, 31 + y, 4, 1, tone(pal, 'V'));
  stamp(g, look === 'a' ? SURCOAT : JACK, RIDER_TORSO.x + u.x, RIDER_TORSO.y + u.y, pal);
  const head = look === 'a' ? GREAT_HELM : IRON_CAP;
  const hx = RIDER_HEAD.x + u.x, hy = RIDER_HEAD.y + u.y;
  if (look === 'a') {
    // The plume, in the trim, trailing back off the crown.
    pixelRect(g, hx + 2, hy - 1, 5, 2, tone(pal, '*'));
    pixelRect(g, hx, hy, 3, 3, tone(pal, '#'));
  }
  stamp(g, head.rows, hx, hy, pal);
  if (r.eye !== 'open' && look === 'b') stamp(g, r.eye === 'shut' ? EYE_SHUT : EYE_WINCE, hx + head.eye.x - 1, hy + head.eye.y, pal);
  paintRank(g, pal, rank, add(RIDER_RANK, u.x, u.y));
  // The lance arm and the lance.
  const hand = add(r.hand, 0, y);
  const tip = add(r.tip, 0, Math.min(y, 0));
  paintLance(g, pal, hand, tip);
  const sh = add({ x: 24, y: 15 }, u.x, u.y);
  limb(g, sh, add(sh, 1, 4), hand, 3, look === 'a' ? ramp(pal, 'n', 'n', 'N') : ramp(pal, 'C', 'c', 'd'));
  paintHand(g, hand, pal);
}

// ── The fall ────────────────────────────────────────────────────────────────

/** The horse on its side, legs folded under, neck out along the ground; the rider thrown clear behind. */
function paintFallen(g: PixelGrid, pal: Palette, look: Look, settled: 'falling' | 'still', rank: number): void {
  const [c1, c2, c3, c4] = coat(pal);
  const lift = settled === 'falling' ? 2 : 0;
  const floor = HOOF_ROW - lift;
  // The lance, dropped along the ground behind the horse.
  rod(g, { x: 1, y: floor - 2 }, { x: 46, y: floor - 4 - lift }, tone(pal, 'R'), tone(pal, 'q'));
  limb(g, { x: 8, y: floor - 7 }, { x: 4, y: floor - 3 }, { x: 2, y: floor }, 3, ramp(pal, look === 'a' ? '2' : '5', look === 'a' ? '3' : '6', '4'));
  // The far legs, half hidden behind the belly.
  for (const [hip, knee, hoof] of [[16, 12, 9], [30, 34, 37]] as const) {
    limb(g, { x: hip, y: floor - 5 }, { x: knee, y: floor - 3 }, { x: hoof, y: floor - 1 }, 3, ramp(pal, '3', '4', '4'));
  }
  ball(g, 22, floor - 6, 13, 5.4, c1, c2, c3, c4);
  ball(g, 11, floor - 7, 5.4, 5, c1, c2, c3, c4);
  // The near legs, thrown out from the belly along the ground.
  for (const [hip, knee, hoof] of [[13, 8, 3], [31, 37, 41]] as const) {
    limb(g, { x: hip, y: floor - 3 }, { x: knee, y: floor - 2 }, { x: hoof, y: floor - 1 }, 3, ramp(pal, '1', '2', '3'));
    pixelRect(g, hoof + (hoof < hip ? -2 : 1), floor - 2, 2, 3, tone(pal, '7'));
  }
  // Neck and head out along the ground.
  for (let i = 0; i <= 6; i++) ball(g, 33 + i * 1.6, floor - 7 + i * 0.6, 4 - i * 0.3, 3.4 - i * 0.2, c1, c2, c3, c4);
  ball(g, 44, floor - 3, 3, 2.4, c1, c2, c3, c4);
  pixelRect(g, 45, floor - 2, 2, 2, tone(pal, '3'));
  setPixel(g, 42, floor - 4, tone(pal, '4'));
  if (look === 'a') {
    for (let x = 12; x <= 32; x++) {
      pixelRect(g, x, floor - 10, 1, 5, tone(pal, x < 15 ? 'C' : 'c'));
      setPixel(g, x, floor - 5, tone(pal, '*'));
      setPixel(g, x, floor - 4, tone(pal, '#'));
    }
  } else {
    pixelRect(g, 16, floor - 11, 11, 5, tone(pal, '*'));
    pixelRect(g, 16, floor - 6, 11, 1, tone(pal, '#'));
  }
  // The rider, on his back across the horse's flank, head toward the tail.
  const up = makePixelGrid(MOUNTED_SPRITE.w, MOUNTED_SPRITE.h);
  stamp(up, look === 'a' ? SURCOAT : JACK, RIDER_TORSO.x, RIDER_TORSO.y, pal);
  const head = look === 'a' ? GREAT_HELM : IRON_CAP;
  stamp(up, head.rows, RIDER_HEAD.x, RIDER_HEAD.y, pal);
  if (look === 'b') stamp(up, EYE_SHUT, RIDER_HEAD.x + head.eye.x - 1, RIDER_HEAD.y + head.eye.y, pal);
  paintRank(up, pal, rank, RIDER_RANK);
  layDown(up, g, { x: 21, y: 21 }, { x: 22, y: floor - 16 });
  limb(g, { x: 22, y: floor - 12 }, { x: 27, y: floor - 15 }, { x: 31, y: floor - 12 }, 3,
    look === 'a' ? ramp(pal, 'Z', 'z', 'v') : ramp(pal, 'P', 'p', 'o'));
  pixelRect(g, 31, floor - 13, 3, 3, tone(pal, 'b'));
}

// ── The builder ─────────────────────────────────────────────────────────────

function mountOf(pose: Pose): Mount | 'falling' | 'still' {
  switch (pose.kind) {
    case 'walk': return walkMount(pose.frame);
    case 'idle': return idleMount(pose.frame);
    case 'attack': return ATTACK_MOUNT[pose.frame]!;
    case 'hit': return HIT_MOUNT;
    case 'death': return pose.frame === 0 ? STUMBLE_MOUNT : pose.frame === 1 ? KNEEL_MOUNT : pose.frame === 2 ? 'falling' : 'still';
  }
}

function riderOf(pose: Pose): Rider {
  switch (pose.kind) {
    case 'attack': return ATTACK_RIDER[pose.frame]!;
    case 'hit': return { ...REST_RIDER, lean: -2, eye: 'wince', tip: { x: 35, y: 2 } };
    case 'death': return { lean: 2, drop: 2 + pose.frame * 2, eye: 'shut', hand: { x: 31, y: 23 }, tip: { x: 46, y: 14 + pose.frame * 6 } };
    case 'idle': return { ...REST_RIDER, eye: pose.frame === 3 ? 'shut' : 'open', drop: pose.frame === 1 || pose.frame === 2 ? 0 : 0 };
    case 'walk': return { ...REST_RIDER, drop: pose.frame % 3 === 0 ? 1 : 0 };
  }
}

/** The knight, horse and rider, in one pose and look, at one rank, outlined. */
export function buildMountedGuard(pose: Pose, look: Look, pal: Palette, rank: number): PixelGrid {
  const g = makePixelGrid(MOUNTED_SPRITE.w, MOUNTED_SPRITE.h);
  const m = mountOf(pose);
  if (m === 'falling' || m === 'still') {
    paintFallen(g, pal, look, m, rank);
    return selectiveOutline(g, GUARD_INK);
  }
  const r = riderOf(pose);
  // Far legs first, then the body over their tops, then the near legs.
  paintHorseLeg(g, pal, HORSE.hips[2], m.legs[2], 'far', 'hind', m);
  paintHorseLeg(g, pal, HORSE.hips[3], m.legs[3], 'far', 'fore', m);
  paintRider(g, pal, look, r, m, rank, 'behind');
  paintBarrel(g, pal, m, look);
  paintForehand(g, pal, m, look);
  paintHorseLeg(g, pal, HORSE.hips[0], m.legs[0], 'near', 'hind', m);
  paintHorseLeg(g, pal, HORSE.hips[1], m.legs[1], 'near', 'fore', m);
  if (look === 'a') paintCaparison(g, pal, m);
  else paintSaddleCloth(g, pal, m);
  paintRider(g, pal, look, r, m, rank, 'front');
  return selectiveOutline(g, GUARD_INK);
}
