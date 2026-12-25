/**
 * How far from the knight a swing lands. The Fire Sword doubles his reach, and
 * it must add to what the spear hits rather than trade the near half away.
 */
import { describe, expect, it } from 'vitest';

import { aimAt, clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

const STEP = 5;

/** Whether one swing down +x kills a skeleton held `px` in front of him. */
function hits(px: number, fireSwordSecs: number): boolean {
  g.pick('knight');
  g.go('playing');
  clearArena();
  const p = g.player() as { x: number; y: number };
  p.x = 800; p.y = 500;
  (g.crows() as unknown[]).length = 0;
  const skeletons = g.skeletons() as { x: number; y: number; heldTimer: number }[];
  skeletons.length = 0;
  g.spawnSkeleton();
  Object.assign(skeletons[0]!, { x: p.x + px, y: p.y, heldTimer: 999 });
  (g.inv() as Record<string, number>).knightFireSwordTimer = fireSwordSecs;
  aimAt(p.x + 300, p.y);
  g.shoot();
  stepPast(25);
  return skeletons.length === 0;
}

/** Every distance a swing reaches, nearest first. */
const reach = (fireSwordSecs: number): number[] =>
  Array.from({ length: 41 }, (_, i) => i * STEP).filter((px) => hits(px, fireSwordSecs));

describe('the reach of the knight', () => {
  it('is 30 to 120 px with the spear', () => {
    const spear = reach(0);
    expect([spear[0], spear.at(-1)]).toEqual([30, 120]);
    expect(spear).toHaveLength((120 - 30) / STEP + 1);
  });

  it('starts as near with the Fire Sword, goes further, and has no gap', () => {
    const sword = reach(8);
    expect([sword[0], sword.at(-1)]).toEqual([30, 200]);
    expect(sword).toHaveLength((200 - 30) / STEP + 1);
  });
});
