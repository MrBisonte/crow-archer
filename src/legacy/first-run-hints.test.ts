/**
 * The key hints of a first run, through the save, the keys and the clock the
 * page uses. The order and the timing are the rule's own, in
 * src/sim/first-run-hints.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { HINT_SECS } from '../sim/first-run-hints';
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
  it.each(CHARACTERS)('follow the %s through walking, attacking and the special', (hero) => {
    newRun(hero);
    expect(g.keyHint()).toContain('MOVE');
    hold('ArrowRight');
    expect(g.keyHint()).toContain('ATTACK');
    g.shoot();
    g.stepSim(1);
    expect(g.keyHint()).toContain('RIGHT CLICK  ');
    g.special('button');
    expect(g.keyHint()).toBeNull();
  });

  it('go away by themselves, one after the other', () => {
    newRun();
    for (const word of ['MOVE', 'ATTACK', 'RIGHT CLICK']) {
      expect(g.keyHint()).toContain(word);
      const left = Math.ceil(HINT_SECS * 60) + 1;
      for (let i = 0; i < left; i++) { g.healHero(); g.crows().length = 0; g.stepSim(1); }
    }
    expect(g.keyHint()).toBeNull();
  });

  it('come back until the first crow is killed, and not after', () => {
    newRun();
    newRun();
    expect(g.keyHint()).toContain('MOVE');
    g.spawnCrow();
    g.kill(0);
    expect(saved.has(FEATHERS)).toBe(true);
    newRun();
    expect(g.keyHint()).toBeNull();
  });

  it('name the letters alone for a player who moved the arrows elsewhere', () => {
    const keys = (g.config() as { keys: Record<string, string> }).keys;
    newRun();
    expect(g.keyHint()).toContain('ARROWS OR WASD');
    keys.up = 'i';
    try { expect(g.keyHint()).toBe('WASD  MOVE'); } finally { keys.up = 'ArrowUp'; }
  });
});
