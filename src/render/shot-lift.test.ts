import { describe, expect, it } from 'vitest';

import { SETTLE_SECS, drawnHeading, liftAt } from './shot-lift';
import { weaponHeight } from './characters';

describe('a shot drawn from its weapon', () => {
  it('starts at the weapon and is on its own line once settled', () => {
    expect(liftAt(17, 0)).toBe(17);
    expect(liftAt(17, SETTLE_SECS / 2)).toBeCloseTo(8.5);
    expect(liftAt(17, SETTLE_SECS)).toBe(0);
    expect(liftAt(17, 5)).toBe(0);
  });

  it('points down its drawn path while it settles, then along its velocity', () => {
    // Flat to the right: the drawn path falls 17 px over the settle.
    const falling = drawnHeading(500, 0, 17, 0);
    expect(Math.tan(falling) * 500 * SETTLE_SECS).toBeCloseTo(17);
    expect(drawnHeading(500, 0, 17, SETTLE_SECS)).toBe(0);
    expect(drawnHeading(0, -500, 0, 0)).toBeCloseTo(-Math.PI / 2);
  });

  it('has a height for every hero, above the origin and below the top of the head', () => {
    for (const hero of ['archer', 'wizard', 'knight', 'ranger', 'sapper'] as const) {
      expect(weaponHeight(hero), hero).toBeGreaterThan(5);
      expect(weaponHeight(hero), hero).toBeLessThan(30);
    }
  });
});
