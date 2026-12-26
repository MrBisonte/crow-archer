/**
 * Everything that flies, as pixel art: arrows, javelins, spells, darts and
 * the enemy's bolts.
 *
 * Each look is a form, along the heading and across it, lit by its shape
 * (`lit-form.ts`). It is baked once per heading and frame, outlined, and kept: the heading is snapped
 * to {@link AIM_STEPS} directions, because a cache keyed on a float leaks. One
 * cell is one canvas pixel, the scale of the bodies that loose them.
 *
 * Single player and a match draw from here, so a shot looks the same in both.
 */

import { cell } from './cell-plot';
import { memoBy } from './paint-kit';
import { CHAR, FIRE, FIRE_FRAMES, GOLD, ICE, RED, STEEL, WOOD, bar, fireTone, heat, litShape, tonesOf, type Form, type Tones } from './lit-form';
import { selectiveOutline, shadeHex, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS } from './posed-canvas';
import { rasteriseSolid, type CellShape } from './stamps';

/** How many headings a shot is baked in: a step is 11.25 degrees. */
export const AIM_STEPS = 32;

/** Still frames of a shot that burns, crackles or trails something. */
export const FRAMES = FIRE_FRAMES;

/** How fast the frames turn over, per second. */
const FRAME_HZ = 14;

/** The dark every outline is mixed toward. */
const INK = '#07080E';

/** A shot's look: how big its frame is, how many frames it has, and what is in a cell. */
interface Look {
  readonly side: number;
  readonly frames: number;
  /** A streak of light has no ink round it: drawn see-through, the ink would be all that shows. */
  readonly edge?: 'bare';
  /** Drawn the same way up whatever its heading. */
  readonly aim?: 'level';
  /** `angle` is the heading, which a lit form needs to know where the light is. */
  readonly shape: (tint: string, frame: number, angle: number) => CellShape;
}

// ── Materials ────────────────────────────────────────────────────────────────

const FEATHER: Tones = ['#3A3440', '#6E6670', '#A49C9C', '#D4CCC0', '#F2ECDC', '#FFFFFF'];

// ── Parts ────────────────────────────────────────────────────────────────────

/** A mote `r` cells across its middle at (`cu`, `cv`). */
const mote = (u: number, v: number, cu: number, cv: number, r: number): boolean => Math.hypot(u - cu, v - cv) < r;

/** A broad head from `at` to `at + len`: two ground faces that meet in a ridge, and barbs that sweep back. */
function broadhead(u: number, v: number, at: number, len: number, half: number, tones: Tones): ReturnType<Form> {
  const a = Math.abs(v);
  if (u > at + len || u < at - Math.max(0, a - 1.6) * 1.1 || a > (at + len - u) * (half / len) + 0.3) return null;
  return { height: 1.2 + ((at + len - u) * (half / len) - a) * 0.95, tones, polish: 'gloss' };
}

/** A vane each side of the shaft from `from` back `len` cells, its barbs swept back and combed by the light. */
function vanes(u: number, v: number, from: number, len: number, half: number, tones: Tones, band: Tones): ReturnType<Form> {
  const a = Math.abs(v), k = from - u - a * 0.9;
  if (a > half || k < 0 || k > len || a < 0.8) return null;
  const comb = Math.floor((u - a * 0.9) / 2) % 2 === 0;
  return { height: 0.9 + (comb ? 0.3 : 0), tones: k > len - 3 ? band : tones };
}

/** Thread wound round a bar of radius `r`: turns two cells wide, on the slant. */
const wound = (u: number, v: number, r: number, tones: Tones): ReturnType<Form> =>
  Math.abs(v) < r ? { height: bar(v, r) + (Math.floor((u + v * 0.6) / 2) % 2 === 0 ? 0.6 : 0), tones } : null;

// ── Shots ────────────────────────────────────────────────────────────────────

