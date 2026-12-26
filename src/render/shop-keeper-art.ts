/**
 * The merchant's drawing: a crow lady under a cursed crown.
 *
 * A pale face with a crow's beak and gold eyes, hair of black feathers, a
 * collar of long ones, a gown, and hands that end in talons. One hand rests on
 * the counter and the other holds a cursed flame, which has its own frames.
 */

import { FIRE_FRAMES, bar, heat, tonesOf, type Form, type Skin, type Tones } from './lit-form';
import { memoBy } from './paint-kit';
import type { PixelGrid } from './pixel-grid';
import { ball, drawnForm, frontOf, placed } from './shop-items';
import { fillRuns, stamps } from './stamps';

/** Where the eyes look, a step each way: left and up are negative. */
export interface Look { readonly x: -1 | 0 | 1; readonly y: -1 | 0 | 1 }
export type Lids = 'open' | 'shut';

const ASH: Tones = ['#2E2240', '#5C4A74', '#9484AC', '#C4B6D2', '#E2D8EA', '#FBF7FF'];
const FEATHER: Tones = ['#0A0814', '#141024', '#221C3A', '#383058', '#5A5488', '#9A9CD8'];
const GOWN: Tones = ['#12081E', '#260F38', '#3E1A56', '#5C2A78', '#7E44A0', '#B47CD0'];
const CROWN: Tones = ['#2A1808', '#5A3A10', '#947022', '#CDA23A', '#F2D878', '#FFFBE0'];
const HORN: Tones = ['#0E0A16', '#1C1628', '#322A42', '#4E4460', '#7C7090', '#C8BCD8'];
const BEAK: Tones = ['#1E0E10', '#4A2014', '#80381A', '#B45A20', '#DC8434', '#FFC880'];
const LIPS: Tones = ['#3A0E2C', '#641A48', '#8E2A60', '#B0407A', '#D8709C', '#F4B0CC'];
const EYE = tonesOf('#FFC62E');
/** The cursed green: the gem of the crown, the brooch, the flame. */
export const CURSED: Tones = ['#0C3A2C', '#12684A', '#1FA86C', '#4CE695', '#A8FFC8', '#F2FFF6'];

const GLOSS = { polish: 'gloss' } as const;

// ── Head ─────────────────────────────────────────────────────────────────────

export const HEAD_SIDE = 80;

/** Half the width of the face at `v`: a broad brow, high cheeks, a small chin. */
const faceHalf = (v: number): number => (v < -13 || v > 16.6 ? 0 : v < 1 ? 13 * Math.sqrt(1 - ((v - 1) / 17) ** 2) : 13 * (1 - ((v - 1) / 15.8) ** 1.9));

const face: Form = (u, v) => {
  const half = faceHalf(v);
  if (Math.abs(u) >= half) return null;
  const cheek = Math.max(0, 1.6 - Math.hypot(Math.abs(u) - 7.5, v - 5) * 0.4);
  return { height: 9 + Math.sqrt(1 - (u / half) ** 2) * 2.6 + cheek, tones: ASH };
};

/** A short hooked beak where a nose would be. */
const beak: Form = (u, v) => {
  if (v < -0.5 || v > 9.4) return null;
  const half = v < 2 ? 1.4 + (v + 0.5) * 1.1 : 4.2 * (1 - (v - 2) / 7.8) ** 0.7;
  if (Math.abs(u) >= half) return null;
  const nostril = Math.abs(Math.abs(u) - 2.2) < 0.8 && Math.abs(v - 1.6) < 0.9;
  return { height: 17 - Math.abs(u) * 1.5 - Math.abs(v - 3) * 0.15, tones: BEAK, ...(nostril ? { fixed: 0 } : GLOSS) };
};

/** Dark lips under the beak, a little lit in the middle of the lower one. */
const lips: Form = (u, v) => {
  const y = v - 11.8, half = 3.9 * Math.sqrt(Math.max(0, 1 - (y / 2.1) ** 2));
  if (Math.abs(y) >= 2.1 || Math.abs(u) >= half) return null;
  return { height: 13, tones: LIPS, fixed: Math.abs(y) < 0.5 ? 0 : y < 0 ? 2 : Math.abs(u) < 1.5 ? 4 : 3 };
};

