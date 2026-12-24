/**
 * The ranger, in profile facing +x, in every pose and in two looks.
 *
 * 32x44 cells, 1.4x the 24x32 he shipped at, on the same feet: the soles stand
 * on row 42, eight rows under the origin row, as row 30 was under row 22. The
 * hitbox does not change.
 *
 * He is drawn against the archer, the body next to him on the select screen,
 * so nothing here repeats the archer's silhouette or palette: no hood, no
 * cloak, no green. He is the lighter of the two and the faster, so he leans
 * into the step and throws the longest stride on the roster.
 *
 * The two looks differ in design, not only in colour:
 *
 * - **A, the scout.** A black tricorn edged in brass braid, a dark queue tied
 *   at the nape, a long chestnut coat with split tails over a buff waistcoat,
 *   grey breeches and tall black riding boots. The team trim is the bandolier
 *   of bolts across the chest.
 * - **B, the woodsman.** A wide-brimmed felt hat, a grey-brown beard, a
 *   shaggy wolf-fur collar over a teal wool coat, buckskin leggings and
 *   fur-topped boots, a hatchet at the back of the belt. The team trim is the
 *   sash at the waist, its two tails trailing the step.
 *
 * The crossbow and the arm that holds it are not baked: they turn to the aim
 * and kick on a shot. `src/render/ranger-crossbow.ts` paints them from the
 * attachment points `RANGER_ART.rig` gives for each pose.
 *
 * The legs follow the profile stride: both feet swing about a shared centre,
 * and the closed frame keeps three columns of daylight between the boots, so
 * the outline never welds them.
 */

import { makePixelGrid, setPixel, pixelRect, selectiveOutline, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import { memoGrids, type HeroArt } from './hero-art';
import { LOOKS, lookFor, type Look } from './looks';

export const RANGER_SPRITE = { w: 32, h: 44 } as const;

/** The grid row on the body's origin. The soles stand on row 42, eight below it. */
export const RANGER_ORIGIN_ROW = 34;

/** The row the soles stand on. */
const GROUND = 42;

// ── Palettes ───────────────────────────────────────────────────────────────
//
// One letter per tone, three or four tones a material, lit from the upper
// left. The two looks share the letters, so a part is drawn once and coloured
// twice. `*` and `#` are the team trim and its shade, filled in per call.

type Palette = Readonly<Record<string, string>>;

const SKIN = { S: '#F2C8A0', s: '#D89C70', k: '#AA6C48', K: '#6A3A26', e: '#1C120C', w: '#F0E8D8' };
const LEATHER = { L: '#A07040', l: '#7A5030', m: '#58361C', M: '#36200E' };
const METAL = { z: '#D8DEE6', Z: '#8E98A6', g: '#E8C25A', G: '#A8822E' };
const BOLT = { a: '#D8BC88', A: '#9A7A4A' };

const PALETTES: Record<Look, Palette> = {
  a: {
    ...SKIN, ...LEATHER, ...METAL, ...BOLT,
    // Tricorn: black felt, lit to a cool charcoal on the crown.
    H: '#4A4650', h: '#2E2A34', j: '#1E1A22', J: '#120E14',
    // Coat: chestnut wool, warmer and redder than any leather on the archer.
    C: '#B0603A', c: '#8A4428', v: '#66301C', V: '#401A0E',
    // Waistcoat: buff.
    T: '#E2C686', t: '#C2A262', u: '#9A7C44', U: '#6A5428',
    // Cravat and cuffs: linen.
    i: '#F4ECDA', I: '#D2C6AA', x: '#A89C80',
    // Breeches: a cool grey, so the legs never sink into the coat.
    P: '#8C8E98', p: '#6A6C78', o: '#4C4E5A', O: '#30323C',
    // Riding boots: black leather with a lit fold.
    B: '#4A4048', b: '#2E2830', n: '#1C181E', N: '#0E0C10',
    // Hair: a near-black brown, tied in a queue.
    r: '#3A2618', R: '#5A3C26', d: '#22140C',
  },
  b: {
    ...SKIN, ...LEATHER, ...METAL, ...BOLT,
    // Wide-brimmed hat: weathered brown felt.
    H: '#9A8064', h: '#76604A', j: '#544232', J: '#34281E',
    // Coat: teal wool.
    C: '#4E8A8E', c: '#36686E', v: '#244A52', V: '#163036',
    // Shirt under the collar, seen at the throat: undyed wool.
    T: '#D8CCB0', t: '#B4A688', u: '#8C7E62', U: '#5E523E',
    // Wolf fur: cream to grey, four tones so the shag reads as tufts.
    i: '#EEE6D2', I: '#C8BEA6', x: '#968C78', X: '#625A4C',
    // Buckskin leggings.
    P: '#C49A68', p: '#9E784C', o: '#765634', O: '#503820',
    // Boots: dark hide, cuffed in the same fur.
    B: '#6E5038', b: '#4E3624', n: '#342214', N: '#1E140A',
    // Hair and beard: grey-brown.
    r: '#6A5644', R: '#8E7860', d: '#4A3A2C',
  },
};

/** The trim and a shade of it, so a strap or a sash can turn a fold. */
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

/** A colour by letter. A letter missing from the palette is a drawing bug, caught by the tests. */
function ink(pal: Palette, ch: string): string {
  return pal[ch] ?? '#FF00FF';
}

/** Stamps letter rows into the grid. `.` is transparent. */
function stamp(g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette): void {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch !== '.') setPixel(g, x + dx, y + dy, ink(pal, ch));
    }
  });
}

