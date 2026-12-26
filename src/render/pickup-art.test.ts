import { describe, expect, it } from 'vitest';

import { countFilled, invalidColours } from './grid-testkit';
import { ITEMS, SIDE, itemFor, itemFrames, itemGrid, type Finder, type PickupKind } from './pickup-art';

const KINDS: readonly PickupKind[] = ['ricochet', 'fire', 'shield'];
const FINDERS: readonly Finder[] = ['archer', 'ranger', 'wizard', 'knight', 'sapper', 'anyone'];

describe('pickups', () => {
  it('paints every item in real colours, and none of it clipped', () => {
    for (const item of ITEMS)
      for (let frame = 0; frame < itemFrames(item); frame++) {
        const g = itemGrid(item, frame), where = `${item} frame ${frame}`;
        expect(invalidColours(g), where).toEqual([]);
        expect(countFilled(g), where).toBeGreaterThan(100);
        const edge = [...g[0]!, ...g[SIDE - 1]!, ...g.map((r) => r[0]), ...g.map((r) => r[SIDE - 1])];
        expect(edge.filter(Boolean), where).toEqual([]);
      }
  });

  it('shows three different things to whoever is looking', () => {
    for (const finder of FINDERS) expect(new Set(KINDS.map((k) => itemFor(k, finder))).size, finder).toBe(3);
  });

  it('shows what the hero gets, not an arrow for everyone', () => {
    expect(itemFor('ricochet', 'knight')).toBe('javelins');
    expect(itemFor('ricochet', 'sapper')).toBe('iceBomb');
    expect(itemFor('ricochet', 'wizard')).toBe('laser');
    expect(itemFor('fire', 'archer')).toBe('fireArrows');
  });

  it('uses every item it can draw', () => {
    expect(new Set(FINDERS.flatMap((f) => KINDS.map((k) => itemFor(k, f))))).toEqual(new Set(ITEMS));
  });
});
