/**
 * The wizard, in profile facing +x, in every pose and in two looks.
 *
 * 32x44 cells, 1.4x the 24x32 he shipped at. The feet stand on the same ground
 * point as before: row 42 is eight rows under the origin row, as row 30 was
 * under row 22. The hitbox is unchanged, so the sprite overhangs it.
 *
 * The two looks differ in design, not only in colour:
 *
 * - **A, the robed mage.** A deep blue robe to the boot tops, sewn with silver
 *   stars, a rope belt with a tassel, a tall pointed hat whose tip bends back
 *   and lags every move, and a long white beard that swings with the step. The
 *   team trim is the hat band and the hem.
 * - **B, the battle-mage.** A violet hood with a long tail, a younger face with
 *   a short dark beard and eyes lit by his own magic, a knee-length coat edged
 *   in leather, a leather pauldron, a bandolier of vials, dark breeches and
 *   tall boots. The team trim is the sash at the waist and its trailing tails.
 *
 * The staff and its arm are not baked: they turn to the aim. The broom he
 * swings with his Focus empty is not baked either. `src/render/wizard-staff.ts`
 * and `src/render/wizard-broom.ts` paint them from the shoulder
 * `WIZARD_ART.rig` gives for each pose.
 *
 * The legs follow the archer's profile stride: both feet swing about a shared
 * centre, and the closed frame keeps three columns of daylight between the
 * boots, so the outline never welds them.
 */

import { makePixelGrid, setPixel, pixelRect, selectiveOutline, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import { memoGrids, type HeroArt } from './hero-art';
import { LOOKS, lookFor, type Look } from './looks';

export const WIZARD_SPRITE = { w: 32, h: 44 } as const;

/** The grid row on the body's origin. The soles stand on row 42, eight below it. */
export const WIZARD_ORIGIN_ROW = 34;

/** The row the soles stand on. */
const GROUND = 42;

/** The ink the selective outline darkens each edge toward. */
const INK = '#0A0A14';

// ── Palettes ───────────────────────────────────────────────────────────────
//
// One letter per tone, three or four tones a material, lit from the upper
// left. The two looks share most letters, so every shared part is drawn once
// and coloured twice. `*` and `#` are the team trim and its shade, filled in
// per call from the trim the caller hands over.

type Palette = Readonly<Record<string, string>>;

const SKIN = { S: '#F0C89A', s: '#D69E6E', k: '#A8704A', K: '#6E4430', e: '#1A1010' };
const LEATHER = { L: '#B07A44', l: '#8A5A30', m: '#5E3C1E', M: '#3A2410' };
const BOOTS = { B: '#6A4A30', b: '#4A321E', n: '#2E1E10', N: '#1A1008' };
/** The light of his magic: the bolt, the orb, a charged hand. */
const ARCANE = { c: '#C8F4FF', C: '#7CC8FF', a: '#4A78F0' };
/** Silver, for the stars on the robe and the vials' stoppers. */
const SILVER = { X: '#E8ECF8', x: '#A8B0CC' };
const GOLD = { g: '#D8B44A', G: '#F4DC84' };

const PALETTES: Record<Look, Palette> = {
  a: {
    ...SKIN, ...LEATHER, ...BOOTS, ...ARCANE, ...SILVER, ...GOLD,
    // Robe and hat: a deep blue that still separates from the forest floor.
    R: '#5A6AD8', r: '#3A46A8', q: '#262E7C', Q: '#161B4E',
    // Beard and hair: white, cooled toward the robe in the shade.
    W: '#F6F6FA', w: '#D2D4E2', v: '#9A9EB8', V: '#666A84',
    // Breeches under the robe: warm grey, never seen but at a lifted hem.
    P: '#6A6480', p: '#4A4458', o: '#343040', O: '#221E2C',
    // Rope belt and tassel.
    T: '#E0CC94', t: '#B49A60', u: '#7E6A3C',
  },
  b: {
    ...SKIN, ...LEATHER, ...BOOTS, ...ARCANE, ...SILVER, ...GOLD,
    // Hood and coat: a violet plum, a value darker than look A's blue.
    R: '#9A62B0', r: '#73428A', q: '#512C66', Q: '#321A44',
    // Short beard and brows: dark brown.
    W: '#6A4A36', w: '#4E3424', v: '#36221A', V: '#24160F',
    // Breeches: slate.
    P: '#6A6E80', p: '#4C5062', o: '#363846', O: '#22242E',
    // The bandolier's vials.
    T: '#E04A6A', t: '#9A2A44', u: '#4ACA7A', U: '#24804A',
  },
};

/** The trim and a shade of it, so a band or a sash can turn a fold. */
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

/** Looks a letter up, failing loudly on a letter the palette lacks: a typo in a stamp. */
function ink(pal: Palette, ch: string): string {
  const c = pal[ch];
  if (!c) throw new Error(`wizard palette has no colour for '${ch}'`);
  return c;
}

/**
 * Stamps letter rows into the grid. `.` is transparent.
 *
 * `shear` slides each row sideways by `shear(dy)` columns, so a beard or a
 * hood tail can swing from a fixed top without being drawn twice.
 */
function stamp(
  g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette,
  shear: (dy: number) => number = () => 0,
): void {
  rows.forEach((row, dy) => {
    const sx = Math.round(shear(dy));
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch !== '.') setPixel(g, x + dx + sx, y + dy, ink(pal, ch));
    }
  });
}

// ── Geometry ─────────────────────────────────────────────────────────────────

/** A point in grid cells. */
interface Cell { readonly x: number; readonly y: number }

/** A three-tone ramp for a limb: the lit edge, the body, the shaded edge. */
interface Ramp { readonly lit: string; readonly body: string; readonly dark: string }

/**
 * A limb from `from` to `to` bending through `mid`, `w` cells thick, lit down
 * its left edge and shaded down its right; a run flatter than 45 degrees is
 * lit on its top edge and shaded on its bottom. Steps along the long axis and
 * lays the brush across it, so it never comes out thinner than `w` however it
 * is angled. The rule is `segment`'s in ../guards/paint.ts. Exported for its
 * test.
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
  // A folded cuff at the top of a tall boot, in the lighter leather.
  if (shaft > 4) {
    pixelRect(g, x, sole - shaft, 4, 1, pal.l!);
    setPixel(g, x, sole - shaft, pal.L!);
  }
  pixelRect(g, x, sole - 1, 5, 1, pal.b!);
  setPixel(g, x, sole - 1, pal.B!);
  setPixel(g, x + 4, sole - 1, pal.n!);
  pixelRect(g, x, sole, 5, 1, pal.N!);
}

// ── The figure: where everything is in a pose ─────────────────────────────────

/** One leg: the hip it hangs from, where the ankle is, and how far the knee bends forward. */
interface Leg { readonly hip: Cell; readonly ankle: Cell; readonly knee: number }

