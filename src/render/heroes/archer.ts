/**
 * The archer, in profile facing +x, in every pose and in two looks.
 *
 * 32x44 cells, 1.4x the 24x32 he shipped at. The feet stand on the same ground
 * point as before: row 42 is eight rows under the origin row, as row 30 was
 * under row 22. The hitbox is unchanged, so the sprite overhangs it, as the
 * knight's always has.
 *
 * The two looks differ in design, not only in colour:
 *
 * - **A, the hooded ranger.** A deep green hood and a cloak to the knee, a moss
 *   tunic, a quiver on the back with red fletching over the shoulder. The team
 *   trim is the quiver strap across the chest.
 * - **B, the feathered cap.** A red cap with a long feather, auburn hair and a
 *   short beard, a leather jerkin over a linen shirt, green hose and tall boots,
 *   the quiver at the hip. The team trim is the feather and the belt.
 *
 * The bow and the bow arm are not baked: they turn to the aim, bend through a
 * held draw and snap on release. `src/render/archer-bow.ts` paints them from
 * the attachment points `ARCHER_ART.rig` gives for each pose.
 *
 * The legs are painted here, from the hip and ankle each pose gives. The
 * closed frame keeps at least `MIN_LEG_GAP` (`./stride.ts`) columns of
 * daylight between them, so `pixelOutline` never welds them; the test checks
 * every walk and idle frame against it.
 */

import { makePixelGrid, setPixel, pixelRect, selectiveOutline, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import { memoGrids, type HeroArt } from './hero-art';
import { LOOKS, lookFor, type Look } from './looks';

export const ARCHER_SPRITE = { w: 32, h: 44 } as const;

/** The grid row on the body's origin. The soles stand on row 42, eight below it. */
export const ARCHER_ORIGIN_ROW = 34;

/** The row the soles stand on. */
const GROUND = 42;

// ── Palettes ───────────────────────────────────────────────────────────────
//
// One letter per tone, four tones a material, lit from the upper left the way
// the forest tiles are. The two looks share the letters, so every part below
// is drawn once and coloured twice. `*` and `#` are the team trim and its
// shade; they are filled in per call from the trim the caller hands over.

type Palette = Readonly<Record<string, string>>;

const SKIN = { S: '#F0C89A', s: '#D69E6E', k: '#A8704A', K: '#6E4430', e: '#20140E', w: '#EEE6D4' };
const ARROWS = { a: '#D8BC88', A: '#9A7A4A', F: '#D23A2A', f: '#8E1E16', E: '#EDE2C2', z: '#B8C2CE' };
const LEATHER = { L: '#9A6A3A', l: '#76502A', m: '#56381C', M: '#34200E', g: '#D8B44A', G: '#F4DC84' };

const PALETTES: Record<Look, Palette> = {
  a: {
    ...SKIN, ...ARROWS, ...LEATHER,
    // Hood and cloak: a deep forest green, kept duller than either team trim.
    H: '#5E8C3E', h: '#3E6A2C', j: '#2A4C20', J: '#183016',
    // Tunic: moss, a step warmer than the cloak so the two never share a value.
    T: '#9AA04A', t: '#76802E', u: '#56601E', U: '#363E12',
    // Trousers and boots.
    P: '#8A6A48', p: '#664C32', o: '#4A3622', O: '#2E2014',
    B: '#6A4A30', b: '#4A321E', n: '#2E1E10', N: '#1A1008',
    // Quiver.
    Q: '#A87444', q: '#7E5230', y: '#5A3820', Y: '#3A2412',
    r: '#5A3A22', R: '#7A5432',
  },
  b: {
    ...SKIN, ...ARROWS, ...LEATHER,
    // Cap: a madder red.
    H: '#DC5A40', h: '#B23C2A', j: '#842618', J: '#561610',
    // Jerkin: tanned leather over a linen shirt.
    T: '#B08050', t: '#8A5E36', u: '#664224', U: '#422A14',
    i: '#F2E8CC', I: '#CEC2A0', x: '#A0947A',
    // Hose: a slate blue, which the forest floor does not swallow, and tall
    // boots in a lighter leather than the jerkin.
    P: '#7486A0', p: '#55667E', o: '#3C4A60', O: '#263042',
    B: '#B88A52', b: '#8E6436', n: '#62421E', N: '#3E280E',
    Q: '#A87444', q: '#7E5230', y: '#5A3820', Y: '#3A2412',
    // Hair and beard: auburn.
    r: '#9A4A22', R: '#C2662E', d: '#6A2E14',
  },
};

/** The trim and a shade of it, so a strap or a feather can turn a fold. */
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

/** Stamps letter rows into the grid. `.` is transparent; any other letter must be in the palette. */
function stamp(g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette): void {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch === '.') continue;
      const c = pal[ch];
      if (!c) throw new Error(`archer palette has no colour for '${ch}'`);
      setPixel(g, x + dx, y + dy, c);
    }
  });
}

