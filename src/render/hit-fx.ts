/**
 * The flare where a blow lands: a hard-edged mark at the point of contact that
 * shows which way the blow went.
 *
 * `burst()` throws a hit's sparks in random directions. It cannot show where the
 * blow landed or which way it travelled. This paints that, and leaves the sparks
 * to `burst()`, the way `explosion.ts` paints a blast's body and leaves its
 * sparks. pixelfx is a reference for the look only: no pixelfx code is used
 * (`docs/adr/0001-use-pixelfx-as-reference-only.md`).
 *
 * The pattern is the one `explosion.ts` uses. Each frame is a function of the
 * cell, rasterised once into a stamp through `stamps`. The direction of a blow
 * is a float, and a cache keyed on a float leaks, so it is snapped to
 * {@link AIM_STEPS} directions. Every frame after the first bake is one
 * `drawImage`. Every cell is opaque or empty: no glow, no alpha.
 */

import { fillRuns, stamps } from './stamps';

/**
 * How long a flare is on screen, in seconds. The caller owns the timer and
 * divides by this. The release and the freeze of a blow last about 0.14 s
 * (`docs/playbooks/effects.md`); the flare holds for twice that, then is gone
 * while `burst()`'s sparks still fly.
 */
export const HIT_FX_SECS = 0.28;

/** Each hit the game draws, hottest colour first. The colours follow the
 *  sparks `burst()` throws for the same event, so flare and sparks read as one. */
const KINDS = {
  /** A blade or a point lands on a body. */
  steel: { aimed: true, core: '#FFFFFF', hot: '#E0E6F0', body: '#A8B0C8', edge: '#5A6078' },
  /** The same blow from a burning blade. */
  fire: { aimed: true, core: '#FFFFFF', hot: '#FFE26B', body: '#FF8A2A', edge: '#C9281F' },
  /** A shield stops a blow. The event has no direction, so the flare points up. */
  block: { aimed: false, core: '#FFFFFF', hot: '#FFE066', body: '#FFB400', edge: '#B07A1A' },
} as const;

export type HitFxKind = keyof typeof KINDS;
type Ramp = (typeof KINDS)[HitFxKind];
const KIND_ORDER: readonly HitFxKind[] = ['steel', 'fire', 'block'];

/** How many directions an aimed flare is baked in. */
export const AIM_STEPS = 8;

/** How many still frames the life is cut into: one per 2.8 game frames at 60 fps. */
export const FRAMES = 6;

/** World px per stamp cell. Hard 2x2 blocks, the same grain as a blast. */
const CHUNK = 2;

/**
 * Half the narrowest mark, in cells. The canvas only scales down, to 0.69 at
 * the smallest, and a one-cell mark loses whole rows on the way
 * (`a-hairline-mark-is-deleted-not-thinned`). A band this far either side of
 * its line is two cells wide on an axis, and stays solid on a diagonal, where
 * a band of exactly two cells breaks into a one-cell staircase.
 */
const HALF_MIN = 1.25;

/** The stamp's side, in cells, with the point of contact at its centre. */
export const SIDE = 34;

/** Which of the {@link AIM_STEPS} directions `angle` (radians) snaps to. */
export function aimStep(kind: HitFxKind, angle: number): number {
  if (!KINDS[kind].aimed) return 0;
  const step = Math.round(angle / ((Math.PI * 2) / AIM_STEPS)) % AIM_STEPS;
  return (step + AIM_STEPS) % AIM_STEPS;
}

/** The direction a baked step points, in radians. A block points up. */
function stepAngle(kind: HitFxKind, step: number): number {
  return KINDS[kind].aimed ? (step * Math.PI * 2) / AIM_STEPS : -Math.PI / 2;
}

/** A colour at one point: `u` cells along the blow, `v` cells across it. */
type Shape = (u: number, v: number) => string | null;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

/** How long one piece of the broken ray is, and each gap between pieces, in cells. */
const PIECE = 3;

/**
 * The flare at one instant `t` (0..1): a white core at the point of contact,
 * short rays across the blow, and a long ray along it. The ray shoots out over
 * the first 45% of the life, then leaves the core and flies on, and breaks into
 * pieces after 60%. The core and the cross rays are gone by half the life.
 *
 * Pieces are counted back from the head and only whole ones are kept, so no
 * piece is a sliver one cell long. A ray shorter than one piece is gone.
 */
