/** A storm is told from every other blast by its size alone, so no other blast may share it. */

import { describe, expect, it } from 'vitest';

import { packBlastState } from '../net/entity-state';
import { EntityKind, type EntitySnapshot } from '../net/protocol';
import { KNIGHT_CHARGE_RADIUS, SAPPER_COMBO_RADIUS_MULT } from '../sim/weapon-figures';
import { DYNAMITE_BLAST_RADIUS, STORM_BLAST_RADIUS, WHIRLWIND_BLAST_RADIUS } from '../sim/weapons';
import { StormCasts, isStorm } from './storm-casts';

const blast = (radius: number, progress = 0): EntitySnapshot =>
  ({ id: 9, kind: EntityKind.BLAST, x: 0, y: 0, state: packBlastState({ progress, radius }) }) as EntitySnapshot;

describe('a storm among the blasts of a match', () => {
  it('is known by its size, however far through it is', () => {
    expect([0, 0.5, 1].map((p) => isStorm(blast(STORM_BLAST_RADIUS, p)))).toEqual([true, true, true]);
  });

  it.each([
    ['whirlwind', WHIRLWIND_BLAST_RADIUS],
    ['charge of the knight', KNIGHT_CHARGE_RADIUS],
    ['stick or satchel', DYNAMITE_BLAST_RADIUS],
    ['shock combo', Math.round(DYNAMITE_BLAST_RADIUS * SAPPER_COMBO_RADIUS_MULT)],
  ])('is not a %s', (_what, radius) => {
    expect(isStorm(blast(radius))).toBe(false);
  });

  it('is timed from the first frame that draws it', () => {
    const storms = new StormCasts();
    expect(storms.secsDrawn(9, 5000)).toBe(0);
    expect(storms.secsDrawn(9, 5400)).toBeCloseTo(0.4);
    expect(storms.secsDrawn(10, 5400)).toBe(0);
  });
});
