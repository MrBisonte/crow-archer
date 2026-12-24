/**
 * The minotaur, the maze's keeper, in profile facing +x, in every pose.
 *
 * A figure about 70 rows tall standing, half as tall again as a hero, in a
 * 92x73 box: wide so a great axe has room to fall. His hooves stand 15 rows
 * below the origin, as they always did: the sole is row 71 and the origin
 * row 56. The hitbox and the corridor he fits are unchanged.
 *
 * The bone bull: a shaggy tawny pelt, long ringed ivory horns, red war
 * paint, a skull strapped to the shoulder, a brass ring through the nose, and
 * a flint axe lashed to a bone haft. Ember eyes.
 *
 * His attack is the charge: he paws and lowers his head, runs it down with
 * the horns, and brings the axe down where it stops.
 */

import type { PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import {
  partMask, type Mask, shade, fill, far, on, polyOn, add, blank, bossArt, ovalPts, joint,
  type Axis, type BossArt, type Drawn, type Tone4,
} from './boss-kit';
import type { Cell } from '../paint-kit';

/**
 * Cells of margin round the figure: columns each side, rows above. A hood
 * peak, a horn or a body lying flat reaches past the figure's own box, and a
 * part cut by the box edge loses its outline.
 */
const MARGIN: Cell = { x: 4, y: 6 };

/** The ground in the figure tables, which are written without the margin. */
const FIG_GROUND = 65;
const GROUND = FIG_GROUND + MARGIN.y;
export const MINOTAUR_SPRITE = { w: 84 + 2 * MARGIN.x, h: GROUND + 2 } as const;
/** The grid row on the body's origin. The hooves stand fifteen rows below it. */
export const MINOTAUR_ORIGIN_ROW = GROUND - 15;
/** A row that crosses both shins and nothing else in every walk and idle frame. */
export const MINOTAUR_SHIN_ROW = GROUND - 9;

// ── The palette ─────────────────────────────────────────────────────────────

interface Palette {
  readonly hide: Tone4; readonly hideDeep: string;
  readonly muzzle: Tone4;
  readonly horn: Tone4;
  readonly bone: Tone4;
  readonly cloth: Tone4;
  readonly hoof: Tone4;
  readonly haft: Tone4;
  readonly head: Tone4;
  readonly ring: string;
  readonly glow: string; readonly glowHot: string; readonly glowCore: string;
  readonly breath: string;
  /** The small marks, each in a tone nothing else is painted in. See `MINOTAUR_MARKS`. */
  readonly ridge: string; readonly split: string; readonly nostril: string;
  readonly paint: string; readonly lash: string; readonly edge: string; readonly socket: string; readonly tuft: string;
}

const PALETTE: Palette = {
  hide: ['#C09060', '#946A42', '#6C4C2E', '#48301C'], hideDeep: '#2E1E10',
  muzzle: ['#D8B48A', '#B08A62', '#886646', '#5E442C'],
  horn: ['#F6EEDA', '#DCCEAA', '#B4A27C', '#7E6E50'],
  bone: ['#F2E8D0', '#D4C6A2', '#AC9A76', '#786A4E'],
  cloth: ['#8A5A3C', '#6A4028', '#4E2C1A', '#341C10'],
  hoof: ['#7A6A58', '#544638', '#3C3026', '#281E16'],
  haft: ['#E8DCC0', '#C4B48E', '#9C8A66', '#6A5A40'],
  head: ['#B4B6B0', '#868A86', '#60646A', '#40444A'],
  ring: '#C8A040',
  glow: '#FF6A1E', glowHot: '#FFA040', glowCore: '#FFE8A0',
  breath: '#E8E4D8',
  ridge: '#8C7A56', split: '#0E0A08', nostril: '#22140A',
  paint: '#A82418', lash: '#5A2C18', edge: '#D2D6CE', socket: '#241A12', tuft: '#5A3E26',
};

/**
 * The tone of each small mark, by name. No part of him is shaded in one of
 * them, so a test can find every mark in a finished pose and measure it.
 */
export const MINOTAUR_MARKS = {
  ridge: PALETTE.ridge, split: PALETTE.split,
  nostril: PALETTE.nostril, paint: PALETTE.paint, lash: PALETTE.lash, edge: PALETTE.edge, socket: PALETTE.socket,
  ring: PALETTE.ring, tuft: PALETTE.tuft, breath: PALETTE.breath,
} as const;

// ── The figure ──────────────────────────────────────────────────────────────

interface Leg { readonly ankle: Cell; readonly knee?: Cell }

/** The axe: the near hand's grip and the haft's heading (0 up, +x forward), or let go. */
type Axe =
  | { readonly kind: 'held'; readonly grip: Cell; readonly ang: number }
  | { readonly kind: 'dropped' };

type Eyes = 'open' | 'flare' | 'shut';

/** A puff of breath from the nostrils, on the idle's out-breath and the paw. */
type Snort = 'none' | 'puff';

interface Figure {
  readonly hip: Cell;
  readonly lean: number;
  /** The head's tilt on top of the body's; negative lifts the muzzle. */
  readonly nod: number;
  readonly back: Leg;
  readonly front: Leg;
  /** The far fist, from its shoulder. */
  readonly fist: Cell;
  readonly axe: Axe;
  /** Columns the tail swings. */
  readonly tail: number;
  readonly eyes: Eyes;
  readonly snort: Snort;
}

const HIP: Cell = { x: 35, y: 38 };
const ANKLE_Y = FIG_GROUND - 5;
const THIGH = 12, SHIN = 12, UPPER_ARM = 13, FOREARM = 13;
const STANCE_BACK = 22, STANCE_FRONT = 48, THROW = 4;

const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 4, 2, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 4, 2] as const;
const WALK_DROP = [2, 1, 0, 2, 1, 0] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  return {
    hip: add(HIP, 0, drop), lean: 0.08, nod: 0.03 * drop,
    back: { ankle: { x: STANCE_BACK - swing, y: ANKLE_Y - WALK_LIFT_BACK[f] } },
    front: { ankle: { x: STANCE_FRONT + swing, y: ANKLE_Y - WALK_LIFT_FRONT[f] } },
    fist: { x: 5 + swing, y: 24 },
    // The axe held low across the body, its head forward, rocking with the step.
    axe: { kind: 'held', grip: { x: 49 - swing, y: 41 + drop }, ang: 1.15 - swing * 0.045 },
    tail: swing, eyes: 'open', snort: 'none',
  };
}