/** How the eye is drawn. */
type Eye = 'open' | 'shut' | 'wince';

/** What the free hand holds: nothing, a gathering spark, or the bolt leaving it. */
type Spell = 'none' | 'spark' | 'flare' | 'burst';

/** Everything that moves between poses, as numbers. The painters below read only this. */
interface Figure {
  /** Rows the whole upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the head and shoulders sit forward of the hips; negative leans back. */
  readonly lean: number;
  readonly back: Leg;
  readonly front: Leg;
  /** The free (far) hand, from the far shoulder. */
  readonly hand: Cell;
  /** The free arm's elbow, from the far shoulder. */
  readonly elbow: Cell;
  /** Columns the hem trails behind its rest line. */
  readonly sway: number;
  /**
   * Columns the loose ends lag: the hat's tip and the beard on look A, the
   * hood's tail and the sash tails on look B. Positive trails back.
   */
  readonly flop: number;
  /** Rows the chest rises on a breath. */
  readonly breath: number;
  readonly eye: Eye;
  /** Columns the head sits back of the shoulders, for a recoil. */
  readonly headBack: number;
  /** The light in the free hand. */
  readonly spell: Spell;
  /** Columns the staff's grip reaches past rest: the thrust of a cast. */
  readonly thrust: number;
}

/** Hip row, standing. */
const HIP_Y = 31;
/** Where the hips sit, standing, as the two legs' tops. */
const HIP_BACK = 14;
const HIP_FRONT = 18;
/** Where the feet stand at rest in the walk, and how far each throws. */
const STANCE_BACK = 10;
const STANCE_FRONT = 22;
const THROW = 2;
const SHIN_W = 3;

/** The ankle row on the ground. */
const ANKLE_Y = GROUND - 2;

/**
 * The walk, frame by frame. Contact at 0 and 3, where the body is lowest; the
 * moving foot lifts as it comes through. The loose ends lag the bob by a frame.
 */
const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 2, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 2, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;
const WALK_FLOP = [1, 2, 1, 1, 2, 1] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  const backX = STANCE_BACK - swing, frontX = STANCE_FRONT + swing;
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  return {
    drop, lean: 1, breath: 0, eye: 'open', headBack: 0, spell: 'none', thrust: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y + drop }, ankle: { x: backX, y: ANKLE_Y - liftB }, knee: liftB },
    front: { hip: { x: HIP_FRONT, y: HIP_Y + drop }, ankle: { x: frontX, y: ANKLE_Y - liftF }, knee: liftF },
    // The free arm swings against the leading leg.
    hand: { x: swing * 2, y: 9 },
    elbow: { x: swing, y: 5 },
    sway: -Math.round(WALK_SWING[(f + 5) % 6]! * 2),
    flop: WALK_FLOP[f],
  };
}

/** Feet in the idle stance: closer than the walk's rest, with three columns of daylight. */
const IDLE_BACK = 12;
const IDLE_FRONT = 20;

function idleFigure(f: IdleFrame): Figure {
  // In, held, out, rest. The chest rises a row on the in-breath, the loose
  // ends settle a column behind it, and the eye shuts on the last frame.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    drop: 0, lean: 0, breath, eye: f === 3 ? 'shut' : 'open', headBack: 0, spell: 'none', thrust: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: IDLE_BACK, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: IDLE_FRONT, y: ANKLE_Y }, knee: 0 },
    hand: { x: 1, y: 9 }, elbow: { x: 0, y: 5 },
    sway: f === 2 ? 1 : 0,
    flop: [0, 1, 2, 1][f]!,
  };
}

/**
 * The cast, as the body: the free hand gathers the bolt behind his back,
 * draws it further back as he leans away, holds it at the shoulder, then
 * throws it forward over the staff arm as he lunges.
 */
function attackFigure(f: AttackFrame): Figure {
  const hands: readonly Cell[] = [{ x: -4, y: 6 }, { x: -7, y: 3 }, { x: -7, y: -1 }, { x: 11, y: -3 }];
  const elbows: readonly Cell[] = [{ x: -2, y: 4 }, { x: -4, y: 3 }, { x: -4, y: 1 }, { x: 6, y: -1 }];
  const spells: readonly Spell[] = ['spark', 'flare', 'flare', 'burst'];
  return {
    drop: [1, 0, 0, 1][f]!, lean: [-1, -1, 0, 2][f]!, breath: f === 2 ? 1 : 0, eye: 'open', headBack: 0,
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 9, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 23, y: ANKLE_Y }, knee: f === 3 ? 2 : 1 },
    hand: hands[f]!, elbow: elbows[f]!,
    sway: [0, 1, 1, 3][f]!, flop: [0, 1, 1, 3][f]!,
    spell: spells[f]!, thrust: f === 3 ? 3 : 0,
  };
}

/** The recoil: head snapped back, shoulders behind the hips, the front foot off the ground. */
const HIT_FIGURE: Figure = {
  drop: 0, lean: -2, breath: 0, eye: 'wince', headBack: 1, spell: 'none', thrust: -1,
  back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: 11, y: ANKLE_Y }, knee: 0 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: 22, y: ANKLE_Y - 2 }, knee: 2 },
  hand: { x: -4, y: 4 }, elbow: { x: -2, y: 3 },
  sway: 3, flop: -2,
};

/** The first death frame: the knees go, the body sags, the eyes shut. */
const BUCKLE_FIGURE: Figure = {
  drop: 4, lean: -1, breath: 0, eye: 'shut', headBack: 1, spell: 'none', thrust: 0,
  back: { hip: { x: HIP_BACK, y: HIP_Y + 4 }, ankle: { x: 11, y: ANKLE_Y }, knee: 3 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 4 }, ankle: { x: 21, y: ANKLE_Y }, knee: 4 },
  hand: { x: -1, y: 8 }, elbow: { x: -1, y: 5 },
  sway: 2, flop: 3,
};

