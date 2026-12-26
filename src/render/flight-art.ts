/**
 * Everything that flies, as pixel art: arrows, javelins, spells, darts and
 * the enemy's bolts.
 *
 * Each look is a function of the cell, along the heading and across it. It is
 * baked once per heading and frame, outlined, and kept: the heading is snapped
 * to {@link AIM_STEPS} directions, because a cache keyed on a float leaks. One
 * cell is one canvas pixel, the scale of the bodies that loose them.
 *
 * Single player and a match draw from here, so a shot looks the same in both.
 */

import { cell } from './cell-plot';
import { memoBy } from './paint-kit';
import { makePixelGrid, mixHex, selectiveOutline, shadeHex, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS } from './posed-canvas';
import { rasteriseSolid, type CellShape } from './stamps';

/** How many headings a shot is baked in: a step is 11.25 degrees. */
export const AIM_STEPS = 32;

/** Still frames of a shot that burns or crackles. */
export const FRAMES = 3;

/** How fast the frames turn over, per second. */
const FRAME_HZ = 12;

/** Half the narrowest band, in cells: two cells wide on an axis, solid on a diagonal. */
const HALF_MIN = 1.25;

/** The dark every outline is mixed toward. */
const INK = '#07080E';

/** A shot's look: how big its frame is, how many frames it has, and what is in a cell. */
interface Look {
  readonly side: number;
  readonly frames: number;
  /** A streak of light has no ink round it: drawn see-through, the ink would be all that shows. */
  readonly edge?: 'bare';
  /** `lit` is -1 or 1: the sign of `v` on the side that faces the light. */
  readonly shape: (tint: string, frame: number, lit: number) => CellShape;
}

/** The tones of a coloured part: the lit edge, the colour, the shaded edge. */
const tones = (c: string): readonly [string, string, string] => [mixHex(c, '#FFFFFF', 0.45), c, shadeHex(c, 0.55)];

/** The lit tone on the side toward the light and the shaded one on the other. */
const twoTone = (v: number, lit: number, [hi, , dark]: readonly [string, string, string]): string => (v * lit > 0 ? hi : dark);

/** A leaf or a point from `from` to `to`, `half` cells either side at its widest, which is `swell` of the way along. */
function blade(u: number, v: number, from: number, to: number, half: number, swell: number): boolean {
  if (u < from || u > to) return false;
  const t = (u - from) / (to - from);
  return Math.abs(v) <= Math.max(0.6, half * (t < swell ? t / swell : (1 - t) / (1 - swell)));
}

const WOOD = tones('#A9763A');
const STEEL = tones('#A9B4C6');

/** A shaft, a head and three feathers: `head` and `feather` carry the colour that names the arrow. */
function arrow(head: string, feather: string): Look['shape'] {
  return (_tint, _frame, lit) => (u, v) => {
    if (blade(u, v, 7, 16, 3.4, 0.25)) return twoTone(v, lit, tones(head));
    // The feathers sweep back from the shaft, with a notch behind them.
    const back = -6 - Math.abs(v) * 0.9;
    if (Math.abs(v) < 3.4 && u < back && u > back - 5) return twoTone(v, lit, tones(feather));
    return u > -11 && u < 9 && Math.abs(v) < HALF_MIN ? twoTone(v, lit, WOOD) : null;
  };
}

/** The tongue of a flame trailing back from `at`: white-hot, amber, orange, its tip lashing by frame. */
function flame(u: number, v: number, at: number, len: number, half: number, frame: number): string | null {
  const back = at - u;
  if (back < -half || back > len) return null;
  const t = Math.max(0, back) / len;
  const sway = Math.sin(t * 5 + frame * 2.1) * half * 0.55 * t;
  const wide = back < 0 ? Math.sqrt(1 - (back / half) ** 2) : 1 - t;
  const d = Math.abs(v - sway) / (half * wide + 0.001);
  if (d > 1) return null;
  if (d < 0.4 && t < 0.35) return '#FFF3C0';
  return d < 0.7 && t < 0.65 ? '#FFB400' : '#F2600F';
}

/** The arrow burning from the head back. */
const fireArrow: Look['shape'] = (tint, frame, lit) => {
  const under = arrow('#FFB400', '#B23A00')(tint, frame, lit);
  return (u, v) => flame(u, v, 13, 13 + frame, 4.6, frame) ?? under(u, v);
};

/** A javelin `len` cells long: a thick haft, two bindings in `band`, a leaf head `head` cells long, a steel butt. */
function javelin(len: number, head: number, band: string): Look['shape'] {
  const h = len / 2;
  return (_tint, _frame, lit) => (u, v) => {
    if (blade(u, v, h - head, h, head / 3, 0.35)) return twoTone(v, lit, STEEL);
    if (blade(u, v, -h, -h + 5, 2.6, 0.8)) return STEEL[2];
    if (u < -h + 4 || u > h - head + 2 || Math.abs(v) > 1.6) return null;
    const bound = (u > h - head - 4 && u < h - head) || (u > -3 && u < 1);
    return bound ? twoTone(v, lit, tones(band)) : twoTone(v, lit, WOOD);
  };
}

