/**
 * The minotaur, the maze's keeper, in profile facing +x, in every pose and in
 * two looks.
 *
 * A figure 1.4x as tall as the 26x34 frame he shipped at, in a 66x52 box:
 * wide so a great axe has room to fall. His hooves stand 15 rows below the
 * origin, as they did: the sole is row 50 and the origin row 35. The hitbox and the
 * corridor he fits are unchanged.
 *
 * - **A, the iron bull.** Charcoal hide under black iron: a faceplate over the
 *   brow, iron caps on the horns, a pauldron and greaves, purple runes branded
 *   into the chest, and a black iron axe whose edge burns purple.
 * - **B, the bone bull.** A shaggy tawny pelt, long chipped ivory horns, red
 *   war paint, a necklace of bones, and a flint axe lashed to a bone haft.
 *   Ember eyes.
 *
 * His attack is the charge: he paws and lowers his head, runs it down with
 * the horns, and brings the axe down where it stops.
 */

import { setPixel, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import type { Look } from '../heroes/looks';
import {
  partMask, type Mask, shade, fill, far, on, polyOn, add, blank, bossArt, ovalPts, joint,
  type Axis, type BossArt, type Cell, type Drawn, type Tone4,
} from './boss-kit';

/**
 * Cells of margin round the figure: columns each side, rows above. A hood
 * peak, a horn or a body lying flat reaches past the figure's own box, and a
 * part cut by the box edge loses its outline.
 */
const MARGIN: Cell = { x: 3, y: 4 };

export const MINOTAUR_SPRITE = { w: 60 + 2 * MARGIN.x, h: 48 + MARGIN.y } as const;
/** The grid row on the body's origin. The hooves stand fifteen rows below it. */
export const MINOTAUR_ORIGIN_ROW = 31 + MARGIN.y;
const GROUND = 46 + MARGIN.y;
/** The ground in the figure tables, which are written without the margin. */
const FIG_GROUND = 46;

// ── Palettes ────────────────────────────────────────────────────────────────

interface Palette {
  readonly hide: Tone4; readonly hideDeep: string;
  readonly muzzle: Tone4;
  readonly horn: Tone4;
  readonly iron: Tone4;
  readonly cloth: Tone4;
  readonly hoof: Tone4;
  readonly haft: Tone4;
  readonly head: Tone4;
  readonly ring: string;
  readonly glow: string; readonly glowHot: string; readonly glowCore: string;
  readonly breath: string;
  readonly kind: 'iron' | 'bone';
}

const PALETTES: Record<Look, Palette> = {
  a: {
    hide: ['#80605A', '#5C423E', '#422E2C', '#2C1E1E'], hideDeep: '#1A1212',
    muzzle: ['#9A7C74', '#765C56', '#56423E', '#3A2A28'],
    horn: ['#D8D0DC', '#A69CB2', '#786E88', '#4E4660'],
    iron: ['#8C86A8', '#58526E', '#3C3852', '#262236'],
    cloth: ['#6E3482', '#50246A', '#3A1850', '#240C34'],
    hoof: ['#4A4450', '#34303A', '#24202A', '#16141A'],
    haft: ['#6A5048', '#4C3830', '#362620', '#221812'],
    head: ['#9C96B8', '#5E5878', '#403C58', '#28243A'],
    ring: '#A69CB2',
    glow: '#B040E0', glowHot: '#E890FF', glowCore: '#FFE8FF',
    breath: '#C8C0D8', kind: 'iron',
  },
  b: {
    hide: ['#C09060', '#946A42', '#6C4C2E', '#48301C'], hideDeep: '#2E1E10',
    muzzle: ['#D8B48A', '#B08A62', '#886646', '#5E442C'],
    horn: ['#F6EEDA', '#DCCEAA', '#B4A27C', '#7E6E50'],
    iron: ['#F2E8D0', '#D4C6A2', '#AC9A76', '#786A4E'],
    cloth: ['#8A5A3C', '#6A4028', '#4E2C1A', '#341C10'],
    hoof: ['#4E4236', '#382E24', '#261E16', '#18120C'],
    haft: ['#E8DCC0', '#C4B48E', '#9C8A66', '#6A5A40'],
    head: ['#B4B6B0', '#868A86', '#60646A', '#40444A'],
    ring: '#C8A040',
    glow: '#FF6A1E', glowHot: '#FFA040', glowCore: '#FFE8A0',
    breath: '#E8E4D8', kind: 'bone',
  },
};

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

const HIP: Cell = { x: 25, y: 27 };
const ANKLE_Y = FIG_GROUND - 4;
const THIGH = 8, SHIN = 8, UPPER_ARM = 9, FOREARM = 9;
const STANCE_BACK = 16, STANCE_FRONT = 34, THROW = 3;

const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 3, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 3, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  return {
    hip: add(HIP, 0, drop), lean: 0.08, nod: 0.06 * drop,
    back: { ankle: { x: STANCE_BACK - swing, y: ANKLE_Y - WALK_LIFT_BACK[f] } },
    front: { ankle: { x: STANCE_FRONT + swing, y: ANKLE_Y - WALK_LIFT_FRONT[f] } },
    fist: { x: -1 + swing, y: 16 },
    // The axe held low across the body, its head forward, rocking with the step.
    axe: { kind: 'held', grip: { x: 35 - swing, y: 29 + drop }, ang: 1.15 - swing * 0.06 },
    tail: swing, eyes: 'open', snort: 'none',
  };
}