/** Kneeling and toppling back: the second death frame. */
const KNEEL_FIGURE: Figure = {
  drop: 8, lean: -3, breath: 0, eye: 'shut', headBack: 1, spell: 'none', thrust: 0,
  back: { hip: { x: HIP_BACK, y: HIP_Y + 8 }, ankle: { x: 9, y: ANKLE_Y }, knee: 5 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 8 }, ankle: { x: 22, y: ANKLE_Y }, knee: 6 },
  hand: { x: -5, y: 5 }, elbow: { x: -3, y: 3 },
  sway: 4, flop: 4,
};

// ── Look A: the robed mage ──────────────────────────────────────────────────

/**
 * The face under the brim, from the back of the white hair to the tip of the
 * nose. A bushy brow over the eye, a long nose off the front edge, the skin
 * given more rows than the brim's shadow.
 */
const FACE_A = [
  'vwwwkssWWWW...',
  'vwwwksSSeSSs..',
  'vwwksSSSSSSSS.',
  'vwwkksSSSSSsSk',
  '.vwwwksSSSkk..',
];
/** Where FACE_A's eye cell sits within it. */
const FACE_A_EYE: Cell = { x: 8, y: 1 };
/** The top-left of FACE_A, standing. */
const FACE_A_AT: Cell = { x: 12, y: 14 };

/**
 * The beard, from the moustache down to its point, hanging in front of the
 * chest: lit down its left, shaded down its right, strands picked out in the
 * mid tone. Its top row sits under the nose.
 */
const BEARD_A = [
  '..wWWWWWWw.',
  '.wWWWwwwwvv',
  '.wWWwwwwwvv',
  '.wWwwvwwwvv',
  '..wWwwwvwv.',
  '..wWwvwwvv.',
  '...wwwwvv..',
  '...wWwvvv..',
  '....wwvv...',
  '....wvv....',
  '.....vv....',
];
/** The beard's top-left, standing. */
const BEARD_A_AT: Cell = { x: 15, y: 19 };

function paintBeardA(g: PixelGrid, at: Cell, flop: number, pal: Palette): void {
  // The point lags the jaw: the lower the row, the further it swings.
  stamp(g, BEARD_A, BEARD_A_AT.x + at.x, BEARD_A_AT.y + at.y, pal, (dy) => (-flop * dy) / 8);
  // The moustache, sweeping down from under the nose over the beard's top.
  pixelRect(g, at.x + 20, at.y + 18, 5, 1, pal.W!);
  setPixel(g, at.x + 24, at.y + 18, pal.v!);
}

/**
 * The tall hat: a brim projecting fore and aft, a band of trim, and a cone
 * leaning back whose tip bends further back still and lags every move by
 * `flop` columns. Drawn procedurally so the bend can move.
 */
function paintHatA(g: PixelGrid, at: Cell, flop: number, pal: Palette): void {
  const CONE_ROWS = 10;
  for (let r = 0; r < CONE_ROWS; r++) {
    const k = r / (CONE_ROWS - 1); // 0 at the band, 1 at the tip
    const w = Math.max(2, Math.round(10 - 8 * k));
    const centre = 16 - 5 * Math.pow(k, 1.4) - (2 + flop) * k * k * k;
    const x0 = at.x + Math.round(centre - w / 2);
    const y = at.y + 9 - r;
    pixelRect(g, x0, y, w, 1, pal.r!);
    setPixel(g, x0, y, pal.R!);
    if (w > 4) setPixel(g, x0 + 1, y, pal.R!);
    setPixel(g, x0 + w - 1, y, pal.q!);
    if (w > 5) setPixel(g, x0 + w - 2, y, pal.q!);
    if (w > 7) setPixel(g, x0 + w - 1, y, pal.Q!);
    // A crease running up the cone from the band, the cloth folding as it bends.
    if (r >= 2 && r <= 6 && w > 4) setPixel(g, x0 + Math.round(w * 0.55), y, pal.q!);
  }
  // The tip droops over the bend, two cells so it survives the scale.
  const tipK = 1;
  const tipX = at.x + Math.round(16 - 5 - (2 + flop) * tipK) - 2;
  pixelRect(g, tipX, at.y + 1, 2, 1, pal.r!);
  setPixel(g, tipX, at.y + 2, pal.q!);
  setPixel(g, tipX + 1, at.y + 2, pal.Q!);
  // A silver star on the cone.
  star(g, at.x + 14, at.y + 5, pal);
  // The band, the team trim: a lit row over a shaded one.
  pixelRect(g, at.x + 11, at.y + 10, 10, 1, pal['*']!);
  pixelRect(g, at.x + 11, at.y + 11, 10, 1, pal['#']!);
  // The brim: lit along the top, its underside in shadow, both ends drooping.
  pixelRect(g, at.x + 8, at.y + 12, 17, 1, pal.r!);
  pixelRect(g, at.x + 8, at.y + 12, 4, 1, pal.R!);
  pixelRect(g, at.x + 7, at.y + 13, 3, 1, pal.q!);
  pixelRect(g, at.x + 10, at.y + 13, 13, 1, pal.Q!);
  pixelRect(g, at.x + 23, at.y + 13, 3, 1, pal.q!);
}

/** A four-pointed silver star, three cells across, its centre bright. */
function star(g: PixelGrid, cx: number, cy: number, pal: Palette): void {
  setPixel(g, cx, cy - 1, pal.x!);
  setPixel(g, cx - 1, cy, pal.x!);
  setPixel(g, cx + 1, cy, pal.x!);
  setPixel(g, cx, cy + 1, pal.x!);
  setPixel(g, cx, cy, pal.X!);
}

/** The robe's top, standing: shoulders to belt. */
const ROBE_TOP = 20;
/** The belt row and the hem row, standing. */
const BELT_Y = 29;
const HEM_A = 37;

/**
 * Look A's robe: shoulders to the boot tops. The torso rides the upper body;
 * the skirt flares from the belt to a hem that carries the full sway at the
 * back and half of it at the front, so it reads as cloth being walked in.
 */
