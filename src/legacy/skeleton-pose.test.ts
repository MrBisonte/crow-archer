/**
 * What the single-player run hands the posed skeleton and rat: which way a
 * body faces, whether it walks, swings or stands, and the remains a kill
 * leaves on the floor.
 *
 * Skeletons rather than crows, for the reason `archer-pierce.test.ts` gives:
 * a position written onto a skeleton stays where it was written.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { ONE_SECOND, clearArena } from './arena-testkit';
import { devHooks as g } from './game.js';
import { REMAINS_SECS } from '../render/foes/skeleton-kit';

interface Body {
  x: number; y: number; kind: string; facing: number; motion: string; reachSecs: number;
  frozenTimer?: number; heldTimer: number;
}
interface Remains { kind: string; secsDown: number; facing: number }

const bodies = (): Body[] => g.skeletons() as Body[];
const remains = (): Remains[] => g.skeletonRemains() as Remains[];
const poseOf = (s: Body): string => g.skeletonPoseKey(s) as string;

/** A skeleton of `kind` planted `dx` pixels from the hero along x, on the hero's row. */
function plant(kind: string, dx: number): Body {
  g.spawnSkeleton(kind);
  const s = bodies().at(-1);
  if (s === undefined) throw new Error('spawnSkeleton put nothing on the field');
  const p = g.player() as { x: number; y: number };
  s.x = p.x + dx; s.y = p.y;
  return s;
}

beforeEach(() => {
  g.takeClock();
  g.pick('archer');
  g.go('playing');
  g.generateMap('forest');
  // Open ground: a tree between the two bodies turns the walk into a detour.
  clearArena();
  g.healHero();
  bodies().length = 0;
  g.stepSim(1);
});

describe('a skeleton on the move', () => {
  it('walks toward the hero facing the way it goes, from either side', () => {
    const east = plant('normal', 160);
    const west = plant('normal', -160);
    for (let i = 0; i < 20; i++) { g.healHero(); g.stepSim(1); }
    expect(east.facing).toBe(-1);
    expect(west.facing).toBe(1);
    for (const s of [east, west]) {
      expect(s.motion).toBe('moving');
      expect(poseOf(s)).toMatch(/^walk[0-5]$/);
    }
  });

  it('swings at the hero once in reach, and faces them to do it', () => {
    const s = plant('normal', -8);
    // Stop on the event: the first frame it counts itself in reach.
    for (let i = 0; i < ONE_SECOND && !(s.reachSecs > 0); i++) { g.healHero(); g.stepSim(1); }
    expect(s.reachSecs).toBeGreaterThan(0);
    expect(s.facing).toBe(1);
    expect(poseOf(s)).toMatch(/^attack[0-3]$/);
  });

  it('stands still when iced, rather than walking on the spot', () => {
    const s = plant('normal', 160);
    for (let i = 0; i < 10; i++) g.stepSim(1);
    expect(poseOf(s)).toMatch(/^walk/);
    s.frozenTimer = 2;
    g.stepSim(1);
    expect(s.motion).toBe('still');
    expect(poseOf(s)).toBe('idle0');
  });

  it('works the same for a rat', () => {
    const r = plant('rat', 160);
    for (let i = 0; i < 10; i++) { g.healHero(); g.stepSim(1); }
    expect(r.facing).toBe(-1);
    expect(poseOf(r)).toMatch(/^walk[0-5]$/);
  });
});

describe('what a kill leaves', () => {
  it('leaves remains of the right kind, facing the way the body faced', () => {
    remains().length = 0;
    const s = plant('fire', 200);
    s.facing = -1;
    g.killSkel(bodies().indexOf(s));
    expect(remains()).toHaveLength(1);
    expect(remains()[0]).toMatchObject({ kind: 'fire', facing: -1, secsDown: 0 });
  });

  it('clears the remains once they have lain their time', () => {
    remains().length = 0;
    g.killSkel(bodies().indexOf(plant('rat', 200)));
    const frames = Math.ceil(REMAINS_SECS * ONE_SECOND) + 2;
    for (let i = 0; i < frames && remains().length > 0; i++) { g.healHero(); g.stepSim(1); }
    expect(remains()).toHaveLength(0);
  });

  it('keeps no remains past a fresh run', () => {
    remains().length = 0;
    g.killSkel(bodies().indexOf(plant('normal', 200)));
    expect(remains()).toHaveLength(1);
    g.go('playing');
    g.stepSim(1);
    expect(remains()).toHaveLength(0);
  });
});
