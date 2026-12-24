/**
 * What each guard on foot wears and carries, and how its arms move.
 *
 * A kit is a table row: the head and torso stamps per look, the skirt, the
 * attack stance, and two painters, one for what goes behind the body and one
 * for what goes in front. The body itself (`./figure.ts`) is shared.
 *
 * ```
 * kind          look A, the household           look B, the militia
 * archer        sallet, surcoat, hip quiver     hood, padded jack, back quiver
 * foot_soldier  kettle hat, sword, heater       iron cap, spear, round shield
 * priest        tonsure, white alb, gold cross  hood, brown habit, lantern staff
 * ```
 */

import { setPixel, pixelRect, type PixelGrid } from '../pixel-grid';
import type { Pose } from '../pose';
import type { Look } from '../heroes/looks';
import type { AttackStance, Body } from './figure';
import { ball, limb, ramp, rod, segment, stamp, tone, type Cell, type Palette, type Ramp } from './paint';
import { ALB, HABIT, HOOD, IRON_CAP, JACK, KETTLE, SALLET, SURCOAT, SKULLCAP, paintHand, type Head } from './parts';

/** Everything a kit's painters read. Shoulders are already moved by the pose. */
export interface Scene {
  readonly g: PixelGrid;
  readonly pal: Palette;
  readonly look: Look;
  readonly pose: Pose;
  readonly body: Body;
  readonly far: Cell;
  readonly near: Cell;
}

/** An arm: where its elbow and hand are, in grid cells. */
export interface Arm { readonly elbow: Cell; readonly hand: Cell }

/** Which of a kit's painters runs: the one behind the body, or the one in front. */
export type Layer = 'behind' | 'front';

export interface Kit {
  readonly head: Readonly<Record<Look, Head>>;
  readonly torso: Readonly<Record<Look, readonly string[]>>;
  /** Rows the skirt hangs below the hip. */
  readonly hem: Readonly<Record<Look, number>>;
  readonly stripe: Readonly<Record<Look, 'pale' | 'none'>>;
  /** What is worn on the chest over the torso: the priest's cross, or nothing. */
  readonly chest: 'cross' | 'none';
  readonly stance: AttackStance;
  /** The far arm in this scene. The body painter draws it, behind the torso. */
  farArm(s: Scene): Arm;
  paint(s: Scene, layer: Layer): void;
  /** The weapon on the ground once the body lies still, or in the air as it falls. */
  dropped(g: PixelGrid, pal: Palette, look: Look, floor: number, falling: 'falling' | 'still'): void;
}

const add = (a: Cell, x: number, y: number): Cell => ({ x: a.x + x, y: a.y + y });

/** The near sleeve, lit; the far one is a step darker. */
export function sleeveOf(pal: Palette, look: Look, side: 'near' | 'far', robed: 'robe' | 'kit'): Ramp {
  if (robed === 'robe' || look === 'b') {
    return side === 'near' ? ramp(pal, 'C', 'c', 'd') : ramp(pal, 'c', 'd', 'D');
  }
  return side === 'near' ? ramp(pal, 'n', 'n', 'N') : ramp(pal, 'N', 'N', 'V');
}

/** The near arm from its shoulder, and its hand. */
function nearArm(s: Scene, arm: Arm, robed: 'robe' | 'kit'): void {
  limb(s.g, s.near, arm.elbow, arm.hand, 3, sleeveOf(s.pal, s.look, 'near', robed));
  paintHand(s.g, arm.hand, s.pal);
}

/** A free arm swinging against the legs: the trailing arm of a walk. */
const swungArm = (from: Cell, swing: number): Arm => ({
  elbow: add(from, Math.round(swing), 4),
  hand: add(from, Math.round(swing * 3), 8),
});

// ── The bow ─────────────────────────────────────────────────────────────────

const STRING = '#E2D8BC';

/**
 * A bow gripped at `grip`, `half` rows each side, its tips bent `bend`
 * columns back toward the archer. The string runs tip to tip, or to `nock`
 * when drawn.
 */
