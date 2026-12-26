/**
 * Which of a match's blasts are lightning storms, and how long each has been
 * on screen.
 *
 * The wire gives a blast its size and not its cause. No other blast is the size
 * of a storm, and `storm-casts.test.ts` fails if one becomes so.
 */

import { unpackBlastState } from '../net/entity-state';
import type { EntitySnapshot } from '../net/protocol';
import { STORM_BLAST_RADIUS } from '../sim/weapons';

/** Whether a blast is a mage's storm. */
export function isStorm(blast: EntitySnapshot): boolean {
  return unpackBlastState(blast.state).radius === STORM_BLAST_RADIUS;
}

/** Times each storm from the first frame that draws it, on the client's clock. */
export class StormCasts {
  readonly #drawnSince = new Map<number, number>();

  /** Seconds since the storm `id` was first drawn, which this call may be. */
  secsDrawn(id: number, now: number): number {
    const since = this.#drawnSince.get(id) ?? now;
    this.#drawnSince.set(id, since);
    return (now - since) / 1000;
  }
}
