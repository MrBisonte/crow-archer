/**
 * Pixel-art hit effects: baked once from pixelfx, then one `drawImage` each.
 *
 * `burst()` throws sparks out of a hit. It does not draw the hit: there is no
 * flare at the point of contact and nothing that says which way the blow went.
 * This paints that, and leaves the sparks `burst()` already throws alone, the
 * way `explosion.ts` paints a blast's body and leaves its sparks.
 *
 * ## Where the pixels come from
 *
 * `src/vendor/pixelfx` is a copy of github.com/patch-gg/pixelfx at `5294518`
 * (v0.3.1, MIT): all of `src/core`, and `hit-spark.js` from `src/fx/impacts`.
 * Nothing in the copy is edited, so a later upstream version drops in over it.
 * Every kind in {@link EFFECTS} is that one effect in another palette.
 *
 * ## Why it is baked
 *
 * A pixelfx effect is a small simulation that paints into a pixel buffer. Run
 * live, every hit on screen would step particles and composite a buffer on
 * every frame. The effect is seeded, so two hits of one kind in one direction
 * are the same pixels. They are therefore simulated once, cut into
 * still frames laid side by side on one canvas, and every later hit is a
 * `drawImage` out of that strip. `stamps.get` returns the cached canvas without
 * calling the painter (see `docs/design-patterns.md`).
 *
 * The direction of a blow is a float, and a cache keyed on a float misses on
 * every hit and keeps every canvas: `explosion.ts` names that leak. A blow is
 * snapped to {@link AIM_STEPS} directions, so the cache holds at most one strip
 * per kind per direction: 17 canvases.
 */

import { clearFrame, composite, createFrame, createFx } from '../vendor/pixelfx/core/index.js';
import * as hitSpark from '../vendor/pixelfx/fx/impacts/hit-spark.js';
import { stamps } from './stamps';

/**
 * Each hit the game draws, as a dark-to-bright colour ramp. The colours follow
 * the sparks `burst()` already throws for the same event, so the flare and its
 * sparks read as one hit.
 *
 * An `aimed` kind has its long ray along the blow and is baked once per
 * direction. A block has no direction in its event, so its ray points up and
 * its sparks rain back down.
 */
const EFFECTS = {
  /** A blade or a point lands on a body. */
  steel: { aimed: true, palette: ['#1c2030', '#4a5068', '#8088a0', '#b8c0d0', '#e0e6f0', '#f4f8ff', '#ffffff'] },
  /** The same blow from a burning blade. */
  fire: { aimed: true, palette: ['#4a1712', '#c9281f', '#f2561d', '#ff8a2a', '#ffe26b', '#fff3a6', '#ffffff'] },
  /** A shield stops a blow. */
  block: { aimed: false, palette: ['#2a1a08', '#6a4410', '#b07a1a', '#e8b030', '#ffe066', '#fff6c4', '#ffffff'] },
} as const;

export type HitFxKind = keyof typeof EFFECTS;

/** How many directions an aimed effect is baked in. */
export const AIM_STEPS = 8;

/**
 * How far below the hit the effect's floor sits, in px. Chips and sparks fall
 * to it and bounce. A hit event carries the struck body's world position,
 * which sits 8 to 10 px above its feet (a hero is drawn from row 22 of 32, a
 * soldier from row 16 of 24), so this puts the floor at the feet.
 */
const FLOOR_DROP = 9;

/**
 * How strong the effect's soft light is, 0 to 1. `explosion.ts` keeps glow out
 * of a blast because every other sprite here is hard-edged; this is the same
 * knob for a hit.
 */
const LIGHT = 0;

/**
 * The scratch buffer the effect is simulated in, with the hit at its centre.
 * Measured over all eight directions, nothing is painted more than 95 px from
 * the hit; {@link bakeHitFx} crops the result to what was.
 */
const SCRATCH = 256;

/** Which of the {@link AIM_STEPS} directions `angle` (radians) snaps to. */
export function aimStep(kind: HitFxKind, angle: number): number {
  if (!EFFECTS[kind].aimed) return 0;
  const step = Math.round(angle / ((Math.PI * 2) / AIM_STEPS)) % AIM_STEPS;
  return (step + AIM_STEPS) % AIM_STEPS;
}