function idleFigure(f: IdleFrame): Figure {
  // A bull's breath: the hump rises, the head lifts and drops, and the out-
  // breath snorts from the nostrils. The axe is held ready, head forward.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    hip: HIP, lean: 0.06 - breath * 0.04, nod: f === 2 ? -0.12 : 0.06,
    back: { ankle: { x: 25, y: ANKLE_Y } },
    front: { ankle: { x: 45, y: ANKLE_Y } },
    fist: { x: 5, y: 24 - breath },
    axe: { kind: 'held', grip: { x: 50, y: 43 + breath }, ang: 1.2 },
    tail: [0, 1, 3, -1][f]!, eyes: f === 2 ? 'flare' : 'open', snort: f === 3 ? 'puff' : 'none',
  };
}

/**
 * The charge and the slam: 0 rears with the axe cocked behind his head and a
 * hoof pawing, 1 lowers the horns, 2 runs them down at full tilt, 3 brings
 * the axe down into the ground ahead of him.
 */
function attackFigure(f: AttackFrame): Figure {
  switch (f) {
    case 0: return {
      hip: add(HIP, -1, 0), lean: -0.04, nod: -0.3,
      back: { ankle: { x: 25, y: ANKLE_Y } }, front: { ankle: { x: 46, y: ANKLE_Y - 4 } },
      fist: { x: 8, y: 22 },
      axe: { kind: 'held', grip: { x: 25, y: 25 }, ang: -0.62 },
      tail: 4, eyes: 'flare', snort: 'puff',
    };
    case 1: return {
      hip: add(HIP, -3, 3), lean: 0.45, nod: 0.2,
      back: { ankle: { x: 21, y: ANKLE_Y } }, front: { ankle: { x: 46, y: ANKLE_Y } },
      fist: { x: 8, y: 22 },
      axe: { kind: 'held', grip: { x: 31, y: 30 }, ang: -1.5 },
      tail: 3, eyes: 'flare', snort: 'none',
    };
    case 2: return {
      hip: add(HIP, -6, 6), lean: 0.85, nod: 0.2,
      back: { ankle: { x: 13, y: ANKLE_Y - 1 } }, front: { ankle: { x: 49, y: ANKLE_Y } },
      fist: { x: 8, y: 22 },
      axe: { kind: 'held', grip: { x: 26, y: 38 }, ang: -1.5 },
      tail: -6, eyes: 'flare', snort: 'none',
    };
    case 3: return {
      hip: add(HIP, -4, 7), lean: 0.6, nod: 0.1,
      back: { ankle: { x: 18, y: ANKLE_Y } }, front: { ankle: { x: 48, y: ANKLE_Y } },
      fist: { x: 6, y: 17 },
      axe: { kind: 'held', grip: { x: 56, y: 37 }, ang: 2.45 },
      tail: 4, eyes: 'flare', snort: 'puff',
    };
  }
}

