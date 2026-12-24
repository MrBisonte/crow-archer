/**
 * The sapper, in profile facing +x, in every pose and in two looks.
 *
 * 32x44 cells, 1.4x the 24x32 he shipped at. The feet stand on the same ground
 * point as before: row 42 is eight rows under the origin row, as row 30 was
 * under row 22. The hitbox is unchanged, so the sprite overhangs it.
 *
 * He shares a row in `CHARACTER_STATS` with the archer (9 health, 200 px/s), so
 * the same two-column throw in the walk. He stands wider, on a heavier leg and
 * a heavier boot, because he is the one carrying the powder.
 *
 * The two looks differ in design, not only in colour:
 *
 * - **A, the miner.** An ochre hard hat with a brass lamp on the front and
 *   goggles pushed up on the side, soot on the face and on a blue work shirt,
 *   canvas trousers, and a satchel of dynamite on the back hip. The team trim
 *   is the satchel strap across the chest.
 * - **B, the engineer.** A knit cap, a full ginger beard, a cream shirt under a
 *   long leather apron to the knee, a coil of fuse cord on the back and leather
 *   gauntlets. The team trim is the apron's waist tie and its two tails.
 *
 * The charge in his hand is not baked where it follows the aim. In a walk, an
 * idle and a recoil, `src/render/sapper-charge.ts` draws the throwing arm and
 * the charge out along the live aim from the shoulder `SAPPER_ART.rig` gives.
 * In the throw itself the arm is part of the drawing, because an overhand
 * throw is a shape of the whole body, and the rig says where the charge sits
 * in the hand, or that the hand is empty.
 */

import { makePixelGrid, setPixel, pixelRect, selectiveOutline, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import { windup, release, type Attack } from '../pose';
import { memoGrids, type HeroArt } from './hero-art';
import { LOOKS, lookFor, type Look } from './looks';

export const SAPPER_SPRITE = { w: 32, h: 44 } as const;

/** The grid row on the body's origin. The soles stand on row 42, eight below it. */
export const SAPPER_ORIGIN_ROW = 34;

/** The row the soles stand on. */
const GROUND = 42;

/** The colour a palette letter with no entry paints, so a test can find it by name. */
export const MISSING_LETTER = '#FF00FF';

// ── Palettes ───────────────────────────────────────────────────────────────
//
// One letter per tone, four tones a material, lit from the upper left the way
// the forest tiles are. The two looks share the letters by role, so every part
// is drawn once and coloured twice. `*` and `#` are the team trim and its
// shade, filled in per call from the trim the caller hands over.

type Palette = Readonly<Record<string, string>>;

const IRON = { I: '#9A9EA6', i: '#5C6068', n: '#2E3036' };
const BRASS = { G: '#F2D27A', g: '#C29A3E', q: '#7A5A1E' };
const DYNAMITE = { R: '#E85038', r: '#A82C1E', f: '#EADCB8', F2: '#8A7A5A' };
const LEATHER = { L: '#A87648', l: '#845830', m: '#603C1C', M: '#3E240E' };
const EYE = { e: '#1E1410', w: '#F0E8D8' };

const PALETTES: Record<Look, Palette> = {
  a: {
    ...IRON, ...BRASS, ...DYNAMITE, ...LEATHER, ...EYE,
    // Hard hat: a painted ochre, the one warm light value above the shoulders.
    H: '#E0AE4E', h: '#B88430', j: '#82581E', J: '#4E3414',
    // The lamp's lens, lit, and the glow round it.
    Y: '#FFF8D0', y: '#FFD860',
    // Goggles pushed up: smoked glass with a glint.
    O: '#D8E2E4', o: '#3E4C54',
    // Skin, a little grey with the soot, and the soot itself.
    S: '#E8BE94', s: '#C8946A', k: '#9A6A48', K: '#5E3C28', z: '#6E5A50',
    // Short dark hair under the hat, and stubble.
    D: '#3A2A1E', d: '#7A6050',
    // Work shirt: a faded blue, kept clear of both team trims.
    T: '#94A2B6', t: '#707E94', u: '#525E72', U: '#363E4E', '%': '#3E4048',
    // Canvas trousers.
    P: '#927452', p: '#6E563A', v: '#503E28', V: '#322614',
    // Work boots with a capped toe.
    B: '#6A5040', b: '#46342A', N: '#2A1E16', Z: '#16100C',
    // The satchel: canvas, a shade off the trousers so the two never merge.
    C: '#CDBE90', c: '#A49668', x: '#766C48', X: '#4C462E',
  },
  b: {
    ...IRON, ...BRASS, ...DYNAMITE, ...LEATHER, ...EYE,
    // Knit cap: a dark slate, ribbed.
    H: '#6A8890', h: '#4E6A74', j: '#36505A', J: '#22343C',
    Y: '#FFF8D0', y: '#FFD860', O: '#D8E2E4', o: '#3E4C54',
    // Ruddy skin.
    S: '#F2C498', s: '#D49C6E', k: '#AA704A', K: '#6E4430', z: '#8A5A3E',
    // A full ginger beard and the brows over the eye.
    D: '#C27A3C', d: '#96562A', E: '#E09A52', W: '#6A3818',
    // Cream linen shirt, sleeves rolled.
    T: '#F0E4C6', t: '#D2C29E', u: '#AA9A7A', U: '#7C6E54', '%': '#AA9A7A',
    // Charcoal trousers.
    P: '#666A74', p: '#4C505A', v: '#363A44', V: '#22242C',
    B: '#70503A', b: '#4E3626', N: '#30201A', Z: '#1A120C',
    // The fuse cord: tarred hemp, coiled.
    C: '#DCC474', c: '#AE9248', x: '#725E28', X: '#4A3C14',
  },
};

/** The trim and a shade of it, so a strap or a tail can turn a fold. */
function withTrim(pal: Palette, trim: string): Palette {
  return { ...pal, '*': trim, '#': shadeHex(trim, 0.6) };
}

/** A `#rrggbb` colour scaled toward black. */
function shadeHex(hex: string, k: number): string {
  let out = '#';
  for (let i = 1; i < 7; i += 2) {
    out += Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0');
  }
  return out;
}

/** A palette's colour for a letter, or the loud `MISSING_LETTER` the tests look for. */
const tone = (pal: Palette, ch: string): string => pal[ch] ?? MISSING_LETTER;

/** Stamps letter rows into the grid. `.` is transparent. */
function stamp(g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette): void {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch !== '.') setPixel(g, x + dx, y + dy, tone(pal, ch));
    }
  });
}