function paintBow(g: PixelGrid, pal: Palette, grip: Cell, half: number, bend: number, nock: Cell | null): void {
  const at = (k: number): Cell => ({ x: grip.x - Math.round(bend * (k / half) ** 2), y: grip.y + k });
  const top = at(-half), bottom = at(half);
  if (nock) {
    segment(g, top, nock, 1, { lit: STRING, body: STRING, dark: STRING });
    segment(g, nock, bottom, 1, { lit: STRING, body: STRING, dark: STRING });
  } else {
    segment(g, add(top, -1, 0), add(bottom, -1, 0), 1, { lit: STRING, body: STRING, dark: STRING });
  }
  for (let k = -half; k <= half; k++) {
    const c = at(k);
    setPixel(g, c.x, c.y, tone(pal, Math.abs(k) >= half - 1 ? 'q' : 'R'));
    setPixel(g, c.x + 1, c.y, tone(pal, Math.abs(k) >= half - 1 ? 'q' : 'r'));
  }
  // The leather grip.
  pixelRect(g, grip.x, grip.y - 1, 2, 3, tone(pal, 'l'));
}

/** An arrow from `nock` forward to its head, two rows thick, fletched at the nock. */
function paintArrow(g: PixelGrid, pal: Palette, nock: Cell, length: number): void {
  pixelRect(g, nock.x, nock.y, length, 1, tone(pal, 'R'));
  pixelRect(g, nock.x, nock.y + 1, length, 1, tone(pal, 'q'));
  pixelRect(g, nock.x - 1, nock.y - 1, 3, 1, tone(pal, '*'));
  pixelRect(g, nock.x - 1, nock.y + 2, 3, 1, tone(pal, '#'));
  pixelRect(g, nock.x + length, nock.y - 1, 2, 4, tone(pal, 'v'));
  pixelRect(g, nock.x + length, nock.y, 3, 2, tone(pal, 'Z'));
}

/** A quiver from its mouth to its base, three cells across, with fletchings standing out of the mouth. */
function paintQuiver(g: PixelGrid, pal: Palette, mouth: Cell, base: Cell): void {
  const n = Math.max(Math.abs(base.x - mouth.x), Math.abs(base.y - mouth.y), 1);
  const at = (k: number): Cell => ({
    x: Math.round(mouth.x + ((base.x - mouth.x) * k) / n),
    y: Math.round(mouth.y + ((base.y - mouth.y) * k) / n),
  });
  for (const [dx, len, fl] of [[-1, 3, '*'], [1, 4, 'C'], [0, 2, '#']] as const) {
    for (let k = 1; k <= len; k++) {
      const c = at(-k);
      setPixel(g, c.x + dx, c.y, tone(pal, k > 1 ? fl : 'R'));
    }
  }
  for (let k = 0; k <= n; k++) {
    const c = at(k);
    setPixel(g, c.x - 1, c.y, tone(pal, 'L'));
    setPixel(g, c.x, c.y, tone(pal, 'l'));
    setPixel(g, c.x + 1, c.y, tone(pal, 'm'));
  }
  pixelRect(g, at(0).x - 1, at(0).y, 3, 1, tone(pal, 'M'));
  const band = at(Math.round(n * 0.6));
  pixelRect(g, band.x - 1, band.y, 3, 1, tone(pal, 'g'));
  pixelRect(g, at(n).x - 1, at(n).y, 3, 1, tone(pal, 'M'));
}

