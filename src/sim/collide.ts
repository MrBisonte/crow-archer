/**
 * Moving a body through terrain.
 *
 * The two axes are tried separately. Doing them together means a body that
 * clips a corner stops dead, which reads as catching on nothing; doing them
 * apart lets it keep the component that was fine and slide along the wall. That
 * is the difference between terrain you move through and terrain you fight.
 *
 * A body is a circle, so its four cardinal edge points are tested rather than
 * its centre. Testing the centre alone lets half a player stand inside rock.
 */

import type { Terrain } from './arena-map';

/** Can a circle of this radius sit here without overlapping solid ground? */
export function bodyFits(terrain: Terrain, x: number, y: number, radius: number): boolean {
  return (
    terrain.walkable(x - radius, y) &&
    terrain.walkable(x + radius, y) &&
    terrain.walkable(x, y - radius) &&
    terrain.walkable(x, y + radius)
  );
}

/**
 * Moves a body by a step, keeping whichever axes it can.
 *
 * Returns where it ended up. A step into a wall on both axes leaves it exactly
 * where it was, which is a stop rather than a stutter.
 */
export function slide(
  terrain: Terrain,
  x: number,
  y: number,
  dx: number,
  dy: number,
  radius: number,
): { x: number; y: number } {
  let nx = x;
  let ny = y;
  if (dx !== 0 && bodyFits(terrain, x + dx, ny, radius)) nx = x + dx;
  if (dy !== 0 && bodyFits(terrain, nx, y + dy, radius)) ny = y + dy;
  return { x: nx, y: ny };
}

/**
 * How much of one step a body can take: all of it, or as many whole pixels as
 * lead up to what is in the way. Without it a hero whose step is 3.5 px stops up
 * to 3.5 px short of a wall, and of the opening beside it.
 */
export function stepUpTo(step: number, free: (step: number) => boolean): number {
  if (step === 0 || free(step)) return step;
  for (let px = Math.floor(Math.abs(step)); px > 0; px--) {
    const part = Math.sign(step) * px;
    if (free(part)) return part;
  }
  return 0;
}

/**
 * How far to the side an opening may be for a walking body to be led into it: the
 * width of a hero, so any opening he stands partly in front of lets him in.
 */
export const CORNER_SLIP_PX = 16;

/**
 * Leads a body round the corner that stopped it.
 *
 * A hero is half a tile wide, so an opening of one tile lets him in only within
 * 8 px of its middle, and a player at full speed crosses that in a tenth of a
 * second. One corner a pixel in the way held him as firmly as a wall. So a body
 * walking straight into something, with room to go on a little to one side,
 * moves towards that side instead of standing still.
 *
 * Never further in one step than the step it was refused. A body that walks
 * diagonally into a corner is pushing away from every opening beside it, so it is
 * led only into one that a single step reaches: any further and the other key
 * would take it straight back.
 */
export function cornerSlip(
  fits: (x: number, y: number) => boolean,
  x: number,
  y: number,
  dx: number,
  dy: number,
): { x: number; y: number } {
  const diagonal = dx !== 0 && dy !== 0;
  const reach = (step: number): number => (diagonal ? Math.floor(Math.abs(step)) : CORNER_SLIP_PX);
  return slipAlong(fits, x, y, dx, 0, reach(dx))
    ?? slipAlong(fits, x, y, 0, dy, reach(dy))
    ?? { x, y };
}

/** The slip for a step along one axis, or null when no opening is that near. */
function slipAlong(
  fits: (x: number, y: number) => boolean,
  x: number,
  y: number,
  dx: number,
  dy: number,
  reach: number,
): { x: number; y: number } | null {
  const step = Math.abs(dx + dy);
  if (step === 0) return null;
  for (let off = 1; off <= reach; off++) {
    for (const side of [off, -off]) {
      const ox = dx === 0 ? side : 0;
      const oy = dy === 0 ? side : 0;
      if (!fits(x + ox + dx, y + oy + dy)) continue;
      const part = Math.min(1, step / off);
      const to = { x: x + ox * part, y: y + oy * part };
      if (fits(to.x, to.y)) return to;
    }
  }
  return null;
}