// ── Heads ────────────────────────────────────────────────────────────────────
//
// 16 columns, facing +x. The face is the right-hand part: one eye, a nose off
// the front edge, and more rows of skin than of shadow under the brim, so it
// reads as a face and not as an empty hat.

/** Look A: a domed hard hat with a lamp on the front and goggles on the side. */
const HEAD_A = [
  '.....hhhhh......',
  '...hhHHHHHhh....',
  '..hHHHHHHHHHh.gg',
  '.hHHHHHHHHHHhgYY',
  '.hHHHHHHHHHHhgYY',
  '.hHnnnnHHHHhhqgq',
  '.hnOOonhhhhhhh..',
  '.hnOoonhhhhhhj..',
  'JjjnnnjjjjjjjjjJ',
  '..JDDDkkJJJJJJ..',
  '..DDDksSSSSSs...',
  '..DDksSSSSweSs..',
  '..DDksSSSSSSSSS.',
  '...DkzsSSSSSkSs.',
  '....kdddsSSddd..',
  '.....kddddddd...',
];

/** Look A after the fall: the hat is off, so the hair shows. */
const HEAD_A_BARE = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '....DDDDDDD.....',
  '...DDDDDDDDD....',
  '..DDDDDDDDDDD...',
  '..DDDDDDkkkSS...',
  '..DDDksSSSSSs...',
  '..DDksSSSSweSs..',
  '..DDksSSSSSSSSS.',
  '...DkzsSSSSSkSs.',
  '....kdddsSSddd..',
  '.....kddddddd...',
];

/** Look B: a ribbed knit cap rolled at the cuff, a heavy brow and a full beard. */
const HEAD_B = [
  '......hhhh......',
  '....hhHHHHhh....',
  '...hHHHHHHHHh...',
  '..hHHHHHHHHHHh..',
  '..hHhHHhHHhHhh..',
  '..hHhHhhHhhHhh..',
  '..jjjjjjjjjjjjj.',
  '..JjJjJjJjJjJjJ.',
  '..DDkSSSSSSSSs..',
  '..DDksSddSSSs...',
  '..DkSSsSSweSSS..',
  '..DksSSSSSSSSSS.',
  '..DkdEEDSSSkSs..',
  '...dDEEEDDDEEED.',
  '...dDDEEDDDEEd..',
  '....WdDDDDDDDd..',
  '.....WdDDDDDW...',
  '.......WddW.....',
];

/** Each look's head, and where its eye is within it. */
const HEADS: Record<Look, { readonly rows: readonly string[]; readonly eye: Cell }> = {
  a: { rows: HEAD_A, eye: { x: 10, y: 11 } },
  b: { rows: HEAD_B, eye: { x: 9, y: 10 } },
};

/** The eye shut, for a blink and for a death. Overwrites the eye cells. */
const EYE_SHUT = ['kk'];
/** The eye squeezed against a blow: the lid a dark line. */
const EYE_WINCE = ['KK'];

/** Look A's lamp, dimmed for one idle frame: a flame that gutters. */
const LAMP_DIM = ['yy', 'yy'];
/** Look A's hat after the fall, crown down with its brim up and the lamp on its side. */
const HAT_FALLEN = [
  '.....gq.',
  'JjjjjgYY',
  '.jhhhgYY',
  '.hHHhhq.',
  '.hHHhhh.',
  '..hhhj..',
];

/** Where the lamp's lens sits in HEAD_A. */
const LAMP_AT: Cell = { x: 14, y: 3 };

// ── Torsos ───────────────────────────────────────────────────────────────────
//
// 13 columns by 14 rows, the back on the left and the chest on the right. The
// lit tones run down the back, which is the side the light is on.

const TORSO_A = [
  '....tttttt...',
  '..TTtttttttu.',
  '.TTTttttttuuu',
  '.TTtttttttuuu',
  '.TTttttt%tuuu',
  '.Tttttttttuuu',
  '.Ttttt%tttuuu',
  '.utttttttuuuu',
  '.uutttttttuu.',
  '.LLllllllGgm.',
  '.lmlllllmgqm.',
  '.PPppppppppvv',
  'PPPpppppppvvv',
  'Pppppppppvvv.',
];

const TORSO_B = [
  '....TTTTt....',
  '..TTTttttLl..',
  '.TTTtttLLLLl.',
  '.TTttttLLLllm',
  '.TTttttLLLllm',
  '.TttttLLLlllm',
  '.TttttLLlllmm',
  '.uttttLLlllmm',
  '.uuuttLLllmmm',
  '.uuuuLLLlllmm',
  '.uuuuLLlllmmm',
  '.vvvvLLlllmmm',
  'vvvvvLLlllmmM',
  'vvvvvLlllmmmM',
];

// ── Limbs ────────────────────────────────────────────────────────────────────

/** A point in grid cells. */
interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb: the lit edge, the body, the shaded edge. */
interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/**
 * One straight run of a limb, `w` cells thick, lit down its left edge, or
 * along its top edge on a run flatter than 45 degrees. Steps along the long
 * axis and lays the brush across it, so it never comes out thinner than `w`
 * however it is angled. The rule is `segment`'s in ../guards/paint.ts.
 */
