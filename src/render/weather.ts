/**
 * The air of each map: leaves in the forest, embers in the castle, spores in
 * the maze, dust in the cavern, rain on the bastion. Looks only.
 *
 * Every fleck is worked out from the clock, so there is nothing to keep, no
 * roll that would move the run's own dice, and no place taken from the
 * particles of a fight. It goes down after the ground and before the bodies
 * and the shots, so it can never hide one.
 */

import type { MapKind } from '../sim/arena-map';
import { memoBy } from './paint-kit';
import type { PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS } from './posed-canvas';
import { clamp01 } from './stamps';

const TAU = Math.PI * 2;

/** The pictures a fleck turns through, one letter per cell. Every mark is two cells thick or more. */
const SHAPES = {
  leaf: [
    ['....aab', '..aaaab', '.aaabbb', 'aaabbbb', 'aabbbb.', 'bb.....'],
    ['..aaaa..', 'aaaaabbb', 'aabbbbbb', '..bbbb..'],
    ['baa....', 'baaaa..', 'bbbaaa.', 'bbbbaaa', '.bbbbaa', '.....bb'],
    ['..aabb..', 'aaabbbbb', 'aabbbbbb'],
  ],
  speck: [['.aa', 'aab', 'abb'], ['aa', 'bb']],
  spark: [['.aa.', 'aabb', 'abbb', '.bb.'], ['aa', 'ab']],
  drop: [['...aa', '...aa', '..aa.', '..aa.', '..aa.', '.bb..', '.bb..', 'bb...', 'bb...']],
  splash: [['..aa..', 'aabbaa', 'aabbaa'], ['aa....aa', 'aa....aa', '..bbbb..', '..bbbb..'], ['bb......bb', 'bb......bb']],
} as const satisfies Record<string, readonly (readonly string[])[]>;
type Shape = keyof typeof SHAPES;

/** A pair of tones: the lit cells, then the dark ones. */
type Pair = readonly [string, string];

/** What drifts over a map, and how. Lengths are canvas px, times are seconds. */
interface Air {
  readonly shape: Shape;
  readonly tones: readonly Pair[];
  /** How many are in the air at once, over the whole arena. */
  readonly count: number;
  /** How long one lasts before it starts again somewhere else. */
  readonly secs: number;
  /** How high over the ground it starts, and how high it ends. */
  readonly lift: { readonly from: number; readonly to: number };
  /** Where the wind has carried it by the end. */
  readonly drift: { readonly x: number; readonly y: number };
  /** How far it swings to each side on the way. */
  readonly sway: number;
  /** How solid it is at its most. */
  readonly alpha: number;
  /** What it turns into when it lands. Without one it lies there as it fell. */
  readonly lands?: Shape;
}

export const AIR: Record<MapKind, Air> = {
  forest: {
    shape: 'leaf', tones: [['#E8B850', '#A66A22'], ['#D67838', '#8A3E1C'], ['#BCCB56', '#6E822E']],
    count: 80, secs: 7, lift: { from: 90, to: 0 }, drift: { x: 90, y: 26 }, sway: 16, alpha: 0.9,
  },
  castle: {
    shape: 'spark', tones: [['#FFCB78', '#E06A22'], ['#F59A48', '#A84418']],
    count: 70, secs: 5, lift: { from: 4, to: 80 }, drift: { x: 22, y: -8 }, sway: 9, alpha: 0.7,
  },
  maze: {
    shape: 'spark', tones: [['#D8F0B0', '#7FA66A'], ['#B8E0D0', '#5E8E86']],
    count: 80, secs: 8, lift: { from: 14, to: 30 }, drift: { x: -30, y: 18 }, sway: 20, alpha: 0.6,
  },
  cavern: {
    shape: 'speck', tones: [['#D6D0E4', '#8A84A0'], ['#A9C8CE', '#5F8590']],
    count: 110, secs: 5, lift: { from: 110, to: 0 }, drift: { x: 8, y: 4 }, sway: 4, alpha: 0.75,
  },
  bastion: {
    shape: 'drop', tones: [['#C2D2E2', '#7F95AC'], ['#A9BDD2', '#6C8299']],
    count: 160, secs: 0.8, lift: { from: 260, to: 0 }, drift: { x: -80, y: 0 }, sway: 0, alpha: 0.7, lands: 'splash',
  },
};

