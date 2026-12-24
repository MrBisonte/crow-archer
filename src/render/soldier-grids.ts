/**
 * The garrison's three foot soldiers, in profile facing +x, in every pose.
 *
 * 32x36 cells, 1.4x the 16x24 body they shipped at, with the soles on row 34:
 * six rows under the origin row, as row 22 was six under row 16. The hitbox is
 * unchanged, so the sprite overhangs it. The frame is wider than the body so a
 * levelled spear, a shield bash and a body lying full length all fit in it.
 *
 * They are the royal levy, in crimson and steel. The spearman wears a kettle
 * helm over a mail coif and a crimson tabard with a gold cross, and carries an
 * ash spear with a crimson pennon. The shieldman is a man-at-arms in a
 * bascinet and breastplate behind a crimson heater shield with a gold
 * chevron. The bowman wears a crimson hood with a long tail over a buff
 * padded coat and shoots a longbow.
 *
 * Each kind keeps a colour mass of its own as well as its own silhouette, so
 * the three still read apart across the bastion: a red body, a grey body
 * behind a red shield, a buff body under a red hood.
 *
 * The weapons are baked: a soldier's weapon only ever points the way the body
 * faces, so a pose fixes it. The legs follow the profile stride the heroes use:
 * both feet swing about a shared centre and the closed frame keeps three
 * columns of daylight between the boots, so the outline never welds them.
 */

import { SOLDIER_KINDS, type SoldierKind } from '../sim/soldiers';
import { makePixelGrid, pixelRect, setPixel, selectiveOutline, type PixelGrid } from './pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from './pose';
import { memoGrids, type HeroArt } from './heroes/hero-art';
import { shaft } from './enemy-paint';
import { along, layDown, limb, stamp, type Cell, type Palette, type Ramp } from './paint-kit';

export const SOLDIER_SPRITE = { w: 32, h: 36 } as const;

/** The grid row on the body's origin. The soles stand on row 34, six below it. */
export const SOLDIER_ORIGIN_ROW = 28;

/** The row the soles stand on. */
const GROUND = 34;

/** The colour the outline is mixed toward. */
const INK = '#0C0A0A';

// ── Palettes ───────────────────────────────────────────────────────────────
//
// One letter per tone, lit from the upper left. Every kind shares the
// letters, so a part is drawn once and coloured per kind.
//
//   S s k K e   skin: lit, base, shade, deep, eye
//   H h         hair and beard
//   M m n N     helm metal: highlight, lit, base, shade
//   L l d D     mail or sleeve: lit, base, shade, deep
//   T t u U     the body garment: lit, base, shade, deep
//   R r q Q     the second cloth: a hood, a skirt, a pennon
//   G g         gold or brass: lit, shade
//   P p o O     hose
//   B b z Z     boots: lit, base, shade, sole
//   W V v       wood: lit, base, shade
//   I i         blade steel: lit, shade
//   F f X x     a shield's field and its device
//   Y           a bow string

const SKIN = { S: '#F2C496', s: '#D69C6C', k: '#A86C46', K: '#6C3E2A', e: '#1C1210' };
const WOOD = { W: '#C8965A', V: '#94683A', v: '#5E4024', Y: '#CEC2A2' };
const BLADE = { I: '#E8EEF4', i: '#98A4B2' };

const LEVY: Palette = {
  ...SKIN, ...WOOD, ...BLADE,
  H: '#6A4428', h: '#442A18',
  M: '#EEF2F6', m: '#B6C0CC', n: '#7C8898', N: '#4A5464',
  L: '#A2AAB4', l: '#727A86', d: '#4C525C', D: '#30343C',
  T: '#DE4A4E', t: '#B42C38', u: '#82202C', U: '#52121C',
  R: '#DE4A4E', r: '#B42C38', q: '#82202C', Q: '#52121C',
  G: '#F2CC56', g: '#B08428',
  P: '#6E5644', p: '#4E3C30', o: '#36291F', O: '#221A14',
  B: '#5A4A42', b: '#3C302A', z: '#28201C', Z: '#16100E',
  F: '#C83440', f: '#8C1E2C', X: '#F2CC56', x: '#B08428',
};

/** What each kind changes in the levy's palette: the colour mass it is told apart by. */
const KIND_TONES: Record<SoldierKind, Palette> = {
  spearman: {},
  // Steel breast over a crimson skirt: the garment ramp is the plate.
  shieldman: { T: '#C8D0DA', t: '#96A0AE', u: '#68727E', U: '#40484F' },
  // A buff padded coat under the crimson hood.
  archer: { T: '#D8C08C', t: '#B49A66', u: '#8A7248', U: '#5C4A2E' },
};

function paletteOf(kind: SoldierKind): Palette {
  return { ...LEVY, ...KIND_TONES[kind] };
}

/**
 * Every colour a soldier can be painted in, per kind, plus the `accent` a
 * charge streak is drawn in.
 *
 * One flat record per kind. The game reads `accent`; `guard-grids.test.ts`
 * reads the whole set, because an allied guard must share no colour with the
 * garrison.
 */
export const SOLDIER_PALETTES: Record<SoldierKind, Record<string, string>> = Object.fromEntries(
  SOLDIER_KINDS.map((kind) => {
    const pal = paletteOf(kind);
    const flat: Record<string, string> = { ...pal, accent: pal.t! };
    return [kind, flat];
  }),
) as Record<SoldierKind, Record<string, string>>;

// ── Heads ────────────────────────────────────────────────────────────────────
//
// 12 columns by 11 rows, facing +x: the back of the head on the left, the face
// on the right with the nose off the front edge. Each kind's headgear is drawn
// into its head, because a helm's shape is most of what a head says.