/** The archer's bow hand and draw hand on each attack frame, from the shoulders. */
const DRAW: readonly { near: Cell; nearElbow: Cell; far: Cell; farElbow: Cell; bend: number; arrow: 'nocked' | 'gone' }[] = [
  { near: { x: 6, y: -1 }, nearElbow: { x: 3, y: 0 }, far: { x: 6, y: -1 }, farElbow: { x: 3, y: 2 }, bend: 2, arrow: 'nocked' },
  { near: { x: 7, y: -1 }, nearElbow: { x: 4, y: -1 }, far: { x: 4, y: -2 }, farElbow: { x: 0, y: 1 }, bend: 3, arrow: 'nocked' },
  { near: { x: 7, y: -1 }, nearElbow: { x: 4, y: -1 }, far: { x: 2, y: -2 }, farElbow: { x: -3, y: -1 }, bend: 4, arrow: 'nocked' },
  { near: { x: 7, y: -1 }, nearElbow: { x: 4, y: -1 }, far: { x: -2, y: -3 }, farElbow: { x: -4, y: 0 }, bend: 1, arrow: 'gone' },
];

/** Where a standing guard's near hand hangs, holding something, for the non-attack poses. */
function carryHand(s: Scene): Arm {
  switch (s.pose.kind) {
    case 'hit': return { elbow: add(s.near, 0, 4), hand: add(s.near, 3, 5) };
    case 'death': return { elbow: add(s.near, 0, 5), hand: add(s.near, 2, 9) };
    default: return { elbow: add(s.near, 2, 4), hand: add(s.near, 5, 6) };
  }
}

const ARCHER: Kit = {
  head: { a: SALLET, b: HOOD },
  torso: { a: SURCOAT, b: JACK },
  hem: { a: 3, b: 2 },
  stripe: { a: 'pale', b: 'none' },
  chest: 'none',
  stance: { lean: [0, -1, -1, -1], drop: [0, 0, 1, 0] },
  farArm(s) {
    if (s.pose.kind === 'attack') {
      const d = DRAW[s.pose.frame]!;
      return { elbow: add(s.far, d.farElbow.x, d.farElbow.y), hand: add(s.far, d.far.x, d.far.y) };
    }
    return swungArm(s.far, s.body.armSwing);
  },
  paint(s, layer) {
    const u = { x: s.far.x - 13, y: s.far.y - 14 };
    if (layer === 'behind') {
      if (s.look === 'a') paintQuiver(s.g, s.pal, add(u, 11, 19), add(u, 8, 27));
      else paintQuiver(s.g, s.pal, add(u, 8, 12), add(u, 11, 23));
      return;
    }
    if (s.pose.kind === 'attack') {
      const d = DRAW[s.pose.frame]!;
      const grip = add(s.near, d.near.x + 1, d.near.y);
      const nock = add(s.far, d.far.x, d.far.y);
      paintBow(s.g, s.pal, grip, 8, d.bend, d.arrow === 'nocked' ? nock : null);
      if (d.arrow === 'nocked') paintArrow(s.g, s.pal, add(nock, 0, -1), grip.x - nock.x + 3);
      nearArm(s, { elbow: add(s.near, d.nearElbow.x, d.nearElbow.y), hand: add(s.near, d.near.x, d.near.y) }, 'kit');
      return;
    }
    const arm = carryHand(s);
    paintBow(s.g, s.pal, add(arm.hand, 0, 0), 8, 2, null);
    nearArm(s, arm, 'kit');
  },
  dropped(g, pal, _look, floor, falling) {
    // Flat across the shins: still on the ground, falling a little above it,
    // the moment before it lands.
    const lift = falling === 'falling' ? 3 : 0;
    for (let x = 14; x <= 30; x++) {
      const bow = Math.round(Math.sin(((x - 14) / 16) * Math.PI) * 2);
      setPixel(g, x, floor - lift - 1 - bow, tone(pal, 'R'));
      setPixel(g, x, floor - lift - bow, tone(pal, 'r'));
      setPixel(g, x, floor - lift, STRING);
    }
  },
};

// ── The foot soldier ────────────────────────────────────────────────────────

/** The household heater: a cream field, the trim as a pale, a steel rim. */
const HEATER = [
  'zZZZZZZzv',
  'ZCCC*#ccV',
  'ZCCC*#ccV',
  'zCCC*#ccV',
  'zCCc*#cdV',
  'zCcc*#cdV',
  'zCcc*#ddV',
  '.zcc*#dV.',
  '.zcc*#dV.',
  '..zc*#V..',
  '...vVV...',
];