/** One fleck on one frame: the ground under it, how high it is, and its look. */
export interface Fleck {
  readonly x: number;
  readonly y: number;
  readonly lift: number;
  readonly alpha: number;
  readonly shape: Shape;
  readonly frame: number;
  readonly tone: number;
}

/** The share of its life a fleck fades in over, and the same going out. */
const FADE = 0.15;
/** The share of its fall that is over when it comes to rest. The rest of its life it lies still. */
const LANDED = 0.8;

/** A figure from 0 to 1 that is the same every time for the same three numbers. */
function roll(i: number, life: number, salt: number): number {
  const v = Math.sin(i * 127.1 + life * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Every fleck over a `w` by `h` arena at `t` seconds. */
export function flecksAt(kind: MapKind, t: number, w: number, h: number): Fleck[] {
  const air = AIR[kind], falls = air.lift.to === 0;
  return Array.from({ length: air.count }, (_, i) => {
    const clock = t / air.secs + i / air.count;
    const life = Math.floor(clock), age = clock - life;
    const gone = falls ? Math.min(1, age / LANDED) : age;
    // On the ground, and how far through its rest there.
    const rest = falls ? clamp01((age - LANDED) / (1 - LANDED)) : 0;
    const shape = rest > 0 && air.lands ? air.lands : air.shape, frames = SHAPES[shape].length;
    const swing = Math.sin(gone * TAU * 1.5 + roll(i, life, 3) * TAU) * air.sway;
    return {
      x: wrap(roll(i, life, 1) * w + air.drift.x * gone + swing, w),
      y: wrap(roll(i, life, 2) * h + air.drift.y * gone, h),
      lift: air.lift.from + (air.lift.to - air.lift.from) * gone,
      alpha: air.alpha * clamp01(Math.min(age, 1 - age) / FADE),
      shape,
      frame: shape === air.lands ? Math.min(frames - 1, Math.floor(rest * frames)) : Math.floor(gone * 14 + i) % frames,
      tone: Math.floor(roll(i, life, 4) * air.tones.length),
    };
  });
}

const wrap = (v: number, size: number): number => ((v % size) + size) % size;

const key = (kind: MapKind, tone: number, shape: Shape, frame: number): string => `air|${kind}|${tone}|${shape}|${frame}`;

/** The picture of a fleck in its two tones. */
export const fleckGrid = memoBy(key, (kind: MapKind, tone: number, shape: Shape, frame: number): PixelGrid => {
  const [lit, dark] = AIR[kind].tones[tone]!;
  return SHAPES[shape][frame]!.map((row) => [...row].map((c) => (c === 'a' ? lit : c === 'b' ? dark : null)));
});

/** Under this a fleck is as good as on the ground, and its shadow is hidden by it. */
const SHADOW_FROM = 5;

/** The weather of `kind` at `t` seconds, over the arena `w` by `h` whose top edge is at `top`. */
export function paintWeather(ctx: CanvasRenderingContext2D, kind: MapKind, t: number, w: number, h: number, top: number): void {
  const alpha = ctx.globalAlpha, air = AIR[kind], shaded = air.lift.to === 0 && !air.lands;
  for (const f of flecksAt(kind, t, w, h)) {
    if (f.alpha <= 0) continue;
    const x = Math.round(f.x), y = Math.round(f.y) + top;
    if (shaded && f.lift > SHADOW_FROM) {
      ctx.globalAlpha = alpha * f.alpha * 0.3;
      ctx.fillStyle = '#000000';
      ctx.fillRect(x - 2, y, 4, 2);
    }
    // Off the top of the arena is under the bar.
    if (f.lift > y - top) continue;
    const grid = fleckGrid(kind, f.tone, f.shape, f.frame), gw = grid[0]!.length, gh = grid.length;
    const s = posedCanvas({
      key: key(kind, f.tone, f.shape, f.frame), grid, sprite: { w: gw, h: gh },
      origin: { col: gw >> 1, row: gh >> 1 }, tint: TRUE_COLOURS,
    });
    ctx.globalAlpha = alpha * f.alpha;
    ctx.drawImage(s.canvas, x + s.dx, y - Math.round(f.lift) + s.dy);
  }
  ctx.globalAlpha = alpha;
}