function limbSegment(g: PixelGrid, a: Cell, b: Cell, w: number, r: Ramp): void {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
  const steep = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / n);
    const y = Math.round(a.y + ((b.y - a.y) * i) / n);
    if (steep) {
      const x0 = x - Math.floor(w / 2);
      pixelRect(g, x0, y, w, 1, r.body);
      setPixel(g, x0, y, r.lit);
      if (w > 2) setPixel(g, x0 + w - 1, y, r.dark);
    } else {
      const y0 = y - Math.floor(w / 2);
      pixelRect(g, x, y0, 1, w, r.body);
      setPixel(g, x, y0, r.lit);
      if (w > 2) setPixel(g, x, y0 + w - 1, r.dark);
    }
  }
}

/** A limb from `from` to `to` bending through `mid`, one ramp for both runs. Exported for its test. */
export function limb(g: PixelGrid, from: Cell, mid: Cell, to: Cell, w: number, r: Ramp): void {
  limbSegment(g, from, mid, w, r);
  limbSegment(g, mid, to, w, r);
}

/**
 * A work boot, heel at `x`, sole on row `sole`, toe toward +x: a short shaft,
 * a foot one cell longer than the archer's, and a capped toe.
 */
function boot(g: PixelGrid, x: number, sole: number, pal: Palette): void {
  for (let y = sole - 4; y < sole - 1; y++) {
    pixelRect(g, x, y, 3, 1, pal.b!);
    setPixel(g, x, y, pal.B!);
    setPixel(g, x + 2, y, pal.N!);
  }
  pixelRect(g, x, sole - 4, 3, 1, pal.B!);
  pixelRect(g, x, sole - 1, 6, 1, pal.b!);
  setPixel(g, x, sole - 1, pal.B!);
  pixelRect(g, x + 4, sole - 1, 2, 1, pal.B!);
  pixelRect(g, x, sole, 6, 1, pal.Z!);
}

// ── The figure: where everything is in a pose ─────────────────────────────────

/** One leg: the hip it hangs from, where the ankle is, and how far the knee bends forward. */
interface Leg { readonly hip: Cell; readonly ankle: Cell; readonly knee: number }

/** What the throwing hand holds when the arm is part of the drawing. */
type Grip = 'charge' | 'open' | 'limp';

/**
 * The throwing arm: out along the live aim, drawn by the charge painter, or
 * baked into the pose with its elbow and hand given from the near shoulder.
 */
type ThrowArm =
  | { readonly kind: 'live' }
  | { readonly kind: 'baked'; readonly elbow: Cell; readonly hand: Cell; readonly grip: Grip };

/** Look A's lamp: burning, or guttering for a frame. */
type Lamp = 'lit' | 'dim';

/** Everything that moves between poses, as numbers. The painters below read only this. */
interface Figure {
  /** Rows the whole upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the head and shoulders sit forward of the hips; negative leans back. */
  readonly lean: number;
  readonly back: Leg;
  readonly front: Leg;
  /** Where the far hand hangs, from the rear shoulder. */
  readonly hand: Cell;
  /** The far elbow, from the rear shoulder. */
  readonly elbow: Cell;
  readonly arm: ThrowArm;
  /** Columns the apron hem and the trailing gear lag behind their rest line. */
  readonly sway: number;
  /** Rows the satchel or the coil sits below its rest, lagging the body. */
  readonly gear: number;
  /** Rows the chest rises on a breath. */
  readonly breath: number;
  readonly eye: 'open' | 'shut' | 'wince';
  /** Columns the head sits back of the shoulders, for a recoil. */
  readonly headBack: number;
  /** Rows look A's hat jumps off the head on a blow. */
  readonly hatPop: number;
  readonly lamp: Lamp;
}

/** Hip row, standing. */
const HIP_Y = 28;
/** Where the hips sit, standing, as the two legs' tops. */
const HIP_BACK = 13;
const HIP_FRONT = 18;
/** Where the feet stand at rest in the walk, and how far each throws. Wider than the archer's. */
const STANCE_BACK = 9;
const STANCE_FRONT = 22;
const THROW = 2;
/** A heavy cloth shin is three cells at this size. */
const SHIN_W = 3;

/** The ankle row on the ground. */
const ANKLE_Y = GROUND - 2;

/**
 * The walk, frame by frame: how far the feet have swung, which one is in the
 * air and how high, and the body's drop. Contact at 0 and 3, where the body is
 * lowest; the moving foot lifts as it comes through. A heavy man: the drop is
 * two rows on contact, not the archer's one.
 */
const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 2, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 2, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

const STANDING = { lean: 0, breath: 0, eye: 'open', headBack: 0, hatPop: 0, lamp: 'lit' } as const;
const LIVE: ThrowArm = { kind: 'live' };

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  const backX = STANCE_BACK - swing, frontX = STANCE_FRONT + swing;
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  return {
    ...STANDING, drop, lean: 1,
    back: { hip: { x: HIP_BACK, y: HIP_Y + drop }, ankle: { x: backX, y: ANKLE_Y - liftB }, knee: liftB },
    front: { hip: { x: HIP_FRONT, y: HIP_Y + drop }, ankle: { x: frontX, y: ANKLE_Y - liftF }, knee: liftF },
    // The far arm swings against the far leg.
    hand: { x: swing * 2, y: 10 }, elbow: { x: swing, y: 5 },
    arm: LIVE,
    sway: -Math.round(WALK_SWING[(f + 5) % 6]! * 2),
    gear: WALK_DROP[(f + 5) % 6]!,
  };
}

/** Feet in the idle stance: closer than the walk's rest, square under the hips. */
const IDLE_BACK = 11;
const IDLE_FRONT = 20;

