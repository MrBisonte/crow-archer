/**
 * The pose a body is drawn in, picked from what a runtime knows about it.
 *
 * Every hero's art is built per pose, and two runtimes pick the pose: the
 * single-player game and a match. Both hand `selectPose` the same five facts,
 * so the two cannot disagree about whether a body is walking, drawing a shot,
 * reeling from a hit or falling.
 */

import { describe, expect, it } from 'vitest';

import {
  ALL_POSES, ATTACK_FRAMES, DEATH_FRAMES, DEATH_FRAME_SECS, HIT_POSE_SECS, IDLE_FRAMES, IDLE_FRAME_SECS,
  Motion, RELEASE_POSE_SECS, WALK_FRAMES, poseKey, selectPose, type PoseInput,
} from './pose';

const TAU = Math.PI * 2;

/** A body standing still at the start of the clock, untouched and alive. */
const at = (over: Partial<PoseInput> = {}): PoseInput => ({
  life: { kind: 'alive' },
  hurt: { kind: 'unhurt' },
  attack: { stage: 'none' },
  motion: Motion.STILL,
  walkPhase: 0,
  clock: 0,
  ...over,
});

describe('selectPose', () => {
  it('stands idle when nothing is happening', () => {
    expect(selectPose(at())).toEqual({ kind: 'idle', frame: 0 });
  });

  it('breathes through every idle frame on the clock, then loops', () => {
    const frames = Array.from({ length: IDLE_FRAMES + 1 }, (_, i) =>
      selectPose(at({ clock: i * IDLE_FRAME_SECS + 0.01 })));
    expect(frames).toEqual([0, 1, 2, 3, 0].map((frame) => ({ kind: 'idle', frame })));
  });

  it('walks through all six frames over one stride cycle, in order', () => {
    const frames = Array.from({ length: WALK_FRAMES }, (_, i) =>
      selectPose(at({ motion: Motion.MOVING, walkPhase: ((i + 0.5) / WALK_FRAMES) * TAU })));
    expect(frames).toEqual([0, 1, 2, 3, 4, 5].map((frame) => ({ kind: 'walk', frame })));
  });

  it('wraps a walk phase past one cycle, and a negative one', () => {
    const one = selectPose(at({ motion: Motion.MOVING, walkPhase: 0.1 }));
    expect(selectPose(at({ motion: Motion.MOVING, walkPhase: 0.1 + 3 * TAU }))).toEqual(one);
    expect(selectPose(at({ motion: Motion.MOVING, walkPhase: 0.1 - TAU }))).toEqual(one);
  });

  it('ignores the walk phase while the body is still', () => {
    expect(selectPose(at({ walkPhase: 2.5 })).kind).toBe('idle');
  });

  it('draws through three frames of a wind-up as it fills', () => {
    const f = (frac: number) => selectPose(at({ attack: { stage: 'windup', frac } }));
    expect(f(0)).toEqual({ kind: 'attack', frame: 0 });
    expect(f(0.5)).toEqual({ kind: 'attack', frame: 1 });
    expect(f(1)).toEqual({ kind: 'attack', frame: 2 });
  });

  it('holds the release as its own frame, then lets go of the attack', () => {
    const f = (secsAgo: number) => selectPose(at({ attack: { stage: 'release', secsAgo } }));
    expect(f(0)).toEqual({ kind: 'attack', frame: ATTACK_FRAMES - 1 });
    expect(f(RELEASE_POSE_SECS - 0.01)).toEqual({ kind: 'attack', frame: ATTACK_FRAMES - 1 });
    expect(f(RELEASE_POSE_SECS + 0.01)).toEqual({ kind: 'idle', frame: 0 });
  });

  it('plants the feet for an attack even while moving', () => {
    const p = selectPose(at({ motion: Motion.MOVING, walkPhase: 1, attack: { stage: 'windup', frac: 0.5 } }));
    expect(p.kind).toBe('attack');
  });

  it('recoils from a fresh hit over an attack, and only while it is fresh', () => {
    const struck = (secsAgo: number) => selectPose(at({
      attack: { stage: 'windup', frac: 0.5 }, hurt: { kind: 'struck', secsAgo },
    }));
    expect(struck(0)).toEqual({ kind: 'hit' });
    expect(struck(HIT_POSE_SECS + 0.01).kind).toBe('attack');
  });

  it('falls through the death frames and stays on the last one', () => {
    const down = (secsDown: number) => selectPose(at({
      life: { kind: 'down', secsDown }, hurt: { kind: 'struck', secsAgo: 0 }, motion: Motion.MOVING,
    }));
    const frames = Array.from({ length: DEATH_FRAMES }, (_, i) => down(i * DEATH_FRAME_SECS + 0.01));
    expect(frames).toEqual([0, 1, 2, 3].map((frame) => ({ kind: 'death', frame })));
    expect(down(60)).toEqual({ kind: 'death', frame: DEATH_FRAMES - 1 });
  });

  it('treats a down body seen for the first time as long down', () => {
    expect(selectPose(at({ life: { kind: 'down', secsDown: Infinity } })))
      .toEqual({ kind: 'death', frame: DEATH_FRAMES - 1 });
  });
});

describe('the pose set', () => {
  it('names every pose once, under a key no other pose shares', () => {
    // Exact key set rather than a count: a count catches a deletion and misses
    // an addition, and a key that two poses share is one cached canvas for two
    // drawings.
    const expected = new Set([
      ...Array.from({ length: WALK_FRAMES }, (_, i) => `walk${i}`),
      ...Array.from({ length: IDLE_FRAMES }, (_, i) => `idle${i}`),
      ...Array.from({ length: ATTACK_FRAMES }, (_, i) => `attack${i}`),
      'hit',
      ...Array.from({ length: DEATH_FRAMES }, (_, i) => `death${i}`),
    ]);
    const keys = ALL_POSES.map(poseKey);
    expect(new Set(keys)).toEqual(expected);
    expect(keys).toHaveLength(expected.size);
  });

  it('only ever selects a pose that is in the set', () => {
    const known = new Set(ALL_POSES.map(poseKey));
    for (let i = 0; i < 400; i++) {
      const p = selectPose(at({
        motion: i % 3 === 0 ? Motion.STILL : Motion.MOVING,
        walkPhase: i * 0.37,
        clock: i * 0.11,
        attack: i % 5 === 0 ? { stage: 'windup', frac: (i % 7) / 6 } : { stage: 'none' },
      }));
      expect(known.has(poseKey(p))).toBe(true);
    }
  });
});
