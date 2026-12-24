/**
 * Crows shot down in a match, falling out of the air.
 *
 * The wire says only which crows exist. A crow that was over the field in one
 * snapshot and is missing from the next was shot; one that was at the left
 * edge flew off. Pure: given snapshots and a time, it returns where each fall
 * started and how long ago, and the drawing decides the rest.
 */

import { EntityKind, type Snapshot } from '../net/protocol';
import { CROW_FALL_SECS } from '../render/foes/crows';

/** One crow falling: where it was hit, and seconds since. */
export interface CrowFall {
  x: number;
  y: number;
  secsDown: number;
}

/** Left of this a missing crow flew off the map rather than died. The sim forgets a crow at -20. */
const OFF_FIELD_X = 0;

export class CrowFalls {
  /** Every crow in the last snapshot, by id. */
  #seen = new Map<number, { x: number; y: number }>();
  #falls: { x: number; y: number; at: number }[] = [];

  /** Compares a snapshot against the previous one and starts a fall for each crow shot down. */
  observe(snap: Snapshot, now: number): void {
    const next = new Map<number, { x: number; y: number }>();
    for (const e of snap.entities) if (e.kind === EntityKind.CROW) next.set(e.id, { x: e.x, y: e.y });
    for (const [id, at] of this.#seen) {
      if (!next.has(id) && at.x > OFF_FIELD_X) this.#falls.push({ ...at, at: now });
    }
    this.#seen = next;
  }

  /** The falls still playing, with seconds since each began. Finished ones are dropped here. */
  active(now: number): CrowFall[] {
    this.#falls = this.#falls.filter((f) => (now - f.at) / 1000 < CROW_FALL_SECS);
    return this.#falls.map((f) => ({ x: f.x, y: f.y, secsDown: (now - f.at) / 1000 }));
  }
}