const HIT_FIGURE: Figure = {
  hip: add(HIP, -3, 0), lean: -0.1, nod: -0.45,
  back: { ankle: { x: 25, y: ANKLE_Y } }, front: { ankle: { x: 45, y: ANKLE_Y - 6 } },
  fist: { x: -13, y: 16 },
  axe: { kind: 'held', grip: { x: 49, y: 34 }, ang: 0.6 },
  tail: 6, eyes: 'flare', snort: 'none',
};

/** The fall: he sags to his knees, lets the axe go, pitches forward and lies still. */
function deathFigure(f: DeathFrame): Figure {
  switch (f) {
    case 0: return {
      hip: add(HIP, 0, 6), lean: 0.45, nod: 0.3,
      back: { ankle: { x: 25, y: ANKLE_Y } }, front: { ankle: { x: 45, y: ANKLE_Y } },
      fist: { x: 0, y: 21 },
      axe: { kind: 'held', grip: { x: 52, y: 35 }, ang: Math.PI - 0.3 },
      tail: 0, eyes: 'flare', snort: 'none',
    };
    case 1: return {
      hip: { x: 32, y: 49 }, lean: 0.65, nod: 0.45,
      back: { ankle: { x: 17, y: ANKLE_Y }, knee: { x: 32, y: 60 } },
      front: { ankle: { x: 25, y: ANKLE_Y }, knee: { x: 41, y: 60 } },
      fist: { x: 6, y: 18 },
      axe: { kind: 'dropped' },
      tail: -1, eyes: 'open', snort: 'none',
    };
    case 2: return {
      hip: { x: 27, y: 52 }, lean: 1.15, nod: -0.2,
      back: { ankle: { x: 11, y: ANKLE_Y }, knee: { x: 28, y: 60 } },
      front: { ankle: { x: 17, y: ANKLE_Y }, knee: { x: 34, y: 60 } },
      fist: { x: 11, y: 13 },
      axe: { kind: 'dropped' },
      tail: -3, eyes: 'shut', snort: 'none',
    };
    case 3: return {
      hip: { x: 22, y: 50 }, lean: 1.5, nod: -0.88,
      back: { ankle: { x: 6, y: ANKLE_Y }, knee: { x: 15, y: 59 } },
      front: { ankle: { x: 10, y: ANKLE_Y }, knee: { x: 20, y: 60 } },
      fist: { x: 17, y: 6 },
      axe: { kind: 'dropped' },
      tail: -4, eyes: 'shut', snort: 'none',
    };
  }
}

function figureOf(pose: Pose): Figure {
  switch (pose.kind) {
    case 'walk': return walkFigure(pose.frame);
    case 'idle': return idleFigure(pose.frame);
    case 'attack': return attackFigure(pose.frame);
    case 'hit': return HIT_FIGURE;
    case 'death': return deathFigure(pose.frame);
  }
}

/** A figure from the tables, moved into the box past its margin. */
function placed(f: Figure): Figure {
  const placedLeg = (leg: Leg): Leg => ({ ankle: add(leg.ankle, MARGIN.x, MARGIN.y), knee: leg.knee && add(leg.knee, MARGIN.x, MARGIN.y) });
  return {
    ...f,
    hip: add(f.hip, MARGIN.x, MARGIN.y),
    back: placedLeg(f.back), front: placedLeg(f.front),
    axe: f.axe.kind === 'held' ? { ...f.axe, grip: add(f.axe.grip, MARGIN.x, MARGIN.y) } : f.axe,
  };
}

// ── Painting ────────────────────────────────────────────────────────────────

const mask = (): Mask => partMask(MINOTAUR_SPRITE);
const torsoOf = (f: Figure): Axis => ({ o: f.hip, ang: f.lean });
/** The head sits forward of the hump, held level whatever the body does. */
const headOf = (f: Figure): Axis => ({ o: on(torsoOf(f), 12.5, 17), ang: f.lean * 0.5 + f.nod });
/** Where the axe lies once he lets it go: the bit and the butt of the haft both on the ground. */
const DROPPED_AXE: Axis = { o: { x: 46 + MARGIN.x, y: GROUND - 7 }, ang: Math.PI / 2 - 0.36 };

