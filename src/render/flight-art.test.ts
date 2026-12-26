import { describe, expect, it } from 'vitest';

import { AIM_STEPS, FLIGHTS, aimStep, flightFrames, flightGrid } from './flight-art';
import { gridColours, gridSize, invalidColours } from './grid-testkit';
import { mixHex, type PixelGrid } from './pixel-grid';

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

  it('leads with its head: the gold of an arrow is in front and the feathers behind', () => {
    const arrow = cells(flightGrid('teamArrow', TINT, 0, 0));
    const of = (c: string): number[] => arrow.filter((k) => k.c === mixHex(c, '#FFFFFF', 0.45)).map(({ x }) => x);
    const gold = of('#F0C830'), feathers = of(TINT);
    expect(gold.length).toBeGreaterThan(5);
    expect(feathers.length).toBeGreaterThan(5);
    expect(Math.min(...gold)).toBeGreaterThan(Math.max(...feathers));
  });

  it('wears its owner\'s colour where it takes one, and ignores it where it does not', () => {
    for (const flight of ['teamArrow', 'orb', 'beam', 'dart', 'shard', 'lob', 'streak'] as const)
      expect(gridColours(flightGrid(flight, '#39FF14', 0, 0)), flight).not.toEqual(gridColours(flightGrid(flight, '#39E0FF', 0, 0)));
    for (const flight of ['arrow', 'fireArrow', 'bounceArrow', 'javelin', 'fireOrb'] as const)
      expect(gridColours(flightGrid(flight, '#39FF14', 0, 0)), flight).toEqual(gridColours(flightGrid(flight, '#39E0FF', 0, 0)));
  });

  it('draws a longer streak the more a shot can pass through', () => {
    const tail = (pips: number): number => Math.min(...cells(flightGrid('streak', TINT, 0, pips)).map(({ x }) => x));
    for (let p = 1; p < flightFrames('streak'); p++) expect(tail(p)).toBeLessThan(tail(p - 1));
  });
});