function idleFigure(f: IdleFrame): Figure {
  // A bull's breath: the hump rises, the head lifts and drops, and the out-
  // breath snorts from the nostrils. The axe is held ready, head forward.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    hip: HIP, lean: 0.06 - breath * 0.04, nod: f === 2 ? -0.12 : 0.06,
    back: { ankle: { x: 18, y: ANKLE_Y } },
    front: { ankle: { x: 32, y: ANKLE_Y } },
    fist: { x: -1, y: 16 - breath },
    axe: { kind: 'held', grip: { x: 36, y: 29 + breath }, ang: 1.2 },
    tail: [0, 1, 2, -1][f]!, eyes: f === 2 ? 'flare' : 'open', snort: f === 3 ? 'puff' : 'none',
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
      back: { ankle: { x: 18, y: ANKLE_Y } }, front: { ankle: { x: 33, y: ANKLE_Y - 3 } },
      fist: { x: -4, y: 12 },
      axe: { kind: 'held', grip: { x: 30, y: 7 }, ang: -1.9 },
      tail: 3, eyes: 'flare', snort: 'puff',
    };
    case 1: return {
      hip: add(HIP, -2, 2), lean: 0.45, nod: 0.2,
      back: { ankle: { x: 15, y: ANKLE_Y } }, front: { ankle: { x: 33, y: ANKLE_Y } },
      fist: { x: -5, y: 11 },
      axe: { kind: 'held', grip: { x: 28, y: 14 }, ang: -2.0 },
      tail: 2, eyes: 'flare', snort: 'none',
    };
    case 2: return {
      hip: add(HIP, -4, 4), lean: 0.85, nod: 0.2,
      back: { ankle: { x: 9, y: ANKLE_Y - 1 } }, front: { ankle: { x: 35, y: ANKLE_Y } },
      fist: { x: -8, y: 6 },
      axe: { kind: 'held', grip: { x: 22, y: 24 }, ang: -1.85 },
      tail: -4, eyes: 'flare', snort: 'none',
    };
    case 3: return {
      hip: add(HIP, -3, 5), lean: 0.6, nod: 0.1,
      back: { ankle: { x: 13, y: ANKLE_Y } }, front: { ankle: { x: 34, y: ANKLE_Y } },
      fist: { x: 4, y: 12 },
      axe: { kind: 'held', grip: { x: 40, y: 26 }, ang: 2.45 },
      tail: 3, eyes: 'flare', snort: 'puff',
    };
  }
}

const HIT_FIGURE: Figure = {
  hip: add(HIP, -2, 0), lean: -0.1, nod: -0.45,
  back: { ankle: { x: 18, y: ANKLE_Y } }, front: { ankle: { x: 32, y: ANKLE_Y - 4 } },
  fist: { x: -6, y: 8 },
  axe: { kind: 'held', grip: { x: 35, y: 24 }, ang: 0.6 },
  tail: 4, eyes: 'flare', snort: 'none',
};

