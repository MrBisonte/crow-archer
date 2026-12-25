/**
 * Bounties in a real run: a shot fired by the hero, a body it kills, and what
 * the hero is paid. The rules themselves are in `src/sim/bounties.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LONG_SHOT_TILES } from '../sim/bounties';
import { mulberry32 } from '../sim/rng';
import { TILE, type TileId } from '../sim/tilemap';
import { ONE_SECOND, aimAt, clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

interface Crow { x: number; y: number; hp: number; heldTimer: number }

const TILE_PX = 32;
const ROW_Y = 10.5 * TILE_PX;
const inv = (): Record<string, number> => g.inv() as Record<string, number>;
const onOffer = (): string[] => g.bounties() as string[];

/** A hero at the west end of open ground with one crow parked `px` to the east. */
function stage(hero: string, px: number): Crow {
  g.pick(hero);
  g.go('playing');
  clearArena();
  const p = g.player() as { x: number; y: number };
  p.x = 3.5 * TILE_PX; p.y = ROW_Y;
  const crows = g.crows() as Crow[];
  crows.length = 0;
  g.spawnCrow();
  const crow = crows[0] as Crow;
  Object.assign(crow, { x: p.x + px, y: ROW_Y, hp: 1, heldTimer: 999 });
  aimAt(p.x + 400, p.y);
  return crow;
}

/** Fires one shot and runs until the crow is dead, or two seconds pass. */
function shootDown(crow: Crow): boolean {
  g.stepSim(1);
  g.shoot();
  for (let i = 0; i < 2 * ONE_SECOND; i++) {
    stepPast(1);
    g.healHero();
    if (!(g.crows() as Crow[]).includes(crow)) return true;
  }
  return false;
}

const FAR = (LONG_SHOT_TILES + 2) * TILE_PX;
const NEAR = (LONG_SHOT_TILES - 3) * TILE_PX;

describe('the shot bounties', () => {
  beforeEach(() => { g.setMode('brawl'); });

  it.each(['archer', 'ranger'])('pays the %s for a kill from far away', (hero) => {
    const crow = stage(hero, FAR);
    g.dealBounties(['long_shot']);
    const fire = inv().fireArrows as number;
    expect(shootDown(crow)).toBe(true);
    expect(onOffer()).toEqual([]);
    expect(inv().fireArrows).toBe(fire + 5);
  });

  it('pays nothing for the same kill from nearer', () => {
    const crow = stage('archer', NEAR);
    g.dealBounties(['long_shot']);
    expect(shootDown(crow)).toBe(true);
    expect(onOffer()).toEqual(['long_shot']);
  });

  it('pays for a kill off a wall, and not for a straight one with the same arrow', () => {
    // Aimed away from the crow at a rock, so only the bounce can reach it.
    const crow = stage('archer', 200);
    (g.tiles() as { set: (r: number, c: number, t: TileId) => void }).set(10, 1, TILE.ROCK);
    aimAt(0, ROW_Y);
    inv().ricochetArrows = 1;
    g.dealBounties(['ricochet']);
    expect(shootDown(crow)).toBe(true);
    expect(onOffer()).toEqual([]);

    const straight = stage('archer', 200);
    inv().ricochetArrows = 1;
    g.dealBounties(['ricochet']);
    expect(shootDown(straight)).toBe(true);
    expect(onOffer()).toEqual(['ricochet']);
  });

  it('pays nothing for a far shot that only wounds', () => {
    const crow = stage('archer', FAR);
    crow.hp = 2;
    g.dealBounties(['long_shot']);
    expect(shootDown(crow)).toBe(false);
    expect(crow.hp).toBe(1);
    expect(onOffer()).toEqual(['long_shot']);
  });

  it('forgets a far kill made before the bounty was on offer', () => {
    const crow = stage('archer', FAR);
    g.dealBounties(['spree_3', 'spree_5', 'long_shot']);
    expect(onOffer()).toEqual(['spree_3', 'spree_5']);
    expect(shootDown(crow)).toBe(true);
    for (let i = 0; i < 2; i++) { g.spawnCrow(); g.kill(0); }
    stepPast(1);
    expect(onOffer()).toEqual(['spree_5', 'long_shot']);
  });

  it('pays nothing for a shot the hero did not fire', () => {
    const crow = stage('archer', FAR);
    g.dealBounties(['long_shot']);
    g.stepSim(1);
    g.shoot();
    stepPast(1);
    // What a guard's arrow and a satchel's shrapnel have in common.
    const flying = g.arrows() as { firedFrom?: unknown }[];
    expect(flying.length).toBe(1);
    for (const a of flying) delete a.firedFrom;
    for (let i = 0; i < 2 * ONE_SECOND && (g.crows() as Crow[]).includes(crow); i++) stepPast(1);
    expect((g.crows() as Crow[]).includes(crow)).toBe(false);
    expect(onOffer()).toEqual(['long_shot']);
  });
});

