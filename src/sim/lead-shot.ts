/**
 * Where to aim a straight shot at something that is moving.
 *
 * Pure: positions, a velocity and a speed in, a heading out.
 */

/** A point or a velocity, in world pixels or world pixels per second. */
export interface Vec {
  readonly x: number;
  readonly y: number;
}

/**
 * The heading, in radians, that sends a shot from `from` to meet `target`.
 *
 * `lead` is how much of the target's velocity to believe, 0 to 1. At 0 the
 * shot goes where the target stands now. At 1 it meets a target that keeps
 * running, and a target that turns after the shot leaves is missed.
 *
 * A target at least as fast as the shot gets a straight aim. No heading is
 * sure to meet it, and a blink is one step of enormous speed rather than a run.
 */
export function leadHeading(from: Vec, target: Vec, velocity: Vec, shotSpeed: number, lead: number): number {
  const dx = target.x - from.x, dy = target.y - from.y;
  if (Math.hypot(velocity.x, velocity.y) >= shotSpeed) return Math.atan2(dy, dx);
  const vx = velocity.x * lead, vy = velocity.y * lead;
  // |d + v t| = shotSpeed * t. The target is the slower of the two, so the
  // quadratic has exactly one root ahead of now.
  const gain = shotSpeed * shotSpeed - vx * vx - vy * vy;
  const along = dx * vx + dy * vy;
  const secs = (along + Math.sqrt(along * along + gain * (dx * dx + dy * dy))) / gain;
  return Math.atan2(dy + vy * secs, dx + vx * secs);
}
