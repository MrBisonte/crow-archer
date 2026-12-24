/**
 * The parts the foot guards share: heads, torsos, skirts, legs and boots, as
 * letter stamps and painters. A kit (`./kits.ts`) picks its parts by look.
 *
 * Every stamp faces +x: the back of the body is on the left, the face and the
 * chest on the right. A head stamp is 13 columns by 11 rows and stands with
 * its top-left at `HEAD_AT`; a torso stamp is 10 columns by 10 rows at
 * `TORSO_AT`. The lit tones run down the back and over the top, the way the
 * light falls.
 */

import { setPixel, pixelRect, type PixelGrid } from '../pixel-grid';
import { ANKLE_Y, HIP_Y, type Leg } from './figure';
import { limb, ramp, tone, type Cell, type Palette, type Ramp } from './paint';

export const HEAD_AT: Cell = { x: 10, y: 1 };
export const TORSO_AT: Cell = { x: 11, y: 12 };
/** The two shoulders, standing: the far one behind the chest, the near one at its front. */
export const FAR_SHOULDER: Cell = { x: 13, y: 14 };
export const NEAR_SHOULDER: Cell = { x: 18, y: 14 };

/** A head stamp and the cell its open eye is on. */
export interface Head { readonly rows: readonly string[]; readonly eye: Cell }

// ── Heads ──────────────────────────────────────────────────────────────────

/** A polished kettle hat over a mail coif: the household man-at-arms. */
export const KETTLE: Head = {
  eye: { x: 8, y: 7 },
  rows: [
    '.....zZZz....',
    '...zZZZzzv...',
    '..zZZzzzzzv..',
    '..zZzzzzzvvV.',
    'VzzzzzzzzzvvV',
    '.VVvvvvvvvvV.',
    '...nnNkkkSs..',
    '...nNnkSeSs..',
    '...nnNksSSSs.',
    '...NnnnkKsk..',
    '....NnnnkN...',
  ],
};

/** A sallet with its tail flared over the nape: the household archer. */
export const SALLET: Head = {
  eye: { x: 8, y: 7 },
  rows: [
    '.....zZZz....',
    '...zZZZzzv...',
    '..zZZzzzzzv..',
    '..zZzzzzzzvV.',
    '.vzzzvvvvvvVV',
    'vzzvnnkkkSs..',
    'VvvvnnksSSs..',
    '.VVVnnkSeSs..',
    '....nnksSSSs.',
    '....NnnkKsk..',
    '.....NnnkN...',
  ],
};

/** A dented iron cap over a padded hood, and a stubbled jaw: the militia spearman. */
export const IRON_CAP: Head = {
  eye: { x: 8, y: 7 },
  rows: [
    '.....zZz.....',
    '...zZZzzv....',
    '..zZzzzzzv...',
    '..zzzzvzzvV..',
    '.VvvvvvvvvvV.',
    '..cCccdkkSs..',
    '..CccdksSSs..',
    '..cccdkSeSs..',
    '..cCcdksSSSs.',
    '..dccdkKKKs..',
    '...dddddKK...',
  ],
};

/** A cloth hood with the face deep in it: the militia archer, and the friar. */
export const HOOD: Head = {
  eye: { x: 9, y: 7 },
  rows: [
    '....hHHHh....',
    '...hHHHHhh...',
    '..hHHhhhhhj..',
    '.hHHhhhhhjjj.',
    '.hHhhhhjjkkJ.',
    'hHhhhhjjkSsJ.',
    'hhhhhhjkSSss.',
    'jhhhhhjkSSeS.',
    'jjhhhhjksSSSs',
    '.jjhhhhjkKs..',
    '..jjjjjjj....',
  ],
};

/** A black skullcap over grey hair, the cowl down at the neck: the household chaplain. */
export const SKULLCAP: Head = {
  eye: { x: 8, y: 7 },
  rows: [
    '.............',
    '....hHHHh....',
    '...hHHhhhj...',
    '..hHhhhhhjj..',
    '..hhhhhhjjjJ.',
    '..nnnnnkkSs..',
    '..nNnnnksSSs.',
    '..nnNnnkSeSs.',
    '...nNnnksSSSs',
    '...CCCCkKss..',
    '..CCCCCccc...',
  ],
};

/** The eye shut, for a blink and for a death. */
export const EYE_SHUT = ['kk'];
/** The eye squeezed against a blow. */
export const EYE_WINCE = ['KK'];

// ── Torsos ─────────────────────────────────────────────────────────────────

/** A cream surcoat over mail with the trim run down the chest as a pale, belted with brass. */
export const SURCOAT: readonly string[] = [
  '..nnnnnn..',
  '.nnCCCcnN.',
  '.nCCCc*#cN',
  '.CCCcc*#cd',
  '.CCccc*#dd',
  '.CCccc*#dd',
  '.LlllllgGM',
  '.CCccc*#dd',
  '.CCccc*#dd',
  '.CCccc*#dd',
];

/** A quilted padded jack with the trim knotted at the throat as a scarf. */
export const JACK: readonly string[] = [
  '...**##*..',
  '..#**#**#.',
  '.CCcdCcdcd',
  '.CCcdCcdcd',
  '.CcCdccddd',
  '.CCcdCcdcd',
  '.MmmmmmgmM',
  '.CCcdCcdcd',
  '.CcCdccddd',
  '.CCcdCcddD',
];

/** A white robe with the team stole down the front, girdled with a white cord. */
export const ALB: readonly string[] = [
  '..*#**#*..',
  '.CCCCCc*#d',
  '.CCCCcc*#d',
  '.CCCcccc*#',
  '.CCCcccc*#',
  '.CCCcccc*#',
  '.dDdddddDd',
  '.CCCcccc*#',
  '.CCCcccc*#',
  '.CCCcccc*#',
];

