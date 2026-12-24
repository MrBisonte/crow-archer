/**
 * Which body fired each shot, and when, read off the shots themselves.
 *
 * The wire carries no "fired" event. A shot is an entity that was not there
 * on the last frame, so the first sight of one beside a body of its own side
 * is that body firing. From it come the two things the drawing needs: the
 * moment the body's release pose starts, and the weapon the shot is drawn
 * leaving (see `../render/shot-lift.ts`).
 *
 * Pure: it is told what is on screen and what the time is. Nothing here knows
 * about a canvas, and the tests need neither.
 */

import { type ShotFlavourCode, unpackShotState } from '../net/entity-state';
import { EntityKind, type EntitySnapshot } from '../net/protocol';

/** One shot's start, as this client saw it. */
export interface Launch {
  /** The body that fired it. */
  readonly owner: number;
  /** When it was first seen, in ms on the caller's clock. */
  readonly at: number;
}

/**
 * How far from its owner a shot can be when it is first seen, in px. Snapshots
 * come every 50 ms, a bolt covers 25 px in that, and it starts 14 px out; the
 * rest is the ground the owner covers in the same time.
 */
const FIRST_SIGHT_PX = 64;

/** How far off the line back to its owner a shot may be, in px. */
const OFF_LINE_PX = 16;

/** The last shot a body fired: what it was, and when it was first seen. */
export interface LastShot {
  readonly flavour: ShotFlavourCode;
  readonly at: number;
}

export class ShotLaunches {
  /** Every shot on screen, with its launch, or `null` for one never seen leaving a body. */
  #shots = new Map<number, Launch | null>();
  /** The last shot of each body. */
  readonly #last = new Map<number, LastShot>();

  /** Records what is on screen now. Call once a frame, before drawing. */
  observe(visible: readonly EntitySnapshot[], now: number, teamOf: (id: number) => number | undefined): void {
    const seen = new Map<number, Launch | null>();
    for (const shot of visible) {
      if (shot.kind !== EntityKind.PROJECTILE) continue;
      const known = this.#shots.get(shot.id);
      if (known !== undefined) {
        seen.set(shot.id, known);
        continue;
      }
      const owner = shooterOf(shot, visible, teamOf);
      seen.set(shot.id, owner === null ? null : { owner, at: now });
      if (owner !== null) this.#last.set(owner, { flavour: unpackShotState(shot.state).flavour, at: now });
    }
    // Only what is on screen is kept, so a long match does not grow the map.
    this.#shots = seen;
  }

  /** How shot `id` began, or `null` when this client did not see it leave a body. */
  launchOf(id: number): Launch | null {
    return this.#shots.get(id) ?? null;
  }

  /** The last shot body `id` fired, or undefined if it never did. */
  lastShotOf(id: number): LastShot | undefined {
    return this.#last.get(id);
  }
}

/**
 * The body a new shot left: the nearest one on its side that stands behind it
 * on its own line, or `null` when none does.
 */
export function shooterOf(
  shot: EntitySnapshot,
  entities: readonly EntitySnapshot[],
  teamOf: (id: number) => number | undefined,
): number | null {
  const { aim, team } = unpackShotState(shot.state);
  const cos = Math.cos(aim), sin = Math.sin(aim);
  let best: number | null = null;
  let bestD = FIRST_SIGHT_PX;
  for (const e of entities) {
    if (e.kind !== EntityKind.PLAYER || teamOf(e.id) !== team) continue;
    const dx = shot.x - e.x, dy = shot.y - e.y;
    // Ahead of the body along the shot's heading, and near the line through it.
    if (dx * cos + dy * sin < 0 || Math.abs(dy * cos - dx * sin) > OFF_LINE_PX) continue;
    const d = Math.hypot(dx, dy);
    if (d < bestD) { bestD = d; best = e.id; }
  }
  return best;
}