const HEADS: Record<SoldierKind, readonly string[]> = {
  // A kettle helm, its brim casting the face in shadow, over a mail coif.
  spearman: [
    '....mmmm....',
    '..mMMmmmmn..',
    '.mMmmmmmmnn.',
    'mmmmmmmmmnnN',
    'NnnnnnnnnnNN',
    '.LLlkkkkkk..',
    '.LLlksSSek..',
    '.LLlssSSSSs.',
    '.LLlksssKs..',
    '..lllksss...',
    '..lllllll...',
  ],
  // A bascinet, round and drawn back to a point, with its mail curtain.
  shieldman: [
    '...mmm......',
    '..mMMmmm....',
    '.mMMmmmmn...',
    '.mMmmmmmnn..',
    '.mmmmmmnnNN.',
    '.LLnNkkkkk..',
    '.LLlksSSek..',
    '.LLlksSSSSs.',
    '.LLllssKs...',
    '..llllss....',
    '..llllll....',
  ],
  // A crimson chaperon: a hood with a short cape over the shoulders.
  archer: [
    '....rrrr....',
    '...rRRrrr...',
    '..rRRrrrrq..',
    '..rRrrrqkk..',
    '.rRrrrqkSSs.',
    '.rrrrqksSek.',
    '.rrrrqsSSSSs',
    '.qrrrqksKs..',
    '..qrrrqkk...',
    '..qqrrrqqq..',
    '..qqqqqqqq..',
  ],
};

/** Where each head's eye is, within the head stamp, so a blink or a death can close it. */
const EYES: Record<SoldierKind, Cell> = { spearman: { x: 8, y: 6 }, shieldman: { x: 8, y: 6 }, archer: { x: 9, y: 5 } };

// ── The figure: where everything is in a pose ─────────────────────────────────

/** One leg, in absolute cells: where it leaves the hip, bends and meets the boot. */
interface Leg { readonly hip: Cell; readonly knee: Cell; readonly ankle: Cell }

/** How the eye is drawn. */
type Eye = 'open' | 'shut' | 'wince';

/** Everything that moves between poses for the body itself. The weapon is a kind's own. */
interface Body {
  /** Rows the upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the head and shoulders sit forward of the hips; negative leans back. */
  readonly lean: number;
  /** Rows the chest rises on a breath. */
  readonly breath: number;
  readonly back: Leg;
  readonly front: Leg;
  /** Columns the skirt's hem trails behind its rest line. */
  readonly sway: number;
  readonly eye: Eye;
  /** Columns the head sits back of the shoulders, for a recoil. */
  readonly headBack: number;
}

const HIP_Y = 25;
const HIP_BACK = 13;
const HIP_FRONT = 17;
/** Where the feet stand at the walk's rest, and how far each throws. */
const STANCE_BACK = 10;
const STANCE_FRONT = 21;
const THROW = 2;
/** Feet at attention: closer, still three columns of daylight between the boots. */
const IDLE_BACK = 12;
const IDLE_FRONT = 19;
const ANKLE_Y = GROUND - 2;
const SHIN_W = 3;

/** A leg from its hip to its ankle, the knee pushed `bend` columns forward of the midpoint. */
function legOf(hip: Cell, ankle: Cell, bend: number): Leg {
  return { hip, ankle, knee: { x: Math.round((hip.x + ankle.x) / 2) + bend, y: Math.round((hip.y + ankle.y) / 2) } };
}

/** The walk: contact at 0 and 3, where the body is lowest; the moving foot lifts as it comes through. */
const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 2, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 2, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

function walkBody(f: WalkFrame): Body {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  return {
    drop, lean: 0, breath: 0, eye: 'open', headBack: 0,
    back: legOf({ x: HIP_BACK, y: HIP_Y + drop }, { x: STANCE_BACK - swing, y: ANKLE_Y - liftB }, liftB),
    front: legOf({ x: HIP_FRONT, y: HIP_Y + drop }, { x: STANCE_FRONT + swing, y: ANKLE_Y - liftF }, liftF),
    sway: -Math.round(WALK_SWING[(f + 5) % 6]! * 2),
  };
}

/** At attention: in, held, out, rest; the eye shuts on the last frame. */
function idleBody(f: IdleFrame): Body {
  return {
    drop: 0, lean: 0, breath: f === 1 || f === 2 ? 1 : 0, eye: f === 3 ? 'shut' : 'open', headBack: 0,
    back: legOf({ x: HIP_BACK, y: HIP_Y }, { x: IDLE_BACK, y: ANKLE_Y }, 0),
    front: legOf({ x: HIP_FRONT, y: HIP_Y }, { x: IDLE_FRONT, y: ANKLE_Y }, 0),
    sway: f === 2 ? 1 : 0,
  };
}

/**
 * The attack, as the legs and the trunk. A kind places its own arms and weapon.
 *
 * 0 gathers: crouched, weight back. 1 and 2 are the blow itself, two strides
 * apart, so a spearman's charge runs rather than slides. 3 recovers.
 */
