/**
 * Which of a match's blasts are lightning storms.
 *
 * The wire marks every explosion the same way, with a place and a size but no
 * cause. A storm is told apart by its caster: his storm goes from ready to fully spent
 * in the snapshot its blast first appears in, and nothing else does that. Each
 * is timed from the first frame that draws it, on the client's clock.
 */

import { unpackPlayerState } from '../net/entity-state';
import { EntityKind, type EntitySnapshot } from '../net/protocol';

export class StormCasts {
  /** What each mage's storm had left to wait, in the last snapshot. */
  readonly #waiting = new Map<number, number>();
  /** Every blast on the wire in the last snapshot. */
  #blasts: ReadonlySet<number> = new Set();
  /** The storms among them, and when each was first drawn. */
  readonly #drawnSince = new Map<number, number | null>();

  /** Reads one snapshot. `isMage` says which bodies carry a storm. */
  observe(entities: readonly EntitySnapshot[], isMage: (id: number) => boolean): void {
    const blasts = entities.filter((e) => e.kind === EntityKind.BLAST);
    const fresh = blasts.filter((b) => !this.#blasts.has(b.id));
    for (const e of entities) {
      if (e.kind !== EntityKind.PLAYER || !isMage(e.id)) continue;
      const waiting = unpackPlayerState(e.state).secondaryAmmo;
      const before = this.#waiting.get(e.id) ?? 0;
      this.#waiting.set(e.id, waiting);
      if (waiting <= before) continue;
      const cast = nearest(fresh, e);
      if (cast) this.#drawnSince.set(cast.id, null);
    }
    this.#blasts = new Set(blasts.map((b) => b.id));
  }

  /** Whether the blast with this id is a storm. */
  has(id: number): boolean {
    return this.#drawnSince.has(id);
  }

  /** Seconds since the storm `id` was first drawn, which this call may be. */
  secsDrawn(id: number, now: number): number {
    const since = this.#drawnSince.get(id) ?? now;
    this.#drawnSince.set(id, since);
    return (now - since) / 1000;
  }
}

/** The blast nearest a body, since two can go off in the same snapshot. */
function nearest(blasts: readonly EntitySnapshot[], to: EntitySnapshot): EntitySnapshot | undefined {
  const apart = (b: EntitySnapshot): number => Math.hypot(b.x - to.x, b.y - to.y);
  return [...blasts].sort((a, b) => apart(a) - apart(b))[0];
}
