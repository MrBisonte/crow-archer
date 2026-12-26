import { describe, expect, it } from 'vitest';

import { AIM_STEPS, FLIGHTS, aimStep, flightFrames, flightGrid, type Flight } from './flight-art';
import { gridColours, gridSize, invalidColours } from './grid-testkit';
import { STEEL, tonesOf, type Tones } from './lit-form';
import type { PixelGrid } from './pixel-grid';

const TINT = '#39FF14';
const everyFrame = (check: (g: PixelGrid, where: string) => void): void => {
  for (const flight of FLIGHTS)
    for (let step = 0; step < AIM_STEPS; step++)
      for (let frame = 0; frame < flightFrames(flight); frame++)
        check(flightGrid(flight, TINT, step, frame), `${flight} step ${step} frame ${frame}`);
};

/** The filled cells of a grid, from its middle. */
const cells = (g: PixelGrid): { x: number; y: number; c: string }[] =>
  g.flatMap((row, y) => row.flatMap((c, x) => (c ? [{ x: x + 0.5 - row.length / 2, y: y + 0.5 - g.length / 2, c }] : [])));

describe('shots in flight', () => {
  it('snaps a heading to one of thirty-two', () => {
    expect([0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.05].map(aimStep)).toEqual([0, 8, 16, 24, 0]);
  });

  it('paints every frame in real colours, and none of it clipped by the frame', () => {
    everyFrame((g, where) => {
      const { w, h } = gridSize(g);
      expect(cells(g).length, where).toBeGreaterThan(20);
      expect(invalidColours(g), where).toEqual([]);
      const edge = [...g[0]!, ...g[h - 1]!, ...g.map((r) => r[0]), ...g.map((r) => r[w - 1])];
      expect(edge.filter(Boolean), where).toEqual([]);
    });
  });

  it('reaches as far along every heading as it does flying east', () => {
    for (const flight of FLIGHTS) {
      const reach = (step: number): number => {
        const a = (step * Math.PI * 2) / AIM_STEPS;
        return Math.max(...cells(flightGrid(flight, TINT, step, 0)).map(({ x, y }) => x * Math.cos(a) + y * Math.sin(a)));
      };
      for (let step = 1; step < AIM_STEPS; step++) expect(Math.abs(reach(step) - reach(0)), `${flight} step ${step}`).toBeLessThan(3);
    }
  });

  it('leads with its head: the steel of an arrow is in front and the feathers behind', () => {
    const arrow = cells(flightGrid('teamArrow', TINT, 0, 0));
    const of = (tones: Tones): number[] => arrow.filter((k) => tones.includes(k.c)).map(({ x }) => x);
    const steel = of(STEEL), feathers = of(tonesOf(TINT));
    expect(steel.length).toBeGreaterThan(5);
    expect(feathers.length).toBeGreaterThan(5);
    expect(Math.min(...steel)).toBeGreaterThan(Math.max(...feathers));
  });

  it('wears its owner\'s colour where it takes one, and ignores it where it does not', () => {
    const tinted: ReadonlySet<Flight> = new Set(['teamArrow', 'orb', 'beam', 'shard', 'streak']);
    for (const flight of FLIGHTS) {
      const [a, b] = ['#39FF14', '#39E0FF'].map((c) => [...gridColours(flightGrid(flight, c, 0, 0))].sort().join());
      expect(a !== b, flight).toBe(tinted.has(flight));
    }
  });

  it('keeps the light up and to the left whatever way an arrow points', () => {
    // Every lit cell of steel, over all headings: more of them face up-left of the head's middle than away from it.
    const lit = new Set([STEEL[4], STEEL[5]]), dark = new Set([STEEL[0], STEEL[1]]);
    let checked = 0;
    for (let step = 0; step < AIM_STEPS; step++) {
      const head = cells(flightGrid('javelin', TINT, step, 0)).filter((k) => (STEEL as readonly string[]).includes(k.c));
      const a = (step * Math.PI * 2) / AIM_STEPS;
      const ahead = head.filter(({ x, y }) => x * Math.cos(a) + y * Math.sin(a) > 12);
      const mean = (set: ReadonlySet<string>): number => {
        const of = ahead.filter((k) => set.has(k.c)).map(({ x, y }) => x * 0.63 + y * 0.78);
        return of.reduce((s, n) => s + n, 0) / Math.max(1, of.length);
      };
      // Pointing along the light, both faces of the head take it alike and there is nothing to compare.
      if (!ahead.some((k) => lit.has(k.c)) || !ahead.some((k) => dark.has(k.c))) continue;
      checked++;
      expect(mean(lit), `step ${step}`).toBeLessThan(mean(dark));
    }
    expect(checked, 'headings with both a lit and a dark face').toBeGreaterThan(AIM_STEPS / 2);
  });

  it('draws a longer streak the more a shot can pass through', () => {
    const tail = (pips: number): number => Math.min(...cells(flightGrid('streak', TINT, 0, pips)).map(({ x }) => x));
    for (let p = 1; p < flightFrames('streak'); p++) expect(tail(p)).toBeLessThan(tail(p - 1));
  });
});