function attackBody(f: AttackFrame): Body {
  const drop = [2, 1, 1, 0][f]!;
  const hip = (x: number): Cell => ({ x, y: HIP_Y + drop });
  switch (f) {
    case 0: return {
      drop, lean: -1, breath: 0, eye: 'open', headBack: 0, sway: 1,
      back: legOf(hip(HIP_BACK), { x: 9, y: ANKLE_Y }, 0),
      front: legOf(hip(HIP_FRONT), { x: 21, y: ANKLE_Y }, 2),
    };
    case 1: return {
      drop, lean: 2, breath: 0, eye: 'open', headBack: 0, sway: 2,
      back: legOf(hip(HIP_BACK), { x: 7, y: ANKLE_Y }, 0),
      front: legOf(hip(HIP_FRONT + 1), { x: 24, y: ANKLE_Y }, 2),
    };
    case 2: return {
      drop, lean: 2, breath: 0, eye: 'open', headBack: 0, sway: 3,
      back: legOf(hip(HIP_BACK), { x: 9, y: ANKLE_Y - 2 }, -1),
      front: legOf(hip(HIP_FRONT + 1), { x: 22, y: ANKLE_Y }, 1),
    };
    case 3: return {
      drop, lean: 0, breath: 0, eye: 'open', headBack: 0, sway: 1,
      back: legOf(hip(HIP_BACK), { x: 10, y: ANKLE_Y }, 0),
      front: legOf(hip(HIP_FRONT), { x: 21, y: ANKLE_Y }, 1),
    };
  }
}

/** The recoil: head snapped back, shoulders behind the hips, the front foot off the ground. */
const HIT_BODY: Body = {
  drop: 0, lean: -2, breath: 0, eye: 'wince', headBack: 1, sway: 3,
  back: legOf({ x: HIP_BACK, y: HIP_Y }, { x: 11, y: ANKLE_Y }, 0),
  front: legOf({ x: HIP_FRONT, y: HIP_Y }, { x: 21, y: ANKLE_Y - 2 }, 2),
};

/** The first death frame: the knees go, the body sags back, the eyes shut. */
const BUCKLE_BODY: Body = {
  drop: 4, lean: -2, breath: 0, eye: 'shut', headBack: 1, sway: 2,
  back: legOf({ x: HIP_BACK, y: HIP_Y + 4 }, { x: 10, y: ANKLE_Y }, 3),
  front: legOf({ x: HIP_FRONT, y: HIP_Y + 4 }, { x: 20, y: ANKLE_Y }, 4),
};

/** On the knees and toppling back: the second death frame. */
const KNEEL_BODY: Body = {
  drop: 8, lean: -3, breath: 0, eye: 'shut', headBack: 1, sway: 3,
  back: { hip: { x: HIP_BACK, y: HIP_Y + 8 }, knee: { x: 17, y: GROUND - 1 }, ankle: { x: 9, y: GROUND - 1 } },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 8 }, knee: { x: 21, y: GROUND - 1 }, ankle: { x: 14, y: GROUND - 1 } },
};

// ── The kinds: arms and weapons in each pose ───────────────────────────────────

/**
 * Where the arms and the weapon are in a pose, before the upper body's offset.
 *
 * The far arm is drawn behind the body and the near arm in front of it. A
 * kind reads `weapon` its own way: an angle for a spear, a position for a
 * shield, a draw for a bow.
 */
interface Arms {
  readonly farElbow: Cell;
  readonly farHand: Cell;
  readonly nearElbow: Cell;
  readonly nearHand: Cell;
}

const FAR_SHOULDER: Cell = { x: 13, y: 16 };
const NEAR_SHOULDER: Cell = { x: 17, y: 16 };

/** A pose with the weapon placed: what a kind's `hold` returns. */
interface Hold<W> { readonly arms: Arms; readonly weapon: W }

/** A spear: the grip cell, the angle the head points, and how far each end reaches from the grip. */
interface Spear { readonly grip: Cell; readonly angle: number; readonly ahead: number; readonly behind: number }

const UP = -Math.PI / 2;

function spearHold(pose: Pose): Hold<Spear> {
  switch (pose.kind) {
    case 'walk': {
      const sw = Math.round(WALK_SWING[pose.frame] * 2);
      return {
        arms: {
          farElbow: { x: 13 + sw, y: 20 }, farHand: { x: 13 + 2 * sw, y: 23 },
          nearElbow: { x: 18, y: 20 }, nearHand: { x: 19, y: 22 },
        },
        weapon: { grip: { x: 19, y: 22 }, angle: -1.0, ahead: 20, behind: 6 },
      };
    }
    case 'idle': return {
      arms: {
        farElbow: { x: 12, y: 20 }, farHand: { x: 12, y: 23 },
        nearElbow: { x: 19, y: 19 }, nearHand: { x: 21, y: 20 },
      },
      weapon: { grip: { x: 21, y: 20 }, angle: UP, ahead: 20, behind: GROUND - 20 },
    };
    case 'attack': return spearAttack(pose.frame);
    case 'hit': return {
      arms: {
        farElbow: { x: 11, y: 19 }, farHand: { x: 10, y: 21 },
        nearElbow: { x: 17, y: 20 }, nearHand: { x: 18, y: 21 },
      },
      weapon: { grip: { x: 18, y: 21 }, angle: -1.3, ahead: 19, behind: 8 },
    };
    case 'death': return spearDeath(pose.frame);
  }
}

/** Brace, two running thrusts, and the recovery, the spear levelled at chest height. */
function spearAttack(f: AttackFrame): Hold<Spear> {
  const grips: readonly Cell[] = [{ x: 15, y: 21 }, { x: 19, y: 20 }, { x: 20, y: 20 }, { x: 17, y: 21 }];
  const angles = [-0.06, 0, 0, 0.16];
  const grip = grips[f]!;
  return {
    arms: {
      farElbow: { x: grip.x - 6, y: grip.y - 1 }, farHand: { x: grip.x - 5, y: grip.y },
      nearElbow: { x: grip.x - 2, y: grip.y - 2 }, nearHand: grip,
    },
    weapon: { grip, angle: angles[f]!, ahead: [13, 12, 12, 12][f]!, behind: [12, 15, 15, 13][f]! },
  };
}

