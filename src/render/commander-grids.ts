/**
 * The garrison's commander, mounted, in profile facing +x, in every pose.
 *
 * 52x52 cells. The body is 1.4x the 34x28 horse and rider he shipped as; the
 * frame is wider for a sword levelled on the charge and taller for the banner
 * over his head. The hooves stand on row 50, ten rows under the origin row, as
 * row 26 was ten under row 16. The hitbox is unchanged.
 *
 * He is the knight-commander of the levy: a black warhorse in a crimson
 * caparison edged in gold; the rider in plate under a crimson surcoat, a gold
 * crown on his bascinet, a crimson cape, an arming sword, and the levy's
 * crimson banner with a gold crown on a pole behind the saddle.
 *
 * His rank is what sets him apart from the soldiers he leads: the banner, the
 * cape, the gold on him and the horse under him. The attack is a command: the
 * first frame rears the horse with the blade raised and the mouth open, the
 * next two are the charge at the gallop with the blade levelled, the last
 * reins in. He dies in the saddle and the horse goes down under him.
 */

import { makePixelGrid, pixelRect, setPixel, selectiveOutline, type PixelGrid } from './pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from './pose';
import { memoGrids, type HeroArt } from './heroes/hero-art';
import { shaft } from './enemy-paint';
import { along, limb, lineCells, stamp, type Cell, type Palette, type Ramp } from './paint-kit';

export const COMMANDER_SPRITE = { w: 52, h: 52 } as const;

/** The grid row on the body's origin. The hooves stand on row 50, ten below it. */
export const COMMANDER_ORIGIN_ROW = 40;

const GROUND = 50;
const INK = '#0A0A0C';

// ── Palettes ───────────────────────────────────────────────────────────────
//
//   S s k K e   skin and eye          H h       hair, beard
//   M m n N     helm and plate        L l d     mail
//   T t u U     surcoat               R r q Q   cape
//   G g         gold                  A a c C   horse: lit, base, shade, deep
//   V v         mane and tail         B b z Z   leather and hoof
//   P p o O     caparison             F f X     banner field and device
//   W w         banner pole           I i       blade

const SKIN = { S: '#F2C496', s: '#D69C6C', k: '#A86C46', K: '#5A2E22', e: '#1C1210' };

const PALETTE: Palette = {
  ...SKIN,
  H: '#7A5A3A', h: '#4E3822',
  M: '#F2F6FA', m: '#C2CCD8', n: '#8894A4', N: '#525C6C',
  L: '#A6AEB8', l: '#767E8A', d: '#4E5460',
  T: '#E0545A', t: '#B8303C', u: '#86202E', U: '#54121E',
  R: '#9A2A3A', r: '#741C2C', q: '#52121E', Q: '#340A12',
  G: '#F6D060', g: '#B4862A',
  A: '#6E6272', a: '#4C4254', c: '#342C3C', C: '#201A28',
  V: '#26202C', v: '#141018',
  B: '#7A5638', b: '#553A24', z: '#36241A', Z: '#1A1210',
  P: '#D84A52', p: '#A82836', o: '#781A28', O: '#4A0E18',
  F: '#D23C46', f: '#9A2432', X: '#F6D060',
  W: '#CA9C60', w: '#7E5A32',
  I: '#EEF2F8', i: '#9EA8B6',
};

/** Colours a charge streak and other effects are drawn in. */
export const COMMANDER_PALETTE = {
  cloth: PALETTE.t!, horse: PALETTE.a!, gold: PALETTE.G!,
} as const;

// ── Stamps ───────────────────────────────────────────────────────────────────

/**
 * The rider's head, 12 by 11, facing +x: a gold crown on the brow of an open
 * bascinet, its mail curtain, a trimmed beard. The crown's points are two
 * columns wide, two apart and two rows tall, over a band two rows deep.
 */
const HEAD = [
  '.GG..GG..GG.',
  '.GG..GG..GG.',
  '.GGGGGGGGGg.',
  '.Ggggggggg..',
  '.mmnNkkkkkN.',
  '.LLnksSSek..',
  '.LLlkSSSSSs.',
  '.LLlkssKs...',
  '.LLllkHHH...',
  '..llllHH....',
  '..llllll....',
];

/** Where the eye and the mouth are within the head stamp. */
const FACE: { readonly eye: Cell; readonly mouth: Cell } = { eye: { x: 8, y: 5 }, mouth: { x: 7, y: 7 } };

/**
 * The horse's neck and head, 16 by 19, facing +x: the mane down the crest,
 * the ear, the eye, the bridle across the cheek down to a gold bit, two cells
 * across each, and the muzzle low. Its
 * bottom-left sits on the front of the barrel. Sheared forward for the gallop
 * and the stumble rather than redrawn, so the head keeps one shape.
 */