/** The militia's round shield: planks, the trim as a band, an iron rim and boss. */
function paintRoundShield(g: PixelGrid, pal: Palette, c: Cell): void {
  ball(g, c.x, c.y, 4.6, 5.6, tone(pal, 'z'), tone(pal, 'v'), tone(pal, 'v'), tone(pal, 'V'));
  ball(g, c.x, c.y, 3.6, 4.6, tone(pal, 'R'), tone(pal, 'r'), tone(pal, 'r'), tone(pal, 'q'));
  // Plank seams, two cells long each, so they survive the scale.
  for (const dy of [-2, 2]) pixelRect(g, c.x - 3, c.y + dy, 2, 1, tone(pal, 'q'));
  pixelRect(g, c.x - 3, c.y - 1, 7, 2, tone(pal, '*'));
  pixelRect(g, c.x - 3, c.y + 1, 7, 1, tone(pal, '#'));
  ball(g, c.x + 0.5, c.y + 0.5, 1.6, 1.6, tone(pal, 'Z'), tone(pal, 'z'), tone(pal, 'v'), tone(pal, 'V'));
}

/** A blade from the hilt at `hand` toward `tip`, two cells wide, with a crossguard and pommel. */
function paintSword(g: PixelGrid, pal: Palette, hand: Cell, tip: Cell): void {
  const dx = tip.x - hand.x, dy = tip.y - hand.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const from = { x: Math.round(hand.x + ux * 2), y: Math.round(hand.y + uy * 2) };
  segment(g, from, tip, 2, { lit: tone(pal, 'Z'), body: tone(pal, 'z'), dark: tone(pal, 'v') });
  // Crossguard across the blade, pommel behind the hand.
  const px = -uy, py = ux;
  for (let k = -2; k <= 2; k++) {
    pixelRect(g, Math.round(from.x + px * k), Math.round(from.y + py * k), 2, 1, tone(pal, k < 0 ? 'G' : 'g'));
  }
  pixelRect(g, Math.round(hand.x - ux * 2) - 1, Math.round(hand.y - uy * 2) - 1, 2, 2, tone(pal, 'g'));
}

/** The pale arc a blade leaves through the strike frame. */
function paintSmear(g: PixelGrid, centre: Cell, r: number, from: number, to: number): void {
  for (let a = from; a <= to; a += 0.06) {
    const x = Math.round(centre.x + Math.cos(a) * r), y = Math.round(centre.y + Math.sin(a) * r);
    pixelRect(g, x, y, 2, 2, '#F4F8FF');
  }
}

/** A spear whose head is at `tip`, its shaft running back through `hand` to `butt`. */
function paintSpear(g: PixelGrid, pal: Palette, butt: Cell, tip: Cell): void {
  rod(g, butt, tip, tone(pal, 'R'), tone(pal, 'q'));
  const dx = tip.x - butt.x, dy = tip.y - butt.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  // A leaf head running on past the tip: five cells long, three across at its widest.
  for (let k = 0; k < 5; k++) {
    const w = k === 1 || k === 2 ? 3 : 2;
    const cx = tip.x + ux * k, cy = tip.y + uy * k;
    const ox = Math.abs(uy) > Math.abs(ux) ? 1 : 0, oy = 1 - ox;
    for (let j = 0; j < w; j++) {
      setPixel(g, Math.round(cx + ox * (j - 1)), Math.round(cy + oy * (j - 1)), tone(pal, j === 0 ? 'Z' : 'z'));
    }
  }
  setPixel(g, Math.round(tip.x - ux * 1), Math.round(tip.y - uy * 1), tone(pal, 'v'));
}

