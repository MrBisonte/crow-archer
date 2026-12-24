/**
 * How a guard's attack timers become an `Attack` for `selectPose`.
 *
 * A hero's attack has a held wind-up that the player drives. A guard's has a
 * cooldown and a moment it lands, so this module turns "the blow is due in t
 * seconds" and "the blow landed t seconds ago" into the same `Attack` union a
 * hero hands over. The pose rule itself stays in `../pose.ts`.
 *
 * Three rhythms, because three kinds of blow read three ways:
 *
 * ```
 * draw   bow     wind-up ─► attack0 nock ─► attack1 draw ─► attack2 anchor │ shot ─► attack3 loose
 * swing  blade   wind-up ─► attack0 brace ─► attack1 raise │ blow ─► attack2 strike ─► attack3 follow
 * cast   prayer                                            │ heal ─► attack0 ─► 1 ─► 2 ─► attack3
 * ```
 *
 * A heal is decided on the frame it lands, so a cast cannot be wound up in
 * advance: the priest plays its blessing after the fact.
 */

import { NO_ATTACK, release, windup, type Attack, RELEASE_POSE_SECS } from '../pose';
import type { GuardKind } from '../../sim/guards';

/** The three ways a guard's attack is timed. */
export type AttackRhythm = 'draw' | 'swing' | 'cast';

/** Each kind's rhythm. A table, so a new kind has to say how it fights. */
export const GUARD_RHYTHM: Readonly<Record<GuardKind, AttackRhythm>> = {
  archer: 'draw',
  foot_soldier: 'swing',
  knight: 'swing',
  priest: 'cast',
};

/** Where a guard is relative to its next or last blow. */
export type AttackBeat =
  | { readonly kind: 'quiet' }
  | { readonly kind: 'telegraph'; readonly secsToBlow: number }
  | { readonly kind: 'struck'; readonly secsSince: number };

export const QUIET: AttackBeat = { kind: 'quiet' };
export const telegraphBeat = (secsToBlow: number): AttackBeat => ({ kind: 'telegraph', secsToBlow });
export const struckBeat = (secsSince: number): AttackBeat => ({ kind: 'struck', secsSince });

/**
 * Seconds before the blow that the wind-up starts. Shorter than the shortest
 * cooldown that uses it (`guardSwingInterval` 0.9 s, `guardShotInterval` 1.6 s),
 * so a guard in a steady exchange still passes through a rest frame.
 */
export const WINDUP_SECS: Readonly<Record<'draw' | 'swing', number>> = { draw: 0.6, swing: 0.35 };

/** Seconds the strike frame of a swing is held before the follow-through. */
export const STRIKE_SECS = 0.08;

/** Seconds each of a cast's first three frames is held. */
export const CAST_STEP_SECS = 0.12;

/** Below this fraction a swing's wind-up stays out of the strike frame. */
const SWING_WINDUP_SPAN = 0.66;

/** Seconds a blow of `rhythm` stays on screen after it lands. */
export function struckSecs(rhythm: AttackRhythm): number {
  switch (rhythm) {
    case 'draw': return RELEASE_POSE_SECS;
    case 'swing': return STRIKE_SECS + RELEASE_POSE_SECS;
    case 'cast': return 3 * CAST_STEP_SECS + RELEASE_POSE_SECS;
  }
}

const real = (t: number): boolean => Number.isFinite(t) && t >= 0;

/** The `Attack` a guard of `rhythm` shows on `beat`. */
export function guardAttack(rhythm: AttackRhythm, beat: AttackBeat): Attack {
  switch (beat.kind) {
    case 'quiet':
      return NO_ATTACK;
    case 'telegraph':
      return telegraphAttack(rhythm, beat.secsToBlow);
    case 'struck':
      return real(beat.secsSince) ? struckAttack(rhythm, beat.secsSince) : NO_ATTACK;
  }
}

function telegraphAttack(rhythm: AttackRhythm, secsToBlow: number): Attack {
  if (!real(secsToBlow)) return NO_ATTACK;
  switch (rhythm) {
    case 'draw':
      return secsToBlow > WINDUP_SECS.draw ? NO_ATTACK : windup(1 - secsToBlow / WINDUP_SECS.draw);
    case 'swing':
      return secsToBlow > WINDUP_SECS.swing
        ? NO_ATTACK
        : windup((1 - secsToBlow / WINDUP_SECS.swing) * SWING_WINDUP_SPAN);
    case 'cast':
      return NO_ATTACK;
  }
}

function struckAttack(rhythm: AttackRhythm, secsSince: number): Attack {
  if (secsSince >= struckSecs(rhythm)) return NO_ATTACK;
  switch (rhythm) {
    case 'draw':
      return release(secsSince);
    case 'swing':
      return secsSince < STRIKE_SECS ? windup(1) : release(secsSince - STRIKE_SECS);
    case 'cast': {
      const step = Math.floor(secsSince / CAST_STEP_SECS);
      // Each of the first three steps sits in the middle of its third of the wind-up.
      if (step < 3) return windup((step + 0.5) / 3);
      return release(secsSince - 3 * CAST_STEP_SECS);
    }
  }
}
