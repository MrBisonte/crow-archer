/**
 * How a boss's fight state becomes a pose, checked as data. The single-player
 * game reads these every frame; a state that maps to the wrong attack frame is
 * a boss that winds up after it has struck.
 */

import { describe, expect, it } from 'vitest';

import { Motion, selectPose, ALIVE, UNHURT, poseKey, type Attack } from '../pose';
import {
  advanceGait, darkArcherAttack, darkKnightAttack, minotaurAttack, spinFacing,
  ARCHER_DRAW_SECS, KNIGHT_WIND_SECS, CLEAVE_SECS, SLAM_SECS,
} from './boss-pose';

/** The attack frame a stage shows, or null for none. */
function frameOf(a: Attack): string | null {
  const p = selectPose({ life: ALIVE, hurt: UNHURT, attack: a, motion: Motion.STILL, walkPhase: 0, clock: 0 });
  return p.kind === 'attack' ? poseKey(p) : null;
}

const INTERVAL = 2.2;

describe('the dark archer draws before each volley', () => {
  it('stands at rest while the volley is far off', () => {
    expect(frameOf(darkArcherAttack('orbit', ARCHER_DRAW_SECS + 0.5, INTERVAL))).toBeNull();
  });

  it('nocks, draws and anchors through the last moments before the shot', () => {
    expect(frameOf(darkArcherAttack('orbit', ARCHER_DRAW_SECS * 0.9, INTERVAL))).toBe('attack0');
    expect(frameOf(darkArcherAttack('orbit', ARCHER_DRAW_SECS * 0.5, INTERVAL))).toBe('attack1');
    expect(frameOf(darkArcherAttack('orbit', ARCHER_DRAW_SECS * 0.1, INTERVAL))).toBe('attack2');
  });

  it('shows the release just after the shot, when the cooldown has reset', () => {
    expect(frameOf(darkArcherAttack('orbit', INTERVAL - 0.05, INTERVAL))).toBe('attack3');
  });

  it('never draws outside the orbit, where the volley does not count down', () => {
    expect(frameOf(darkArcherAttack('entering', 0.1, INTERVAL))).toBeNull();
  });
});

describe('the dark knight cleaves on a charge', () => {
  const ORBIT = 1.2;

  it('raises the blade over the end of the lead-in, not the start', () => {
    expect(frameOf(darkKnightAttack('orbit', 0.1, ORBIT, Infinity))).toBeNull();
    expect(frameOf(darkKnightAttack('orbit', ORBIT - KNIGHT_WIND_SECS * 0.9, ORBIT, Infinity))).toBe('attack0');
    expect(frameOf(darkKnightAttack('orbit', ORBIT - KNIGHT_WIND_SECS * 0.1, ORBIT, Infinity))).toBe('attack1');
  });

  it('holds the blade overhead for the whole charge', () => {
    expect(frameOf(darkKnightAttack('charge', 0, ORBIT, Infinity))).toBe('attack2');
  });

  it('brings it down as the charge ends, and only then', () => {
    expect(frameOf(darkKnightAttack('orbit', 0.05, ORBIT, 0.05))).toBe('attack3');
    expect(frameOf(darkKnightAttack('orbit', CLEAVE_SECS + 0.05, ORBIT, CLEAVE_SECS + 0.05))).toBeNull();
  });

  it('sweeps the blade through a whirlwind', () => {
    expect(frameOf(darkKnightAttack('whirlwind', 0.5, ORBIT, Infinity))).toBe('attack3');
  });

  it('spins in a whirlwind: the facing turns over on a beat', () => {
    const faces = new Set([0, 0.05, 0.1, 0.15, 0.2, 0.25].map(spinFacing));
    expect(faces).toEqual(new Set([1, -1]));
  });
});

describe('the minotaur charges and slams', () => {
  const WINDUP = 0.55;

  it('paws, then lowers the horns through the wind-up', () => {
    expect(frameOf(minotaurAttack('wind', 0, WINDUP))).toBe('attack0');
    expect(frameOf(minotaurAttack('wind', WINDUP * 0.9, WINDUP))).toBe('attack1');
  });

  it('runs the charge down with the horns', () => {
    expect(frameOf(minotaurAttack('charge', 0.3, WINDUP))).toBe('attack2');
  });

  it('slams the axe where the charge stops, then recovers standing', () => {
    expect(frameOf(minotaurAttack('recover', 0, WINDUP))).toBe('attack3');
    expect(frameOf(minotaurAttack('recover', SLAM_SECS + 0.05, WINDUP))).toBeNull();
  });

  it('prowls with no attack', () => {
    expect(frameOf(minotaurAttack('prowl', 1, WINDUP))).toBeNull();
  });
});

describe('a boss strides by ground covered', () => {
  it('starts still where it is first seen', () => {
    const g = advanceGait(null, 100, 50, 60);
    expect(g.motion).toBe(Motion.STILL);
    expect(g.phase).toBe(0);
  });

  it('advances a full stride per cycle of distance, whatever the frame rate', () => {
    let a = advanceGait(null, 0, 0, 60);
    for (let i = 1; i <= 60; i++) a = advanceGait(a, i, 0, 60);
    let b = advanceGait(null, 0, 0, 60);
    for (let i = 1; i <= 6; i++) b = advanceGait(b, i * 10, 0, 60);
    expect(a.phase).toBeCloseTo(Math.PI * 2, 6);
    expect(b.phase).toBeCloseTo(a.phase, 6);
    expect(a.motion).toBe(Motion.MOVING);
  });

  it('stands still on a frame it did not move', () => {
    const a = advanceGait(advanceGait(null, 0, 0, 60), 5, 0, 60);
    expect(advanceGait(a, 5, 0, 60).motion).toBe(Motion.STILL);
  });

  it('does not stride across a teleport', () => {
    // A respawn or a stage change moves the body hundreds of pixels in a frame.
    const a = advanceGait(advanceGait(null, 0, 0, 60), 400, 0, 60);
    expect(a.phase).toBe(0);
  });
});
