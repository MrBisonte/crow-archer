/**
 * The single-player sapper's pose: what the run's state draws him in.
 *
 * Each of his three throws (a charge, a barrage, a shock round) leaves the
 * hand on the press, so each one opens the throw pose at its release frame.
 * Nothing else would see a throw that forgot to: the art and the selector are
 * both tested on their own, and only this joins them to the run.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';
import { poseKey, type Pose } from '../render/pose';

const pose = (): string => poseKey(g.sapperPose() as Pose);

describe('the single-player sapper, posed', () => {
  beforeEach(() => { g.pick('sapper'); g.go('playing'); clearArena(); });

  it('stands idle before he has thrown anything', () => {
    expect(pose()).toMatch(/^idle/);
  });

  for (const [name, act] of [
    ['a charge', () => g.shoot()],
    ['a barrage', () => g.barrage()],
    ['a shock round', () => g.sapperShot()],
  ] as const) {
    it(`throws ${name}: the release on the press, the follow-through, then idle again`, () => {
      act();
      stepPast(1);
      expect(pose()).toBe('attack2');
      stepPast(6);
      expect(pose()).toBe('attack3');
      stepPast(30);
      expect(pose()).toMatch(/^idle/);
    });
  }
});
