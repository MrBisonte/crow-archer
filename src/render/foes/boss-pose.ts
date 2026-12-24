/**
 * How a posed boss's fight state becomes the `Attack` and the stride that
 * `selectPose` reads. Pure: the single-player game hands over the state it
 * keeps, and gets back the same unions a hero's pose is picked from.
 *
 * Each boss attacks in its own rhythm, so each has its own reading:
 *
 *     dark archer  orbit, volley due in DRAW s ──► nock, draw, anchor ──► shot ──► release
 *     dark knight  orbit ending ──► cock, raise ──► charge: overhead ──► arrival: cleave
 *     minotaur     wind ──► paw, lower horns ──► charge: horns down ──► recover: slam
 */

import { Motion, NO_ATTACK, RELEASE_POSE_SECS, release, windup, type Attack } from '../pose';

/** Seconds before a volley the dark archer starts to draw. */
export const ARCHER_DRAW_SECS = 0.6;
/** Seconds at the end of the dark knight's lead-in spent raising the blade. */
export const KNIGHT_WIND_SECS = 0.5;
/** Seconds the cleave is held once a charge ends. */
export const CLEAVE_SECS = 0.3;
/** Seconds the minotaur's axe stays in the ground once a charge ends. */
export const SLAM_SECS = 0.35;
/** Seconds each half-turn of a whirlwind is shown before the body turns over. */
export const SPIN_SECS = 0.09;

/**
 * The share of a wind-up that reaches the third attack frame. A charge holds
 * that frame for its whole run, so a wind-up that ends before the charge stops
 * short of it.
 */
const BEFORE_THE_RUN = 0.66;

/** A strike held for a fixed time: the release frame, pinned. */
const STRIKE: Attack = release(0);

/** Whether the dark archer has loosed a volley yet in this fight. */
export const Volley = { NONE_YET: 'none-yet', LOOSED: 'loosed' } as const;
export type Volley = (typeof Volley)[keyof typeof Volley];

/**
 * The dark archer, from its volley cooldown. It counts down only while it
 * orbits, and resets to the full interval the instant the volley flies, so the
 * first moments after a reset are the release. The fight also opens with the
 * cooldown at the full interval, so a release shows only once `volley` says a
 * shot has flown.
 */
export function darkArcherAttack(state: string, volleyCD: number, interval: number, volley: Volley): Attack {
  if (state !== 'orbit') return NO_ATTACK;
  const sinceShot = interval - volleyCD;
  if (volley === Volley.LOOSED && sinceShot < RELEASE_POSE_SECS) return release(sinceShot);
  if (volleyCD < ARCHER_DRAW_SECS) return windup(1 - volleyCD / ARCHER_DRAW_SECS);
  return NO_ATTACK;
}

/**
 * The dark knight, from his state, the seconds spent in it, the length of his
 * lead-in, and the seconds since his last charge ended.
 */
export function darkKnightAttack(state: string, stateSecs: number, orbitSecs: number, sinceCharge: number): Attack {
  switch (state) {
    case 'charge': return windup(1);
    case 'whirlwind': return STRIKE;
    case 'orbit': {
      if (sinceCharge < CLEAVE_SECS) return STRIKE;
      const into = stateSecs - (orbitSecs - KNIGHT_WIND_SECS);
      return into > 0 ? windup(Math.min(1, into / KNIGHT_WIND_SECS) * BEFORE_THE_RUN) : NO_ATTACK;
    }
    default: return NO_ATTACK;
  }
}

/** The minotaur, from his state and the seconds spent in it. */
export function minotaurAttack(state: string, stateSecs: number, windupSecs: number): Attack {
  switch (state) {
    case 'wind': return windup(Math.min(1, stateSecs / windupSecs) * BEFORE_THE_RUN);
    case 'charge': return windup(1);
    case 'recover': return stateSecs < SLAM_SECS ? STRIKE : NO_ATTACK;
    default: return NO_ATTACK;
  }
}

/** Which way a spinning body faces, turning over every `SPIN_SECS`. */
export function spinFacing(secs: number): 1 | -1 {
  return Math.floor(secs / SPIN_SECS) % 2 === 0 ? 1 : -1;
}

/**
 * Seconds a body counts as walking after its last step.
 *
 * A position read once per drawn frame does not change on every frame: a
 * monitor faster than the sim, a hitstop, or a late frame draws twice between
 * two steps. Without the slack, every such frame reads as standing still and
 * the walk flickers to idle.
 */
export const STEP_SLACK_SECS = 0.12;

/** Whether a body that last stepped at `steppedAt` is walking at `now`, both in seconds on one clock. */
export function motionSince(steppedAt: number, now: number): Motion {
  return now - steppedAt < STEP_SLACK_SECS ? Motion.MOVING : Motion.STILL;
}

/** A body's stride, kept by whoever draws it: where it last stood and how far through a cycle it is. */
export interface Gait {
  readonly x: number;
  readonly y: number;
  /** Radians, 2π per stride cycle. */
  readonly phase: number;
  /** Seconds, on the caller's clock, when the body last moved. */
  readonly steppedAt: number;
  readonly motion: Motion;
}

/** Pixels in one frame past which a move is a teleport, not a step. */
const TELEPORT_PX = 64;

/**
 * The stride after the body moved to (x, y) at `now` seconds. Derived from
 * ground covered, not from a clock, so a slowed boss walks slower and a charge
 * runs. A frame with no movement keeps the walk for `STEP_SLACK_SECS`.
 */
export function advanceGait(g: Gait | null, x: number, y: number, cyclePx: number, now: number): Gait {
  if (!g) return { x, y, phase: 0, steppedAt: -Infinity, motion: Motion.STILL };
  const d = Math.hypot(x - g.x, y - g.y);
  if (d > TELEPORT_PX) return { x, y, phase: g.phase, steppedAt: -Infinity, motion: Motion.STILL };
  const steppedAt = d > 0.01 ? now : g.steppedAt;
  return {
    x, y,
    phase: (g.phase + (d / cyclePx) * Math.PI * 2) % (Math.PI * 4),
    steppedAt,
    motion: motionSince(steppedAt, now),
  };
}
