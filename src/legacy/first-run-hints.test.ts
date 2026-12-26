/**
 * The key hints of a first run, through the save, the keys and the clock the
 * page uses. The order and the timing are the rule's own, in
 * src/sim/first-run-hints.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { HINT_SECS, type Lesson } from '../sim/first-run-hints';
import { devHooks as g } from './game.js';

/** A browser's store, empty: what a page opens on for a player who is new. */
let saved: Map<string, string>;
const FEATHERS = 'crow_archer_v1';

function newRun(hero = 'archer'): void {
  g.pick(hero);
  g.go('menu');
  g.go('playing');
}

/** Holds a key for one step, down the path updatePlayer reads. */
function hold(key: string): void {
  const keys = g.keys() as Record<string, boolean>;
  keys[key] = true;
  g.stepSim(1);
  keys[key] = false;
}

/**
 * The step after this one, waited for with nobody in the field to end the run.
 * On the change and not on a count of frames: a blast holds the clock still.
 */
function next(within: number): string | null {
  const now = g.hints().step();
  for (let i = 0; i < within * 60 && g.hints().step() === now; i++) { g.healHero(); g.crows().length = 0; g.stepSim(1); }
  expect(g.hints().step()).not.toBe(now);
  return g.hints().step();
}

beforeEach(() => {
  saved = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => { saved.set(k, v); },
  });
  g.setMode('brawl');
});
afterEach(() => { vi.unstubAllGlobals(); g.pick('archer'); g.go('menu'); });

describe('the key hints of a first run', () => {
  it('dim the direction walked, by an arrow or by its letter', () => {
    newRun();
    hold('ArrowRight');
    hold('w');
    const ways: Lesson[] = ['up', 'left', 'down', 'right'];
    expect(ways.filter((l) => g.hints().used(l))).toEqual(['up', 'right']);
  });

  it.each(CHARACTERS)('follow the %s through walking, the mouse and the third ability', (hero) => {
    newRun(hero);
    for (const key of ['w', 'a', 's', 'd']) hold(key);
    expect(next(1)).toBe('mouse');
    g.shoot();
    g.stepSim(1);
    expect([g.hints().used('attack'), g.hints().used('special')]).toEqual([true, false]);
    g.special('button');
    expect(next(1)).toBe('third');
    if (hero === 'ranger') {
      g.shift();
      expect(g.hints().used('third'), 'Shift is refused until his meter is full').toBe(false);
      g.pressNet();
    } else {
      g.shift();
    }
    expect(g.hints().used('third')).toBe(true);
    expect(next(1)).toBeNull();
  });

  it('go away by themselves, one after the other', () => {
    newRun();
    expect(g.hints().step()).toBe('walk');
    expect([next(HINT_SECS + 1), next(HINT_SECS + 1), next(HINT_SECS + 1)]).toEqual(['mouse', 'third', null]);
  });

  it('come back until the first crow is killed, and not after', () => {
    newRun();
    newRun();
    expect(g.hints().step()).toBe('walk');
    g.spawnCrow();
    g.kill(0);
    expect(saved.has(FEATHERS)).toBe(true);
    newRun();
    expect(g.hints().step()).toBeNull();
  });
});