function paint(f: Figure): Drawn {
  const pal = PALETTE;
  const g = blank(MINOTAUR_SPRITE);
  const t = torsoOf(f);
  const backShoulder = on(t, -4, 21), frontShoulder = on(t, 1.5, 19.5);
  const hand = f.axe.kind === 'held' ? f.axe.grip : add(frontShoulder, f.fist.x + 4, f.fist.y);

  // ---- behind ------------------------------------------------------------
  paintTail(g, f, pal);
  if (f.axe.kind === 'dropped') paintAxe(g, DROPPED_AXE, pal);
  paintArm(g, backShoulder, add(backShoulder, f.fist.x, f.fist.y), pal, 'far');
  paintLeg(g, on(t, -3, 1.5), f.back, pal, 'far');
  const axeBehind = f.axe.kind === 'held' && Math.sin(f.axe.ang) < -0.5;
  if (f.axe.kind === 'held' && axeBehind) paintAxe(g, { o: f.axe.grip, ang: f.axe.ang }, pal);

  // ---- body --------------------------------------------------------------
  paintTorso(g, t, pal);
  paintLeg(g, on(t, 3, 1.5), f.front, pal, 'near');
  paintLoin(g, t, pal);
  // A neck as thick as the head, from the hump to the poll.
  shade(g, mask().taper(on(t, 4, 19.5), on(headOf(f), -1.5, 4), 14, 11), pal.hide, 0.45);

  // ---- the axe arm, in front, and the head over it ------------------------
  if (f.axe.kind === 'held' && !axeBehind) paintAxe(g, { o: f.axe.grip, ang: f.axe.ang }, pal);
  paintArm(g, frontShoulder, hand, pal, 'near');
  paintShoulder(g, t, pal);
  const eyes = paintHead(g, headOf(f), f, pal);
  return { grid: g, eyes: f.eyes === 'shut' ? [] : eyes };
}

/** A band two cells thick laid across the run from `a` to `b` at `at`, `width` cells long. */
function band(a: Cell, b: Cell, at: Cell, width: number): Mask {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = (-(b.y - a.y) / d) * (width / 2), ny = ((b.x - a.x) / d) * (width / 2);
  return mask().line(add(at, -nx, -ny), add(at, nx, ny), 2);
}

function paintTorso(g: PixelGrid, t: Axis, pal: Palette): void {
  // A barrel chest under a hump of muscle, narrowing hard to the waist.
  const body = mask().poly(polyOn(t, [
    [-7, 0], [7, 0], [10, 7], [14, 14], [15.5, 19.5], [11, 24], [0, 26], [-8.5, 27.5], [-14, 21], [-13.5, 11], [-10, 5.5],
  ]));
  shade(g, body, pal.hide, 0.45);
  // The pectoral line and the belly's lit plates.
  fill(g, mask().line(on(t, 3, 17), on(t, 12, 12.5), 2), pal.hide[3]);
  shade(g, mask().poly(polyOn(t, [[1.5, 3], [8.5, 3], [11, 10], [4, 11]])), pal.muzzle);
  // Locks of the pelt over the hump and down the back.
  for (const [fwd, up] of [[-10.5, 22.5], [-10.5, 15.5], [-11, 9.5]] as const) {
    fill(g, mask().line(on(t, fwd, up), on(t, fwd - 1.5, up - 3), 2), pal.tuft);
  }
  // Three strokes of red war paint, raked across the ribs.
  for (const u of [4.5, 8.5, 12.5]) fill(g, mask().line(on(t, -8, u), on(t, -1, u + 1.8), 2), pal.paint);
}

function paintLoin(g: PixelGrid, t: Axis, pal: Palette): void {
  const cloth = mask().poly(polyOn(t, [[1, 0], [8.5, 0], [10, -11], [7, -8.5], [4.5, -12.5], [2, -9]]));
  shade(g, cloth, pal.cloth);
  shade(g, mask().poly(polyOn(t, [[-8.5, 3], [8.5, 3], [9, -1.5], [-9, -1.5]])), pal.hoof);
}