/** An arrow 35 cells long: `head` and `feather` carry the colours that name it. */
function arrowForm(head: Tones, feather: Tones, band: Tones, shaft: Tones = WOOD): Form {
  return (u, v) =>
    broadhead(u, v, 8, 10, 4.6, head)
    ?? (u > 3 && u < 7 ? wound(u, v, 2.1, band) : null)
    ?? vanes(u, v, -5, 9, 4.4, feather, band)
    ?? (u > -17 && u < 9 && Math.abs(v) < 1.5 ? { height: bar(v, 1.5) + 0.6, tones: u < -15 ? band : shaft } : null);
}

const arrow = (head: Tones, feather: Tones, band: Tones): Look['shape'] => {
  const form = arrowForm(head, feather, band);
  return (_tint, _frame, angle) => litShape(form, angle);
};

/** Embers that fall behind a burning thing, each on its own way back. */
function embers(u: number, v: number, from: number, frame: number): string | null {
  for (let i = 0; i < 3; i++) {
    const t = ((frame + i * 2) % FRAMES) / FRAMES;
    if (mote(u, v, from - 3 - t * 9 - i * 2, (i - 1) * 3.4 * (0.5 + t), 1.5 - t * 0.35)) return t < 0.4 ? FIRE[4] : t < 0.75 ? FIRE[3] : FIRE[1];
  }
  return null;
}

/** A flame `len` cells long that streams back from `at`. */
const streaming = (u: number, v: number, at: number, len: number, half: number, frame: number, seed: number): string | null =>
  fireTone(heat((at - u) / len, v / half, frame, seed));

/** The arrow with its head wrapped in burning pitch, the shaft charred behind it. */
const fireArrow: Look['shape'] = (_tint, frame, angle) => {
  const form = arrowForm(GOLD, tonesOf('#C8502C'), CHAR);
  const under = litShape((u, v) => {
    const s = form(u, v);
    return s && s.tones === WOOD && u > -2 ? { ...s, tones: CHAR } : s;
  }, angle);
  return (u, v) => streaming(u, v, 14, 20, 7, frame, 1) ?? under(u, v) ?? embers(u, v, -4, frame);
};

/** A javelin `len` cells long with a leaf head `head` long and, on the long one, a pennant that streams behind it. */
function javelin(len: number, head: number, band: Tones, pennant: number): Look['shape'] {
  const h = len / 2, neck = h - head;
  return (_tint, frame, angle) => {
    const form: Form = (u, v) => {
      const t = (u - neck) / head, a = Math.abs(v);
      const w = t < 0 || t > 1 ? 0 : (head / 2.5) * (t < 0.35 ? 0.45 + (t / 0.35) * 0.55 : 1 - (t - 0.35) / 0.65) + 0.3;
      if (w > 0 && a < w) return { height: 1.4 + (w - a) * 0.9, tones: STEEL, polish: 'gloss' };
      if (u > neck - 3 && u <= neck + 1 && a < 2.4) return { height: bar(v, 2.4) + 0.8, tones: GOLD, polish: 'gloss' };
      if (u > neck - 8 && u <= neck - 3) return wound(u, v, 2.4, band);
      if (u > -6 && u < 3) { const grip = wound(u, v, 2.3, CHAR); if (grip) return grip; }
      if (u < -h + 5) { const p = (u + h) / 5; if (p > 0 && a < 0.8 + p * 1.6) return { height: bar(v, 2.4) + 0.6, tones: STEEL, polish: 'gloss' }; return null; }
      if (u < neck && u > -h + 4 && a < 1.9) return { height: bar(v, 1.9) + 0.6 + (Math.floor(u / 5) % 3 === 0 ? 0.25 : 0), tones: WOOD };
      // Two tails of cloth, tied under the head, that stream clear of the haft.
      const back = neck - 6 - u;
      for (const side of [-1, 1] as const) {
        const mid = side * (2.4 + 3.4 * Math.sqrt(Math.max(0, back) / pennant)) + Math.sin(back * 0.5 - (frame / FRAMES) * Math.PI * 2) * 1.3 * (back / pennant);
        if (back > 0 && back < pennant - (side > 0 ? 5 : 0) && Math.abs(v - mid) < 1.4) return { height: 0.8 + Math.sin(back * 0.9 - frame) * 0.7, tones: band };
      }
      return null;
    };
    return litShape(form, angle);
  };
}

