/**
 * What the hero's side is worth against a siege boss.
 *
 * A full retinue used to fell every boss in seconds with the hero standing
 * still: its hits landed whole, scaled by the hero's own boss multiplier, and
 * a guard's swing went straight through the Crow King's shield. Every case
 * here lands exactly one hit, so what is read off the pool is that hit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audio, removeWindow } from './counting-audio';
import { mulberry32 } from '../sim/rng';
import { stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

removeWindow();

interface Boss { kind: string; x: number; y: number; hp: number; shield?: boolean; dazeTimer: number; knockX: number; knockY: number }
interface Body { x: number; y: number; swingCD: number; shotCD: number; guard: { kind: string } }

const boss = (): Boss => g.boss() as unknown as Boss;
const guards = (): Body[] => g.guards() as unknown as Body[];
const worth = (): number => (g.config() as unknown as { siegeAllyBossMult: number }).siegeAllyBossMult;

/** Opens the siege on `wave` with its boss alone on the field and every ally holding fire. */
function open(wave: number, hero = 'archer'): Boss {
  g.pick(hero);
  g.setMode('siege');
  g.go('playing');
  g.jumpToSiegeWave(wave);
  for (const field of [g.crows(), g.skeletons(), g.soldiers(), g.arrows()] as unknown[][]) field.length = 0;
  for (const body of guards()) { body.swingCD = 999; body.shotCD = 999; }
  for (const tower of g.towers() as unknown as { shotCD: number }[]) tower.shotCD = 999;
  g.healHero();
  return boss();
}

/** One arrow already on the boss, from the hero's side or from the hero. */
function arrowAt(b: Boss, extra: Record<string, unknown>): void {
  (g.arrows() as unknown[]).push({
    x: b.x, y: b.y, vx: 1, vy: 0, life: 1, angle: 0, type: 'normal', pierce: 0, ...extra,
  });
  stepPast(1);
}

/** One sword stroke from a guard stood on the boss. */
function swingAt(b: Boss): void {
  const body = guards().find((one) => one.guard.kind === 'foot_soldier' || one.guard.kind === 'knight');
  if (!body) throw new Error('this retinue has nobody who swings');
  body.guard.kind = 'foot_soldier';
  // The boss goes to the guard: one stood off its own ground walks home instead.
  b.x = body.x; b.y = body.y;
  body.swingCD = 0;
  stepPast(1);
  expect(body.swingCD, 'the guard never swung').toBeGreaterThan(0);
}

describe('an ally against a siege boss', () => {
  beforeEach(() => { g.setSiegeRng(mulberry32(7)); });
  afterEach(() => { g.setSiegeRng(null); g.setMode('brawl'); });

  it('is worth a fraction of the hero', () => {
    expect(worth()).toBeGreaterThan(0);
    expect(worth()).toBeLessThan(1);
  });

  it('lands an arrow or a bolt at its own damage times that fraction', () => {
    for (const damage of [1, 2]) {
      const b = open(8);
      const before = b.hp;
      arrowAt(b, { allied: true, damage });
      expect(before - b.hp, 'damage ' + damage).toBeCloseTo(damage * worth(), 6);
    }
  });

  it('hits the same whoever the hero is', () => {
    const lost = ['wizard', 'ranger'].map((hero) => {
      const b = open(8, hero);
      const before = b.hp;
      arrowAt(b, { allied: true, damage: 1 });
      return before - b.hp;
    });
    expect(lost[0]).toBeCloseTo(worth(), 6);
    expect(lost[1]).toBeCloseTo(worth(), 6);
  });

  it('lands a sword stroke at the same fraction', () => {
    const b = open(8);
    const before = b.hp;
    swingAt(b);
    expect(before - b.hp).toBeGreaterThan(0);
    expect(before - b.hp).toBeLessThanOrEqual(2 * worth() + 1e-6);
  });

  it('is stopped by the Crow King\'s shield, sword or arrow', () => {
    const b = open(7);
    expect(b.shield).toBe(true);
    const before = b.hp;
    swingAt(b);
    arrowAt(b, { allied: true, damage: 2 });
    expect(b.hp).toBe(before);
  });

  it('sounds his shield once per voice window, however many blades land in it', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1e9);
    try {
      const b = open(7);
      expect(b.shield).toBe(true);
      audio.started = 0;
      for (let blow = 0; blow < 3; blow++) swingAt(b);
      expect(audio.started, 'inside one window').toBe(1);
      clock.mockReturnValue(1e9 + 1000);
      swingAt(b);
      expect(audio.started, 'after the window').toBe(2);
    } finally { clock.mockRestore(); }
  });

  it('answers each of the hero\'s own blocked shots', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(2e9);
    try {
      const b = open(7);
      audio.started = 0;
      for (let shot = 0; shot < 3; shot++) arrowAt(b, {});
      expect(audio.started).toBe(3);
    } finally { clock.mockRestore(); }
  });

  it('is worth more against a boss the ranger has marked', () => {
    const b = open(8, 'ranger');
    g.setMomentum(1);
    g.mark();
    expect(g.rangerMark()).not.toBeNull();
    const before = b.hp;
    arrowAt(b, { allied: true, damage: 1 });
    const crit = (g.config() as { rangerMarkCritMult: number }).rangerMarkCritMult;
    expect(crit).toBeGreaterThan(1);
    expect(before - b.hp).toBeCloseTo(worth() * crit, 6);
  });

  it('is worth more against a boss held in the net under HOLDFAST', () => {
    const talents = g.talents() as { resetRun: () => void; sealCapstone: (id: string) => void };
    talents.resetRun();
    const b = open(8, 'ranger') as Boss & { netHold: number };
    try {
      talents.sealCapstone('holdfast');
      b.netHold = 1;
      const before = b.hp;
      arrowAt(b, { allied: true, damage: 1 });
      const held = (g.config() as { rangerHoldfastMult: number }).rangerHoldfastMult;
      expect(held).toBeGreaterThan(1);
      expect(before - b.hp).toBeCloseTo(worth() * held, 6);
    } finally { talents.resetRun(); }
  });

  it('neither dazes nor shoves him, which is the hero\'s to do', () => {
    const b = open(7);
    b.shield = false;
    arrowAt(b, { allied: true, damage: 1 });
    expect(b.dazeTimer).toBe(0);
    expect(Math.hypot(b.knockX, b.knockY)).toBe(0);
    arrowAt(b, {});
    expect(b.dazeTimer).toBeGreaterThan(0);
  });

  it('leaves the hero\'s own arrow worth a whole hit', () => {
    const b = open(8);
    const before = b.hp;
    arrowAt(b, {});
    expect(before - b.hp).toBeGreaterThanOrEqual(1);
  });
});