const NECK = [
  '........aA......',
  '.......VAa......',
  '......VVAAa.....',
  '.....VVAAaaa....',
  '....VVAAaeaaa...',
  '....VAAaaaBBaa..',
  '...VVAaaaaBBaaa.',
  '...VAaaaacGGaaac',
  '..VVAaaaccGGaacC',
  '..VAaaacc.ccacC.',
  '.VVAaaac...cCC..',
  '.VAaaaac........',
  'VVAaaaac........',
  'VAaaaacc........',
  'VAaaaacc........',
  'AAaaaacc........',
  'Aaaaaaac........',
  'aaaaaacc........',
  'aaaaaacc........',
];

/** Where the bit is in the neck stamp, for the reins. */
const BIT: Cell = { x: 11, y: 8 };

/** The same head lying on the ground, the jaw on the earth and the ear back. */
const HORSE_HEAD_DOWN = [
  '.AAa.......',
  'VAaaaaa....',
  'VAaeaaaaa..',
  'VaaaaBBaaac',
  '.caaaBBaacC',
  '..cCCCCCCC.',
];

/**
 * The levy's gold crown, on the banner and on the caparison's flank, its
 * points two columns wide and two apart, the middle one a row taller.
 */
const CROWN = [
  '....XX....',
  'XX..XX..XX',
  'XX..XX..XX',
  'XXXXXXXXXX',
  'XXXXXXXXXX',
];

// ── The figure ──────────────────────────────────────────────────────────────

/** One horse leg: where it leaves the body, the joint, and the hoof's bottom-centre. */
interface HorseLeg { readonly top: Cell; readonly joint: Cell; readonly hoof: Cell }

interface Horse {
  /** Rows the whole horse sits lower than standing. */
  readonly drop: number;
  /** Rows the chest rises over the rump: positive rears, negative pitches forward. */
  readonly lift: number;
  readonly neck: Neck;
  readonly legs: { readonly farHind: HorseLeg; readonly nearHind: HorseLeg; readonly farFore: HorseLeg; readonly nearFore: HorseLeg };
  /** Columns the tail and the caparison's hem trail. */
  readonly sway: number;
}

/**
 * The neck: raised, moved by `dx, dy` from where it sits on the chest and
 * sheared forward by `shear` columns per row; or laid on the ground at `at`.
 */
type Neck =
  | { readonly kind: 'raised'; readonly dx: number; readonly dy: number; readonly shear: number }
  | { readonly kind: 'down'; readonly at: Cell };

const raised = (dx: number, dy: number, shear: number): Neck => ({ kind: 'raised', dx, dy, shear });

type Mouth = 'shut' | 'open';
type Sits = 'upright' | 'slumped';
type Eye = 'open' | 'shut' | 'wince';

interface Rider {
  /** Columns the rider leans forward; negative leans back. */
  readonly lean: number;
  /** Rows the rider sits lower than upright, beyond the horse's own drop. */
  readonly slump: number;
  readonly hand: Cell;
  /** The angle the blade points, radians, 0 = +x, negative = up. */
  readonly blade: number;
  readonly mouth: Mouth;
  readonly eye: Eye;
  /** Columns the cape trails behind its rest line. */
  readonly cape: number;
  /** The banner pole's lean: 0 upright, positive tips it back. */
  readonly pole: number;
  /** Upright in the saddle, or slumped over the neck with banner and blade on the ground. */
  readonly sits: Sits;
}

interface Figure { readonly horse: Horse; readonly rider: Rider; readonly flutter: number }

const BARREL = { x: 24, y: 33, rx: 15, ry: 7 };
const FORE = 35;
const HIND = 13;
/**
 * Where a pair's two legs leave the body, either side of the pair's centre,
 * and where their hooves stand when the pair is closed. Hooves are three
 * cells wide, so a closed pair keeps three columns of daylight between them
 * and opens from there; it never crosses, which would weld two legs into one.
 */
const PAIR_TOP = 2;
const PAIR_HOOF = 3;
const HOOF_Y = GROUND;

/**
 * A standing leg whose hoof is `lift` rows off the ground and `reach` columns
 * forward of its top. A lifted hind leg bends back at the hock, a fore leg
 * forward at the knee.
 */
function legAt(x: number, topY: number, reach: number, lift: number, end: 'fore' | 'hind'): HorseLeg {
  const hoof = { x: x + reach, y: HOOF_Y - lift };
  const bend = lift > 0 ? (end === 'hind' ? -1 : 2) : 0;
  return { top: { x, y: topY }, joint: { x: Math.round(x + reach / 2) + bend, y: Math.round((topY + hoof.y) / 2) + 1 }, hoof };
}

/**
 * The four legs, each pair opened `fore` or `hind` columns past closed (0 or
 * more), with the near leg of a pair lifted as it comes through.
 */