function idleFigure(f: IdleFrame): Figure {
  // In, held, out, rest. The shoulders rise a row on the in-breath; the apron
  // and the gear settle a beat after them; the eye shuts on the last frame and
  // look A's lamp gutters on the third.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    ...STANDING, drop: 0, breath, eye: f === 3 ? 'shut' : 'open', lamp: f === 2 ? 'dim' : 'lit',
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: IDLE_BACK, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: IDLE_FRONT, y: ANKLE_Y }, knee: 0 },
    hand: { x: 1, y: 10 }, elbow: { x: 0, y: 5 },
    arm: LIVE,
    sway: f === 2 ? 1 : 0, gear: f === 2 || f === 3 ? 1 : 0,
  };
}

/**
 * The overhand throw, as the body.
 *
 * 0 cocks the charge back behind the head with the far hand pointing at the
 * target; 1 brings it over the top, the elbow leading; 2 is the release, the
 * arm out long and the body thrown forward onto the front foot; 3 follows
 * through, the arm swept down across the body and the back heel off the ground.
 */
const THROW_LEAN = [-2, -1, 2, 2] as const;
const THROW_DROP = [0, 0, 0, 1] as const;
const THROW_ELBOW: readonly Cell[] = [{ x: -5, y: -3 }, { x: 5, y: -6 }, { x: 5, y: -3 }, { x: 4, y: 3 }];
const THROW_HAND: readonly Cell[] = [{ x: -10, y: -7 }, { x: 3, y: -14 }, { x: 10, y: -5 }, { x: 7, y: 7 }];
const THROW_GRIP: readonly Grip[] = ['charge', 'charge', 'open', 'open'];
const FAR_HAND: readonly Cell[] = [{ x: 8, y: 1 }, { x: 6, y: 3 }, { x: -6, y: 5 }, { x: -5, y: 7 }];
const FAR_ELBOW: readonly Cell[] = [{ x: 4, y: 2 }, { x: 3, y: 3 }, { x: -3, y: 3 }, { x: -3, y: 4 }];

function attackFigure(f: AttackFrame): Figure {
  const heel = f === 2 ? 1 : f === 3 ? 2 : 0;
  return {
    ...STANDING, drop: THROW_DROP[f], lean: THROW_LEAN[f], breath: f === 0 ? 1 : 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 9 + heel, y: ANKLE_Y - heel }, knee: heel },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 23, y: ANKLE_Y }, knee: f >= 2 ? 2 : 1 },
    hand: FAR_HAND[f]!, elbow: FAR_ELBOW[f]!,
    arm: { kind: 'baked', elbow: THROW_ELBOW[f]!, hand: THROW_HAND[f]!, grip: THROW_GRIP[f]! },
    sway: f === 0 ? -1 : 2, gear: f === 3 ? 1 : 0,
  };
}

/** The recoil: head snapped back, shoulders behind the hips, the front foot off the ground, the hat jumping. */
const HIT_FIGURE: Figure = {
  drop: 0, lean: -2, breath: 0, eye: 'wince', headBack: 1, hatPop: 2, lamp: 'lit',
  back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 10, y: ANKLE_Y }, knee: 0 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 22, y: ANKLE_Y - 2 }, knee: 2 },
  hand: { x: -5, y: 5 }, elbow: { x: -2, y: 3 },
  arm: LIVE,
  sway: 3, gear: -1,
};

/** The first death frame: the knees go, the body sags, the eyes shut, the charge slips. */
const BUCKLE_FIGURE: Figure = {
  drop: 4, lean: -1, breath: 0, eye: 'shut', headBack: 1, hatPop: 0, lamp: 'dim',
  back: { hip: { x: HIP_BACK, y: HIP_Y + 4 }, ankle: { x: 10, y: ANKLE_Y }, knee: 3 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 4 }, ankle: { x: 21, y: ANKLE_Y }, knee: 4 },
  hand: { x: -1, y: 9 }, elbow: { x: -1, y: 5 },
  arm: { kind: 'baked', elbow: { x: 1, y: 5 }, hand: { x: 3, y: 9 }, grip: 'limp' },
  sway: 2, gear: 1,
};

/** Kneeling and toppling back: the second death frame. */
const KNEEL_FIGURE: Figure = {
  drop: 9, lean: -3, breath: 0, eye: 'shut', headBack: 1, hatPop: 0, lamp: 'dim',
  back: { hip: { x: HIP_BACK, y: HIP_Y + 9 }, ankle: { x: 8, y: ANKLE_Y }, knee: 5 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 9 }, ankle: { x: 23, y: ANKLE_Y }, knee: 6 },
  hand: { x: -5, y: 7 }, elbow: { x: -3, y: 4 },
  arm: { kind: 'baked', elbow: { x: 3, y: 4 }, hand: { x: 6, y: 8 }, grip: 'limp' },
  sway: 4, gear: 0,
};

// ── Painting a figure ───────────────────────────────────────────────────────

/** The rear shoulder, standing, before lean and drop. */
const SHOULDER: Cell = { x: 12, y: 18 };
/** Where the elbow of a live throwing arm hangs, from the near shoulder: down and a little forward. */
const HELD_ELBOW: Cell = { x: 2, y: 5 };
/** The near shoulder, where the throwing arm starts, standing. */
const THROW_SHOULDER: Cell = { x: 17, y: 21 };
/** Where the head stamp's top-left sits, standing. */
const HEAD_AT: Cell = { x: 9, y: 2 };
/** Where the torso stamp's top-left sits, standing. */
const TORSO_AT: Cell = { x: 8, y: 15 };

/** The upper body's offset in a figure: its drop and its lean. */
const upper = (f: Figure): Cell => ({ x: f.lean, y: f.drop - f.breath });

/** The near and far arm's tones: sleeve above the elbow, forearm below it. */
interface ArmTones { readonly sleeve: Ramp; readonly fore: Ramp }

function nearArm(look: Look, pal: Palette): ArmTones {
  return {
    sleeve: { lit: pal.T!, body: pal.t!, dark: pal.u! },
    // A's sleeves are rolled to bare forearms; B wears leather gauntlets.
    fore: look === 'a' ? { lit: pal.S!, body: pal.s!, dark: pal.k! } : { lit: pal.L!, body: pal.l!, dark: pal.m! },
  };
}

