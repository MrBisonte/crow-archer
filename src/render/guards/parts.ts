/**
 * The parts the foot guards share: heads, torsos, skirts, legs and boots, as
 * letter stamps and painters. A kit (`./kits.ts`) picks its parts.
 *
 * Every stamp faces +x: the back of the body is on the left, the face and the
 * chest on the right. A head stamp is 13 columns by 11 rows and stands with
 * its top-left at `HEAD_AT`; a torso stamp is 10 columns by 10 rows at
 * `TORSO_AT`. The lit tones run down the back and over the top, the way the
 * light falls.
 */

import { setPixel, pixelRect, type PixelGrid } from '../pixel-grid';
import { SHIN_W, type Leg } from './figure';
import { limb, ramp, tone, type Cell, type Palette, type Ramp } from '../paint-kit';

export const HEAD_AT: Cell = { x: 10, y: 1 };
export const TORSO_AT: Cell = { x: 11, y: 12 };
/** The two shoulders, standing: the far one behind the chest, the near one at its front. */
export const FAR_SHOULDER: Cell = { x: 13, y: 14 };
export const NEAR_SHOULDER: Cell = { x: 18, y: 14 };

/** A head stamp and the cell its open eye is on. */
export interface Head { readonly rows: readonly string[]; readonly eye: Cell }

// ── Heads ──────────────────────────────────────────────────────────────────

/** An iron cap over a padded linen coif, and a stubbled jaw: the militia spearman. */
export const IRON_CAP: Head = {
  eye: { x: 8, y: 7 },
  rows: [
    '.....ZZz.....',
    '...zZZZzv....',
    '..zZZzzzzv...',
    '..zzzzzzvvV..',
    '.VvvvvvvvvvV.',
    '..CCccdkkSs..',
    '..CCcdksSSs..',
    '..CCcdkSeSs..',
    '..CCcdksSSSs.',
    '..ccddkKKKs..',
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

/** The eye shut, for a blink and for a death. */
export const EYE_SHUT = ['kk'];
/** The eye squeezed against a blow. */
export const EYE_WINCE = ['KK'];

// ── Torsos ─────────────────────────────────────────────────────────────────

/**
 * A padded linen jack, quilted in upright pads two cells wide or more, with a
 * leather belt two rows deep and a brass buckle two cells square. The trim is
 * knotted at the throat as a scarf, in blocks two cells square: trim, shade,
 * trim. The scarf starts three columns in, clear of the rank strap down the
 * back.
 */
export const JACK: readonly string[] = [
  '...**##**.',
  '...**##**.',
  '.CCCccCCdd',
  '.CCCccCCdd',
  '.CCCccCCdd',
  '.CCCccCCdd',
  '.mmmmmggmm',
  '.mmmmmggmm',
  '.CCCccCCdd',
  '.CCCccCCdd',
];

/**
 * A friar's habit under the hood's shoulder cape, girdled with a cord in the
 * trim, two rows deep, twisted in blocks of the trim and its shade two cells
 * wide or more. The trim blocks fall either side of the chest cross's foot,
 * clear of the rank strap down the back.
 */
export const HABIT: readonly string[] = [
  '..HHHhhhh.',
  '..HHHhhhh.',
  '.CCCCcccdd',
  '.CCCCcccdd',
  '.CCCCcccdd',
  '.CCCCcccdd',
  '.##**##***',
  '.##**##***',
  '.CCCCcccdd',
  '.CCCCcccdd',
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
 * The cloth below the belt: a jack's skirt, a habit to mid-shin. Widens
 * toward the hem, the back edge trailing by `sway`, the front pinned.
 */
export function paintSkirt(g: PixelGrid, pal: Palette, at: Cell, hem: number, sway: number): void {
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
    // A fold two columns wide that rides the sway, so it travels with the
    // cloth. A jack's skirt shows one row over its hem, too short to hold one.
    if (rows > 2 && t > 0.3) pixelRect(g, Math.round(back + (front - back) * 0.4), y, 2, 1, tone(pal, 'd'));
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

/** A leg in hose, `SHIN_W` thick, from the hip through the knee to the ankle, and its boot. */
export function paintLeg(g: PixelGrid, leg: Leg, r: Ramp, pal: Palette): void {
  const knee = {
    x: Math.round((leg.hip.x + leg.ankle.x) / 2) + leg.knee,
    y: Math.round((leg.hip.y + leg.ankle.y) / 2),
  };
  limb(g, leg.hip, knee, { x: leg.ankle.x, y: leg.ankle.y - 1 }, SHIN_W, r);
  paintBoot(g, leg.ankle.x - 1, leg.ankle.y + 2, 3, pal);
}

/** The near leg's hose, lit. */
export const nearHose = (pal: Palette): Ramp => ramp(pal, 'P', 'p', 'o');
/** The far leg's hose, a step darker, so the two never share a value. */
export const farHose = (pal: Palette): Ramp => ramp(pal, 'p', 'o', 'O');

/** A hand, two cells square, lit on its top-left. */
export function paintHand(g: PixelGrid, at: Cell, pal: Palette): void {
  pixelRect(g, at.x - 1, at.y - 1, 2, 2, tone(pal, 's'));
  setPixel(g, at.x - 1, at.y - 1, tone(pal, 'S'));
  setPixel(g, at.x, at.y, tone(pal, 'k'));
}