/** One eye, `side` -1 or 1: an almond that rises outward, a dark wing of paint, a slit that looks somewhere. */
const eye = (side: -1 | 1, lids: Lids, look: Look): Form => (u, v) => {
  const du = (u - side * 7.2) * side, dv = v + 2.5 + du * 0.28, almond = (du / 4.7) ** 2 + (dv / 3.1) ** 2;
  const dark: Skin = { height: 14, tones: GOWN, fixed: 0 };
  // The paint runs out past the eye, up to the temple.
  if (almond > 1) return almond < 1.62 && dv < 1.6 || du > 3 && du < 7.6 && Math.abs(dv + 0.6) < 1.2 ? dark : null;
  if (lids === 'shut') return dv > 0.9 ? dark : { height: 14, tones: GOWN, fixed: 3 };
  const pupil = Math.abs(u - side * 7.2 - look.x * 1.6) < 1.1 && Math.abs(dv - look.y * 0.9) < 2.1;
  return { height: 14, tones: EYE, fixed: pupil ? 0 : dv < -1.2 ? 3 : 4 };
};

/** Where the hair ends on the brow: a peak in the middle, and away to the temples. */
const hairline = (u: number): number => {
  const a = Math.abs(u);
  return a < 7 ? -8 - a * 0.55 : -11.8 + (a - 7) ** 2 * 0.5;
};

/** The ridges of hair made of feathers that hang from a parting. */
const strands = (u: number, v: number): number => Math.sin(Math.abs(u) * 1.05 - v * 0.1) * 1.1;

/** The hair in front: over the brow, past the cheeks, and down over the shoulders. */
const fringe: Form = (u, v) => {
  const a = Math.abs(u), half = v < 0 ? 18 * Math.sqrt(Math.max(0, 1 - (v / 20) ** 2)) : 18 + v * 0.06;
  const tip = 27 + Math.sin(a * 1.6) * 4, inner = v < 6 ? 11.6 : 11.6 + (v - 6) * 0.05;
  if (a >= half || v > tip || v > hairline(u) && a < inner) return null;
  return { height: 13 + Math.sqrt(1 - (a / half) ** 2) * 3 + strands(u, v), tones: FEATHER, ...GLOSS };
};

/** The hair behind the neck, darker than the locks in front. */
const backHair: Form = (u, v) => (v > 2 && v < 22 && Math.abs(u) < 14 ? { height: 1 + strands(u, v) * 0.6, tones: FEATHER, fixed: Math.sin(u * 1.05) > 0.4 ? 1 : 0 } : null);

/** One thorn of the crown, its foot at `x`, `tall` cells high, bent outward. */
const thorn = (x: number, tall: number): Form => (u, v) => {
  const up = -(v + 14.5) - Math.abs(x) * -0.12;
  if (up < 0 || up > tall) return null;
  const done = up / tall, mid = x * (1 + done * 0.42), half = 3 * (1 - done) ** 0.8 + 0.7;
  return Math.abs(u - mid) < half ? { height: 18 - Math.abs(u - mid) * 1.3, tones: CROWN, ...GLOSS } : null;
};

const gem = (x: number, y: number, r: number): Form => placed((u, v) =>
  (Math.abs(u) * 1.25 + Math.abs(v) < r ? { height: 22, tones: CURSED, fixed: Math.abs(u) + Math.abs(v) < r * 0.45 ? 5 : u + v < 0 ? 4 : 2 } : null), x, y);

/** The crown: a bent band, five thorns, and a stone that is not quite dead. */
const crown: Form = frontOf(
  gem(0, -17, 5),
  gem(-9, -15.4, 2.8), gem(9, -15.4, 2.8),
  (u, v) => {
    const off = v + 16 - (u / 14) ** 2 * 2.4;
    return Math.abs(u) < 14.5 && Math.abs(off) < 2.8 ? { height: 17 + bar(off, 2.8) * 0.8, tones: CROWN, ...GLOSS } : null;
  },
  thorn(0, 16), thorn(-6.4, 13), thorn(6.4, 13), thorn(-12.4, 15), thorn(12.4, 15),
);