// ── Heads ────────────────────────────────────────────────────────────────────
//
// Facing +x. Look A's hood is 15 columns by 14 rows, look B's cap 15 by 13.
// The face is the right-hand strip under the brim: one eye, a nose off the
// front edge, a mouth, and the skin given more rows than the brim's shadow so
// it reads as a face and not as an empty hood.

const HEAD_A = [
  '....hhhhh.....',
  '..hhHHHHHh....',
  '.hHHHHHHHHh...',
  'hHHHHhhhhhHh..',
  'hHHhhhhhhhhHh.',
  'hHhhhhhhhjjjHj',
  'hhhhhhhhjHkkkk',
  'hhhhhhhjHkswek',
  'jhhhhhhjHksssSs',
  'jhhhhhhjHksssk.',
  'jjhhhhhjHkkKs..',
  '.jjhhhhjjHkss..',
  '..jjjhhjjjjj...',
  '...jjjjjjJ.....',
];

/** Look B: a peaked cap with its back brim turned up, auburn hair over the ear, a short beard. */
const HEAD_B = [
  '......hhhhH....',
  '...hhhHHHHHHh..',
  '..hHHHHHHhhhhhh',
  'JhhhhhhhhhjjJ..',
  '.Jjjjjjjjjj....',
  '.rrRrrkkkkk....',
  '.rRrrskswes....',
  'rrRrrsssssSs...',
  'rrrrkssssss....',
  '.rrrrddsKs.....',
  '..rrdddddd.....',
  '...ddddddd.....',
  '.....ddd.......',
];

/** The feather on look B's cap, curling back off the band. Trim, so it reads as the side. */
const FEATHER = [
  '***.....',
  '#****...',
  '.##***..',
  '...##*..',
  '.....#*.',
  '......#*',
];

/** Each look's head, and where its eye is within it. */
const HEADS: Record<Look, { readonly rows: readonly string[]; readonly eye: Cell }> = {
  a: { rows: HEAD_A, eye: { x: 10, y: 7 } },
  b: { rows: HEAD_B, eye: { x: 8, y: 6 } },
};

/** The eye shut, for a blink and for a death. Overwrites the eye cells. */
const EYE_SHUT = ['kk'];
/** The eye squeezed against a blow: shut hard, the lid a dark line. */
const EYE_WINCE = ['KK'];

// ── Torsos ───────────────────────────────────────────────────────────────────
//
// 11 columns by 14 rows, 12 at look A's hem, the back on the left and the
// chest on the right. The lit tones run down the back, which is the side the
// light is on.

const TORSO_A = [
  '...ttttt...',
  '..Tttttttu.',
  '.TTttttttuu',
  '.TTttttttuu',
  '.Tttttttuuu',
  '.Tttttttuuu',
  '.uttttttuuu',
  '.uuttttuuu.',
  '.LllllllllM',
  '.lmlgGllllm',
  '.uuttttttuu',
  'uuuttttttuuu',
  'Uuuuttttuuuu',
  'UUuuuuuuuuUU',
];

const TORSO_B = [
  '...iiiii...',
  '..iITTttu..',
  '.iITTtttuu.',
  '.iTTtttttuI',
  '.iTTttttuuI',
  '.ITttttttuI',
  '.ITtttttuuI',
  '.IttttttuuI',
  '.LllllllllM',
  '.lmllllgGlm',
  '.TtuutttuuU',
  'TttuTttuTuU',
  'TtuuTtuuTuU',
  'UUUUUUUUUUU',
];

// ── Quivers ──────────────────────────────────────────────────────────────────

