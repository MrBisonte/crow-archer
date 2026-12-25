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
 * Where something leaving `from` at `speed` meets a target that keeps running,
 * and the seconds until it does. A target that turns afterwards is missed.
 *
 * It looks at most `maxSecs` ahead. When nothing can meet the target by then,
 * the answer is where the target will be at that moment.
 */
export function meetingPoint(from: Vec, target: Vec, velocity: Vec, speed: number, maxSecs: number): Vec & { readonly secs: number } {
  const dx = target.x - from.x, dy = target.y - from.y;
  const { x: vx, y: vy } = velocity;
  const gapSq = dx * dx + dy * dy;
  // |d + v t| = speed * t, written so that it holds whichever is the faster.
  // A target that gets away leaves no root, or none ahead of now.
  const along = dx * vx + dy * vy;
  const root = Math.sqrt(along * along + (speed * speed - vx * vx - vy * vy) * gapSq);
  const meets = gapSq === 0 ? 0 : root > along ? gapSq / (root - along) : Infinity;
  const secs = Math.min(maxSecs, meets);
  return { x: target.x + vx * secs, y: target.y + vy * secs, secs };
}