function farArm(look: Look, pal: Palette): ArmTones {
  return {
    sleeve: { lit: pal.t!, body: pal.u!, dark: pal.U! },
    fore: look === 'a' ? { lit: pal.s!, body: pal.k!, dark: pal.K! } : { lit: pal.l!, body: pal.m!, dark: pal.M! },
  };
}

/** An arm from a shoulder through an elbow to a hand, the forearm in its own material. */
function paintArm(g: PixelGrid, sh: Cell, el: Cell, hd: Cell, tones: ArmTones, fist: string, w: number): void {
  limbSegment(g, sh, el, w, tones.sleeve);
  limbSegment(g, el, hd, w, tones.fore);
  pixelRect(g, hd.x - 1, hd.y, 3, 2, fist);
}

function paintFigure(g: PixelGrid, f: Figure, look: Look, pal: Palette): void {
  const u = upper(f);
  const nearLeg: Ramp = { lit: pal.P!, body: pal.p!, dark: pal.v! };
  const farLeg: Ramp = { lit: pal.p!, body: pal.v!, dark: pal.V! };

  // ---- behind the body ----------------------------------------------------
  if (look === 'b') paintCoil(g, u, f, pal);

  // The far arm, in the far value, so it never merges with the torso.
  const sh = { x: SHOULDER.x + u.x, y: SHOULDER.y + u.y };
  paintArm(g, sh, { x: sh.x + f.elbow.x, y: sh.y + f.elbow.y }, { x: sh.x + f.hand.x, y: sh.y + f.hand.y },
    farArm(look, pal), look === 'a' ? pal.k! : pal.m!, 3);

  // Far leg first, so the torso and the near leg overlap it.
  paintLeg(g, f.back, farLeg, pal);

  // ---- body ---------------------------------------------------------------
  stamp(g, look === 'a' ? TORSO_A : TORSO_B, TORSO_AT.x + u.x, TORSO_AT.y + u.y, pal);
  paintLeg(g, f.front, nearLeg, pal);
  if (look === 'a') paintSatchel(g, u, f, pal);
  if (look === 'b') paintApron(g, u, f, pal);

  // ---- head ---------------------------------------------------------------
  paintHead(g, f, u, look, pal);

  // ---- the team mark, over the chest --------------------------------------
  paintTrim(g, u, f.sway, 'hanging', look, pal);

  // ---- the throwing arm, nearest the eye ----------------------------------
  const ts = { x: THROW_SHOULDER.x + u.x, y: THROW_SHOULDER.y + u.y };
  const near = nearArm(look, pal);
  if (f.arm.kind === 'baked') {
    const el = { x: ts.x + f.arm.elbow.x, y: ts.y + f.arm.elbow.y };
    const hd = { x: ts.x + f.arm.hand.x, y: ts.y + f.arm.hand.y };
    paintArm(g, ts, el, hd, near, look === 'a' ? pal.s! : pal.l!, 3);
    if (f.arm.grip === 'open') paintOpenHand(g, hd, look === 'a' ? pal.S! : pal.L!);
  }
  // The shoulder cap the live arm leaves from, or the top of the baked one.
  pixelRect(g, ts.x - 1, ts.y - 1, 3, 3, near.sleeve.body);
  pixelRect(g, ts.x - 1, ts.y - 1, 2, 1, near.sleeve.lit);
}

/** Fingers spread after a release: two cells past the fist, toward the throw. */
function paintOpenHand(g: PixelGrid, hd: Cell, c: string): void {
  pixelRect(g, hd.x + 2, hd.y - 1, 2, 2, c);
}

function paintLeg(g: PixelGrid, leg: Leg, ramp: Ramp, pal: Palette): void {
  const knee = {
    x: Math.round((leg.hip.x + leg.ankle.x) / 2) + leg.knee,
    y: Math.round((leg.hip.y + leg.ankle.y) / 2),
  };
  limb(g, leg.hip, knee, { x: leg.ankle.x, y: leg.ankle.y - 1 }, SHIN_W, ramp);
  boot(g, leg.ankle.x - 1, leg.ankle.y + 2, pal);
}

function paintHead(g: PixelGrid, f: Figure, u: Cell, look: Look, pal: Palette): void {
  const hx = HEAD_AT.x + u.x - f.headBack, hy = HEAD_AT.y + u.y;
  const head = HEADS[look];
  if (look === 'a' && f.hatPop > 0) {
    // The hat jumps on a blow: the bare head underneath, the hat over it a few
    // rows higher and tipped back a column.
    stamp(g, HEAD_A_BARE, hx, hy, pal);
    stamp(g, HEAD_A.slice(0, 9), hx - 1, hy - f.hatPop, pal);
  } else {
    stamp(g, head.rows, hx, hy, pal);
  }
  if (look === 'a' && f.lamp === 'dim') stamp(g, LAMP_DIM, hx + LAMP_AT.x - (f.hatPop > 0 ? 1 : 0), hy + LAMP_AT.y - f.hatPop, pal);
  if (f.eye !== 'open') stamp(g, f.eye === 'shut' ? EYE_SHUT : EYE_WINCE, hx + head.eye.x, hy + head.eye.y, pal);
}

/**
 * Look A's satchel on the back hip, flap buckled, two sticks of dynamite
 * standing out of it. It bounces a beat behind the body.
 */