/**
 * A quiver from its mouth to its base, four cells across, with three arrows
 * standing out of the mouth along the same line.
 *
 * The fletchings alternate red and cream so the bundle reads as three shafts
 * rather than one block, and each vane is two cells wide so it survives the
 * canvas scaling down.
 */
function paintQuiver(g: PixelGrid, mouth: Cell, base: Cell, pal: Palette): void {
  const dx = base.x - mouth.x, dy = base.y - mouth.y;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  const at = (k: number): Cell => ({ x: Math.round(mouth.x + (dx * k) / n), y: Math.round(mouth.y + (dy * k) / n) });
  // Arrows first, so the quiver's mouth closes over their shafts: three
  // shafts a column apart, each fletched two cells wide, their tops staggered
  // so each reads on its own.
  const shafts: readonly (readonly [number, number, string, string])[] = [
    [-2, 6, 'F', 'f'], [0, 7, 'E', 'A'], [2, 5, 'F', 'f'],
  ];
  for (const [side, len, fl, dark] of shafts) {
    for (let k = 1; k <= len; k++) {
      const c = at(-k);
      const x = c.x + side + 1;
      if (k <= 2) setPixel(g, x, c.y, pal.a!);
      else if (k < len) {
        setPixel(g, x, c.y, pal[fl]!);
        setPixel(g, x - 1, c.y, pal[dark]!);
      } else setPixel(g, x, c.y, pal[dark]!);
    }
  }
  for (let k = 0; k <= n; k++) {
    const c = at(k);
    pixelRect(g, c.x - 1, c.y, 4, 1, pal.q!);
    setPixel(g, c.x - 1, c.y, pal.Q!);
    setPixel(g, c.x + 1, c.y, pal.y!);
    setPixel(g, c.x + 2, c.y, pal.Y!);
  }
  // The rim at the mouth and two leather bands down the tube.
  pixelRect(g, at(0).x - 1, at(0).y, 4, 1, pal.L!);
  pixelRect(g, at(0).x - 1, at(0).y + 1, 4, 1, pal.l!);
  for (const t of [0.35, 0.75]) {
    const c = at(Math.round(n * t));
    pixelRect(g, c.x - 1, c.y, 4, 1, pal.l!);
    setPixel(g, c.x - 1, c.y, pal.L!);
    setPixel(g, c.x + 2, c.y, pal.m!);
  }
  const end = at(n);
  pixelRect(g, end.x - 1, end.y, 4, 1, pal.Y!);
}

// ── Limbs ────────────────────────────────────────────────────────────────────

/** A point in grid cells. */
interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb: the lit edge, the body, the shaded edge. */
interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/**
 * A limb from `from` to `to` bending through `mid`, `w` cells thick.
 *
 * Lit down its left edge and shaded down its right, the way the light falls;
 * a run flatter than 45 degrees is lit on its top edge and shaded on its
 * bottom. Steps along the long axis and lays the brush across it, so a limb
 * never comes out thinner than `w` however it is angled. The rule is
 * `segment`'s in ../guards/paint.ts. Exported for its test.
 */
export function limb(g: PixelGrid, from: Cell, mid: Cell, to: Cell, w: number, r: Ramp): void {
  const seg = (a: Cell, b: Cell): void => {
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
  };
  seg(from, mid);
  seg(mid, to);
}

/** A boot, heel at `x`, sole on row `sole`, toe toward +x. `shaft` is how many rows it climbs the leg. */
function boot(g: PixelGrid, x: number, sole: number, shaft: number, pal: Palette): void {
  for (let y = sole - shaft; y < sole - 1; y++) {
    pixelRect(g, x, y, 3, 1, pal.b!);
    setPixel(g, x, y, pal.B!);
    setPixel(g, x + 2, y, pal.n!);
  }
  // Cuff at the top of a tall boot, the lit fold of the leather.
  if (shaft > 3) pixelRect(g, x, sole - shaft, 3, 1, pal.B!);
  pixelRect(g, x, sole - 1, 5, 1, pal.b!);
  setPixel(g, x, sole - 1, pal.B!);
  setPixel(g, x + 4, sole - 1, pal.n!);
  pixelRect(g, x, sole, 5, 1, pal.N!);
}

// ── The figure: where everything is in a pose ─────────────────────────────────

/** One leg: the hip it hangs from, where the ankle is, and how far the knee bends forward. */
interface Leg { readonly hip: Cell; readonly ankle: Cell; readonly knee: number }

