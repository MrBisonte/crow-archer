/**
 * LAST STAND in play: a killing hit leaves the hero at 1 health, once per
 * stage, and each layer adds to the seconds after it.
 *
 * The prices and the order of the layers are in sim/talents.test.ts. This
 * file holds what the layers do.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CHARACTERS, type CharacterKind } from '../net/protocol';
import { ONE_SECOND, clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

interface Talents {
  grant: (id: string, level: number) => void;
}
const talents = (): Talents => g.talents() as unknown as Talents;
const stand = () => g.heroStand() as { spent: boolean; safe: number; surge: number };
const inv = (): Record<string, number> => g.inv() as unknown as Record<string, number>;

const LAYERS = ['lastStand', 'standGuard', 'standSurge', 'standReady'];

/** Starts a run as `char`, holding these many levels of each layer in turn. */
function runWith(char: CharacterKind, ...levels: number[]): void {
  g.pick(char);
  LAYERS.forEach((id, i) => talents().grant(id, levels[i] ?? 0));
  g.go('menu');
  g.go('playing');
  clearArena();
  g.healHero();
}

/** A hit nobody survives. */
const kill = (): void => { g.hurt(999); };

beforeEach(() => { g.setPace('fast'); g.setMode('brawl'); });
afterEach(() => {
  for (const char of CHARACTERS) {
    g.pick(char);
    for (const id of LAYERS) talents().grant(id, 0);
  }
  g.pick('archer');
});

describe('the first layer', () => {
  it('changes nothing for a hero who has not bought it', () => {
    runWith('archer');
    kill();
    expect(g.state()).toBe('gameover');
  });

  it('leaves every hero at 1 health, once', () => {
    for (const char of CHARACTERS) {
      runWith(char, 1);
      g.dropShield();
      kill();
      expect(g.state(), char).toBe('playing');
      expect(g.hp(), char).toBe(1);
      stepPast(ONE_SECOND);
      g.dropShield();
      kill();
      expect(g.state(), `${char} was saved twice`).toBe('gameover');
    }
  });

  it('comes back with the next stage', () => {
    runWith('archer', 1);
    kill();
    expect(stand().spent).toBe(true);
    g.nextStage();
    expect(stand()).toEqual({ spent: false, safe: 0, surge: 0 });
  });

  it('catches a death by venom, and takes the venom with it', () => {
    runWith('archer', 1);
    g.hurt(g.hp() - 1);
    g.envenom();
    stepPast(3 * ONE_SECOND);
    expect(g.state()).toBe('playing');
    expect(g.hp()).toBe(1);
    expect(stand().spent).toBe(true);
    expect(g.poison().timer).toBe(0);
  });

  it('gives the same short pause after venom as after a hit', () => {
    runWith('archer', 1);
    g.hurt(g.hp() - 1);
    g.envenom();
    for (let i = 0; i < 4 * ONE_SECOND && !stand().spent; i++) stepPast(1);
    expect(stand().spent, 'the venom never killed').toBe(true);
    kill();
    expect(g.state(), 'a touch in the same moment ended the run').toBe('playing');
    stepPast(ONE_SECOND);
    kill();
    expect(g.state(), 'the pause never ended').toBe('gameover');
  });

  it('does not come back for a second try at the crow king', () => {
    for (const spentIn of ['the forest', 'the fight'] as const) {
      runWith('archer', 1);
      if (spentIn === 'the forest') kill();
      g.spawnBossNow(1);
      g.go('boss_entrance');
      stepPast(3 * ONE_SECOND);
      if (spentIn === 'the fight') { kill(); stepPast(ONE_SECOND); }
      kill();
      expect(g.state(), spentIn).toBe('gameover');
      expect(g.bossRetryReady()).toBe(true);
      g.retryBoss();
      expect(stand().spent, `spent in ${spentIn}`).toBe(true);
    }
  });

  it('is still there for a second try when it was never used', () => {
    runWith('archer', 0);
    g.spawnBossNow(1);
    g.go('boss_entrance');
    stepPast(3 * ONE_SECOND);
    kill();
    expect(g.bossRetryReady()).toBe(true);
    g.retryBoss();
    expect(stand().spent).toBe(false);
  });
});

