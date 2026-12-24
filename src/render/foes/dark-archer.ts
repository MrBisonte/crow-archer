/**
 * The dark archer, the castle's first boss, in profile facing +x, in every
 * pose.
 *
 * A figure 1.4x as tall as the 40x42 frame he shipped at, in a 64x64 box
 * that keeps a margin round it. His feet stand 17 rows below the origin, as
 * they did: the sole is row 62 and the origin row 45.
 * Nothing in the fight changes; the sprite overhangs the same hitbox.
 *
 * The bone hunter: a gaunt hunter under a wolf's skull, a shaggy fur mantle
 * over ashen skin streaked with red paint, hide wraps for leggings, a
 * jawbone over the shoulder, and a bow of bone and sinew. The eyes burn ember
 * orange.
 *
 * The bow is baked, not live: the volley flies at wherever the player stands
 * when it is loosed, and the body already turns to face that side, so what the
 * player has to read is the draw, which four attack frames now show.
 */

import type { PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import {
  partMask, type Mask, shade, fill, far, on, polyOn, add, blank, bossArt, ovalPts, strands,
  type Axis, type BossArt, type Drawn, type Tone4,
} from './boss-kit';
import type { Cell } from '../paint-kit';

/**
 * Cells of margin round the figure: columns each side, rows above. A hood
 * peak, a horn or a body lying flat reaches past the figure's own box, and a
 * part cut by the box edge loses its outline.
 */
const MARGIN: Cell = { x: 4, y: 5 };

export const DARK_ARCHER_SPRITE = { w: 56 + 2 * MARGIN.x, h: 59 + MARGIN.y } as const;
/** The grid row on the body's origin. The soles stand seventeen rows below it. */
export const DARK_ARCHER_ORIGIN_ROW = 40 + MARGIN.y;
const GROUND = 57 + MARGIN.y;
/** The ground in the figure tables, which are written without the margin. */
const FIG_GROUND = 57;

// ── The palette ─────────────────────────────────────────────────────────────

interface Palette {
  readonly hood: Tone4; readonly hoodDeep: string;
  readonly cloak: Tone4; readonly cloakDeep: string;
  readonly belt: Tone4;
  readonly legs: Tone4; readonly legsDeep: string;
  readonly shin: Tone4;
  readonly boot: Tone4;
  readonly arm: Tone4; readonly armDeep: string;
  readonly hand: Tone4;
  readonly plate: Tone4;
  readonly stave: Tone4;
  readonly string: Tone4;
  readonly quiver: Tone4;
  readonly fletch: Tone4;
  readonly face: string;
  readonly glow: string; readonly glowHot: string; readonly glowCore: string;
  readonly paint: string;
  /** The small marks, each in a tone nothing else is painted in. See `DARK_ARCHER_MARKS`. */
  readonly band: string; readonly tooth: string; readonly strand: string;
}

const PALETTE: Palette = {
  hood: ['#F4EAD2', '#D8CAA6', '#B09E7A', '#7C6C50'], hoodDeep: '#54482F',
  cloak: ['#A08C70', '#7A684E', '#5A4C38', '#3C3224'], cloakDeep: '#261F16',
  belt: ['#8A5A3C', '#6A4028', '#4E2C1A', '#341C10'],
  legs: ['#8A5A3C', '#6A4028', '#4E2C1A', '#341C10'], legsDeep: '#241208',
  shin: ['#B08A62', '#8A6844', '#664C30', '#46321E'],
  boot: ['#6E5038', '#523824', '#3A2616', '#26180C'],
  arm: ['#B4B4A2', '#8E907E', '#6C6E5E', '#4C4E40'], armDeep: '#36382C',
  hand: ['#B4B4A2', '#8E907E', '#6C6E5E', '#4C4E40'],
  plate: ['#F4EAD2', '#D8CAA6', '#B09E7A', '#7C6C50'],
  stave: ['#F0E4C8', '#CDBC96', '#A4926E', '#74644A'],
  string: ['#C8A880', '#9C7C58', '#74583C', '#4E3A26'],
  quiver: ['#8A5A3C', '#6A4028', '#4E2C1A', '#341C10'],
  fletch: ['#FFB060', '#FF7A28', '#C84A14', '#80280A'],
  face: '#2A2620',
  glow: '#FF6A1E', glowHot: '#FFA040', glowCore: '#FFE8A0',
  paint: '#A82418',
  band: '#2C1C10', tooth: '#F0E6CC', strand: '#362C20',
};

/**
 * The tone of each small mark, by name. No part of him is shaded in one of
 * them, so a test can find every mark in a finished pose and measure it.
 */
export const DARK_ARCHER_MARKS = { band: PALETTE.band, tooth: PALETTE.tooth, strand: PALETTE.strand } as const;

// ── The figure ──────────────────────────────────────────────────────────────

/** One leg: where the ankle is, and where the knee sits off the hip-ankle midpoint. */
interface Leg { readonly ankle: Cell; readonly knee: Cell }
/** One arm, as offsets from its shoulder. */
interface Arm { readonly elbow: Cell; readonly hand: Cell }

/** How the bow is held in a pose. */
type Bow =
  | { readonly kind: 'low'; readonly ang: number }
  | { readonly kind: 'drawn'; readonly draw: number; readonly arrow: Arrow }
  | { readonly kind: 'dropped' };
type Arrow = 'nocked' | 'loosed';

type Eyes = 'open' | 'flare' | 'shut';

/** Everything that moves between poses. The painters read only this. */
interface Figure {
  /** The pelvis centre. */
  readonly hip: Cell;
  /** Torso tilt, radians; positive tips the chest forward. */
  readonly lean: number;
  /** The head's own tilt on top of the torso's. */
  readonly nod: number;
  readonly back: Leg;
  readonly front: Leg;
  readonly backArm: Arm;
  readonly frontArm: Arm;
  readonly bow: Bow;
  /** Columns the cloak's hem trails behind its rest line. */
  readonly sway: number;
  readonly eyes: Eyes;
  /** Which way the tassel off the bow's lower tip hangs: its parity picks one of two. */
  readonly tassel: number;
}

/** The pelvis, standing. Long legs under a short body: he is tall and thin. */
const HIP: Cell = { x: 26, y: 34 };
const ANKLE_Y = FIG_GROUND - 3;
const STANCE_BACK = 18, STANCE_FRONT = 34, THROW = 2;
const bend = (x: number): Cell => ({ x, y: 0 });

const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 3, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 3, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  return {
    hip: add(HIP, 0, drop), lean: 0.08, nod: 0.05,
    back: { ankle: { x: STANCE_BACK - swing, y: ANKLE_Y - WALK_LIFT_BACK[f] }, knee: bend(1 + WALK_LIFT_BACK[f]) },
    front: { ankle: { x: STANCE_FRONT + swing, y: ANKLE_Y - WALK_LIFT_FRONT[f] }, knee: bend(1 + WALK_LIFT_FRONT[f]) },
    // The empty hand swings against the leg on its own side.
    backArm: { elbow: { x: -1 + swing, y: 9 }, hand: { x: 1 + swing * 2, y: 17 } },
    frontArm: { elbow: { x: 4 - swing, y: 7 }, hand: { x: 9 - swing, y: 12 } },
    bow: { kind: 'low', ang: -0.45 - swing * 0.04 },
    sway: 2 - Math.round(WALK_SWING[(f + 5) % 6]! * 2),
    eyes: 'open', tassel: f % 4,
  };
}