function paintSatchel(g: PixelGrid, u: Cell, f: Figure, pal: Palette): void {
  const x = 3 + Math.round(u.x / 2) - Math.max(0, Math.round(f.sway / 2)), y = 22 + u.y + f.gear;
  // The sticks first, so the flap closes over their ends.
  for (const [dx, len] of [[0, 4], [3, 3]] as const) {
    pixelRect(g, x + dx, y - len, 2, len, pal.R!);
    pixelRect(g, x + dx + 1, y - len + 1, 1, len - 1, pal.r!);
    pixelRect(g, x + dx, y - len - 1, 2, 1, pal.f!);
  }
  pixelRect(g, x, y, 6, 6, pal.c!);
  pixelRect(g, x, y, 2, 6, pal.C!);
  pixelRect(g, x + 4, y + 1, 2, 5, pal.x!);
  pixelRect(g, x, y + 5, 6, 1, pal.X!);
  // The flap and its buckle.
  pixelRect(g, x - 1, y, 7, 2, pal.C!);
  pixelRect(g, x, y + 2, 6, 1, pal.x!);
  pixelRect(g, x + 2, y + 2, 2, 2, pal.g!);
  setPixel(g, x + 2, y + 2, pal.G!);
}

/**
 * Look B's coil of fuse cord, slung on the back from the far shoulder. A ring
 * two cells thick, lit on its upper left, with the loose end hanging free.
 */
function paintCoil(g: PixelGrid, u: Cell, f: Figure, pal: Palette): void {
  const cx = 8 + u.x, cy = 21 + u.y + f.gear;
  // A thick ring: three turns of cord laid side by side, lit on the upper left.
  for (let y = -5; y <= 5; y++) {
    for (let x = -5; x <= 5; x++) {
      const r = Math.hypot(x, y / 1.1);
      if (r > 5.3 || r < 2.1) continue;
      // The groove between two turns, then the turn's own light and shade.
      const groove = r >= 3.4 && r < 4.1;
      const lit = x + y < -2 ? pal.C! : x + y > 3 ? pal.x! : pal.c!;
      setPixel(g, cx + x, cy + y, groove ? pal.X! : lit);
    }
  }
  // Two wraps that bind the turns together.
  pixelRect(g, cx - 5, cy - 1, 3, 2, pal.X!);
  pixelRect(g, cx + 3, cy - 1, 3, 2, pal.X!);
  // The loose end, trailing the step, its tip a burnt red.
  const end = { x: cx - 5 - Math.max(0, f.sway), y: cy + 9 };
  limbSegment(g, { x: cx - 3, y: cy + 4 }, end, 2, { lit: pal.c!, body: pal.x!, dark: pal.X! });
  pixelRect(g, end.x - 1, end.y + 1, 2, 1, pal.r!);
}

/**
 * Look B's apron below the belt: thick leather over the front of both thighs
 * to the knee, the hem swinging with the step. Painted over the legs, so what
 * the walk shows below it is two boots and two shins parting.
 */
function paintApron(g: PixelGrid, u: Cell, f: Figure, pal: Palette): void {
  const top = HIP_Y - 1 + Math.round(u.y / 2), hem = 34 + Math.min(f.drop, 6);
  const knee = Math.max(f.front.ankle.x, f.front.hip.x) + 2;
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / Math.max(1, hem - top);
    const back = 13 + Math.round(u.x / 2) + Math.round(f.sway * t * 0.5);
    const front = Math.round(21 + u.x * 0.5 + (knee - 21) * t * 0.6) + 1;
    pixelRect(g, back, y, front - back, 1, pal.l!);
    setPixel(g, back, y, pal.L!);
    setPixel(g, back + 1, y, pal.L!);
    pixelRect(g, front - 2, y, 2, 1, pal.m!);
    // A fold down the middle, carried by the sway so it travels with the leather.
    if (t > 0.2) setPixel(g, Math.round((back + front) / 2) + Math.round(f.sway * t * 0.5), y, pal.m!);
  }
  const hemBack = 13 + Math.round(u.x / 2) + Math.round(f.sway * 0.5);
  const hemFront = Math.round(21 + u.x * 0.5 + (knee - 21) * 0.6) + 1;
  pixelRect(g, hemBack, hem, hemFront - hemBack, 1, pal.M!);
  // The pocket on the front of the skirt, a stick of dynamite standing in it.
  const px = Math.round((hemBack + hemFront) / 2) - 1, py = top + 2;
  pixelRect(g, px, py - 2, 2, 3, pal.R!);
  pixelRect(g, px, py - 3, 2, 1, pal.f!);
  pixelRect(g, px - 1, py, 5, 3, pal.m!);
  pixelRect(g, px - 1, py, 5, 1, pal.L!);
}

/** The team mark: A's satchel strap across the chest; B's apron tie and its tails. */
/** Whether look B's tie tails hang free, or lie under a body on its back. */
type Tails = 'hanging' | 'under';

function paintTrim(g: PixelGrid, u: Cell, sway: number, tails: Tails, look: Look, pal: Palette): void {
  if (look === 'a') {
    // From the near shoulder down across the chest to the satchel on the back
    // hip, two cells wide so it never thins to a hairline.
    for (let i = 2; i <= 8; i++) {
      const x = 19 - Math.round(i * 0.8) + u.x, y = 18 + i + u.y;
      setPixel(g, x, y, pal['*']!);
      setPixel(g, x + 1, y, pal['#']!);
    }
    return;
  }
  // The apron's tie round the waist, knotted at the back, two tails hanging.
  pixelRect(g, 9 + u.x, 24 + u.y, 12, 1, pal['*']!);
  pixelRect(g, 9 + u.x, 25 + u.y, 12, 1, pal['#']!);
  if (tails === 'under') return;
  const kx = 8 + u.x, ky = 24 + u.y;
  pixelRect(g, kx - 1, ky, 2, 2, pal['*']!);
  for (let i = 0; i < 4; i++) {
    const lag = Math.round((sway * i) / 4);
    setPixel(g, kx - 1 - lag, ky + 2 + i, pal['*']!);
    setPixel(g, kx - lag, ky + 2 + i, pal['#']!);
  }
}

// ── Lying down ───────────────────────────────────────────────────────────────