function paintRobeA(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  // Torso: a slight chest, the back lit.
  for (let y = ROBE_TOP; y <= BELT_Y; y++) {
    const t = (y - ROBE_TOP) / (BELT_Y - ROBE_TOP);
    const back = 10 - (t > 0.3 ? 1 : 0) + u.x;
    const front = 21 + (t > 0.2 && t < 0.8 ? 1 : 0) + u.x;
    const yy = y + u.y;
    pixelRect(g, back, yy, front - back + 1, 1, pal.r!);
    setPixel(g, back, yy, pal.R!);
    setPixel(g, back + 1, yy, pal.R!);
    pixelRect(g, front - 2, yy, 3, 1, pal.q!);
  }
  // The shoulder line catches the light.
  pixelRect(g, 11 + u.x, ROBE_TOP + u.y, 9, 1, pal.R!);
  // Skirt: from the belt to the hem, its top riding the upper body and its hem
  // pooling on the ground when he sinks.
  const top = BELT_Y + 1 + u.y;
  const hem = Math.min(GROUND - 1, HEM_A + Math.max(0, f.drop - 1));
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / Math.max(1, hem - top);
    const lag = u.x * (1 - t);
    const back = Math.round(9 - 4 * t - f.sway * t + lag);
    const front = Math.round(22 + 3 * t - (f.sway * t) / 2 + lag);
    pixelRect(g, back, y, front - back + 1, 1, pal.r!);
    setPixel(g, back, y, pal.R!);
    if (t < 0.6) setPixel(g, back + 1, y, pal.R!);
    pixelRect(g, front - 2, y, 3, 1, pal.q!);
    setPixel(g, front, y, pal.Q!);
    // Two folds, carried by the sway so they travel with the cloth.
    if (t > 0.15) {
      setPixel(g, Math.round(back + (front - back) * 0.3), y, pal.q!);
      setPixel(g, Math.round(back + (front - back) * 0.62), y, t > 0.5 ? pal.Q! : pal.q!);
    }
    // The hem, the team trim: a lit row over a shaded one.
    if (y >= hem - 1) pixelRect(g, back, y, front - back + 1, 1, y === hem ? pal['#']! : pal['*']!);
  }
  // Stars stitched to the cloth, riding the sway with it.
  const s = (t: number): number => Math.round(-f.sway * t);
  star(g, 13 + u.x, 23 + u.y, pal);
  star(g, 12 + s(0.4), Math.min(hem - 3, 33 + Math.max(0, u.y)), pal);
  star(g, 18 + s(0.7), Math.min(hem - 3, 35 + Math.max(0, u.y)), pal);
}

/** Look A's rope belt, knotted at the front, a tassel hanging off the knot and swinging. */
function paintBeltA(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  const y = BELT_Y + u.y;
  pixelRect(g, 9 + u.x, y, 14, 1, pal.t!);
  for (let x = 9; x < 23; x += 2) setPixel(g, x + u.x, y, pal.T!);
  pixelRect(g, 9 + u.x, y + 1, 14, 1, pal.u!);
  // The knot and the tassel, two cells wide.
  const kx = 20 + u.x;
  pixelRect(g, kx, y - 1, 2, 3, pal.T!);
  const swing = Math.round(f.sway / 2);
  for (let i = 0; i < 4; i++) pixelRect(g, kx - Math.round((swing * i) / 3), y + 2 + i, 2, 1, i === 3 ? pal.u! : pal.t!);
}

// ── Look B: the battle-mage ─────────────────────────────────────────────────

/**
 * The hood, facing +x: a cowl with its opening forward, the face in its
 * shadow. The eye is lit by his own magic, so it reads out of the dark. The
 * tail is drawn separately so it can lag.
 */
const HOOD_B = [
  '.....rrrrq.......',
  '...rRRRRrrrq.....',
  '..rRRrrrrrrrq....',
  '.rRRrrrrrrRRqq...',
  '.rRrrrrrrRQKKkq..',
  '.rRrrrrrRQKkcsSs.',
  '.qrrrrrrRQKksSSSs',
  '.qrrrrrrRQKksSSk.',
  '..qrrrrrRQvwsKs..',
  '..qqrrrrRQvwwwv..',
  '...qqqrrqQQvwv...',
];
const HOOD_B_EYE: Cell = { x: 12, y: 5 };
const HOOD_B_AT: Cell = { x: 11, y: 9 };

/** The capelet the hood falls into, over both shoulders, leather-edged. */
function paintMantleB(g: PixelGrid, u: Cell, pal: Palette): void {
  for (let i = 0; i < 6; i++) {
    const y = 19 + i + u.y;
    const back = 9 - (i > 2 ? 1 : 0) + u.x, front = 21 + Math.min(i, 2) + u.x;
    pixelRect(g, back, y, front - back + 1, 1, pal.r!);
    setPixel(g, back, y, pal.R!);
    setPixel(g, back + 1, y, pal.R!);
    pixelRect(g, front - 1, y, 2, 1, pal.q!);
    if (i === 5) pixelRect(g, back, y, front - back + 1, 1, pal.l!);
  }
}

/** The hood's tail, from the crown down the back, lagging by the flop. */
function paintHoodTailB(g: PixelGrid, u: Cell, flop: number, pal: Palette): void {
  for (let i = 0; i < 11; i++) {
    const k = i / 10;
    const x = Math.round(11 - 3 * k - (1 + flop) * k * k) + u.x;
    const y = 11 + i + u.y;
    const w = i < 7 ? 3 : 2;
    pixelRect(g, x, y, w, 1, pal.q!);
    setPixel(g, x, y, pal.r!);
    if (i === 10) pixelRect(g, x, y, w, 1, pal.Q!);
  }
}

