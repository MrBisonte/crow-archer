/**
 * The pose a garrison body is drawn in, picked from the numbers the sim keeps.
 *
 * Soldiers and the commander have no attack state of their own: a charge is a
 * countdown, a shot is a cooldown, a blow is standing in contact. These tests
 * pin how each of those reads as a pose, so a retuned figure moves the frames
 * with it rather than leaving the art on a timer nobody is watching.
 */

import { describe, expect, it } from 'vitest';

import {
  BLOW_CYCLE_SECS, DRAW_SECS, Engagement, GATHER_SECS, RECOVER_SECS, SHOUT_SECS, commanderPose, fallenPose,
  soldierPose, type CommanderState, type SoldierState, type SoldierTiming,
} from './garrison-pose';
import { DEATH_FRAME_SECS, Motion, RELEASE_POSE_SECS } from './pose';

const TIMING: SoldierTiming = { chargeSecs: 0.55, shotInterval: 2.4 };

const soldier = (over: Partial<SoldierState> = {}): SoldierState => ({
  kind: 'spearman', hitAgo: null, charge: 0, sinceCharge: null, shotCD: 1,
  engagement: Engagement.APART, motion: Motion.STILL, walkPhase: 0, clock: 0, ...over,
});

const commander = (over: Partial<CommanderState> = {}): CommanderState => ({
  hitAgo: null, charge: 0, reinSecs: 0, chargeCD: 3, downSecs: null,
  motion: Motion.MOVING, wingPhase: 0, clock: 0, ...over,
});

describe('soldierPose', () => {
  it('marches when it moves and stands at attention when it does not', () => {
    expect(soldierPose(soldier({ motion: Motion.MOVING, walkPhase: 0.1 }), TIMING).kind).toBe('walk');
    expect(soldierPose(soldier(), TIMING)).toEqual({ kind: 'idle', frame: 0 });
  });

  it('reels from a fresh blow before anything else it is doing', () => {
    const charging = soldier({ charge: 0.3, hitAgo: 0.05 });
    expect(soldierPose(charging, TIMING)).toEqual({ kind: 'hit' });
  });

  it('gathers for the first moments of a charge, then runs on two alternating strides', () => {
    const at = (left: number, walkPhase: number) =>
      soldierPose(soldier({ charge: left, sinceCharge: TIMING.chargeSecs - left, walkPhase }), TIMING);
    expect(at(TIMING.chargeSecs - GATHER_SECS / 2, 0)).toEqual({ kind: 'attack', frame: 0 });
    expect(at(0.3, 1)).toEqual({ kind: 'attack', frame: 1 });
    expect(at(0.3, 4)).toEqual({ kind: 'attack', frame: 2 });
  });

  it('recovers just after a charge ends, then lets go of the attack', () => {
    const after = (since: number) => soldierPose(soldier({ sinceCharge: since }), TIMING);
    expect(after(TIMING.chargeSecs + RECOVER_SECS / 2)).toEqual({ kind: 'attack', frame: 3 });
    expect(after(TIMING.chargeSecs + RECOVER_SECS + 0.01)).toEqual({ kind: 'idle', frame: 0 });
  });

  it('recovers when rock cut the charge short', () => {
    // The sim zeroes the countdown on a wall; the time since it began is still inside the run.
    expect(soldierPose(soldier({ charge: 0, sinceCharge: 0.2 }), TIMING)).toEqual({ kind: 'attack', frame: 3 });
  });

  it('strikes on a cycle while in contact, every kind', () => {
    for (const kind of ['spearman', 'shieldman', 'archer'] as const) {
      const frames = [0, 0.25, 0.35, 0.5].map((t) =>
        soldierPose(soldier({ kind, engagement: Engagement.CONTACT, clock: t * BLOW_CYCLE_SECS }), TIMING));
      expect(frames.map((p) => (p.kind === 'attack' ? p.frame : p.kind)), kind).toEqual([0, 1, 2, 3]);
    }
  });

  it('draws the bow through the last stretch of the cooldown, in reach only', () => {
    const bow = (shotCD: number, engagement: Engagement) =>
      soldierPose(soldier({ kind: 'archer', shotCD, engagement }), TIMING);
    expect(bow(DRAW_SECS * 0.9, Engagement.IN_REACH)).toEqual({ kind: 'attack', frame: 0 });
    expect(bow(DRAW_SECS * 0.5, Engagement.IN_REACH)).toEqual({ kind: 'attack', frame: 1 });
    expect(bow(DRAW_SECS * 0.1, Engagement.IN_REACH)).toEqual({ kind: 'attack', frame: 2 });
    // Out of reach the cooldown keeps running down while it walks; that is not a draw.
    expect(bow(DRAW_SECS * 0.5, Engagement.APART).kind).toBe('idle');
    expect(bow(DRAW_SECS + 0.2, Engagement.IN_REACH).kind).toBe('idle');
  });

  it('shows the release right after a shot', () => {
    const shot = (sinceShot: number) =>
      soldierPose(soldier({ kind: 'archer', shotCD: TIMING.shotInterval - sinceShot, engagement: Engagement.IN_REACH }), TIMING);
    expect(shot(0.02)).toEqual({ kind: 'attack', frame: 3 });
    expect(shot(RELEASE_POSE_SECS + 0.02).kind).toBe('idle');
  });

  it('a spearman in reach of nothing draws no bow', () => {
    expect(soldierPose(soldier({ shotCD: 0.1, engagement: Engagement.IN_REACH }), TIMING).kind).toBe('idle');
  });
});

describe('fallenPose', () => {
  it('falls through the death frames and holds the last one', () => {
    expect(fallenPose(0)).toEqual({ kind: 'death', frame: 0 });
    expect(fallenPose(DEATH_FRAME_SECS * 2 + 0.01)).toEqual({ kind: 'death', frame: 2 });
    expect(fallenPose(5)).toEqual({ kind: 'death', frame: 3 });
  });
});

describe('commanderPose', () => {
  it('rides when he moves', () => {
    expect(commanderPose(commander({ wingPhase: 0.1 })).kind).toBe('walk');
    expect(commanderPose(commander({ motion: Motion.STILL })).kind).toBe('idle');
  });

  it('shouts and rears in the last moments before a charge', () => {
    expect(commanderPose(commander({ chargeCD: SHOUT_SECS / 2 }))).toEqual({ kind: 'attack', frame: 0 });
    expect(commanderPose(commander({ chargeCD: SHOUT_SECS + 0.1 })).kind).toBe('walk');
  });

  it('gallops on two alternating strides through the charge, then reins in', () => {
    expect(commanderPose(commander({ charge: 0.4, wingPhase: 1 }))).toEqual({ kind: 'attack', frame: 1 });
    expect(commanderPose(commander({ charge: 0.4, wingPhase: 4 }))).toEqual({ kind: 'attack', frame: 2 });
    expect(commanderPose(commander({ reinSecs: 0.1 }))).toEqual({ kind: 'attack', frame: 3 });
  });

  it('reels from a fresh blow, even mid-charge', () => {
    expect(commanderPose(commander({ charge: 0.4, hitAgo: 0.05 }))).toEqual({ kind: 'hit' });
  });

  it('goes down through the death frames once he is dead, whatever else is set', () => {
    expect(commanderPose(commander({ downSecs: 0, charge: 0.4, hitAgo: 0 }))).toEqual({ kind: 'death', frame: 0 });
    expect(commanderPose(commander({ downSecs: 1 }))).toEqual({ kind: 'death', frame: 3 });
  });
});