function paintArm(g: PixelGrid, shoulder: Cell, hand: Cell, pal: Palette, side: 'near' | 'far'): void {
  const near = side === 'near';
  const tone = near ? pal.hide : far(pal.hide, pal.hideDeep);
  const elbow = joint(shoulder, hand, UPPER_ARM, FOREARM, 1);
  shade(g, mask().taper(shoulder, elbow, 10, 8), tone);
  shade(g, mask().taper(elbow, hand, 8, 7), tone);
  // A bone bracer bound at the wrist, and a fist.
  const along = (k: number): Cell => ({ x: elbow.x + (hand.x - elbow.x) * k, y: elbow.y + (hand.y - elbow.y) * k });
  const bracer = mask().taper(along(0.35), along(0.9), 8, 8);
  shade(g, bracer, near ? pal.bone : far(pal.bone, pal.hideDeep));
  if (near) fill(g, band(elbow, hand, along(0.5), 9).clip(bracer).solid(), pal.lash);
  shade(g, mask().rect(Math.round(hand.x) - 3, Math.round(hand.y) - 3, 6, 6), tone);
}

/** A skull strapped to the shoulder, its two sockets and its teeth turned out. */
function paintShoulder(g: PixelGrid, t: Axis, pal: Palette): void {
  const skull = mask().poly(polyOn(t, ovalPts(-2.5, 19.5, 7, 5.5))).poly(polyOn(t, [[-5, 16], [3, 16], [2, 11], [-3.5, 11]]));
  shade(g, skull, pal.bone, 0.45);
  for (const fwd of [-5.5, -1]) fill(g, mask().block(on(t, fwd, 19)), pal.socket);
}

function paintLeg(g: PixelGrid, hip: Cell, leg: Leg, pal: Palette, side: 'near' | 'far'): void {
  const near = side === 'near';
  const tone = near ? pal.hide : far(pal.hide, pal.hideDeep);
  const knee = leg.knee ?? joint(hip, leg.ankle, THIGH, SHIN, -1);
  shade(g, mask().taper(hip, knee, 12, 9), tone);
  shade(g, mask().taper(knee, leg.ankle, 7, 6), tone);
  // A shag of fur over the fetlock.
  const a = leg.ankle;
  shade(g, mask().poly([add(a, -3.5, -5), add(a, 3.5, -5), add(a, 5, 1), add(a, -5, 1)]), tone);
  // A cloven hoof, split from the sole up.
  shade(g, mask().poly([add(a, -4, 0), add(a, 4, 0), add(a, 6, 5), add(a, -5, 5)]), near ? pal.hoof : far(pal.hoof, pal.hoof[3]));
  fill(g, mask().rect(Math.round(a.x) + 1, Math.round(a.y) + 2, 2, 3), pal.split);
}

function paintHead(g: PixelGrid, h: Axis, f: Figure, pal: Palette): Cell[] {
  // The far horn first, in shadow.
  paintHorn(g, h, 'far', pal);
  // A shaggy mane over the poll and down the neck.
  const mane = mask().poly(polyOn(h, [[-10, 0], [-8.5, 11], [-3, 15.5], [3, 14], [0, 8.5], [-4, 0], [-7, -3.5]]));
  shade(g, mane, pal.hide, 0.4);
  // The skull: a broad brow over a long muzzle.
  const skull = mask().poly(polyOn(h, [
    [-5.5, -1.5], [-7, 7], [-4, 13.5], [3, 15.5], [8.5, 13.5], [14, 10], [18.5, 7], [19.5, 1], [17.5, -3.5], [11, -5], [3, -3.5],
  ]));
  shade(g, skull, pal.hide, 0.45);
  // An ear out the back.
  shade(g, mask().poly(polyOn(h, [[-3, 9], [-12.5, 12], [-11, 7], [-4, 5]])), pal.hide);
  paintMuzzle(g, h, f, pal);
  const eyes = paintEye(g, h, f.eyes, pal);
  paintHorn(g, h, 'near', pal);
  return eyes;
}

/** The pale muzzle, its nostril, the ring through it, and the breath off it. */
function paintMuzzle(g: PixelGrid, h: Axis, f: Figure, pal: Palette): void {
  shade(g, mask().poly(polyOn(h, [[12, 9.5], [15, 9.5], [18.5, 7], [19.5, 1], [17.5, -3.5], [11, -5], [9.5, 1]])), pal.muzzle);
  // The mouth, and the nostril over it.
  fill(g, mask().line(on(h, 10.5, -1.5), on(h, 15, -1.5), 2), pal.hide[3]);
  fill(g, mask().block(on(h, 15.5, 5.5)), pal.nostril);
  // A ring two cells thick round a hole two cells across.
  const c = on(h, 17.5, -3), x = Math.round(c.x), y = Math.round(c.y);
  const ring = mask().rect(x - 2, y - 3, 4, 7).rect(x - 3, y - 2, 6, 5).cut(mask().rect(x - 1, y - 1, 2, 3));
  fill(g, ring, pal.ring);
  if (f.snort === 'puff') for (const [fwd, up] of [[22, 5.5], [25, 3]] as const) {
    const p = on(h, fwd, up);
    fill(g, mask().rect(Math.round(p.x), Math.round(p.y), 3, 3), pal.breath);
  }
}

