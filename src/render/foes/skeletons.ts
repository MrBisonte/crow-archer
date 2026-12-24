/**
 * The skeleton, the grave walker, in profile facing +x, in every pose and in
 * every kind.
 *
 * The body is 1.4x the 14x24 it shipped at: 32 rows from skull to sole where
 * there were 23. The frame around it is 34x43, wider and taller than the body,
 * because the femur is baked in: the overhead swing lifts it high above the
 * hood, and the walk carries it out in front of the body. The frame is not
 * centred on the body. The origin is on column 15, with 15 columns behind
 * it and 19 in front, so the femur has room on the side it swings to. The soles
 * stand on row 41, seven rows under the origin row 34, as row 22 stood seven
 * under the old frame's origin, so the feet keep the same world point. The
 * hitbox is unchanged.
 *
 * The kinds (`normal`, `fire`, `ice`) are one drawing in three materials: the
 * bone ramp, the eye light and an accent (ember cracks, rime) change, the
 * design does not: dirt-yellowed bone grown over with moss, under a hooded
 * shroud that hangs off the shoulders in rags, swinging a femur as a club.
 */

import { pixelRect, selectiveOutline, setPixel, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import {
  blank, fromOrigin, memoFoe, rod, turnLeft, type FoeArt,
} from './skeleton-kit';
import { along, stamp, type Cell, type Palette } from '../paint-kit';

/** The three skeletons the castle gauntlet and the bosses raise. */
export const SKELETON_KINDS = ['normal', 'fire', 'ice'] as const;
export type SkeletonKind = (typeof SKELETON_KINDS)[number];

export const SKELETON_SPRITE = { w: 34, h: 43 } as const;

/** The grid column on the body's origin: the body's centre, four columns left of the frame's. */
export const SKELETON_ORIGIN_COL = 15;

/** The grid row on the body's origin. The soles stand on row 41, seven below it. */
export const SKELETON_ORIGIN_ROW = 34;

/** The row the soles stand on. */
const GROUND = 41;

// ── Palettes ───────────────────────────────────────────────────────────────
//
// Lit from the upper left. `H B S D` are the bone ramp, light to dark; `E e`
// the eye light and its hot centre; `K k` the kind's accent (ember cracks on
// fire, rime on ice, plain bone on the normal kind); `M m` the moss, which a
// fire skeleton wears as embers and an ice one as frost.

const BONE: Record<SkeletonKind, Palette> = {
  normal: { H: '#DCD0A4', B: '#B4A47A', S: '#82734E', D: '#463C26', E: '#9CF050', e: '#E8FFC8', K: '#B4A47A', k: '#82734E' },
  fire: { H: '#C89A70', B: '#8A5A3A', S: '#5A3420', D: '#2A160C', E: '#FFC030', e: '#FFF6C8', K: '#FFB030', k: '#E05A10' },
  ice: { H: '#E8F6FF', B: '#98BACE', S: '#64849E', D: '#2E465E', E: '#40D0F0', e: '#D8FAFF', K: '#FFFFFF', k: '#A0E4FF' },
};

const MOSS: Record<SkeletonKind, Palette> = {
  normal: { M: '#6A9A34', m: '#3E5E20' },
  fire: { M: '#FF9A30', m: '#B03A0C' },
  ice: { M: '#EAFAFF', m: '#A8D8EE' },
};

/** The shroud: a grave cloth gone green-black with the damp. */
const SHROUD: Palette = { C: '#6C7A52', c: '#4E5A3C', u: '#36402A', U: '#20261A' };

function paletteOf(kind: SkeletonKind): Palette {
  return { ...BONE[kind], ...MOSS[kind], ...SHROUD };
}

/** The outline ink: near-black, warmed a little so it sits on stone and earth alike. */
export const SKELETON_INK = '#0C0A08';

// ── Parts ───────────────────────────────────────────────────────────────────
//
// Each part is drawn facing +x. The skull is 13x11 with the eye lights
// centred at (4, 5) and (9, 5) (`EYES_IN_SKULL`); its jaw is a separate piece
// so it can hang open.

/** The skull, moss over the crown and down the back. */
const SKULL = [
  '...MMMHHH....',
  '.mMMmHHBBBB..',
  'mMmHBBBBBBBS.',
  'MmBBBBBBBBBBS',
  'mBBBDDBBDDDBS',
  'BBBDEeBDEeeDS',
  'BmBDEEBDEEEDS',
  'SmKBDDBBDDDBS',
  'SBBkBBDDBBBS.',
  '.SBBBBBDBBBS.',
  '..SSHDHDHDH..',
];

/** The cells of the two eye lights within a skull: the far socket, then the near one. */
const EYE_CELLS: readonly Cell[] = [
  { x: 4, y: 5 }, { x: 5, y: 5 }, { x: 4, y: 6 }, { x: 5, y: 6 },
  { x: 8, y: 5 }, { x: 9, y: 5 }, { x: 10, y: 5 }, { x: 8, y: 6 }, { x: 9, y: 6 }, { x: 10, y: 6 },
];
/** The two eye lights' centres, far then near, as cells within the skull. */
const EYES_IN_SKULL: readonly Cell[] = [{ x: 4, y: 5 }, { x: 9, y: 5 }];

const JAW = [
  'SHDHDHDS',
  '.SBBBBBS',
  '..SSSSS.',
];

/** The ribcage, 9x8, spine at the back: four ribs curving forward to the sternum, moss on the collar. */
const RIBS = [
  '.MMHHHH..',
  'MmDDDDBH.',
  'HBHHHHHBS',
  'BSDDDDDDS',
  'mSBBBKBBS',
  'BmDDDDDS.',
  'BSBBBBS..',
  '.SDDSS...',
];

/** The lumbar spine, two vertebrae between ribs and pelvis. */
const SPINE = ['HB', 'SD', 'HB'];

/** The pelvis in profile: the hip blade above, the socket below. */
const PELVIS = [
  '.HHBBS.',
  'HBBBBBS',
  '.SBDBS.',
];

/** The hood down the back of the skull to the shoulders, painted behind it. */
const HOOD_BACK = [
  '...uCc',
  '..uCcc',
  '.uCccc',
  'uCcccc',
  'uCcccu',
  'uCcccu',
  'ucccu.',
  'ucccu.',
  'uccu..',
  'ucu...',
];

/** The hood's crown and brim, painted over the skull so the face looks out from under it. */
const HOOD_BRIM = [
  '....uCCCCCc....',
  '..uCCCCCcccccu.',
  '.uCCccccccccccu',
  'uCcccuUUUUUUUu.',
  'uccu...........',
];

/** The shroud's fold over the near shoulder, in front of the ribs. */
const MANTLE = [
  '.CCCc.',
  'CCcccu',
  'Ccccuu',
  'cccuU.',
  'uuuU..',
];

// ── The figure ──────────────────────────────────────────────────────────────

/** One leg: the hip, the ankle, and where the knee is pushed from the hip-ankle midpoint. */
interface Leg { readonly hip: Cell; readonly ankle: Cell; readonly knee: Cell }

/** One arm, from its shoulder: where the elbow and the hand are. */
interface Arm { readonly elbow: Cell; readonly hand: Cell }

/** How the eye socket reads. */
type Eye = 'lit' | 'dim' | 'out';

/** Everything that moves between standing poses, as numbers. The painters read only this. */
interface Figure {
  /** Rows the upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the upper body sits forward of the hips. */
  readonly lean: number;
  /** The skull's offset from its place on the neck: a bob, a rattle, a skull knocked loose. */
  readonly skull: Cell;
  /** Rows the jaw hangs open. */
  readonly jaw: number;
  /** The ribcage's offset from its place on the spine, for a rattle. */
  readonly ribs: Cell;
  readonly back: Leg;
  readonly front: Leg;
  readonly far: Arm;
  readonly near: Arm;
  /** The weapon's angle from the near hand, radians: 0 points +x, positive turns down. */
  readonly weapon: number;
  readonly eye: Eye;
  /** Columns the shroud's hem trails behind its rest line. */
  readonly sway: number;
  /** The blur the weapon leaves on the frame it strikes. */
  readonly smear: Smear;
}

/** Whether a frame carries a swing's motion smear. */
type Smear = 'none' | 'chop';

/** Where things sit on a standing skeleton. */
const SKULL_AT: Cell = { x: 10, y: 9 };
const RIBS_AT: Cell = { x: 11, y: 20 };
const SPINE_AT: Cell = { x: 11, y: 27 };
const PELVIS_AT: Cell = { x: 10, y: 29 };
const FAR_SHOULDER: Cell = { x: 13, y: 21 };
const NEAR_SHOULDER: Cell = { x: 15, y: 21 };
const HIP_Y = 30;
const HIP_BACK = 12;
const HIP_FRONT = 15;
/** The ankle row, standing. The foot is the two rows under it. */
const ANKLE_Y = GROUND - 2;

const leg = (hipX: number, ankle: Cell, knee: Cell, drop = 0): Leg =>
  ({ hip: { x: hipX, y: HIP_Y + drop }, ankle, knee });

/**
 * The walk: a shamble. The feet swing about a shared centre, opposite ways,
 * and the stance is wide enough that the closed frame keeps three columns
 * between the shins. The body drops on each contact, and the skull lags it
 * by a frame, so the head nods on its neck rather than riding the body.
 */
const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 2, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 2, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;
const STANCE_BACK = 9;
const STANCE_FRONT = 20;
const THROW = 2;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  const lag = WALK_DROP[(f + 5) % 6]!;
  return {
    drop, lean: 1, jaw: f === 1 || f === 4 ? 1 : 0,
    skull: { x: 0, y: lag }, ribs: { x: 0, y: 0 },
    back: leg(HIP_BACK, { x: STANCE_BACK - swing, y: ANKLE_Y - liftB }, { x: 1 + liftB, y: -liftB }, drop),
    front: leg(HIP_FRONT, { x: STANCE_FRONT + swing, y: ANKLE_Y - liftF }, { x: 1 + liftF, y: -liftF }, drop),
    // The free arm swings against the back leg; the club arm carries the
    // femur low and forward, bobbing with the step.
    far: { elbow: { x: swing, y: 5 }, hand: { x: 2 * swing + 1, y: 9 } },
    near: { elbow: { x: -1, y: 6 }, hand: { x: 4, y: 6 - drop } },
    weapon: -0.45 + 0.08 * swing,
    eye: 'lit',
    sway: Math.round(WALK_SWING[(f + 5) % 6]! * 2),
    smear: 'none',
  };
}

