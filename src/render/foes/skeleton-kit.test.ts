/**
 * The pure rules the skeleton and the rat share: how a contact attacker's
 * time in reach becomes a swing, and how long its remains stay down.
 */

import { describe, expect, it } from 'vitest';

import {
  REMAINS_FADE_SECS, REMAINS_SECS, SWING_SECS, blank, remainsAlpha, swingAttack, turnLeft,
} from './skeleton-kit';
import { MISSING, stamp } from '../paint-kit';
import { ALIVE, Motion, RELEASE_POSE_SECS, UNHURT, poseKey, selectPose } from '../pose';

/** The pose a foe that has been in reach for `secs` is drawn in. */
const poseAfter = (secs: number): string => poseKey(selectPose({
  life: ALIVE, hurt: UNHURT, attack: swingAttack(secs), motion: Motion.STILL, walkPhase: 0, clock: 0,
}));

describe('a contact swing', () => {
  it('is no attack at all out of reach', () => {
    expect(swingAttack(0)).toEqual({ stage: 'none' });
    expect(swingAttack(-1)).toEqual({ stage: 'none' });
  });

  it('winds up, then strikes for the release beat', () => {
    expect(swingAttack(0.01).stage).toBe('windup');
    expect(swingAttack(SWING_SECS - RELEASE_POSE_SECS / 2).stage).toBe('release');
  });

  it('plays every attack frame once per swing, in order', () => {
    // Sampled finely across one swing: the frames seen, in the order seen.
    const seen: string[] = [];
    for (let t = 0.001; t < SWING_SECS; t += 0.005) {
      const k = poseAfter(t);
      if (seen[seen.length - 1] !== k) seen.push(k);
    }
    expect(seen).toEqual(['attack0', 'attack1', 'attack2', 'attack3']);
  });

  it('repeats while the foe stays in reach', () => {
    expect(poseAfter(SWING_SECS + 0.01)).toBe(poseAfter(0.01));
  });
});

describe('remains', () => {
  it('stay solid, fade over the last stretch, then are gone', () => {
    expect(remainsAlpha(0)).toBe(1);
    expect(remainsAlpha(REMAINS_SECS - REMAINS_FADE_SECS)).toBe(1);
    const mid = remainsAlpha(REMAINS_SECS - REMAINS_FADE_SECS / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(remainsAlpha(REMAINS_SECS)).toBe(0);
    expect(remainsAlpha(REMAINS_SECS + 5)).toBe(0);
  });
});

describe('stamping letter rows', () => {
  it('paints a letter the palette lacks in the loud colour, rather than throwing', () => {
    const g = blank({ w: 3, h: 1 });
    stamp(g, ['a.z'], 0, 0, { a: '#112233' });
    expect(g[0]).toEqual(['#112233', null, MISSING]);
  });

  it('turns a drawing a quarter counter-clockwise', () => {
    expect(turnLeft(['ab', 'cd'])).toEqual(['bd', 'ac']);
  });
});
