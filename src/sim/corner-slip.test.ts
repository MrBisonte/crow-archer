import { describe, expect, it } from 'vitest';

import { CORNER_SLIP_PX, cornerSlip } from './collide';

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

  it('does not slip when he walks diagonally, because he already slides', () => {
    const at = { x: GAP_X + R + 5, y: UNDER_WALL };
    expect(cornerSlip(fits, at.x, at.y, 2, -2)).toEqual(at);
  });

  it('never puts him inside something solid', () => {
    // A rock beside him, closer than the corner he would slip round.
    const boxed = bodyOn(['.###', '#.##', '####']);
    const at = { x: TILE + R, y: TILE + R };
    expect(cornerSlip(boxed, at.x, at.y, 0, -3)).toEqual(at);
  });
});