/** Look B's coat: torso and a skirt to the knee, the front edge and hem bound in leather. */
function paintCoatB(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  for (let y = ROBE_TOP + 4; y <= BELT_Y; y++) {
    const yy = y + u.y;
    const back = 10 + u.x, front = 21 + u.x;
    pixelRect(g, back, yy, front - back + 1, 1, pal.q!);
    setPixel(g, back, yy, pal.r!);
    setPixel(g, back + 1, yy, pal.r!);
    pixelRect(g, front - 2, yy, 2, 1, pal.Q!);
    // The coat's front edge, bound in leather.
    setPixel(g, front, yy, pal.l!);
  }
  const top = BELT_Y + 2 + u.y;
  const hem = 34 + Math.max(0, Math.round(f.drop / 2));
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / Math.max(1, hem - top);
    const lag = u.x * (1 - t);
    const back = Math.round(9 - 2 * t - f.sway * t + lag);
    const front = Math.round(21 + 2 * t - (f.sway * t) / 2 + lag);
    pixelRect(g, back, y, front - back + 1, 1, pal.q!);
    setPixel(g, back, y, pal.r!);
    pixelRect(g, front - 2, y, 2, 1, pal.Q!);
    setPixel(g, front, y, pal.l!);
    // The vent up the back of the skirt, carried by the sway.
    if (t > 0.3) setPixel(g, Math.round(back + (front - back) * 0.4), y, pal.Q!);
    if (t > 0.3 && t < 0.8) setPixel(g, Math.round(back + (front - back) * 0.4) - 1, y, pal.r!);
    if (y === hem) {
      pixelRect(g, back, y, front - back + 1, 1, pal.l!);
      setPixel(g, back, y, pal.L!);
    }
  }
}

/** The belt and the sash, the team trim, knotted at the back with two tails that trail. */
function paintSashB(g: PixelGrid, f: Figure, pal: Palette): void {
  const u = upper(f);
  const y = BELT_Y + u.y;
  pixelRect(g, 9 + u.x, y, 14, 1, pal['*']!);
  pixelRect(g, 9 + u.x, y + 1, 14, 1, pal['#']!);
  // Two tails off the knot at the back, the longer one lagging further.
  for (let i = 0; i < 4; i++) {
    const lag = Math.round(((f.flop + 1) * i) / 3);
    if (i < 4) pixelRect(g, 10 - Math.round(lag / 2) + u.x, y + 2 + i, 2, 1, pal['#']!);
    if (i < 4) pixelRect(g, 8 - lag + u.x, y + 2 + i, 2, 1, i === 3 ? pal['#']! : pal['*']!);
  }
  // The buckle of the sword belt under it, on the front.
  pixelRect(g, 18 + u.x, y, 2, 2, pal.g!);
  setPixel(g, 18 + u.x, y, pal.G!);
}

/** The leather bandolier across the chest, with two vials and a pouch on it. */
function paintBandolierB(g: PixelGrid, u: Cell, pal: Palette): void {
  for (let i = 0; i <= 8; i++) {
    const x = 20 - i + u.x, y = 21 + i + u.y;
    pixelRect(g, x, y, 2, 1, pal.m!);
    setPixel(g, x, y, pal.l!);
  }
  // A red vial and a green one, each with a silver stopper.
  const vial = (x: number, y: number, lit: string, dark: string): void => {
    setPixel(g, x, y, pal.x!);
    setPixel(g, x + 1, y, pal.X!);
    pixelRect(g, x, y + 1, 2, 2, lit);
    setPixel(g, x + 1, y + 2, dark);
  };
  vial(17 + u.x, 22 + u.y, pal.T!, pal.t!);
  vial(14 + u.x, 25 + u.y, pal.u!, pal.U!);
}

/** The leather pauldron over the near shoulder: two lapped plates and a brass rivet. */
const PAULDRON_B = [
  '.LLLLl.',
  'LLllllm',
  'lllllmM',
  '.lLLLlm',
  '.llllmM',
  '..mmmM.',
];

function paintPauldronB(g: PixelGrid, u: Cell, pal: Palette): void {
  const x = 15 + u.x, y = 19 + u.y;
  stamp(g, PAULDRON_B, x, y, pal);
  setPixel(g, x + 3, y + 1, pal.G!);
  setPixel(g, x + 4, y + 4, pal.g!);
}

// ── Painting a figure ───────────────────────────────────────────────────────

/** The far shoulder, standing, before lean and drop. */
const SHOULDER: Cell = { x: 12, y: 22 };
/** The near shoulder, where the live staff arm starts, standing. */
const STAFF_SHOULDER: Cell = { x: 18, y: 22 };

/** The upper body's offset in a figure: its drop, its lean and its breath. */
const upper = (f: Figure): Cell => ({ x: f.lean, y: f.drop - f.breath });

/** The free arm's sleeve, in the far value so it never merges with the torso. */
function sleeveRamp(pal: Palette): Ramp {
  return { lit: pal.r!, body: pal.q!, dark: pal.Q! };
}

function paintFigure(g: PixelGrid, f: Figure, look: Look, pal: Palette): void {
  const u = upper(f);
  const legLit: Ramp = { lit: pal.P!, body: pal.p!, dark: pal.o! };
  const farLeg: Ramp = { lit: pal.p!, body: pal.o!, dark: pal.O! };

  // ---- behind the body ----------------------------------------------------
  if (look === 'b') paintHoodTailB(g, u, f.flop, pal);

  // The free arm, behind the torso unless it is thrown forward past it.
  const sh = { x: SHOULDER.x + u.x, y: SHOULDER.y + u.y };
  const el = { x: sh.x + f.elbow.x, y: sh.y + f.elbow.y };
  const hd = { x: sh.x + f.hand.x, y: sh.y + f.hand.y };
  const armInFront = f.hand.x > 6;
  const paintFreeArm = (): void => {
    limb(g, sh, el, hd, look === 'a' ? 4 : 3, sleeveRamp(pal));
    // A wide cuff for the robe, a leather bracer for the coat.
    if (look === 'a') pixelRect(g, hd.x - 2, hd.y - 1, 4, 2, pal.q!);
    else pixelRect(g, hd.x - 1, hd.y - 1, 3, 2, pal.l!);
    pixelRect(g, hd.x - 1, hd.y + 1, 2, 2, pal.s!);
    setPixel(g, hd.x - 1, hd.y + 1, pal.S!);
  };
  if (!armInFront) paintFreeArm();

  paintLeg(g, f.back, farLeg, look, pal);
  paintLeg(g, f.front, legLit, look, pal);

  // ---- body ---------------------------------------------------------------
  if (look === 'a') {
    paintRobeA(g, f, pal);
    paintBeltA(g, f, pal);
  } else {
    paintCoatB(g, f, pal);
    paintMantleB(g, u, pal);
    paintBandolierB(g, u, pal);
    paintSashB(g, f, pal);
  }

  // ---- head ---------------------------------------------------------------
  const head = { x: u.x - f.headBack, y: u.y };
  if (look === 'a') {
    stamp(g, FACE_A, FACE_A_AT.x + head.x, FACE_A_AT.y + head.y, pal);
    if (f.eye !== 'open') {
      const ex = FACE_A_AT.x + FACE_A_EYE.x + head.x, ey = FACE_A_AT.y + FACE_A_EYE.y + head.y;
      pixelRect(g, ex - 1, ey, 2, 1, f.eye === 'shut' ? pal.k! : pal.K!);
    }
    paintBeardA(g, head, f.flop, pal);
    paintHatA(g, { x: head.x - Math.max(0, f.headBack), y: head.y }, f.flop, pal);
  } else {
    stamp(g, HOOD_B, HOOD_B_AT.x + head.x, HOOD_B_AT.y + head.y, pal);
    if (f.eye !== 'open') {
      const ex = HOOD_B_AT.x + HOOD_B_EYE.x + head.x, ey = HOOD_B_AT.y + HOOD_B_EYE.y + head.y;
      pixelRect(g, ex - 1, ey, 2, 1, f.eye === 'shut' ? pal.k! : pal.K!);
    }
  }

  if (armInFront) paintFreeArm();
  paintSpell(g, hd, f.spell, pal);

  // The near shoulder, which the live staff arm leaves from.
  if (look === 'a') {
    pixelRect(g, STAFF_SHOULDER.x + u.x - 2, STAFF_SHOULDER.y + u.y - 2, 4, 3, pal.r!);
    pixelRect(g, STAFF_SHOULDER.x + u.x - 2, STAFF_SHOULDER.y + u.y - 2, 3, 1, pal.R!);
  } else {
    paintPauldronB(g, u, pal);
  }
}