describe('UNTOUCHED', () => {
  it('holds off every hit for 0.8 s a level, and not longer', () => {
    for (const level of [1, 2, 3]) {
      runWith('archer', 1, level);
      kill();
      expect(stand().safe).toBeCloseTo(0.8 * level, 6);
      stepPast(Math.floor(0.8 * level * ONE_SECOND) - 2);
      kill();
      expect(g.state(), `level ${level} ended early`).toBe('playing');
      stepPast(4);
      kill();
      expect(g.state(), `level ${level} never ended`).toBe('gameover');
    }
  });
});

describe('venom during UNTOUCHED', () => {
  it('bites only once the safe seconds are over', () => {
    runWith('archer', 1, 3);
    kill();
    g.envenom();
    stepPast(2 * ONE_SECOND);
    expect(g.state()).toBe('playing');
    stepPast(3 * ONE_SECOND);
    expect(g.state()).toBe('gameover');
  });
});

describe('SURGE', () => {
  it('is 10% faster a level, for 6 s', () => {
    runWith('archer', 1, 1, 3);
    const walk = g.heroSpeed();
    kill();
    expect(g.heroSpeed()).toBeCloseTo(walk * 1.3, 6);
    stepPast(6 * ONE_SECOND - 5);
    expect(g.heroSpeed()).toBeCloseTo(walk * 1.3, 6);
    stepPast(10);
    expect(g.heroSpeed()).toBe(walk);
  });

  it('hits a boss harder for the archer and the knight only', () => {
    for (const char of CHARACTERS) {
      runWith(char, 1, 1, 3);
      g.dropShield();
      const plain = bossLoss();
      kill();
      const share = char === 'archer' || char === 'knight' ? 1.3 : 1;
      expect(bossLoss() / plain, char).toBeCloseTo(share, 5);
    }
  });

  it('gives the wizard Focus and the sapper bombs back, as many as its level', () => {
    for (const [char, pool] of [['wizard', 'focus'], ['sapper', 'bombs']] as const) {
      runWith(char, 1, 1, 2);
      inv()[pool] = 0;
      kill();
      expect(inv()[pool], char).toBe(2);
    }
  });

  it('never fills a pool past its size', () => {
    runWith('wizard', 1, 1, 3);
    const full = inv().focus!;
    kill();
    expect(inv().focus).toBe(full);
  });

  it('reloads the crossbow faster for the ranger', () => {
    const reload = (surging: 'yes' | 'no'): number => {
      runWith('ranger', 1, 1, 3);
      if (surging === 'yes') kill();
      for (let i = 0; i < 200 && g.crossbow().reload === 0; i++) { g.shoot(); g.stepSim(1); }
      return g.crossbow().reloadFull;
    };
    expect(reload('no') / reload('yes')).toBeCloseTo(1.3, 2);
  });
});

describe('EVERYTHING BACK', () => {
  /** The special waits of each hero. The ultimate is asked apart. */
  const SPECIALS: Record<CharacterKind, readonly string[]> = {
    archer: ['power'], wizard: ['storm', 'blink'], knight: ['whirlwind', 'charge'],
    ranger: ['net'], sapper: ['barrage', 'sapperShot'],
  };

  it('makes the special and the ultimate ready at once', () => {
    for (const char of CHARACTERS) {
      runWith(char, 1, 3, 3, 1);
      g.dropShield();
      g.setWaits(9);
      g.setUltimateCD(40);
      kill();
      const waits = g.waits() as unknown as Record<string, number>;
      for (const id of SPECIALS[char]) expect(waits[id], `${char}.${id}`).toBe(0);
      stepPast(2);
      expect((g.waits() as unknown as Record<string, number>).ultimate, char).toBe(0);
    }
  });

  it('leaves them cooling for a hero without it', () => {
    runWith('wizard', 1, 3, 3);
    g.setWaits(9);
    g.setUltimateCD(40);
    kill();
    expect(g.waits()).toMatchObject({ storm: 9, blink: 9, ultimate: 40 });
  });
});

/** What one blast on top of a boss takes off it, whoever is playing. */
function bossLoss(): number {
  const was = g.state();
  g.spawnBossNow(2);
  const boss = g.boss() as { hp: number; x: number; y: number };
  Object.assign(boss, { hp: 1000, x: 900, y: 300 });
  g.go('boss_fight');
  g.blast(boss.x, boss.y);
  const loss = 1000 - boss.hp;
  g.go(was);
  return loss;
}
