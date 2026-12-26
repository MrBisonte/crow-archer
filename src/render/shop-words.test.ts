/** What the merchant says: the right line for the moment, and every line fits the bubble. */
import { describe, expect, it } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import type { ShopRowId, ShopView } from '../ui/shop-view';
import { LINE_LETTERS, MOST_LINES, WORD_SECS, itemLine, speech, wrapWords } from './shop-words';
import { stallView } from './shop-testkit';

const lines = (view: ShopView, now = 0): string[] => wrapWords(speech(view, now), LINE_LETTERS);
const fits = (said: string[]): void => {
  expect(said.length, said.join('/')).toBeLessThanOrEqual(MOST_LINES);
  for (const line of said) expect(line.length, line).toBeLessThanOrEqual(LINE_LETTERS);
};

describe('the merchant', () => {
  it('has a different line for each thing on a hero\'s shelf, and each fits the bubble', () => {
    for (const hero of CHARACTERS) {
      const said = Array.from({ length: 8 }, (_, cursor) => lines(stallView(hero, { cursor })));
      said.forEach(fits);
      expect(new Set(said.map(String)).size, hero).toBe(8);
    }
  });

  it('greets each hero, until something is picked', () => {
    const said = CHARACTERS.map((hero) => lines(stallView(hero, { moment: { kind: 'arrived', at: 0 } }), 500));
    said.forEach(fits);
    expect(new Set(said.map(String)).size).toBe(CHARACTERS.length);
    expect(speech(stallView('knight', { moment: null }), 0)).toBe(itemLine('hp', 'knight'));
  });

  it('says what stops the player: how many feathers are missing, or that there is no more', () => {
    const poor = stallView('knight', { feathers: 3 });
    expect(speech(poor, 0)).toContain('5 more');
    fits(lines(stallView('knight', { feathers: 0, spent: { hp: 2 } })));
    const full = stallView('knight', { spent: { hp: 3 } });
    expect(speech(full, 0)).toMatch(/all I can sell/);
    fits(lines(full));
  });

  it('thanks for a buy, then goes back to the item', () => {
    const view = stallView('wizard', { moment: { kind: 'bought', at: 10 } });
    expect(speech(view, 10.1)).toMatch(/yours/);
    fits(lines(view, 10.1));
    expect(speech(view, 10.1 + WORD_SECS)).toBe(itemLine('hp', 'wizard'));
  });

  it('asks before a reset, with the feathers that come back, over anything else', () => {
    const view = stallView('knight', { reset: 'armed', resetReturns: 424, moment: { kind: 'bought', at: 0 } });
    expect(speech(view, 0)).toBe('424 feathers back. I keep 10. Sure?');
    fits(lines(view));
    const poorer = stallView('knight', { reset: 'armed', resetReturns: -5 });
    expect(speech(poorer, 0)).toContain('costs you 5 more');
    fits(lines(poorer));
  });

  it('gives the reason for a reset she refuses, then goes back to the item', () => {
    const moment = { kind: 'refused', at: 10 } as const;
    const nothing = stallView('archer', { reset: 'nothingToReset', moment }), poor = stallView('archer', { reset: 'tooPoor', moment });
    expect(speech(nothing, 10.1)).toMatch(/bought nothing/);
    expect(speech(poor, 10.1)).toContain('10 feathers');
    for (const view of [nothing, poor]) {
      fits(lines(view, 10.1));
      expect(speech(view, 10.1 + WORD_SECS)).toBe(itemLine('hp', 'archer'));
    }
  });

  it('gives the reason of the item when it is the item she refuses', () => {
    const view = stallView('knight', { feathers: 3, reset: 'nothingToReset', moment: { kind: 'refused', at: 10 } });
    expect(speech(view, 10.1)).toContain('5 more');
  });

  it('speaks of the thing the hero sees', () => {
    const differs = (id: ShopRowId, a: 'archer' | 'wizard', b: 'ranger' | 'sapper'): void => expect(itemLine(id, a)).not.toBe(itemLine(id, b));
    differs('tools', 'archer', 'ranger');
    differs('pfRange', 'wizard', 'sapper');
  });
});

describe('wrapping', () => {
  it('keeps every word in order', () => {
    const text = 'a longer stick wins the argument';
    expect(wrapWords(text, 12).join(' ')).toBe(text);
    expect(wrapWords('incontestable yes', 5)).toEqual(['incontestable', 'yes']);
  });
});