/**
 * The idle: a sway on locked knees. The ribcage and skull drift forward and
 * back a column out of step with each other, the jaw works once, and on the
 * last frame the eye light gutters.
 */
function idleFigure(f: IdleFrame): Figure {
  const lean = [0, 1, 1, 0][f]!;
  const skullX = [0, 0, 1, 1][f]!;
  return {
    drop: 0, lean, jaw: f === 2 ? 1 : 0,
    skull: { x: skullX - lean, y: f === 1 ? 1 : 0 }, ribs: { x: 0, y: 0 },
    back: leg(HIP_BACK, { x: 11, y: ANKLE_Y }, { x: 1, y: 0 }),
    front: leg(HIP_FRONT, { x: 18, y: ANKLE_Y }, { x: 1, y: 0 }),
    far: { elbow: { x: 0, y: 5 }, hand: { x: 1 - lean, y: 10 } },
    near: { elbow: { x: -1, y: 6 }, hand: { x: 4, y: 6 + lean } },
    weapon: -0.35 + lean * 0.1,
    eye: f === 3 ? 'dim' : 'lit',
    sway: f === 2 ? 1 : 0,
    smear: 'none',
  };
}

/**
 * The attack: an overhead chop.
 *
 * 0 draws the weapon back over the shoulder and sinks; 1 lifts it high; 2 is
 * the top of the swing, the body already leaning in; 3 is the strike, the
 * front foot stepped through and the club carried low past the target.
 */