function spearDeath(f: DeathFrame): Hold<Spear> {
  const grip = f === 0 ? { x: 15, y: 24 } : { x: 13, y: 27 };
  return {
    arms: {
      farElbow: { x: 11, y: 20 }, farHand: { x: 10, y: 22 },
      nearElbow: { x: 16, y: 21 }, nearHand: grip,
    },
    weapon: { grip, angle: f === 0 ? -2.2 : -2.75, ahead: 19, behind: 8 },
  };
}

/** A shield's top-left cell, and a sword: its hand and the angle its point is at. */
interface ShieldKit { readonly shield: Cell; readonly sword: number }

function shieldHold(pose: Pose): Hold<ShieldKit> {
  switch (pose.kind) {
    case 'walk': {
      const sw = Math.round(WALK_SWING[pose.frame] * 2);
      return {
        arms: {
          farElbow: { x: 12 + sw, y: 20 }, farHand: { x: 12 + 2 * sw, y: 23 },
          nearElbow: { x: 19, y: 20 }, nearHand: { x: 20, y: 20 },
        },
        weapon: { shield: { x: 18, y: 15 }, sword: -2.0 + sw * 0.12 },
      };
    }
    case 'idle': return {
      arms: {
        farElbow: { x: 12, y: 20 }, farHand: { x: 13, y: 23 },
        nearElbow: { x: 19, y: 20 }, nearHand: { x: 20, y: 21 },
      },
      weapon: { shield: { x: 18, y: 18 }, sword: -1.75 },
    };
    case 'attack': return shieldAttack(pose.frame);
    case 'hit': return {
      arms: {
        farElbow: { x: 10, y: 18 }, farHand: { x: 9, y: 20 },
        nearElbow: { x: 18, y: 19 }, nearHand: { x: 19, y: 19 },
      },
      weapon: { shield: { x: 17, y: 13 }, sword: -2.6 },
    };
    case 'death': return {
      arms: {
        farElbow: { x: 11, y: 21 }, farHand: { x: 11, y: 24 },
        nearElbow: { x: 18, y: 21 }, nearHand: { x: 19, y: 23 },
      },
      weapon: { shield: pose.frame === 0 ? { x: 18, y: 20 } : { x: 19, y: 23 }, sword: 2.4 },
    };
  }
}

/** Gather behind the shield, bash with it, chop over it, recover. */
function shieldAttack(f: AttackFrame): Hold<ShieldKit> {
  const shields: readonly Cell[] = [{ x: 17, y: 15 }, { x: 21, y: 15 }, { x: 20, y: 16 }, { x: 19, y: 15 }];
  const farHands: readonly Cell[] = [{ x: 10, y: 11 }, { x: 11, y: 10 }, { x: 21, y: 13 }, { x: 18, y: 22 }];
  const farElbows: readonly Cell[] = [{ x: 10, y: 14 }, { x: 11, y: 13 }, { x: 18, y: 13 }, { x: 16, y: 20 }];
  const swords = [-2.3, -2.0, -0.25, 0.55];
  const sh = shields[f]!;
  return {
    arms: {
      farElbow: farElbows[f]!, farHand: farHands[f]!,
      nearElbow: { x: sh.x + 1, y: sh.y + 5 }, nearHand: { x: sh.x + 2, y: sh.y + 5 },
    },
    weapon: { shield: sh, sword: swords[f]! },
  };
}

/** A bow: the grip, the draw (where the string hand is, or none), and the stave's lean. */
interface BowKit { readonly grip: Cell; readonly nock: Cell | null; readonly tilt: number; readonly arrow: boolean }

function bowHold(pose: Pose): Hold<BowKit> {
  switch (pose.kind) {
    case 'walk': {
      const sw = Math.round(WALK_SWING[pose.frame] * 2);
      return {
        arms: {
          farElbow: { x: 13 + sw, y: 20 }, farHand: { x: 13 + 2 * sw, y: 23 },
          nearElbow: { x: 21, y: 20 }, nearHand: { x: 24, y: 22 },
        },
        weapon: { grip: { x: 24, y: 22 }, nock: null, tilt: 0.15, arrow: false },
      };
    }
    case 'idle': return {
      arms: {
        farElbow: { x: 12, y: 20 }, farHand: { x: 12, y: 23 },
        nearElbow: { x: 21, y: 20 }, nearHand: { x: 23, y: 21 },
      },
      weapon: { grip: { x: 24, y: 21 }, nock: null, tilt: 0, arrow: false },
    };
    case 'attack': return bowAttack(pose.frame);
    case 'hit': return {
      arms: {
        farElbow: { x: 11, y: 19 }, farHand: { x: 10, y: 21 },
        nearElbow: { x: 18, y: 19 }, nearHand: { x: 19, y: 20 },
      },
      weapon: { grip: { x: 19, y: 20 }, nock: null, tilt: -0.35, arrow: false },
    };
    case 'death': return {
      arms: {
        farElbow: { x: 12, y: 20 }, farHand: { x: 11, y: 23 },
        nearElbow: { x: 17, y: 22 }, nearHand: { x: 18, y: 25 },
      },
      weapon: { grip: { x: 18, y: 25 }, nock: null, tilt: pose.frame === 0 ? 0.6 : 1.1, arrow: false },
    };
  }
}

/** Nock, draw, full draw at the cheek, and the release with the string hand thrown back. */
function bowAttack(f: AttackFrame): Hold<BowKit> {
  const grips: readonly Cell[] = [{ x: 22, y: 18 }, { x: 24, y: 17 }, { x: 25, y: 17 }, { x: 25, y: 17 }];
  const nocks: readonly (Cell | null)[] = [{ x: 20, y: 18 }, { x: 18, y: 16 }, { x: 15, y: 15 }, null];
  const farHands: readonly Cell[] = [{ x: 20, y: 18 }, { x: 18, y: 16 }, { x: 15, y: 15 }, { x: 10, y: 14 }];
  const farElbows: readonly Cell[] = [{ x: 16, y: 21 }, { x: 12, y: 18 }, { x: 10, y: 16 }, { x: 9, y: 17 }];
  const grip = grips[f]!;
  return {
    arms: {
      farElbow: farElbows[f]!, farHand: farHands[f]!,
      nearElbow: { x: grip.x - 3, y: grip.y - 1 }, nearHand: grip,
    },
    weapon: { grip, nock: nocks[f]!, tilt: 0, arrow: f < 3 },
  };
}