// ── Heads ────────────────────────────────────────────────────────────────────
//
// Facing +x. The face is the right-hand side: one eye, a nose off the front
// edge, a mouth, and more rows of skin than of brim shadow.

/** Look A: a tricorn, its brim cocked up front and back and edged in braid, a queue at the nape. */
const HEAD_A = [
  '.......jhhhj.......',
  '......hHHHHHj......',
  'g....hHHHHHHHj....g',
  'Gg..hHHHhhhhhhj..gG',
  'jGgghHhhhhhhhhhggGj',
  '.jjGGGGGGGGGGGGGGj.',
  '..JJjjjjjjjjjjjJJ..',
  '.....rrrrkkkkks....',
  '....rRRrrsSSwes....',
  '....rRrrksSSSSSSs..',
  '....rrrrksSSSSs....',
  '.....rrrksSSkkK....',
  '......rkksSsss.....',
  '........kkkk.......',
];

/** Look B: a wide felt brim drooping at both ends, a hat band, a full beard under the brim's shadow. */
const HEAD_B = [
  '.......hhhhhh.......',
  '......hHHHHHHj......',
  '.....hHHHHHHHHj.....',
  '.....hHHhhhhhhj.....',
  '.....lLLlllllml.....',
  '.hhHHHHHhhhhhhhhhhj.',
  'jjjhhhhhhhhhhhhhhjjJ',
  'J...JjjjjjjjjjjjJ..J',
  '.....rrrkkkkkk......',
  '.....rRrsSSSwes.....',
  '.....rrrsSSSSSSs....',
  '.....rrddSSSSSs.....',
  '......ddRddKddd.....',
  '......dRdddddd......',
  '.......dddddd.......',
  '........dddd........',
];

/**
 * The bare crown each head shows once the hat is knocked off: the rows that
 * replace the hat, its brim and the brim's shadow on the brow, ending where
 * the face rows of the head carry on.
 */
const BARE_A = [
  '.....rrrrr.........',
  '....rRRRrrrr.......',
  '....rRrrrsSSSs.....',
];
const BARE_B = [
  '.....rrrrr..........',
  '....rRRRrrrr........',
  '.....rrrsSSSSs......',
];

/** A head: its rows, where it sits standing, where its eye is, and how many rows of it are hat. */
interface Head {
  readonly rows: readonly string[];
  readonly at: Cell;
  readonly eye: Cell;
  /** Rows from the top that the hat and its shadow fill; the bare crown replaces the last few. */
  readonly hatRows: number;
  readonly bare: readonly string[];
}

const HEADS: Record<Look, Head> = {
  a: { rows: HEAD_A, at: { x: 7, y: 1 }, eye: { x: 12, y: 8 }, hatRows: 8, bare: BARE_A },
  b: { rows: HEAD_B, at: { x: 6, y: 0 }, eye: { x: 13, y: 9 }, hatRows: 9, bare: BARE_B },
};

/** The hat alone, for when it comes off. */
const hatOf = (h: Head): readonly string[] => h.rows.slice(0, h.hatRows - 1);

/** The head with the hat off: the bare crown over the face rows. */
const bareOf = (h: Head): readonly string[] => [...h.bare, ...h.rows.slice(h.hatRows)];

/** The eye shut, for a blink and for a death. */
const EYE_SHUT = ['kk'];
/** The eye squeezed against a blow. */
const EYE_WINCE = ['KK'];

// ── Geometry ─────────────────────────────────────────────────────────────────

/** A point in grid cells. */
interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb: the lit edge, the body, the shaded edge. */
interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/**
 * A limb from `from` to `to` bending through `mid`, `w` cells thick, lit down
 * its left edge, or along its top edge on a run flatter than 45 degrees.
 * Steps along the long axis and lays the brush across it, so it never comes
 * out thinner than `w` however it is angled. The rule is `segment`'s in
 * ../guards/paint.ts. Exported for its test.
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

// ── The figure: where everything is in a pose ─────────────────────────────────

/** One leg: the hip it hangs from, where the ankle is, and how far the knee bends forward. */
interface Leg { readonly hip: Cell; readonly ankle: Cell; readonly knee: number }

/** Whether an eye is open, shut, or squeezed against a blow. */
type Eye = 'open' | 'shut' | 'wince';

/** Everything that moves between poses, as numbers. The painters below read only this. */
interface Figure {
  /** Rows the whole upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the head and shoulders sit forward of the hips; negative leans back. */
  readonly lean: number;
  readonly back: Leg;
  readonly front: Leg;
  /** The far elbow and hand, from the far shoulder. */
  readonly elbow: Cell;
  readonly hand: Cell;
  /** Columns the coat's hem, or the sash's tails, trail behind rest. */
  readonly sway: number;
  /** Rows the hanging gear (queue, hatchet) lags the body. */
  readonly lag: number;
  /** Rows the chest rises on a breath. */
  readonly breath: number;
  readonly eye: Eye;
  /** Columns the head sits back of the shoulders, for a recoil. */
  readonly headBack: number;
}