/** A spent charge on the ground: iron, a brass collar, a fuse gone out. */
function paintDroppedCharge(g: PixelGrid, x: number, floor: number, pal: Palette): void {
  pixelRect(g, x, floor - 4, 5, 4, pal.i!);
  pixelRect(g, x + 1, floor - 5, 3, 1, pal.i!);
  pixelRect(g, x + 1, floor - 4, 2, 1, pal.I!);
  pixelRect(g, x + 1, floor, 3, 1, pal.n!);
  pixelRect(g, x + 4, floor - 3, 1, 3, pal.n!);
  pixelRect(g, x + 1, floor - 6, 2, 1, pal.g!);
  pixelRect(g, x + 2, floor - 8, 2, 2, pal.F2!);
}

/** Look A's head on its back: the crown to the left, the face up, the eye shut. */
const LYING_HEAD_A = [
  '......Sk....',
  '....kSSSk...',
  '...DkkSSSks.',
  '..DSSSSSSSdd',
  '.DDSSSSSSddd',
  'DDDSSSsSdddd',
  'DDDDssskddd.',
  'DDDDDkkkdd..',
  '.DDDDDDDd...',
];

/** Look B's: the cap to the left, the beard spread up over the throat. */
const LYING_HEAD_B = [
  '.......Sk.....',
  '.hh..kSSSk....',
  'hHHjDkkSSSdEE.',
  'hHhjDSSSSdEEEd',
  'hHhjDSSSSEEEDd',
  'hHhjDDSSdEEDDd',
  'hhhjDDskDDDDd.',
  '.hhjjDDDDDdd..',
  '..hjjDDDDd....',
];

/**
 * The last two death frames, drawn lying rather than turned: on his back, the
 * head to the left with the face up, the knees raised. The third frame lies a
 * row off the ground with the throwing arm flung up, still settling; the
 * fourth lies on it, the arm fallen across him. Look A's hat comes down
 * after him and lands tipped over his face, the lamp still burning.
 */
function paintLying(g: PixelGrid, look: Look, pal: Palette, settled: boolean): void {
  const floor = GROUND - (settled ? 0 : 1);
  const nearLeg: Ramp = { lit: pal.P!, body: pal.p!, dark: pal.v! };
  const farLeg: Ramp = { lit: pal.p!, body: pal.v!, dark: pal.V! };
  /** The chest is seven rows deep lying down, the depth of the standing torso's chest. */
  const top = floor - 7;

  // ---- behind him, on the ground -------------------------------------------
  // Look A's hat, still in the air as he lands, then come down over his face.
  if (look === 'a') stamp(g, HAT_FALLEN, settled ? 2 : 4, settled ? floor - 13 : floor - 18, pal);

  // ---- the legs, knees up --------------------------------------------------
  limb(g, { x: 22, y: floor - 3 }, { x: 24, y: floor - 8 }, { x: 25, y: floor - 3 }, SHIN_W, farLeg);
  boot(g, 24, floor, pal);
  const knee = settled ? { x: 27, y: floor - 10 } : { x: 28, y: floor - 11 };
  limb(g, { x: 23, y: floor - 5 }, knee, { x: 28, y: floor - 3 }, SHIN_W, nearLeg);
  boot(g, 27, floor, pal);

  // ---- the body, chest up --------------------------------------------------
  const shirt = [pal.T!, pal.T!, pal.t!, pal.t!, pal.t!, pal.u!, pal.U!];
  const hips = [pal.P!, pal.P!, pal.p!, pal.p!, pal.p!, pal.v!, pal.V!];
  shirt.forEach((c, k) => pixelRect(g, 11, top + k, 10, 1, c));
  hips.forEach((c, k) => pixelRect(g, 22, top + k, 2, 1, c));
  if (look === 'a') {
    setPixel(g, 14, top + 3, pal['%']!);
    setPixel(g, 18, top + 4, pal['%']!);
    pixelRect(g, 20, top, 2, 7, pal.l!);
    pixelRect(g, 20, top, 2, 1, pal.L!);
    pixelRect(g, 20, top + 2, 2, 2, pal.g!);
    // The satchel strap, from the shoulder across the chest to the hip.
    for (let k = 0; k < 7; k++) {
      const x = 12 + Math.round(k * 1.2);
      pixelRect(g, x, top + k, 2, 1, pal['*']!);
      setPixel(g, x + 2, top + k, pal['#']!);
    }
  } else {
    // The bib on the chest, then the tie at the waist.
    pixelRect(g, 14, top, 6, 1, pal.L!);
    pixelRect(g, 14, top + 1, 6, 1, pal.l!);
    pixelRect(g, 20, top, 2, 7, pal['*']!);
    pixelRect(g, 21, top, 1, 7, pal['#']!);
    // The skirt, thrown up over the near thigh to the knee.
    for (let y = knee.y + 2; y <= floor - 1; y++) {
      const to = Math.max(23, Math.round(23 + ((floor - 5 - y) * (knee.x - 23)) / (floor - 5 - knee.y)));
      pixelRect(g, 22, y, to - 21, 1, pal.l!);
      setPixel(g, to, y, pal.m!);
      setPixel(g, 22, y, pal.L!);
    }
  }

  // ---- the head ------------------------------------------------------------
  const head = look === 'a' ? LYING_HEAD_A : LYING_HEAD_B;
  stamp(g, head, 0, floor - head.length, pal);

  // ---- the throwing arm: flung up on the impact, fallen across him once still
  const near = nearArm(look, pal);
  const shoulder = { x: 13, y: top + 1 };
  const elbow = settled ? { x: 16, y: top - 2 } : { x: 14, y: top - 6 };
  const hand = settled ? { x: 20, y: top - 1 } : { x: 16, y: top - 10 };
  paintArm(g, shoulder, elbow, hand, near, look === 'a' ? pal.s! : pal.l!, 3);
}

// ── The builder ──────────────────────────────────────────────────────────────

