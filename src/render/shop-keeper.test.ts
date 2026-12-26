/** The merchant moves for a reason: breath, a blink, a look at the item, a nod, a shake of the head. */
import { describe, expect, it } from 'vitest';

import { brokenCell } from './cells-testing';
import { invalidColours } from './grid-testkit';
import { keeperPose, type KeeperPose } from './shop-keeper';
import { bodyGrid, headGrid } from './shop-keeper-art';
import type { ShopMoment } from '../ui/shop-view';
import { stallView, type StallChange } from './shop-testkit';

const over = (change: StallChange, from: number, to: number): KeeperPose[] =>
  Array.from({ length: Math.round((to - from) * 100) }, (_, i) => keeperPose(stallView('knight', change), from + i / 100));
const after = (kind: ShopMoment['kind']): KeeperPose[] => over({ moment: { kind, at: 10 } }, 10, 10.4);
const spread = (at: readonly number[]): number => Math.max(...at) - Math.min(...at);

describe('the merchant', () => {
  it('breathes by one cell and blinks now and then', () => {
    const poses = over({}, 1, 13);
    expect(new Set(poses.map((p) => p.dy))).toEqual(new Set([0, 1]));
    expect(new Set(poses.map((p) => p.dx))).toEqual(new Set([0]));
    const shut = poses.filter((p) => p.lids === 'shut').length / poses.length;
    expect(shut).toBeGreaterThan(0.01);
    expect(shut).toBeLessThan(0.1);
  });

  it('looks up at the top shelf, down at the lower one, and at the hero when a question is open', () => {
    const look = (change: StallChange) => keeperPose(stallView('knight', change), 1).look;
    expect(look({ cursor: 0 })).toEqual({ x: -1, y: -1 });
    expect(look({ cursor: 4 })).toEqual({ x: -1, y: 1 });
    expect(look({ cursor: 0, reset: 'armed' })).toEqual({ x: -1, y: 1 });
    expect(look({ cursor: 0, moment: { kind: 'arrived', at: 0 } })).toEqual({ x: 0, y: 0 });
  });

  it('nods at a buy and shakes the head at a refusal, and both end', () => {
    const nod = after('bought'), shake = after('refused');
    expect(spread(nod.map((p) => p.dy))).toBeGreaterThanOrEqual(3);
    expect(spread(nod.map((p) => p.dx))).toBe(0);
    expect(spread(shake.map((p) => p.dx))).toBe(6);
    expect(over({ moment: { kind: 'refused', at: 10 } }, 10.41, 12).every((p) => p.dx === 0)).toBe(true);
  });

  it('is drawn whole, nowhere one cell wide, a different drawing for each look', () => {
    const heads = [headGrid('shut', { x: 0, y: 0 }), ...([-1, 0] as const).flatMap((x) => ([-1, 0, 1] as const).map((y) => headGrid('open', { x, y })))];
    for (const g of heads) {
      const cells: [number, number][] = [];
      g.forEach((row, y) => row.forEach((c, x) => { if (c) cells.push([x, y]); }));
      expect(brokenCell(cells, g.length)).toBeNull();
      expect(invalidColours(g)).toEqual([]);
    }
    expect(new Set(heads.map((g) => JSON.stringify(g))).size).toBe(heads.length);
    expect(invalidColours(bodyGrid())).toEqual([]);
  });
});
