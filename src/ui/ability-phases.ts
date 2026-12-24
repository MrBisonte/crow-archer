/**
 * When each body's third-ability phase began, and what it carried into it.
 *
 * The wire says only which phase a body is in (`AbilityPhase`): winding,
 * surging, or neither. Drawing one needs more. A wind-up fills over its hold,
 * a dash runs out over its length, and a blink is drawn from where the body
 * was to where it arrived. All of that follows from WHEN the phase changed and
 * from the frame before it changed, so it is kept here per body, on the
 * client's clock, the way the walk cycle is kept in `match-view.ts`.
 *
 * Pure: it is told what each body looks like this frame and returns the
 * record. Nothing here knows about a canvas, and the tests need neither.
 */

import { AbilityPhase } from '../net/entity-state';

/** One body's current phase and what it began with. */
export interface BodyAbility {
  readonly phase: AbilityPhase;
  /** When the current phase began, in ms on the caller's clock. */
  readonly since: number;
  /** Where the body was on the last frame before this phase: a blink's origin. */
  readonly fromX: number;
  readonly fromY: number;
  /** The aim on the last frame before this phase: the heading a dash commits to. */
  readonly aimAtStart: number;
  /** How long the phase before this one lasted, in ms: the hold behind a dash. */
  readonly heldMs: number;
  /** The phase before this one: a wind-up that just ended is a release. */
  readonly previous: AbilityPhase;
}

interface Seen {
  record: BodyAbility;
  x: number;
  y: number;
  aim: number;
}

export class AbilityPhases {
  readonly #bodies = new Map<number, Seen>();

  /** Records this frame's view of body `id` and returns its phase record. */
  observe(id: number, phase: AbilityPhase, x: number, y: number, aim: number, now: number): BodyAbility {
    const seen = this.#bodies.get(id);
    if (seen && seen.record.phase === phase) {
      seen.x = x;
      seen.y = y;
      seen.aim = aim;
      return seen.record;
    }
    const record: BodyAbility = seen
      ? { phase, since: now, fromX: seen.x, fromY: seen.y, aimAtStart: seen.aim, heldMs: now - seen.record.since,
          previous: seen.record.phase }
      : { phase, since: now, fromX: x, fromY: y, aimAtStart: aim, heldMs: 0, previous: AbilityPhase.NONE };
    this.#bodies.set(id, { record, x, y, aim });
    return record;
  }
}

/**
 * How far through a phase that lasts `secs` a body is at `now`, from 0 up.
 * Not clamped: past 1 the effect has played out, and the caller decides
 * whether that means it stops or holds full.
 */
export function phaseAge(b: Pick<BodyAbility, 'since'>, now: number, secs: number): number {
  return (now - b.since) / (secs * 1000);
}