/** Hip row, standing. A row higher than the archer's: the ranger is longer in the leg. */
const HIP_Y = 27;
const HIP_BACK = 14;
const HIP_FRONT = 18;
/** Where the feet stand at rest in the walk. */
const STANCE_BACK = 9;
const STANCE_FRONT = 23;
/** A cloth shin is three cells at this size. */
const SHIN_W = 3;
/** The ankle row on the ground. */
const ANKLE_Y = GROUND - 2;

/**
 * The walk, frame by frame. The swing is a whole-cell table rather than a
 * rounded fraction: `Math.round(-1.5)` is -1 and `Math.round(1.5)` is 2, which
 * would throw one foot further than the other. Three cells at the extremes,
 * the widest throw on the roster, for the fastest hero on it.
 */
const WALK_SWING = [3, 1, -1, -3, -1, 1] as const;
const WALK_LIFT_BACK = [0, 3, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 3, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = WALK_SWING[f];
  const drop = WALK_DROP[f];
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  // The hem and the hanging gear lag the step by a frame.
  const prev = (f + 5) % 6;
  return {
    drop, lean: 1, breath: 0, eye: 'open', headBack: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y + drop }, ankle: { x: STANCE_BACK - swing, y: ANKLE_Y - liftB }, knee: liftB },
    front: { hip: { x: HIP_FRONT, y: HIP_Y + drop }, ankle: { x: STANCE_FRONT + swing, y: ANKLE_Y - liftF }, knee: liftF },
    // The free arm swings against the far leg.
    elbow: { x: swing, y: 5 },
    hand: { x: swing * 2, y: 10 },
    sway: -Math.sign(WALK_SWING[prev]!) * (Math.abs(WALK_SWING[prev]!) > 1 ? 2 : 1),
    lag: WALK_DROP[prev]!,
  };
}

/** Feet in the idle stance, closer than the walk's rest, with daylight between. */
const IDLE_BACK = 11;
const IDLE_FRONT = 20;

function idleFigure(f: IdleFrame): Figure {
  // In, held, out, rest. The shoulders rise a row on the in-breath, the hem
  // stirs as they settle, and the eye shuts on the last frame.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    drop: 0, lean: 0, breath, eye: f === 3 ? 'shut' : 'open', headBack: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: IDLE_BACK, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: IDLE_FRONT, y: ANKLE_Y }, knee: 0 },
    elbow: { x: 0, y: 5 }, hand: { x: 1, y: 10 },
    sway: f === 2 ? 1 : 0, lag: f === 2 ? 1 : 0,
  };
}

/**
 * The shot, as the body: feet planted wide, weight forward over the front
 * knee. 0 reaches back to the bandolier for a bolt, 1 brings the free hand up
 * to the stock, 2 holds the aim braced, 3 is the kick, shoulders thrown back.
 */
function attackFigure(f: AttackFrame): Figure {
  const lean = [0, 1, 2, -1][f]!;
  const elbows: readonly Cell[] = [{ x: -3, y: 3 }, { x: 2, y: 4 }, { x: 4, y: 3 }, { x: -2, y: 4 }];
  const hands: readonly Cell[] = [{ x: -4, y: 7 }, { x: 5, y: 5 }, { x: 7, y: 3 }, { x: -4, y: 8 }];
  return {
    drop: f === 2 ? 1 : 0, lean, breath: 0, eye: 'open', headBack: f === 3 ? 1 : 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 8, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 23, y: ANKLE_Y }, knee: 2 },
    elbow: elbows[f]!, hand: hands[f]!,
    sway: f === 3 ? 2 : f === 2 ? -1 : 0, lag: f === 3 ? -1 : 0,
  };
}

/** The recoil: head snapped back, shoulders behind the hips, the front foot off the ground. */
const HIT_FIGURE: Figure = {
  drop: 0, lean: -2, breath: 0, eye: 'wince', headBack: 1,
  back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 10, y: ANKLE_Y }, knee: 0 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 22, y: ANKLE_Y - 2 }, knee: 2 },
  elbow: { x: -2, y: 3 }, hand: { x: -5, y: 5 },
  sway: 3, lag: -1,
};

/** The first death frame: the knees go, the body sags, the eyes shut. */
const BUCKLE_FIGURE: Figure = {
  drop: 4, lean: 1, breath: 0, eye: 'shut', headBack: 0,
  back: { hip: { x: HIP_BACK, y: HIP_Y + 4 }, ankle: { x: 10, y: ANKLE_Y }, knee: 3 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 4 }, ankle: { x: 21, y: ANKLE_Y }, knee: 4 },
  elbow: { x: 0, y: 5 }, hand: { x: 1, y: 10 },
  sway: 1, lag: 2,
};

