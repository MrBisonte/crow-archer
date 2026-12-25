import { describe, expect, it } from 'vitest';
import { clearerTurn, dodgeTurn } from './orbit-turns';

/** A body due east of the hero, who stands at the origin. */
const BODY = { x: 150, y: 0 };
const REACH = 34;
const shot = (x: number, y: number, vx: number, vy: number) => ({ x, y, vx, vy });

describe('dodgeTurn', () => {
  const turn = (...shots: ReturnType<typeof shot>[]) => dodgeTurn(BODY, 0, REACH, shots, 0.4);

  it('turns away from the side the shot will pass on', () => {
    // A rising angle carries a body due east of the hero toward +y.
    expect(turn(shot(0, -10, 500, 0))).toBe(1);
    expect(turn(shot(0, 10, 500, 0))).toBe(-1);
  });

  it('picks a side for a shot dead on', () => {
    expect(turn(shot(0, 0, 500, 0))).not.toBeNull();
  });

  it('ignores a shot that will miss, one flying away and one too far off to see coming', () => {
    expect(turn(shot(0, -80, 500, 0)), 'wide').toBeNull();
    expect(turn(shot(0, 0, -500, 0)), 'flying away').toBeNull();
    expect(turn(shot(0, 0, 100, 0)), '1.5 s off').toBeNull();
  });

  it('ignores a shot at rest, and one with no velocity at all', () => {
    expect(turn(shot(150, 0, 0, 0))).toBeNull();
    expect(turn(shot(0, 0, NaN, NaN))).toBeNull();
  });

  it('answers the first shot that threatens, past the ones that do not', () => {
    expect(turn(shot(0, -80, 500, 0), shot(0, 10, 500, 0))).toBe(-1);
    expect(turn()).toBeNull();
  });
});

describe('clearerTurn', () => {
  it('turns toward the nearer angle that sees the hero', () => {
    expect(clearerTurn(0, (a) => a > 0.3 || a < -0.9)).toBe(1);
    expect(clearerTurn(0, (a) => a > 0.9 || a < -0.3)).toBe(-1);
  });

  it('has no answer when no angle in reach is clear', () => {
    expect(clearerTurn(0, () => false)).toBeNull();
  });
});
