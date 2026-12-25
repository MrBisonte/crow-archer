/**
 * Which way a body circling the hero should turn.
 *
 * Pure: positions, an angle and the shots in, a turn out. How fast it turns and
 * how often it may change its mind belong to the caller.
 */
import type { Vec } from './lead-shot';

/** The sense of a circle: 1 is a rising orbit angle, -1 a falling one. */
export type Turn = 1 | -1;

/** A shot in flight, in world pixels and world pixels per second. */
export interface FlyingShot extends Vec {
  readonly vx: number;
  readonly vy: number;
}

/**
 * The turn that carries `body` off the line of the first shot about to hit it,
 * or null when none is.
 *
 * About to hit means it passes within `reach` of where the body is now, inside
 * the next `noticeSecs`. A shot at rest never does.
 */
export function dodgeTurn(
  body: Vec, orbitAngle: number, reach: number, shots: readonly FlyingShot[], noticeSecs: number,
): Turn | null {
  for (const shot of shots) {
    const speedSq = shot.vx * shot.vx + shot.vy * shot.vy;
    // Written so that a shot with no velocity, NaN included, is skipped.
    if (!(speedSq > 1)) continue;
    const dx = body.x - shot.x, dy = body.y - shot.y;
    const secs = (dx * shot.vx + dy * shot.vy) / speedSq;
    if (secs <= 0 || secs > noticeSecs) continue;
    // From where the shot passes to the body: the side it is already on.
    const offX = dx - shot.vx * secs, offY = dy - shot.vy * secs;
    if (Math.hypot(offX, offY) > reach) continue;
    return offY * Math.cos(orbitAngle) - offX * Math.sin(orbitAngle) >= 0 ? 1 : -1;
  }
  return null;
}

/** How far round a blocked body looks for a clear shot, and how finely. */
const LOOK_STEP = 0.12, LOOK_STEPS = 12;

/**
 * The turn toward the nearest orbit angle that `sees` the hero, or null when
 * none within about 80 degrees either way does.
 */
export function clearerTurn(orbitAngle: number, sees: (angle: number) => boolean): Turn | null {
  for (let step = 1; step <= LOOK_STEPS; step++) {
    if (sees(orbitAngle + step * LOOK_STEP)) return 1;
    if (sees(orbitAngle - step * LOOK_STEP)) return -1;
  }
  return null;
}
