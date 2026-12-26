/**
 * The first two minutes: a death to the crow king offers his fight again, the
 * end of a run says how close it came, and a new player opens on the kindest
 * rung.
 *
 * The runs here reach the fight the way a player does, by the tenth kill, and
 * come back through the key the screen prints. Setting the state by hand would
 * skip the entrance, which is where the retry's loadout is taken.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { press } from './arena-testkit';
import { CHAR_TREES, LAST_STAND, talentsOf } from '../sim/talents';
import { devHooks as g } from './game.js';

/** Steps until `done`, and fails by name when it never happens. */
function until(what: string, done: () => boolean, steps = 60 * 30): void {
  for (let i = 0; i < steps; i++) {
    if (done()) return;
    g.healHero();
    g.stepSim(1);
  }
  throw new Error('never reached: ' + what);
}

/** Kills crows until the boss is called, the only way a player calls him. */
function tenKills(): void {
  while (g.state() === 'playing') {
    if (g.crows().length === 0) g.spawnCrow();
    g.kill(0);
  }
}

/** A brawl run, up to the tenth kill. */
function toTheEntrance(): void {
  g.setMode('brawl');
  g.go('menu');
  g.go('playing');
  tenKills();
  expect(g.state()).toBe('boss_entrance');
}

function toTheFight(): void {
  toTheEntrance();
  until('the boss fight', () => g.state() === 'boss_fight');
}

/** The hero's pouch, as the counts it holds. */
const pouch = (): Record<string, number> => g.inv() as Record<string, number>;

/** Dies now, through whatever the hero is protected by. */
function die(): void {
  for (let i = 0; i < 600 && g.state() !== 'gameover'; i++) {
    g.hurt(999);
    if (g.state() !== 'gameover') g.stepSim(1);
  }
  expect(g.state()).toBe('gameover');
}

beforeEach(() => {
  g.selectChar('archer');
  g.setPace('fast');
  // Left over from a test that filled the ladders, it would catch these deaths.
  for (const layer of LAST_STAND) g.talents().grant(layer.id, 0);
});
afterEach(() => { g.setPace('fast'); g.setMode('brawl'); g.go('menu'); });

describe('retrying the crow king', () => {
  it('goes from the death screen to his entrance on one key', () => {
    toTheEntrance();
    const arrived = g.score();
    expect(arrived).toBe(g.killCount());
    until('the boss fight', () => g.state() === 'boss_fight');
    // Scored in the lost fight, so it is not carried into the next one.
    g.spawnCrow();
    g.kill(0);
    die();
    expect(g.bossRetryReady()).toBe(true);
    press('b');
    expect(g.state()).toBe('boss_entrance');
    expect(g.mapKind()).toBe('forest');
    expect(g.hp()).toBe(g.feathers().maxHP());
    expect(g.score()).toBe(arrived);
    until('the second fight', () => g.state() === 'boss_fight');
    expect(g.boss()?.kind).toBe('crowking');
    expect(g.boss()?.hp).toBe(g.boss()?.hpMax);
  });

  it('can be used again after a second death', () => {
    toTheFight();
    die();
    press('b');
    until('the second fight', () => g.state() === 'boss_fight');
    die();
    press('b');
    expect(g.state()).toBe('boss_entrance');
  });

  it('gives back what the hero carried in, not what he had left', () => {
    g.setMode('brawl');
    g.go('menu');
    g.go('playing');
    pouch().fireArrows = 4;
    pouch().arrows = 7;
    g.setUltimateSlot(g.ULTIMATE_SLOT.SECOND);
    g.setUltimateCD(21);
    tenKills();
    until('the boss fight', () => g.state() === 'boss_fight');
    pouch().fireArrows = 0;
    pouch().arrows = 0;
    g.setUltimateCD(60);
    die();
    press('b');
    expect(pouch().fireArrows).toBe(4);
    expect(pouch().arrows).toBe(7);
    expect(g.ultimate().cd).toBe(21);
    expect(g.ultimateSlot()).toBe(g.ULTIMATE_SLOT.SECOND);
    expect(g.ultimatePicked()).toBe(true);
  });

  it('gives back no more than he can hold after a reset in the lost fight', () => {
    const { resources } = g.config() as unknown as { resources: Record<string, { max: number }> };
    const shop = g.feathers() as unknown as { levels: () => Record<string, number> };
    Object.assign(shop.levels(), { arrows: 3, tools: 3 });
    toTheFight();
    expect(pouch().arrows).toBe(resources.arrows!.max);
    const [arrows, dynamites] = [pouch().arrows!, pouch().dynamites!];
    for (const key of ['Escape', 'i', 'r', 'r', 'b', 'Escape']) press(key);
    expect(g.state()).toBe('boss_fight');
    expect(resources.arrows!.max, 'the reset took nothing').toBeLessThan(arrows);
    die();
    press('b');
    expect(g.state()).toBe('boss_entrance');
    expect(pouch().arrows).toBe(resources.arrows!.max);
    expect(pouch().dynamites).toBe(resources.dynamites!.max);
    expect(pouch().dynamites).toBeLessThan(dynamites);
  });

  it('never fields more crows than the first attempt met', () => {
    g.setMode('brawl');
    g.go('menu');
    g.go('playing');
    while (g.crows().length > 1) g.crows().pop();
    tenKills();
    const met = g.crows().length;
    until('the boss fight', () => g.state() === 'boss_fight');
    die();
    press('b');
    expect(g.crows().length).toBeLessThanOrEqual(met);
  });

  it('still offers the ultimate pick when he fell before answering it', () => {
    g.setMode('brawl');
    g.go('menu');
    g.go('playing');
    g.setUltimateCD(0);
    tenKills();
    until('the boss fight', () => g.state() === 'boss_fight');
    die();
    press('b');
    expect(g.ultimatePicked()).toBe(false);
    // Above zero, because the pick is queued on the frame the timer crosses it.
    expect(g.ultimate().cd).toBeGreaterThan(0);
  });

  it('leads on into the castle when the ultimate was never chosen', () => {
    // Every ladder at its top, so no talent screen follows the pick and the
    // pick itself is what hands the run back.
    for (const t of talentsOf(CHAR_TREES.archer)) g.talents().grant(t.id, t.costs.length);
    g.setMode('brawl');
    g.go('menu');
    g.go('playing');
    g.setUltimateCD(0);
    tenKills();
    until('the boss fight', () => g.state() === 'boss_fight');
    die();
    press('b');
    until('the second fight', () => g.state() === 'boss_fight');
    until('the pick being queued', () => g.ultimatePicked() === 'offered');
    g.killBoss();
    until('the pick opening', () => g.state() === 'chooser');
    g.chooserPick(0);
    expect(g.state()).toBe('stage_intro');
    expect(g.dismissIntro()).toBe(true);
    expect(g.state()).toBe('playing');
  });

  it('is not offered for a death before he arrives', () => {
    g.setMode('brawl');
    g.go('menu');
    g.go('playing');
    die();
    expect(g.bossRetryReady()).toBe(false);
    press('b');
    expect(g.state()).toBe('gameover');
  });

  it('is not offered for a death past him', () => {
    toTheFight();
    g.spawnBossNow(2);
    die();
    expect(g.bossRetryReady()).toBe(false);
  });

  it('leaves R starting from the first crow', () => {
    toTheFight();
    die();
    press('r');
    expect(g.state()).toBe('playing');
    expect(g.killCount()).toBe(0);
    die();
    expect(g.bossRetryReady()).toBe(false);
  });
});