/** The fall: he sags to his knees, lets the axe go, pitches forward and lies still. */
function deathFigure(f: DeathFrame): Figure {
  switch (f) {
    case 0: return {
      hip: add(HIP, 0, 4), lean: 0.45, nod: 0.3,
      back: { ankle: { x: 18, y: ANKLE_Y } }, front: { ankle: { x: 32, y: ANKLE_Y } },
      fist: { x: 0, y: 15 },
      axe: { kind: 'held', grip: { x: 38, y: 31 }, ang: Math.PI - 0.3 },
      tail: 0, eyes: 'flare', snort: 'none',
    };
    case 1: return {
      hip: { x: 23, y: 35 }, lean: 0.65, nod: 0.45,
      back: { ankle: { x: 12, y: ANKLE_Y }, knee: { x: 23, y: 43 } },
      front: { ankle: { x: 18, y: ANKLE_Y }, knee: { x: 29, y: 43 } },
      fist: { x: 4, y: 13 },
      axe: { kind: 'dropped' },
      tail: -1, eyes: 'open', snort: 'none',
    };
    case 2: return {
      hip: { x: 19, y: 37 }, lean: 1.15, nod: 0.3,
      back: { ankle: { x: 8, y: ANKLE_Y }, knee: { x: 20, y: 43 } },
      front: { ankle: { x: 12, y: ANKLE_Y }, knee: { x: 24, y: 43 } },
      fist: { x: 8, y: 9 },
      axe: { kind: 'dropped' },
      tail: -2, eyes: 'shut', snort: 'none',
    };
    case 3: return {
      hip: { x: 16, y: 40 }, lean: 1.5, nod: 0.05,
      back: { ankle: { x: 4, y: ANKLE_Y }, knee: { x: 11, y: 42 } },
      front: { ankle: { x: 7, y: ANKLE_Y }, knee: { x: 14, y: 43 } },
      fist: { x: 12, y: 4 },
      axe: { kind: 'dropped' },
      tail: -3, eyes: 'shut', snort: 'none',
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
const headOf = (f: Figure): Axis => ({ o: on(torsoOf(f), 9, 12), ang: f.lean * 0.5 + f.nod });

function paint(f: Figure, look: Look): Drawn {
  const pal = PALETTES[look];
  const g = blank(MINOTAUR_SPRITE);
  const t = torsoOf(f);
  const backShoulder = on(t, -3, 15), frontShoulder = on(t, 1, 14);
  const hand = f.axe.kind === 'held' ? f.axe.grip : add(frontShoulder, f.fist.x + 3, f.fist.y);

  // ---- behind ------------------------------------------------------------
  paintTail(g, f, pal);
  if (f.axe.kind === 'dropped') paintAxe(g, { o: { x: 34 + MARGIN.x, y: GROUND - 2 }, ang: Math.PI / 2 + 0.05 }, pal);
  paintArm(g, backShoulder, add(backShoulder, f.fist.x, f.fist.y), far(pal.hide, pal.hideDeep), pal, 'far');
  paintLeg(g, on(t, -2, 1), f.back, far(pal.hide, pal.hideDeep), pal);
  const axeBehind = f.axe.kind === 'held' && Math.sin(f.axe.ang) < -0.5;
  if (f.axe.kind === 'held' && axeBehind) paintAxe(g, { o: f.axe.grip, ang: f.axe.ang }, pal);

  // ---- body --------------------------------------------------------------
  paintTorso(g, t, pal);
  paintLeg(g, on(t, 2, 1), f.front, pal.hide, pal);
  paintLoin(g, t, pal);
  // A neck as thick as the head, from the hump to the poll.
  shade(g, mask().taper(on(t, 3, 14), on(headOf(f), -1, 3), 10, 8), pal.hide, 0.45);

  // ---- the axe arm, in front, and the head over it ------------------------
  if (f.axe.kind === 'held' && !axeBehind) paintAxe(g, { o: f.axe.grip, ang: f.axe.ang }, pal);
  paintArm(g, frontShoulder, hand, pal.hide, pal, 'near');
  paintShoulder(g, t, pal);
  const eyes = paintHead(g, headOf(f), f, pal);
  return { grid: g, eyes: f.eyes === 'shut' ? [] : eyes };
}

function paintTorso(g: PixelGrid, t: Axis, pal: Palette): void {
  // A barrel chest under a hump of muscle, narrowing hard to the waist.
  const body = mask().poly(polyOn(t, [
    [-5, 0], [5, 0], [7, 5], [10, 10], [11, 14], [8, 17], [0, 18.5], [-6, 19.5], [-10, 15], [-9.5, 8], [-7, 4],
  ]));
  shade(g, body, pal.hide, 0.45);
  // The pectoral line and the belly's lit plates.
  fill(g, mask().line(on(t, 2, 12), on(t, 8.5, 9), 2), pal.hide[3]);
  shade(g, mask().poly(polyOn(t, [[1, 2], [6, 2], [8, 7], [3, 8]])), pal.muzzle);
  if (pal.kind === 'iron') {
    // Runes branded into the chest.
    fill(g, mask().line(on(t, 4, 15), on(t, 6, 12.5), 2).line(on(t, 6, 12.5), on(t, 4, 10), 2), pal.glow);
    setPixel(g, Math.round(on(t, 5, 12.5).x), Math.round(on(t, 5, 12.5).y), pal.glowHot);
  } else {
    // Red war paint, and a necklace of bones.
    for (const u of [5, 8]) fill(g, mask().line(on(t, -5, u), on(t, 0, u + 1), 2), '#A82418');
    for (let i = 0; i < 5; i++) {
      const c = on(t, 7 - i * 2, 16 - i * 0.2);
      fill(g, mask().rect(Math.round(c.x), Math.round(c.y), 2, 2), i % 2 ? pal.horn[1] : pal.horn[0]);
    }
  }
}

function paintLoin(g: PixelGrid, t: Axis, pal: Palette): void {
  shade(g, mask().poly(polyOn(t, [[-6, 2], [6, 2], [6.5, -1], [-6.5, -1]])), pal.kind === 'iron' ? pal.iron : pal.hoof);
  const cloth = mask().poly(polyOn(t, [[1, 0], [6, 0], [7, -8], [4, -6], [2, -9]]));
  shade(g, cloth, pal.cloth);
}

function paintArm(g: PixelGrid, shoulder: Cell, hand: Cell, tone: Tone4, pal: Palette, side: 'near' | 'far'): void {
  const elbow = joint(shoulder, hand, UPPER_ARM, FOREARM, 1);
  shade(g, mask().taper(shoulder, elbow, 7, 6), tone);
  shade(g, mask().taper(elbow, hand, 6, 5), tone);
  // A bracer, and a fist.
  const bracer = mask().taper({ x: (elbow.x + hand.x * 2) / 3, y: (elbow.y + hand.y * 2) / 3 }, hand, 6, 5);
  shade(g, bracer, side === 'near' ? pal.iron : far(pal.iron, pal.hideDeep));
  shade(g, mask().rect(Math.round(hand.x) - 2, Math.round(hand.y) - 2, 4, 4), tone);
}

function paintShoulder(g: PixelGrid, t: Axis, pal: Palette): void {
  const p = mask().poly(polyOn(t, ovalPts(1.5, 13, 5.5, 4)));
  if (pal.kind === 'iron') {
    p.poly(polyOn(t, [[-1, 16], [0, 20], [3, 16]]));
    shade(g, p, pal.iron, 0.45);
    fill(g, mask().line(on(t, -3, 11), on(t, 6, 11), 2), pal.iron[3]);
    return;
  }
  // A skull strapped to the shoulder.
  shade(g, p, pal.iron, 0.45);
  fill(g, mask().rect(Math.round(on(t, 3, 13).x), Math.round(on(t, 3, 13).y), 2, 2), pal.hoof[3]);
}

function paintLeg(g: PixelGrid, hip: Cell, leg: Leg, tone: Tone4, pal: Palette): void {
  const knee = leg.knee ?? joint(hip, leg.ankle, THIGH, SHIN, -1);
  shade(g, mask().taper(hip, knee, 8, 6), tone);
  shade(g, mask().taper(knee, leg.ankle, 5, 4), tone);
  if (pal.kind === 'iron') shade(g, mask().taper(add(knee, 0, 2), leg.ankle, 5, 4), pal.iron);
  else {
    // A shag of fur over the fetlock.
    shade(g, mask().poly([add(leg.ankle, -2.5, -3), add(leg.ankle, 2.5, -3), add(leg.ankle, 3.5, 1), add(leg.ankle, -3.5, 1)]), pal.hide);
  }
  // A cloven hoof, its split showing.
  const a = leg.ankle;
  shade(g, mask().poly([add(a, -2.5, 0), add(a, 2.5, 0), add(a, 4, 3), add(a, -3, 3)]), pal.hoof);
  setPixel(g, Math.round(a.x + 1), Math.round(a.y + 2), pal.hoof[3]);
  setPixel(g, Math.round(a.x + 1), Math.round(a.y + 3), pal.hoof[3]);
}

function paintHead(g: PixelGrid, h: Axis, f: Figure, pal: Palette): Cell[] {
  const eye = [on(h, 4, 5), on(h, 5, 5)];
  // The far horn first, in shadow.
  paintHorn(g, h, -1.5, far(pal.horn, pal.horn[3]), pal);
  if (pal.kind === 'bone') {
    // A shaggy mane over the poll and down the neck.
    const mane = mask().poly(polyOn(h, [[-7, 0], [-6, 8], [-2, 11], [2, 10], [0, 6], [-3, 0], [-6, -6]]));
    shade(g, mane, pal.hide, 0.4);
  }
  // The skull: a broad brow over a long muzzle.
  const skull = mask().poly(polyOn(h, [
    [-4, -1], [-5, 5], [-3, 9.5], [2, 11], [6, 9.5], [10, 6], [13, 2.5], [12.5, -1.5], [8, -3], [2, -2.5],
  ]));
  shade(g, skull, pal.hide, 0.45);
  shade(g, mask().poly(polyOn(h, [[7.5, 5], [13, 2.5], [12.5, -1.5], [8, -3], [6, 1]])), pal.muzzle);
  // An ear out the back.
  shade(g, mask().poly(polyOn(h, [[-3, 6], [-9, 8], [-8, 5], [-3, 4]])), pal.hide);
  if (pal.kind === 'iron') {
    // The faceplate over the brow, down the face.
    shade(g, mask().poly(polyOn(h, [[-1, 10], [5, 9.5], [9.5, 6], [8, 3.5], [5, 3.5], [0, 5]])), pal.head, 0.45);
    fill(g, mask().poly(polyOn(h, [[3, 4], [6.5, 4], [6.5, 6], [3, 6]])), '#0A0610');
  } else {
    fill(g, mask().poly(polyOn(h, [[3, 4], [6.5, 4], [6.5, 6], [3, 6]])), pal.hideDeep);
    fill(g, mask().line(on(h, 7, 6.5), on(h, 9, 2), 2), '#A82418');
  }
  // The nostril and the ring through it.
  fill(g, mask().rect(Math.round(on(h, 11, 1.5).x), Math.round(on(h, 11, 1.5).y), 2, 1), pal.hideDeep);
  shade(g, mask().poly(polyOn(h, ovalPts(10.5, -2.5, 1.8, 1.8))).cut(mask().set(on(h, 10.5, -2.5).x, on(h, 10.5, -2.5).y)), [pal.ring, pal.ring, pal.horn[2], pal.horn[3]]);
  paintHorn(g, h, 0, pal.horn, pal);
  if (f.snort === 'puff') {
    // Two puffs of breath off the nostrils.
    for (const [df, du] of [[14, 2], [16, 0.5]] as const) {
      const c = on(h, df, du);
      fill(g, mask().rect(Math.round(c.x), Math.round(c.y), 2, 2), pal.breath);
    }
  }
  const lit = f.eyes === 'flare' ? pal.glowCore : pal.glowHot;
  if (f.eyes !== 'shut') for (const c of eye) setPixel(g, c.x, c.y, lit);
  return eye.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y) }));
}

