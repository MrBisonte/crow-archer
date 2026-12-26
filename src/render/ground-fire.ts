/**
 * Fire that stands on the ground, as pixel art: the patch a fire arrow or a
 * fire bomb leaves burning, and the flame a pickup is made of.
 *
 * A patch is three pieces: the light it throws on the grass, a bed of scorched
 * earth and embers, and tongues of flame at different depths. It burns down
 * through {@link STAGES} sizes in its last second rather than fading, because
 * a see-through fire reads as a fire that no longer burns, and it still does.
 */

import { CHAR, FIRE, FIRE_FRAMES, fireTone, heat } from './lit-form';
import { memoBy } from './paint-kit';
import { selectiveOutline, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS } from './posed-canvas';

/** The side of a patch's frame. */
export const SIDE = 56;

/** Where a patch's point is in its frame: low, because fire goes up. */
const FOOT = { x: SIDE / 2, y: 36 } as const;

/** The sizes a patch burns down through, the last one its full size. */
export const STAGES = 4;

/** How many patches there are to tell apart. */
export const VARIANTS = 3;

/** Half the bed's width and height, in cells. The reach of the damage is a circle as wide. */
const BED = { x: 19, y: 11 } as const;

/** One tongue of flame: where its foot is, how high and how wide (each way) it stands. */
export interface Tongue {
  readonly x: number;
  readonly y: number;
  readonly high: number;
  readonly wide: number;
  readonly seed: number;
}

/** The colour of the hottest of `tongues` at (x, y), null where none burns. */
export function flameAt(tongues: readonly Tongue[], x: number, y: number, frame: number): string | null {
  return fireTone(Math.max(...tongues.map((t) => heat((t.y - y) / t.high, (x - t.x) / t.wide, frame, t.seed))));
}

/** The tongues of a patch: a tall one in the middle and low ones round the bed, shorter as it burns down. */
function tonguesOf(variant: number, stage: number): readonly Tongue[] {
  const size = 0.4 + (0.6 * stage) / (STAGES - 1), v = variant * 7;
  return ([[-1, -1, 27, 8.5], [-10, -2, 17, 6], [9, -3, 19, 6.5], [-5, 5, 14, 6], [6, 5, 16, 6], [14, 2, 10, 4.5], [-14, 3, 10, 4.5]] as const)
    .map(([x, y, high, wide], i) => ({
      x: (variant % 2 === 0 ? x : -x) * (0.6 + size * 0.4), y, high: high * size * (0.86 + ((i * 5 + v) % 4) * 0.09), wide: wide * (0.5 + size * 0.5), seed: i + v,
    }));
}

const cellNoise = (x: number, y: number): number => {
  const s = Math.sin(x * 12.99 + y * 78.23) * 43758.5453;
  return s - Math.floor(s);
};

/** The bed: scorched earth with a broken edge, and embers in it that glow by turns. */
function bedAt(x: number, y: number, variant: number, frame: number): string | null {
  // Two cells to a clod, or the edge is dust that the scale deletes.
  const cx = Math.floor(x / 2), cy = Math.floor(y / 2), n = cellNoise(cx + variant * 31, cy);
  const r = Math.hypot(((cx + 0.5) * 2) / BED.x, ((cy + 0.5) * 2) / BED.y);
  if (r > 1.02 - n * 0.3) return null;
  const glow = r < 0.86 && n > 0.72 ? (Math.floor(n * 97) + frame) % FIRE_FRAMES : -1;
  if (glow >= 0) return glow < 2 ? FIRE[3] : glow < 4 ? FIRE[2] : FIRE[1];
  return n < 0.4 ? CHAR[0] : r > 0.75 ? CHAR[2] : CHAR[1];
}

const patchKey = (variant: number, stage: number, frame: number): string => `fire|${variant}|${stage}|${frame}`;

/** One frame of a patch without the light it throws. */
export const patchGrid = memoBy(patchKey, (variant: number, stage: number, frame: number): PixelGrid => {
  const tongues = tonguesOf(variant, stage);
  const cells = (at: (x: number, y: number) => string | null): PixelGrid =>
    Array.from({ length: SIDE }, (_, y) => Array.from({ length: SIDE }, (__, x) => at(x + 0.5 - FOOT.x, y + 0.5 - FOOT.y)));
  const flames = selectiveOutline(cells((x, y) => flameAt(tongues, x, y, frame)), FIRE[0]);
  const bed = cells((x, y) => bedAt(x, y, variant, frame));
  return flames.map((row, y) => row.map((c, x) => c ?? bed[y]![x] ?? null));
});

/** The light a patch throws on the ground: rings of cells that thin out by a checker, not by a blur. */
export const glowGrid = memoBy((beat: number) => `${beat}`, (beat: number): PixelGrid => {
  const r = 24 + beat;
  return Array.from({ length: SIDE }, (_, y) => Array.from({ length: SIDE }, (__, x) => {
    const cx = Math.floor(x / 2), cy = Math.floor(y / 2);
    const d = Math.hypot(cx * 2 + 1 - SIDE / 2, (cy * 2 + 1 - SIDE / 2) * 1.35) / r;
    return d > 1.1 || (d > 0.72 && (cx + cy) % 2 === 1) ? null : '#FF7A1F';
  }));
});

/** How fast the light swells and falls back, in frames of fire to a beat. */
const GLOW_BEATS = [0, 1, 2, 1] as const;

/** What a burning patch needs to be drawn. */
export interface PatchPose {
  /** Seconds left to burn. */
  readonly life: number;
  /** The patch's own clock, in radians: nine to the second. */
  readonly phase: number;
}

/** Which size a patch with `life` seconds left has burnt down to. It is full until its last second. */
export const stageOf = (life: number): number => Math.max(0, Math.min(STAGES - 1, Math.ceil(life * STAGES) - 1));

/** Draws a burning patch with its middle at (x, y), on whole pixels. */
export function paintPatch(ctx: CanvasRenderingContext2D, x: number, y: number, p: PatchPose): void {
  const px = Math.round(x), py = Math.round(y), tick = Math.floor(p.phase * 1.4);
  // A patch does not move, so where it lies is what tells it from its neighbours.
  const variant = Math.abs(px + py * 3) % VARIANTS, stage = stageOf(p.life), frame = tick % FIRE_FRAMES;
  const beat = GLOW_BEATS[Math.floor(tick / 2) % GLOW_BEATS.length]!;
  const glow = posedCanvas({
    key: `fire|glow|${beat}`, grid: glowGrid(beat), sprite: { w: SIDE, h: SIDE }, origin: { col: SIDE / 2, row: SIDE / 2 }, tint: TRUE_COLOURS,
  });
  const patch = posedCanvas({
    key: patchKey(variant, stage, frame), grid: patchGrid(variant, stage, frame),
    sprite: { w: SIDE, h: SIDE }, origin: { col: FOOT.x, row: FOOT.y }, tint: TRUE_COLOURS,
  });
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * (0.1 + 0.05 * stage);
  ctx.drawImage(glow.canvas, px + glow.dx, py + glow.dy);
  ctx.globalAlpha = alpha;
  ctx.drawImage(patch.canvas, px + patch.dx, py + patch.dy);
}