/** Kneeling and pitching forward: the second death frame. */
const KNEEL_FIGURE: Figure = {
  drop: 9, lean: 3, breath: 0, eye: 'shut', headBack: 0,
  back: { hip: { x: HIP_BACK, y: HIP_Y + 9 }, ankle: { x: 8, y: ANKLE_Y }, knee: 5 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 9 }, ankle: { x: 22, y: ANKLE_Y }, knee: 6 },
  elbow: { x: 2, y: 5 }, hand: { x: 3, y: 9 },
  sway: 3, lag: 1,
};

// ── Painting a figure ───────────────────────────────────────────────────────

/** The far shoulder, standing, before lean and drop. */
const SHOULDER: Cell = { x: 14, y: 16 };
/** The near shoulder, where the live crossbow arm starts, standing. */
const NEAR_SHOULDER: Cell = { x: 18, y: 18 };

/** The upper body's offset in a figure: its drop and its lean. */
const upper = (f: Figure): Cell => ({ x: f.lean, y: f.drop - f.breath });

/** The coat sleeve's tones, which the live arm also wears. */
function sleeveOf(pal: Palette): Ramp {
  return { lit: ink(pal, 'C'), body: ink(pal, 'c'), dark: ink(pal, 'v') };
}

function paintFigure(g: PixelGrid, f: Figure, look: Look, pal: Palette): void {
  const u = upper(f);
  const nearLeg: Ramp = { lit: ink(pal, 'P'), body: ink(pal, 'p'), dark: ink(pal, 'o') };
  const farLeg: Ramp = { lit: ink(pal, 'p'), body: ink(pal, 'o'), dark: ink(pal, 'O') };
  const farSleeve: Ramp = { lit: ink(pal, 'c'), body: ink(pal, 'v'), dark: ink(pal, 'V') };

  // ---- behind the body ----------------------------------------------------
  if (look === 'b') paintHatchet(g, { x: 9 + u.x, y: 22 + f.drop + f.lag }, pal);

  // The free arm, in the far value, so it never merges with the coat.
  const sh = { x: SHOULDER.x + u.x, y: SHOULDER.y + u.y };
  const el = { x: sh.x + f.elbow.x, y: sh.y + f.elbow.y };
  const hd = { x: sh.x + f.hand.x, y: sh.y + f.hand.y };
  limb(g, sh, el, hd, 3, farSleeve);
  pixelRect(g, hd.x - 1, hd.y, 3, 2, ink(pal, 'k'));
  setPixel(g, hd.x - 1, hd.y, ink(pal, 's'));

  paintLeg(g, f.back, farLeg, look, pal);

  // ---- body ---------------------------------------------------------------
  if (look === 'a') paintCoatA(g, f, pal);
  else paintCoatB(g, f, pal);
  paintLeg(g, f.front, nearLeg, look, pal);
  if (look === 'a') paintCoatFront(g, f, pal);

  // ---- head ---------------------------------------------------------------
  const head = HEADS[look];
  const hx = head.at.x + u.x - f.headBack, hy = head.at.y + u.y;
  if (look === 'a') paintQueue(g, { x: hx + 3, y: hy + 11 }, f.lag, pal);
  stamp(g, head.rows, hx, hy, pal);
  if (f.eye !== 'open') stamp(g, f.eye === 'shut' ? EYE_SHUT : EYE_WINCE, hx + head.eye.x, hy + head.eye.y, pal);
  if (look === 'b') paintCollar(g, u, pal);

  // ---- the team mark, over the chest ---------------------------------------
  paintTrim(g, f, look, pal);

  // The near shoulder, which the live crossbow arm leaves from.
  const ns = { x: NEAR_SHOULDER.x + u.x, y: NEAR_SHOULDER.y + u.y };
  const sleeve = sleeveOf(pal);
  if (look === 'b') return;
  pixelRect(g, ns.x - 1, ns.y - 1, 3, 3, sleeve.body);
  setPixel(g, ns.x - 1, ns.y - 1, sleeve.lit);
  setPixel(g, ns.x, ns.y - 1, sleeve.lit);
}

/** A leg in its breeches or leggings, and the look's boot. */
function paintLeg(g: PixelGrid, leg: Leg, ramp: Ramp, look: Look, pal: Palette): void {
  const knee = {
    x: Math.round((leg.hip.x + leg.ankle.x) / 2) + leg.knee,
    y: Math.round((leg.hip.y + leg.ankle.y) / 2),
  };
  limb(g, leg.hip, knee, { x: leg.ankle.x, y: leg.ankle.y - 1 }, SHIN_W, ramp);
  if (look === 'a') ridingBoot(g, leg.ankle.x - 1, leg.ankle.y + 2, pal);
  else furBoot(g, leg.ankle.x - 1, leg.ankle.y + 2, pal);
}

/** Look A's riding boot: a tall black shaft to just under the knee, a turned-down cuff, a heel. */
function ridingBoot(g: PixelGrid, x: number, sole: number, pal: Palette): void {
  const shaft = 6;
  for (let y = sole - shaft; y < sole - 1; y++) {
    pixelRect(g, x, y, 3, 1, ink(pal, 'b'));
    setPixel(g, x, y, ink(pal, 'B'));
    setPixel(g, x + 2, y, ink(pal, 'n'));
  }
  // The cuff, a fold of lit tan leather.
  pixelRect(g, x, sole - shaft, 3, 1, ink(pal, 'L'));
  setPixel(g, x + 2, sole - shaft, ink(pal, 'l'));
  pixelRect(g, x, sole - 1, 5, 1, ink(pal, 'b'));
  setPixel(g, x, sole - 1, ink(pal, 'B'));
  setPixel(g, x + 4, sole - 1, ink(pal, 'n'));
  pixelRect(g, x, sole, 5, 1, ink(pal, 'N'));
  setPixel(g, x, sole, ink(pal, 'm'));
}