describe('the crow king opening shield', () => {
  it('drops after the rung\'s own opening', () => {
    g.setPace('fast');
    toTheFight();
    const opening = g.config().bossShieldInitialDuration;
    expect(opening).toBe(3);
    let steps = 0;
    until('the shield dropping', () => { steps++; return g.boss()?.shield === false; });
    expect(steps / 60).toBeGreaterThan(opening - 0.5);
    expect(steps / 60).toBeLessThan(opening + 0.5);
  });
});

describe('what the end of a run remembers', () => {
  it('holds the boss as he stood', () => {
    toTheFight();
    const boss = g.boss();
    if (!boss) throw new Error('no boss in a boss fight');
    boss.hp = 3;
    die();
    expect(g.lastStand()).toEqual({ kind: 'crowking', hp: 3, hpMax: boss.hpMax });
  });

  it('holds no boss for a death on the field, even after a boss death', () => {
    toTheFight();
    die();
    press('r');
    die();
    expect(g.lastStand()).toBeNull();
  });

  it('holds no boss for a death to the minotaur, who has no health to run out of', () => {
    g.setMode('brawl');
    g.go('menu');
    g.go('playing');
    g.spawnMinotaur();
    die();
    expect(g.lastStand()).toBeNull();
  });

  it('counts the feathers of this run and not of the last one', () => {
    toTheFight();
    expect(g.feathers().runEarned()).toBeGreaterThan(0);
    die();
    const before = g.feathers().wallet();
    press('r');
    expect(g.feathers().runEarned()).toBe(0);
    g.kill(0);
    expect(g.feathers().runEarned()).toBe(g.feathers().wallet() - before);
  });

  it('banks a best score, and says so only when it is beaten', () => {
    toTheFight();
    const high = g.bests().best('brawl') + 5;
    while (g.score() < high) { g.spawnCrow(); g.kill(0); }
    die();
    expect(g.bests().best('brawl')).toBe(high);
    expect(g.bests().isNew()).toBe(true);
    press('r');
    die();
    expect(g.bests().best('brawl')).toBe(high);
    expect(g.bests().isNew()).toBe(false);
  });
});

describe('the rung a page opens on', () => {
  it('is calm for a player with nothing saved', () => {
    expect(g.openingPace(null, null)).toBe('calm');
  });
  it('is the saved rung for a player who chose one', () => {
    expect(g.openingPace('nightmare', '{"feathers":3}')).toBe('nightmare');
    expect(g.openingPace('nightmare', null)).toBe('nightmare');
  });
  it('does not move a returning player who never touched the ladder', () => {
    expect(g.openingPace(null, '{"feathers":3}')).toBe('fast');
  });
  it('reads a damaged rung as none', () => {
    expect(g.openingPace('impossible', '{"feathers":3}')).toBe('fast');
    expect(g.openingPace('impossible', null)).toBe('calm');
  });
});