// ── Painting ────────────────────────────────────────────────────────────────

/** The upper body's offset in a figure: its lean and its drop. */
const upper = (b: Body): Cell => ({ x: b.lean, y: b.drop - b.breath });

const plus = (a: Cell, b: Cell): Cell => ({ x: a.x + b.x, y: a.y + b.y });

/** The near and far ramps of a limb whose four tones are `lit, base, shade, deep`. */
function ramps(pal: Palette, [a, b, c, d]: readonly [string, string, string, string]): { near: Ramp; far: Ramp } {
  return {
    near: { lit: pal[a]!, body: pal[b]!, dark: pal[c]! },
    far: { lit: pal[b]!, body: pal[c]!, dark: pal[d]! },
  };
}

/** The letters a kind's sleeves are drawn in. */
const SLEEVES: Record<SoldierKind, readonly [string, string, string, string]> = {
  spearman: ['L', 'l', 'd', 'D'], shieldman: ['L', 'l', 'd', 'D'], archer: ['T', 't', 'u', 'U'],
};

function paintLeg(g: PixelGrid, leg: Leg, r: Ramp, pal: Palette): void {
  limb(g, leg.hip, leg.knee, { x: leg.ankle.x, y: leg.ankle.y - 1 }, SHIN_W, r);
  paintBoot(g, leg.ankle, pal);
}

/** A boot under an ankle, toe toward +x: a three-row shaft and a four-cell foot. */
function paintBoot(g: PixelGrid, ankle: Cell, pal: Palette): void {
  const sole = ankle.y + 2;
  for (let y = sole - 3; y < sole; y++) {
    pixelRect(g, ankle.x - 1, y, 3, 1, pal.b!);
    setPixel(g, ankle.x - 1, y, pal.B!);
  }
  pixelRect(g, ankle.x - 1, sole - 1, 4, 1, pal.b!);
  setPixel(g, ankle.x + 2, sole - 1, pal.z!);
  pixelRect(g, ankle.x - 1, sole, 4, 1, pal.Z!);
}

/** Four tones of one material: lit, base, shade, deep. */
type Tones = readonly [string, string, string, string];

const COAT: Tones = ['T', 't', 'u', 'U'];

/** The letters each kind's skirt is drawn in: the shieldman's is crimson under his steel. */
const SKIRTS: Record<SoldierKind, Tones> = {
  spearman: ['T', 't', 'u', 'U'], shieldman: ['R', 'r', 'q', 'Q'], archer: ['T', 't', 'u', 'U'],
};

/**
 * The trunk: a garment from the shoulders to a skirt over the hips, lit down
 * the back, with a belt two rows deep, a buckle two cells square and a hem
 * that trails the step.
 */
export function paintTrunk(g: PixelGrid, u: Cell, hipDrop: number, sway: number, pal: Palette, skirt: Tones): void {
  const top = 14 + u.y;
  const belt = 22 + Math.round((u.y + hipDrop) / 2);
  /** The belt's lower row. The skirt hangs from under it. */
  const waist = belt + 1;
  const hem = 27 + hipDrop;
  for (let y = top; y <= hem; y++) {
    const below = y > waist ? (y - waist) / Math.max(1, hem - waist) : 0;
    const shift = y <= waist ? u.x : Math.round(u.x * (1 - below));
    const back = (y === top ? 12 : 11) + shift - (y > waist ? Math.round(sway * below) + 1 : 0);
    const front = (y === top ? 19 : 20) + shift + (y > waist ? Math.round(below) : 0);
    const [lit, base, shade, deep] = (y > waist ? skirt : COAT).map((k) => pal[k]!);
    pixelRect(g, back, y, front - back + 1, 1, base!);
    setPixel(g, back, y, lit!);
    if (y < belt) setPixel(g, back + 1, y, lit!);
    pixelRect(g, front - 1, y, 2, 1, shade!);
    if (y > waist) {
      // Two folds in the skirt, two columns wide each, carried by the sway so
      // they move with the cloth. The deep one lies beside the shaded front.
      pixelRect(g, Math.round(back + (front - back) * 0.3), y, 2, 1, shade!);
      pixelRect(g, front - 3, y, 2, 1, deep!);
    }
    if (y === hem) pixelRect(g, back, y, front - back + 1, 1, deep!);
  }
  pixelRect(g, 11 + u.x, belt, 10, 2, pal.b!);
  pixelRect(g, 11 + u.x, belt, 1, 2, pal.B!);
  pixelRect(g, 19 + u.x, belt, 2, 2, pal.G!);
}

/** What each kind adds over the trunk: a device, plate, quilting. */
function paintTrunkDetail(g: PixelGrid, kind: SoldierKind, u: Cell, pal: Palette): void {
  switch (kind) {
    case 'spearman': {
      // A gold cross on the tabard, and the hauberk's hem showing under it.
      const c = { x: 13 + u.x, y: 16 + u.y };
      pixelRect(g, c.x, c.y, 2, 6, pal.G!);
      pixelRect(g, c.x - 2, c.y + 1, 6, 2, pal.G!);
      pixelRect(g, c.x + 1, c.y + 2, 1, 4, pal.g!);
      pixelRect(g, c.x - 2, c.y + 2, 6, 1, pal.g!);
      return;
    }
    case 'shieldman':
      // The breastplate's ridge, two columns wide, and the light along its curve.
      pixelRect(g, 18 + u.x, 15 + u.y, 2, 6, pal.N!);
      pixelRect(g, 13 + u.x, 15 + u.y, 3, 2, pal.M!);
      return;
    case 'archer':
      // Quilting: stitched bands two rows deep, two rows apart.
      for (let y = 16; y <= 20; y += 4) pixelRect(g, 12 + u.x, y + u.y, 7, 2, pal.u!);
  }
}

