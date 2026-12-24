/**
 * The pose a body is drawn in, and the one rule that picks it.
 *
 * A hero's art is a function of a `Pose`, not of the game: each hero module
 * exports a `build(pose, trim, look)` that returns a grid (see
 * `src/render/heroes/hero-art.ts`). Two runtimes draw heroes, the single-player
 * game and a match, and each knows different things in different shapes. Both
 * reduce what they know to a `PoseInput` and call `selectPose`, so a body walks,
 * draws, reels and falls by the same rule on every surface.
 *
 * State is modelled as unions, never as flags. A body is not "dead: true and
 * also hit": it is down, and being down decides the pose before anything else.
 */

/** Frames in a walk cycle: contact, down, passing, then the same off the other foot. */
export const WALK_FRAMES = 6;
/** Frames in an idle breath. */
export const IDLE_FRAMES = 4;
/** Frames in an attack: anticipation, draw, full draw, release. */
export const ATTACK_FRAMES = 4;
/** Frames in a death fall. The last one lies on the ground and is held. */
export const DEATH_FRAMES = 4;

/** Seconds each idle frame is held. Four of them make one breath. */
export const IDLE_FRAME_SECS = 0.4;
/** Seconds each death frame is held before the next. */
export const DEATH_FRAME_SECS = 0.12;
/** Seconds a hit recoil is shown, counted from the blow. */
export const HIT_POSE_SECS = 0.2;
/**
 * Seconds a release is shown, counted from the shot.
 *
 * Set here rather than by the weapon's own snap timer: a release the eye can
 * read needs about a tenth of a second whatever the weapon's numbers are.
 */
export const RELEASE_POSE_SECS = 0.16;

export type WalkFrame = 0 | 1 | 2 | 3 | 4 | 5;
export type IdleFrame = 0 | 1 | 2 | 3;
export type AttackFrame = 0 | 1 | 2 | 3;
export type DeathFrame = 0 | 1 | 2 | 3;

/** One drawable pose. A builder switches on `kind` and must handle every one. */
export type Pose =
  | { readonly kind: 'walk'; readonly frame: WalkFrame }
  | { readonly kind: 'idle'; readonly frame: IdleFrame }
  | { readonly kind: 'attack'; readonly frame: AttackFrame }
  | { readonly kind: 'hit' }
  | { readonly kind: 'death'; readonly frame: DeathFrame };

/** Whether the body moved this frame. Moved, not keys held: a hero pushing a wall is still. */
export const Motion = { STILL: 'still', MOVING: 'moving' } as const;
export type Motion = (typeof Motion)[keyof typeof Motion];

/** Alive, or down and for how long. */
export type Life =
  | { readonly kind: 'alive' }
  | { readonly kind: 'down'; readonly secsDown: number };

/** Untouched, or hit and how long ago. */
export type Hurt =
  | { readonly kind: 'unhurt' }
  | { readonly kind: 'struck'; readonly secsAgo: number };

/**
 * Where a body is in its attack.
 *
 * `windup` fills from 0 to 1 over whatever the weapon's hold is (the archer's
 * power draw). `release` is the moment after a shot, counted in seconds, so an
 * ordinary shot with no wind-up still shows its release.
 */
export type Attack =
  | { readonly stage: 'none' }
  | { readonly stage: 'windup'; readonly frac: number }
  | { readonly stage: 'release'; readonly secsAgo: number };

/** Everything a runtime has to know to pick a pose. */
export interface PoseInput {
  readonly life: Life;
  readonly hurt: Hurt;
  readonly attack: Attack;
  readonly motion: Motion;
  /** Radians, 2π per stride cycle. Derived from ground covered. */
  readonly walkPhase: number;
  /** Seconds on any steady clock. Drives the idle breath. */
  readonly clock: number;
}

const TAU = Math.PI * 2;

/** `n` buckets of a value, clamped to the last bucket. */
const bucket = (value: number, size: number, count: number): number =>
  Math.min(count - 1, Math.max(0, Math.floor(value / size)));

/**
 * The pose for this frame.
 *
 * Precedence, first match wins: down, then a fresh hit, then an attack, then a
 * walk, then idle. A blow interrupts a draw because the recoil is the only
 * thing that tells the player the hit landed; an attack plants the feet
 * because a walking archer whose bow arm was also drawing would be lying about
 * one of them.
 */
export function selectPose(i: PoseInput): Pose {
  if (i.life.kind === 'down') {
    return { kind: 'death', frame: bucket(i.life.secsDown, DEATH_FRAME_SECS, DEATH_FRAMES) as DeathFrame };
  }
  if (i.hurt.kind === 'struck' && i.hurt.secsAgo < HIT_POSE_SECS) return { kind: 'hit' };
  const attack = attackPose(i.attack);
  if (attack) return attack;
  if (i.motion === Motion.MOVING) {
    const cycle = ((i.walkPhase % TAU) + TAU) % TAU;
    return { kind: 'walk', frame: bucket(cycle, TAU / WALK_FRAMES, WALK_FRAMES) as WalkFrame };
  }
  return { kind: 'idle', frame: (Math.floor(Math.max(0, i.clock) / IDLE_FRAME_SECS) % IDLE_FRAMES) as IdleFrame };
}

/** The attack frame for a wind-up or a release, or null once the release has played. */
function attackPose(a: Attack): Pose | null {
  switch (a.stage) {
    case 'none':
      return null;
    case 'windup':
      // Thirds of the hold: anticipation, the draw itself, and the anchor held.
      return { kind: 'attack', frame: bucket(a.frac, 1 / 3, ATTACK_FRAMES - 1) as AttackFrame };
    case 'release':
      return a.secsAgo < RELEASE_POSE_SECS ? { kind: 'attack', frame: (ATTACK_FRAMES - 1) as AttackFrame } : null;
  }
}

/** A short, unique name for a pose: a cache key and a sheet label. */
export function poseKey(p: Pose): string {
  return p.kind === 'hit' ? 'hit' : `${p.kind}${p.frame}`;
}

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** Every pose a builder must draw, in sheet order. */
export const ALL_POSES: readonly Pose[] = [
  ...range(WALK_FRAMES).map((f) => ({ kind: 'walk', frame: f as WalkFrame }) as const),
  ...range(IDLE_FRAMES).map((f) => ({ kind: 'idle', frame: f as IdleFrame }) as const),
  ...range(ATTACK_FRAMES).map((f) => ({ kind: 'attack', frame: f as AttackFrame }) as const),
  { kind: 'hit' } as const,
  ...range(DEATH_FRAMES).map((f) => ({ kind: 'death', frame: f as DeathFrame }) as const),
];

// ── Constructors, for callers without the union types to hand ───────────────
//
// The single-player game is JavaScript, where a literal `{ kind: 'struck' }`
// widens to a string and no longer matches the union. These keep it exact.

export const ALIVE: Life = { kind: 'alive' };
export const down = (secsDown: number): Life => ({ kind: 'down', secsDown });
export const UNHURT: Hurt = { kind: 'unhurt' };
export const struck = (secsAgo: number): Hurt => ({ kind: 'struck', secsAgo });
export const NO_ATTACK: Attack = { stage: 'none' };
export const windup = (frac: number): Attack => ({ stage: 'windup', frac });
export const release = (secsAgo: number): Attack => ({ stage: 'release', secsAgo });