/** The eye in its socket, and a stripe of war paint down the face. The eye's cells come back. */
function paintEye(g: PixelGrid, h: Axis, eyes: Eyes, pal: Palette): Cell[] {
  fill(g, mask().line(on(h, 8.5, 12), on(h, 10.5, 4.5), 3), pal.paint);
  const at = on(h, 5.5, 7.5), eye = mask().block(at);
  fill(g, mask().rect(Math.round(at.x) - 2, Math.round(at.y) - 1, 5, 4), pal.hideDeep);
  if (eyes !== 'shut') fill(g, eye, eyes === 'flare' ? pal.glowCore : pal.glowHot);
  return eye.cells();
}

/** The line of a horn from the poll, up and forward, in the head's own frame. */
const HORN_PATH: readonly (readonly [number, number])[] = [
  [-1.5, 11], [-4, 15.5], [-3, 20], [2, 22.5], [7, 22], [11, 18.5],
];

/** A long horn sweeping out from the poll, up and forward, ringed with ridges. */
function paintHorn(g: PixelGrid, h: Axis, side: 'near' | 'far', pal: Palette): void {
  const [dx, dy] = side === 'near' ? [0, 0] : [-4, 0.5];
  const path = HORN_PATH.map(([fwd, up]) => on(h, fwd + dx, up + dy));
  const width = (i: number): number => 7 - i * 0.9;
  const horn = mask();
  for (let i = 0; i < path.length - 1; i++) horn.taper(path[i]!, path[i + 1]!, width(i), width(i + 1));
  shade(g, horn, side === 'near' ? pal.horn : far(pal.horn, pal.horn[3]), 0.5);
  if (side === 'near') for (const i of [1, 2, 3]) {
    fill(g, band(path[i - 1]!, path[i + 1]!, path[i]!, width(i)).clip(horn).solid(), pal.ridge);
  };
}

function paintTail(g: PixelGrid, f: Figure, pal: Palette): void {
  const t = torsoOf(f);
  const root = on(t, -10, 3);
  const mid = add(root, -5.5 - f.tail * 0.5, 5.5), end = add(root, -7 - f.tail, 12.5);
  shade(g, mask().limb(root, mid, end, 3, 3), far(pal.hide, pal.hideDeep));
  shade(g, mask().ellipse(end.x, end.y + 2, 2.6, 3.6), far(pal.hide, pal.hideDeep));
}

/** The axe along its axis: a haft from the grip, the head at the top on the forward side. */
function paintAxe(g: PixelGrid, ax: Axis, pal: Palette): void {
  shade(g, mask().line(on(ax, 0, -6), on(ax, 0, 26), 4), pal.haft);
  // The flint head: a crescent bit forward, a spike behind.
  const head = mask().poly(polyOn(ax, [[1, 15], [6, 14], [10, 10.5], [13, 15], [13.5, 20], [12.5, 25], [9.5, 28.5], [6, 25], [1, 24]]));
  head.poly(polyOn(ax, [[-1, 17], [-5, 19.5], [-1, 22]]));
  shade(g, head, pal.head, 0.45);
  // The knapped edge down the bit.
  fill(g, mask().line(on(ax, 10.5, 13), on(ax, 12, 19), 2).line(on(ax, 12, 19), on(ax, 9.5, 26), 2).clip(head).solid(), pal.edge);
  // Sinew lashing the stone to the bone.
  for (const up of [17, 22]) fill(g, mask().line(on(ax, -2, up), on(ax, 3.5, up), 2), pal.lash);
}

// ── The builder ─────────────────────────────────────────────────────────────

/** The minotaur, as a posed boss. */
export const MINOTAUR_ART: BossArt = bossArt({
  name: 'minotaur',
  sprite: MINOTAUR_SPRITE,
  originRow: MINOTAUR_ORIGIN_ROW,
  ground: GROUND,
  paint: (pose) => paint(placed(figureOf(pose))),
  glow: PALETTE.glow,
});