/** Everything that moves between poses, as numbers. The painters below read only this. */
interface Figure {
  /** Rows the whole upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the head and shoulders sit forward of the hips; negative leans back. */
  readonly lean: number;
  readonly back: Leg;
  readonly front: Leg;
  /** Where the trailing hand hangs, from the rear shoulder. */
  readonly hand: Cell;
  /** The rear elbow, from the rear shoulder. */
  readonly elbow: Cell;
  /** Columns the cloak's hem trails behind its rest line. */
  readonly sway: number;
  /** Rows the quiver sits below its rest, lagging the body. */
  readonly quiver: number;
  /** Rows the chest rises on a breath. */
  readonly breath: number;
  readonly eye: 'open' | 'shut' | 'wince';
  /** Columns the head sits back of the shoulders, for a recoil. */
  readonly headBack: number;
}

/** Hip row, standing. */
const HIP_Y = 28;
/** Where the hips sit, standing, as the two legs' tops. */
const HIP_BACK = 14;
const HIP_FRONT = 18;
/** Where the feet stand at rest in the walk, and how far each throws. */
const STANCE_BACK = 10;
const STANCE_FRONT = 22;
const THROW = 2;
/** A cloth shin is three cells at this size, and a boot is five. */
const SHIN_W = 3;
const BOOT_W = 5;

/** The ankle row on the ground. */
const ANKLE_Y = GROUND - 2;

/**
 * The walk, frame by frame: how far the feet have swung, which one is in the
 * air and how high, and the body's drop. Contact at 0 and 3, where the body is
 * lowest; the moving foot lifts as it comes through.
 */
const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 2, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 2, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  const backX = STANCE_BACK - swing, frontX = STANCE_FRONT + swing;
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  return {
    drop, lean: 0, breath: 0, eye: 'open', headBack: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y + drop }, ankle: { x: backX, y: ANKLE_Y - liftB }, knee: liftB },
    front: { hip: { x: HIP_FRONT, y: HIP_Y + drop }, ankle: { x: frontX, y: ANKLE_Y - liftF }, knee: liftF },
    // The trailing arm swings against the trailing leg.
    hand: { x: swing * 2, y: 10 },
    elbow: { x: swing, y: 5 },
    sway: -Math.round(WALK_SWING[(f + 5) % 6]! * 2),
    quiver: WALK_DROP[(f + 5) % 6]!,
  };
}

/** Feet in the idle stance: closer than the walk's rest, with three columns of daylight. */
const IDLE_BACK = 12;
const IDLE_FRONT = 20;

function idleFigure(f: IdleFrame): Figure {
  // In, held, out, rest. The shoulders rise a row on the in-breath; the cloak
  // stirs a column as they settle; the eye shuts on the last frame.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    drop: 0, lean: 0, breath, eye: f === 3 ? 'shut' : 'open', headBack: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: IDLE_BACK, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: IDLE_FRONT, y: ANKLE_Y }, knee: 0 },
    hand: { x: 1, y: 10 }, elbow: { x: 0, y: 5 },
    sway: f === 2 ? 1 : 0, quiver: 0,
  };
}

/**
 * The attack, as the body: planted wide, leaning back into the draw.
 *
 * 0 reaches back to the string, 1 draws, 2 holds the anchor with the chest
 * open, 3 is the release, the string hand thrown back past the ear.
 */
function attackFigure(f: AttackFrame): Figure {
  const lean = [0, -1, -1, 0][f]!;
  const hands: readonly Cell[] = [{ x: 3, y: 2 }, { x: -2, y: 1 }, { x: -4, y: 1 }, { x: -6, y: -2 }];
  const elbows: readonly Cell[] = [{ x: 2, y: 3 }, { x: -3, y: 2 }, { x: -5, y: 1 }, { x: -5, y: 0 }];
  return {
    drop: f === 2 ? 1 : 0, lean, breath: f === 2 ? 1 : 0, eye: 'open', headBack: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 9, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 22, y: ANKLE_Y }, knee: 1 },
    hand: hands[f]!, elbow: elbows[f]!,
    sway: f === 3 ? 2 : 0, quiver: 0,
  };
}

