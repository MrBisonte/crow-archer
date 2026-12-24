/**
 * The garrison's brushes, checked as data. A limb is the brush every arm, leg
 * and tail of the soldiers and the commander is painted with, so a limb that
 * comes out thinner than asked thins all of them at once.
 */

import { describe, expect, it } from 'vitest';

import { makePixelGrid, type PixelGrid } from './pixel-grid';
import { limb, type Ramp } from './enemy-paint';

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