/** A horn sweeping out from the poll, up and forward, capped in iron on A. */
function paintHorn(g: PixelGrid, h: Axis, shift: number, tone: Tone4, pal: Palette): void {
  const path: [number, number][] = pal.kind === 'iron'
    ? [[-1, 8], [-2.5, 11], [-1, 13.5], [2.5, 14.5], [5.5, 13.5]]
    : [[-1, 8], [-3, 11], [-2, 14], [1.5, 15.5], [5, 15.2], [7.5, 13.5]];
  const horn = mask();
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    horn.taper(on(h, a[0] + shift, a[1] - shift * 0.5), on(h, b[0] + shift, b[1] - shift * 0.5), 4.5 - i * 0.6, 4.5 - (i + 1) * 0.6);
  }
  shade(g, horn, tone, 0.5);
  const tip = path[path.length - 1]!;
  if (pal.kind === 'iron') {
    shade(g, mask().line(on(h, tip[0] - 3 + shift, tip[1] + 0.2 - shift * 0.5), on(h, tip[0] + 1 + shift, tip[1] - shift * 0.5), 3), pal.iron);
  } else {
    // A chip out of the horn, and its ridges.
    for (const k of [1, 2, 3]) {
      const [a] = [path[k]!];
      setPixel(g, Math.round(on(h, a[0] + shift, a[1] - shift * 0.5).x), Math.round(on(h, a[0] + shift, a[1] - shift * 0.5).y), tone[3]);
    }
  }
}