/** The recoil: head snapped back, shoulders behind the hips, the front foot off the ground. */
const HIT_FIGURE: Figure = {
  drop: 0, lean: -2, breath: 0, eye: 'wince', headBack: 1,
  back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 11, y: ANKLE_Y }, knee: 0 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 22, y: ANKLE_Y - 2 }, knee: 2 },
  hand: { x: -4, y: 5 }, elbow: { x: -2, y: 3 },
  sway: 3, quiver: -1,
};

/** The first death frame: the knees go, the body sags, the eyes shut. */
const BUCKLE_FIGURE: Figure = {
  drop: 4, lean: -1, breath: 0, eye: 'shut', headBack: 1,
  back: { hip: { x: HIP_BACK, y: HIP_Y + 4 }, ankle: { x: 11, y: ANKLE_Y }, knee: 3 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 4 }, ankle: { x: 21, y: ANKLE_Y }, knee: 4 },
  hand: { x: -1, y: 9 }, elbow: { x: -1, y: 5 },
  sway: 2, quiver: 1,
};

/** Kneeling and toppling back: the second death frame. */
const KNEEL_FIGURE: Figure = {
  drop: 9, lean: -3, breath: 0, eye: 'shut', headBack: 1,
  back: { hip: { x: HIP_BACK, y: HIP_Y + 9 }, ankle: { x: 9, y: ANKLE_Y }, knee: 5 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 9 }, ankle: { x: 22, y: ANKLE_Y }, knee: 6 },
  hand: { x: -5, y: 6 }, elbow: { x: -3, y: 3 },
  sway: 4, quiver: 0,
};

// ── Painting a figure ───────────────────────────────────────────────────────

/** The rear shoulder, standing, before lean and drop. */
const SHOULDER: Cell = { x: 13, y: 17 };
/** The front shoulder, where the live bow arm starts, standing. */
const BOW_SHOULDER: Cell = { x: 18, y: 17 };
/** Where the head stamp's top-left sits, standing. */
const HEAD_AT: Cell = { x: 11, y: 3 };
/** Where the torso stamp's top-left sits, standing. */
const TORSO_AT: Cell = { x: 10, y: 15 };

/** The upper body's offset in a figure: its drop and its lean. */
const upper = (f: Figure): Cell => ({ x: f.lean, y: f.drop - f.breath });

/**
 * The near arm's sleeve: the baked shoulder and the live bow arm the rig
 * hands to archer-bow.ts. One ramp for both, so the arm leaves the shoulder
 * without a seam between two tones.
 */
function nearSleeve(look: Look, pal: Palette): Ramp {
  return look === 'a'
    ? { lit: pal.t!, body: pal.u!, dark: pal.U! }
    : { lit: pal.i!, body: pal.I!, dark: pal.x! };
}

function paintFigure(g: PixelGrid, f: Figure, look: Look, pal: Palette): void {
  const u = upper(f);
  const legLit: Ramp = { lit: pal.P!, body: pal.p!, dark: pal.o! };
  const farLeg: Ramp = { lit: pal.p!, body: pal.o!, dark: pal.O! };
  const sleeve: Ramp = look === 'a'
    ? { lit: pal.t!, body: pal.u!, dark: pal.U! }
    : { lit: pal.I!, body: pal.x!, dark: pal.U! };

  // ---- behind the body ----------------------------------------------------
  if (look === 'a') paintCloak(g, f, pal);
  if (look === 'a') {
    paintQuiver(g, { x: 6 + u.x, y: 11 + u.y + f.quiver }, { x: 11 + u.x, y: 26 + u.y + f.quiver }, pal);
  }

  // The trailing arm, in the far value, so it never merges with the torso.
  const sh = { x: SHOULDER.x + u.x, y: SHOULDER.y + u.y };
  const el = { x: sh.x + f.elbow.x, y: sh.y + f.elbow.y };
  const hd = { x: sh.x + f.hand.x, y: sh.y + f.hand.y };
  limb(g, sh, el, hd, 3, sleeve);
  pixelRect(g, hd.x - 1, hd.y, 2, 2, pal.k!);

  // Trailing leg first, so the torso and the leading leg overlap it.
  paintLeg(g, f.back, farLeg, look, pal);

  // ---- body ---------------------------------------------------------------
  stamp(g, look === 'a' ? TORSO_A : TORSO_B, TORSO_AT.x + u.x, TORSO_AT.y + u.y, pal);
  if (look === 'b') {
    paintQuiver(g, { x: 7 + u.x, y: 22 + u.y + f.quiver }, { x: 11 + u.x - f.sway, y: 33 + u.y + f.quiver }, pal);
  }
  paintLeg(g, f.front, legLit, look, pal);

  // ---- head ---------------------------------------------------------------
  const hx = HEAD_AT.x + u.x - f.headBack, hy = HEAD_AT.y + u.y;
  const head = HEADS[look];
  stamp(g, head.rows, hx, hy, pal);
  if (look === 'b') stamp(g, FEATHER, hx - 7 - Math.max(0, f.sway - 1), hy - 2 + f.quiver, pal);
  if (f.eye !== 'open') stamp(g, f.eye === 'shut' ? EYE_SHUT : EYE_WINCE, hx + head.eye.x, hy + head.eye.y, pal);

  // ---- the team mark, last, over the chest ---------------------------------
  paintTrim(g, u, look, pal);

  // Look A's cloak is pinned at the throat.
  if (look === 'a') {
    setPixel(g, 19 + u.x - f.headBack, 15 + u.y, pal.g!);
    setPixel(g, 20 + u.x - f.headBack, 15 + u.y, pal.G!);
  }

  // The near shoulder, which the live bow arm leaves from.
  const near = nearSleeve(look, pal);
  pixelRect(g, BOW_SHOULDER.x + u.x - 1, BOW_SHOULDER.y + u.y - 1, 3, 3, near.body);
  setPixel(g, BOW_SHOULDER.x + u.x - 1, BOW_SHOULDER.y + u.y - 1, near.lit);
}