/** The household sword on each attack frame: the hand from the far shoulder, and where the tip is from the hand. */
const SWING: readonly { hand: Cell; elbow: Cell; tip: Cell; layer: Layer }[] = [
  { hand: { x: 1, y: -4 }, elbow: { x: -2, y: 0 }, tip: { x: -4, y: -9 }, layer: 'behind' },
  { hand: { x: 1, y: -6 }, elbow: { x: -2, y: -3 }, tip: { x: -9, y: -3 }, layer: 'behind' },
  { hand: { x: 10, y: 1 }, elbow: { x: 5, y: 0 }, tip: { x: 9, y: 4 }, layer: 'front' },
  { hand: { x: 8, y: 6 }, elbow: { x: 4, y: 3 }, tip: { x: 5, y: 9 }, layer: 'front' },
];

/** The militia spear on each attack frame: the hand from the far shoulder, levelled. */
const THRUST: readonly { hand: Cell; elbow: Cell; back: number; reach: number }[] = [
  { hand: { x: 0, y: 2 }, elbow: { x: -2, y: 4 }, back: 8, reach: 12 },
  { hand: { x: -3, y: 2 }, elbow: { x: -5, y: 3 }, back: 7, reach: 13 },
  { hand: { x: 7, y: 1 }, elbow: { x: 3, y: 2 }, back: 9, reach: 12 },
  { hand: { x: 5, y: 2 }, elbow: { x: 2, y: 3 }, back: 9, reach: 12 },
];

function soldierFarArm(s: Scene): Arm {
  if (s.pose.kind === 'attack') {
    const f = s.look === 'a' ? SWING[s.pose.frame]! : THRUST[s.pose.frame]!;
    return { elbow: add(s.far, f.elbow.x, f.elbow.y), hand: add(s.far, f.hand.x, f.hand.y) };
  }
  if (s.look === 'a') {
    const sw = Math.round(s.body.armSwing * 2);
    return { elbow: add(s.far, sw, 4), hand: add(s.far, 1 + sw * 2, 8) };
  }
  // Far enough back that the resting spearhead keeps a column of air from the helmet.
  return { elbow: add(s.far, -1, 4), hand: add(s.far, -4, 6) };
}

/** Where the shield's top-left (heater) or centre (round) sits, from the near shoulder. */
function shieldAt(s: Scene): Cell {
  if (s.pose.kind === 'attack') return add(s.near, s.pose.frame >= 2 ? 0 : 2, 0);
  if (s.pose.kind === 'hit') return add(s.near, 0, -1);
  return add(s.near, 1, 1);
}

const FOOT_SOLDIER: Kit = {
  head: { a: KETTLE, b: IRON_CAP },
  torso: { a: SURCOAT, b: JACK },
  hem: { a: 3, b: 2 },
  stripe: { a: 'pale', b: 'none' },
  chest: 'none',
  stance: { lean: [-1, -2, 2, 1], drop: [1, 0, 1, 1] },
  farArm: soldierFarArm,
  paint(s, layer) {
    const arm = soldierFarArm(s);
    const attack = s.pose.kind === 'attack' ? s.pose.frame : null;
    if (s.look === 'a') {
      const f = attack === null ? null : SWING[attack]!;
      const tip = f ? add(arm.hand, f.tip.x, f.tip.y) : add(arm.hand, -7, 7);
      const swordLayer = f ? f.layer : 'behind';
      if (layer === 'behind' && swordLayer === 'behind') paintSword(s.g, s.pal, arm.hand, tip);
      // The strike's arc goes down behind the body, so it shows over the
      // helmet and in front of the chest and never across the face.
      if (layer === 'behind' && attack === 2) paintSmear(s.g, add(s.far, 1, 2), 13, -1.9, -0.1);
      if (layer === 'front') {
        const at = shieldAt(s);
        stamp(s.g, HEATER, at.x, at.y, s.pal);
        if (swordLayer === 'front') {
          paintSword(s.g, s.pal, arm.hand, tip);
          paintHand(s.g, arm.hand, s.pal);
        }
      }
      return;
    }
    // Look B: the spear upright behind the body at rest, levelled over the shield to thrust.
    // At rest the shaft ends on row 5, so the head's five rows above it stay on the grid.
    if (attack === null) {
      if (layer === 'behind') paintSpear(s.g, s.pal, { x: arm.hand.x, y: 27 }, { x: arm.hand.x, y: 5 });
      if (layer === 'front') paintRoundShield(s.g, s.pal, add(shieldAt(s), 3, 5));
      return;
    }
    if (layer === 'front') {
      paintRoundShield(s.g, s.pal, add(shieldAt(s), 3, 5));
      const t = THRUST[attack]!;
      paintSpear(s.g, s.pal, add(arm.hand, -t.back, 1), add(arm.hand, t.reach, -1));
      paintHand(s.g, arm.hand, s.pal);
    }
  },
  dropped(g, pal, look, floor, falling) {
    if (look === 'a') {
      stamp(g, HEATER, falling === 'falling' ? 22 : 23, floor - 10, pal);
      paintSword(g, pal, { x: 14, y: floor }, { x: 30, y: floor - 1 });
      return;
    }
    paintSpear(g, pal, { x: 4, y: floor }, { x: 30, y: floor - 2 });
    paintRoundShield(g, pal, { x: 25, y: floor - (falling === 'falling' ? 7 : 5) });
  },
};

