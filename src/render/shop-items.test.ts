/** The things on the shelf: one picture per row and hero, whole, and rimmed by what was bought. */
import { describe, expect, it } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { KIT_ROWS } from '../sim/upgrades';
import type { ShopRowId } from '../ui/shop-view';
import { brokenCell } from './cells-testing';
import { countFilled, gridColours, gridSize, invalidColours } from './grid-testkit';
import { ITEM_ART, ITEM_SIDE, RIM_COLOUR, artOf, footOf, itemGrid, rimOf, type Rim } from './shop-items';

const SHARED: readonly ShopRowId[] = ['hp', 'speed', 'plume', 'ward'];
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

describe('the pictures on the shelf', () => {
  it.each(ITEM_ART)('%s is whole, inside its frame and nowhere one cell wide', (art) => {
    const g = itemGrid(art, 'none');
    expect(gridSize(g)).toEqual({ w: ITEM_SIDE, h: ITEM_SIDE });
    expect(invalidColours(g)).toEqual([]);
    expect(countFilled(g)).toBeGreaterThan(200);
    const cells: [number, number][] = [];
    g.forEach((row, y) => row.forEach((c, x) => { if (c) cells.push([x, y]); }));
    expect(brokenCell(cells, ITEM_SIDE)).toBeNull();
    // The picture is drawn in a smaller frame first: a cell on that frame's edge is a picture that was cut.
    expect(cells.filter(([x, y]) => Math.min(x, y) <= 2 || Math.max(x, y) >= ITEM_SIDE - 3)).toEqual([]);
  });

  it('gives a hero eight different things', () => {
    for (const hero of CHARACTERS) {
      const arts = [...SHARED, ...KIT_ROWS[hero]].map((id) => artOf(id, hero));
      expect(new Set(arts).size, hero).toBe(8);
    }
  });

  it('shows what the hero holds where two heroes share a row', () => {
    expect(artOf('tools', 'archer')).toBe('keg');
    expect(artOf('tools', 'ranger')).toBe('satchel');
    expect(artOf('pfRange', 'wizard')).toBe('broom');
    expect(artOf('pfRange', 'sapper')).toBe('pitchfork');
  });

  it('draws nothing that no shelf shows, and no picture twice', () => {
    const shown = CHARACTERS.flatMap((h) => [...SHARED, ...KIT_ROWS[h]].map((id) => artOf(id, h)));
    expect(new Set(shown)).toEqual(new Set(ITEM_ART));
    for (const [i, a] of ITEM_ART.entries()) for (const b of ITEM_ART.slice(i + 1))
      expect(same(itemGrid(a, 'none'), itemGrid(b, 'none')), `${a} and ${b}`).toBe(false);
  });

  it('says where a picture ends, so it can stand on a board', () => {
    for (const art of ITEM_ART) {
      const g = itemGrid(art, 'none'), foot = footOf(art);
      expect(g[foot - 1]!.some(Boolean), art).toBe(true);
      expect(g.slice(foot).flat().some(Boolean), art).toBe(false);
    }
  });

  it('builds a picture once', () => {
    expect(itemGrid('keg', 'gold')).toBe(itemGrid('keg', 'gold'));
  });
});

describe('the rim of a bought item', () => {
  it('climbs from bronze to gold, and a full row is gold whatever its length', () => {
    const climb = (max: number): Rim[] => Array.from({ length: max + 1 }, (_, level) => rimOf(level, max));
    expect(climb(3)).toEqual(['none', 'bronze', 'silver', 'gold']);
    expect(climb(2)).toEqual(['none', 'bronze', 'gold']);
    expect(climb(1)).toEqual(['none', 'gold']);
  });

  it('goes round the picture and changes none of it', () => {
    for (const art of ITEM_ART) for (const rim of ['bronze', 'silver', 'gold'] as const) {
      const plain = itemGrid(art, 'none'), rimmed = itemGrid(art, rim);
      expect(gridColours(rimmed).has(RIM_COLOUR[rim])).toBe(true);
      plain.forEach((row, y) => row.forEach((c, x) => { if (c && rimmed[y]![x] !== c) throw new Error(`${art} ${rim} at ${x},${y}`); }));
    }
  });
});
