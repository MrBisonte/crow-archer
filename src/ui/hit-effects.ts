/**
 * Notices what changed between two snapshots and turns it into things worth
 * drawing: a hit, a death, a respawn.
 *
 * The wire carries gameplay facts, never cosmetics, so nothing tells a client
 * that a hit happened. It is inferred instead, from a body whose health went
 * down between one snapshot and the next. That keeps the protocol as it is and
 * keeps this out of the simulation.
 *
 * Pure: it is given snapshots and a time, and returns effects. Nothing here
 * knows about a canvas, and the tests need neither.
 */

import { isDead } from '../net/entity-state';
import { EntityKind, type EntitySnapshot, type Snapshot } from '../net/protocol';

/** What happened. Drawing decides how each one looks. */
export const EffectKind = {
  HIT: 'hit',
  DEATH: 'death',
} as const;

export type EffectKind = (typeof EffectKind)[keyof typeof EffectKind];

export interface Effect {
  kind: EffectKind;
  /** Whose body it happened to. */
  id: number;
  /** Where it happened, in world pixels. */
  x: number;
  y: number;
  /** Health lost, for a hit. Zero for a death. */
  damage: number;
  /**
   * Which way the blow travelled, in radians: from the nearest standing foe to
   * the body. The wire does not say what struck, so this is a reading of
   * positions, not a fact. `null` when no foe stands on the field.
   */
  angle: number | null;
  /** When it started, on the caller's clock. */
  startedAt: number;
}

/** How long a hit is drawn for. Long enough to read, short enough not to pile up. */
export const HIT_MS = 260;

/** How long a death is drawn for. */
export const DEATH_MS = 500;

/** Effects kept at once. A burst is capped rather than allowed to grow. */
const MAX_EFFECTS = 24;

export class HitEffects {
  /** Health per body as of the last snapshot seen. */
  readonly #health = new Map<number, number>();
  /** Which bodies were dead last time, so a death fires once. */
  readonly #dead = new Set<number>();
  /** When each body was last hit, for the recoil pose. */
  readonly #struckAt = new Map<number, number>();
  /** When each body went down, for the fall. */
  readonly #downAt = new Map<number, number>();
  #effects: Effect[] = [];

  /**
   * Compares a snapshot against the previous one, records what changed and
   * answers it, for whoever wants it only once.
   *
   * A body seen for the first time produces nothing: its health has not fallen,
   * it has only just been learned about.
   */
  observe(snap: Snapshot, now: number, teamOf: (id: number) => number | undefined = () => undefined): Effect[] {
    const fresh: Effect[] = [];
    for (const e of snap.entities) {
      if (e.kind !== EntityKind.PLAYER) continue;
      const previous = this.#health.get(e.id);
      this.#health.set(e.id, e.hp);

      const wasDead = this.#dead.has(e.id);
      const dead = isDead(e.state);
      if (dead) this.#dead.add(e.id);
      else this.#dead.delete(e.id);

      if (previous === undefined) continue;
      if (dead && !wasDead) {
        this.#downAt.set(e.id, now);
        fresh.push({ kind: EffectKind.DEATH, id: e.id, x: e.x, y: e.y, damage: 0, angle: null, startedAt: now });
        continue;
      }
      if (e.hp < previous) {
        this.#struckAt.set(e.id, now);
        const damage = previous - e.hp;
        const angle = blowAngle(e, snap.entities, teamOf);
        fresh.push({ kind: EffectKind.HIT, id: e.id, x: e.x, y: e.y, damage, angle, startedAt: now });
      }
    }
    // Newest kept, because the newest is the one being looked at.
    this.#effects = [...this.#effects, ...fresh].slice(-MAX_EFFECTS);
    return fresh;
  }

  /**
   * The effects still running, each with how far through it is from 0 to 1.
   * Expired ones are dropped here rather than on a timer of their own.
   */
  active(now: number): { effect: Effect; progress: number }[] {
    const lifetime = (kind: EffectKind) => (kind === EffectKind.DEATH ? DEATH_MS : HIT_MS);
    this.#effects = this.#effects.filter((e) => now - e.startedAt < lifetime(e.kind));
    return this.#effects.map((effect) => ({
      effect,
      progress: (now - effect.startedAt) / lifetime(effect.kind),
    }));
  }

  /** When body `id` was last hit, on the caller's clock, or undefined if it never was. */
  struckAt(id: number): number | undefined {
    return this.#struckAt.get(id);
  }

  /**
   * When body `id` went down, or undefined if this client never saw it fall:
   * a body already down when first seen has no fall to draw.
   */
  downAt(id: number): number | undefined {
    return this.#downAt.get(id);
  }

}

/**
 * The direction from the nearest standing foe of `victim` to `victim`, or
 * `null` when there is none. A body whose team is unknown counts as a foe.
 */
export function blowAngle(
  victim: EntitySnapshot,
  entities: readonly EntitySnapshot[],
  teamOf: (id: number) => number | undefined,
): number | null {
  const side = teamOf(victim.id);
  let best: EntitySnapshot | null = null;
  let bestD = Infinity;
  for (const e of entities) {
    if (e.kind !== EntityKind.PLAYER || e.id === victim.id || isDead(e.state)) continue;
    if (side !== undefined && teamOf(e.id) === side) continue;
    const d = (e.x - victim.x) ** 2 + (e.y - victim.y) ** 2;
    if (d < bestD) { bestD = d; best = e; }
  }
  return best ? Math.atan2(victim.y - best.y, victim.x - best.x) : null;
}
