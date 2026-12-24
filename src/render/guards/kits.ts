/**
 * What each guard on foot wears and carries, and how its arms move.
 *
 * A kit is a table row: the head and torso stamps, the skirt, the attack
 * stance, and two painters, one for what goes behind the body and one for
 * what goes in front. The body itself (`./figure.ts`) is shared.
 *
 * ```
 * kind          the militia
 * archer        hood, linen jack, back quiver
 * foot_soldier  iron cap, spear, round shield
 * priest        hood, undyed habit, lantern staff
 * ```
 */

import { setPixel, pixelRect, type PixelGrid } from '../pixel-grid';
import type { Pose } from '../pose';
import type { AttackStance, Body } from './figure';
import { ball } from './paint';
import { limb, ramp, rod, segment, tone, type Cell, type Palette, type Ramp } from '../paint-kit';
import { BOWSTRING, CROSS_RED, CROSS_SHADE } from './palettes';
import { HABIT, HOOD, IRON_CAP, JACK, paintHand, type Head } from './parts';

/** Everything a kit's painters read. Shoulders are already moved by the pose. */
export interface Scene {
  readonly g: PixelGrid;
  readonly pal: Palette;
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
  readonly head: Head;
  readonly torso: readonly string[];
  /** Rows the skirt hangs below the hip. */
  readonly hem: number;
  /** What is worn on the chest over the torso: the priest's cross, or nothing. */
  readonly chest: 'cross' | 'none';
  readonly stance: AttackStance;
  /** The far arm in this scene. The body painter draws it, behind the torso. */
  farArm(s: Scene): Arm;
  paint(s: Scene, layer: Layer): void;
  /** The weapon on the ground once the body lies still, or in the air as it falls. */
  dropped(g: PixelGrid, pal: Palette, floor: number, falling: 'falling' | 'still'): void;
}

const add = (a: Cell, x: number, y: number): Cell => ({ x: a.x + x, y: a.y + y });

/** The near sleeve, lit; the far one is a step darker. */
export function sleeveOf(pal: Palette, side: 'near' | 'far'): Ramp {
  return side === 'near' ? ramp(pal, 'C', 'c', 'd') : ramp(pal, 'c', 'd', 'D');
}

/** The near arm from its shoulder, and its hand. */
function nearArm(s: Scene, arm: Arm): void {
  limb(s.g, s.near, arm.elbow, arm.hand, 3, sleeveOf(s.pal, 'near'));
  paintHand(s.g, arm.hand, s.pal);
}

/** A free arm swinging against the legs: the trailing arm of a walk. */
const swungArm = (from: Cell, swing: number): Arm => ({
  elbow: add(from, Math.round(swing), 4),
  hand: add(from, Math.round(swing * 3), 8),
});

// ── The bow ─────────────────────────────────────────────────────────────────

/**
 * A bow gripped at `grip`, `half` rows each side, its tips bent `bend`
 * columns back toward the archer. The string runs tip to tip, or to `nock`
 * when drawn, two cells thick so the canvas keeps it.
 */
function paintBow(g: PixelGrid, pal: Palette, grip: Cell, half: number, bend: number, nock: Cell | null): void {
  const at = (k: number): Cell => ({ x: grip.x - Math.round(bend * (k / half) ** 2), y: grip.y + k });
  const top = at(-half), bottom = at(half);
  const string: Ramp = { lit: BOWSTRING, body: BOWSTRING, dark: BOWSTRING };
  if (nock) {
    segment(g, top, nock, 2, string);
    segment(g, nock, bottom, 2, string);
  } else {
    segment(g, add(top, -1, 0), add(bottom, -1, 0), 2, string);
  }
  for (let k = -half; k <= half; k++) {
    const c = at(k);
    setPixel(g, c.x, c.y, tone(pal, Math.abs(k) >= half - 1 ? 'q' : 'R'));
    setPixel(g, c.x + 1, c.y, tone(pal, Math.abs(k) >= half - 1 ? 'q' : 'r'));
  }
  // The leather grip.
  pixelRect(g, grip.x, grip.y - 1, 2, 3, tone(pal, 'l'));
}

