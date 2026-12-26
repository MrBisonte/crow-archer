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

/** What the left button and Shift do for each hero in a match. */
const MATCH_KEYS: Record<CharacterKind, { readonly click: string; readonly shift: string }> = {
  archer: { click: 'ARROW', shift: 'HOLD SHIFT  POWER SHOT' },
  wizard: { click: 'BOLT', shift: 'SHIFT  BLINK' },
  knight: { click: 'SPEAR', shift: 'HOLD SHIFT  CHARGE' },
  ranger: { click: 'BOLT', shift: 'SHIFT  MARK' },
  sapper: { click: 'BOMB', shift: 'SHIFT  SHOCK ROUND' },
};

/** What the right button does, for each second weapon there is. */
const SECOND_WEAPON: Record<Secondary['kind'], string> = {
  none: '',
  dynamite: 'RIGHT CLICK  DYNAMITE',
  satchel: 'RIGHT CLICK  SATCHEL, THEN ARM',
  storm: 'RIGHT CLICK  STORM',
  whirlwind: 'RIGHT CLICK  SPIN',
};

/** What the right button does in single player, where the sapper has a special too. */
export function soloSpecial(hero: CharacterKind): string {
  return SECOND_WEAPON[secondaryWeapon(hero, 'deathmatch').kind] || 'RIGHT CLICK  FAN OF BOMBS';
}

/** How a hero is played in a match, on one line. Single player differs: the ranger throws a net there. */
export function heroKeys(hero: CharacterKind, mode: GameMode): string {
  const { click, shift } = MATCH_KEYS[hero];
  const second = SECOND_WEAPON[secondaryWeapon(hero, mode).kind];
  return [`CLICK  ${click}`, second, shift].filter(Boolean).join('     ');
}
