import { describe, expect, it } from 'vitest';

import { CHARACTERS, MODES } from '../net/protocol';
import { abilityFor } from '../sim/abilities';
import { secondaryWeapon } from '../sim/weapons';
import { heroKeys } from './hero-hooks';

describe('the keys a hero is played with', () => {
  it('names a right click only for a hero who has a second weapon', () => {
    for (const mode of MODES) {
      for (const hero of CHARACTERS) {
        const armed = secondaryWeapon(hero, mode).kind !== 'none';
        expect(heroKeys(hero, mode).includes('RIGHT CLICK'), `${hero} in ${mode}`).toBe(armed);
      }
    }
  });

  it('says HOLD for the abilities that wind up, and for no other', () => {
    for (const hero of CHARACTERS) {
      const winds = abilityFor(hero).trigger.on === 'release';
      expect(heroKeys(hero, 'deathmatch').includes('HOLD SHIFT'), hero).toBe(winds);
    }
  });

  it('names the ranger\'s mark, which is what Shift does in a match', () => {
    expect(heroKeys('ranger', 'deathmatch')).toContain('SHIFT  MARK');
  });

  it('fits its row: 72 letters of the smallest type across 1240 px', () => {
    for (const hero of CHARACTERS) expect(heroKeys(hero, 'deathmatch').length, hero).toBeLessThanOrEqual(72);
  });
});