/** Look B's boot: soft hide to the ankle under a fur cuff a cell wider than the leg. */
function furBoot(g: PixelGrid, x: number, sole: number, pal: Palette): void {
  pixelRect(g, x, sole - 2, 5, 2, ink(pal, 'b'));
  setPixel(g, x, sole - 2, ink(pal, 'B'));
  setPixel(g, x + 4, sole - 1, ink(pal, 'n'));
  pixelRect(g, x, sole, 5, 1, ink(pal, 'N'));
  // The cuff: two rows of shag, lit on top.
  pixelRect(g, x - 1, sole - 4, 4, 1, ink(pal, 'i'));
  pixelRect(g, x - 1, sole - 3, 4, 1, ink(pal, 'I'));
  setPixel(g, x + 2, sole - 3, ink(pal, 'x'));
  setPixel(g, x - 1, sole - 3, ink(pal, 'x'));
}

/**
 * Look A's coat: shoulders to the knee, the back cut into two tails that
 * trail the step. Lit down the back, which faces the light.
 */
function paintCoatA(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  // The hem sinks with a buckle but not with the walk's one-row bob: its
  // outline would land on the shins and close the daylight between them.
  const top = 15 + u.y, waist = 25 + u.y, hem = 34 + Math.max(0, Math.min(f.drop, 4) - 1);
  for (let y = top; y <= hem; y++) {
    let back: number, front: number;
    if (y <= waist) {
      // The body of the coat: square shoulders, a waist a column in.
      const t = (y - top) / (waist - top);
      back = 12 + u.x + (t > 0.6 ? 1 : 0);
      front = 20 + u.x - (t > 0.5 ? 1 : 0);
    } else {
      // The skirt: flaring back off the hip and trailing the step.
      const t = (y - waist) / (hem - waist);
      back = Math.round(13 - 4 * t - f.sway * t) + Math.round(u.x * (1 - t));
      front = 18 + Math.round(u.x * (1 - t)) + Math.round(t);
    }
    pixelRect(g, back, y, front - back + 1, 1, ink(pal, 'c'));
    setPixel(g, back, y, ink(pal, 'C'));
    if (y > top + 1 && y < waist) setPixel(g, back + 1, y, ink(pal, 'C'));
    setPixel(g, front, y, ink(pal, 'v'));
    if (y > waist) {
      // The vent between the two tails, carried by the sway so it travels with the cloth.
      const t = (y - waist) / (hem - waist);
      if (t > 0.3) setPixel(g, Math.round(back + (front - back) * 0.45), y, ink(pal, 'V'));
      setPixel(g, front - 1, y, ink(pal, 'v'));
    }
  }
  // The hem, its underside in shadow.
  const hemBack = Math.round(13 - 4 - f.sway);
  pixelRect(g, hemBack, hem, 19 - hemBack + 1, 1, ink(pal, 'v'));
  setPixel(g, hemBack, hem, ink(pal, 'c'));
  // The collar, standing at the back of the neck.
  pixelRect(g, 13 + u.x, top - 1, 3, 2, ink(pal, 'v'));
  setPixel(g, 13 + u.x, top - 1, ink(pal, 'c'));
  // The pocket flap on the skirt.
  pixelRect(g, 14 + u.x, waist + 3, 4, 1, ink(pal, 'v'));
  setPixel(g, 17 + u.x, waist + 3, ink(pal, 'G'));
}

/**
 * Look A's coat front, painted over the near leg's thigh: the open fronts, the
 * buff waistcoat between them, the cravat, and the brass buttons.
 */
function paintCoatFront(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  const top = 15 + u.y, waist = 25 + u.y;
  // Waistcoat, a strip down the chest to just below the belt.
  for (let y = top + 1; y <= waist + 2; y++) {
    pixelRect(g, 17 + u.x, y, 3, 1, ink(pal, 't'));
    setPixel(g, 17 + u.x, y, ink(pal, 'T'));
    setPixel(g, 19 + u.x, y, ink(pal, 'u'));
  }
  // Brass buttons down the waistcoat.
  for (const y of [top + 4, top + 7, waist]) setPixel(g, 19 + u.x, y, ink(pal, 'g'));
  // The coat's front edge, darker, framing the waistcoat.
  for (let y = top + 1; y <= waist + 2; y++) setPixel(g, 16 + u.x, y, ink(pal, 'v'));
  // The cravat at the throat.
  pixelRect(g, 18 + u.x, top - 1, 3, 3, ink(pal, 'i'));
  setPixel(g, 20 + u.x, top + 1, ink(pal, 'I'));
  setPixel(g, 18 + u.x, top + 1, ink(pal, 'x'));
  // The belt over the waistcoat, with its buckle.
  pixelRect(g, 16 + u.x, waist + 1, 4, 1, ink(pal, 'm'));
  setPixel(g, 18 + u.x, waist + 1, ink(pal, 'g'));
}