/** One effect in one direction: equal-sized RGBA frames, cropped to their ink. */
export interface BakedHitFx {
  /** Frame size in px. */
  readonly w: number;
  readonly h: number;
  /** Where the hit sits inside a frame. */
  readonly ox: number;
  readonly oy: number;
  readonly frames: readonly Uint8ClampedArray<ArrayBuffer>[];
}

/**
 * Simulates one effect in one direction and returns its frames.
 *
 * Pure: no canvas and no cache, so it runs under Node and a test can read the
 * pixels.
 */
export function bakeHitFx(kind: HitFxKind, step: number): BakedHitFx {
  const { aimed, palette } = EFFECTS[kind];
  const { duration, fps } = hitSpark.meta;
  const mid = SCRATCH / 2;
  const fx = createFx(hitSpark, {
    x: mid,
    y: mid + FLOOR_DROP,
    height: FLOOR_DROP,
    aim: aimed ? (step * Math.PI * 2) / AIM_STEPS : -Math.PI / 2,
    palette,
    light: LIGHT,
  });
  const scratch = createFrame(SCRATCH, SCRATCH);
  const full: Uint8ClampedArray[] = [];
  let x0 = SCRATCH, y0 = SCRATCH, x1 = -1, y1 = -1;
  for (let i = 0; i < Math.round(duration * fps); i++) {
    fx.update(1 / fps);
    clearFrame(scratch);
    fx.draw(scratch);
    const px = composite(scratch, new Uint8ClampedArray(SCRATCH * SCRATCH * 4), null);
    for (let y = 0; y < SCRATCH; y++) {
      for (let x = 0; x < SCRATCH; x++) {
        if (px[(y * SCRATCH + x) * 4 + 3] === 0) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    full.push(px);
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const frames = full.map((px) => {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const from = ((y0 + y) * SCRATCH + x0) * 4;
      out.set(px.subarray(from, from + w * 4), y * w * 4);
    }
    return out;
  });
  return { w, h, ox: mid - x0, oy: mid - y0, frames };
}

/** A baked effect on a canvas: its frames side by side, left to right. */
interface Strip {
  readonly canvas: HTMLCanvasElement;
  readonly w: number;
  readonly h: number;
  readonly ox: number;
  readonly oy: number;
  readonly count: number;
}

const strips = new Map<string, Strip>();

function stripFor(kind: HitFxKind, step: number): Strip {
  const key = `hitfx|${kind}|${step}`;
  let strip = strips.get(key);
  if (!strip) {
    const { w, h, ox, oy, frames } = bakeHitFx(kind, step);
    const canvas = stamps.get(key, w * frames.length, h, (g) => {
      frames.forEach((px, i) => g.putImageData(new ImageData(px, w, h), i * w, 0));
    });
    strip = { canvas, w, h, ox, oy, count: frames.length };
    strips.set(key, strip);
  }
  return strip;
}

/**
 * How long a hit effect is on screen, in seconds. The caller owns the timer, as
 * it does for a blast; this is the number it divides by.
 */
export const HIT_FX_SECS: number = hitSpark.meta.duration;

/** Everything a hit effect needs. Nothing about who struck or what was hit. */
export interface HitFxPose {
  readonly kind: HitFxKind;
  /** Canvas position of the hit. */
  readonly x: number;
  readonly y: number;
  /** The way the blow travelled, in radians. Ignored by an effect with no aim. */
  readonly angle: number;
  /** 0..1 through the effect's life. Outside that range paints nothing. */
  readonly age: number;
}

export function paintHitFx(ctx: CanvasRenderingContext2D, p: HitFxPose): void {
  if (p.age < 0 || p.age >= 1) return;
  const s = stripFor(p.kind, aimStep(p.kind, p.angle));
  const i = Math.floor(p.age * s.count);
  ctx.drawImage(
    s.canvas, i * s.w, 0, s.w, s.h,
    Math.round(p.x) - s.ox, Math.round(p.y) - s.oy, s.w, s.h,
  );
}