function attackFigure(f: AttackFrame): Figure {
  const near: readonly Arm[] = [
    { elbow: { x: -3, y: -1 }, hand: { x: -4, y: -5 } },
    { elbow: { x: -1, y: -4 }, hand: { x: 0, y: -9 } },
    { elbow: { x: 2, y: -4 }, hand: { x: 4, y: -8 } },
    { elbow: { x: 4, y: 1 }, hand: { x: 6, y: 5 } },
  ];
  const weapon = [-2.3, -1.85, -0.9, 0.95][f]!;
  const lean = [-1, 0, 1, 3][f]!;
  return {
    drop: f === 0 || f === 3 ? 1 : 0, lean, jaw: f === 3 ? 2 : f === 2 ? 1 : 0,
    skull: { x: 0, y: 0 }, ribs: { x: 0, y: 0 },
    back: leg(HIP_BACK, { x: 9, y: ANKLE_Y }, { x: 1, y: 0 }, f === 0 || f === 3 ? 1 : 0),
    front: leg(HIP_FRONT, { x: f === 3 ? 21 : 19, y: ANKLE_Y }, { x: 2, y: -1 }, f === 0 || f === 3 ? 1 : 0),
    // The free hand claws forward for balance through the swing.
    far: { elbow: { x: 2, y: 4 }, hand: { x: f === 3 ? 0 : 5, y: f === 3 ? 9 : 6 } },
    near: near[f]!,
    weapon,
    eye: 'lit',
    sway: f === 3 ? -2 : f === 0 ? 2 : 0,
    smear: f === 3 ? 'chop' : 'none',
  };
}

