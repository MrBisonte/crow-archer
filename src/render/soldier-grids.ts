/**
 * The garrison's three foot soldiers, in profile facing +x, in every pose and
 * in two looks.
 *
 * 32x36 cells, 1.4x the 16x24 body they shipped at, with the soles on row 34:
 * six rows under the origin row, as row 22 was six under row 16. The hitbox is
 * unchanged, so the sprite overhangs it. The frame is wider than the body so a
 * levelled spear, a shield bash and a body lying full length all fit in it.
 *
 * The two looks differ in design, not only in colour:
 *
 * - **A, the royal levy.** Crimson and steel. The spearman wears a kettle helm
 *   over a mail coif and a crimson tabard with a gold cross, and carries an
 *   ash spear with a crimson pennon. The shieldman is a man-at-arms in a
 *   bascinet and breastplate behind a crimson heater shield with a gold
 *   chevron. The bowman wears a crimson hood with a long tail over a buff
 *   padded coat and shoots a longbow.
 * - **B, the free company.** Mail and dark leather, nothing matching. The
 *   spearman wears a conical nasal helm, a black beard and a hauberk, and
 *   carries a winged boar spear. The shieldman has a flat-topped pot helm, a
 *   red beard, an olive padded coat and a round shield painted black and bone.
 *   The bowman is masked by a rust scarf under a leather hood and shoots a
 *   crossbow.
 *
 * Each kind keeps a colour mass of its own as well as its own silhouette, so
 * the three still read apart across the bastion: in A a red body, a grey body
 * behind a red shield, a buff body under a red hood; in B a grey body, an
 * olive body behind a black-and-bone disc, a brown body with a rust mask.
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
import { lookFor, type Look } from './heroes/looks';
import { along, layDown, limb, shaft, stamp, type Cell, type Palette, type Ramp } from './enemy-paint';

export const SOLDIER_SPRITE = { w: 32, h: 36 } as const;

/** The grid row on the body's origin. The soles stand on row 34, six below it. */
export const SOLDIER_ORIGIN_ROW = 28;

/** The row the soles stand on. */
const GROUND = 34;

/** The colour the outline is mixed toward. */
const INK = '#0C0A0A';

// ── Palettes ───────────────────────────────────────────────────────────────
//
// One letter per tone, lit from the upper left. Every kind in a look shares
// the letters, so a part is drawn once and coloured per kind and per look.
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

const COMPANY: Palette = {
  ...SKIN, ...WOOD, ...BLADE,
  H: '#3A2C24', h: '#221812',
  M: '#D2CEC2', m: '#9A968A', n: '#666258', N: '#3E3B35',
  L: '#949A9E', l: '#666C72', d: '#43484E', D: '#2A2E32',
  T: '#8A5E3A', t: '#6A4428', u: '#4A2E1A', U: '#2E1C0E',
  R: '#8A5E3A', r: '#6A4428', q: '#4A2E1A', Q: '#2E1C0E',
  G: '#D4A848', g: '#8A6622',
  P: '#5C544A', p: '#423C34', o: '#2C2822', O: '#1C1914',
  B: '#6A4C34', b: '#4A3422', z: '#2E2014', Z: '#18100A',
  F: '#2C2826', f: '#181514', X: '#E2D8BE', x: '#A89C82',
};