/** Look A's queue: the hair tied at the nape, a black ribbon, a tail that bounces with the step. */
function paintQueue(g: PixelGrid, at: Cell, lag: number, pal: Palette): void {
  pixelRect(g, at.x - 1, at.y, 2, 2, ink(pal, 'J'));
  const tail = 3 + Math.max(0, lag);
  for (let i = 0; i < tail; i++) {
    setPixel(g, at.x - 1 - Math.floor(i / 2), at.y + 2 + i, ink(pal, 'r'));
    setPixel(g, at.x - Math.floor(i / 2), at.y + 2 + i, ink(pal, 'd'));
  }
}

/**
 * Look B's coat: a short teal wool coat to the top of the thigh, belted. Lit
 * down the back; the front edge in shadow.
 */
function paintCoatB(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  const top = 16 + u.y, hem = 30 + Math.min(f.drop, 4);
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / (hem - top);
    const back = 12 + u.x + (t > 0.5 ? 1 : 0) - (t > 0.85 ? 1 : 0);
    const front = 20 + u.x - (t > 0.45 && t < 0.8 ? 1 : 0);
    pixelRect(g, back, y, front - back + 1, 1, ink(pal, 'c'));
    setPixel(g, back, y, ink(pal, 'C'));
    setPixel(g, back + 1, y, ink(pal, 'C'));
    setPixel(g, front, y, ink(pal, 'v'));
    setPixel(g, front - 1, y, ink(pal, 'v'));
  }
  // The coat's closing edge, toggled with horn: a dark seam and three pegs.
  for (let y = top + 3; y <= hem; y++) setPixel(g, 18 + u.x, y, ink(pal, 'V'));
  for (const y of [top + 5, top + 8]) setPixel(g, 19 + u.x, y, ink(pal, 'T'));
  // The hem in shadow.
  pixelRect(g, 12 + u.x, hem, 9, 1, ink(pal, 'V'));
}

/** Look B's wolf-fur collar, heaped over both shoulders, ragged at the bottom edge. */
function paintCollar(g: PixelGrid, u: Cell, pal: Palette): void {
  // A pelt over the shoulders: heaped high behind the neck, hanging down the
  // back in a ragged edge, and shortest at the chest so the arm is clear.
  const rows = [
    '....iiiI.....',
    '..IiiiiiiI...',
    '.IiiIiiiIiI..',
    'IiiIIiiIiIIxI',
    'iIIxIIxIIIxXx',
    'IxIxXxIxIxXX.',
    'xXxXxXxXx.X..',
    'X.xX.X.xX....',
    '.X..X..X.....',
  ];
  stamp(g, rows, 9 + u.x, 13 + u.y, pal);
}

/** Look B's hatchet, hanging head down from the back of the belt. */
function paintHatchet(g: PixelGrid, at: Cell, pal: Palette): void {
  // The haft, two cells of ash, slanting back.
  for (let i = 0; i < 9; i++) {
    setPixel(g, at.x + 2 - Math.floor(i / 3), at.y + i, ink(pal, 'L'));
    setPixel(g, at.x + 3 - Math.floor(i / 3), at.y + i, ink(pal, 'l'));
  }
  // The head at the bottom, its bit forward and lit.
  pixelRect(g, at.x - 2, at.y + 7, 3, 3, ink(pal, 'Z'));
  pixelRect(g, at.x - 3, at.y + 6, 2, 5, ink(pal, 'z'));
  setPixel(g, at.x - 3, at.y + 10, ink(pal, 'Z'));
}

/**
 * The team mark. A's bandolier: a strap from the near shoulder down across the
 * chest to the back of the hip, with bolt heads standing out of its loops. B's
 * sash: two rows at the waist, knotted at the back, its tails trailing.
 */
function paintTrim(g: PixelGrid, f: Figure, look: Look, pal: Palette): void {
  const u = upper(f);
  if (look === 'a') {
    for (let i = 0; i <= 9; i++) {
      const x = 19 - Math.round(i * 0.7) + u.x, y = 16 + i + u.y;
      setPixel(g, x, y, ink(pal, '*'));
      setPixel(g, x + 1, y, ink(pal, '#'));
      // A bolt in every third loop: a steel head standing proud of the strap.
      if (i % 3 === 1) {
        setPixel(g, x - 1, y - 1, ink(pal, 'z'));
        setPixel(g, x - 1, y, ink(pal, 'Z'));
      }
    }
    return;
  }
  const y = 26 + u.y;
  pixelRect(g, 12 + u.x, y, 9, 1, ink(pal, '*'));
  pixelRect(g, 12 + u.x, y + 1, 9, 1, ink(pal, '#'));
  // The knot at the back and two tails hanging from it, trailing the step.
  pixelRect(g, 11 + u.x, y, 2, 2, ink(pal, '*'));
  for (let i = 0; i < 6; i++) {
    const back = Math.round((f.sway * i) / 5);
    setPixel(g, 11 + u.x - back, y + 2 + i, ink(pal, i % 2 ? '#' : '*'));
    setPixel(g, 12 + u.x - back, y + 2 + i, ink(pal, '#'));
  }
}

