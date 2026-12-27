/**
 * How far one hit moves a boss.
 *
 * `bossKnockback` is "px the boss is shoved per hit": a shove that fades. Only
 * the orbit sets his position afresh on every step. Stunned, on a charge or in
 * a whirlwind he moves from where the last step left him, so a shove that was
 * added to his position again on each step summed to about 1100 px. One arrow
 * on the Crow King with his shield down threw him across the arena, because a
 * hit that lands also stuns him.
 *
 * Each case plays the same second twice, once with one arrow and once with
 * none, and reads the most that the arrow ever put between the two bosses.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { removeWindow } from './counting-audio';
import { ONE_SECOND, openBossFight, stepPast } from './arena-testkit';
import { mulberry32 } from '../sim/rng';
import { devHooks as g } from './game.js';

removeWindow();

type State = 'orbit' | 'stun' | 'charge' | 'whirlwind';
interface Boss {
  kind: string; x: number; y: number; hp: number; maxHp: number; bstate: string; stateTimer: number;
  chargeTarget: { x: number; y: number } | null; whirlwindTick: number; dazeTimer: number;
  shield?: boolean; shieldPhase?: string; shieldTimer?: number; knockX: number; knockY: number;
}
const boss = (): Boss => g.boss() as unknown as Boss;
const config = g.config() as unknown as {
  bossKnockback: number; bossDazeStunDuration: number; bossDazeSlow1Duration: number; bossDazeSlow2Duration: number;
};
const shove = (): number => config.bossKnockback;

/** Opens a fight with the boss of `stage` east of the hero, in `state`, and room to the east of him. */
function open(stage: number, state: State, shield: boolean): Boss {
  openBossFight('fast', stage, 200);
  const b = boss();
  const p = g.player() as { x: number; y: number };
  p.x = 400; b.x = p.x + 200; b.y = p.y;
  b.hp = b.maxHp = 1000;
  if (b.kind === 'crowking') {
    Object.assign(b, { shield, shieldPhase: shield ? 'shielded' : 'open', shieldTimer: 999 });
  }
  // Stunned in both plays, as a hit that lands leaves him, so that the arrow is all that differs.
  if (state === 'stun') b.dazeTimer = config.bossDazeStunDuration + config.bossDazeSlow1Duration + config.bossDazeSlow2Duration;
  // A charge away from the hero, too long to finish inside the second.
  if (state === 'charge') Object.assign(b, { bstate: 'charge', stateTimer: 0, chargeTarget: { x: b.x + 900, y: b.y } });
  if (state === 'whirlwind') Object.assign(b, { bstate: 'whirlwind', stateTimer: 5, whirlwindTick: 999 });
  return b;
}

/** One arrow on the boss from the west, so the shove is due east. */
function hit(b: Boss): void {
  (g.arrows() as unknown[]).push({
    x: b.x - 10, y: b.y, vx: 1, vy: 0, life: 1, angle: 0, type: 'normal', pierce: 0,
  });
}

/** Where the boss is on each step of one second, with or without the arrow. */
function oneSecond(stage: number, state: State, shield: boolean, withHit: boolean): { x: number; y: number }[] {
  vi.spyOn(Math, 'random').mockImplementation(mulberry32(11));
  const b = open(stage, state, shield);
  if (withHit) hit(b);
  const path = [];
  for (let i = 0; i < ONE_SECOND - 1; i++) {
    stepPast(1);
    g.healHero();
    path.push({ x: b.x, y: b.y });
  }
  if (withHit && !shield) expect(b.hp, 'the arrow never landed').toBeLessThan(1000);
  vi.restoreAllMocks();
  return path;
}

describe('one hit on a boss moves him by the shove and no more', () => {
  afterEach(() => { vi.restoreAllMocks(); g.setMode('brawl'); });

  it.each([
    ['the Crow King with his shield down, stunned', 1, 'stun', false],
    ['the Crow King behind his shield', 1, 'orbit', true],
    ['the Crow King behind his shield, on a charge', 1, 'charge', true],
    ['the dark archer', 2, 'orbit', false],
    ['the dark knight', 3, 'orbit', false],
    ['the dark knight on a charge', 3, 'charge', false],
    ['the dark knight in his whirlwind', 3, 'whirlwind', false],
  ] as const)('%s', (_who, stage, state, shield) => {
    const without = oneSecond(stage, state, shield, false);
    const withHit = oneSecond(stage, state, shield, true);
    const apart = withHit.map((at, i) => Math.hypot(at.x - (without[i]?.x ?? NaN), at.y - (without[i]?.y ?? NaN)));
    expect(Math.max(...apart)).toBeGreaterThan(shove() / 2);
    expect(Math.max(...apart)).toBeLessThanOrEqual(shove());
    // The shove fades: by the end of the second he is back where he would have been.
    expect(apart.at(-1)).toBeLessThan(shove() / 10);
  });

  it('the commander is drawn where he stands again once the shove has faded', () => {
    const b = open(5, 'orbit', false);
    expect(b.kind).toBe('commander');
    hit(b);
    stepPast(2 * ONE_SECOND);
    g.healHero();
    expect(b.hp, 'the arrow never landed').toBeLessThan(1000);
    // His drawing adds this offset to his position, so it has to come back to nothing.
    expect(Math.hypot(b.knockX, b.knockY)).toBe(0);
  });
});
