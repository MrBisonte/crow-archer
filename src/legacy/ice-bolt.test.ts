/**
 * What an ice skeleton's bolt does to the hero: he stands still for a while,
 * then walks at half speed for a while, and then it is over.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { ONE_SECOND, clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

const hero = (): { x: number; y: number } => g.player() as { x: number; y: number };
const keys = (): Record<string, boolean> => g.keys() as Record<string, boolean>;

/** A bolt with ice in it, already where the hero stands. */
function iceHits(): void {
  const { iceSkeletonFreezeSecs: freezeSecs } = g.config() as unknown as Record<string, number>;
  (g.hostileBolts() as unknown[]).push({
    x: hero().x, y: hero().y, vx: 0, vy: 0, life: 1, damage: 1, freezeSecs, blastRadius: 0, angle: 0,
  });
  stepPast(1);
}

/** How far he walks to the right in one step. */
function stride(): number {
  const { x } = hero();
  keys().ArrowRight = true;
  stepPast(1);
  keys().ArrowRight = false;
  return hero().x - x;
}

beforeEach(() => {
  g.setMode('brawl');
  g.pick('knight');
  g.go('menu');
  g.go('playing');
  clearArena();
  g.healHero();
  g.dropShield();
  hero().x = 200;
});

describe('an ice bolt', () => {
  it('holds him for 1.5 s, slows him by half for 1.5 s, and then lets him go', () => {
    const full = stride();
    iceHits();
    const strides = Array.from({ length: 4 * ONE_SECOND }, stride);
    const share = (of: number): number =>
      strides.filter((px) => Math.abs(px - full * of) < 0.01).length / ONE_SECOND;
    expect(share(0)).toBeCloseTo(1.5, 1);
    expect(share(0.5)).toBeCloseTo(1.5, 1);
    expect(strides.at(-1)).toBeCloseTo(full, 5);
    // Still, then slow, then free, and never back.
    expect([...strides].sort((a, b) => a - b)).toEqual(strides);
  });

  it('and venom together slow him no more than one of them', () => {
    const full = stride();
    iceHits();
    stepPast(2 * ONE_SECOND);
    g.envenom();
    expect(stride()).toBeCloseTo(full / 2, 5);
  });

  it('is gone with the key that frees him', () => {
    const full = stride();
    iceHits();
    stepPast(2 * ONE_SECOND);
    g.forceUnstick();
    expect(stride()).toBeCloseTo(full, 5);
  });

  it('is not carried into a new run', () => {
    const full = stride();
    iceHits();
    stepPast(2 * ONE_SECOND);
    g.go('menu');
    g.go('playing');
    clearArena();
    expect(stride()).toBeCloseTo(full, 5);
  });
});