/** A spear: shaft from butt to grip to head, a steel head, and a pennon. */
function paintSpear(g: PixelGrid, s: Spear, frame: number, pal: Palette): void {
  const butt = along(s.grip, s.angle + Math.PI, s.behind);
  const neck = along(s.grip, s.angle, s.ahead - 4);
  const tip = along(s.grip, s.angle, s.ahead);
  shaft(g, butt, neck, pal.W!, pal.V!);
  shaft(g, neck, tip, pal.I!, pal.i!);
  // The head's widest point: a two-by-two barb either side of the two-cell
  // shaft, across it the way `shaft` lays its pair of cells.
  const mid = along(s.grip, s.angle, s.ahead - 2);
  if (Math.abs(Math.sin(s.angle)) >= Math.abs(Math.cos(s.angle))) {
    pixelRect(g, mid.x - 2, mid.y - 1, 2, 2, pal.I!);
    pixelRect(g, mid.x + 2, mid.y - 1, 2, 2, pal.i!);
  } else {
    pixelRect(g, mid.x - 1, mid.y - 2, 2, 2, pal.I!);
    pixelRect(g, mid.x - 1, mid.y + 2, 2, 2, pal.i!);
  }
  // The pennon, just under the head. On a raised spear it hangs limp on the
  // forward side of the shaft, clear of the face; on a levelled one it hangs
  // under the shaft and its tail streams back. The tail flutters with the frame.
  const p = along(s.grip, s.angle, s.ahead - 6);
  const flutter = frame % 2;
  if (Math.abs(Math.cos(s.angle)) < 0.7) {
    pixelRect(g, p.x + 2, p.y, 2, 4, pal.R!);
    pixelRect(g, p.x + 3, p.y, 1, 4, pal.r!);
    pixelRect(g, p.x + 2 + flutter, p.y + 4, 2, 2, pal.q!);
    return;
  }
  pixelRect(g, p.x - 2, p.y + 2, 4, 3, pal.R!);
  pixelRect(g, p.x - 2, p.y + 4, 4, 1, pal.r!);
  pixelRect(g, p.x - 4, p.y + 3 - flutter, 2, 2, pal.q!);
}

/** A sword from the hand: the blade, then a gold guard across it in blocks two cells square, lit above. */
export function paintSword(g: PixelGrid, hand: Cell, angle: number, pal: Palette): void {
  const guard = along(hand, angle, 1);
  const tip = along(hand, angle, 9);
  shaft(g, guard, tip, pal.I!, pal.i!);
  const across = { x: Math.round(-Math.sin(angle) * 2), y: Math.round(Math.cos(angle) * 2) };
  for (const c of [guard, { x: guard.x + across.x, y: guard.y + across.y }, { x: guard.x - across.x, y: guard.y - across.y }]) {
    pixelRect(g, c.x, c.y, 2, 1, pal.G!);
    pixelRect(g, c.x, c.y + 1, 2, 1, pal.g!);
  }
}

/** A heater shield, 8 by 13, painted face-on toward +x: steel rim, crimson field, a gold chevron two cells thick. */
const HEATER = [
  'mMMMMMMn',
  'MFFFFFFn',
  'MFFFFFfn',
  'MFFXXFfn',
  'MFXXXXfn',
  'MXXXXXXn',
  'MXXffXXn',
  'mXXFFXXn',
  'mFFFFFfn',
  '.mFFFFnN',
  '.mFFFfnN',
  '..mFfnN.',
  '...nNN..',
];

/**
 * A bow from its grip: a stave bowed toward +x, tips `half` cells above and
 * below, and the string pulled back to `nock` or lying straight.
 */
export function paintBow(g: PixelGrid, b: BowKit, pal: Palette): void {
  const half = 12;
  const bend = b.nock ? 3 : 2;
  const ends: Cell[] = [];
  for (let i = -half; i <= half; i++) {
    const t = i / half;
    const bulge = Math.round((1 - t * t) * bend);
    const x = b.grip.x + bulge + Math.round(i * Math.sin(b.tilt)) - bend;
    const y = b.grip.y + Math.round(i * Math.cos(b.tilt));
    setPixel(g, x, y, pal.V!);
    setPixel(g, x + 1, y, pal.v!);
    // The leather grip, the stave's full width.
    if (Math.abs(i) < 3) pixelRect(g, x, y, 2, 1, pal.b!);
    if (i === -half || i === half) ends.push({ x, y });
  }
  const [top, bottom] = ends as [Cell, Cell];
  const via = b.nock ?? { x: Math.round((top.x + bottom.x) / 2), y: Math.round((top.y + bottom.y) / 2) };
  // The string, two cells thick, laid on the archer's side of the stave's tips.
  const back = (c: Cell): Cell => ({ x: c.x - 1, y: c.y });
  shaft(g, back(top), back(via), pal.Y!, pal.Y!);
  shaft(g, back(via), back(bottom), pal.Y!, pal.Y!);
  if (b.arrow && b.nock) {
    shaft(g, { x: b.nock.x, y: b.nock.y }, { x: b.grip.x + 3, y: b.nock.y }, pal.W!, pal.V!);
    // The head: two columns by three rows of steel, lit above.
    pixelRect(g, b.grip.x + 3, b.nock.y - 1, 2, 2, pal.I!);
    pixelRect(g, b.grip.x + 3, b.nock.y + 1, 2, 1, pal.i!);
    pixelRect(g, b.nock.x, b.nock.y - 2, 2, 2, pal.R!);
  }
}