// ── Lying down ───────────────────────────────────────────────────────────────

/**
 * The last two death frames: the standing body turned onto its back, legs bent
 * so the whole of him fits the 32 columns. The third frame lies a row off the
 * ground, still settling; the fourth lies on it, the crossbow beside him.
 */
function paintLying(g: PixelGrid, look: Look, pal: Palette, settled: 'falling' | 'settled'): void {
  const lift = settled === 'settled' ? 0 : 1;
  const floor = GROUND - lift;
  const nearLeg: Ramp = { lit: ink(pal, 'P'), body: ink(pal, 'p'), dark: ink(pal, 'o') };
  const farLeg: Ramp = { lit: ink(pal, 'p'), body: ink(pal, 'o'), dark: ink(pal, 'O') };

  // Look A's coat tails, spread on the ground under him.
  if (look === 'a') {
    pixelRect(g, 14, floor - 1, 12, 2, ink(pal, 'c'));
    pixelRect(g, 14, floor, 12, 1, ink(pal, 'v'));
  }

  // The far leg out straight along the ground, the near one bent at the knee.
  limb(g, { x: 22, y: floor - 3 }, { x: 25, y: floor - 3 }, { x: 27, y: floor - 3 }, SHIN_W, farLeg);
  pixelRect(g, 27, floor - 5, 3, 5, ink(pal, 'b'));
  pixelRect(g, 29, floor - 5, 1, 5, ink(pal, 'N'));
  setPixel(g, 27, floor - 5, ink(pal, 'B'));
  const knee = settled === 'settled' ? { x: 25, y: floor - 8 } : { x: 26, y: floor - 10 };
  limb(g, { x: 21, y: floor - 4 }, knee, { x: 26, y: floor - 3 }, SHIN_W, nearLeg);
  if (look === 'a') ridingBoot(g, 25, floor, pal);
  else furBoot(g, 25, floor, pal);

  // The upper body, built standing in a scratch grid, then turned a quarter
  // left: the head goes to the left and the chest faces up.
  const still = idleFigure(0);
  const up = makePixelGrid(RANGER_SPRITE.w, RANGER_SPRITE.h);
  if (look === 'a') paintCoatA(up, still, pal);
  else paintCoatB(up, still, pal);
  if (look === 'a') paintCoatFront(up, still, pal);
  // The hat is off: the head is the bare crown over the face.
  const head = HEADS[look];
  const crown = head.at.y + head.hatRows - head.bare.length;
  stamp(up, bareOf(head), head.at.x, crown, pal);
  stamp(up, EYE_SHUT, head.at.x + head.eye.x, head.at.y + head.eye.y, pal);
  if (look === 'b') paintCollar(up, { x: 0, y: 0 }, pal);
  paintTrim(up, still, look, pal);
  for (let y = crown; y <= HIP_Y; y++) {
    for (let x = 0; x < RANGER_SPRITE.w; x++) {
      const c = up[y]?.[x];
      if (c) setPixel(g, y - crown + 1, floor - 1 - (x - 13), c);
    }
  }

  // The crossbow arm flung up on the impact, fallen across him once he lies still.
  const sleeve = sleeveOf(pal);
  const shoulder = { x: 13, y: floor - 6 };
  const hand = settled === 'settled' ? { x: 19, y: floor - 4 } : { x: 16, y: floor - 16 };
  const elbow = settled === 'settled' ? { x: 17, y: floor - 8 } : { x: 15, y: floor - 12 };
  limb(g, shoulder, elbow, hand, 3, sleeve);
  pixelRect(g, hand.x - 1, hand.y - 1, 3, 3, ink(pal, 's'));
  if (settled === 'settled') paintDroppedCrossbow(g, floor, pal);

  // The hat: tumbling clear of him as he lands, then come to rest over his face.
  const hat = hatOf(head);
  if (settled === 'settled') stamp(g, hat, -4, floor - 9 - hat.length, pal);
  else stamp(g, hat, -2, floor - 20 - hat.length, pal);
}

/** The crossbow, dropped on the ground beside him once he has stopped moving. */
function paintDroppedCrossbow(g: PixelGrid, floor: number, pal: Palette): void {
  // The stock along the ground, the prod standing up off it at the front.
  pixelRect(g, 18, floor - 1, 12, 2, ink(pal, 'l'));
  pixelRect(g, 18, floor - 1, 12, 1, ink(pal, 'L'));
  setPixel(g, 18, floor, ink(pal, 'm'));
  pixelRect(g, 27, floor - 6, 2, 6, ink(pal, 'M'));
  setPixel(g, 27, floor - 6, ink(pal, 'Z'));
  pixelRect(g, 22, floor - 2, 6, 1, ink(pal, 'a'));
}

// ── The builder ──────────────────────────────────────────────────────────────

/** A pose as a standing figure, or one of the two lying frames. */
type Body =
  | { readonly kind: 'standing'; readonly figure: Figure }
  | { readonly kind: 'lying'; readonly settled: 'falling' | 'settled' };

