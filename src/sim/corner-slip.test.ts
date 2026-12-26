import { describe, expect, it } from 'vitest';

import { CORNER_SLIP_PX, cornerSlip, stepUpTo } from './collide';

const TILE = 32;
const R = 8;

/** A map of `#` for solid and `.` for open, asked about with a 16 px square body. */
const bodyOn = (rows: readonly string[]) => (x: number, y: number): boolean =>
  [[-R, -R], [R, -R], [-R, R], [R, R]].every(([ox = 0, oy = 0]) =>
    rows[Math.floor((y + oy) / TILE)]?.[Math.floor((x + ox) / TILE)] === '.');

/** Walks until he stops or `steps` run out, slipping round corners on the way. */
function walk(fits: (x: number, y: number) => boolean, from: { x: number; y: number },
  dx: number, dy: number, steps = 60): { x: number; y: number } {
  let at = from;
  for (let i = 0; i < steps; i++) {
    at = fits(at.x + dx, at.y + dy)
      ? { x: at.x + dx, y: at.y + dy }
      : cornerSlip(fits, at.x, at.y, dx, dy);
  }
  return at;
}

const GAP_ABOVE = ['##.##', '##.##', '.....', '.....', '#####'];
/** The middle of the gap in the row above, and a height just under the wall. */
const GAP_X = 2.5 * TILE;
const UNDER_WALL = 2 * TILE + R;

describe('cornerSlip', () => {
  const fits = bodyOn(GAP_ABOVE);

  // One pixel short of the limit: the far edge of an open tile is already wall.
  it.each([-1, 1])('walks a hero through a gap he is a little beside (side %i)', (side) => {
    const off = side * (R + CORNER_SLIP_PX - 1);
    const end = walk(fits, { x: GAP_X + off, y: UNDER_WALL }, 0, -3);
    expect(end.y).toBeLessThan(TILE);
  });

  it('works sideways as well as up and down', () => {
    const turned = ['###.', '###.', '....', '###.', '###.'];
    const end = walk(bodyOn(turned), { x: 3 * TILE + R, y: 2.5 * TILE + R + 6 }, -3, 0);
    expect(end.x).toBeLessThan(TILE);
  });

  it('leaves a hero who is further off than that where he is', () => {
    const at = { x: GAP_X + R + CORNER_SLIP_PX + 1, y: UNDER_WALL };
    expect(cornerSlip(fits, at.x, at.y, 0, -3)).toEqual(at);
  });

  it('leaves a hero at a flat wall where he is', () => {
    const flat = bodyOn(['#####', '.....', '.....']);
    expect(cornerSlip(flat, 80, TILE + R, 0, -3)).toEqual({ x: 80, y: TILE + R });
  });

  it('never moves him further in a step than he walks', () => {
    const at = { x: GAP_X + R + 10, y: UNDER_WALL };
    expect(cornerSlip(fits, at.x, at.y, 0, -3)).toEqual({ x: at.x - 3, y: at.y });
  });

  it('leads a diagonal walk only into an opening one step away', () => {
    // A corner: the way to the right is shut as well as the way up.
    const inCorner = (beside: number): { x: number; y: number } => {
      const wall = GAP_X + R + beside;
      return cornerSlip((x, y) => x <= wall && fits(x, y), wall, UNDER_WALL, 2, -2);
    };
    expect(inCorner(1)).toEqual({ x: GAP_X + R - 1, y: UNDER_WALL });
    expect(inCorner(5)).toEqual({ x: GAP_X + R + 5, y: UNDER_WALL });
  });

  it('never puts him inside something solid', () => {
    // A rock beside him, closer than the corner he would slip round.
    const boxed = bodyOn(['.###', '#.##', '####']);
    const at = { x: TILE + R, y: TILE + R };
    expect(cornerSlip(boxed, at.x, at.y, 0, -3)).toEqual(at);
  });
});

describe('stepUpTo', () => {
  const wallAt = (limit: number) => (d: number): boolean => d <= limit;

  it('takes the whole step on open ground', () => {
    expect(stepUpTo(3.5, () => true)).toBe(3.5);
  });

  it('goes up to a wall that is nearer than the step', () => {
    expect(stepUpTo(3.5, wallAt(2.4))).toBe(2);
    expect(stepUpTo(-3.5, (d) => d >= -2.4)).toBe(-2);
  });

  it('stays where it is at the wall itself', () => {
    expect(stepUpTo(3.5, wallAt(0))).toBe(0);
    expect(stepUpTo(0, wallAt(0))).toBe(0);
  });
});