/** The quiver on the bowman's back, the fletching out of its mouth. */
export function paintQuiver(g: PixelGrid, u: Cell, pal: Palette): void {
  for (let i = 0; i < 10; i++) {
    const x = 9 + Math.round(i * 0.3) + u.x, y = 15 + i + u.y;
    pixelRect(g, x, y, 3, 1, pal.V!);
    setPixel(g, x, y, pal.W!);
    setPixel(g, x + 2, y, pal.v!);
  }
  pixelRect(g, 8 + u.x, 12 + u.y, 2, 3, pal.R!);
  pixelRect(g, 10 + u.x, 11 + u.y, 2, 4, pal.W!);
  setPixel(g, 9 + u.x, 14 + u.y, pal.r!);
}

/** The hood's tail, hanging from the crown and trailing the step. */
function paintHoodTail(g: PixelGrid, head: Cell, sway: number, pal: Palette): void {
  for (let i = 0; i < 5; i++) {
    const x = head.x + 2 - Math.round((i * (2 + Math.max(0, sway))) / 6);
    const y = head.y + 2 + i;
    setPixel(g, x - 1, y, pal.r!);
    setPixel(g, x, y, pal.q!);
  }
}

// ── The builder ──────────────────────────────────────────────────────────────

/** How a fallen body lies: still settling a row off the ground, or still on it. */
type Settled = 'falling' | 'still';

/** A standing figure: the body's numbers and the kind's arms and weapon. */
type Standing = { readonly body: Body; readonly pose: Pose };

function bodyOf(pose: Pose): Body | Settled {
  switch (pose.kind) {
    case 'walk': return walkBody(pose.frame);
    case 'idle': return idleBody(pose.frame);
    case 'attack': return attackBody(pose.frame);
    case 'hit': return HIT_BODY;
    case 'death': return pose.frame === 0 ? BUCKLE_BODY : pose.frame === 1 ? KNEEL_BODY : pose.frame === 2 ? 'falling' : 'still';
  }
}

/** The arms, as cells, for a kind in a pose; shared by the painter and the weapon. */
function armsOf(kind: SoldierKind, pose: Pose): Arms {
  switch (kind) {
    case 'spearman': return spearHold(pose).arms;
    case 'shieldman': return shieldHold(pose).arms;
    case 'archer': return bowHold(pose).arms;
  }
}

/** The weapon, painted where the hold puts it, shifted by the upper body. */
function paintWeapon(g: PixelGrid, kind: SoldierKind, pose: Pose, u: Cell, pal: Palette): void {
  const frame = pose.kind === 'hit' ? 0 : pose.frame;
  switch (kind) {
    case 'spearman': {
      const s = spearHold(pose).weapon;
      paintSpear(g, { ...s, grip: plus(s.grip, u) }, frame, pal);
      return;
    }
    case 'shieldman': {
      const h = shieldHold(pose);
      paintSword(g, plus(h.arms.farHand, u), h.weapon.sword, pal);
      return;
    }
    case 'archer': {
      const b = bowHold(pose).weapon;
      paintBow(g, { ...b, grip: plus(b.grip, u), nock: b.nock ? plus(b.nock, u) : null }, pal);
    }
  }
}

function paintStanding(g: PixelGrid, kind: SoldierKind, s: Standing, pal: Palette): void {
  const { body, pose } = s;
  const u = upper(body);
  const arms = armsOf(kind, pose);
  const sleeve = ramps(pal, SLEEVES[kind]);
  const leg = ramps(pal, ['P', 'p', 'o', 'O']);
  const head = { x: 10 + u.x - body.headBack, y: 3 + u.y };

  // ---- behind the body ----------------------------------------------------
  if (kind === 'archer') {
    paintQuiver(g, u, pal);
    paintHoodTail(g, head, body.sway, pal);
  }
  // The sword arm swings behind the shieldman, so its blade goes first too.
  if (kind === 'shieldman' && !(pose.kind === 'attack' && pose.frame === 2)) paintWeapon(g, kind, pose, u, pal);
  const fs = plus(FAR_SHOULDER, u);
  limb(g, fs, plus(arms.farElbow, u), plus(arms.farHand, u), 3, sleeve.far);
  paintLeg(g, body.back, leg.far, pal);

  // ---- body ---------------------------------------------------------------
  paintTrunk(g, u, body.drop, body.sway, pal, SKIRTS[kind]);
  paintTrunkDetail(g, kind, u, pal);
  paintLeg(g, body.front, leg.near, pal);
  pixelRect(g, arms.farHand.x + u.x - 1, arms.farHand.y + u.y, 2, 2, pal.k!);

  // ---- head ---------------------------------------------------------------
  stamp(g, HEADS[kind], head.x, head.y, pal);
  const eye = EYES[kind];
  if (body.eye !== 'open') pixelRect(g, head.x + eye.x - 1, head.y + eye.y, 2, 1, body.eye === 'shut' ? pal.k! : pal.K!);

  // ---- in front -------------------------------------------------------------
  if (kind !== 'shieldman') paintWeapon(g, kind, pose, u, pal);
  const ns = plus(NEAR_SHOULDER, u);
  limb(g, ns, plus(arms.nearElbow, u), plus(arms.nearHand, u), 3, sleeve.near);
  pixelRect(g, arms.nearHand.x + u.x - 1, arms.nearHand.y + u.y, 2, 2, pal.s!);
  if (kind === 'spearman') {
    // The near hand closes over the shaft it holds.
    setPixel(g, arms.nearHand.x + u.x, arms.nearHand.y + u.y, pal.S!);
  }
  if (kind === 'shieldman') {
    const h = shieldHold(pose);
    const at = plus(h.weapon.shield, u);
    stamp(g, HEATER, at.x, at.y, pal);
    if (pose.kind === 'attack' && pose.frame === 2) {
      // The chop comes over the shield, so the sword arm goes in front of it.
      limb(g, fs, plus(arms.farElbow, u), plus(arms.farHand, u), 3, sleeve.near);
      paintWeapon(g, kind, pose, u, pal);
    }
  }
}