function stride(fore: number, hind: number, liftFore: number, liftHind: number, drop: number): Horse['legs'] {
  const top = 36 + drop;
  const reach = PAIR_HOOF - PAIR_TOP;
  return {
    farHind: legAt(HIND - PAIR_TOP, top, -(reach + hind), 0, 'hind'),
    nearHind: legAt(HIND + PAIR_TOP, top, reach + hind, liftHind, 'hind'),
    farFore: legAt(FORE - PAIR_TOP, top, -(reach + fore), 0, 'fore'),
    nearFore: legAt(FORE + PAIR_TOP, top, reach + fore, liftFore, 'fore'),
  };
}

/** How far a pair is opened on a walk frame: 0 closed to 3 at full stride. */
const opening = (swing: number): number => Math.round((swing + 1) * 1.5);

const SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;

function walkFigure(f: WalkFrame): Figure {
  const fore = opening(SWING[f]), hind = opening(SWING[(f + 3) % 6]!);
  const drop = f === 0 || f === 3 ? 1 : 0;
  const nod = [1, 0, 0, 1, 0, 0][f]!;
  return {
    flutter: f,
    horse: {
      drop, lift: 0, neck: raised(0, nod, 0),
      legs: stride(fore, hind, f === 4 || f === 5 ? 2 : 0, f === 1 || f === 2 ? 2 : 0, drop),
      sway: -Math.round(SWING[(f + 5) % 6]! * 2),
    },
    rider: {
      lean: 0, slump: 0, hand: { x: 31, y: 26 }, blade: -1.35 + (f % 3) * 0.04, mouth: 'shut', eye: 'open',
      cape: -Math.round(SWING[(f + 4) % 6]! * 2), pole: 0, sits: 'upright',
    },
  };
}

function idleFigure(f: IdleFrame): Figure {
  return {
    flutter: f,
    horse: {
      drop: 0, lift: 0, neck: raised(f === 2 ? 1 : 0, f === 1 || f === 2 ? 1 : 0, 0),
      legs: stride(0, 0, 0, 0, 0),
      sway: f === 1 ? 1 : f === 3 ? -1 : 0,
    },
    rider: {
      lean: 0, slump: f === 1 || f === 2 ? -1 : 0, hand: { x: 31, y: 26 }, blade: -1.35, mouth: 'shut',
      eye: f === 3 ? 'shut' : 'open', cape: f === 2 ? 1 : 0, pole: 0, sits: 'upright',
    },
  };
}

/** The shout and rear, two strides of the gallop with the blade levelled, the rein-in. */
function attackFigure(f: AttackFrame): Figure {
  switch (f) {
    case 0: return {
      flutter: 1,
      horse: {
        drop: 0, lift: 4, neck: raised(-1, -1, -0.15),
        legs: {
          farHind: legAt(HIND - 3, 36, 1, 0, 'hind'), nearHind: legAt(HIND + 3, 36, 3, 0, 'hind'),
          farFore: { top: { x: 33, y: 31 }, joint: { x: 39, y: 35 }, hoof: { x: 37, y: 41 } },
          nearFore: { top: { x: 39, y: 31 }, joint: { x: 45, y: 34 }, hoof: { x: 44, y: 40 } },
        },
        sway: 2,
      },
      // The rear lifts the seat two rows: the rider does not rise in the
      // stirrups and the hand stays at the shoulder, so the crown and the
      // whole blade stay on the grid.
      rider: { lean: -1, slump: 0, hand: { x: 30, y: 26 }, blade: -1.45, mouth: 'open', eye: 'open', cape: 2, pole: 1, sits: 'upright' },
    };
    case 1: return gallop(true);
    case 2: return gallop(false);
    case 3: return {
      flutter: 0,
      horse: {
        drop: 0, lift: 2, neck: raised(-1, -1, -0.2),
        legs: {
          farHind: legAt(HIND - 1, 36, 3, 0, 'hind'), nearHind: legAt(HIND + 5, 36, 3, 0, 'hind'),
          farFore: legAt(FORE - 3, 36, -2, 0, 'fore'), nearFore: legAt(FORE + 4, 36, 1, 2, 'fore'),
        },
        sway: 3,
      },
      rider: { lean: -2, slump: 0, hand: { x: 30, y: 28 }, blade: 0.9, mouth: 'open', eye: 'open', cape: 3, pole: 2, sits: 'upright' },
    };
  }
}