/** The recoil: every bone jolted loose of the next, the skull lifted off the neck, the jaw dropped. */
const HIT_FIGURE: Figure = {
  drop: 0, lean: -2, jaw: 2,
  skull: { x: -1, y: -2 }, ribs: { x: -1, y: -1 },
  back: leg(HIP_BACK, { x: 10, y: ANKLE_Y }, { x: 0, y: 0 }),
  front: leg(HIP_FRONT, { x: 19, y: ANKLE_Y - 2 }, { x: 2, y: -2 }),
  far: { elbow: { x: -3, y: 3 }, hand: { x: -5, y: 6 } },
  near: { elbow: { x: 3, y: 2 }, hand: { x: 6, y: 1 } },
  weapon: -0.5,
  eye: 'lit',
  sway: 3,
  smear: 'none',
};

/** The first death frame: the bones jolt apart, the skull pops off the neck, the knees go. */
const DEATH_JOLT: Figure = {
  drop: 2, lean: -1, jaw: 3,
  skull: { x: -1, y: -4 }, ribs: { x: 0, y: -1 },
  back: leg(HIP_BACK, { x: 10, y: ANKLE_Y }, { x: 3, y: 0 }, 2),
  front: leg(HIP_FRONT, { x: 19, y: ANKLE_Y }, { x: 3, y: 0 }, 2),
  far: { elbow: { x: -3, y: 2 }, hand: { x: -6, y: 0 } },
  near: { elbow: { x: 3, y: 3 }, hand: { x: 5, y: 6 } },
  weapon: 1.25,
  eye: 'dim',
  sway: 2,
  smear: 'none',
};

/**
 * The second death frame: the legs fold under it and the whole frame drops
 * toward the floor. The femur slides back out of the fist, its head on the
 * floor behind: the hand is five rows off the floor, too low to hold it
 * upright or point it forward inside the frame.
 */
const DEATH_FOLD: Figure = {
  drop: 7, lean: 1, jaw: 2,
  skull: { x: 2, y: -2 }, ribs: { x: 1, y: 0 },
  back: { hip: { x: HIP_BACK, y: HIP_Y + 7 }, ankle: { x: 9, y: ANKLE_Y }, knee: { x: 5, y: -2 } },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 7 }, ankle: { x: 18, y: ANKLE_Y }, knee: { x: 4, y: -3 } },
  far: { elbow: { x: 1, y: 5 }, hand: { x: 0, y: 9 } },
  near: { elbow: { x: 2, y: 5 }, hand: { x: 5, y: 8 } },
  weapon: 2.75,
  eye: 'dim',
  sway: 1,
  smear: 'none',
};

// ── Painting a standing figure ──────────────────────────────────────────────

/** The near shoulder in a figure: it rides the ribcage, so a rattle moves it too. */
const nearShoulder = (f: Figure): Cell =>
  ({ x: NEAR_SHOULDER.x + f.lean + f.ribs.x, y: NEAR_SHOULDER.y + f.drop + f.ribs.y });