/** A ball of light: a lit shell, a bright band that turns in it, motes that circle it, a wake that frays. */
const orb: Look['shape'] = (tint, frame) => {
  const t = tonesOf(tint), spin = (frame / FRAMES) * Math.PI * 2;
  return (u, v) => {
    const x = u - 5, r = Math.hypot(x, v);
    if (r < 6.6) {
      const swirl = Math.sin(Math.atan2(v, x) * 2 + r * 0.9 - spin);
      if (r < 2.6 || mote(x, v, 1, -1, 2.4)) return '#FFFFFF';
      if (r < 4.6) return swirl > 0.2 ? t[5] : t[4];
      return swirl > 0.45 ? t[4] : r < 5.7 ? t[3] : t[2];
    }
    for (let i = 0; i < 2; i++) if (mote(x, v, Math.cos(spin + i * Math.PI) * 9, Math.sin(spin + i * Math.PI) * 9 * 0.8, 1.5)) return t[5];
    const back = -x / 19;
    if (back <= 0 || back > 1) return null;
    for (const [side, reach] of [[0, 1], [-1, 0.72], [1, 0.72]] as const) {
      const mid = side * (4.4 - back * 2.4) + Math.sin(back * 9 - spin + side * 2) * 1.5 * back;
      if (back < reach && Math.abs(v - mid) < (side === 0 ? 3.4 : 1.9) * (1 - back / reach) + 0.7) return back < reach * 0.35 ? t[3] : back < reach * 0.7 ? t[2] : t[1];
    }
    return null;
  };
};

/** A ball of fire `len` cells long: a white heart, a body that boils, a tail and what falls out of it. */
const fireBall = (len: number, half: number): Look['shape'] => (_tint, frame) => (u, v) =>
  mote(u, v, 5, 0, half * 0.36) ? FIRE[5] : streaming(u, v, 7, len, half, frame, 2) ?? (len > 20 ? embers(u, v, -3, frame) : null);

/** A beam: a white heart in two tones of its colour, its skin arcing, a flare at the front. */
const beam: Look['shape'] = (tint, frame) => {
  const t = tonesOf(tint), phase = (frame / FRAMES) * Math.PI * 2;
  return (u, v) => {
    const end = Math.min(1, (25 - Math.abs(u)) / 6), a = Math.abs(v);
    if (end <= 0) return mote(u, v, 25, 0, 1.5) ? '#FFFFFF' : null;
    const skin = (2.9 + 0.8 * Math.sin(u * 0.7 - phase)) * end + 0.5;
    if (a < 1.5 * end + 0.3) return '#FFFFFF';
    if (a < skin * 0.75) return t[4];
    if (a < skin) return t[3];
    // Arcs that leave the beam and come back to it.
    const arc = 5.4 * Math.sin(u * 0.32 + phase) * end;
    if (Math.abs(v - arc) < 1.25 && Math.sin(u * 0.9 - phase * 2) > -0.35) return a > 3.6 ? t[2] : t[3];
    return null;
  };
};

/** The sapper's rocket: a steel nose, a brass case, a jet of fire out of the back. */
const dart: Look['shape'] = (_tint, frame, angle) => {
  const under = litShape((u, v) => {
    const a = Math.abs(v);
    if (u >= 5 && u < 13 && a < 3.2 * Math.sqrt(1 - ((u - 5) / 8) ** 2) + 0.2) return { height: bar(v, 3.2) + 0.8, tones: STEEL, polish: 'gloss' };
    if (u > -6 && u < 5 && a < 2.8) return { height: bar(v, 2.8) + (u > 2 || (u > -4 && u < -2) ? 1.2 : 0.7), tones: u > 2 ? RED : GOLD, polish: 'gloss' };
    if (u > -8 && u < -2 && a < 4.8 - (u + 8) * 0.4) return { height: 1, tones: STEEL };
    return null;
  }, angle);
  return (u, v) => under(u, v) ?? streaming(u, v, -6, 11, 3.6, frame, 3);
};

