/**
 * The pose a garrison body is drawn in: the three soldiers and the commander.
 *
 * The heroes reduce their state to a `PoseInput` and call `selectPose`. The
 * garrison has no attack state to reduce: a spearman's charge is a countdown,
 * a bowman's shot is a cooldown, a blow is standing in contact with the hero,
 * and the commander's charge is a countdown with a gap before it. This module
 * reads those numbers as attack frames and lets `selectPose` decide the rest,
 * so a blow, a march and a fall follow the same rule a hero's do.
 *
 * Pure. The single-player game hands in numbers it already keeps.
 */

import type { SoldierKind } from '../sim/soldiers';
import {
  ALIVE, ATTACK_FRAMES, Motion, NO_ATTACK, RELEASE_POSE_SECS, UNHURT, down, selectPose, struck,
  type AttackFrame, type Pose,
} from './pose';

/** Seconds a spearman's charge shows the gather before it runs. */
export const GATHER_SECS = 0.1;
/**
 * Seconds the recovery shows past a full charge's length, counted from the
 * charge's start: a charge that rock cut short recovers for longer.
 */
export const RECOVER_SECS = 0.2;
/** Seconds of a bowman's cooldown spent drawing before the shot. */
export const DRAW_SECS = 0.6;
/** Seconds one blow takes while a soldier stands in contact with the hero. */
export const BLOW_CYCLE_SECS = 0.6;
/** Seconds before a charge the commander rears and shouts the order. */
export const SHOUT_SECS = 0.45;
/** Seconds the commander reins in after a charge. */
export const REIN_SECS = 0.3;

/** Where the cycle of a blow in contact changes frame, as fractions of `BLOW_CYCLE_SECS`. */
const BLOW_STEPS = [0, 0.2, 0.3, 0.45] as const;

/** How close a soldier is to the hero, for the attacks that depend on it. */
export const Engagement = { APART: 'apart', IN_REACH: 'in_reach', CONTACT: 'contact' } as const;
export type Engagement = (typeof Engagement)[keyof typeof Engagement];

/** The figures from `CONFIG` that time a soldier's attacks. */
export interface SoldierTiming {
  /** Seconds a spearman's charge lasts. */
  readonly chargeSecs: number;
  /** Seconds between a bowman's shots. */
  readonly shotInterval: number;
}

/** What the game knows about one living soldier this frame. */
export interface SoldierState {
  readonly kind: SoldierKind;
  /** Seconds since the last blow landed on it, or null when none is showing. */
  readonly hitAgo: number | null;
  /** Seconds left in a committed charge; 0 when not charging. */
  readonly charge: number;
  /** Seconds since the last charge began, or null when none is that recent. */
  readonly sinceCharge: number | null;
  /** Seconds until the next shot (bowmen). */
  readonly shotCD: number;
  readonly engagement: Engagement;
  readonly motion: Motion;
  readonly walkPhase: number;
  readonly clock: number;
}

/** The pose for a living soldier. */
export function soldierPose(s: SoldierState, t: SoldierTiming): Pose {
  const base = selectPose({
    life: ALIVE,
    hurt: s.hitAgo === null ? UNHURT : struck(s.hitAgo),
    attack: NO_ATTACK,
    motion: s.motion,
    walkPhase: s.walkPhase,
    clock: s.clock,
  });
  if (base.kind === 'hit') return base;
  const frame = soldierAttackFrame(s, t);
  return frame === null ? base : { kind: 'attack', frame };
}

/** The attack frame a soldier's numbers say it is in, or null when it is not attacking. */
function soldierAttackFrame(s: SoldierState, t: SoldierTiming): AttackFrame | null {
  if (s.charge > 0) {
    if (t.chargeSecs - s.charge < GATHER_SECS) return 0;
    return Math.sin(s.walkPhase) >= 0 ? 1 : 2;
  }
  if (s.sinceCharge !== null && s.sinceCharge < t.chargeSecs + RECOVER_SECS) return 3;
  if (s.engagement === Engagement.CONTACT) return blowFrame(s.clock);
  if (s.kind === 'archer' && s.engagement === Engagement.IN_REACH) return drawFrame(s.shotCD, t.shotInterval);
  return null;
}

/** The frame of a blow struck on a steady cycle. */
function blowFrame(clock: number): AttackFrame {
  const phase = ((clock % BLOW_CYCLE_SECS) + BLOW_CYCLE_SECS) % BLOW_CYCLE_SECS / BLOW_CYCLE_SECS;
  let frame = 0;
  BLOW_STEPS.forEach((step, i) => { if (phase >= step) frame = i; });
  return frame as AttackFrame;
}

/** The bowman's draw through the end of the cooldown, and the release just after a shot. */
function drawFrame(shotCD: number, interval: number): AttackFrame | null {
  if (shotCD > interval - RELEASE_POSE_SECS) return (ATTACK_FRAMES - 1) as AttackFrame;
  if (shotCD <= 0 || shotCD > DRAW_SECS) return null;
  return Math.min(2, Math.floor((1 - shotCD / DRAW_SECS) * 3)) as AttackFrame;
}

/** The pose of a body that has been down for `secs`: the fall, then the last frame held. */
export function fallenPose(secs: number): Pose {
  return selectPose({ life: down(secs), hurt: UNHURT, attack: NO_ATTACK, motion: Motion.STILL, walkPhase: 0, clock: 0 });
}

/** What the game knows about the commander this frame. */
export interface CommanderState {
  readonly hitAgo: number | null;
  /** Seconds left in a charge; 0 when not charging. */
  readonly charge: number;
  /** Seconds left reining in after a charge. */
  readonly reinSecs: number;
  /** Seconds until the next charge begins. */
  readonly chargeCD: number;
  /** Seconds since he died, or null while he lives. */
  readonly downSecs: number | null;
  readonly motion: Motion;
  readonly wingPhase: number;
  readonly clock: number;
}

/** The pose for the commander. */
export function commanderPose(c: CommanderState): Pose {
  if (c.downSecs !== null) return fallenPose(c.downSecs);
  const base = selectPose({
    life: ALIVE,
    hurt: c.hitAgo === null ? UNHURT : struck(c.hitAgo),
    attack: NO_ATTACK,
    motion: c.motion,
    walkPhase: c.wingPhase,
    clock: c.clock,
  });
  if (base.kind === 'hit') return base;
  if (c.charge > 0) return { kind: 'attack', frame: Math.sin(c.wingPhase) >= 0 ? 1 : 2 };
  if (c.reinSecs > 0) return { kind: 'attack', frame: 3 };
  if (c.chargeCD < SHOUT_SECS) return { kind: 'attack', frame: 0 };
  return base;
}