function paintLeg(g: PixelGrid, leg: Leg, ramp: Ramp, look: Look, pal: Palette): void {
  const knee = {
    x: Math.round((leg.hip.x + leg.ankle.x) / 2) + leg.knee,
    y: Math.round((leg.hip.y + leg.ankle.y) / 2),
  };
  limb(g, leg.hip, knee, { x: leg.ankle.x, y: leg.ankle.y - 1 }, SHIN_W, ramp);
  boot(g, leg.ankle.x - 1, leg.ankle.y + 2, look === 'b' ? 7 : 3, pal);
}

/**
 * Look A's cloak: hung off the shoulders, widening to a hem at the knee, the
 * hem trailing the step. Painted first, so everything else stands in front.
 */
function paintCloak(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  const top = 14 + u.y, hem = 33 + Math.min(f.drop, 4);
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / (hem - top);
    const back = Math.round(9 - 5 * t - f.sway * t) + u.x;
    const front = 15 + u.x;
    pixelRect(g, back, y, front - back, 1, pal.h!);
    // The edge toward the light, and the inside of the cloak in shadow where
    // it falls behind the legs.
    setPixel(g, back, y, pal.H!);
    if (t < 0.5) setPixel(g, back + 1, y, pal.H!);
    pixelRect(g, front - 3, y, 3, 1, pal.j!);
    // Two folds, carried by the sway so they travel with the cloth.
    if (t > 0.25) {
      setPixel(g, Math.round(back + (front - back) * 0.35), y, pal.j!);
      setPixel(g, Math.round(back + (front - back) * 0.62), y, t > 0.6 ? pal.J! : pal.j!);
    }
  }
  const hemBack = Math.round(9 - 5 - f.sway) + u.x;
  pixelRect(g, hemBack, hem, 15 + u.x - hemBack, 1, pal.J!);
  setPixel(g, hemBack, hem, pal.j!);
}

/** The team mark: A's quiver strap across the chest; B's belt band. */
function paintTrim(g: PixelGrid, u: Cell, look: Look, pal: Palette): void {
  if (look === 'a') {
    // The quiver's strap, from the near shoulder down across the chest to the
    // back of the hip, two cells wide so it never thins to a hairline.
    for (let i = 0; i <= 9; i++) {
      const x = 19 - Math.round(i * 0.8) + u.x, y = 16 + i + u.y;
      setPixel(g, x, y, pal['*']!);
      setPixel(g, x + 1, y, pal['#']!);
    }
    return;
  }
  // A sash over the belt, knotted at the back with its two tails hanging.
  pixelRect(g, 11 + u.x, 23 + u.y, 11, 1, pal['*']!);
  pixelRect(g, 11 + u.x, 24 + u.y, 11, 1, pal['#']!);
}

// ── Lying down ───────────────────────────────────────────────────────────────