/** The enemy's bolt: a long crystal cut in faces, splinters in its wake. */
const shard: Look['shape'] = (tint, frame, angle) => {
  const t = tonesOf(tint);
  const under = litShape((u, v) => {
    const w = u > 3 ? (13 - u) * 0.42 : (u + 11) * 0.3, a = Math.abs(v);
    if (w <= 0 || a > w) return null;
    return { height: 1 + (v < -w * 0.2 ? (w + v) * 1.3 : (w - v) * 0.85), tones: t, polish: 'gloss' };
  }, angle);
  const s = (frame / FRAMES) * 5;
  return (u, v) => under(u, v)
    ?? (mote(u, v, -9 - s, 2.8, 1.5) || mote(u, v, -11 - ((s + 2.5) % 5), -2.8, 1.4) ? t[4] : null);
};

/** A ball of pitch on fire, lobbed. It burns upward whichever way it flies, because it threatens a place and not a line. */
const lob: Look['shape'] = (_tint, frame) => (u, v) => {
  const r = Math.hypot(u, v - 4);
  if (r < 6.4) {
    const crack = Math.sin(u * 0.9 + v * 0.5) + Math.sin(v * 1.1 - u * 0.4 + 1);
    if (crack > 1.15) return FIRE[4];
    if (crack > 0.75) return FIRE[2];
    const far = Math.hypot(u + 2.4, v - 1.6) / 6.4;
    return far < 0.4 ? CHAR[4] : far < 0.8 ? CHAR[2] : CHAR[1];
  }
  return fireTone(heat((5 - v) / 19, u / 9.5, frame, 4));
};

/** The most a streak can say: a longer one would be drawn as a wall. */
const STREAK_MAX = 6;

/** The light behind a heavy shot. Its frame is how many bodies the shot can still pass through. */
const streak: Look['shape'] = (tint, pips) => (u, v) => {
  const tail = -16 - 4 * pips;
  if (u < tail || u > 21) return null;
  const a = Math.abs(v), t = (u - tail) / (21 - tail);
  // The wave it pushes ahead of its head, open at the back.
  const bow = (21 - u) * 0.62 + 1.5;
  if (u > 5 && a > bow - 1.6 && a < bow + 1) return tint;
  if (u > -14) return null;
  // Three lines of speed behind the feathers, the middle one longest.
  if (a < 0.7 + 3 * t) return tint;
  return Math.abs(a - 6) < 1.2 && u > tail * 0.75 ? shadeHex(tint, 0.75) : null;
};

/** Every shot by name. A new shot is a new row here. */
const LOOKS = {
  arrow: { side: 44, frames: 1, shape: arrow(STEEL, FEATHER, RED) },
  /** An arrow whose feathers are its owner's colour. */
  teamArrow: { side: 44, frames: 1, shape: (tint, _f, angle) => litShape(arrowForm(STEEL, tonesOf(tint), tonesOf(shadeHex(tint, 0.6))), angle) },
  fireArrow: { side: 48, frames: FRAMES, shape: fireArrow },
  bounceArrow: { side: 44, frames: 1, shape: arrow(ICE, ICE, STEEL) },
  javelin: { side: 66, frames: FRAMES, shape: javelin(56, 15, RED, 22) },
  /** The javelin cut down to lie on the ground as a pickup. */
  shortJavelin: { side: 50, frames: 1, shape: javelin(40, 12, ICE, 0) },
  orb: { side: 44, frames: FRAMES, shape: orb },
  fireOrb: { side: 50, frames: FRAMES, shape: fireBall(24, 8.4) },
  /** The ball of fire cut down to lie on the ground as a pickup. */
  shortFireOrb: { side: 36, frames: FRAMES, shape: fireBall(15, 6.4) },
  beam: { side: 58, frames: FRAMES, shape: beam },
  dart: { side: 42, frames: FRAMES, shape: dart },
  shard: { side: 40, frames: FRAMES, shape: shard },
  lob: { side: 38, frames: FRAMES, aim: 'level', shape: lob },
  /** The fire on a burning shot in a match, laid under the shot itself. */
  flame: { side: 58, frames: FRAMES, edge: 'bare', shape: (_tint, frame) => (u, v) => streaming(u, v, 16, 34, 8.5, frame, 5) ?? embers(u, v, -12, frame) },
  streak: { side: 98, frames: STREAK_MAX + 1, edge: 'bare', shape: streak },
} as const satisfies Record<string, Look>;

