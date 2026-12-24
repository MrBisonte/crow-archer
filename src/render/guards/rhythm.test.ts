/**
 * How a guard's attack timers become attack poses. Pure: a beat in, an
 * `Attack` out, then `selectPose` picks the frame the same way it does for a
 * hero.
 */

import { describe, expect, it } from 'vitest';

import { ALIVE, Motion, UNHURT, poseKey, selectPose, type Attack } from '../pose';
import { GUARD_KINDS } from '../../sim/guards';
import {
  CAST_STEP_SECS, GUARD_RHYTHM, STRIKE_SECS, WINDUP_SECS, guardAttack, struckBeat, struckSecs, telegraphBeat,
  QUIET, type AttackBeat, type AttackRhythm,
} from './rhythm';

/** The pose a standing guard is drawn in for one beat. */
function poseFor(rhythm: AttackRhythm, beat: AttackBeat): string {
  return poseKey(selectPose({
    life: ALIVE, hurt: UNHURT, attack: guardAttack(rhythm, beat),
    motion: Motion.STILL, walkPhase: 0, clock: 0,
  }));
}

const NONE: Attack = { stage: 'none' };

describe('guard attack rhythm', () => {
  it('names a rhythm for every kind and nothing else', () => {
    expect(new Set(Object.keys(GUARD_RHYTHM))).toEqual(new Set(GUARD_KINDS));
    expect(GUARD_RHYTHM).toEqual({ archer: 'draw', foot_soldier: 'swing', knight: 'swing', priest: 'cast' });
  });

  it('draws nothing when no blow is due', () => {
    for (const r of ['draw', 'swing', 'cast'] as const) expect(guardAttack(r, QUIET)).toEqual(NONE);
  });

  it('shows no wind-up while the blow is further off than the wind-up', () => {
    expect(guardAttack('draw', telegraphBeat(WINDUP_SECS.draw + 0.01))).toEqual(NONE);
    expect(guardAttack('swing', telegraphBeat(WINDUP_SECS.swing + 0.01))).toEqual(NONE);
  });

  it('draws a bow through three frames before the shot, and looses on it', () => {
    const w = WINDUP_SECS.draw;
    expect(poseFor('draw', telegraphBeat(w * 0.95))).toBe('attack0');
    expect(poseFor('draw', telegraphBeat(w * 0.5))).toBe('attack1');
    expect(poseFor('draw', telegraphBeat(w * 0.05))).toBe('attack2');
    expect(poseFor('draw', struckBeat(0))).toBe('attack3');
    expect(poseFor('draw', struckBeat(0.5))).toBe('idle0');
  });

  it('raises a blade in two frames, strikes on the blow, then follows through', () => {
    const w = WINDUP_SECS.swing;
    expect(poseFor('swing', telegraphBeat(w * 0.95))).toBe('attack0');
    expect(poseFor('swing', telegraphBeat(w * 0.05))).toBe('attack1');
    expect(poseFor('swing', struckBeat(0))).toBe('attack2');
    expect(poseFor('swing', struckBeat(STRIKE_SECS + 0.01))).toBe('attack3');
    expect(poseFor('swing', struckBeat(1))).toBe('idle0');
  });

  it('casts after the blessing lands, through all four frames in order', () => {
    // A heal is decided on the frame it lands, so the cast plays after it.
    expect(poseFor('cast', telegraphBeat(0.01))).toBe('idle0');
    const s = CAST_STEP_SECS;
    expect(poseFor('cast', struckBeat(s * 0.5))).toBe('attack0');
    expect(poseFor('cast', struckBeat(s * 1.5))).toBe('attack1');
    expect(poseFor('cast', struckBeat(s * 2.5))).toBe('attack2');
    expect(poseFor('cast', struckBeat(s * 3.5))).toBe('attack3');
    expect(poseFor('cast', struckBeat(s * 10))).toBe('idle0');
  });

  it('says how long a blow stays on screen, so a caller knows when to look for the next one', () => {
    for (const r of ['draw', 'swing', 'cast'] as const) {
      const last = struckSecs(r);
      expect(guardAttack(r, struckBeat(last - 0.01)), r).not.toEqual(NONE);
      expect(guardAttack(r, struckBeat(last + 0.01)), r).toEqual(NONE);
    }
  });

  it('treats a negative or unreal time as no attack rather than throwing', () => {
    expect(guardAttack('swing', struckBeat(-1))).toEqual(NONE);
    expect(guardAttack('draw', telegraphBeat(Number.NaN))).toEqual(NONE);
  });
});