function paintFigure(g: PixelGrid, f: Figure, pal: Palette): void {
  const u: Cell = { x: f.lean, y: f.drop };
  const at = (c: Cell, extra: Cell = { x: 0, y: 0 }): Cell => ({ x: c.x + u.x + extra.x, y: c.y + u.y + extra.y });
  const farSh = at(FAR_SHOULDER), nearSh = nearShoulder(f);
  // An arm raised over the head passes behind the skull, or it would cross
  // the face, and the face is what the player reads.
  const overhead = f.near.hand.y < -4;

  // ---- behind the body: the smear, the shroud's back, the far arm, the far leg
  if (f.smear === 'chop') paintSmear(g, nearSh, pal);
  paintShroudBack(g, f, pal);
  paintArm(g, farSh, f.far, pal.S!, pal.D!, pal);
  paintLeg(g, f.back, pal.B!, pal.S!, pal);

  // ---- body ---------------------------------------------------------------
  stamp(g, SPINE, SPINE_AT.x + u.x, SPINE_AT.y + u.y, pal);
  stamp(g, PELVIS, PELVIS_AT.x + Math.round(u.x / 2), PELVIS_AT.y + u.y, pal);
  paintLeg(g, f.front, pal.H!, pal.B!, pal);
  const ribs = at(RIBS_AT, f.ribs);
  stamp(g, RIBS, ribs.x, ribs.y, pal);
  paintRags(g, f, pal);

  if (overhead) paintWeaponArm(g, nearSh, f, pal);
  // The neck: vertebrae from the ribcage up into the skull, stretched when
  // the skull is knocked loose of it.
  const skull = at(SKULL_AT, f.skull);
  for (let y = skull.y + 10; y <= ribs.y; y++) {
    pixelRect(g, ribs.x + 2, y, 2, 1, (y - skull.y) % 2 ? pal.B! : pal.S!);
  }
  paintSkull(g, skull, f.jaw, f.eye, 'hood', pal);
  if (!overhead) paintWeaponArm(g, nearSh, f, pal);
}

/** The near arm, the femur in its fist, and the shroud's fold over the shoulder. */
function paintWeaponArm(g: PixelGrid, nearSh: Cell, f: Figure, pal: Palette): void {
  paintArm(g, nearSh, f.near, pal.H!, pal.B!, pal);
  const { hand, angle } = figureHold(f);
  paintWeapon(g, hand, angle, pal);
  // The fist closes over the grip, so it goes on after the weapon.
  pixelRect(g, hand.x, hand.y, 2, 2, pal.B!);
  setPixel(g, hand.x, hand.y, pal.H!);
  stamp(g, MANTLE, nearSh.x - 3, nearSh.y - 2, pal);
}

/**
 * The chop's smear: a pale arc from over the head down to the strike, where
 * the club has just been. Three cells thick, solid, the way a smear frame is
 * drawn by hand, and thinning toward the start of the swing.
 */
function paintSmear(g: PixelGrid, shoulder: Cell, pal: Palette): void {
  const from = -2.1, to = 1.0, r = 13;
  for (let a = from; a <= to; a += 0.05) {
    const t = (a - from) / (to - from);
    const depth = t < 0.35 ? 2 : 3;
    for (let k = 0; k < depth; k++) {
      setPixel(g, shoulder.x + Math.cos(a) * (r - k), shoulder.y + Math.sin(a) * (r - k), k === 0 ? pal.H! : pal.B!);
    }
  }
}

/** What a skull wears: the hood, or nothing once it has come off. */
type Headgear = 'hood' | 'bare';

/** A skull with its jaw, its eyes, and its headgear. */
function paintSkull(g: PixelGrid, at: Cell, jaw: number, eye: Eye, gear: Headgear, pal: Palette): void {
  if (gear === 'hood') stamp(g, HOOD_BACK, at.x - 4, at.y - 1, pal);
  stamp(g, JAW, at.x + 3, at.y + 10 + jaw, pal);
  stamp(g, SKULL, at.x, at.y, pal);
  if (eye !== 'lit') {
    EYE_CELLS.forEach((c, i) => setPixel(g, at.x + c.x, at.y + c.y, eye === 'dim' && (i === 1 || i === 6) ? pal.k! : pal.D!));
  }
  if (gear === 'hood') stamp(g, HOOD_BRIM, at.x - 2, at.y - 2, pal);
}