function bodyOf(pose: Pose): Body {
  switch (pose.kind) {
    case 'walk': return { kind: 'standing', figure: walkFigure(pose.frame) };
    case 'idle': return { kind: 'standing', figure: idleFigure(pose.frame) };
    case 'attack': return { kind: 'standing', figure: attackFigure(pose.frame) };
    case 'hit': return { kind: 'standing', figure: HIT_FIGURE };
    case 'death': return deathBody(pose.frame);
  }
}

function deathBody(f: DeathFrame): Body {
  switch (f) {
    case 0: return { kind: 'standing', figure: BUCKLE_FIGURE };
    case 1: return { kind: 'standing', figure: KNEEL_FIGURE };
    case 2: return { kind: 'lying', settled: 'falling' };
    case 3: return { kind: 'lying', settled: 'settled' };
  }
}

function buildRanger(pose: Pose, trim: string, look: Look): PixelGrid {
  const pal = withTrim(PALETTES[look], trim);
  const g = makePixelGrid(RANGER_SPRITE.w, RANGER_SPRITE.h);
  const body = bodyOf(pose);
  if (body.kind === 'lying') paintLying(g, look, pal, body.settled);
  else paintFigure(g, body.figure, look, pal);
  return selectiveOutline(g, '#0A0A0C');
}

// ── The rig ──────────────────────────────────────────────────────────────────

/**
 * How the crossbow is held in a pose.
 *
 * `aim` follows the aim, `bias` radians off it (a draw raises it, a recoil
 * tips it up) and kicked `kick` cells back along it. `hang` ignores the aim:
 * a falling ranger's crossbow sags, it does not keep tracking a target.
 * `none` is a body with nothing in its hand.
 */
export type CrossbowHold =
  | { readonly kind: 'aim'; readonly bias: number; readonly kick: number }
  | { readonly kind: 'hang'; readonly angle: number }
  | { readonly kind: 'none' };

/** What the live crossbow needs from the body in a pose, in pixels from the origin, facing +x. */
export interface RangerRig {
  /** Where the crossbow arm leaves the body. */
  readonly shoulder: { readonly x: number; readonly y: number };
  readonly hold: CrossbowHold;
  /** The coat sleeve's tones, so the live arm matches the body. */
  readonly sleeve: Ramp;
  /** The cuff at the wrist: A's linen, B's fur. */
  readonly cuff: string;
  readonly skin: string;
  readonly skinDark: string;
}

/** The crossbow's hold through the attack: lowered for a bolt, raised, braced, kicked. */
const ATTACK_HOLD: readonly CrossbowHold[] = [
  { kind: 'aim', bias: 0.5, kick: 0 },
  { kind: 'aim', bias: 0.15, kick: 0 },
  { kind: 'aim', bias: 0, kick: 1 },
  { kind: 'aim', bias: -0.3, kick: 3 },
];

function holdOf(pose: Pose): CrossbowHold {
  switch (pose.kind) {
    case 'walk':
    case 'idle':
      return { kind: 'aim', bias: 0, kick: 0 };
    case 'attack':
      return ATTACK_HOLD[pose.frame]!;
    case 'hit':
      return { kind: 'aim', bias: -0.4, kick: 2 };
    case 'death':
      return pose.frame === 0 ? { kind: 'hang', angle: 0.9 }
        : pose.frame === 1 ? { kind: 'hang', angle: 1.35 }
        : { kind: 'none' };
  }
}

function rangerRig(pose: Pose, look: Look): RangerRig {
  const pal = PALETTES[look];
  const base = {
    sleeve: sleeveOf(pal),
    cuff: look === 'a' ? ink(pal, 'i') : ink(pal, 'I'),
    skin: ink(pal, 's'),
    skinDark: ink(pal, 'k'),
    hold: holdOf(pose),
  };
  const body = bodyOf(pose);
  const o = (c: Cell): Cell => ({ x: c.x - RANGER_SPRITE.w / 2, y: c.y - RANGER_ORIGIN_ROW });
  if (body.kind === 'lying') return { ...base, shoulder: o({ x: 13, y: GROUND - 6 }) };
  const u = upper(body.figure);
  return { ...base, shoulder: o({ x: NEAR_SHOULDER.x + u.x, y: NEAR_SHOULDER.y + u.y }) };
}

/** The ranger, as a posed hero. */
/**
 * TEMPORARY, until the heroes branch merges: `HeroArt` no longer carries a
 * look, so this hero binds the page's look and stays open to a test that names one.
 */
const rangerGrids = Object.fromEntries(LOOKS.map((l) => [l, memoGrids((pose: Pose, trim: string) => buildRanger(pose, trim, l))])) as Record<Look, (pose: Pose, trim: string) => PixelGrid>;

export const RANGER_ART: HeroArt<RangerRig> & { grid(pose: Pose, trim: string, look?: Look): PixelGrid; rig(pose: Pose, look?: Look): RangerRig } = {
  name: 'ranger',
  sprite: RANGER_SPRITE,
  originRow: RANGER_ORIGIN_ROW,
  grid: (pose: Pose, trim: string, look: Look = lookFor('ranger')) => rangerGrids[look](pose, trim),
  rig: (pose: Pose, look: Look = lookFor('ranger')) => rangerRig(pose, look),
};
