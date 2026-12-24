import { describe, expect, it } from 'vitest';

import { AbilityPhase, ShotFlavourCode } from '../net/entity-state';
import { attackOf } from './match-view';
import { throwAttack } from '../render/heroes/sapper';
import { ARCHER_DRAW_MAX_SECS, KNIGHT_CHARGE_MAX_HOLD_SECS } from '../sim/weapon-figures';

const phase = (now: AbilityPhase, before: AbilityPhase, since: number) => ({
  phase: now, previous: before, since, fromX: 0, fromY: 0, aimAtStart: 0, heldMs: 0,
});

describe('the attack a networked archer is drawn in', () => {
  it('draws the bow through the wind-up, by how long it has been held', () => {
    const half = (ARCHER_DRAW_MAX_SECS * 1000) / 2;
    expect(attackOf('archer', phase(AbilityPhase.WINDING, AbilityPhase.NONE, 0), half, 0))
      .toEqual({ stage: 'windup', frac: 0.5 });
  });

  it('looses when a wind-up ends, counting from the moment it ended', () => {
    expect(attackOf('archer', phase(AbilityPhase.NONE, AbilityPhase.WINDING, 1000), 1100, 0))
      .toEqual({ stage: 'release', secsAgo: 0.1 });
  });

  it('stands easy with no ability in play', () => {
    expect(attackOf('archer', phase(AbilityPhase.NONE, AbilityPhase.NONE, 0), 500, 0)).toEqual({ stage: 'none' });
  });

  it('looses on an ordinary arrow, and on whichever of the two shots is newer', () => {
    const arrow = { flavour: ShotFlavourCode.ARROW, at: 1000 };
    expect(attackOf('archer', phase(AbilityPhase.NONE, AbilityPhase.NONE, 0), 1100, 0, arrow))
      .toEqual({ stage: 'release', secsAgo: 0.1 });
    expect(attackOf('archer', phase(AbilityPhase.NONE, AbilityPhase.WINDING, 500), 1100, 0, arrow))
      .toEqual({ stage: 'release', secsAgo: 0.1 });
  });

  it('does not loose the bow for a stick of dynamite', () => {
    const stick = { flavour: ShotFlavourCode.DYNAMITE, at: 1000 };
    expect(attackOf('archer', phase(AbilityPhase.NONE, AbilityPhase.NONE, 0), 1050, 0, stick)).toEqual({ stage: 'none' });
  });
});

describe('the attack a networked wizard, ranger or sapper is drawn in', () => {
  const easy = phase(AbilityPhase.NONE, AbilityPhase.NONE, 0);

  it('releases on their own shot, timed from when it was first seen', () => {
    expect(attackOf('wizard', easy, 1050, 0, { flavour: ShotFlavourCode.BOLT, at: 1000 }))
      .toEqual({ stage: 'release', secsAgo: 0.05 });
    expect(attackOf('ranger', easy, 1050, 0, { flavour: ShotFlavourCode.ARROW, at: 1000 }))
      .toEqual({ stage: 'release', secsAgo: 0.05 });
    // The sapper's throw shows its strike first, as it does in single player.
    expect(attackOf('sapper', easy, 1050, 0, { flavour: ShotFlavourCode.DYNAMITE, at: 1000 })).toEqual(throwAttack(0.05));
  });

  it('does not kick the crossbow for a satchel', () => {
    expect(attackOf('ranger', easy, 1050, 0, { flavour: ShotFlavourCode.SATCHEL, at: 1000 })).toEqual({ stage: 'none' });
  });

  it('is no attack without a shot, whatever their phase', () => {
    for (const hero of ['wizard', 'ranger', 'sapper'] as const) {
      expect(attackOf(hero, phase(AbilityPhase.WINDING, AbilityPhase.NONE, 0), 500, 0), hero).toEqual({ stage: 'none' });
    }
  });
});

describe('the attack a networked knight is drawn in', () => {
  it('winds up through the charge, by how long it has been held', () => {
    const half = (KNIGHT_CHARGE_MAX_HOLD_SECS * 1000) / 2;
    expect(attackOf('knight', phase(AbilityPhase.WINDING, AbilityPhase.NONE, 0), half, 0))
      .toEqual({ stage: 'windup', frac: 0.5 });
  });

  it('holds the lunge for the whole dash', () => {
    expect(attackOf('knight', phase(AbilityPhase.SURGING, AbilityPhase.WINDING, 0), 1200, 0))
      .toEqual({ stage: 'release', secsAgo: 0 });
  });

  it('thrusts off the swing the wire carries', () => {
    const none = phase(AbilityPhase.NONE, AbilityPhase.NONE, 0);
    expect(attackOf('knight', none, 500, 0.5).stage).toBe('release');
    expect(attackOf('knight', none, 500, 0)).toEqual({ stage: 'none' });
  });
});