/** The hand at the end of an arm from `shoulder`. */
const handOf = (shoulder: Cell, arm: Arm): Cell => ({ x: shoulder.x + arm.hand.x, y: shoulder.y + arm.hand.y });

/** An arm from `shoulder`, a bone to the elbow and a bone to the hand. */
function paintArm(g: PixelGrid, shoulder: Cell, arm: Arm, lit: string, dark: string, pal: Palette): void {
  const elbow = { x: shoulder.x + arm.elbow.x, y: shoulder.y + arm.elbow.y };
  rod(g, shoulder, elbow, lit, dark);
  rod(g, elbow, handOf(shoulder, arm), lit, dark);
  // The joint knob, a cell proud of the shafts.
  setPixel(g, elbow.x - 1, elbow.y, lit === pal.H ? pal.B! : pal.S!);
}

/** A leg: femur, knee knob, shin, and a foot of four bones pointing +x. */
function paintLeg(g: PixelGrid, l: Leg, lit: string, dark: string, pal: Palette): void {
  const knee = {
    x: Math.round((l.hip.x + l.ankle.x) / 2) + l.knee.x,
    y: Math.round((l.hip.y + l.ankle.y) / 2) + l.knee.y,
  };
  rod(g, l.hip, knee, lit, dark);
  rod(g, knee, l.ankle, lit, dark);
  pixelRect(g, knee.x - 1, knee.y, 3, 2, dark);
  setPixel(g, knee.x - 1, knee.y, lit);
  setPixel(g, knee.x, knee.y, lit);
  // The foot: heel under the ankle, toes forward, one row of light on top.
  const sole = l.ankle.y + 2;
  pixelRect(g, l.ankle.x, sole - 1, 4, 1, lit);
  pixelRect(g, l.ankle.x, sole, 5, 1, dark);
  setPixel(g, l.ankle.x + 4, sole, lit === pal.H ? pal.S! : pal.D!);
}

/** How the femur is held: the cell of the grip and the bone's angle from it. */
interface Hold {
  readonly hand: Cell;
  /** Radians: 0 points +x, positive turns down. */
  readonly angle: number;
}

/** The femur in a standing figure's near fist. */
const figureHold = (f: Figure): Hold => ({ hand: handOf(nearShoulder(f), f.near), angle: f.weapon });

/**
 * The weapon in the near hand at `angle`: a femur, a long bone with a
 * knuckled head at the far end.
 */
function paintWeapon(g: PixelGrid, hand: Cell, angle: number, pal: Palette): void {
  const grip = { x: hand.x, y: hand.y };
  const butt = along(grip, angle, -2);
  const head = along(grip, angle, 10);
  rod(g, butt, head, pal.H!, pal.S!);
  // The femur's head and its knuckle, knobbed past the shaft.
  pixelRect(g, head.x - 1, head.y - 1, 4, 3, pal.B!);
  pixelRect(g, head.x - 1, head.y - 1, 2, 1, pal.H!);
  setPixel(g, head.x + 2, head.y + 1, pal.D!);
  setPixel(g, head.x + 1, head.y + 1, pal.S!);
  pixelRect(g, butt.x - 1, butt.y, 3, 2, pal.S!);
  setPixel(g, butt.x - 1, butt.y, pal.B!);
}

/**
 * The shroud, behind the body: off the shoulders, down the back to a
 * ragged hem that trails the step. The rags are fixed to the cloth, so they
 * travel with the sway.
 */
function paintShroudBack(g: PixelGrid, f: Figure, pal: Palette): void {
  const top = 17 + f.drop, hem = 32 + Math.min(f.drop, 6);
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / Math.max(1, hem - top);
    const back = Math.round(10 - 3 * t - f.sway * t) + f.lean;
    const front = 15 + f.lean;
    pixelRect(g, back, y, front - back, 1, pal.c!);
    setPixel(g, back, y, pal.C!);
    if (t > 0.3) setPixel(g, back + 2, y, pal.u!);
  }
  // Rags: tongues of cloth of uneven length below the hem.
  const hemBack = Math.round(10 - 3 - f.sway) + f.lean;
  const tongues = [3, 1, 3, 2, 3];
  tongues.forEach((len, i) => {
    const x = hemBack + i * 2;
    pixelRect(g, x, hem + 1, 2, len, i % 2 ? pal.u! : pal.c!);
    setPixel(g, x + 1, hem + len, pal.U!);
  });
}