/**
 * An arrow from `nock` forward to its head, two rows thick, fletched at the
 * nock: a vane above in the trim and one below in its shade, each two cells
 * square.
 */
export function paintArrow(g: PixelGrid, pal: Palette, nock: Cell, length: number): void {
  pixelRect(g, nock.x, nock.y, length, 1, tone(pal, 'R'));
  pixelRect(g, nock.x, nock.y + 1, length, 1, tone(pal, 'q'));
  pixelRect(g, nock.x - 1, nock.y - 2, 2, 2, tone(pal, '*'));
  pixelRect(g, nock.x - 1, nock.y + 2, 2, 2, tone(pal, '#'));
  pixelRect(g, nock.x + length, nock.y - 1, 2, 4, tone(pal, 'v'));
  pixelRect(g, nock.x + length, nock.y, 3, 2, tone(pal, 'Z'));
}

/**
 * A quiver from its mouth to its base, three cells across, bound in dark
 * leather at both ends, each band two rows deep. It has no brass on it: it
 * hangs beside the rank studs, and gold there would be miscounted. Two
 * fletchings stand out of the mouth side by side, one in the trim and a longer
 * one in the pale cloth, each two columns wide on a shaft two rows long.
 */
export function paintQuiver(g: PixelGrid, pal: Palette, mouth: Cell, base: Cell): void {
  const n = Math.max(Math.abs(base.x - mouth.x), Math.abs(base.y - mouth.y), 1);
  const at = (k: number): Cell => ({
    x: Math.round(mouth.x + ((base.x - mouth.x) * k) / n),
    y: Math.round(mouth.y + ((base.y - mouth.y) * k) / n),
  });
  for (const [dx, len, fl] of [[-1, 7, 'C'], [-3, 5, '*']] as const) {
    pixelRect(g, mouth.x + dx, mouth.y - 2, 2, 2, tone(pal, 'R'));
    pixelRect(g, mouth.x + dx, mouth.y - len, 2, len - 2, tone(pal, fl));
  }
  for (let k = 0; k <= n; k++) {
    const c = at(k);
    setPixel(g, c.x - 1, c.y, tone(pal, 'L'));
    setPixel(g, c.x, c.y, tone(pal, 'l'));
    setPixel(g, c.x + 1, c.y, tone(pal, 'm'));
  }
  for (const c of [at(0), at(1), at(n - 1), at(n)]) pixelRect(g, c.x - 1, c.y, 3, 1, tone(pal, 'M'));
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
  head: HOOD,
  torso: JACK,
  hem: 2,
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
      paintQuiver(s.g, s.pal, add(u, 8, 12), add(u, 11, 23));
      return;
    }
    if (s.pose.kind === 'attack') {
      const d = DRAW[s.pose.frame]!;
      const grip = add(s.near, d.near.x + 1, d.near.y);
      const nock = add(s.far, d.far.x, d.far.y);
      paintBow(s.g, s.pal, grip, 8, d.bend, d.arrow === 'nocked' ? nock : null);
      if (d.arrow === 'nocked') paintArrow(s.g, s.pal, add(nock, 0, -1), grip.x - nock.x + 3);
      nearArm(s, { elbow: add(s.near, d.nearElbow.x, d.nearElbow.y), hand: add(s.near, d.near.x, d.near.y) });
      return;
    }
    const arm = carryHand(s);
    paintBow(s.g, s.pal, add(arm.hand, 0, 0), 8, 2, null);
    nearArm(s, arm);
  },
  dropped(g, pal, floor, falling) {
    // Flat across the shins: still on the ground, falling a little above it,
    // the moment before it lands. The string is two rows thick under the
    // stave, and goes down first so the stave's tips close over its ends.
    const lift = falling === 'falling' ? 3 : 0;
    pixelRect(g, 14, floor - lift - 1, 17, 2, BOWSTRING);
    for (let x = 14; x <= 30; x++) {
      const bow = Math.round(Math.sin(((x - 14) / 16) * Math.PI) * 2);
      setPixel(g, x, floor - lift - 2 - bow, tone(pal, 'R'));
      setPixel(g, x, floor - lift - 1 - bow, tone(pal, 'r'));
    }
  },
};