// ── The priest ──────────────────────────────────────────────────────────────

/** A glow of light: a hot core and a warm rim, two cells at the least. */
function paintGlow(g: PixelGrid, pal: Palette, c: Cell, r: number): void {
  ball(g, c.x, c.y, r + 1, r + 1, tone(pal, '?'), tone(pal, '?'), tone(pal, '?'), tone(pal, '?'));
  ball(g, c.x, c.y, r, r, tone(pal, '!'), tone(pal, '!'), tone(pal, '!'), tone(pal, '?'));
}

/** Rows from the staff's top to its foot. */
const STAFF_LENGTH = 23;

/** The lowest row the staff's top may sit on: the rows its head rises above it. */
const STAFF_HEADROOM: Readonly<Record<Look, number>> = { a: 6, b: 2 };

/** Look A's staff head: a gilt cross. */
function paintCrossFinial(g: PixelGrid, pal: Palette, top: Cell): void {
  pixelRect(g, top.x, top.y - 6, 2, 7, tone(pal, 'g'));
  setPixel(g, top.x, top.y - 6, tone(pal, 'G'));
  pixelRect(g, top.x - 2, top.y - 4, 6, 2, tone(pal, 'g'));
  pixelRect(g, top.x - 2, top.y - 4, 6, 1, tone(pal, 'G'));
}

/** Look B's staff head: a hook and a lantern hanging off it, lit. */
function paintLantern(g: PixelGrid, pal: Palette, top: Cell, lit: 'dim' | 'bright'): void {
  pixelRect(g, top.x, top.y - 2, 4, 2, tone(pal, 'q'));
  const at = add(top, 3, 0);
  pixelRect(g, at.x - 1, at.y, 4, 1, tone(pal, 'g'));
  pixelRect(g, at.x - 1, at.y + 1, 4, 4, tone(pal, 'm'));
  pixelRect(g, at.x, at.y + 1, 2, 3, tone(pal, lit === 'bright' ? '!' : '?'));
  pixelRect(g, at.x - 1, at.y + 5, 4, 1, tone(pal, 'g'));
  if (lit === 'bright') paintGlow(g, pal, add(at, 1, 2), 2);
}

/** The cross on the chest, the one red in the retinue. Big on purpose: it is who to protect. */
export function paintChestCross(g: PixelGrid, u: Cell, look: Look): void {
  const at = { x: 14 + u.x, y: 13 + u.y };
  const r = (x: number, y: number, w: number, h: number, c: string): void => pixelRect(g, at.x + x, at.y + y, w, h, c);
  if (look === 'a') {
    r(2, 0, 2, 8, '#D62828');
    r(0, 2, 6, 2, '#D62828');
    r(3, 0, 1, 8, '#981A1A');
    r(0, 3, 6, 1, '#981A1A');
    return;
  }
  // A cloth patch on the habit, smaller and stitched on.
  r(2, 1, 2, 6, '#D62828');
  r(0, 3, 6, 2, '#D62828');
  r(3, 1, 1, 6, '#981A1A');
}

