import { describe, expect, it } from 'vitest';

import { AbilityPhase } from '../net/entity-state';
import { attackOf } from './match-view';
import { ARCHER_DRAW_MAX_SECS } from '../sim/weapon-figures';

const phase = (now: AbilityPhase, before: AbilityPhase, since: number) => ({
  phase: now, previous: before, since, fromX: 0, fromY: 0, aimAtStart: 0, heldMs: 0,
});

describe('the attack a networked archer is drawn in', () => {
  it('draws the bow through the wind-up, by how long it has been held', () => {
    const half = (ARCHER_DRAW_MAX_SECS * 1000) / 2;
    expect(attackOf('archer', phase(AbilityPhase.WINDING, AbilityPhase.NONE, 0), half))
      .toEqual({ stage: 'windup', frac: 0.5 });
  });

  it('looses when a wind-up ends, counting from the moment it ended', () => {
    expect(attackOf('archer', phase(AbilityPhase.NONE, AbilityPhase.WINDING, 1000), 1100))
      .toEqual({ stage: 'release', secsAgo: 0.1 });
  });

  it('stands easy with no ability in play', () => {
    expect(attackOf('archer', phase(AbilityPhase.NONE, AbilityPhase.NONE, 0), 500)).toEqual({ stage: 'none' });
  });

  it('leaves heroes not yet posed alone, whatever their phase', () => {
    expect(attackOf('knight', phase(AbilityPhase.WINDING, AbilityPhase.NONE, 0), 500)).toEqual({ stage: 'none' });
  });
});