/**
 * The last two death frames: the standing body turned onto its back, legs
 * drawn bent so the whole of him fits the 32 columns. The third frame lies a
 * row off the ground, still settling; the fourth lies on it, the bow beside him.
 */
function paintLying(g: PixelGrid, look: Look, pal: Palette, settled: boolean): void {
  const lift = settled ? 0 : 1;
  const floor = GROUND - lift;
  const nearLeg: Ramp = { lit: pal.P!, body: pal.p!, dark: pal.o! };
  const farLeg: Ramp = { lit: pal.p!, body: pal.o!, dark: pal.O! };

  // Look A's cloak, spread on the ground under him.
  if (look === 'a') {
    pixelRect(g, 3, floor - 1, 24, 2, pal.h!);
    pixelRect(g, 3, floor, 24, 1, pal.j!);
    setPixel(g, 2, floor, pal.J!);
  }

  // The far leg out straight along the ground, the near one bent at the knee.
  limb(g, { x: 23, y: floor - 3 }, { x: 26, y: floor - 3 }, { x: 28, y: floor - 3 }, SHIN_W, farLeg);
  pixelRect(g, 28, floor - 5, 3, 5, pal.b!);
  pixelRect(g, 30, floor - 5, 1, 5, pal.N!);
  setPixel(g, 28, floor - 5, pal.B!);
  const knee = settled ? { x: 26, y: floor - 8 } : { x: 27, y: floor - 10 };
  limb(g, { x: 22, y: floor - 4 }, knee, { x: 27, y: floor - 3 }, SHIN_W, nearLeg);
  boot(g, 26, floor, look === 'b' ? 5 : 3, pal);

  // The upper body, built standing in a scratch grid, then turned a quarter
  // left: the head goes to the left and the chest faces up.
  const up = makePixelGrid(ARCHER_SPRITE.w, ARCHER_SPRITE.h);
  stamp(up, look === 'a' ? TORSO_A : TORSO_B, TORSO_AT.x, TORSO_AT.y, pal);
  const head = HEADS[look];
  stamp(up, head.rows, HEAD_AT.x, HEAD_AT.y, pal);
  stamp(up, EYE_SHUT, HEAD_AT.x + head.eye.x, HEAD_AT.y + head.eye.y, pal);
  if (look === 'b') stamp(up, FEATHER, HEAD_AT.x - 7, HEAD_AT.y - 2, pal);
  paintTrim(up, { x: 0, y: 0 }, look, pal);
  for (let y = 4; y <= HIP_Y; y++) {
    for (let x = 0; x < ARCHER_SPRITE.w; x++) {
      const c = up[y]?.[x];
      if (c) setPixel(g, y - 4, floor - 1 - (x - 11), c);
    }
  }

  // The bow arm flung up on the impact, fallen across him once he lies still.
  const sleeve: Ramp = look === 'a'
    ? { lit: pal.t!, body: pal.u!, dark: pal.U! }
    : { lit: pal.I!, body: pal.x!, dark: pal.U! };
  const shoulder = { x: 13, y: floor - 8 };
  const hand = settled ? { x: 19, y: floor - 5 } : { x: 16, y: floor - 17 };
  const elbow = settled ? { x: 17, y: floor - 9 } : { x: 15, y: floor - 13 };
  limb(g, shoulder, elbow, hand, 3, sleeve);
  pixelRect(g, hand.x - 1, hand.y - 1, 3, 3, pal.s!);
  if (settled) paintDroppedBow(g, floor);
}

/** The bow, dropped across his legs once he has stopped moving. */
function paintDroppedBow(g: PixelGrid, floor: number): void {
  const stave = '#7A5322', lit = '#B88A48', string = '#CFC3A4';
  for (let i = 0; i <= 14; i++) {
    const x = 17 + i, y = floor - 14 + i;
    const bow = Math.round(Math.sin((i / 14) * Math.PI) * 2);
    setPixel(g, x + bow, y - bow, stave);
    setPixel(g, x + bow + 1, y - bow, lit);
    setPixel(g, x, y, string);
  }
}

// ── The builder ──────────────────────────────────────────────────────────────