/** The priest's free hand on each attack frame, the staff hand's lift, and the light. */
const CAST: readonly { hand: Cell; elbow: Cell; lift: number; glow: 'none' | 'hand' | 'staff' }[] = [
  { hand: { x: 9, y: 0 }, elbow: { x: 5, y: 2 }, lift: 0, glow: 'none' },
  { hand: { x: 9, y: -6 }, elbow: { x: 6, y: -1 }, lift: 2, glow: 'hand' },
  { hand: { x: 8, y: -11 }, elbow: { x: 6, y: -5 }, lift: 4, glow: 'staff' },
  { hand: { x: 9, y: -3 }, elbow: { x: 6, y: 0 }, lift: 1, glow: 'hand' },
];

function priestFarArm(s: Scene): Arm {
  if (s.pose.kind === 'attack') {
    const c = CAST[s.pose.frame]!;
    return { elbow: add(s.far, c.elbow.x, c.elbow.y), hand: add(s.far, c.hand.x, c.hand.y) };
  }
  return swungArm(s.far, s.body.armSwing);
}

const PRIEST: Kit = {
  head: { a: SKULLCAP, b: HOOD },
  torso: { a: ALB, b: HABIT },
  hem: { a: 6, b: 6 },
  stripe: { a: 'none', b: 'none' },
  chest: 'cross',
  stance: { lean: [0, -1, -1, 0], drop: [0, 0, 0, 0] },
  farArm: priestFarArm,
  paint(s, layer) {
    if (layer === 'behind') return;
    const cast = s.pose.kind === 'attack' ? CAST[s.pose.frame]! : null;
    const arm = cast
      ? { elbow: add(s.near, 1, 3 - cast.lift), hand: add(s.near, 3, 6 - cast.lift) }
      : carryHand(s);
    // The staff rides 15 rows above the hand. Where that would lift the head
    // off the grid, the staff stops and the hand slides up it instead.
    const top = { x: arm.hand.x, y: Math.max(STAFF_HEADROOM[s.look], arm.hand.y - 15) };
    // The blessing's light goes down first, so the staff, its cross and the
    // near arm stand in front of it. The far arm reaches past the chest on the
    // far side of the body, so the body painter has drawn it behind the torso
    // and the chest cross stays whole.
    if (cast?.glow === 'staff' && s.look === 'a') paintGlow(s.g, s.pal, add(top, 1, -3), 2);
    if (cast && cast.glow !== 'none') paintGlow(s.g, s.pal, add(s.far, cast.hand.x, cast.hand.y - 2), 1);
    rod(s.g, top, add(top, 0, STAFF_LENGTH), tone(s.pal, 'R'), tone(s.pal, 'q'));
    if (s.look === 'a') paintCrossFinial(s.g, s.pal, top);
    else paintLantern(s.g, s.pal, top, cast?.glow === 'staff' ? 'bright' : 'dim');
    nearArm(s, arm, 'robe');
  },
  dropped(g, pal, look, floor, falling) {
    const y = falling === 'falling' ? floor - 3 : floor;
    rod(g, { x: 12, y }, { x: 30, y: y - 1 }, tone(pal, 'R'), tone(pal, 'q'));
    if (look === 'a') paintCrossFinial(g, pal, { x: 29, y: y - 1 });
    else paintLantern(g, pal, { x: 26, y: y - 6 }, 'dim');
  },
};

/** The kits on foot. The knight rides and is drawn by `./mounted.ts`. */
export const FOOT_KITS = { archer: ARCHER, foot_soldier: FOOT_SOLDIER, priest: PRIEST } as const;
export type FootKind = keyof typeof FOOT_KITS;
