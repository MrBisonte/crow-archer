/**
 * Bounties in a real run: a shot fired by the hero, a body it kills, and what
 * the hero is paid. The rules themselves are in `src/sim/bounties.test.ts`.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { LONG_SHOT_TILES } from '../sim/bounties';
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

  // His specials replace or miss with the swing that builds Bloodlust, so
  // either would break the streak it was earned for.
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
