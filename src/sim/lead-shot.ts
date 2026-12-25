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

/** A meeting place, and how long a shot takes to reach it. */
export interface Meeting extends Vec {
  readonly secs: number;
}

/**
 * Where something leaving `from` at `speed` meets a target that keeps running,
 * looking at most `maxSecs` ahead. A target that turns afterwards is missed.
 *
 * A target at least as fast as the shot is met where it stands. No heading is
 * sure to meet it, and a blink is one step of enormous speed rather than a run.
 */
export function meetingPoint(from: Vec, target: Vec, velocity: Vec, speed: number, maxSecs: number): Meeting {
  const dx = target.x - from.x, dy = target.y - from.y;
  const { x: vx, y: vy } = velocity;
  if (Math.hypot(vx, vy) >= speed) {
    return { x: target.x, y: target.y, secs: Math.min(maxSecs, Math.hypot(dx, dy) / speed) };
  }
  // |d + v t| = speed * t. The target is the slower of the two, so the
  // quadratic has exactly one root ahead of now.
  const gain = speed * speed - vx * vx - vy * vy;
  const along = dx * vx + dy * vy;
  const secs = Math.min(maxSecs, (along + Math.sqrt(along * along + gain * (dx * dx + dy * dy))) / gain);
  return { x: target.x + vx * secs, y: target.y + vy * secs, secs };
}
