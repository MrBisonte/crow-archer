/**
 * Small objects lit by their shape: a thing says how high it stands at each
 * point and what it is made of, and the light works out its tones.
 *
 * The light stays up and to the left whatever way the thing is turned, so a
 * bomb that rolls and an arrow that turns are lit right at every angle, which
 * tones painted into a drawing cannot be.
 */

import { mixHex } from './pixel-grid';
import type { CellShape } from './stamps';

/** Six tones of one material, darkest first. */
export type Tones = readonly [string, string, string, string, string, string];

/** What a form is at one point. */
export interface Skin {
  /** How far the surface stands out of the ground, in cells. */
  readonly height: number;
  readonly tones: Tones;
  /** A tone the light does not touch: a flame, a printed letter. An index into `tones`. */
  readonly fixed?: number;
  /** Whether a face square to the light shows the last tone, the glint. */
  readonly polish?: 'gloss';
}

/** A form: what is at a point `u` cells along it and `v` across it, null for nothing. */
export type Form = (u: number, v: number) => Skin | null;

/** The way to the light: up, left and out of the ground. A unit vector. */
const LIGHT = { x: -0.5, y: -0.62, z: 0.605 } as const;

/** How far below a neighbour a cell stands before it is in the neighbour's shadow. */
const CAST = 1.6;

/** Tones of one colour. The shade leans blue and the light leans warm, so a dark tone is a colour and not a dirty one. */
export function tonesOf(c: string): Tones {
  return [mixHex(c, '#0A0820', 0.74), mixHex(c, '#120E30', 0.52), mixHex(c, '#1A1440', 0.26), c, mixHex(c, '#FFF2C8', 0.38), mixHex(c, '#FFFFFF', 0.78)];
}

/** The colours of a form turned to `angle` (radians), each cell by the way its surface faces. */
export function litShape(form: Form, angle: number): CellShape {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const lu = LIGHT.x * cos + LIGHT.y * sin, lv = LIGHT.y * cos - LIGHT.x * sin;
  return (u, v) => {
    const s = form(u, v);
    if (s === null) return null;
    if (s.fixed !== undefined) return s.tones[s.fixed] ?? null;
    // Past its edge a thing falls away, which is what lights one rim and darkens the other.
    const at = (a: number, b: number): number => form(a, b)?.height ?? s.height - 1.4;
    const du = (at(u + 0.7, v) - at(u - 0.7, v)) / 1.4, dv = (at(u, v + 0.7) - at(u, v - 0.7)) / 1.4;
    let lit = (LIGHT.z - du * lu - dv * lv) / Math.hypot(du, dv, 1);
    if (at(u + lu * 2.4, v + lv * 2.4) > s.height + CAST) lit -= 0.3;
    if (s.polish === 'gloss' && lit > 0.95) return s.tones[5];
    // The ground throws a little light back up onto what faces away.
    if (lit < -0.42) return s.tones[1];
    return s.tones[Math.max(0, Math.min(4, Math.floor(lit * 5.6)))]!;
  };
}

/** The height of a round bar of radius `r` at `v` across it. */
export const bar = (v: number, r: number): number => Math.sqrt(Math.max(0, r * r - v * v));

/** Tones the parts share: a material has one look wherever it is used. */
export const WOOD: Tones = ['#2C170C', '#4E2C14', '#7A4A20', '#A87034', '#D09A54', '#F0CC8C'];
export const STEEL: Tones = ['#1C2234', '#3A4458', '#66748C', '#98A6BC', '#CCD6E4', '#FFFFFF'];
export const GOLD: Tones = ['#4A2408', '#8A4E0C', '#C8841C', '#F0B830', '#FFE27A', '#FFFFF0'];
export const ICE: Tones = ['#0C2A4C', '#165C86', '#249CC4', '#5CDCF4', '#B4F6FF', '#FFFFFF'];
export const CHAR: Tones = ['#140A08', '#241210', '#3A1C14', '#5A2C18', '#8A4420', '#C06A2C'];
export const RED: Tones = ['#3A0A14', '#64101C', '#98182A', '#C82C34', '#E85A50', '#FF9C80'];
export const LEATHER: Tones = ['#24140C', '#422614', '#6A421E', '#94642E', '#BE8C48', '#E8C480'];
export const PAPER: Tones = ['#5A4632', '#8A7452', '#B8A47C', '#E2D4AE', '#F6EED2', '#FFFFFF'];

/** A slab with round corners and edges that roll off over `r` cells, `rise` high. Null outside it. */
export function slab(u: number, v: number, hu: number, hv: number, r: number, rise: number): number | null {
  const in_ = r - Math.hypot(Math.max(0, Math.abs(u) - hu + r), Math.max(0, Math.abs(v) - hv + r));
  return in_ <= 0 ? null : rise * Math.sqrt(1 - (1 - Math.min(1, in_ / r)) ** 2);
}

// ── Fire ─────────────────────────────────────────────────────────────────────

/** Frames in which a fire comes back to its start. */
export const FIRE_FRAMES = 6;

/** Fire from its edge to its heart. */
export const FIRE: Tones = ['#7C1608', '#C8340C', '#F26C10', '#FFAE1C', '#FFE070', '#FFFBE4'];

const hash = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth noise that repeats every `period` cells of `y`. */
function noise(x: number, y: number, period: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const wrap = (k: number): number => ((k % period) + period) % period;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, wrap(y0)), b = hash(x0 + 1, wrap(y0)), c = hash(x0, wrap(y0 + 1)), d = hash(x0 + 1, wrap(y0 + 1));
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * The heat of a flame, 1 at its heart and 0 where it ends, `up` of the way from
 * its foot (0) to its tip (1) and `across` from its middle (-1 to 1). The
 * tongues are noise that climbs one whole period over {@link FIRE_FRAMES}, so
 * the last frame runs into the first. `seed` sets one fire apart from another.
 */
export function heat(up: number, across: number, frame: number, seed: number): number {
  if (up < -0.3 || up > 1.15) return 0;
  const climb = (frame / FIRE_FRAMES) * 4;
  const lick = noise(across * 2.2 + seed * 9.7, up * 3.2 - climb, 4) * 0.7 + noise(across * 4.6 + seed * 5.3, up * 6.4 - climb * 2, 8) * 0.3;
  const wide = up < 0 ? Math.sqrt(1 - (up / 0.3) ** 2) : 1 - up * 0.78;
  const body = 1 - Math.abs(across) / Math.max(0.05, wide);
  return body * 1.25 - Math.max(0, up) * 0.55 + (lick - 0.5) * (0.5 + Math.max(0, up) * 2.4);
}

/** The colour of a heat, null where there is no fire. */
export function fireTone(h: number): string | null {
  if (h <= 0.08) return null;
  return h < 0.22 ? FIRE[0] : h < 0.4 ? FIRE[1] : h < 0.6 ? FIRE[2] : h < 0.82 ? FIRE[3] : h < 1.05 ? FIRE[4] : FIRE[5];
}
