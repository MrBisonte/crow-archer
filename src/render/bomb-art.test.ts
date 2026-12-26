import { describe, expect, it } from 'vitest';

import { BODIES, CORDS, SIDE, SPARK_FRAMES, TURNS, bodyGrid, cordStep, sparkGrid, turnStep } from './bomb-art';
import { countFilled, gridColours, invalidColours } from './grid-testkit';
import type { PixelGrid } from './pixel-grid';

/** How wide and how tall the drawn part of a grid is. */
function extent(g: PixelGrid): { w: number; h: number } {
  const ys = g.flatMap((row, y) => (row.some(Boolean) ? [y] : []));
  const xs = g.flatMap((row) => row.flatMap((c, x) => (c ? [x] : [])));
  return { w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
}

describe('things on the ground with a fuse', () => {
  it('snaps a turn to one of sixteen', () => {
    expect([0, Math.PI / 2, -Math.PI / 2, 0.1].map(turnStep)).toEqual([0, 4, 12, 0]);
  });

  it('paints every body at every turn in real colours, and none of it clipped', () => {
    for (const body of BODIES)
      for (let step = 0; step < TURNS; step++)
        for (let cord = 0; cord <= CORDS; cord++) {
          const g = bodyGrid(body, step, cord), where = `${body} step ${step} cord ${cord}`;
          expect(invalidColours(g), where).toEqual([]);
          expect(countFilled(g), where).toBeGreaterThan(60);
          const edge = [...g[0]!, ...g[SIDE - 1]!, ...g.map((r) => r[0]), ...g.map((r) => r[SIDE - 1])];
          expect(edge.filter(Boolean), where).toEqual([]);
        }
  });

  it('burns the cord down in steps and never to nothing while it is lit', () => {
    expect([1, 0.75, 0.5, 0.25, 0.01, 0, -1].map(cordStep)).toEqual([5, 4, 3, 2, 1, 1, 1]);
    for (const body of ['dynamite', 'bomb-fire', 'satchel-armed'] as const)
      for (let cord = 1; cord <= CORDS; cord++)
        expect(countFilled(bodyGrid(body, 0, cord)), `${body} ${cord}`).toBeGreaterThan(countFilled(bodyGrid(body, 0, cord - 1)) - 1);
  });

  it('tells the two satchels apart by shape alone: one lies wide, the other stands tall', () => {
    const inert = extent(bodyGrid('satchel-inert', 0, 0)), armed = extent(bodyGrid('satchel-armed', 0, 0));
    expect(inert.w).toBeGreaterThan(inert.h);
    expect(armed.h).toBeGreaterThan(armed.w);
  });

  it('gives each element a casing of its own', () => {
    const looks = (['bomb-none', 'bomb-fire', 'bomb-ice'] as const).map((b) => [...gridColours(bodyGrid(b, 0, 0))].sort().join());
    expect(new Set(looks).size).toBe(3);
  });

  it('flickers the spark', () => {
    const frames = Array.from({ length: SPARK_FRAMES }, (_, f) => JSON.stringify(sparkGrid(f)));
    expect(new Set(frames).size).toBe(SPARK_FRAMES);
  });
});