/** The gallop: stretched out, then gathered under, head low and the blade levelled for both. */
function gallop(extended: boolean): Figure {
  const legs: Horse['legs'] = extended
    ? {
      farHind: { top: { x: 11, y: 36 }, joint: { x: 7, y: 42 }, hoof: { x: 2, y: 48 } },
      nearHind: { top: { x: 17, y: 36 }, joint: { x: 11, y: 43 }, hoof: { x: 8, y: 50 } },
      farFore: { top: { x: 32, y: 36 }, joint: { x: 39, y: 41 }, hoof: { x: 44, y: 46 } },
      nearFore: { top: { x: 38, y: 36 }, joint: { x: 46, y: 40 }, hoof: { x: 50, y: 44 } },
    }
    : {
      farHind: { top: { x: 11, y: 36 }, joint: { x: 14, y: 43 }, hoof: { x: 18, y: 48 } },
      nearHind: { top: { x: 17, y: 36 }, joint: { x: 22, y: 42 }, hoof: { x: 25, y: 50 } },
      farFore: { top: { x: 32, y: 36 }, joint: { x: 36, y: 42 }, hoof: { x: 31, y: 46 } },
      nearFore: { top: { x: 38, y: 36 }, joint: { x: 42, y: 42 }, hoof: { x: 38, y: 48 } },
    };
  return {
    flutter: extended ? 2 : 3,
    horse: {
      drop: extended ? 0 : 1, lift: extended ? 1 : -1,
      neck: raised(1, 3, extended ? 0.35 : 0.25), legs, sway: 3,
    },
    rider: { lean: 2, slump: 0, hand: { x: 33, y: 24 }, blade: -0.06, mouth: 'open', eye: 'open', cape: 4, pole: 2, sits: 'upright' },
  };
}

const HIT_FIGURE: Figure = {
  flutter: 2,
  horse: {
    drop: 0, lift: 2, neck: raised(-1, -2, -0.25),
    legs: stride(1, 1, 0, 0, 0), sway: 2,
  },
  rider: { lean: -3, slump: 0, hand: { x: 27, y: 22 }, blade: -2.1, mouth: 'open', eye: 'wince', cape: 3, pole: 2, sits: 'upright' },
};

