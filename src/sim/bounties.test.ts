import { describe, expect, it } from 'vitest';

import { TILE_SIZE } from './arena-map';
import {
  BOUNTIES, LONG_SHOT_TILES, dealBounties, isMet, nextBounty, shotFeats,
  type Bounty, type Feat, type Tally,
} from './bounties';
import { mulberry32 } from './rng';

const tally = (over: Partial<Tally> = {}): Tally =>
  ({ multi: 0, spree: 0, feats: new Set<Feat>(), ...over });
const named = (...ids: string[]): Bounty[] =>
  ids.map((id) => BOUNTIES.find((b) => b.id === id) as Bounty);
const LONG = LONG_SHOT_TILES * TILE_SIZE;

describe('the feats of a killing shot', () => {
  const from = { x: 100, y: 100 };

  it('is long from exactly the stated distance, measured in a straight line', () => {
    expect(shotFeats({ firedFrom: from, bounces: 0 }, { x: 100 + LONG, y: 100 })).toEqual(['longShot']);
    expect(shotFeats({ firedFrom: from, bounces: 0 }, { x: 99 + LONG, y: 100 })).toEqual([]);
    expect(shotFeats({ firedFrom: from, bounces: 0 }, { x: 100 + LONG * 0.6, y: 100 + LONG * 0.8 }))
      .toEqual(['longShot']);
  });

  it('is a ricochet after one bounce, and can be both', () => {
    expect(shotFeats({ firedFrom: from, bounces: 1 }, from)).toEqual(['ricochet']);
    expect(shotFeats({ firedFrom: from, bounces: 2 }, { x: 100, y: 100 + LONG })).toEqual(['longShot', 'ricochet']);
  });
});

describe('dealing the bounties', () => {
  const ids = (deck: Bounty[]): string[] => deck.map((b) => b.id);

  it.each(['archer', 'ranger'] as const)('gives the %s every bounty', (hero) => {
    expect(ids(dealBounties(hero, mulberry32(1))).sort()).toEqual(ids([...BOUNTIES]).sort());
  });

  it.each(['wizard', 'knight', 'sapper'] as const)('gives the %s no shot he cannot make', (hero) => {
    const deck = dealBounties(hero, mulberry32(1));
    expect(ids(deck).sort()).toEqual(['double_kill', 'spree_3', 'spree_5', 'streak_10', 'triple_kill']);
  });

  it('puts every bounty first in some run', () => {
    const first = new Set(Array.from({ length: 200 }, (_, seed) => dealBounties('archer', mulberry32(seed))[0]?.id));
    expect([...first].sort()).toEqual(ids([...BOUNTIES]).sort());
  });
});

describe('the next bounty on offer', () => {
  it('follows the deck', () => {
    expect(nextBounty(named('spree_5', 'long_shot'), [], tally())?.id).toBe('spree_5');
  });

  it('passes over a goal the run has already met', () => {
    expect(nextBounty(named('spree_3', 'streak_10'), [], tally({ spree: 6 }))?.id).toBe('streak_10');
    expect(nextBounty(named('spree_3'), [], tally({ spree: 6 }))).toBeUndefined();
  });

  it('offers one hard shot at a time', () => {
    expect(nextBounty(named('ricochet', 'spree_3'), named('long_shot'), tally())?.id).toBe('spree_3');
    expect(nextBounty(named('ricochet'), named('spree_3'), tally())?.id).toBe('ricochet');
  });
});

describe('meeting a goal', () => {
  it.each([
    ['double_kill', { multi: 2 }, { multi: 1, spree: 9 }],
    ['spree_5', { spree: 5 }, { spree: 4, multi: 9 }],
    ['long_shot', { feats: new Set<Feat>(['longShot']) }, { feats: new Set<Feat>(['ricochet']) }],
  ])('%s', (id, enough, short) => {
    const goal = (named(id)[0] as Bounty).goal;
    expect(isMet(goal, tally(enough))).toBe(true);
    expect(isMet(goal, tally(short))).toBe(false);
  });
});