/** The throat with a black choker round its foot, so the head can move on the shoulders and show no gap. */
const throat: Form = frontOf(
  gem(0, 21, 2.8),
  (u, v) => (v > 19 && v < 23 && Math.abs(u) < 5.6 ? { height: 7 + bar(u, 5.6) * 0.5, tones: HORN, ...GLOSS } : null),
  (u, v) => (v > 8 && v < 22 && Math.abs(u) < 4.4 ? { height: 4 + bar(u, 4.4) * 0.6, tones: ASH, ...(v < 18 ? { fixed: Math.abs(u) > 3 ? 1 : 2 } : {}) } : null),
);

const headKey = (lids: Lids, look: Look): string => `keeper|${lids}|${lids === 'shut' ? '' : `${look.x},${look.y}`}`;

/** The head with its eyes one way. */
export const headGrid = memoBy(headKey, (lids: Lids, look: Look): PixelGrid =>
  drawnForm(frontOf(crown, fringe, beak, lips, eye(-1, lids, look), eye(1, lids, look), face, throat, backHair), HEAD_SIDE));

/** The cache key of {@link headGrid}'s canvas. */
export { headKey };

// ── Body ─────────────────────────────────────────────────────────────────────

export const BODY_SIDE = 112;

/** A limb from (ax, ay) to (bx, by), `r0` thick at its start and `r1` at its end. */
function limb(ax: number, ay: number, bx: number, by: number, r0: number, r1: number, tones: Tones, base = 6): Form {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  return (u, v) => {
    const t = Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / len2));
    const off = Math.hypot(u - ax - dx * t, v - ay - dy * t), r = r0 + (r1 - r0) * t;
    return off < r ? { height: base + bar(off, r) * 0.8, tones } : null;
  };
}

/** The collar: long feathers that fan out from the neck, each with a dark gap beside it. */
const collar: Form = (u, v) => {
  const y = v + 14, angle = Math.atan2(-y, u), out = Math.hypot(u, y * 0.94);
  if (angle < -0.35 && angle > -Math.PI + 0.35) return null;
  const which = (angle / Math.PI) * 13, off = Math.abs(which - Math.floor(which) - 0.5) * 2;
  const reach = 33 - off ** 2 * 9;
  if (out > reach) return null;
  return { height: 3 - off * 2.4 + out * 0.03 + (off < 0.16 ? 0.9 : 0), tones: FEATHER, ...GLOSS };
};

/** Half the width of the gown at `v`: shoulders, a narrow waist, and a skirt that opens to the counter. */
const gownHalf = (v: number): number => (v < -18 ? 0 : v < -10 ? 11 + Math.sqrt((v + 18) / 8) * 9 : v < 10 ? 20 - (v + 10) * 0.36 : 12.8 + (v - 10) * 0.42);

const gown: Form = (u, v) => {
  const half = gownHalf(v);
  if (half === 0 || Math.abs(u) >= half || v > 40) return null;
  const seams = Math.abs(Math.abs(u) - half * 0.55) < 0.8 ? -1 : 0, fold = v > 9 ? Math.sin(u * 0.75) * 1.2 : 0;
  return { height: 4 + Math.sqrt(1 - (u / half) ** 2) * 9 + seams + fold, tones: GOWN };
};

/** Small feathers on each shoulder, in rows like a crow's breast, open at the throat. */
const mantle: Form = (u, v) => {
  const a = Math.abs(u), edge = -2 - a * 0.16 + Math.abs(Math.sin(u * 0.55)) * 3;
  const half = 24 * Math.sqrt(Math.max(0, 1 - ((v + 3) / 17) ** 2));
  if (v < -20 || v > edge || a >= half || a < 8.5 - (v + 18) * 0.42) return null;
  const scale = Math.abs(Math.sin(u * 0.55 + (Math.floor(v / 4) % 2) * 1.57)) * 1.4 - ((v % 4) + 4) % 4 * 0.35;
  return { height: 9 + Math.sqrt(1 - (u / half) ** 2) * 6 + scale, tones: FEATHER, ...GLOSS };
};