// ── The foot soldier ────────────────────────────────────────────────────────

/**
 * The militia's round shield: planks, the trim as a band three rows deep, the
 * same rows the boss covers, shaded at its far end, an iron rim and boss.
 */
export function paintRoundShield(g: PixelGrid, pal: Palette, c: Cell): void {
  ball(g, c.x, c.y, 4.6, 5.6, tone(pal, 'z'), tone(pal, 'v'), tone(pal, 'v'), tone(pal, 'V'));
  ball(g, c.x, c.y, 3.6, 4.6, tone(pal, 'R'), tone(pal, 'r'), tone(pal, 'r'), tone(pal, 'q'));
  // Plank seams either side of the band, two cells square each.
  for (const dy of [-3, 2]) pixelRect(g, c.x - 2, c.y + dy, 2, 2, tone(pal, 'q'));
  pixelRect(g, c.x - 3, c.y - 1, 5, 3, tone(pal, '*'));
  pixelRect(g, c.x + 2, c.y - 1, 2, 3, tone(pal, '#'));
  ball(g, c.x + 0.5, c.y + 0.5, 1.6, 1.6, tone(pal, 'Z'), tone(pal, 'z'), tone(pal, 'v'), tone(pal, 'V'));
}

/** A spear whose head is at `tip`, its shaft running back through `hand` to `butt`. */
export function paintSpear(g: PixelGrid, pal: Palette, butt: Cell, tip: Cell): void {
  rod(g, butt, tip, [tone(pal, 'R'), tone(pal, 'q')], 1);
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
  // The socket, two cells of darker steel back down the shaft.
  const back = (k: number): Cell => ({ x: Math.round(tip.x - ux * k), y: Math.round(tip.y - uy * k) });
  rod(g, back(1), back(2), [tone(pal, 'v'), tone(pal, 'V')], 1);
}

/** The spear on each attack frame: the hand from the far shoulder, levelled. */
const THRUST: readonly { hand: Cell; elbow: Cell; back: number; reach: number }[] = [
  { hand: { x: 0, y: 2 }, elbow: { x: -2, y: 4 }, back: 8, reach: 12 },
  { hand: { x: -3, y: 2 }, elbow: { x: -5, y: 3 }, back: 7, reach: 13 },
  { hand: { x: 7, y: 1 }, elbow: { x: 3, y: 2 }, back: 9, reach: 12 },
  { hand: { x: 5, y: 2 }, elbow: { x: 2, y: 3 }, back: 9, reach: 12 },
];

function soldierFarArm(s: Scene): Arm {
  switch (s.pose.kind) {
    case 'attack': {
      const f = THRUST[s.pose.frame]!;
      return { elbow: add(s.far, f.elbow.x, f.elbow.y), hand: add(s.far, f.hand.x, f.hand.y) };
    }
    // The recoil throws the head back toward the spear, so the spear goes a
    // column further back than at rest to keep its head clear of the helmet.
    case 'hit': return { elbow: add(s.far, -2, 4), hand: add(s.far, -6, 6) };
    // Far enough back that the resting spearhead keeps a cell of air from the
    // helmet, the breath's raised helmet included.
    default: return { elbow: add(s.far, -1, 4), hand: add(s.far, -5, 6) };
  }
}

/** Where the shield sits from the near shoulder. Its centre is three columns and five rows on from here. */
function shieldAt(s: Scene): Cell {
  if (s.pose.kind === 'attack') return add(s.near, s.pose.frame >= 2 ? 0 : 2, 0);
  if (s.pose.kind === 'hit') return add(s.near, 0, -1);
  return add(s.near, 1, 1);
}