/**
 * The last two death frames: the body laid on its back, head to the left,
 * from the same parts it stood in, with its weapon on the ground beside it.
 * The third frame lies a row off the ground, still settling.
 */
function paintLying(g: PixelGrid, kind: SoldierKind, pal: Palette, settled: Settled): void {
  const still = settled === 'still';
  const floor = GROUND - (still ? 0 : 1);
  const corpse = makePixelGrid(SOLDIER_SPRITE.w, SOLDIER_SPRITE.h);
  const body: Body = {
    drop: 0, lean: 0, breath: 0, eye: 'shut', headBack: 0, sway: 0,
    back: legOf({ x: HIP_BACK + 1, y: HIP_Y }, { x: 16, y: ANKLE_Y }, still ? 0 : 2),
    front: legOf({ x: HIP_FRONT - 1, y: HIP_Y }, { x: 16, y: ANKLE_Y }, still ? 0 : 2),
  };
  const sleeve = ramps(pal, SLEEVES[kind]);
  const leg = ramps(pal, ['P', 'p', 'o', 'O']);
  if (kind === 'archer') paintQuiver(corpse, { x: 0, y: 0 }, pal);
  paintLeg(corpse, body.back, leg.far, pal);
  paintTrunk(corpse, { x: 0, y: 0 }, 0, 0, pal, SKIRTS[kind]);
  paintTrunkDetail(corpse, kind, { x: 0, y: 0 }, pal);
  paintLeg(corpse, body.front, leg.near, pal);
  stamp(corpse, HEADS[kind], 10, 3, pal);
  const eye = EYES[kind];
  pixelRect(corpse, 10 + eye.x - 1, 3 + eye.y, 2, 1, pal.k!);
  paintDropped(g, kind, floor, pal);
  // Rows 2..GROUND of the standing drawing; its column 11 lands on the floor row.
  layDown(corpse.slice(2, GROUND + 1), g, { x: 11, y: 0 }, { x: 0, y: floor });
  // The near arm: flung up as he lands, then fallen across him.
  const shoulder = { x: 14, y: floor - 8 };
  const elbow = still ? { x: 17, y: floor - 6 } : { x: 15, y: floor - 12 };
  const hand = still ? { x: 20, y: floor - 4 } : { x: 17, y: floor - 15 };
  limb(g, shoulder, elbow, hand, 3, sleeve.near);
  pixelRect(g, hand.x - 1, hand.y, 2, 2, pal.s!);
}

/** The weapon on the ground beside a body that has fallen. */
export function paintDropped(g: PixelGrid, kind: SoldierKind, floor: number, pal: Palette): void {
  switch (kind) {
    case 'spearman':
      paintSpear(g, { grip: { x: 14, y: floor }, angle: 0, ahead: 17, behind: 13 }, 0, pal);
      return;
    case 'shieldman':
      paintSword(g, { x: 24, y: floor }, -0.1, pal);
      // The shield flat on the ground, seen on edge: two rows of its field between the rims.
      pixelRect(g, 20, floor - 3, 11, 4, pal.F!);
      pixelRect(g, 20, floor - 3, 11, 1, pal.m!);
      pixelRect(g, 20, floor, 11, 1, pal.N!);
      return;
    case 'archer':
      for (let x = 6; x <= 29; x++) {
        const t = (x - 17.5) / 12;
        const y = floor - Math.round((1 - t * t) * 3);
        setPixel(g, x, y, pal.V!);
        setPixel(g, x, y + 1, pal.v!);
      }
  }
}

function buildSoldier(kind: SoldierKind, pose: Pose): PixelGrid {
  const pal = paletteOf(kind);
  const g = makePixelGrid(SOLDIER_SPRITE.w, SOLDIER_SPRITE.h);
  const body = bodyOf(pose);
  if (body === 'falling' || body === 'still') paintLying(g, kind, pal, body);
  else paintStanding(g, kind, { body, pose }, pal);
  return selectiveOutline(g, INK);
}

/** One soldier kind as posed art, one cache per kind. Soldiers carry no team trim: the argument is not read. */
function soldierArt(kind: SoldierKind): HeroArt<null> {
  return {
    name: `soldier-${kind}`,
    sprite: SOLDIER_SPRITE,
    originRow: SOLDIER_ORIGIN_ROW,
    grid: memoGrids((pose) => buildSoldier(kind, pose)),
    rig: () => null,
  };
}

/** One row per kind, so a fourth soldier is a builder and a row, not a branch. */
export const SOLDIER_ART: Record<SoldierKind, HeroArt<null>> = {
  spearman: soldierArt('spearman'),
  shieldman: soldierArt('shieldman'),
  archer: soldierArt('archer'),
};

/** Every stamp this module paints with, for the test that every letter has a colour. */
export const SOLDIER_STAMPS: readonly (readonly string[])[] = [...Object.values(HEADS), HEATER];

/** The palette a kind is painted in. */
export const soldierPalette = paletteOf;
