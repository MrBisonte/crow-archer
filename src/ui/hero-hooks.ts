/** One line on what each hero is, for every screen where a player picks one, and one on how a match plays them. */

import type { CharacterKind, GameMode } from '../net/protocol';
import { secondaryWeapon, type Secondary } from '../sim/weapons';

export const HERO_HOOK: Record<CharacterKind, string> = {
  archer: 'Longbow and quiver',
  wizard: 'Homing glass cannon',
  knight: 'Armoured brawler',
  ranger: 'Fast skirmisher',
  sapper: 'Bombs and pitchfork',
};

/** An ability on a key, and whether the key is held for it. */
interface KeyedAbility { readonly how: 'TAP' | 'HOLD'; readonly name: string }

/** What the left button and Shift do for each hero in a match. */
const MATCH_KEYS: Record<CharacterKind, { readonly click: string; readonly shift: KeyedAbility }> = {
  archer: { click: 'ARROW', shift: { how: 'HOLD', name: 'POWER SHOT' } },
  wizard: { click: 'BOLT', shift: { how: 'TAP', name: 'BLINK' } },
  knight: { click: 'SPEAR', shift: { how: 'HOLD', name: 'CHARGE' } },
  ranger: { click: 'BOLT', shift: { how: 'TAP', name: 'MARK' } },
  sapper: { click: 'BOMB', shift: { how: 'TAP', name: 'SHOCK ROUND' } },
};

/** What the right button does, for each second weapon there is. */
const SECOND_WEAPON: Record<Secondary['kind'], string> = {
  none: '',
  dynamite: 'DYNAMITE',
  satchel: 'SATCHEL, THEN ARM',
  storm: 'STORM',
  whirlwind: 'SPIN',
};

/** What to call a bound key on screen: the space bar is stored as a blank, which would show as nothing. */
export const keyName = (bound: string): string => (bound === ' ' ? 'SPACE' : bound);

/** What a hero's right button and third ability do in single player, and the key of the third. */
export interface SoloKeys {
  readonly special: string;
  readonly third: KeyedAbility & { readonly key: string };
}

/**
 * Two heroes differ from a match: the sapper's right button throws a fan of
 * bombs, and the ranger has a net on a key of his own. The net is the one
 * named, because his Shift is refused until his meter is full.
 */
export function soloKeys(hero: CharacterKind, bound: { readonly snipe: string; readonly net: string }): SoloKeys {
  return {
    special: SECOND_WEAPON[secondaryWeapon(hero, 'deathmatch').kind] || 'FAN OF BOMBS',
    third: hero === 'ranger'
      ? { how: 'HOLD', name: 'NET', key: keyName(bound.net).toUpperCase() }
      : { ...MATCH_KEYS[hero].shift, key: keyName(bound.snipe).toUpperCase() },
  };
}

/** How a hero is played in a match, on one line. Single player differs: the ranger throws a net there. */
export function heroKeys(hero: CharacterKind, mode: GameMode): string {
  const { click, shift } = MATCH_KEYS[hero];
  const second = SECOND_WEAPON[secondaryWeapon(hero, mode).kind];
  return [
    `CLICK  ${click}`,
    second && `RIGHT CLICK  ${second}`,
    `${shift.how === 'HOLD' ? 'HOLD ' : ''}SHIFT  ${shift.name}`,
  ].filter(Boolean).join('     ');
}
