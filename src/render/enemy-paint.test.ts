/**
 * The garrison's brushes, checked as data. A limb is the brush every arm, leg
 * and tail of the soldiers and the commander is painted with, and a rod every
 * spear, blade and pole, so one that comes out thinner than asked thins all of
 * them at once.
 */

import { describe, expect, it } from 'vitest';

import { makePixelGrid, type PixelGrid } from './pixel-grid';
import { shaft } from './enemy-paint';
import { limb, rod, segment, type Ramp } from './paint-kit';

const RAMP: Ramp = { lit: '#EEEEEE', body: '#888888', dark: '#222222' };

/** The filled cells of a grid in one column and in one row. */
const column = (g: PixelGrid, x: number): number => g.filter((r) => r[x] !== null).length;
const row = (g: PixelGrid, y: number): number => (g[y] ?? []).filter((c) => c !== null).length;

describe('limb', () => {
  it('comes out w cells thick when it runs level', () => {
    const g = makePixelGrid(20, 20);
    limb(g, { x: 3, y: 10 }, { x: 9, y: 10 }, { x: 15, y: 10 }, 3, RAMP);
    for (let x = 3; x <= 15; x++) expect(column(g, x), `column ${x}`).toBe(3);
  });

  it('comes out w cells thick when it runs upright', () => {
    const g = makePixelGrid(20, 20);
    limb(g, { x: 10, y: 3 }, { x: 10, y: 9 }, { x: 10, y: 15 }, 3, RAMP);
    for (let y = 3; y <= 15; y++) expect(row(g, y), `row ${y}`).toBe(3);
  });

  it('keeps the light on the upper left at any angle: lit, body, then shade', () => {
    const level = makePixelGrid(20, 20);
    limb(level, { x: 3, y: 10 }, { x: 9, y: 10 }, { x: 15, y: 10 }, 3, RAMP);
    expect([level[9]![8], level[10]![8], level[11]![8]]).toEqual([RAMP.lit, RAMP.body, RAMP.dark]);
    const upright = makePixelGrid(20, 20);
    limb(upright, { x: 10, y: 3 }, { x: 10, y: 9 }, { x: 10, y: 15 }, 3, RAMP);
    expect(upright[8]!.slice(9, 12)).toEqual([RAMP.lit, RAMP.body, RAMP.dark]);
  });
});

describe('rod', () => {
  const TONES = ['#EEEEEE', '#222222'] as const;
  const filled = (g: PixelGrid): string[] => g.flatMap((r, y) => r.flatMap((c, x) => (c ? [`${x},${y} ${c}`] : [])));

  it('lays its tones across the line, the first `before` cells to the upper left', () => {
    const upright = makePixelGrid(12, 12);
    rod(upright, { x: 5, y: 2 }, { x: 5, y: 9 }, TONES, 1);
    expect(upright[4]!.slice(3, 7)).toEqual([null, TONES[0], TONES[1], null]);
    const level = makePixelGrid(12, 12);
    rod(level, { x: 2, y: 5 }, { x: 9, y: 5 }, TONES, 0);
    expect([4, 5, 6, 7].map((y) => level[y]![4])).toEqual([null, TONES[0], TONES[1], null]);
  });

  it('is as thick as it has tones at every angle', () => {
    for (let deg = 0; deg < 360; deg += 15) {
      const g = makePixelGrid(40, 40);
      const b = { x: Math.round(20 + 15 * Math.cos((deg * Math.PI) / 180)), y: Math.round(20 + 15 * Math.sin((deg * Math.PI) / 180)) };
      rod(g, { x: 20, y: 20 }, b, TONES, 1);
      const long = Math.max(Math.abs(b.x - 20), Math.abs(b.y - 20)) + 1;
      expect(filled(g).length, `${deg} degrees`).toBe(long * 2);
    }
  });

  it('is the one painter under a shaft and a segment', () => {
    const [a, b] = [{ x: 4, y: 3 }, { x: 15, y: 8 }];
    const [byShaft, held, bySegment, centred] = [0, 1, 2, 3].map(() => makePixelGrid(20, 20)) as [PixelGrid, PixelGrid, PixelGrid, PixelGrid];
    shaft(byShaft, a, b, TONES[0], TONES[1]);
    rod(held, a, b, TONES, 0);
    expect(byShaft).toEqual(held);
    segment(bySegment, a, b, 3, RAMP);
    rod(centred, a, b, [RAMP.lit, RAMP.body, RAMP.dark], 1);
    expect(bySegment).toEqual(centred);
  });
});
