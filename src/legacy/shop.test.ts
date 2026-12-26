/**
 * The upgrade shop in the game: levels belong to one hero, feathers to all of
 * them, and the keys reach every part of it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { BACK_SIGN, CELL, CHEST, NEXT_HERO, PREV_HERO, TALENTS_SIGN, middle, slotRect, type Rect } from '../render/shop-layout';
import { noteKeyDown, noteKeyUp } from '../sim/input';
import { NO_UPGRADES, rowsFor } from '../sim/upgrades';
import type { ShopView } from '../ui/shop-view';
import { press } from './arena-testkit';
import { devHooks as g } from './game.js';

interface Shop {
  init: () => void;
  wallet: () => number;
  grant: (n: number) => void;
  levels: () => Record<string, number>;
  maxHP: () => number;
  setCursor: (i: number) => void;
  buyCurrent: () => boolean;
  view: () => ShopView;
}
const shop = (): Shop => g.feathers() as unknown as Shop;

const disk = new Map<string, string>();
beforeEach(() => {
  disk.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => disk.get(k) ?? null,
    setItem: (k: string, v: string) => { disk.set(k, v); },
  });
  for (const char of CHARACTERS) { g.pick(char); Object.assign(shop().levels(), NO_UPGRADES); }
  g.pick('knight');
  g.go('menu');
  g.go('playing');
  g.go('paused');
  press('i');
  shop().setCursor(0);
});
afterEach(() => { vi.unstubAllGlobals(); });

const KEY = 'crow_archer_v1';

describe('buying for one hero', () => {
  it('raises that hero and no other', () => {
    shop().grant(8);
    const before = shop().maxHP();
    press('Enter');
    expect(shop().maxHP()).toBe(before + 1);
    expect(shop().wallet()).toBe(0);
    g.pick('archer');
    expect(shop().levels()).toEqual(NO_UPGRADES);
  });

  it('works for a hero who is not being played, and leaves the run alone', () => {
    shop().grant(8);
    const before = shop().maxHP();
    press('ArrowRight');
    const other = shop().view().hero;
    expect(other).not.toBe('knight');
    press('Enter');
    expect(shop().maxHP()).toBe(before);
    g.pick(other);
    expect(shop().levels().hp).toBe(1);
  });

  it('reaches the pools of the run it is bought in', () => {
    g.pick('sapper');
    g.go('menu'); g.go('playing'); g.go('paused'); press('i');
    shop().grant(5);
    shop().setCursor(rowsFor('sapper').indexOf('pouch'));
    press('Enter');
    expect((g.config() as unknown as { resources: { bombs: { max: number } } }).resources.bombs.max).toBe(12);
  });

  it('goes round every hero and back', () => {
    const seen = CHARACTERS.map(() => { press('ArrowRight'); return shop().view().hero; });
    expect(new Set(seen)).toEqual(new Set(CHARACTERS));
    expect(seen.at(-1)).toBe('knight');
  });

  it('shows the hero being played again after the shop is closed', () => {
    press('ArrowRight');
    press('b');
    expect(g.state()).toBe('paused');
    expect(g.shopHero()).toBe('knight');
  });
});

describe('the reset', () => {
  it('asks once, then gives the feathers back less ten', () => {
    shop().grant(28);
    press('Enter'); press('Enter');
    expect(shop().wallet()).toBe(0);
    press('r');
    expect(shop().view().reset).toBe('armed');
    expect(shop().levels().hp, 'one press was enough').toBe(2);
    press('r');
    expect(shop().levels().hp).toBe(0);
    expect(shop().wallet()).toBe(18);
  });

  it('forgets the first press when the player does something else', () => {
    shop().grant(28);
    press('Enter'); press('Enter'); press('r');
    press('ArrowDown');
    expect(shop().view().reset).toBe('open');
  });

  it('never leaves the hero with more health than he can have', () => {
    shop().grant(28);
    press('Enter'); press('Enter');
    g.healHero();
    press('r'); press('r');
    expect(g.hp()).toBe(shop().maxHP());
  });
});

describe('what the merchant reacts to', () => {
  const moment = (): string | undefined => shop().view().moment?.kind;

  it('follows the hero, the purchase and the reset', () => {
    press('b');
    press('i');
    expect(moment()).toBe('arrived');
    press('ArrowDown');
    expect(moment()).toBeUndefined();
    press('ArrowRight');
    expect(moment()).toBe('arrived');
    press('ArrowUp');
    shop().grant(8);
    press('Enter');
    expect(moment()).toBe('bought');
    press('Enter');
    expect(moment()).toBe('refused');
    shop().grant(20);
    press('r');
    expect(moment(), 'he asks first').toBeUndefined();
    press('r');
    expect(moment()).toBe('reset');
  });
});

describe('a reset asks twice', () => {
  const talents = () => g.talents() as unknown as { grant: (id: string, level: number) => void; grantMastery: (n: number) => void };
  const stand = (): number => g.talentView().nodes.find((n) => n.id === 'lastStand')!.level;
  const keys = (): Record<string, boolean> => g.keys() as unknown as Record<string, boolean>;

  /** R held down for a second, the way a browser reports it, and then let go. */
  function holdR(): void {
    const downAs = {};
    for (let i = 0; i < 30; i++) {
      noteKeyDown(keys(), downAs, { code: 'KeyR', key: 'r', repeat: i > 0 });
      g.stepSim(1);
    }
    noteKeyUp(keys(), downAs, 'KeyR', 'r');
  }

  beforeEach(() => { talents().grantMastery(9); talents().grant('lastStand', 1); });
  afterEach(() => { talents().grant('lastStand', 0); talents().grantMastery(0); });

  it('however long R is held, in both shops', () => {
    shop().grant(100);
    press('Enter');
    holdR();
    expect(shop().view().reset).toBe('armed');
    expect(shop().levels().hp).toBe(1);
    holdR();
    expect(shop().levels().hp).toBe(0);
    press('Tab');
    holdR();
    expect(g.talentView().reset).toBe('armed');
    expect(stand()).toBe(1);
    holdR();
    expect(stand()).toBe(0);
  });

  it('and starts over when the talents are opened again', () => {
    press('Tab');
    press('r');
    expect(g.talentView().reset).toBe('armed');
    press('b');
    press('t');
    expect(g.talentView().reset).toBe('open');
    press('r');
    expect(stand()).toBe(1);
  });
});