/** A ball of light with a tail in its own colour that breaks up toward the end. */
const orb: Look['shape'] = (tint, frame, lit) => (u, v) => {
  const [hi, mid, dark] = tones(tint);
  const r = Math.hypot(u - 3, v);
  if (Math.hypot(u - 4, v + lit * -1) < 1.7) return '#FFFFFF';
  if (r < 3.2) return hi;
  if (r < 5) return mid;
  const t = (3 - u) / (13 + frame);
  if (t <= 0 || t > 1) return null;
  const wave = Math.sin(u * 0.8 + frame * 2.1) * 1.1 * t;
  return Math.abs(v - wave) < 4 * (1 - t) + 0.6 ? (t > 0.5 ? dark : mid) : null;
};

/** The ball of fire: a coal and its flame. */
const fireOrb: Look['shape'] = (_tint, frame) => (u, v) => flame(u, v, 3, 14 + frame, 6, frame);

/** A straight beam, white inside its colour, pointed at both ends. */
const beam: Look['shape'] = (tint) => (u, v) => {
  const w = Math.min(3.4, (23 - Math.abs(u)) * 0.6);
  if (Math.abs(v) > w) return null;
  return Math.abs(v) < HALF_MIN && Math.abs(u) < 19 ? '#FFFFFF' : tint;
};

/** A short dart: a bright point ahead of a coloured body. */
const dart: Look['shape'] = (tint, _frame, lit) => (u, v) => {
  if (blade(u, v, 2, 11, 2.8, 0.2)) return '#FFFFFF';
  return u > -10 && u < 4 && Math.abs(v) < 0.6 + (u + 10) * 0.16 + 0.65 ? twoTone(v, lit, tones(tint)) : null;
};

/** The enemy's shard: a barbed splinter, its core lit. */
const shard: Look['shape'] = (tint, _frame, lit) => (u, v) => {
  if (Math.abs(v) < HALF_MIN && u > -4 && u < 6) return tones(tint)[0];
  if (blade(u, v, -9, 10, 3.6, 0.7)) return twoTone(v, lit, tones(tint));
  return null;
};

/** The enemy's lobbed bomb: a coal with a pulsing rim. Round, because it threatens a place and not a line. */
const lob: Look['shape'] = (tint, frame) => (u, v) => {
  const r = Math.hypot(u, v), rim = 5 + frame * 0.8;
  if (r > rim) return null;
  return r < 2.2 ? '#FFF3C0' : r < rim - 1.6 ? '#FFB400' : tint;
};

/** The most a streak can say: a longer one would be drawn as a wall. */
const STREAK_MAX = 6;

/** The light behind a heavy shot. Its frame is how many bodies the shot can still pass through. */
const streak: Look['shape'] = (tint, pips) => (u, v) => {
  const tail = -16 - 4 * pips;
  if (u < tail || u > 15) return null;
  // Widest at the middle of the arrow and wider than its feathers, or the
  // arrow would cover it; drawn to a point at the head and behind.
  const half = (4 + pips * 0.6) * (u < 0 ? 1 - u / tail : 1 - u / 15);
  const d = Math.abs(v) / half;
  return d > 1 ? null : d < 0.55 ? tint : shadeHex(tint, 0.72);
};

/** Every shot by name. A new shot is a new row here. */
const LOOKS = {
  arrow: { side: 38, frames: 1, shape: arrow('#F0C830', '#D9D2BE') },
  /** An arrow whose feathers are its owner's colour. */
  teamArrow: { side: 38, frames: 1, shape: (tint, f, lit) => arrow('#F0C830', tint)(tint, f, lit) },
  fireArrow: { side: 42, frames: FRAMES, shape: fireArrow },
  bounceArrow: { side: 38, frames: 1, shape: arrow('#7AF0FF', '#1FA6C4') },
  javelin: { side: 58, frames: 1, shape: javelin(50, 13, '#8A2020') },
  /** The javelin cut down to lie on the ground as a pickup. */
  shortJavelin: { side: 48, frames: 1, shape: javelin(38, 9, '#39E0FF') },
  orb: { side: 38, frames: FRAMES, shape: orb },
  fireOrb: { side: 42, frames: FRAMES, shape: fireOrb },
  beam: { side: 52, frames: 1, shape: beam },
  dart: { side: 28, frames: 1, shape: dart },
  shard: { side: 28, frames: 1, shape: shard },
  lob: { side: 20, frames: FRAMES, shape: lob },
  streak: { side: 86, frames: STREAK_MAX + 1, edge: 'bare', shape: streak },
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
  // The light is up and to the left. `v` grows along (-sin, cos).
  const lit = Math.sin(angle) - Math.cos(angle) >= 0 ? 1 : -1;
  const at = rasteriseSolid(side, angle, shape(tint, frame, lit));
  const g = makePixelGrid(side, side);
  return g.map((row, y) => row.map((_, x) => at(x, y)));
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
  const { frames } = LOOKS[p.flight];
  blit(ctx, x, y, p, frames === 1 ? 0 : Math.floor(loopT * FRAME_HZ) % frames);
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
