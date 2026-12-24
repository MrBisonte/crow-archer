/**
 * Draws a shot from the height of the weapon that fired it.
 *
 * The rules fly every shot along a line through its owner's origin, down by
 * the feet, and a body's weapon is held at its shoulder. Drawn on its own
 * line, an arrow leaves the shins. So a shot is drawn above its line by the
 * height of the weapon at first, and settles onto the line within
 * `SETTLE_SECS`. Only the drawing moves: what a shot hits is decided on the
 * line, as before.
 */

/** Seconds a shot takes to settle from the weapon's height onto its own line. */
export const SETTLE_SECS = 0.16;

/** Pixels above its line a shot is drawn, `secs` after it left a weapon `height` px up. */
export function liftAt(height: number, secs: number): number {
  if (secs >= SETTLE_SECS) return 0;
  return height * (1 - Math.max(0, secs) / SETTLE_SECS);
}

/**
 * The heading a shot is drawn at: its velocity, with the settling added to it
 * while it settles, so the shaft points along the path the eye sees.
 */
export function drawnHeading(vx: number, vy: number, height: number, secs: number): number {
  const sink = secs < SETTLE_SECS ? height / SETTLE_SECS : 0;
  return Math.atan2(vy + sink, vx);
}