describe('the keys between the two shops', () => {
  it('crosses with Tab, keeps the hero, and closes with Escape', () => {
    press('ArrowRight');
    const shown = g.shopHero();
    press('Tab');
    expect(g.state()).toBe('talents');
    expect(g.shopHero()).toBe(shown);
    press('Tab');
    expect(g.state()).toBe('inventory');
    press('Escape');
    expect(g.state()).toBe('paused');
  });
});

describe('a click in the stall', () => {
  const click = (on: Rect): void => g.clickShop(middle(on).x * CELL, middle(on).y * CELL);

  it('picks an item first, and buys it on the second click', () => {
    shop().grant(1000);
    click(slotRect(2));
    expect(shop().view().cursor).toBe(2);
    expect(shop().wallet(), 'the first click only picks').toBe(1000);
    click(slotRect(2));
    expect(shop().view().rows[2]!.level).toBe(1);
  });

  it('shows the hero on either side', () => {
    click(NEXT_HERO);
    expect(shop().view().hero).not.toBe('knight');
    click(PREV_HERO);
    expect(shop().view().hero).toBe('knight');
  });

  it('asks before the chest takes everything back', () => {
    shop().grant(100);
    press('Enter');
    click(CHEST);
    expect(shop().view().reset).toBe('armed');
    click(CHEST);
    expect(shop().levels().hp).toBe(0);
  });

  it('follows the two signs', () => {
    click(TALENTS_SIGN);
    expect(g.state()).toBe('talents');
    g.go('inventory');
    click(BACK_SIGN);
    expect(g.state()).toBe('paused');
  });

  it('does nothing beside everything', () => {
    const before = shop().view();
    g.clickShop(1758, 1102);
    expect(shop().view()).toEqual(before);
  });
});

describe('the save file', () => {
  it('keeps each hero apart across a visit', () => {
    shop().grant(8);
    press('Enter');
    shop().init();
    expect(shop().levels().hp).toBe(1);
    g.pick('archer');
    expect(shop().levels().hp).toBe(0);
  });

  it('pays old shared levels out once, however often the page opens', () => {
    disk.set(KEY, JSON.stringify({ feathers: 3, levels: { hp: 2, arrows: 3 } }));
    shop().init();
    expect(shop().wallet()).toBe(73);
    press('Enter');
    shop().init();
    expect(shop().wallet()).toBe(73 - 8);
    expect(shop().levels()).toEqual({ ...NO_UPGRADES, hp: 1 });
  });
});
