/** One line on what each hero is, for every screen where a player picks one. */

import type { CharacterKind } from '../net/protocol';

export const HERO_HOOK: Record<CharacterKind, string> = {
  archer: 'Longbow and quiver',
  wizard: 'Homing glass cannon',
  knight: 'Armoured brawler',
  ranger: 'Fast skirmisher',
  sapper: 'Bombs and pitchfork',
};