/** The light in the free hand, centred on the palm. */
function paintSpell(g: PixelGrid, hand: Cell, spell: Spell, pal: Palette): void {
  const cx = hand.x, cy = hand.y + 1;
  switch (spell) {
    case 'none':
      return;
    case 'spark':
      pixelRect(g, cx, cy - 1, 2, 2, pal.C!);
      setPixel(g, cx, cy - 1, pal.c!);
      return;
    case 'flare':
      pixelRect(g, cx - 1, cy - 2, 4, 4, pal.C!);
      pixelRect(g, cx, cy - 1, 2, 2, pal.c!);
      setPixel(g, cx - 1, cy - 2, pal.a!);
      setPixel(g, cx + 2, cy + 1, pal.a!);
      return;
    case 'burst':
      // A star of light thrown off the palm along the cast.
      pixelRect(g, cx, cy - 2, 2, 5, pal.C!);
      pixelRect(g, cx - 2, cy - 1, 6, 2, pal.C!);
      pixelRect(g, cx + 1, cy - 1, 4, 2, pal.c!);
      pixelRect(g, cx + 4, cy - 1, 2, 2, pal.a!);
      return;
  }
}

function paintLeg(g: PixelGrid, leg: Leg, ramp: Ramp, look: Look, pal: Palette): void {
  const knee = {
    x: Math.round((leg.hip.x + leg.ankle.x) / 2) + leg.knee,
    y: Math.round((leg.hip.y + leg.ankle.y) / 2),
  };
  limb(g, leg.hip, knee, { x: leg.ankle.x, y: leg.ankle.y - 1 }, SHIN_W, ramp);
  boot(g, leg.ankle.x - 1, leg.ankle.y + 2, look === 'b' ? 5 : 3, pal);
}

// ── Lying down ───────────────────────────────────────────────────────────────

/** A column of cloth from `top` to `bottom`, lit on its top cell, shaded on its last. */
function column(g: PixelGrid, x: number, top: number, bottom: number, lit: string, body: string, dark: string): void {
  pixelRect(g, x, top, 1, bottom - top + 1, body);
  setPixel(g, x, top, lit);
  setPixel(g, x, bottom, dark);
}

/** Whether a dead body has come to rest, or is still settling with the staff in the air. */
type Rest = 'falling' | 'settled';

/**
 * The last two death frames: on his back, head to the left, knees drawn up
 * so the whole of him fits the 32 columns, his face turned up. Drawn in place
 * rather than turned from the standing figure, which comes out half a body
 * thick on its back. The third frame lies a row off the ground with the staff
 * falling behind him and the arm flung up; the fourth lies on it, the arm
 * fallen across him and the staff across his legs.
 */
function paintLying(g: PixelGrid, look: Look, pal: Palette, rest: Rest): void {
  const F = GROUND - (rest === 'settled' ? 0 : 1);
  paintDroppedStaff(g, look, F, rest, pal);

  // The legs: knees up, the boots flat on the ground.
  const farLeg: Ramp = { lit: pal.p!, body: pal.o!, dark: pal.O! };
  const nearLeg: Ramp = { lit: pal.P!, body: pal.p!, dark: pal.o! };
  limb(g, { x: 24, y: F - 3 }, { x: 27, y: F - 11 }, { x: 30, y: F - 3 }, SHIN_W, farLeg);
  boot(g, 28, F, look === 'b' ? 5 : 3, pal);
  limb(g, { x: 23, y: F - 4 }, { x: 26, y: F - 12 }, { x: 28, y: F - 3 }, SHIN_W, nearLeg);
  boot(g, 26, F, look === 'b' ? 6 : 3, pal);

  // The free arm flung up on the impact, rising from behind his chest.
  if (rest === 'falling') {
    const hand = { x: 22, y: F - 16 };
    limb(g, { x: 20, y: F - 4 }, { x: 21, y: F - 10 }, hand, 3, sleeveRamp(pal));
    pixelRect(g, hand.x - 1, hand.y - 1, 3, 3, pal.s!);
    setPixel(g, hand.x - 1, hand.y - 1, pal.S!);
  }

  if (look === 'a') paintLyingA(g, pal, F);
  else paintLyingB(g, pal, F);

  // Once he is still, the hand lies on his belly.
  if (rest === 'settled') {
    pixelRect(g, 23, F - 9, 3, 2, pal.s!);
    pixelRect(g, 23, F - 9, 2, 1, pal.S!);
    pixelRect(g, 22, F - 8, 1, 2, look === 'a' ? pal.q! : pal.l!);
  }
}