function spike(t: number, c: Ramp): Shape {
  const head = 15 * easeOut(clamp01(t / 0.45));
  const flown = 15 * clamp01((t - 0.45) / 0.55);
  const breaking = t > 0.6;
  const tail = breaking ? head - Math.floor((head - flown) / PIECE) * PIECE : flown;
  const core = 5 * (1 - t / 0.45);
  const cross = 6 * (1 - t / 0.5);
  return (u, v) => {
    if (core > 0 && Math.abs(u) + Math.abs(v) < core) return c.core;
    if (u >= tail && u < head) {
      const half = Math.max(HALF_MIN, 3.5 * (1 - (u - tail) / Math.max(1, head - tail)));
      const gap = breaking && Math.floor((head - u) / PIECE) % 2 === 1;
      if (Math.abs(v) < half && !gap) return u < (tail + head) / 2 ? c.hot : c.body;
    }
    if (cross > 0 && Math.abs(u) < HALF_MIN && Math.abs(v) < cross) return c.edge;
    if (cross > 0 && Math.abs(v) < HALF_MIN && u < 0 && u > -cross * 0.6) return c.body;
    return null;
  };
}

/** A frame on the stamp's cell grid, row by row, `null` where it is empty. */
type Cells = (string | null)[];

/**
 * One frame of one flare on the stamp's cell grid, `null` where it is empty.
 * Pure, so a test reads the cells without a canvas.
 */
export function flareCells(kind: HitFxKind, step: number, frame: number): (x: number, y: number) => string | null {
  // Sampled at the middle of the frame's slice, so frame 0 is not the empty
  // instant before the blow lands.
  const shape = spike((frame + 0.5) / FRAMES, KINDS[kind]);
  const angle = stepAngle(kind, step);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const raw: Cells = new Array<string | null>(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const dx = x + 0.5 - SIDE / 2;
      const dy = y + 0.5 - SIDE / 2;
      raw[y * SIDE + x] = shape(dx * cos + dy * sin, dy * cos - dx * sin);
    }
  }
  const kept = withoutHairlines(raw);
  return (x, y) => kept[y * SIDE + x] ?? null;
}

/** Whether the 2x2 block with its top-left cell at (x, y) is filled. */
function blockAt(cells: Cells, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x + 1 >= SIDE || y + 1 >= SIDE) return false;
  const i = y * SIDE + x;
  return cells[i] != null && cells[i + 1] != null && cells[i + SIDE] != null && cells[i + SIDE + 1] != null;
}

/**
 * Drops every cell that is not inside a filled 2x2 block. Rotating a band onto
 * the grid leaves one-cell nibs at its ends and corners, and a one-cell mark
 * does not survive the scale to the screen (see {@link HALF_MIN}).
 */
function withoutHairlines(cells: Cells): Cells {
  return cells.map((colour, i) => {
    const x = i % SIDE;
    const y = Math.floor(i / SIDE);
    const held = blockAt(cells, x, y) || blockAt(cells, x - 1, y) || blockAt(cells, x, y - 1) || blockAt(cells, x - 1, y - 1);
    return held ? colour : null;
  });
}

/** Stamps by (kind, step, frame), memoised so a frame builds no key string. */
const slots: (HTMLCanvasElement | undefined)[] = new Array<undefined>(KIND_ORDER.length * AIM_STEPS * FRAMES);

function flareStamp(kind: HitFxKind, step: number, frame: number): HTMLCanvasElement {
  const slot = (KIND_ORDER.indexOf(kind) * AIM_STEPS + step) * FRAMES + frame;
  const hit = slots[slot];
  if (hit) return hit;
  const cells = flareCells(kind, step, frame);
  const made = stamps.get(`hitfx|${kind}|${step}|${frame}`, SIDE, SIDE, (g, w, h) => fillRuns(g, w, h, cells));
  slots[slot] = made;
  return made;
}

/** Everything a flare needs. Nothing about who struck or what was hit. */
export interface HitFxPose {
  readonly kind: HitFxKind;
  /** Canvas position of the point of contact. */
  readonly x: number;
  readonly y: number;
  /** The way the blow travelled, in radians. A block ignores it. */
  readonly angle: number;
  /** 0..1 through the flare's life. Outside that range paints nothing. */
  readonly age: number;
}

/** Paints one frame of a flare, centred on the point of contact. One `drawImage`. */
export function paintHitFx(ctx: CanvasRenderingContext2D, p: HitFxPose): void {
  if (!(p.age >= 0) || p.age >= 1) return;
  const frame = Math.min(FRAMES - 1, Math.floor(p.age * FRAMES));
  const stamp = flareStamp(p.kind, aimStep(p.kind, p.angle), frame);
  const size = SIDE * CHUNK;
  const smooth = ctx.imageSmoothingEnabled;
  // Smoothing would blur the 2x2 blocks back into the glow this avoids.
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(stamp, Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
  ctx.imageSmoothingEnabled = smooth;
}