/** What a pose draws: a standing figure, or the body on the ground. */
type Drawing =
  | { readonly kind: 'standing'; readonly figure: Figure }
  | { readonly kind: 'lying'; readonly settled: 'settling' | 'still' };

function drawingOf(pose: Pose): Drawing {
  switch (pose.kind) {
    case 'walk': return { kind: 'standing', figure: walkFigure(pose.frame) };
    case 'idle': return { kind: 'standing', figure: idleFigure(pose.frame) };
    case 'attack': return { kind: 'standing', figure: attackFigure(pose.frame) };
    case 'hit': return { kind: 'standing', figure: HIT_FIGURE };
    case 'death': return deathDrawing(pose.frame);
  }
}

function deathDrawing(f: DeathFrame): Drawing {
  switch (f) {
    case 0: return { kind: 'standing', figure: BUCKLE_FIGURE };
    case 1: return { kind: 'standing', figure: KNEEL_FIGURE };
    case 2: return { kind: 'lying', settled: 'settling' };
    case 3: return { kind: 'lying', settled: 'still' };
  }
}

function buildSapper(pose: Pose, trim: string, look: Look): PixelGrid {
  const pal = withTrim(PALETTES[look], trim);
  const g = makePixelGrid(SAPPER_SPRITE.w, SAPPER_SPRITE.h);
  const d = drawingOf(pose);
  if (d.kind === 'lying') paintLying(g, look, pal, d.settled === 'still');
  else {
    paintFigure(g, d.figure, look, pal);
    if (pose.kind === 'death' && pose.frame === 1) paintDroppedCharge(g, 26, GROUND, pal);
  }
  return selectiveOutline(g, '#0A0C08');
}

// ── The rig: what the live charge painter needs ───────────────────────────────

/** A point in pixels from the body's origin, facing +x. */
export interface Pt { readonly x: number; readonly y: number }

/**
 * Where the charge is in a pose.
 *
 * - `aimed`: the upper arm hangs from `shoulder` to `elbow`, and the forearm
 *   is live, out from the elbow along the aim with the charge in its fist.
 *   Held from the elbow, not the shoulder, so a charge aimed upward rises in
 *   front of the chest rather than across the face.
 * - `cocked`: the arm is baked into the pose and the charge sits in the hand
 *   at `hand`, wherever the aim is.
 * - `empty`: the charge has left (the release and the follow-through) or been
 *   dropped (a death).
 */
export type ChargeHold =
  | { readonly kind: 'aimed'; readonly shoulder: Pt; readonly elbow: Pt }
  | { readonly kind: 'cocked'; readonly hand: Pt }
  | { readonly kind: 'empty' };

/** What the live charge painter needs from the body in a pose. */
export interface SapperRig {
  readonly hold: ChargeHold;
  /** The sleeve and forearm tones of the throwing arm, so a live arm matches the baked one. */
  readonly sleeve: Ramp;
  readonly fore: Ramp;
}

function sapperRig(pose: Pose, look: Look): SapperRig {
  const tones = nearArm(look, PALETTES[look]);
  const base = { sleeve: tones.sleeve, fore: tones.fore };
  const d = drawingOf(pose);
  if (d.kind === 'lying') return { ...base, hold: { kind: 'empty' } };
  const f = d.figure;
  const u = upper(f);
  const o = (c: Cell): Pt => ({ x: c.x - SAPPER_SPRITE.w / 2, y: c.y - SAPPER_ORIGIN_ROW });
  const ts = { x: THROW_SHOULDER.x + u.x, y: THROW_SHOULDER.y + u.y };
  if (f.arm.kind === 'live') {
    return { ...base, hold: { kind: 'aimed', shoulder: o(ts), elbow: o({ x: ts.x + HELD_ELBOW.x, y: ts.y + HELD_ELBOW.y }) } };
  }
  if (f.arm.grip !== 'charge') return { ...base, hold: { kind: 'empty' } };
  // The charge sits just over the fist, which is three cells across from the hand point.
  return { ...base, hold: { kind: 'cocked', hand: o({ x: ts.x + f.arm.hand.x + 1, y: ts.y + f.arm.hand.y - 2 }) } };
}

/** The sapper, as a posed hero. */
/**
 * TEMPORARY, until the heroes branch merges: `HeroArt` no longer carries a
 * look, so this hero binds the page's look and stays open to a test that names one.
 */
const sapperGrids = Object.fromEntries(LOOKS.map((l) => [l, memoGrids((pose: Pose, trim: string) => buildSapper(pose, trim, l))])) as Record<Look, (pose: Pose, trim: string) => PixelGrid>;

export const SAPPER_ART: HeroArt<SapperRig> & { grid(pose: Pose, trim: string, look?: Look): PixelGrid; rig(pose: Pose, look?: Look): SapperRig } = {
  name: 'sapper',
  sprite: SAPPER_SPRITE,
  originRow: SAPPER_ORIGIN_ROW,
  grid: (pose: Pose, trim: string, look: Look = lookFor('sapper')) => sapperGrids[look](pose, trim),
  rig: (pose: Pose, look: Look = lookFor('sapper')) => sapperRig(pose, look),
};

// ── The throw, as an attack a runtime can hand to selectPose ──────────────────

/** Seconds the release frame is shown before the follow-through. */
export const THROW_STRIKE_SECS = 0.06;

/**
 * The attack stage for a throw `secsAgo` seconds old.
 *
 * A charge leaves the hand on the press: nothing in either runtime holds it
 * back for a wind-up. So a throw shows its release first, the arm out long,
 * then its follow-through for the contract's release window. The cocked and
 * overhead frames are drawn and the character-select routine plays them, but
 * play would show them after the charge had already gone.
 */
export function throwAttack(secsAgo: number): Attack {
  if (secsAgo < THROW_STRIKE_SECS) return windup(1);
  return release(secsAgo - THROW_STRIKE_SECS);
}