function idleFigure(f: IdleFrame): Figure {
  // A slow, heavy breath: the shoulders rise on 1 and 2, the head lifts and
  // the eye flares at the top of it, the cloak stirs as they settle.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    hip: HIP, lean: 0.05 - breath * 0.04, nod: f === 2 ? -0.08 : 0.08,
    back: { ankle: { x: 20, y: ANKLE_Y }, knee: bend(1) },
    front: { ankle: { x: 33, y: ANKLE_Y }, knee: bend(1) },
    backArm: { elbow: { x: -1, y: 9 - breath }, hand: { x: 1, y: 17 - breath } },
    frontArm: { elbow: { x: 4, y: 7 - breath }, hand: { x: 9, y: 12 - breath } },
    bow: { kind: 'low', ang: -0.4 },
    sway: f === 3 ? 3 : 1 + breath,
    eyes: f === 2 ? 'flare' : 'open', tassel: f,
  };
}

/**
 * The volley: 0 raises the bow and nocks, 1 draws, 2 holds the anchor at the
 * cheek with the arrow burning, 3 looses, the string hand thrown back.
 */
function attackFigure(f: AttackFrame): Figure {
  const draws = [3, 8, 12, 2] as const;
  const backHands: readonly Cell[] = [{ x: 10, y: 1 }, { x: 4, y: 0 }, { x: 0, y: 0 }, { x: -7, y: -3 }];
  const backElbows: readonly Cell[] = [{ x: 4, y: 5 }, { x: -3, y: 2 }, { x: -7, y: 1 }, { x: -8, y: 3 }];
  return {
    hip: add(HIP, 0, f === 2 ? 1 : 0), lean: [0.02, -0.04, -0.08, -0.02][f]!, nod: 0,
    back: { ankle: { x: 18, y: ANKLE_Y }, knee: bend(0) },
    front: { ankle: { x: 35, y: ANKLE_Y }, knee: bend(2) },
    backArm: { elbow: backElbows[f]!, hand: backHands[f]! },
    frontArm: { elbow: { x: 7, y: 1 }, hand: { x: 14, y: 0 } },
    bow: { kind: 'drawn', draw: draws[f], arrow: f === 3 ? 'loosed' : 'nocked' },
    sway: f === 3 ? 4 : 1,
    eyes: f >= 2 ? 'flare' : 'open', tassel: f,
  };
}

