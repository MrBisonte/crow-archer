import { describe, expect, it } from 'vitest';

import { NO_UPGRADES, rowsFor } from '../sim/upgrades';
import { shopView, type ShopInput } from './shop-view';

const input = (over: Partial<ShopInput> = {}): ShopInput => ({
  hero: 'knight', cursor: 4, pressed: 'no', moment: null,
  progress: { feathers: 6, levels: NO_UPGRADES },
  baseOf: (id) => (id === 'plume' ? 1 : id === 'spearRest' ? 1 : 10),
  ...over,
});

const row = (over: Partial<ShopInput>, id: string) => shopView(input(over)).rows.find((r) => r.id === id)!;

describe('the shop view', () => {
  it('lists what the shop sells to the hero, in the same order', () => {
    expect(shopView(input()).rows.map((r) => r.id)).toEqual(rowsFor('knight'));
  });

  it('writes the figure now and after the next level', () => {
    expect(row({}, 'spearRest')).toMatchObject({ now: '1.0 s', next: '0.9 s', cost: 5, state: 'open' });
    expect(row({}, 'plume')).toMatchObject({ now: '+0%', next: '+25%' });
    expect(row({}, 'javelins')).toMatchObject({ now: '10', next: '11' });
    expect(row({ hero: 'sapper' }, 'pfRange')).toMatchObject({ now: '10 px', next: '18 px' });
    expect(row({}, 'ward')).toMatchObject({ now: 'no shield', next: 'shield' });
  });

  it('says why a row cannot be bought', () => {
    expect(row({}, 'whirlRest').state).toBe('tooPoor');
    const full = { feathers: 99, levels: { ...NO_UPGRADES, ward: 1 } };
    expect(row({ progress: full }, 'ward')).toMatchObject({ state: 'maxed', cost: null, next: null, now: 'shield' });
  });

  it('says what a reset puts in the wallet, with the price taken off', () => {
    const returns = (feathers: number, levels: Partial<typeof NO_UPGRADES>) =>
      shopView(input({ progress: { feathers, levels: { ...NO_UPGRADES, ...levels } } })).resetReturns;
    expect(returns(0, { hp: 2 })).toBe(18);
    expect(returns(20, { spearRest: 1 })).toBe(-5);
    expect(returns(0, { spearRest: 1 })).toBe(0);
  });

  it('asks twice before a reset, and only when there is one to do', () => {
    const owned = { feathers: 0, levels: { ...NO_UPGRADES, hp: 2 } };
    expect(shopView(input({ pressed: 'once' })).reset).toBe('nothingToReset');
    expect(shopView(input({ progress: owned })).reset).toBe('open');
    expect(shopView(input({ progress: owned, pressed: 'once' })).reset).toBe('armed');
    expect(shopView(input({ progress: { ...owned, levels: { ...NO_UPGRADES, arrows: 1 } } })).reset).toBe('tooPoor');
  });
});
