/**
 * Where a guard on foot is in a pose, as numbers.
 *
 * Every kind on foot shares this body: the legs, the drop of a step, the lean
 * of a recoil and the buckle of a fall. What each kind holds, and how its arms
 * move in its own attack, lives in the kind's kit (`./kits.ts`).
 *
 * The grid is 32x34 cells. The soles stand on row 32, six rows under the
 * origin row 26, the same ground point the 16x24 guard stood on (soles on row
 * 22, six under the origin row 16).
 */

import type { Pose, WalkFrame, IdleFrame, DeathFrame } from '../pose';
import type { Cell } from '../paint-kit';

export const FOOT_SPRITE = { w: 32, h: 34 } as const;
export const FOOT_ORIGIN_ROW = 26;

/** The row the soles stand on. */
export const GROUND = 32;
/** The ankle row on the ground; the boot hangs two rows below it. */
export const ANKLE_Y = GROUND - 2;

/** Hip row, standing, and the two legs' tops. */
export const HIP_Y = 21;
export const HIP_BACK = 14;
export const HIP_FRONT = 18;

/** A shin is three cells. The legs keep three columns of daylight on the narrowest frame. */
export const SHIN_W = 3;
/** The narrowest gap the stance allows, in empty columns between two shins. */
export const MIN_GAP = 3;

/** Where the feet stand at rest in the walk, and how far each throws. */
const STANCE_BACK = 10;
const STANCE_FRONT = 21;
const THROW = 2;

/** One leg: the hip it hangs from, where the ankle is, and how far the knee bends forward. */
export interface Leg { readonly hip: Cell; readonly ankle: Cell; readonly knee: number }

/** Open, shut for a blink or a death, or squeezed against a blow. */
export type Eye = 'open' | 'shut' | 'wince';

/** The body in a standing pose. The kit reads it; nothing here knows what is held. */
export interface Body {
  /** Rows the upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the head and shoulders sit forward of the hips; negative leans back. */
  readonly lean: number;
  /** Rows the chest rises on a breath. */
  readonly breath: number;
  readonly back: Leg;
  readonly front: Leg;
  readonly eye: Eye;
  /** Columns the head sits back of the shoulders, for a recoil. */
  readonly headBack: number;
  /** Columns a hem or a cloth tail trails behind its rest line. */
  readonly sway: number;
  /** -1 to 1: how far the free arm swings, against the legs. */
  readonly armSwing: number;
}

/** How the body lies in the last two death frames. */
export type Lying = { readonly kind: 'lying'; readonly settled: 'falling' | 'still' };

/**
 * The walk, frame by frame. Contact at 0 and 3, where the body is lowest; the
 * moving foot lifts as it comes through. The same shape the archer walks on.
 */
const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 2, 1, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 2, 1] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

const leg = (hipX: number, hipY: number, ankleX: number, lift: number, knee: number): Leg => ({
  hip: { x: hipX, y: hipY }, ankle: { x: ankleX, y: ANKLE_Y - lift }, knee,
});

function walkBody(f: WalkFrame): Body {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  return {
    drop, lean: 0, breath: 0, eye: 'open', headBack: 0,
    back: leg(HIP_BACK, HIP_Y + drop, STANCE_BACK - swing, liftB, liftB),
    front: leg(HIP_FRONT, HIP_Y + drop, STANCE_FRONT + swing, liftF, liftF),
    sway: -Math.round(WALK_SWING[(f + 5) % 6]! * 2),
    armSwing: WALK_SWING[f],
  };
}

function idleBody(f: IdleFrame): Body {
  // In, held, out, rest: the shoulders rise a row on the in-breath, the cloth
  // stirs as they settle, and the eye shuts on the last frame.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    drop: 0, lean: 0, breath, eye: f === 3 ? 'shut' : 'open', headBack: 0,
    back: leg(HIP_BACK, HIP_Y, 12, 0, 0),
    front: leg(HIP_FRONT, HIP_Y, 20, 0, 0),
    sway: f === 2 ? 1 : 0, armSwing: 0,
  };
}

/** Planted wide for every attack. The kit leans the body for its own blow. */
function attackBody(lean: number, drop: number): Body {
  return {
    drop, lean, breath: 0, eye: 'open', headBack: 0,
    back: leg(HIP_BACK, HIP_Y + drop, 10, 0, drop),
    front: leg(HIP_FRONT, HIP_Y + drop, 22, 0, 1 + drop),
    sway: -lean, armSwing: 0,
  };
}

/** The recoil: head snapped back, shoulders behind the hips, the front foot off the ground. */
const HIT_BODY: Body = {
  drop: 0, lean: -2, breath: 0, eye: 'wince', headBack: 1,
  back: leg(HIP_BACK, HIP_Y, 11, 0, 0),
  front: leg(HIP_FRONT, HIP_Y, 22, 2, 2),
  sway: 3, armSwing: -1,
};

/** The knees go and the body sags. */
const BUCKLE_BODY: Body = {
  drop: 3, lean: -1, breath: 0, eye: 'shut', headBack: 1,
  back: leg(HIP_BACK, HIP_Y + 3, 11, 0, 3),
  front: leg(HIP_FRONT, HIP_Y + 3, 21, 0, 4),
  sway: 2, armSwing: -0.5,
};

/** On the knees, toppling back. */
const KNEEL_BODY: Body = {
  drop: 6, lean: -3, breath: 0, eye: 'shut', headBack: 1,
  back: leg(HIP_BACK, HIP_Y + 6, 9, 0, 4),
  front: leg(HIP_FRONT, HIP_Y + 6, 22, 0, 5),
  sway: 3, armSwing: -1,
};

/** Attack bodies a kit may ask for: its lean and drop on each attack frame. */
export interface AttackStance { readonly lean: readonly [number, number, number, number]; readonly drop: readonly [number, number, number, number] }

/** The body for a pose, or how it lies once it has fallen. */
export function bodyOf(pose: Pose, attack: AttackStance): Body | Lying {
  switch (pose.kind) {
    case 'walk': return walkBody(pose.frame);
    case 'idle': return idleBody(pose.frame);
    case 'attack': return attackBody(attack.lean[pose.frame], attack.drop[pose.frame]);
    case 'hit': return HIT_BODY;
    case 'death': return deathBody(pose.frame);
  }
}

function deathBody(f: DeathFrame): Body | Lying {
  switch (f) {
    case 0: return BUCKLE_BODY;
    case 1: return KNEEL_BODY;
    case 2: return { kind: 'lying', settled: 'falling' };
    case 3: return { kind: 'lying', settled: 'still' };
  }
}

export const isLying = (b: Body | Lying): b is Lying => 'kind' in b;

/** The upper body's offset: its lean, and its drop less the breath. */
export const upperOf = (b: Body): Cell => ({ x: b.lean, y: b.drop - b.breath });
