/**
 * What the single-player run hands the posed crows and bosses, and what it
 * draws of the fallen: a tell that a hit must not hide, a pinned crow that
 * cannot dive, and remains that belong to the map they fell on.
 */

import { describe, expect, it } from 'vitest';

import { devHooks as g } from './game.js';
import { ARCHER_DRAW_SECS, KNIGHT_WIND_SECS } from '../render/foes/boss-pose';

interface Boss {
  kind: string; bstate: string; x: number; y: number;
  volleyCD: number; stateTimer: number; hitFlash: number; dazeTimer: number;
  charge: number; chargeAngle: number;
}

/** Opens a fight with boss stage `n` on its own map, and hands the boss back unhurt and undazed. */
function fight(n: number, map: string): Boss {
  g.takeClock();
  g.pick('archer');
  g.go('playing');
  g.generateMap(map);
  g.spawnBossNow(n);
  g.go('boss_fight');
  const boss = g.boss() as Boss;
  boss.hitFlash = 0;
  boss.dazeTimer = 0;
  return boss;
}

/** A daze long enough to sit in its stun phase. */
const stunSecs = (): number => {
  const c = g.config() as { bossDazeSlow1Duration: number; bossDazeSlow2Duration: number };
  return c.bossDazeSlow1Duration + c.bossDazeSlow2Duration + 0.5;
};

describe('the dark archer', () => {
  /** In orbit, halfway through his draw before a volley. */
  const drawing = (): Boss => {
    const boss = fight(2, 'castle');
    expect(boss.kind).toBe('dark_archer');
    boss.bstate = 'orbit';
    boss.volleyCD = ARCHER_DRAW_SECS * 0.5;
    return boss;
  };

  it('keeps the draw on screen through a hit', () => {
    const boss = drawing();
    expect(g.bossPoseKey()).toBe('attack1');
    boss.hitFlash = 0.1;
    expect(g.bossPoseKey()).toBe('attack1');
  });

  it('still recoils from a hit when he is not drawing', () => {
    const boss = drawing();
    boss.volleyCD = ARCHER_DRAW_SECS + 1;
    boss.hitFlash = 0.1;
    expect(g.bossPoseKey()).toBe('hit');
  });

  it('does not hold a draw through a stun', () => {
    const boss = drawing();
    boss.dazeTimer = stunSecs();
    expect(g.bossPoseKey()).not.toMatch(/^attack/);
  });
});

describe('the dark knight', () => {
  /** At the end of his lead-in, raising the blade. */
  const raising = (): Boss => {
    const boss = fight(3, 'castle');
    expect(boss.kind).toBe('dark_knight');
    boss.bstate = 'orbit';
    const orbit = (g.config() as { darkKnightOrbitDuration: number }).darkKnightOrbitDuration;
    boss.stateTimer = orbit - KNIGHT_WIND_SECS / 2;
    return boss;
  };

  it('keeps the raise on screen through a hit', () => {
    const boss = raising();
    expect(g.bossPoseKey()).toMatch(/^attack/);
    boss.hitFlash = 0.1;
    expect(g.bossPoseKey()).toMatch(/^attack/);
  });

  it('does not hold a raise through a stun', () => {
    const boss = raising();
    boss.dazeTimer = stunSecs();
    expect(g.bossPoseKey()).not.toMatch(/^attack/);
  });
});

describe('a pinned crow', () => {
  interface Crow { x: number; y: number; state: string; frozenTimer?: number; heldTimer: number }

  /** An aggro crow 30 px from the hero, well inside its dive. */
  function diving(): Crow {
    g.takeClock();
    g.pick('archer');
    g.go('playing');
    g.generateMap('forest');
    g.spawnCrow();
    const c = (g.crows() as Crow[]).at(-1);
    if (c === undefined) throw new Error('spawnCrow put nothing on the field');
    const p = g.player() as { x: number; y: number };
    c.state = 'aggro'; c.x = p.x + 30; c.y = p.y; c.heldTimer = 0; c.frozenTimer = 0;
    return c;
  }

  it('dives when free', () => {
    expect(g.crowPoseKey(diving())).toMatch(/^attack/);
  });

  it('hovers when iced, rather than diving on the spot', () => {
    const c = diving();
    c.frozenTimer = 2;
    expect(g.crowPoseKey(c)).toMatch(/^idle/);
  });

  it('hovers when netted, rather than diving on the spot', () => {
    const c = diving();
    c.heldTimer = 2;
    expect(g.crowPoseKey(c)).toMatch(/^idle/);
  });
});
