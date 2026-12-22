/**
 * The sapper's shock round in flight: fast, straight, and spent on the first
 * thing it touches. Until now it had no art and was drawn as an arrow.
 *
 * Painted the way `hit-fx.ts` paints a flare: each look is a function of the
 * cell, rasterised once per direction and frame into a stamp through `stamps`,
 * hard-edged, no glow. The heading is snapped to {@link AIM_STEPS} directions,
 * because a cache keyed on a float leaks.
 *
 * Two looks are kept while Alex picks one on screen; the loser is deleted with
 * its switch.
 */

import { TEAM_COLOURS } from './palette';
import { type CellShape, clamp01, fillRuns, rasteriseSolid, stamps } from './stamps';

/** The two candidate looks. */
export type ShockLook = 'dart' | 'zigzag';

/** Which look is drawn. Temporary, until the pick. */
let current: ShockLook = 'dart';

/** Sets the look every shock round is drawn in. Temporary, until the pick. */
export function setShockLook(look: ShockLook): void {
  current = look;
}

/** How many headings a round is baked in. */
export const AIM_STEPS = 16;

/** Still frames of the crackle. */
export const FRAMES = 2;

/** How fast the crackle flips between its frames, per second. */
const CRACKLE_HZ = 12;

/** The stamp's side, in cells, with the round's centre at its centre. */
export const SIDE = 18;

/** World px per stamp cell, the grain of a blast and a flare. */
const CHUNK = 2;

/** Half the narrowest band, in cells: two cells wide on an axis, solid on a diagonal. */
const HALF_MIN = 1.25;

const CORE = '#FFFFFF';

/** A white head on a short body in the firing side's colour; two side ticks crackle along it. */
function dart(frame: number, tint: string): CellShape {
  const tickU = frame === 0 ? -1.5 : -4;
  return (u, v) => {
    if (u > 2 && u < 7.5 && Math.abs(u - 4.5) + Math.abs(v) < 2.6) return CORE;
    if (u > -6.5 && u <= 3 && Math.abs(v) < HALF_MIN) return tint;
    if (Math.abs(u - tickU) < 1 && Math.abs(v) < 3.5) return tint;
    return null;
  };
}

/** A white head trailing a jagged bolt in the firing side's colour; the bends shift each frame. */
function zigzag(frame: number, tint: string): CellShape {
  return (u, v) => {
    if (u > 4 && u < 8 && Math.abs(v) < 1.6) return CORE;
    if (u < -7 || u > 4.5) return null;
    // A triangle wave across the body, 4 cells per leg, shifted by the frame.
    const p = (u + 8 + frame * 4) / 8;
    const tri = 4 * Math.abs(p - Math.floor(p + 0.5)) - 1;
    const centre = 2.2 * tri * clamp01((4.5 - u) / 3);
    return Math.abs(v - centre) < HALF_MIN ? tint : null;
  };
}

const LOOKS: Readonly<Record<ShockLook, (frame: number, tint: string) => CellShape>> = { dart, zigzag };

/** Which of the {@link AIM_STEPS} headings `angle` (radians) snaps to. */
export function aimStep(angle: number): number {
  const step = Math.round(angle / ((Math.PI * 2) / AIM_STEPS)) % AIM_STEPS;
  return (step + AIM_STEPS) % AIM_STEPS;
}

/** One frame of one round, by column and row, `null` where empty. Pure, for tests. */
export function shockCells(
  look: ShockLook,
  team: 0 | 1,
  step: number,
  frame: number,
): (x: number, y: number) => string | null {
  return rasteriseSolid(SIDE, (step * Math.PI * 2) / AIM_STEPS, LOOKS[look](frame, TEAM_COLOURS[team]));
}

function shockStamp(look: ShockLook, team: 0 | 1, step: number, frame: number): HTMLCanvasElement {
  return stamps.get(`shock|${look}|${team}|${step}|${frame}`, SIDE, SIDE, (g, w, h) =>
    fillRuns(g, w, h, shockCells(look, team, step, frame)),
  );
}

/** What a shock round needs to be drawn. */
export interface ShockPose {
  /** Direction of travel, in radians. */
  readonly angle: number;
  /** The firing side. */
  readonly team: 0 | 1;
}

/**
 * Draws one round with the context already translated to its centre, as
 * `drawShot` hands every shot painter. One `drawImage` once baked.
 */
export function paintShockRound(ctx: CanvasRenderingContext2D, p: ShockPose, loopT: number): void {
  const frame = Math.floor(loopT * CRACKLE_HZ) % FRAMES;
  const img = shockStamp(current, p.team, aimStep(p.angle), frame);
  const size = SIDE * CHUNK;
  const smoothing = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.imageSmoothingEnabled = smoothing;
}