describe('what a bounty pays each hero', () => {
  // Triple Threat pays fire. It used to pay every hero in fire arrows, which
  // three of the five cannot fire.
  it.each([
    ['archer', 'fireArrows'], ['ranger', 'fireArrows'], ['wizard', 'fireBolts'],
    ['sapper', 'fireBombs'],
  ])('pays the %s in %s', (hero, pool) => {
    stage(hero, FAR);
    g.dealBounties(['triple_kill']);
    const before = inv()[pool] as number;
    const crows = g.crows() as Crow[];
    while (crows.length < 3) g.spawnCrow();
    for (let i = 0; i < 3; i++) g.kill(0);
    stepPast(1);
    expect(onOffer()).toEqual([]);
    expect(inv()[pool]).toBeGreaterThan(before);
  });

  // A javelin replaces the swing that builds Bloodlust, so it would break the
  // streak it was earned for.
  it.each(['double_kill', 'triple_kill', 'spree_3'])('pays the knight a shield for %s', (id) => {
    stage('knight', FAR);
    g.dealBounties([id]);
    const crows = g.crows() as Crow[];
    while (crows.length < 3) g.spawnCrow();
    for (let i = 0; i < 3; i++) g.kill(0);
    expect(g.shielded()).toBe(false);
    stepPast(1);
    expect(onOffer()).toEqual([]);
    expect(g.shielded()).toBe(true);
    expect(inv().knightJavelins).toBe(0);
    expect(inv().knightFireSwordTimer).toBe(0);
  });
});

describe('what the deal and the payout leave out', () => {
  /** Every bounty seen on offer over many fresh runs, and with it the deal. */
  function offeredTo(hero: string): Set<string> {
    const seen = new Set<string>();
    g.pick(hero);
    for (let run = 0; run < 60; run++) {
      g.go('playing');
      for (const id of onOffer()) seen.add(id);
    }
    return seen;
  }

  it('offers the shot bounties to the archer and never to the knight', () => {
    // Seeded, so the 60 runs are the same 60 every time.
    const random = vi.spyOn(Math, 'random').mockImplementation(mulberry32(7));
    try {
      expect([...offeredTo('archer')]).toEqual(expect.arrayContaining(['long_shot', 'ricochet']));
      const knight = offeredTo('knight');
      expect(knight.size).toBeGreaterThan(2);
      expect(knight).not.toContain('long_shot');
      expect(knight).not.toContain('ricochet');
    } finally { random.mockRestore(); }
  });

  /** Pays On A Roll, which is worth plain arrows, and answers what changed. */
  function paidForRoll(hero: string): { arrows: number; pools: string[] } {
    stage(hero, FAR);
    g.dealBounties(['spree_3']);
    inv().arrows = 1;
    const before = { ...inv() };
    const crows = g.crows() as Crow[];
    while (crows.length < 3) g.spawnCrow();
    for (let i = 0; i < 3; i++) g.kill(0);
    stepPast(1);
    expect(onOffer()).toEqual([]);
    const pools = Object.keys(before).filter((k) => (inv()[k] as number) > (before[k] as number));
    return { arrows: inv().arrows as number, pools };
  }

  it.each(['archer', 'ranger'])('pays the %s plain arrows', (hero) => {
    expect(paidForRoll(hero).arrows).toBe(1 + 5);
  });

  it.each([['wizard', 'fireBolts'], ['sapper', 'fireBombs']])(
    'pays the %s, who has no quiver, in %s instead', (hero, pool) => {
      const paid = paidForRoll(hero);
      expect(paid.pools).toContain(pool);
      expect(paid.arrows).toBe(1);
    });

  it.each([['double_kill', 'iceBombs'], ['triple_kill', 'fireBombs']])(
    'pays the sapper for %s in %s, and in no arrows', (id, pool) => {
      stage('sapper', FAR);
      g.dealBounties([id]);
      const before = { ...inv() };
      const crows = g.crows() as Crow[];
      while (crows.length < 3) g.spawnCrow();
      for (let i = 0; i < 3; i++) g.kill(0);
      stepPast(1);
      expect(inv()[pool]).toBe((before[pool] as number) + 3);
      expect(inv().ricochetArrows).toBe(before.ricochetArrows);
      expect(inv().fireArrows).toBe(before.fireArrows);
    });
});