/** Look A on his back: the hat still on, lying along the ground past his head, the beard heaped on his chest. */
function paintLyingA(g: PixelGrid, pal: Palette, F: number): void {
  // The cone, lying on its side, its tip flopped flat; a star on its flank.
  for (let x = 0; x <= 7; x++) column(g, x, F - Math.round(1 + x), F, pal.R!, pal.r!, pal.Q!);
  for (let x = 3; x <= 7; x++) pixelRect(g, x, F - 2, 1, 2, pal.q!);
  star(g, 5, F - 4, pal);
  // The band, then the brim standing on edge.
  column(g, 8, F - 9, F, pal['*']!, pal['*']!, pal['#']!);
  column(g, 9, F - 9, F, pal['#']!, pal['#']!, pal['#']!);
  column(g, 10, F - 12, F, pal.R!, pal.r!, pal.q!);
  column(g, 11, F - 11, F, pal.r!, pal.Q!, pal.Q!);
  // The robe, from the shoulders to the hips.
  for (let x = 17; x <= 25; x++) column(g, x, F - 7, F, pal.R!, pal.r!, pal.q!);
  pixelRect(g, 17, F - 2, 9, 2, pal.q!);
  star(g, 21, F - 2, pal);
  column(g, 24, F - 7, F, pal.T!, pal.t!, pal.u!);
  column(g, 25, F - 7, F, pal.t!, pal.u!, pal.u!);
  // White hair spread on the ground under the head.
  pixelRect(g, 12, F - 2, 6, 3, pal.w!);
  pixelRect(g, 12, F, 6, 1, pal.v!);
  pixelRect(g, 12, F - 2, 2, 1, pal.W!);
  // The face, turned up: brow, shut eye, the nose the highest point.
  pixelRect(g, 12, F - 6, 6, 4, pal.S!);
  pixelRect(g, 12, F - 3, 6, 1, pal.s!);
  pixelRect(g, 12, F - 7, 3, 1, pal.W!);
  pixelRect(g, 13, F - 5, 2, 1, pal.k!);
  pixelRect(g, 15, F - 9, 2, 3, pal.S!);
  setPixel(g, 16, F - 9, pal.s!);
  setPixel(g, 16, F - 7, pal.k!);
  // The beard heaped on the chest and spilling off it.
  const beard: readonly (readonly [number, number])[] = [[17, 8], [18, 9], [19, 9], [20, 9], [21, 8], [22, 7], [23, 6]];
  for (const [x, top] of beard) column(g, x, F - top, F - 3, pal.W!, pal.w!, pal.v!);
  for (const x of [19, 21]) setPixel(g, x, F - 6, pal.v!);
  pixelRect(g, 17, F - 8, 2, 1, pal.W!);
  // The skirt, draped from his hips over his knees to the trimmed hem.
  for (let x = 25; x <= 28; x++) {
    const top = F - 7 - Math.round((x - 25) * 1.7);
    column(g, x, top, F - 1, pal.R!, pal.r!, pal.q!);
  }
  star(g, 27, F - 6, pal);
  column(g, 29, F - 12, F - 6, pal['*']!, pal['*']!, pal['*']!);
  column(g, 30, F - 11, F - 6, pal['#']!, pal['#']!, pal['#']!);
}

/** Look B on his back: the hood still up, its tail along the ground, the coat open over the knees. */
function paintLyingB(g: PixelGrid, pal: Palette, F: number): void {
  // The hood's tail, flat on the ground behind his head, then the cowl.
  pixelRect(g, 0, F - 1, 4, 2, pal.q!);
  setPixel(g, 0, F - 1, pal.r!);
  for (let x = 2; x <= 13; x++) {
    const top = F - Math.round(7 * Math.pow(Math.sin(((x - 1) / 13) * Math.PI), 0.6));
    column(g, x, top, F, pal.R!, pal.r!, pal.q!);
    if (x < 9 && x > 2) setPixel(g, x, top + 1, pal.R!);
  }
  // The face inside the opening, turned up: shadow, shut eye, nose, short dark beard.
  pixelRect(g, 10, F - 7, 3, 7, pal.K!);
  pixelRect(g, 11, F - 6, 6, 5, pal.S!);
  pixelRect(g, 11, F - 2, 6, 1, pal.s!);
  pixelRect(g, 12, F - 5, 2, 1, pal.k!);
  pixelRect(g, 14, F - 8, 2, 2, pal.S!);
  setPixel(g, 15, F - 8, pal.s!);
  pixelRect(g, 16, F - 6, 2, 5, pal.w!);
  setPixel(g, 16, F - 6, pal.W!);
  // The mantle over the shoulders, the coat below it, the sash, the bandolier.
  for (let x = 18; x <= 21; x++) column(g, x, F - 8, F, pal.R!, pal.r!, pal.q!);
  column(g, 21, F - 8, F, pal.l!, pal.l!, pal.m!);
  for (let x = 22; x <= 25; x++) column(g, x, F - 7, F, pal.r!, pal.q!, pal.Q!);
  column(g, 24, F - 7, F, pal['*']!, pal['*']!, pal['#']!);
  column(g, 25, F - 7, F, pal['#']!, pal['#']!, pal['#']!);
  for (let i = 0; i < 6; i++) pixelRect(g, 17 + i, F - 1 - i, 2, 1, pal.m!);
  pixelRect(g, 20, F - 5, 2, 2, pal.u!);
  setPixel(g, 20, F - 5, pal.x!);
  // The pauldron, a hump of leather on the near shoulder.
  pixelRect(g, 17, F - 10, 4, 3, pal.l!);
  pixelRect(g, 17, F - 10, 3, 1, pal.L!);
  setPixel(g, 19, F - 9, pal.G!);
  // The coat's skirt over the thighs, bound in leather at the hem.
  for (let x = 26; x <= 27; x++) column(g, x, F - 8 - (x - 26) * 2, F - 2, pal.r!, pal.q!, pal.Q!);
  column(g, 28, F - 11, F - 5, pal.l!, pal.l!, pal.m!);
}