function figureOf(pose: Pose): Figure | 'lying' | 'settled' {
  switch (pose.kind) {
    case 'walk': return walkFigure(pose.frame);
    case 'idle': return idleFigure(pose.frame);
    case 'attack': return attackFigure(pose.frame);
    case 'hit': return HIT_FIGURE;
    case 'death': return deathFigure(pose.frame);
  }
}

function deathFigure(f: DeathFrame): Figure | 'lying' | 'settled' {
  switch (f) {
    case 0: return BUCKLE_FIGURE;
    case 1: return KNEEL_FIGURE;
    case 2: return 'lying';
    case 3: return 'settled';
  }
}

function buildArcher(pose: Pose, trim: string, look: Look): PixelGrid {
  const pal = withTrim(PALETTES[look], trim);
  const g = makePixelGrid(ARCHER_SPRITE.w, ARCHER_SPRITE.h);
  const fig = figureOf(pose);
  if (fig === 'lying' || fig === 'settled') paintLying(g, look, pal, fig === 'settled');
  else paintFigure(g, fig, look, pal);
  return selectiveOutline(g, '#0A0C08');
}

/** What the live bow needs from the body in a pose, in pixels from the origin, facing +x. */
export interface ArcherRig {
  /** Where the bow arm leaves the body. `null` when the bow is down (a death). */
  readonly bowShoulder: { readonly x: number; readonly y: number } | null;
  /**
   * The local angle the bow hangs at in place of the aim, or `null` to follow
   * the aim. A falling archer's bow droops; it does not keep tracking a target.
   */
  readonly bowAim: number | null;
  /** The drawing elbow, which the string hand's forearm runs from. */
  readonly drawElbow: { readonly x: number; readonly y: number };
  /** The sleeve and skin tones of the arms, so a live arm matches the baked one. */
  readonly sleeve: { readonly lit: string; readonly body: string; readonly dark: string };
  readonly skin: string;
  readonly bracer: string;
}

/** The angle the bow sags to through the first two death frames, before it is dropped. */
const DROOP: readonly number[] = [0.9, 1.35];

function archerRig(pose: Pose, look: Look): ArcherRig {
  const pal = PALETTES[look];
  const fig = figureOf(pose);
  const base = { sleeve: nearSleeve(look, pal), skin: pal.s!, bracer: pal.l! };
  if (fig === 'lying' || fig === 'settled') {
    return { ...base, bowShoulder: null, bowAim: null, drawElbow: { x: 0, y: 0 } };
  }
  const bowAim = pose.kind === 'death' ? DROOP[pose.frame] ?? null : null;
  const u = upper(fig);
  const o = (c: Cell): Cell => ({ x: c.x - ARCHER_SPRITE.w / 2, y: c.y - ARCHER_ORIGIN_ROW });
  return {
    ...base,
    bowAim,
    bowShoulder: o({ x: BOW_SHOULDER.x + u.x, y: BOW_SHOULDER.y + u.y }),
    drawElbow: o({ x: SHOULDER.x + u.x + fig.elbow.x, y: SHOULDER.y + u.y + fig.elbow.y }),
  };
}

/**
 * The bow shoulder in world space, for an effect drawn outside the body's
 * mirror: the rig's shoulder with its x turned to the body's facing.
 */
export function archerWorldShoulder(pose: Pose, look: Look, facing: 1 | -1): { x: number; y: number } {
  const s = archerRig(pose, look).bowShoulder ?? { x: 0, y: 0 };
  return { x: s.x * facing, y: s.y };
}

/** The archer, as a posed hero. */
/**
 * TEMPORARY, until the heroes branch merges: `HeroArt` no longer carries a
 * look, so this hero binds the page's look and stays open to a test that names one.
 */
const archerGrids = Object.fromEntries(LOOKS.map((l) => [l, memoGrids((pose: Pose, trim: string) => buildArcher(pose, trim, l))])) as Record<Look, (pose: Pose, trim: string) => PixelGrid>;

export const ARCHER_ART: HeroArt<ArcherRig> & { grid(pose: Pose, trim: string, look?: Look): PixelGrid; rig(pose: Pose, look?: Look): ArcherRig } = {
  name: 'archer',
  sprite: ARCHER_SPRITE,
  originRow: ARCHER_ORIGIN_ROW,
  grid: (pose: Pose, trim: string, look: Look = lookFor('archer')) => archerGrids[look](pose, trim),
  rig: (pose: Pose, look: Look = lookFor('archer')) => archerRig(pose, look),
};