const FOOT_SOLDIER: Kit = {
  head: IRON_CAP,
  torso: JACK,
  hem: 2,
  chest: 'none',
  stance: { lean: [-1, -2, 2, 1], drop: [1, 0, 1, 1] },
  farArm: soldierFarArm,
  paint(s, layer) {
    const arm = soldierFarArm(s);
    const attack = s.pose.kind === 'attack' ? s.pose.frame : null;
    // The spear upright behind the body at rest, levelled over the shield to thrust.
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
  dropped(g, pal, floor, falling) {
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

/** The lowest row the staff's top may sit on: the rows the lantern hook rises above it. */
const STAFF_HEADROOM = 2;

/**
 * The staff head: a hook and a lantern hanging off it, lit. The brass caps are
 * two rows deep and the glass between them runs the lantern's full width, so
 * no part of it is one cell across.
 */
export function paintLantern(g: PixelGrid, pal: Palette, top: Cell, lit: 'dim' | 'bright'): void {
  pixelRect(g, top.x, top.y - 2, 4, 2, tone(pal, 'q'));
  const at = add(top, 3, 0);
  pixelRect(g, at.x - 1, at.y, 4, 2, tone(pal, 'g'));
  pixelRect(g, at.x - 1, at.y + 2, 4, 3, tone(pal, '!'));
  pixelRect(g, at.x - 1, at.y + 5, 4, 2, tone(pal, 'g'));
  if (lit === 'bright') paintGlow(g, pal, add(at, 1, 3), 2);
}

/**
 * The cross on the chest, the one red in the retinue: a cloth patch stitched
 * on the habit. Big on purpose: it is who to protect. The shade lies on the
 * foot, two cells square, away from the light; the near arm crosses the right
 * arm in most poses, so a shade there would show as a sliver.
 */
export function paintChestCross(g: PixelGrid, u: Cell): void {
  const at = { x: 14 + u.x, y: 13 + u.y };
  const r = (x: number, y: number, w: number, h: number, c: string): void => pixelRect(g, at.x + x, at.y + y, w, h, c);
  r(2, 1, 2, 6, CROSS_RED);
  r(0, 3, 6, 2, CROSS_RED);
  r(2, 5, 2, 2, CROSS_SHADE);
}

/**
 * The priest's free hand on each attack frame, the staff hand's lift, and the
 * light. The light rides two rows over the hand with a rim two cells out, so
 * the hand stays five rows under the top of the grid to keep the light whole.
 */
const CAST: readonly { hand: Cell; elbow: Cell; lift: number; glow: 'none' | 'hand' | 'staff' }[] = [
  { hand: { x: 9, y: 0 }, elbow: { x: 5, y: 2 }, lift: 0, glow: 'none' },
  { hand: { x: 9, y: -6 }, elbow: { x: 6, y: -1 }, lift: 2, glow: 'hand' },
  { hand: { x: 8, y: -9 }, elbow: { x: 6, y: -4 }, lift: 4, glow: 'staff' },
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
  head: HOOD,
  torso: HABIT,
  hem: 6,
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
    const top = { x: arm.hand.x, y: Math.max(STAFF_HEADROOM, arm.hand.y - 15) };
    // The blessing's light goes down first, so the staff and the near arm
    // stand in front of it. The far arm reaches past the chest on the far
    // side of the body, so the body painter has drawn it behind the torso and
    // the chest cross stays whole.
    if (cast && cast.glow !== 'none') paintGlow(s.g, s.pal, add(s.far, cast.hand.x, cast.hand.y - 2), 1);
    rod(s.g, top, add(top, 0, STAFF_LENGTH), [tone(s.pal, 'R'), tone(s.pal, 'q')], 1);
    paintLantern(s.g, s.pal, top, cast?.glow === 'staff' ? 'bright' : 'dim');
    nearArm(s, arm);
  },
  dropped(g, pal, floor, falling) {
    const y = falling === 'falling' ? floor - 3 : floor;
    rod(g, { x: 12, y }, { x: 30, y: y - 1 }, [tone(pal, 'R'), tone(pal, 'q')], 1);
    paintLantern(g, pal, { x: 26, y: y - 6 }, 'dim');
  },
};

/** The kits on foot. The knight rides and is drawn by `./mounted.ts`. */
export const FOOT_KITS = { archer: ARCHER, foot_soldier: FOOT_SOLDIER, priest: PRIEST } as const;
export type FootKind = keyof typeof FOOT_KITS;