/** The name of a shot's look. */
export type Flight = keyof typeof LOOKS;

/** Every look, for tests and sheets. */
export const FLIGHTS = Object.keys(LOOKS) as readonly Flight[];

/** How many still frames a look has. */
export const flightFrames = (flight: Flight): number => LOOKS[flight].frames;

/** Which of the {@link AIM_STEPS} headings `angle` (radians) snaps to. */
export function aimStep(angle: number): number {
  const step = Math.round(angle / ((Math.PI * 2) / AIM_STEPS)) % AIM_STEPS;
  return (step + AIM_STEPS) % AIM_STEPS;
}

/** One frame of one shot at one heading, before its outline. */
function flightBody(flight: Flight, tint: string, step: number, frame: number): PixelGrid {
  const { side, shape }: Look = LOOKS[flight];
  const angle = (step * Math.PI * 2) / AIM_STEPS;
  const at = rasteriseSolid(side, angle, shape(tint, frame, angle));
  return Array.from({ length: side }, (_, y) => Array.from({ length: side }, (__, x) => at(x, y)));
}

const flightKey = (flight: Flight, tint: string, step: number, frame: number): string => `flight|${flight}|${tint}|${step}|${frame}`;

/** One frame of one shot at one heading, outlined unless its look is bare. The centre of the grid is the shot's point. */
export const flightGrid = memoBy(flightKey, (flight: Flight, tint: string, step: number, frame: number): PixelGrid => {
  const body = flightBody(flight, tint, step, frame), { edge }: Look = LOOKS[flight];
  return edge === 'bare' ? body : selectiveOutline(body, INK);
});

/** What a shot needs to be drawn. */
export interface FlightPose {
  readonly flight: Flight;
  /** The colour of a look that takes one. The others ignore it. */
  readonly tint?: string;
  /** Direction of travel, in radians. */
  readonly angle: number;
}

/** Draws one baked frame with its point at (x, y), on whole pixels. */
function blit(ctx: CanvasRenderingContext2D, x: number, y: number, p: FlightPose, frame: number): void {
  const { side } = LOOKS[p.flight];
  const tint = p.tint ?? '#FFFFFF', step = aimStep(p.angle);
  const s = posedCanvas({
    key: flightKey(p.flight, tint, step, frame), grid: flightGrid(p.flight, tint, step, frame),
    sprite: { w: side, h: side }, origin: { col: side / 2, row: side / 2 }, tint: TRUE_COLOURS,
  });
  ctx.drawImage(s.canvas, Math.round(x) + s.dx, Math.round(y) + s.dy);
}

/**
 * Draws one shot with its point at (x, y). Whole pixels: between two of them
 * every cell of the art smears.
 */
export function paintFlight(ctx: CanvasRenderingContext2D, x: number, y: number, p: FlightPose, loopT: number): void {
  const { frames, aim }: Look = LOOKS[p.flight];
  blit(ctx, x, y, aim === 'level' ? { ...p, angle: 0 } : p, frames === 1 ? 0 : Math.floor(loopT * FRAME_HZ) % frames);
}

/** Draws the light behind a heavy shot, longer and thicker the more bodies it can still pass through. */
export function paintStreak(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, tint: string, pips: number): void {
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * 0.6;
  blit(ctx, x, y, { flight: 'streak', tint, angle }, Math.max(0, Math.min(STREAK_MAX, Math.round(pips))));
  ctx.globalAlpha = alpha;
}

/** A row of `count` two-cell dots above a shot: the bounces or the bodies it has left. */
export function paintPips(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, tint: string, count: number): void {
  const cos = Math.cos(angle), sin = Math.sin(angle), up = cos >= 0 ? -6 : 6;
  ctx.fillStyle = tint;
  for (let i = 0; i < count; i++) {
    const u = (i - (count - 1) / 2) * 4;
    cell(ctx, x + u * cos - up * sin, y + u * sin + up * cos, 2);
  }
}
