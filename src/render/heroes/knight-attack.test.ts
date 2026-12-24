/**
 * Which attack pose the knight is in, from what either runtime knows: the
 * charge and the spear swing. Pure logic, so it is checked without a canvas.
 */

import { describe, expect, it } from 'vitest';

import { knightAttack, CHARGE_READY, holdingCharge, DASHING } from './knight-attack';
import { selectPose, poseKey, ALIVE, UNHURT, Motion, type Attack } from '../pose';

/** The pose a standing knight is drawn in for an attack. */
const poseFor = (attack: Attack): string => poseKey(selectPose({
  life: ALIVE, hurt: UNHURT, attack, motion: Motion.STILL, walkPhase: 0, clock: 0,
}));

describe('the knight attack pose', () => {
  it('winds up through the charge by how long it has been held', () => {
    expect(knightAttack(holdingCharge(0.5), 0)).toEqual({ stage: 'windup', frac: 0.5 });
    expect(poseFor(knightAttack(holdingCharge(0.1), 0))).toBe('attack0');
    expect(poseFor(knightAttack(holdingCharge(0.5), 0))).toBe('attack1');
    expect(poseFor(knightAttack(holdingCharge(1), 0))).toBe('attack2');
  });

  it('holds the lunge for the whole dash', () => {
    expect(knightAttack(DASHING, 0)).toEqual({ stage: 'release', secsAgo: 0 });
    expect(poseFor(knightAttack(DASHING, 0))).toBe('attack3');
  });

  it('coils, then strikes, through a spear thrust', () => {
    expect(poseFor(knightAttack(CHARGE_READY, 0.05))).toBe('attack0');
    expect(poseFor(knightAttack(CHARGE_READY, 0.15))).toBe('attack1');
    expect(poseFor(knightAttack(CHARGE_READY, 0.3))).toBe('attack3');
    expect(poseFor(knightAttack(CHARGE_READY, 0.5))).toBe('attack3');
  });

  it('never shows the full brace on a plain thrust: that frame is the charge', () => {
    for (let p = 0.01; p < 1; p += 0.01) {
      expect(poseFor(knightAttack(CHARGE_READY, p)), `swing ${p.toFixed(2)}`).not.toBe('attack2');
    }
  });

  it('recovers before the thrust ends, so the arm can return', () => {
    expect(poseFor(knightAttack(CHARGE_READY, 0.95))).not.toMatch(/^attack/);
  });

  it('stands easy with no swing and no charge', () => {
    expect(knightAttack(CHARGE_READY, 0)).toEqual({ stage: 'none' });
    expect(knightAttack(CHARGE_READY, 1)).toEqual({ stage: 'none' });
  });

  it('lets the charge win over a swing still finishing', () => {
    expect(knightAttack(holdingCharge(0.2), 0.5)).toEqual({ stage: 'windup', frac: 0.2 });
    expect(knightAttack(DASHING, 0.5)).toEqual({ stage: 'release', secsAgo: 0 });
  });
});