/** What each kind changes in its look's palette: the colour mass it is told apart by. */
const KIND_TONES: Record<Look, Record<SoldierKind, Palette>> = {
  a: {
    spearman: {},
    // Steel breast over a crimson skirt: the garment ramp is the plate.
    shieldman: { T: '#C8D0DA', t: '#96A0AE', u: '#68727E', U: '#40484F' },
    // A buff padded coat under the crimson hood.
    archer: { T: '#D8C08C', t: '#B49A66', u: '#8A7248', U: '#5C4A2E' },
  },
  b: {
    // The hauberk is the garment; the leather is the belt and the skirt.
    spearman: { T: '#949A9E', t: '#666C72', u: '#43484E', U: '#2A2E32', H: '#58402C', h: '#34241A' },
    // An olive padded coat, a red beard.
    shieldman: {
      T: '#8A8C52', t: '#686A3A', u: '#484A26', U: '#2C2E16', H: '#B4502A', h: '#7E3418',
      L: '#8A8C52', l: '#686A3A', d: '#484A26', D: '#2C2E16',
    },
    // Dark leather, a rust scarf for a mask.
    archer: {
      L: '#8A5E3A', l: '#6A4428', d: '#4A2E1A', D: '#2E1C0E',
      R: '#B4502A', r: '#8A3A1E', q: '#5E2412', Q: '#3A160A',
    },
  },
};

const BASE: Record<Look, Palette> = { a: LEVY, b: COMPANY };

function paletteOf(kind: SoldierKind, look: Look): Palette {
  return { ...BASE[look], ...KIND_TONES[look][kind] };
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
    const flat: Record<string, string> = { accent: paletteOf(kind, 'a').t! };
    for (const look of ['a', 'b'] as const) {
      for (const [k, c] of Object.entries(paletteOf(kind, look))) flat[`${look}.${k}`] = c;
    }
    return [kind, flat];
  }),
) as Record<SoldierKind, Record<string, string>>;

// ── Heads ────────────────────────────────────────────────────────────────────
//
// 12 columns by 11 rows, facing +x: the back of the head on the left, the face
// on the right with the nose off the front edge. Each kind's headgear is drawn
// into its head, because a helm's shape is most of what a head says.

type Heads = Record<SoldierKind, readonly string[]>;