/** The rags at the hips: a knotted strip of the shroud, ends hanging. */
function paintRags(g: PixelGrid, f: Figure, pal: Palette): void {
  const x = PELVIS_AT.x + Math.round(f.lean / 2), y = PELVIS_AT.y + f.drop;
  pixelRect(g, x, y, 8, 2, pal.c!);
  pixelRect(g, x, y, 8, 1, pal.C!);
  pixelRect(g, x + 1, y + 2, 2, 2, pal.u!);
  pixelRect(g, x + 5, y + 2, 2, 3 - (f.sway > 0 ? 1 : 0), pal.c!);
  setPixel(g, x + 6, y + 4 - (f.sway > 0 ? 1 : 0), pal.U!);
}

// ── On the floor ─────────────────────────────────────────────────────────────

/**
 * The third death frame: the bones have come apart on the way down. The legs
 * lie where they folded, the ribcage has hit the floor on its back, and the
 * skull is still in the air above the heap, a moment from landing.
 */
function paintScatter(g: PixelGrid, pal: Palette): void {
  paintHeap(g, pal, 'falling');
  // The skull, mid-fall and turned a little, its light all but gone.
  paintSkull(g, { x: 13, y: 21 }, 2, 'dim', 'bare', pal);
}

/** The last death frame: a heap of bones with the skull come to rest on top. */
function paintPile(g: PixelGrid, pal: Palette): void {
  paintHeap(g, pal, 'settled');
  // The shroud has come down over the heap.
  pixelRect(g, 4, GROUND - 3, 12, 3, pal.c!);
  pixelRect(g, 5, GROUND - 4, 8, 1, pal.C!);
  for (const [x, len] of [[3, 2], [8, 1], [12, 2]] as const) pixelRect(g, x, GROUND - 1, 2, len, pal.u!);
  // Seated so the jaw's chin row is the ground row: the jaw starts on the
  // skull's row 10, hangs one row open, and is three rows deep, 13 in all.
  paintSkull(g, { x: 14, y: GROUND - 13 }, 1, 'out', 'bare', pal);
}

/** Whether the heap has finished falling. */
type Settling = 'falling' | 'settled';

/** The dropped femur, flat along the floor in front of the heap, tipped a little while it still falls. */
const heapHold = (s: Settling): Hold => ({ hand: { x: 15, y: GROUND - 1 }, angle: s === 'falling' ? -0.12 : 0 });

/**
 * The heap: long bones crossed on the floor, the ribcage on its back with its
 * ribs up, the pelvis, and the femur dropped in front.
 */
function paintHeap(g: PixelGrid, pal: Palette, s: Settling): void {
  const lift = s === 'falling' ? 1 : 0;
  const floor = GROUND - lift;
  // The ribcage on its back: the spine along the floor, the ribs standing up
  // out of it, the collarbone end toward the back.
  stamp(g, turnLeft(RIBS), 6, floor - 8, pal);
  // The pelvis beside it, and the long bones crossed in front of both.
  stamp(g, PELVIS, 14, floor - 3, pal);
  longBone(g, { x: 3, y: floor - 1 }, { x: 12, y: floor - 4 }, pal.B!, pal.S!, pal);
  longBone(g, { x: 8, y: floor - 4 }, { x: 17, y: floor - 1 }, pal.H!, pal.B!, pal);
  longBone(g, { x: 18, y: floor - 2 }, { x: 24, y: floor - 3 }, pal.B!, pal.S!, pal);
  const { hand, angle } = heapHold(s);
  paintWeapon(g, hand, angle, pal);
}

/** A loose long bone: a two-cell shaft with a knuckle at each end. */
function longBone(g: PixelGrid, a: Cell, b: Cell, lit: string, dark: string, pal: Palette): void {
  rod(g, a, b, lit, dark);
  for (const c of [a, b]) {
    pixelRect(g, c.x - 1, c.y - 1, 3, 3, dark);
    setPixel(g, c.x - 1, c.y - 1, lit);
    setPixel(g, c.x, c.y - 1, lit);
    setPixel(g, c.x + 1, c.y + 1, pal.D!);
  }
}