/** A brown habit with a rope girdle. */
export const HABIT: readonly string[] = [
  '..hHHHhh..',
  '.hCCCCccd.',
  '.CCCCcccdd',
  '.CCCccccdd',
  '.CCCccccdd',
  '.CCCccccdd',
  '.*#*#*#*#q',
  '.CCCccccdd',
  '.CCCccccdd',
  '.CCCccccdd',
];

// ── Rank ───────────────────────────────────────────────────────────────────

/** Rows between two studs' tops: two of gold, one of strap. */
const STUD_PITCH = 3;

/**
 * The rank: a dark strap down the back of the torso with one 2x2 gold stud
 * per rank, a row of strap between each. Countable marks read as one, two,
 * three at a glance where a growing shape needs a second guard to compare.
 * Two cells a side, because a one-cell mark is deleted by the canvas.
 */
export function paintRank(g: PixelGrid, pal: Palette, rank: number, top: Cell): void {
  paintRankStrap(g, pal, top);
  paintRankStuds(g, pal, rank, top);
}

/** The strap alone, worn at every rank. */
export function paintRankStrap(g: PixelGrid, pal: Palette, top: Cell): void {
  pixelRect(g, top.x, top.y, 2, 9, tone(pal, '='));
}

/**
 * The studs alone. A standing guard has them painted last, over anything its
 * arms or weapon put across the strap, so a rank is never half hidden.
 */
export function paintRankStuds(g: PixelGrid, pal: Palette, rank: number, top: Cell): void {
  for (let i = 0; i < rank; i++) pixelRect(g, top.x, top.y + 7 - i * STUD_PITCH, 2, 2, tone(pal, '+'));
}

// ── Skirts ─────────────────────────────────────────────────────────────────

/**
 * The cloth below the belt: a surcoat's skirt, a jack's, a robe to mid-shin.
 * Widens toward the hem, the back edge trailing by `sway`, the front pinned.
 * `stripe` carries the trim pale on down the front when it is not null.
 */
export function paintSkirt(
  g: PixelGrid, pal: Palette, at: Cell, hem: number, sway: number, stripe: 'pale' | 'none',
): void {
  const rows = hem - at.y;
  for (let i = 0; i <= rows; i++) {
    const t = rows === 0 ? 0 : i / rows;
    const back = Math.round(at.x - t * (1 + sway));
    const front = at.x + 10 + Math.round(t);
    const y = at.y + i;
    pixelRect(g, back, y, front - back, 1, tone(pal, 'c'));
    setPixel(g, back, y, tone(pal, 'C'));
    setPixel(g, back + 1, y, tone(pal, t < 0.5 ? 'C' : 'c'));
    pixelRect(g, front - 2, y, 2, 1, tone(pal, 'd'));
    // A fold that rides the sway, so it travels with the cloth.
    if (t > 0.3) setPixel(g, Math.round(back + (front - back) * 0.4), y, tone(pal, 'd'));
    if (stripe === 'pale') {
      setPixel(g, front - 4, y, tone(pal, '*'));
      setPixel(g, front - 3, y, tone(pal, '#'));
    }
  }
  const back = Math.round(at.x - (1 + sway));
  pixelRect(g, back, hem, at.x + 11 - back, 1, tone(pal, 'D'));
}

// ── Legs ───────────────────────────────────────────────────────────────────

/** A boot, heel at `x`, sole on row `sole`, toe toward +x. */
export function paintBoot(g: PixelGrid, x: number, sole: number, shaft: number, pal: Palette): void {
  for (let y = sole - shaft; y < sole - 1; y++) {
    pixelRect(g, x, y, 3, 1, tone(pal, 'b'));
    setPixel(g, x, y, tone(pal, 'B'));
  }
  pixelRect(g, x, sole - 1, 4, 1, tone(pal, 'b'));
  setPixel(g, x, sole - 1, tone(pal, 'B'));
  pixelRect(g, x, sole, 4, 1, tone(pal, 'M'));
}

/** A leg in hose from the hip through the knee to the ankle, and its boot. */
export function paintLeg(g: PixelGrid, leg: Leg, r: Ramp, pal: Palette, shinW: number): void {
  const knee = {
    x: Math.round((leg.hip.x + leg.ankle.x) / 2) + leg.knee,
    y: Math.round((leg.hip.y + leg.ankle.y) / 2),
  };
  limb(g, leg.hip, knee, { x: leg.ankle.x, y: leg.ankle.y - 1 }, shinW, r);
  paintBoot(g, leg.ankle.x - 1, leg.ankle.y + 2, 3, pal);
}

/** The near leg's hose, lit. */
export const nearHose = (pal: Palette): Ramp => ramp(pal, 'P', 'p', 'o');
/** The far leg's hose, a step darker, so the two never share a value. */
export const farHose = (pal: Palette): Ramp => ramp(pal, 'p', 'o', 'O');

/** Where a standing guard's hips are, from the ground. Exported for the lying painter. */
export const HIP_ROWS_ABOVE_ANKLE = ANKLE_Y - HIP_Y;

/** A hand, two cells square, lit on its top-left. */
export function paintHand(g: PixelGrid, at: Cell, pal: Palette): void {
  pixelRect(g, at.x - 1, at.y - 1, 2, 2, tone(pal, 's'));
  setPixel(g, at.x - 1, at.y - 1, tone(pal, 'S'));
  setPixel(g, at.x, at.y, tone(pal, 'k'));
}