const HEADS: Record<Look, Heads> = {
  a: {
    // A kettle helm, its brim casting the face in shadow, over a mail coif.
    spearman: [
      '....mmmm....',
      '..mMMmmmmn..',
      '.mMmmmmmmnn.',
      'mmmmmmmmmnnN',
      'NnnnnnnnnnNN',
      '.lLlkkkkkk..',
      '.lLlksSSek..',
      '.lLlssSSSSs.',
      '.llLksssKs..',
      '..lLlksss...',
      '..lllllll...',
    ],
    // A bascinet, round and drawn back to a point, with its mail curtain.
    shieldman: [
      '...mmm......',
      '..mMMmmm....',
      '.mMMmmmmn...',
      '.mMmmmmmnn..',
      '.mmmmmmnnNN.',
      '.lLnNkkkkk..',
      '.lLlksSSek..',
      '.lLlksSSSSs.',
      '.llLlssKs...',
      '..lLlLss....',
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
  },
  b: {
    // A conical nasal helm, its bar down the nose, and a black beard.
    spearman: [
      '.....mn.....',
      '....mMmn....',
      '...mMmmnn...',
      '..mMmmmnnn..',
      '..gGggggggg.',
      '..hhhkknNk..',
      '..hhksSnek..',
      '..hhhssnSSs.',
      '..hhHHHHH...',
      '...hHHHHh...',
      '....hhhh....',
    ],
    // A flat-topped pot helm, dented, and a red beard to the chest.
    shieldman: [
      '..nnnnnn....',
      '..mMMmmnn...',
      '..mMmmmnN...',
      '..mmmmnmN...',
      '..NNNNNNNN..',
      '..hhkSSSek..',
      '..hhsSSSSSs.',
      '..hHHHsKs...',
      '..hHHHHHHH..',
      '...hHHHHHh..',
      '....hHHHh...',
    ],
    // A leather hood, and a rust scarf over the nose and mouth.
    archer: [
      '....LLLL....',
      '...LLlll....',
      '..LLlllld...',
      '..Llllldkk..',
      '.LlllldSSs..',
      '.lllldsSek..',
      '.llllRRRRRs.',
      '.lllRRRrrRR.',
      '.dllrRrrrr..',
      '..dlrrrrdd..',
      '..dddddddd..',
    ],
  },
};

/** Where each head's eye is, within the head stamp, so a blink or a death can close it. */
const EYES: Record<Look, Record<SoldierKind, Cell>> = {
  a: { spearman: { x: 8, y: 6 }, shieldman: { x: 8, y: 6 }, archer: { x: 9, y: 5 } },
  b: { spearman: { x: 8, y: 6 }, shieldman: { x: 8, y: 5 }, archer: { x: 9, y: 5 } },
};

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

/** The letters a kind's sleeves are drawn in, per look. */
const SLEEVES: Record<Look, Record<SoldierKind, readonly [string, string, string, string]>> = {
  a: { spearman: ['L', 'l', 'd', 'D'], shieldman: ['L', 'l', 'd', 'D'], archer: ['T', 't', 'u', 'U'] },
  b: { spearman: ['T', 't', 'u', 'U'], shieldman: ['L', 'l', 'd', 'D'], archer: ['L', 'l', 'd', 'D'] },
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

/** The letters each kind's skirt is drawn in, when it is not the coat's own cloth. */
const SKIRTS: Record<Look, Record<SoldierKind, Tones>> = {
  a: { spearman: ['T', 't', 'u', 'U'], shieldman: ['R', 'r', 'q', 'Q'], archer: ['T', 't', 'u', 'U'] },
  b: { spearman: ['T', 't', 'u', 'U'], shieldman: ['T', 't', 'u', 'U'], archer: ['L', 'l', 'd', 'D'] },
};

/**
 * The trunk: a garment from the shoulders to a skirt over the hips, lit down
 * the back, with a belt and a hem that trails the step.
 */
function paintTrunk(g: PixelGrid, u: Cell, hipDrop: number, sway: number, pal: Palette, skirt: Tones): void {
  const top = 14 + u.y;
  const belt = 22 + Math.round((u.y + hipDrop) / 2);
  const hem = 27 + hipDrop;
  for (let y = top; y <= hem; y++) {
    const below = y > belt ? (y - belt) / Math.max(1, hem - belt) : 0;
    const shift = y <= belt ? u.x : Math.round(u.x * (1 - below));
    const back = (y === top ? 12 : 11) + shift - (y > belt ? Math.round(sway * below) + 1 : 0);
    const front = (y === top ? 19 : 20) + shift + (y > belt ? Math.round(below) : 0);
    const [lit, base, shade, deep] = (y > belt ? skirt : COAT).map((k) => pal[k]!);
    pixelRect(g, back, y, front - back + 1, 1, base!);
    setPixel(g, back, y, lit!);
    if (y < belt) setPixel(g, back + 1, y, lit!);
    pixelRect(g, front - 1, y, 2, 1, shade!);
    if (y > belt) {
      // Two folds in the skirt, carried by the sway so they move with the cloth.
      setPixel(g, Math.round(back + (front - back) * 0.35), y, shade!);
      setPixel(g, Math.round(back + (front - back) * 0.7), y, deep!);
    }
    if (y === hem) pixelRect(g, back, y, front - back + 1, 1, deep!);
  }
  pixelRect(g, 11 + u.x, belt, 10, 1, pal.b!);
  setPixel(g, 11 + u.x, belt, pal.B!);
  pixelRect(g, 18 + u.x, belt, 2, 1, pal.G!);
}

/** What each kind adds over the trunk in each look: a device, plate, quilting, studs. */
function paintTrunkDetail(g: PixelGrid, kind: SoldierKind, look: Look, u: Cell, pal: Palette): void {
  const at = (x: number, y: number): Cell => ({ x: x + u.x, y: y + u.y });
  if (look === 'a' && kind === 'spearman') {
    // A gold cross on the tabard, and the hauberk's hem showing under it.
    const c = at(13, 16);
    pixelRect(g, c.x, c.y, 2, 6, pal.G!);
    pixelRect(g, c.x - 2, c.y + 1, 6, 2, pal.G!);
    pixelRect(g, c.x + 1, c.y + 2, 1, 4, pal.g!);
    pixelRect(g, c.x - 2, c.y + 2, 6, 1, pal.g!);
    return;
  }
  if (look === 'a' && kind === 'shieldman') {
    // The breastplate's ridge and the light along its curve.
    for (let y = 15; y <= 20; y++) setPixel(g, 19 + u.x, y + u.y, pal.N!);
    pixelRect(g, 13 + u.x, 15 + u.y, 3, 2, pal.M!);
    return;
  }
  if (kind === 'archer' && look === 'a') {
    // Quilting: a stitched line every other row.
    for (let y = 16; y <= 21; y += 2) pixelRect(g, 12 + u.x, y + u.y, 7, 1, pal.u!);
    return;
  }
  if (kind === 'spearman') {
    // Mail rings: a checker of the two lit tones.
    for (let y = 15; y <= 21; y++) for (let x = 12; x <= 18; x++) if ((x + y) % 2 === 0) setPixel(g, x + u.x, y + u.y, pal.T!);
    return;
  }
  if (kind === 'shieldman') {
    for (let x = 13; x <= 19; x += 3) pixelRect(g, x + u.x, 15 + u.y, 1, 7, pal.u!);
    return;
  }
  // The company's bowman: brass studs on the jerkin.
  for (const [x, y] of [[14, 16], [17, 16], [14, 19], [17, 19]] as const) setPixel(g, x + u.x, y + u.y, pal.G!);
}

/** A spear: shaft from butt to grip to head, a steel head, and look A's pennon. */
function paintSpear(g: PixelGrid, s: Spear, look: Look, frame: number, pal: Palette): void {
  const butt = along(s.grip, s.angle + Math.PI, s.behind);
  const neck = along(s.grip, s.angle, s.ahead - 4);
  const tip = along(s.grip, s.angle, s.ahead);
  shaft(g, butt, neck, pal.W!, pal.V!);
  shaft(g, neck, tip, pal.I!, pal.i!);
  // The head's widest point, a cell either side of the shaft.
  const mid = along(s.grip, s.angle, s.ahead - 2);
  const side = { x: Math.round(-Math.sin(s.angle) * 1.5), y: Math.round(Math.cos(s.angle) * 1.5) };
  setPixel(g, mid.x + side.x, mid.y + side.y, pal.i!);
  setPixel(g, mid.x - side.x, mid.y - side.y, pal.I!);
  if (look === 'b') {
    // The boar spear's wings: a crossbar under the head.
    const w = along(s.grip, s.angle, s.ahead - 5);
    pixelRect(g, w.x - 1, w.y - 1, 3, 3, pal.n!);
    setPixel(g, w.x - 1, w.y - 1, pal.m!);
    return;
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

/** A sword from the hand: a two-cell grip and guard, then the blade. */
function paintSword(g: PixelGrid, hand: Cell, angle: number, look: Look, pal: Palette): void {
  const len = look === 'a' ? 9 : 7;
  const guard = along(hand, angle, 1);
  const tip = along(hand, angle, len);
  shaft(g, guard, tip, pal.I!, pal.i!);
  const across = { x: Math.round(-Math.sin(angle) * 2), y: Math.round(Math.cos(angle) * 2) };
  for (const c of [guard, { x: guard.x + across.x, y: guard.y + across.y }, { x: guard.x - across.x, y: guard.y - across.y }]) {
    setPixel(g, c.x, c.y, pal.g!);
    setPixel(g, c.x + 1, c.y, pal.G!);
  }
  if (look === 'b') {
    // The falchion's broad end.
    const e = along(hand, angle, len - 2);
    pixelRect(g, e.x - 1, e.y - 1, 2, 2, pal.i!);
  }
}

/** Look A's heater shield and look B's round one, painted face-on toward +x. */
function paintShield(g: PixelGrid, at: Cell, look: Look, pal: Palette): void {
  if (look === 'a') {
    stamp(g, HEATER, at.x, at.y, pal);
    return;
  }
  stamp(g, ROUND, at.x - 1, at.y + 1, pal);
}

/** A heater shield, 8 by 13: steel rim, crimson field, a gold chevron. */
const HEATER = [
  'mMMMMMMn',
  'MFFFFFFn',
  'MFFFFFfn',
  'MFFXFFfn',
  'MFXXXFfn',
  'MXXfXXfn',
  'MXffFXxn',
  'mFFFFFfn',
  'mFFFFFfn',
  '.mFFFFnN',
  '.mFFFfnN',
  '..mFfnN.',
  '...nNN..',
];

/** A round shield, 10 by 11: an iron rim, halves of black and bone, an iron boss. */
const ROUND = [
  '...nnnn...',
  '..nXXFFn..',
  '.nXXXFFfn.',
  'nXXXXFFffn',
  'nXXXmMFffn',
  'nxXXMmnffN',
  'nxXXmnNffN',
  'nxxXXFFffN',
  '.nxxXFffN.',
  '..nxxFfN..',
  '...NNNN...',
];

/**
 * A bow from its grip: a stave bowed toward +x, tips `half` cells above and
 * below, and the string pulled back to `nock` or lying straight.
 */
function paintBow(g: PixelGrid, b: BowKit, pal: Palette): void {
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
    if (Math.abs(i) < 3) setPixel(g, x, y, pal.b!);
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
    pixelRect(g, b.grip.x + 3, b.nock.y - 1, 2, 3, pal.i!);
    setPixel(g, b.grip.x + 5, b.nock.y, pal.I!);
    pixelRect(g, b.nock.x, b.nock.y - 1, 2, 1, pal.R!);
  }
}

/**
 * A crossbow from its grip: a stock along `angle`, the prod across its front,
 * and the string spanned back to the nut, or loosed forward after a shot.
 */
function paintCrossbow(g: PixelGrid, b: BowKit, pal: Palette): void {
  const angle = -b.tilt;
  const butt = along(b.grip, angle + Math.PI, 5);
  const front = along(b.grip, angle, 9);
  const loosed = b.nock === null && !b.arrow;
  const nut = along(b.grip, angle, loosed ? 7 : 1);
  // The prod across the front, its tips swept back toward the shooter.
  const across = { x: -Math.sin(angle), y: Math.cos(angle) };
  const back = { x: -Math.cos(angle), y: -Math.sin(angle) };
  const prod = (k: number): Cell => {
    const sweep = Math.abs(k) >= 3 ? 2 : Math.abs(k) >= 2 ? 1 : 0;
    return { x: Math.round(front.x + across.x * k + back.x * sweep), y: Math.round(front.y + across.y * k + back.y * sweep) };
  };
  for (const k of [-3, 3]) shaft(g, prod(k), nut, pal.Y!, pal.Y!);
  shaft(g, butt, front, pal.W!, pal.V!);
  for (let k = -3; k <= 3; k++) {
    const c = prod(k);
    pixelRect(g, c.x, c.y, 2, 1, pal.n!);
    setPixel(g, c.x + 1, c.y, pal.N!);
  }
  if (b.arrow) {
    const head = along(b.grip, angle, 11);
    shaft(g, nut, head, pal.i!, pal.n!);
    setPixel(g, head.x, head.y, pal.I!);
  }
}

/** The crossbow's hold for the company bowman: its own angles, the same grip and hands. */
function crossbowKit(pose: Pose, bow: BowKit): BowKit {
  switch (pose.kind) {
    case 'walk': return { ...bow, tilt: -0.35, nock: null, arrow: true };
    case 'idle': return { ...bow, tilt: -0.2, nock: null, arrow: true };
    case 'attack': {
      const tilts = [0.35, 0, 0, 0.4];
      return { grip: [{ x: 19, y: 18 }, { x: 19, y: 16 }, { x: 19, y: 16 }, { x: 18, y: 16 }][pose.frame]!,
        tilt: tilts[pose.frame]!, nock: pose.frame < 3 ? bow.grip : null, arrow: pose.frame < 3 };
    }
    case 'hit': return { ...bow, tilt: 0.9, nock: null, arrow: true };
    case 'death': return { ...bow, tilt: -0.6, nock: null, arrow: false };
  }
}

/** Where the crossbowman's hands go: one on the grip, one under the prod. */
function crossbowArms(pose: Pose, arms: Arms, kit: BowKit): Arms {
  if (pose.kind !== 'attack') return arms;
  const fore = along(kit.grip, -kit.tilt, 5);
  return {
    nearElbow: { x: kit.grip.x - 3, y: kit.grip.y + 3 }, nearHand: kit.grip,
    farElbow: { x: fore.x - 4, y: fore.y + 4 }, farHand: { x: fore.x, y: fore.y + 1 },
  };
}

/** Look A's quiver on the bowman's back, the fletching out of its mouth. */
function paintQuiver(g: PixelGrid, u: Cell, look: Look, pal: Palette): void {
  if (look === 'b') {
    // The company carries a bolt case at the hip instead.
    pixelRect(g, 9 + u.x, 21 + u.y, 3, 6, pal.t!);
    pixelRect(g, 9 + u.x, 21 + u.y, 1, 6, pal.T!);
    pixelRect(g, 9 + u.x, 20 + u.y, 3, 1, pal.i!);
    return;
  }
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

/** Look A's hood tail, hanging from the crown and trailing the step. */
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
function armsOf(kind: SoldierKind, look: Look, pose: Pose): Arms {
  switch (kind) {
    case 'spearman': return spearHold(pose).arms;
    case 'shieldman': return shieldHold(pose).arms;
    case 'archer': {
      const h = bowHold(pose);
      return look === 'b' ? crossbowArms(pose, h.arms, crossbowKit(pose, h.weapon)) : h.arms;
    }
  }
}

/** The weapon, painted where the hold puts it, shifted by the upper body. */
function paintWeapon(g: PixelGrid, kind: SoldierKind, look: Look, pose: Pose, u: Cell, pal: Palette): void {
  const frame = pose.kind === 'hit' ? 0 : pose.frame;
  switch (kind) {
    case 'spearman': {
      const s = spearHold(pose).weapon;
      paintSpear(g, { ...s, grip: plus(s.grip, u) }, look, frame, pal);
      return;
    }
    case 'shieldman': {
      const h = shieldHold(pose);
      paintSword(g, plus(h.arms.farHand, u), h.weapon.sword, look, pal);
      return;
    }
    case 'archer': {
      const b = bowHold(pose).weapon;
      if (look === 'a') {
        paintBow(g, { ...b, grip: plus(b.grip, u), nock: b.nock ? plus(b.nock, u) : null }, pal);
      } else {
        const k = crossbowKit(pose, b);
        paintCrossbow(g, { ...k, grip: plus(k.grip, u), nock: k.nock ? plus(k.nock, u) : null }, pal);
      }
    }
  }
}

function paintStanding(g: PixelGrid, kind: SoldierKind, look: Look, s: Standing, pal: Palette): void {
  const { body, pose } = s;
  const u = upper(body);
  const arms = armsOf(kind, look, pose);
  const sleeve = ramps(pal, SLEEVES[look][kind]);
  const leg = ramps(pal, ['P', 'p', 'o', 'O']);
  const head = { x: 10 + u.x - body.headBack, y: 3 + u.y };

  // ---- behind the body ----------------------------------------------------
  if (kind === 'archer' && look === 'a') {
    paintQuiver(g, u, look, pal);
    paintHoodTail(g, head, body.sway, pal);
  }
  // The sword arm swings behind the shieldman, so its blade goes first too.
  if (kind === 'shieldman' && !(pose.kind === 'attack' && pose.frame === 2)) paintWeapon(g, kind, look, pose, u, pal);
  const fs = plus(FAR_SHOULDER, u);
  limb(g, fs, plus(arms.farElbow, u), plus(arms.farHand, u), 3, sleeve.far);
  paintLeg(g, body.back, leg.far, pal);

  // ---- body ---------------------------------------------------------------
  paintTrunk(g, u, body.drop, body.sway, pal, SKIRTS[look][kind]);
  paintTrunkDetail(g, kind, look, u, pal);
  if (kind === 'archer' && look === 'b') paintQuiver(g, u, look, pal);
  paintLeg(g, body.front, leg.near, pal);
  pixelRect(g, arms.farHand.x + u.x - 1, arms.farHand.y + u.y, 2, 2, pal.k!);

  // ---- head ---------------------------------------------------------------
  stamp(g, HEADS[look][kind], head.x, head.y, pal);
  const eye = EYES[look][kind];
  if (body.eye !== 'open') pixelRect(g, head.x + eye.x - 1, head.y + eye.y, 2, 1, body.eye === 'shut' ? pal.k! : pal.K!);

  // ---- in front -------------------------------------------------------------
  if (kind !== 'shieldman') paintWeapon(g, kind, look, pose, u, pal);
  const ns = plus(NEAR_SHOULDER, u);
  limb(g, ns, plus(arms.nearElbow, u), plus(arms.nearHand, u), 3, sleeve.near);
  pixelRect(g, arms.nearHand.x + u.x - 1, arms.nearHand.y + u.y, 2, 2, pal.s!);
  if (kind === 'spearman') {
    // The near hand closes over the shaft it holds.
    setPixel(g, arms.nearHand.x + u.x, arms.nearHand.y + u.y, pal.S!);
  }
  if (kind === 'shieldman') {
    const h = shieldHold(pose);
    paintShield(g, plus(h.weapon.shield, u), look, pal);
    if (pose.kind === 'attack' && pose.frame === 2) {
      // The chop comes over the shield, so the sword arm goes in front of it.
      limb(g, fs, plus(arms.farElbow, u), plus(arms.farHand, u), 3, sleeve.near);
      paintWeapon(g, kind, look, pose, u, pal);
    }
  }
}

/**
 * The last two death frames: the body laid on its back, head to the left,
 * from the same parts it stood in, with its weapon on the ground beside it.
 * The third frame lies a row off the ground, still settling.
 */
function paintLying(g: PixelGrid, kind: SoldierKind, look: Look, pal: Palette, settled: Settled): void {
  const still = settled === 'still';
  const floor = GROUND - (still ? 0 : 1);
  const corpse = makePixelGrid(SOLDIER_SPRITE.w, SOLDIER_SPRITE.h);
  const body: Body = {
    drop: 0, lean: 0, breath: 0, eye: 'shut', headBack: 0, sway: 0,
    back: legOf({ x: HIP_BACK + 1, y: HIP_Y }, { x: 16, y: ANKLE_Y }, still ? 0 : 2),
    front: legOf({ x: HIP_FRONT - 1, y: HIP_Y }, { x: 16, y: ANKLE_Y }, still ? 0 : 2),
  };
  const sleeve = ramps(pal, SLEEVES[look][kind]);
  const leg = ramps(pal, ['P', 'p', 'o', 'O']);
  if (kind === 'archer' && look === 'a') paintQuiver(corpse, { x: 0, y: 0 }, look, pal);
  paintLeg(corpse, body.back, leg.far, pal);
  paintTrunk(corpse, { x: 0, y: 0 }, 0, 0, pal, SKIRTS[look][kind]);
  paintTrunkDetail(corpse, kind, look, { x: 0, y: 0 }, pal);
  paintLeg(corpse, body.front, leg.near, pal);
  stamp(corpse, HEADS[look][kind], 10, 3, pal);
  const eye = EYES[look][kind];
  pixelRect(corpse, 10 + eye.x - 1, 3 + eye.y, 2, 1, pal.k!);
  paintDropped(g, kind, look, floor, pal);
  layDown(g, corpse, 2, GROUND, 11, 0, floor);
  // The near arm: flung up as he lands, then fallen across him.
  const shoulder = { x: 14, y: floor - 8 };
  const elbow = still ? { x: 17, y: floor - 6 } : { x: 15, y: floor - 12 };
  const hand = still ? { x: 20, y: floor - 4 } : { x: 17, y: floor - 15 };
  limb(g, shoulder, elbow, hand, 3, sleeve.near);
  pixelRect(g, hand.x - 1, hand.y, 2, 2, pal.s!);
}

/** The weapon on the ground beside a body that has fallen. */
function paintDropped(g: PixelGrid, kind: SoldierKind, look: Look, floor: number, pal: Palette): void {
  switch (kind) {
    case 'spearman':
      paintSpear(g, { grip: { x: 14, y: floor }, angle: 0, ahead: 17, behind: 13 }, look, 0, pal);
      return;
    case 'shieldman':
      paintSword(g, { x: 24, y: floor }, -0.1, look, pal);
      if (look === 'a') pixelRect(g, 20, floor - 2, 11, 3, pal.F!);
      else pixelRect(g, 20, floor - 2, 11, 3, pal.X!);
      pixelRect(g, 20, floor - 2, 11, 1, pal.m!);
      pixelRect(g, 20, floor, 11, 1, pal.N!);
      return;
    case 'archer':
      if (look === 'a') {
        for (let x = 6; x <= 29; x++) {
          const t = (x - 17.5) / 12;
          const y = floor - Math.round((1 - t * t) * 3);
          setPixel(g, x, y, pal.V!);
          setPixel(g, x, y + 1, pal.v!);
        }
      } else {
        paintCrossbow(g, { grip: { x: 22, y: floor - 1 }, tilt: 0, nock: null, arrow: false }, pal);
      }
  }
}

function buildSoldier(kind: SoldierKind, pose: Pose, look: Look): PixelGrid {
  const pal = paletteOf(kind, look);
  const g = makePixelGrid(SOLDIER_SPRITE.w, SOLDIER_SPRITE.h);
  const body = bodyOf(pose);
  if (body === 'falling' || body === 'still') paintLying(g, kind, look, pal, body);
  else paintStanding(g, kind, look, { body, pose }, pal);
  return selectiveOutline(g, INK);
}

/** One memoized builder per kind and look, so no cache key needs the look. */
const GRIDS: Record<SoldierKind, Record<Look, (pose: Pose, trim: string) => PixelGrid>> = {
  spearman: { a: memoGrids((pose) => buildSoldier('spearman', pose, 'a')), b: memoGrids((pose) => buildSoldier('spearman', pose, 'b')) },
  shieldman: { a: memoGrids((pose) => buildSoldier('shieldman', pose, 'a')), b: memoGrids((pose) => buildSoldier('shieldman', pose, 'b')) },
  archer: { a: memoGrids((pose) => buildSoldier('archer', pose, 'a')), b: memoGrids((pose) => buildSoldier('archer', pose, 'b')) },
};

/** A soldier in one look. Soldiers carry no team trim. */
export function soldierGrid(kind: SoldierKind, pose: Pose, look: Look): PixelGrid {
  return GRIDS[kind][look](pose, '');
}

/** One soldier kind as posed art, in the look the page was opened with. The trim is not read. */
function soldierArt(kind: SoldierKind): HeroArt<null> {
  return {
    name: `soldier-${kind}`,
    sprite: SOLDIER_SPRITE,
    originRow: SOLDIER_ORIGIN_ROW,
    grid: (pose) => soldierGrid(kind, pose, lookFor('soldiers')),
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
export const SOLDIER_STAMPS: readonly (readonly string[])[] = [
  ...Object.values(HEADS.a), ...Object.values(HEADS.b), HEATER, ROUND,
];

/** The palette a kind is painted in, in a look. */
export const soldierPalette = paletteOf;
