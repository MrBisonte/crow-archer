/**
 * The knight's attack, as the pose contract's `Attack`.
 *
 * The knight attacks two ways and both reach the body through one function, so
 * the single-player game and a match pick the same frame for the same moment:
 *
 * - **The charge.** Holding the key winds up through attack frames 0 to 2
 *   (crouch, couch the spear, the full brace behind the shield). The dash that
 *   the release starts holds frame 3, the lunge, for as long as it runs.
 * - **The spear thrust.** The first fifth of a swing coils (frames 0 and 1);
 *   the strike is frame 3, held for the contract's release window. A plain
 *   thrust never shows frame 2: that is the charge's full brace, and a thrust
 *   that showed it would read as a charge that never left.
 *
 * Swing progress follows the wire's own convention: 0 when not swinging,
 * otherwise how far through the swing, 0 to 1.
 */

import { SPEAR_SWING_SECS } from '../../sim/weapon-figures';
import { NO_ATTACK, release, windup, type Attack } from '../pose';

/** Where the knight's charge is. */
export type KnightCharge =
  | { readonly stage: 'ready' }
  | { readonly stage: 'holding'; readonly frac: number }
  | { readonly stage: 'dashing' };

export const CHARGE_READY: KnightCharge = { stage: 'ready' };
export const DASHING: KnightCharge = { stage: 'dashing' };
export const holdingCharge = (frac: number): KnightCharge => ({ stage: 'holding', frac });

/** The share of a thrust spent coiling before the strike. */
const THRUST_COIL = 0.2;

/**
 * How far into the wind-up the coil reaches at its end: 0.6, short of the two
 * thirds where frame 2 starts, so the coil shows frames 0 and 1 and never the
 * charge's frame 2.
 */
const COIL_REACH = 0.6;

/** The attack pose for a charge state and a spear swing. The charge wins. */
export function knightAttack(charge: KnightCharge, swing: number): Attack {
  switch (charge.stage) {
    case 'holding': return windup(charge.frac);
    case 'dashing': return release(0);
    case 'ready': return thrustAttack(swing);
  }
}

function thrustAttack(swing: number): Attack {
  if (!(swing > 0 && swing < 1)) return NO_ATTACK;
  if (swing < THRUST_COIL) return windup((swing / THRUST_COIL) * COIL_REACH);
  return release((swing - THRUST_COIL) * SPEAR_SWING_SECS);
}