/** The staff, falling behind him on the third frame and fallen across his legs on the fourth. */
function paintDroppedStaff(g: PixelGrid, look: Look, floor: number, rest: Rest, pal: Palette): void {
  const wood = STAFF_WOOD[look];
  const settled = rest === 'settled';
  const from: Cell = settled ? { x: 2, y: floor } : { x: 12, y: floor - 1 };
  const to: Cell = settled ? { x: 29, y: floor - 8 } : { x: 27, y: floor - 18 };
  const n = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  for (let i = 0; i <= n; i++) {
    const x = Math.round(from.x + ((to.x - from.x) * i) / n);
    const y = Math.round(from.y + ((to.y - from.y) * i) / n);
    pixelRect(g, x, y, 2, 1, wood.body);
    setPixel(g, x, y - 1, wood.lit);
    setPixel(g, x + 1, y + 1, wood.dark);
  }
  // The orb or crystal at the head, its light gone dim.
  pixelRect(g, to.x - 1, to.y - 2, 4, 4, pal.a!);
  pixelRect(g, to.x - 1, to.y - 2, 2, 2, pal.C!);
}

// ── The staff, as the body hands it over ─────────────────────────────────────

/** The staff's wood, per look: A carries a pale gnarled oak, B a dark iron-shod rod. */
const STAFF_WOOD: Record<Look, { readonly lit: string; readonly body: string; readonly dark: string }> = {
  a: { lit: '#C89A5A', body: '#8E6432', dark: '#5A3C1C' },
  b: { lit: '#6A5A64', body: '#3E323A', dark: '#221A20' },
};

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

function buildWizard(pose: Pose, trim: string, look: Look): PixelGrid {
  const pal = withTrim(PALETTES[look], trim);
  const g = makePixelGrid(WIZARD_SPRITE.w, WIZARD_SPRITE.h);
  const fig = figureOf(pose);
  if (fig === 'lying' || fig === 'settled') paintLying(g, look, pal, fig === 'settled' ? 'settled' : 'falling');
  else paintFigure(g, fig, look, pal);
  return selectiveOutline(g, INK);
}

/** The head the staff carries: A's round orb, or B's cut crystal. */
export type StaffHead = 'orb' | 'crystal';

/** What the live staff needs from the body in a pose, in pixels from the origin, facing +x. */
export interface WizardRig {
  /** Where the staff arm leaves the body. `null` when the staff is down (lying dead). */
  readonly shoulder: { readonly x: number; readonly y: number } | null;
  /**
   * The local angle the staff stands at in place of the aim, or `null` to
   * follow the aim. A falling wizard leans on his staff; it does not keep tracking.
   */
  readonly staffAim: number | null;
  /**
   * Where the upper arm ends, in pixels from the origin. The upper arm hangs
   * from the shoulder and the forearm holds the staff out, so the arm passes
   * under the beard rather than across it.
   */
  readonly elbow: { readonly x: number; readonly y: number } | null;
  /** Cells from the elbow to the grip: the forearm, longer on a cast's thrust. */
  readonly reach: number;
  /** The sleeve and skin tones of the arm, so the live arm matches the baked one. */
  readonly sleeve: { readonly lit: string; readonly body: string; readonly dark: string };
  /** The cuff at the wrist: the robe's own blue, or the coat's leather bracer. */
  readonly cuff: string;
  readonly skin: string;
  readonly skinDark: string;
  readonly wood: { readonly lit: string; readonly body: string; readonly dark: string };
  readonly head: StaffHead;
}

/**
 * The angle the staff stands at through the first two death frames, before it
 * is dropped: he sags onto it held upright, then it tips forward out of his
 * hand. Pointed up, not down, so the orb never sinks through the ground.
 */
const DROOP: readonly number[] = [-1.25, -0.8];

/** Cells from the elbow to the grip, at rest. */
const ARM_REACH = 7;
/** Where the elbow hangs from the shoulder, at rest and thrust forward on a cast. */
const ELBOW_REST: Cell = { x: 1, y: 5 };
const ELBOW_THRUST: Cell = { x: 4, y: 3 };

function wizardRig(pose: Pose, look: Look): WizardRig {
  const pal = PALETTES[look];
  const base = {
    sleeve: { lit: pal.R!, body: pal.r!, dark: pal.q! },
    cuff: look === 'a' ? pal.q! : pal.l!,
    skin: pal.S!, skinDark: pal.k!,
    wood: STAFF_WOOD[look],
    head: (look === 'a' ? 'orb' : 'crystal') as StaffHead,
  };
  const fig = figureOf(pose);
  if (fig === 'lying' || fig === 'settled') return { ...base, shoulder: null, elbow: null, staffAim: null, reach: ARM_REACH };
  const staffAim = pose.kind === 'death' ? DROOP[pose.frame] ?? null : null;
  const u = upper(fig);
  const shoulder = {
    x: STAFF_SHOULDER.x + u.x - WIZARD_SPRITE.w / 2,
    y: STAFF_SHOULDER.y + u.y - WIZARD_ORIGIN_ROW,
  };
  const bend = fig.thrust > 0 ? ELBOW_THRUST : ELBOW_REST;
  return {
    ...base,
    staffAim,
    reach: ARM_REACH + fig.thrust,
    shoulder,
    elbow: { x: shoulder.x + bend.x, y: shoulder.y + bend.y },
  };
}

/**
 * The staff shoulder in world space, for an effect drawn outside the body's
 * mirror: the rig's shoulder with its x turned to the body's facing.
 */
export function wizardWorldShoulder(pose: Pose, look: Look, facing: 1 | -1): { x: number; y: number } {
  const s = wizardRig(pose, look).shoulder ?? { x: 0, y: 0 };
  return { x: s.x * facing, y: s.y };
}

/** The wizard, as a posed hero. */
/**
 * TEMPORARY, until the heroes branch merges: `HeroArt` no longer carries a
 * look, so this hero binds the page's look and stays open to a test that names one.
 */
const wizardGrids = Object.fromEntries(LOOKS.map((l) => [l, memoGrids((pose: Pose, trim: string) => buildWizard(pose, trim, l))])) as Record<Look, (pose: Pose, trim: string) => PixelGrid>;

export const WIZARD_ART: HeroArt<WizardRig> & { grid(pose: Pose, trim: string, look?: Look): PixelGrid; rig(pose: Pose, look?: Look): WizardRig } = {
  name: 'wizard',
  sprite: WIZARD_SPRITE,
  originRow: WIZARD_ORIGIN_ROW,
  grid: (pose: Pose, trim: string, look: Look = lookFor('wizard')) => wizardGrids[look](pose, trim),
  rig: (pose: Pose, look: Look = lookFor('wizard')) => wizardRig(pose, look),
};