/** The skin at the throat, down to the edge of the gown. */
const neckline: Form = (u, v) => (v > -26 && v < -13 && Math.abs(u) < 5 + Math.max(0, v + 20) * 0.8 ? { height: 16 - Math.abs(u) * 0.3, tones: ASH, fixed: Math.abs(u) > 6 ? 2 : 3 } : null);

/** The gold belt and the brooch, one cursed stone in each. */
const jewels: Form = frontOf(
  gem(0, -8, 3.6),
  placed(ball(4.4, CROWN, GLOSS), 0, -8),
  gem(0, 10, 3),
  (u, v) => {
    const off = v - 10 - Math.abs(u) * 0.12;
    return Math.abs(off) < 1.7 && Math.abs(u) < gownHalf(v) ? { height: 16 + bar(off, 1.7), tones: CROWN, ...GLOSS } : null;
  },
);

/** A hand from its wrist: a palm at (x, y) and fingers that reach to `tips` and end in black talons. */
const hand = (x: number, y: number, tips: readonly (readonly [number, number])[]): Form => frontOf(
  ...tips.map(([tx, ty]) => limb(x + tx * 0.62, y + ty * 0.62, x + tx, y + ty, 1.5, 0.8, HORN, 16)),
  ...tips.map(([tx, ty]) => limb(x, y, x + tx * 0.7, y + ty * 0.7, 1.9, 1.5, ASH, 14)),
  placed(ball(3.4, ASH), x, y),
);

/** Where the flame stands over the open hand, from the middle of the body's frame. */
export const FLAME_AT = { x: 33, y: -17 } as const;

/** The arm that rests on the counter, and the arm that holds the flame, each in a sleeve that opens at the wrist. */
const arms: Form = frontOf(
  hand(-28, 16, [[-9, 3], [-7, 6], [-2, 7]]),
  limb(-28, 5, -27, 12, 4.4, 6.2, GOWN, 9), limb(-19, -11, -28, 6, 5.4, 4.6, GOWN, 8),
  hand(33, -9, [[-9, -5], [9, -5], [-5, -7], [5, -7]]),
  limb(31, 9, 33, -1, 4.4, 6.2, GOWN, 9), limb(19, -11, 31, 9, 5.4, 4.8, GOWN, 8),
);

/** The body under the head, down to well below the counter. */
export const bodyGrid = memoBy(() => 'keeper|body', (): PixelGrid =>
  drawnForm(frontOf(jewels, mantle, arms, neckline, gown, collar), BODY_SIDE));

// ── The flame ────────────────────────────────────────────────────────────────

export const FLAME_W = 24, FLAME_H = 34;
/** How fast the flame's frames turn over, per second. */
const FLAME_HZ = 9;

/** The colour of a heat in the cursed fire, null where there is none. */
function cursedTone(h: number): string | null {
  if (h <= 0.1) return null;
  return CURSED[h < 0.24 ? 0 : h < 0.42 ? 1 : h < 0.62 ? 2 : h < 0.84 ? 3 : h < 1.08 ? 4 : 5];
}

/** The cursed flame at `now` seconds, its foot in the middle of its last rows. */
export function flameCanvas(now: number): HTMLCanvasElement {
  const frame = Math.floor(now * FLAME_HZ) % FIRE_FRAMES;
  return stamps.get(`keeper|flame|${frame}`, FLAME_W, FLAME_H, (g, w, h) => {
    // Two by two cells, so no lick of the fire is one cell wide.
    fillRuns(g, w, h, (x, y) => {
      const cx = Math.floor(x / 2) * 2 + 1, cy = Math.floor(y / 2) * 2 + 1;
      return cursedTone(heat((h - 7 - cy) / 24, (cx - w / 2) / 8, frame, 4));
    });
  });
}
