/** The weather is looks only: it stays in the arena, it never pops, and it rolls no dice. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MAP_KINDS } from '../sim/arena-map';
import { AIR, fleckGrid, flecksAt } from './weather';

const W = 1600, H = 960;

afterEach(() => vi.restoreAllMocks());

describe('the weather', () => {
  for (const kind of MAP_KINDS) {
    const air = AIR[kind];

    it(`keeps every fleck of the ${kind} inside the arena`, () => {
      for (let t = 0; t < air.secs * 3; t += 0.37)
        for (const f of flecksAt(kind, t, W, H)) {
          expect(f.x >= 0 && f.x < W && f.y >= 0 && f.y < H, `${f.x},${f.y} at ${t}`).toBe(true);
          expect(f.alpha).toBeLessThanOrEqual(air.alpha);
        }
    });

    it(`lets a fleck of the ${kind} jump only while it cannot be seen`, () => {
      const dt = 1 / 60, most = (Math.hypot(air.drift.x, air.drift.y) + air.sway * 10) / air.secs / 0.8 * dt + 0.5;
      let before = flecksAt(kind, 0, W, H);
      for (let t = dt; t < air.secs * 1.2; t += dt) {
        const now = flecksAt(kind, t, W, H);
        now.forEach((f, i) => {
          const was = before[i]!, far = Math.hypot(f.x - was.x, f.y - was.y);
          const wrapped = far > W / 2 || Math.abs(f.y - was.y) > H / 2;
          if (far > most && !wrapped) expect(Math.min(f.alpha, was.alpha), `fleck ${i} at ${t.toFixed(2)}`).toBeLessThan(0.05);
        });
        before = now;
      }
    });

    it(`draws the ${kind} in marks two cells thick`, () => {
      for (let tone = 0; tone < air.tones.length; tone++)
        for (const f of [0, 0.3, 0.6, 0.9].flatMap((t) => flecksAt(kind, t * air.secs, W, H))) {
          const g = fleckGrid(kind, tone, f.shape, f.frame), on = (x: number, y: number): boolean => !!g[y]?.[x];
          g.forEach((row, y) => row.forEach((c, x) => {
            if (c === null) return;
            expect(on(x - 1, y) || on(x + 1, y), `${x},${y} across`).toBe(true);
            expect(on(x, y - 1) || on(x, y + 1), `${x},${y} down`).toBe(true);
          }));
        }
    });
  }

  it('turns a raindrop into a splash where it lands', () => {
    const { secs } = AIR.bastion;
    const [falling, landed] = [0.5, 0.9].map((age) => flecksAt('bastion', secs * age, W, H)[0]!);
    expect([falling!.shape, landed!.shape, landed!.lift]).toEqual(['drop', 'splash', 0]);
  });

  it('brings leaves and dust down to the ground, where they lie still', () => {
    for (const kind of ['forest', 'cavern'] as const) {
      const { secs, count } = AIR[kind];
      // The first fleck, late in its life.
      const [a, b] = [0.85, 0.95].map((age) => flecksAt(kind, secs * age, W, H)[0]!);
      expect(count).toBeGreaterThan(0);
      expect(a!.lift).toBe(0);
      expect([b!.x, b!.y, b!.frame]).toEqual([a!.x, a!.y, a!.frame]);
    }
  });

  it('is the same every time for the same moment, and rolls no dice', () => {
    const dice = vi.spyOn(Math, 'random');
    expect(flecksAt('forest', 12.5, W, H)).toEqual(flecksAt('forest', 12.5, W, H));
    expect(dice).not.toHaveBeenCalled();
  });
});