function paintTail(g: PixelGrid, f: Figure, pal: Palette): void {
  const t = torsoOf(f);
  const root = on(t, -7, 2);
  const mid = add(root, -4 - f.tail * 0.5, 4), end = add(root, -5 - f.tail, 9);
  shade(g, mask().limb(root, mid, end, 2, 2), far(pal.hide, pal.hideDeep));
  shade(g, mask().ellipse(end.x, end.y + 1.5, 1.6, 2.2), far(pal.hide, pal.hideDeep));
}

/** The axe along its axis: a haft from the grip, the head at the top on the forward side. */
function paintAxe(g: PixelGrid, ax: Axis, pal: Palette): void {
  const iron = pal.kind === 'iron';
  shade(g, mask().line(on(ax, 0, -4), on(ax, 0, 18), 3), pal.haft);
  // The head: a crescent bit forward, a spike behind.
  const head = mask().poly(polyOn(ax, iron
    ? [[1, 10], [5, 8], [8, 10], [9, 14], [8, 18], [5, 20], [1, 17]]
    : [[1, 11], [5, 9.5], [7.5, 11.5], [8, 16], [5.5, 18.5], [1, 17]]));
  head.poly(polyOn(ax, iron ? [[-1, 12], [-4.5, 14], [-1, 16]] : [[-1, 12.5], [-3, 14], [-1, 15.5]]));
  shade(g, head, pal.head, 0.45);
  if (iron) {
    // The edge, burning.
    fill(g, mask().line(on(ax, 8, 10.5), on(ax, 9, 14), 2).line(on(ax, 9, 14), on(ax, 8, 18), 2), pal.glow);
  } else {
    // Sinew lashing the stone to the bone.
    fill(g, mask().line(on(ax, -1.5, 12), on(ax, 2.5, 12), 2).line(on(ax, -1.5, 15.5), on(ax, 2.5, 15.5), 2), pal.cloth[2]);
  }
}

// ── The builder ─────────────────────────────────────────────────────────────

/** The minotaur, as a posed boss. */
export const MINOTAUR_ART: BossArt = bossArt({
  name: 'minotaur',
  sprite: MINOTAUR_SPRITE,
  originRow: MINOTAUR_ORIGIN_ROW,
  ground: GROUND,
  paint: (pose, look) => paint(placed(figureOf(pose)), look),
  glow: (look) => PALETTES[look].glow,
});