function deathFigure(f: DeathFrame): Figure {
  switch (f) {
    // Stumbling: the forelegs buckle and the chest pitches down.
    case 0: return {
      flutter: 1,
      horse: {
        drop: 1, lift: -3, neck: raised(1, 4, 0.35),
        legs: {
          farHind: legAt(HIND - 3, 37, 0, 0, 'hind'), nearHind: legAt(HIND + 3, 37, 2, 0, 'hind'),
          farFore: { top: { x: 32, y: 40 }, joint: { x: 37, y: 45 }, hoof: { x: 32, y: 50 } },
          nearFore: { top: { x: 38, y: 40 }, joint: { x: 42, y: 45 }, hoof: { x: 38, y: 50 } },
        },
        sway: 2,
      },
      rider: { lean: 2, slump: 1, hand: { x: 32, y: 30 }, blade: 1.2, mouth: 'open', eye: 'shut', cape: 2, pole: -1, sits: 'upright' },
    };
    // On its knees in front, the hindquarters still up.
    case 1: return {
      flutter: 0,
      horse: {
        drop: 3, lift: -6, neck: raised(2, 8, 0.35),
        legs: {
          farHind: legAt(HIND - 2, 38, 1, 0, 'hind'), nearHind: legAt(HIND + 3, 38, 3, 0, 'hind'),
          farFore: { top: { x: 32, y: 43 }, joint: { x: 37, y: 49 }, hoof: { x: 27, y: 50 } },
          nearFore: { top: { x: 38, y: 43 }, joint: { x: 42, y: 49 }, hoof: { x: 33, y: 50 } },
        },
        sway: 1,
      },
      rider: { lean: 4, slump: 3, hand: { x: 34, y: 36 }, blade: 1.5, mouth: 'shut', eye: 'shut', cape: 1, pole: -2, sits: 'upright' },
    };
    // Down on its belly, then over on its side with the head on the earth.
    case 2:
    case 3: return {
      flutter: 0,
      horse: {
        drop: f === 2 ? 6 : 10, lift: f === 2 ? -3 : 0, neck: { kind: 'down', at: { x: 40, y: f === 2 ? 43 : 44 } },
        legs: {
          farHind: { top: { x: 10, y: 45 }, joint: { x: 16, y: 49 }, hoof: { x: 9, y: 50 } },
          nearHind: { top: { x: 16, y: 45 }, joint: { x: 23, y: 49 }, hoof: { x: 15, y: 50 } },
          farFore: { top: { x: 32, y: 45 }, joint: { x: 38, y: 49 }, hoof: { x: 31, y: 50 } },
          nearFore: { top: { x: 38, y: 45 }, joint: { x: 45, y: 49 }, hoof: { x: 37, y: 50 } },
        },
        sway: 0,
      },
      rider: { lean: 0, slump: 0, hand: { x: 38, y: 47 }, blade: 0, mouth: 'shut', eye: 'shut', cape: 0, pole: 0, sits: 'slumped' },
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

// ── Painting the horse ──────────────────────────────────────────────────────

/** The barrel's top and bottom rows at column `x`, tilted by the horse's lift. */
function barrelSpan(h: Horse, x: number): { top: number; bottom: number } | null {
  const t = (x - BARREL.x) / BARREL.rx;
  if (Math.abs(t) > 1) return null;
  const cy = BARREL.y + h.drop - (h.lift * (x - 9)) / 30;
  const half = BARREL.ry * Math.sqrt(1 - t * t * t * t);
  return { top: Math.round(cy - half), bottom: Math.round(cy + half) };
}

function paintBarrel(g: PixelGrid, h: Horse, pal: Palette): void {
  for (let x = BARREL.x - BARREL.rx; x <= BARREL.x + BARREL.rx; x++) {
    const s = barrelSpan(h, x);
    if (!s) continue;
    for (let y = s.top; y <= s.bottom; y++) {
      const k = (y - s.top) / Math.max(1, s.bottom - s.top);
      setPixel(g, x, y, k < 0.2 ? pal.A! : k < 0.7 ? pal.a! : k < 0.9 ? pal.c! : pal.C!);
    }
  }
  // The rump's highlight, two rows deep, where the light lands first.
  pixelRect(g, 11, BARREL.y + h.drop - 5 + Math.round(h.lift * 0.1), 4, 2, pal.A!);
}

/** A thick stroke from `a` to `b`: a `w`-cell square brush at every step, for necks and haunches. */
function brush(g: PixelGrid, a: Cell, b: Cell, w: number, colour: string): void {
  for (const c of lineCells(a, b)) pixelRect(g, c.x - Math.floor(w / 2), c.y - Math.floor(w / 2), w, w, colour);
}

/** The neck from the chest to the poll, a mane down its back, then the head. */
function paintNeckAndHead(g: PixelGrid, h: Horse, pal: Palette): Cell {
  const n = h.neck;
  if (n.kind === 'down') {
    const chest = barrelSpan(h, 36)!;
    brush(g, { x: 36, y: chest.top + 3 }, { x: n.at.x + 1, y: n.at.y + 1 }, 5, pal.a!);
    brush(g, { x: 33, y: chest.top + 1 }, { x: n.at.x, y: n.at.y - 1 }, 2, pal.V!);
    stamp(g, HORSE_HEAD_DOWN, n.at.x, n.at.y, pal);
    return { x: n.at.x + 6, y: n.at.y + 3 };
  }
  const chest = barrelSpan(h, 33)!;
  const at = { x: 32 + n.dx, y: chest.top - NECK.length + 4 + n.dy };
  NECK.forEach((row, r) => stamp(g, [row], at.x + Math.round((NECK.length - 1 - r) * n.shear), at.y + r, pal));
  return { x: at.x + BIT.x + Math.round((NECK.length - 1 - BIT.y) * n.shear), y: at.y + BIT.y };
}

function paintTail(g: PixelGrid, h: Horse, pal: Palette): void {
  const root = barrelSpan(h, 10)!;
  const from = { x: 9, y: root.top + 2 };
  const down = h.neck.kind === 'down';
  const mid = down ? { x: 5, y: from.y + 2 } : { x: 7 - Math.max(0, h.sway), y: from.y + 5 };
  const end = down ? { x: 1, y: GROUND } : { x: 6 - h.sway, y: from.y + 13 };
  limb(g, from, mid, end, 3, { lit: pal.V!, body: pal.v!, dark: pal.v! });
  limb(g, from, { x: mid.x + 1, y: mid.y }, { x: end.x + 1, y: end.y - 1 }, 2, { lit: pal.V!, body: pal.V!, dark: pal.v! });
}

/** One leg: a thick upper part to the joint, a cannon to the fetlock, and a hoof. */
function paintHorseLeg(g: PixelGrid, leg: HorseLeg, r: Ramp, pal: Palette): void {
  const fetlock = { x: leg.hoof.x, y: leg.hoof.y - 2 };
  limb(g, leg.top, { x: Math.round((leg.top.x + leg.joint.x) / 2), y: Math.round((leg.top.y + leg.joint.y) / 2) }, leg.joint, 4, r);
  limb(g, leg.joint, { x: Math.round((leg.joint.x + fetlock.x) / 2), y: Math.round((leg.joint.y + fetlock.y) / 2) }, fetlock, 3, r);
  pixelRect(g, leg.hoof.x - 1, leg.hoof.y - 1, 3, 2, pal.z!);
  setPixel(g, leg.hoof.x - 1, leg.hoof.y - 1, pal.b!);
  pixelRect(g, leg.hoof.x - 1, leg.hoof.y, 3, 1, pal.Z!);
}

/**
 * The caparison over the horse, hanging two rows below the belly. It is laid
 * in two-column steps from column 13, so every step of its edge, every block
 * of its gold and its seam are two cells wide.
 */
function paintCaparison(g: PixelGrid, h: Horse, pal: Palette): void {
  for (let x = 13; x <= 36; x++) {
    const step = x - ((x - 13) % 2);
    const s = barrelSpan(h, step);
    if (!s) continue;
    const top = s.top + 4, bottom = Math.min(GROUND - 1, s.bottom + 2 + (step < 22 ? Math.round(h.sway / 2) : 0));
    // The cloth between the two gold bands: two lit rows at the top, two
    // shaded rows at the bottom, the shade winning where the cloth is short.
    const from = top + 2, to = bottom - 3;
    for (let y = from; y <= to; y++) setPixel(g, x, y, pal.p!);
    pixelRect(g, x, from, 1, Math.min(2, to - from + 1), pal.P!);
    pixelRect(g, x, Math.max(from, to - 1), 1, Math.min(2, to - from + 1), pal.o!);
    setPixel(g, x, bottom, pal.O!);
    // A gold edge along the top, and a band of gold over the hem in two-column
    // blocks of light and shade, each two rows deep.
    pixelRect(g, x, top, 1, 2, pal.G!);
    pixelRect(g, x, bottom - 2, 1, 2, ((step - 13) / 2) % 2 ? pal.G! : pal.g!);
    // A seam down the cloth ahead of the rider's leg, two columns wide.
    if (step === 31) for (let y = from; y <= to; y++) setPixel(g, x, y, pal.o!);
  }
  // The levy's crown on the flank, behind the rider's leg. It hangs from the
  // lower of its two ends, so it stays clear of the gold edge when the horse
  // rears or pitches.
  const at = 16;
  const top = Math.max(barrelSpan(h, at)!.top, barrelSpan(h, at + CROWN[0]!.length - 1)!.top);
  stamp(g, CROWN, at, top + 7, pal);
}

// ── Painting the rider ─────────────────────────────────────────────────────

/** The plate the rider's arm and greave are drawn in. */
function plate(pal: Palette): Ramp {
  return { lit: pal.m!, body: pal.n!, dark: pal.N! };
}

/** The saddle's seat at the horse's back. */
function seatOf(h: Horse): Cell {
  const s = barrelSpan(h, 25)!;
  return { x: 25, y: s.top - 1 };
}

function paintBanner(g: PixelGrid, seat: Cell, r: Rider, flutter: number, pal: Palette): void {
  if (r.sits === 'slumped') {
    paintFallenBanner(g, seat, pal);
    return;
  }
  const foot = { x: seat.x - 6, y: seat.y + 3 };
  const top = { x: foot.x + Math.round(r.pole * 3), y: Math.max(1, foot.y - 30 + Math.abs(r.pole) * 2) };
  shaft(g, foot, top, pal.W!, pal.w!);
  paintFlag(g, top, flutter, pal);
}

/** The banner dropped behind the horse, the pole along the ground and the cloth in a heap at its end. */
export function paintFallenBanner(g: PixelGrid, seat: Cell, pal: Palette): void {
  shaft(g, { x: seat.x - 4, y: GROUND - 2 }, { x: 4, y: GROUND - 3 }, pal.W!, pal.w!);
  pixelRect(g, 1, GROUND - 6, 9, 4, pal.F!);
  pixelRect(g, 1, GROUND - 3, 9, 1, pal.f!);
  pixelRect(g, 3, GROUND - 5, 3, 2, pal.X!);
  pixelRect(g, 1, GROUND - 2, 9, 2, pal.G!);
}

/**
 * The flag off the pole's top, streaming back. Columns ride the wave in pairs,
 * 3 and 4, 5 and 6 and on to the swallowtail's 11 and 12, with 0 to 2 at the
 * pole as one group, so each step of the wave and each block of the fringe is
 * at least two columns wide.
 */
function paintFlag(g: PixelGrid, top: Cell, flutter: number, pal: Palette): void {
  const len = 13;
  for (let i = 0; i < len; i++) {
    const x = top.x - 1 - i;
    const pair = i % 2 ? i : Math.max(1, i - 1);
    const wave = Math.round(Math.sin(pair * 0.55 + flutter * 1.4) * (pair / len) * 2);
    const rows = i > len - 3 ? 3 : 9;
    for (let k = 0; k < 9; k++) {
      if (i > len - 3 && k > 2 && k < 6) continue;
      const y = top.y + 1 + k + wave;
      setPixel(g, x, y, k === 0 ? pal.F! : k > 6 ? pal.f! : pal.F!);
      if (rows === 3 && k > 5) setPixel(g, x, y, pal.f!);
    }
    // A gold fringe under the flag, two rows deep, in two-column blocks.
    pixelRect(g, x, top.y + 10 + wave, 1, 2, ((pair - 1) / 2) % 2 ? pal.g! : pal.G!);
  }
  const wave = Math.round(Math.sin(5 * 0.55 + flutter * 1.4) * 0.8);
  stamp(g, CROWN, top.x - 11, top.y + 3 + wave, pal);
  // A finial on the pole, in the shaded gold: the crown stands right in front of it.
  pixelRect(g, top.x, top.y - 1, 2, 2, pal.g!);
}

export function paintCape(g: PixelGrid, seat: Cell, r: Rider, pal: Palette): void {
  const top = seat.y - 12 + r.slump;
  const shoulder = seat.x - 3 + r.lean;
  for (let y = top; y <= seat.y + 4 && y < GROUND; y++) {
    const t = (y - top) / 16;
    const back = Math.round(shoulder - 2 - t * (6 + r.cape));
    const front = Math.round(shoulder + 2 - t * 3);
    if (front < back) continue;
    pixelRect(g, back, y, front - back + 1, 1, pal.r!);
    setPixel(g, back, y, pal.R!);
    // A fold two columns wide down the middle, once the cape is wide enough to hold one.
    if (front - back >= 6) pixelRect(g, Math.round(back + (front - back) * 0.4), y, 2, 1, pal.q!);
    setPixel(g, front, y, pal.q!);
  }
  const hemY = Math.min(GROUND - 1, seat.y + 4);
  const hemBack = Math.round(shoulder - 2 - (6 + r.cape));
  pixelRect(g, hemBack, hemY, 6, 1, pal.Q!);
  pixelRect(g, hemBack, hemY - 2, 6, 2, pal.G!);
}

/** The rider's near leg: thigh forward along the horse, shin down to the stirrup. */
function paintRiderLeg(g: PixelGrid, seat: Cell, pal: Palette): void {
  const hip = { x: seat.x, y: seat.y - 1 };
  const knee = { x: seat.x + 4, y: seat.y + 3 };
  const ankle = { x: seat.x + 3, y: seat.y + 9 };
  // The thigh under the surcoat's skirt, then the greave below the knee.
  limb(g, hip, { x: hip.x + 2, y: hip.y + 2 }, knee, 4, { lit: pal.T!, body: pal.t!, dark: pal.u! });
  limb(g, knee, { x: knee.x, y: knee.y + 3 }, ankle, 3, plate(pal));
  pixelRect(g, ankle.x - 1, ankle.y, 5, 2, pal.n!);
  setPixel(g, ankle.x - 1, ankle.y, pal.m!);
  paintStirrup(g, ankle, pal);
}

/** The stirrup under the greave, from the ankle, in the shaded gold: the crown on the flank is beside it. */
export function paintStirrup(g: PixelGrid, ankle: Cell, pal: Palette): void {
  pixelRect(g, ankle.x, ankle.y + 2, 3, 2, pal.g!);
}

export function paintRiderBody(g: PixelGrid, seat: Cell, r: Rider, pal: Palette): Cell {
  const lean = r.lean;
  const bottom = seat.y - 1;
  const top = bottom - 11 + r.slump;
  for (let y = top; y <= bottom; y++) {
    const t = (y - top) / Math.max(1, bottom - top);
    const off = Math.round(lean * (1 - t));
    const back = seat.x - 4 + off, front = seat.x + 3 + off;
    pixelRect(g, back, y, front - back + 1, 1, pal.t!);
    setPixel(g, back, y, pal.T!);
    pixelRect(g, front - 1, y, 2, 1, pal.u!);
  }
  // A gold belt, two rows deep. The pauldron and the sword arm cover the chest,
  // so the surcoat carries no device.
  pixelRect(g, seat.x - 4 + Math.round(lean * 0.1), bottom - 3, 8, 2, pal.G!);
  // The pauldron: a plate over the near shoulder.
  const sh = { x: seat.x + 1 + lean, y: top + 1 };
  pixelRect(g, sh.x - 2, sh.y, 4, 3, pal.m!);
  pixelRect(g, sh.x - 2, sh.y, 4, 1, pal.M!);
  pixelRect(g, sh.x - 2, sh.y + 2, 4, 1, pal.n!);
  return sh;
}

/** The arming sword from the hand: the blade, a gold guard across it in blocks two cells square, a gold pommel. */
export function paintSword(g: PixelGrid, hand: Cell, angle: number, pal: Palette): void {
  const guard = along(hand, angle, 1);
  shaft(g, guard, along(hand, angle, 14), pal.I!, pal.i!);
  const across = { x: Math.round(-Math.sin(angle) * 2), y: Math.round(Math.cos(angle) * 2) };
  for (const k of [-1, 0, 1]) pixelRect(g, guard.x + across.x * k, guard.y + across.y * k, 2, 2, pal.G!);
  const pommel = along(hand, angle + Math.PI, 2);
  pixelRect(g, pommel.x, pommel.y, 2, 2, pal.G!);
}

/** The rider dead in the saddle: folded forward over the horse's neck, the blade on the ground. */
function paintSlumped(g: PixelGrid, seat: Cell, pal: Palette): void {
  paintSword(g, { x: seat.x - 4, y: GROUND - 1 }, -0.03, pal);
  const hip = { x: seat.x - 1, y: seat.y - 2 };
  const shoulder = { x: seat.x + 7, y: seat.y };
  brush(g, hip, shoulder, 6, pal.t!);
  brush(g, { x: hip.x, y: hip.y - 2 }, { x: shoulder.x, y: shoulder.y - 2 }, 2, pal.T!);
  brush(g, { x: hip.x + 1, y: hip.y + 2 }, { x: shoulder.x, y: shoulder.y + 2 }, 2, pal.u!);
  // The head bowed past the shoulder, the face toward the ground.
  const head = { x: shoulder.x - 1, y: shoulder.y - 7 };
  stamp(g, HEAD, head.x, head.y, pal);
  pixelRect(g, head.x + FACE.eye.x - 1, head.y + FACE.eye.y, 2, 1, pal.k!);
  // The arm hanging down the horse's shoulder.
  limb(g, { x: shoulder.x, y: shoulder.y + 1 }, { x: shoulder.x + 2, y: shoulder.y + 4 }, { x: shoulder.x + 2, y: shoulder.y + 7 }, 3, plate(pal));
  pixelRect(g, shoulder.x + 1, shoulder.y + 8, 2, 2, pal.s!);
}

function paintRider(g: PixelGrid, seat: Cell, r: Rider, pal: Palette): void {
  if (r.sits === 'slumped') {
    paintSlumped(g, seat, pal);
    return;
  }
  const sh = paintRiderBody(g, seat, r, pal);
  const head = { x: seat.x - 7 + r.lean + (r.eye === 'wince' ? -1 : 0), y: seat.y - 23 + r.slump };
  stamp(g, HEAD, head.x, head.y, pal);
  if (r.eye !== 'open') pixelRect(g, head.x + FACE.eye.x - 1, head.y + FACE.eye.y, 2, 1, r.eye === 'shut' ? pal.k! : pal.K!);
  if (r.mouth === 'open') pixelRect(g, head.x + FACE.mouth.x, head.y + FACE.mouth.y, 2, 2, pal.K!);
  // The sword arm: from the shoulder to the hand, which closes on the grip.
  const hand = { x: r.hand.x - 25 + seat.x, y: r.hand.y - 34 + seat.y + r.slump };
  const elbow = { x: Math.round((sh.x + hand.x) / 2) + 1, y: Math.max(sh.y + 2, Math.round((sh.y + hand.y) / 2) + 1) };
  paintSword(g, hand, r.blade, pal);
  limb(g, { x: sh.x, y: sh.y + 1 }, elbow, hand, 3, plate(pal));
  pixelRect(g, hand.x - 1, hand.y - 1, 3, 3, pal.n!);
  setPixel(g, hand.x - 1, hand.y - 1, pal.m!);
}

export function paintSaddle(g: PixelGrid, seat: Cell, pal: Palette): void {
  pixelRect(g, seat.x - 6, seat.y, 12, 2, pal.b!);
  pixelRect(g, seat.x - 6, seat.y, 12, 1, pal.B!);
  // The cantle behind the rider and the pommel in front of him.
  pixelRect(g, seat.x - 6, seat.y - 2, 2, 2, pal.b!);
  pixelRect(g, seat.x + 4, seat.y - 2, 2, 2, pal.b!);
  // The gold edge, two rows deep.
  pixelRect(g, seat.x - 6, seat.y + 2, 12, 2, pal.g!);
}

// ── The builder ─────────────────────────────────────────────────────────────

function buildCommander(pose: Pose): PixelGrid {
  const pal = PALETTE;
  const g = makePixelGrid(COMMANDER_SPRITE.w, COMMANDER_SPRITE.h);
  const { horse: h, rider: r, flutter } = figureOf(pose);
  const seat = seatOf(h);
  const far: Ramp = { lit: pal.a!, body: pal.c!, dark: pal.C! };
  const near: Ramp = { lit: pal.A!, body: pal.a!, dark: pal.c! };

  paintBanner(g, seat, r, flutter, pal);
  paintTail(g, h, pal);
  paintHorseLeg(g, h.legs.farHind, far, pal);
  paintHorseLeg(g, h.legs.farFore, far, pal);
  paintBarrel(g, h, pal);
  const bit = paintNeckAndHead(g, h, pal);
  paintHorseLeg(g, h.legs.nearHind, near, pal);
  paintHorseLeg(g, h.legs.nearFore, near, pal);
  paintCaparison(g, h, pal);
  if (r.sits === 'upright') paintCape(g, seat, r, pal);
  paintSaddle(g, seat, pal);
  paintRider(g, seat, r, pal);
  if (r.sits === 'upright') paintRiderLeg(g, seat, pal);
  // The reins, from the bit back to the bridle hand under the sword arm.
  shaft(g, bit, { x: seat.x + 3 + r.lean, y: seat.y - 4 + r.slump }, pal.b!, pal.b!);
  return selectiveOutline(g, INK);
}

/** The commander, as posed art. He carries no team trim: the argument is not read. */
export const COMMANDER_ART: HeroArt<null> = {
  name: 'commander',
  sprite: COMMANDER_SPRITE,
  originRow: COMMANDER_ORIGIN_ROW,
  grid: memoGrids((pose) => buildCommander(pose)),
  rig: () => null,
};

/** Every stamp and the palette this module paints with, for the test that every letter has a colour. */
export const COMMANDER_STAMPS: readonly (readonly string[])[] = [HEAD, NECK, HORSE_HEAD_DOWN, CROWN];
export const COMMANDER_COLOURS: Palette = PALETTE;