// ── The builder ──────────────────────────────────────────────────────────────

type Drawing = Figure | 'scatter' | 'pile';

function drawingOf(pose: Pose): Drawing {
  switch (pose.kind) {
    case 'walk': return walkFigure(pose.frame);
    case 'idle': return idleFigure(pose.frame);
    case 'attack': return attackFigure(pose.frame);
    case 'hit': return HIT_FIGURE;
    case 'death': return deathDrawing(pose.frame);
  }
}

function deathDrawing(f: DeathFrame): Drawing {
  switch (f) {
    case 0: return DEATH_JOLT;
    case 1: return DEATH_FOLD;
    case 2: return 'scatter';
    case 3: return 'pile';
  }
}

function buildSkeleton(pose: Pose, kind: SkeletonKind): PixelGrid {
  const pal = paletteOf(kind);
  const g = blank(SKELETON_SPRITE);
  const d = drawingOf(pose);
  if (d === 'scatter') paintScatter(g, pal);
  else if (d === 'pile') paintPile(g, pal);
  else paintFigure(g, d, pal);
  return selectiveOutline(g, SKELETON_INK);
}

/** How the femur is held in a drawing. */
function holdOf(d: Drawing): Hold {
  if (d === 'scatter') return heapHold('falling');
  if (d === 'pile') return heapHold('settled');
  return figureHold(d);
}

/** Cells of room on every side of the frame, so the femur is painted whole wherever it reaches. */
const SPILL = 16;

/**
 * Every cell the femur covers in a pose, in grid cells, before the outline.
 * Painted on a grid wider than the frame on every side, so a cell the frame
 * would cut is still counted, with coordinates outside the frame. A check on
 * the art, not a draw path: nothing calls it per frame.
 */
export function skeletonWeaponCells(pose: Pose): Cell[] {
  const { hand, angle } = holdOf(drawingOf(pose));
  const g = blank({ w: SKELETON_SPRITE.w + 2 * SPILL, h: SKELETON_SPRITE.h + 2 * SPILL });
  paintWeapon(g, { x: hand.x + SPILL, y: hand.y + SPILL }, angle, paletteOf('normal'));
  const cells: Cell[] = [];
  g.forEach((row, y) => row.forEach((c, x) => { if (c) cells.push({ x: x - SPILL, y: y - SPILL }); }));
  return cells;
}

/** Where the lit eye is in a pose, in grid cells; none once the light has gone. */
function eyeCells(pose: Pose): Cell[] {
  const d = drawingOf(pose);
  if (d === 'scatter' || d === 'pile' || d.eye !== 'lit') return [];
  const skull = { x: SKULL_AT.x + d.lean + d.skull.x, y: SKULL_AT.y + d.drop + d.skull.y };
  return EYES_IN_SKULL.map((e) => ({ x: skull.x + e.x + 1, y: skull.y + e.y + 1 }));
}

/** The skeleton, as a posed foe. */
export const SKELETON_ART: FoeArt<SkeletonKind> = {
  name: 'skeleton',
  sprite: SKELETON_SPRITE,
  originCol: SKELETON_ORIGIN_COL,
  originRow: SKELETON_ORIGIN_ROW,
  // About two body widths a step: a shamble, not a march. At 130 px/s that
  // is 1.8 strides a second, the cadence the flat-rate phase had.
  strideCyclePx: 72,
  grid: memoFoe(buildSkeleton),
  eyes: (pose) => eyeCells(pose).map((c) => fromOrigin(c, SKELETON_ORIGIN_COL, SKELETON_ORIGIN_ROW)),
};

/** The elemental glow a kind gives off behind its ribs, or none. */
export const SKELETON_AURA: Record<SkeletonKind, string | null> = { normal: null, fire: '#FF6020', ice: '#40D0F0' };

/** The colour of a kind's eye light, for the glow drawn over the socket. */
export const skeletonEyeColour = (kind: SkeletonKind): string => BONE[kind].E!;