const HIT_FIGURE: Figure = {
  hip: add(HIP, -1, 0), lean: -0.24, nod: -0.25,
  back: { ankle: { x: 21, y: ANKLE_Y }, knee: bend(0) },
  front: { ankle: { x: 34, y: ANKLE_Y - 4 }, knee: bend(4) },
  backArm: { elbow: { x: -5, y: 5 }, hand: { x: -10, y: 10 } },
  frontArm: { elbow: { x: 6, y: 5 }, hand: { x: 12, y: 9 } },
  bow: { kind: 'low', ang: 0.9 },
  sway: 5, eyes: 'flare', tassel: 1,
};

/** The fall: the knees go, he kneels, pitches forward, and lies face down. */
function deathFigure(f: DeathFrame): Figure {
  switch (f) {
    case 0: return {
      hip: add(HIP, 0, 6), lean: 0.3, nod: 0.35,
      back: { ankle: { x: 20, y: ANKLE_Y }, knee: bend(5) },
      front: { ankle: { x: 33, y: ANKLE_Y }, knee: bend(6) },
      backArm: { elbow: { x: 0, y: 9 }, hand: { x: 2, y: 17 } },
      frontArm: { elbow: { x: 3, y: 9 }, hand: { x: 6, y: 17 } },
      bow: { kind: 'low', ang: 1.1 }, sway: 1, eyes: 'flare', tassel: 2,
    };
    case 1: return {
      // On his knees: the near knee on the ground, the far foot flat.
      hip: { x: 22, y: 44 }, lean: 0.5, nod: 0.4,
      back: { ankle: { x: 13, y: 55 }, knee: { x: 7, y: 4 } },
      front: { ankle: { x: 30, y: 55 }, knee: { x: 5, y: -4 } },
      backArm: { elbow: { x: 2, y: 9 }, hand: { x: 6, y: 16 } },
      frontArm: { elbow: { x: 4, y: 9 }, hand: { x: 9, y: 16 } },
      bow: { kind: 'dropped' }, sway: 0, eyes: 'open', tassel: 3,
    };
    case 2: return {
      hip: { x: 19, y: 46 }, lean: 1.1, nod: 0.25,
      back: { ankle: { x: 7, y: 55 }, knee: { x: 3, y: 5 } },
      front: { ankle: { x: 11, y: 55 }, knee: { x: 5, y: 4 } },
      backArm: { elbow: { x: 5, y: 7 }, hand: { x: 10, y: 11 } },
      frontArm: { elbow: { x: 7, y: 6 }, hand: { x: 13, y: 9 } },
      bow: { kind: 'dropped' }, sway: -2, eyes: 'shut', tassel: 0,
    };
    case 3: return {
      hip: { x: 21, y: 51 }, lean: 1.52, nod: 0.08,
      back: { ankle: { x: 2, y: 53 }, knee: { x: 0, y: 1 } },
      front: { ankle: { x: 4, y: 55 }, knee: { x: 0, y: 1 } },
      backArm: { elbow: { x: 7, y: 1 }, hand: { x: 14, y: 3 } },
      frontArm: { elbow: { x: 8, y: 2 }, hand: { x: 15, y: 4 } },
      bow: { kind: 'dropped' }, sway: -3, eyes: 'shut', tassel: 0,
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
  const placedLeg = (leg: Leg): Leg => ({ ankle: add(leg.ankle, MARGIN.x, MARGIN.y), knee: leg.knee });
  return {
    ...f,
    hip: add(f.hip, MARGIN.x, MARGIN.y),
    back: placedLeg(f.back), front: placedLeg(f.front),
  };
}

// ── Painting ────────────────────────────────────────────────────────────────

const mask = (): Mask => partMask(DARK_ARCHER_SPRITE);

/** The torso's axis: the pelvis, tilted by the lean. */
const torsoOf = (f: Figure): Axis => ({ o: f.hip, ang: f.lean });
/** The head's axis: the top of the neck, tilted by lean and nod. */
const headOf = (f: Figure): Axis => ({ o: on(torsoOf(f), 0, 18), ang: f.lean + f.nod });

function paint(f: Figure): Drawn {
  const pal = PALETTE;
  const g = blank(DARK_ARCHER_SPRITE);
  const torso = torsoOf(f);
  const backShoulder = on(torso, -3, 15), frontShoulder = on(torso, 1, 15);
  const backHip = on(torso, -2, 1), frontHip = on(torso, 2, 1);

  // ---- behind the body --------------------------------------------------
  paintMantle(g, f, pal, 'back');
  paintQuiver(g, torso, pal);
  paintArm(g, backShoulder, f.backArm, far(pal.arm, pal.armDeep), far(pal.hand, pal.armDeep));
  paintLeg(g, backHip, f.back, pal, 'far');
  if (f.bow.kind === 'dropped') paintDroppedBow(g, f, pal);

  // ---- body -------------------------------------------------------------
  paintTorso(g, torso, pal);
  paintLeg(g, frontHip, f.front, pal, 'near');
  paintMantle(g, f, pal, 'front');
  const eyes = paintHead(g, headOf(f), f.eyes, pal);

  // ---- the bow arm and the bow, in front of everything ------------------
  paintBow(g, f, frontShoulder, pal);
  paintArm(g, frontShoulder, f.frontArm, pal.arm, pal.hand);
  paintPauldron(g, torso, pal);
  if (f.bow.kind === 'drawn') paintStringHand(g, f, backShoulder, pal);

  return { grid: g, eyes: f.eyes === 'shut' ? [] : eyes };
}

function paintTorso(g: PixelGrid, t: Axis, pal: Palette): void {
  // The skirt below the belt, split at the front so the stride shows through it.
  const skirt = mask().poly(polyOn(t, [[-6, 2], [5, 2], [6.5, -7], [3, -5], [1, -8], [-2, -5], [-5, -8], [-7.5, -6]]));
  shade(g, skirt, pal.belt);
  const chest = mask().poly(polyOn(t, [
    [-5, 0], [4, 0], [5, 5], [6.5, 11], [6, 16], [3, 19], [-3, 19], [-7, 16], [-7.5, 9], [-6, 4],
  ]));
  // Bare, ashen and starved: ribs, red paint, a hide strap across the chest.
  shade(g, chest, pal.arm, 0.45);
  for (const u of [8, 10.5, 13]) fill(g, mask().line(on(t, -3, u), on(t, 3.5, u + 0.8), 2), pal.arm[3]);
  fill(g, mask().line(on(t, -6, 3), on(t, 4, 17), 2), pal.belt[1]);
  fill(g, mask().line(on(t, 2, 4), on(t, 4.5, 9), 2), pal.paint);
  // A belt, its buckle burning.
  shade(g, mask().poly(polyOn(t, [[-6.5, 0], [5.5, 0], [5.8, 3], [-7, 3]])), pal.belt);
  fill(g, mask().poly(polyOn(t, [[2, 0.5], [5, 0.5], [5, 2.6], [2, 2.6]])), pal.glow);
}

function paintArm(g: PixelGrid, shoulder: Cell, a: Arm, sleeve: Tone4, hand: Tone4): void {
  const elbow = add(shoulder, a.elbow.x, a.elbow.y), wrist = add(shoulder, a.hand.x, a.hand.y);
  shade(g, mask().limb(shoulder, elbow, wrist, 5, 3), sleeve);
  // A wrapped forearm, and the hand.
  shade(g, mask().taper({ x: (elbow.x + wrist.x * 2) / 3, y: (elbow.y + wrist.y * 2) / 3 }, wrist, 4, 4), hand);
  shade(g, mask().rect(Math.round(wrist.x) - 1, Math.round(wrist.y) - 1, 3, 3), hand);
}

function paintLeg(g: PixelGrid, hip: Cell, leg: Leg, pal: Palette, side: 'near' | 'far'): void {
  const deep = side === 'far';
  const cloth = deep ? far(pal.legs, pal.legsDeep) : pal.legs;
  const shin = deep ? far(pal.shin, pal.legsDeep) : pal.shin;
  const boot = deep ? far(pal.boot, pal.legsDeep) : pal.boot;
  const knee = { x: (hip.x + leg.ankle.x) / 2 + leg.knee.x, y: (hip.y + leg.ankle.y) / 2 + leg.knee.y };
  shade(g, mask().limb(hip, knee, leg.ankle, 5, 3), cloth);
  // The hide wrap from the knee to the ankle, bound in two places.
  shade(g, mask().taper(knee, leg.ankle, 4, 3), shin);
  for (const t of [0.22, 0.66]) {
    const c = { x: knee.x + (leg.ankle.x - knee.x) * t, y: knee.y + (leg.ankle.y - knee.y) * t };
    fill(g, mask().rect(Math.round(c.x) - 2, Math.round(c.y), 5, 2), pal.band);
  }
  // A pointed boot, toe forward.
  const a = leg.ankle;
  shade(g, mask().poly([
    { x: a.x - 2, y: a.y - 1 }, { x: a.x + 2, y: a.y - 1 }, { x: a.x + 4.5, y: a.y + 2.2 },
    { x: a.x + 4.5, y: a.y + 3 }, { x: a.x - 2, y: a.y + 3 },
  ]), boot);
}

function paintHead(g: PixelGrid, h: Axis, eyes: Eyes, pal: Palette): Cell[] {
  // The wearer's ashen jaw under the skull.
  shade(g, mask().poly(polyOn(h, [[0, 0], [4, 1], [5.5, 4.5], [0, 5]])), pal.arm);
  fill(g, mask().line(on(h, 1, 3), on(h, 5, 3.2), 2), pal.paint);
  // The wolf skull: cranium, ears and a long snout over the face.
  const skull = mask()
    .poly(polyOn(h, ovalPts(-0.5, 8.5, 5.5, 4.8)))
    .poly(polyOn(h, [[2, 11], [11, 9], [11.5, 6.5], [3, 5]]))
    .poly(polyOn(h, [[-3.5, 12], [-2.5, 16], [-0.4, 16], [1, 12]]));
  shade(g, skull, pal.hood);
  // Socket, nostril and fangs.
  const socket = on(h, 3.5, 8);
  fill(g, mask().rect(Math.round(socket.x) - 2, Math.round(socket.y) - 1, 4, 4), pal.face);
  fill(g, mask().rect(Math.round(on(h, 10, 8).x), Math.round(on(h, 10, 8).y), 2, 2), pal.hoodDeep);
  for (const fwd of [5, 8]) fill(g, mask().line(on(h, fwd, 5.5), on(h, fwd, 3.5), 2), pal.hood[0]);
  const eye = mask().block(socket);
  if (eyes !== 'shut') fill(g, eye, eyes === 'flare' ? pal.glowCore : pal.glowHot);
  return eye.cells();
}

/** The fur mantle: a ragged pelt over the back and shoulders. */
function paintMantle(g: PixelGrid, f: Figure, pal: Palette, side: 'back' | 'front'): void {
  const t = torsoOf(f);
  if (side === 'back') {
    const pelt = mask().poly(polyOn(t, [
      [-7, 22], [0, 22], [3, 19], [3, 13], [-2, 7], [-5, -3], [-8 - f.sway * 0.5, -12], [-10 - f.sway, -17],
      [-13 - f.sway, -12], [-13, -1], [-13, 12], [-10, 19],
    ]));
    // Shag: the lower edge cut into locks.
    for (const c of pelt.cells()) if ((c.x * 7 + c.y * 3) % 5 === 0 && !pelt.has(c.x, c.y + 2)) pelt.clear(c.x, c.y);
    shade(g, pelt, far(pal.cloak, pal.cloakDeep), 0.45);
    fill(g, strands(pelt), pal.strand);
    return;
  }
  // The pelt's front lock over the near shoulder, and a hide kilt at the hip.
  const lock = mask().poly(polyOn(t, [[-5, 22], [3, 21], [6, 17], [5, 13], [2, 15], [0, 12], [-3, 15]]));
  shade(g, lock, pal.cloak);
  // Locks of the pelt, a darker strand every few cells.
  fill(g, strands(lock), pal.strand);
}

/** The quiver on the back, its arrows fletched in the boss's fire, a band of red paint round it. */
function paintQuiver(g: PixelGrid, t: Axis, pal: Palette): void {
  const mouth = on(t, -7, 19), base = on(t, -9, 4);
  for (const [df, len] of [[-1.5, 6], [0.5, 7], [2, 5]] as const) {
    const tip = on(t, -7 + df - 1, 19 + len);
    shade(g, mask().line(on(t, -7 + df, 19), tip, 2), pal.fletch);
  }
  shade(g, mask().taper(mouth, base, 5, 4), pal.quiver);
  fill(g, mask().line(on(t, -9, 13), on(t, -6, 13), 2), pal.paint);
}

/** The bone shoulder guard over the bow arm's shoulder: a jawbone strapped on, teeth outward. */
function paintPauldron(g: PixelGrid, t: Axis, pal: Palette): void {
  shade(g, mask().poly(polyOn(t, ovalPts(1, 15.5, 4.5, 3.2))), pal.plate);
  for (const fwd of [-3, 0, 3]) fill(g, mask().block(on(t, fwd, 13.5)), pal.tooth);
}

/** The bow, held low or drawn. */
function paintBow(g: PixelGrid, f: Figure, shoulder: Cell, pal: Palette): void {
  if (f.bow.kind === 'dropped') return;
  const grip = add(shoulder, f.frontArm.hand.x, f.frontArm.hand.y);
  const ang = f.bow.kind === 'low' ? f.bow.ang : f.lean * 0.5;
  const draw = f.bow.kind === 'drawn' ? f.bow.draw : 1;
  const ax: Axis = { o: grip, ang };
  paintStave(g, ax, draw, pal, f.tassel);
  if (f.bow.kind === 'drawn' && f.bow.arrow === 'nocked') {
    // The arrow along the shot line, its head on fire.
    const nock = on(ax, -draw, 0), head = on(ax, 7, 0);
    shade(g, mask().line(nock, head, 2), pal.stave);
    fill(g, mask().poly(polyOn(ax, [[6, 1.6], [11, 0.4], [11, -0.6], [6, -1.6]])), pal.glowHot);
    fill(g, mask().rect(Math.round(on(ax, 8, 0).x), Math.round(on(ax, 8, 0).y) - 1, 2, 2), pal.glowCore);
    shade(g, mask().poly(polyOn(ax, [[-draw, 1.5], [-draw + 4, 1.5], [-draw + 3, -1.5], [-draw - 1, -1.5]])), pal.fletch);
  }
  if (f.bow.kind === 'drawn' && f.bow.arrow === 'loosed') {
    // The flash of the loosed shot, ahead of the bow.
    fill(g, mask().poly(polyOn(ax, [[4, 0], [8, 3], [12, 0], [8, -3]])), pal.glowHot);
    fill(g, mask().rect(Math.round(on(ax, 8, 0).x) - 1, Math.round(on(ax, 8, 0).y) - 1, 2, 2), pal.glowCore);
  }
}

/** A recurve stave of bone fourteen cells each way from the grip, its string, and a tassel off the lower tip. */
function paintStave(g: PixelGrid, ax: Axis, draw: number, pal: Palette, tassel: number): void {
  const half = 14;
  const at = (u: number): Cell => {
    const k = u / half;
    // The limbs bend back toward the archer, and flick forward again at the tips.
    const back = -5.5 * k * k + (Math.abs(k) > 0.8 ? (Math.abs(k) - 0.8) * 14 : 0);
    return on(ax, back + 1, u);
  };
  const top = at(half), bottom = at(-half);
  const nock = on(ax, -draw, 0);
  // The string first, so the stave closes over its ends.
  shade(g, mask().line(top, nock, 2).line(nock, bottom, 2), pal.string);
  const stave = mask();
  for (let u = -half; u < half; u++) stave.taper(at(u), at(u + 1), Math.abs(u) < 3 ? 4 : 3, Math.abs(u) < 3 ? 4 : 3);
  shade(g, stave, pal.stave);
  // The grip, wrapped.
  fill(g, mask().line(at(-2), at(2), 3), pal.belt[2]);
  // Sinew lashings and a red tassel off the lower tip.
  for (const u of [-9, 9]) fill(g, mask().line(at(u - 1), at(u + 1), 3), pal.string[2]);
  fill(g, mask().line(add(bottom, 0, 1), add(bottom, -1 - tassel % 2, 5), 2), pal.paint);
}

/** The drawing hand on the string, over the face, so the anchor reads. */
function paintStringHand(g: PixelGrid, f: Figure, shoulder: Cell, pal: Palette): void {
  const hand = add(shoulder, f.backArm.hand.x, f.backArm.hand.y);
  const elbow = add(shoulder, f.backArm.elbow.x, f.backArm.elbow.y);
  shade(g, mask().taper(elbow, hand, 4, 3), pal.hand);
  shade(g, mask().rect(Math.round(hand.x) - 1, Math.round(hand.y) - 1, 3, 3), pal.hand);
}

/** The bow, let fall: lying along the ground in front of him. */
function paintDroppedBow(g: PixelGrid, f: Figure, pal: Palette): void {
  const ax: Axis = { o: { x: f.hip.x + 18, y: GROUND - 2 }, ang: Math.PI / 2 - 0.08 };
  paintStave(g, ax, 1, pal, 0);
}

// ── The builder ─────────────────────────────────────────────────────────────

/** The dark archer, as a posed boss. */
export const DARK_ARCHER_ART: BossArt = bossArt({
  name: 'darkarcher',
  sprite: DARK_ARCHER_SPRITE,
  originRow: DARK_ARCHER_ORIGIN_ROW,
  ground: GROUND,
  paint: (pose) => paint(placed(figureOf(pose))),
  glow: PALETTE.glow,
});
