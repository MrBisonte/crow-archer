/**
 * What the upgrade shop shows and what a player can point at in it.
 *
 * The rules (`src/sim/upgrades.ts`) and the screen (`src/render/shop-*.ts`)
 * meet here and nowhere else: the game fills a {@link ShopView}, the screen
 * draws it, and a click comes back as a {@link ShopTarget}.
 */

import type { CharacterKind } from '../net/protocol';

/** The rows every hero has. */
export type SharedRowId = 'hp' | 'speed' | 'plume' | 'ward';

/** The rows of one hero's own kit. Two heroes with the same weapon share an id. */
export type KitRowId =
  | 'arrows' | 'restore' | 'tools' | 'pfRange'
  | 'spearRest' | 'whirlRest' | 'chargeRest' | 'javelins'
  | 'focusRest' | 'stormRest' | 'blinkRest'
  | 'pouch' | 'crate' | 'barrageRest';

export type ShopRowId = SharedRowId | KitRowId;

/** The kit rows of each hero, in the order the shop shows them. */
export const KIT_ROWS: Readonly<Record<CharacterKind, readonly KitRowId[]>> = {
  archer: ['arrows', 'restore', 'tools', 'pfRange'],
  ranger: ['arrows', 'restore', 'tools', 'pfRange'],
  wizard: ['focusRest', 'stormRest', 'blinkRest', 'pfRange'],
  knight: ['spearRest', 'whirlRest', 'chargeRest', 'javelins'],
  sapper: ['pouch', 'crate', 'barrageRest', 'pfRange'],
};

/** Whether the next level can be bought: yes, not with these feathers, or there is none. */
export type RowState = 'open' | 'tooPoor' | 'maxed';

/** One thing for sale. The words are ready to print. */
export interface ShopRow {
  readonly id: ShopRowId;
  readonly label: string;
  readonly desc: string;
  /** The figure held now and the one after the next level, such as `1.0 s` and `0.9 s`. */
  readonly now: string;
  readonly next: string | null;
  readonly level: number;
  readonly max: number;
  /** The price of the next level, null when there is none. */
  readonly cost: number | null;
  readonly state: RowState;
}

/** The shop as one hero sees it: the shared rows first, then the kit rows. */
export interface ShopView {
  readonly hero: CharacterKind;
  readonly feathers: number;
  readonly rows: readonly ShopRow[];
  /** The index in `rows` of the picked one. */
  readonly cursor: number;
  readonly resetCost: number;
  readonly reset: 'open' | 'tooPoor' | 'nothingToReset';
}

/** What is under the pointer. */
export type ShopTarget =
  | { readonly kind: 'row'; readonly index: number }
  | { readonly kind: 'hero'; readonly step: -1 | 1 }
  | { readonly kind: 'reset' }
  | { readonly kind: 'talents' }
  | { readonly kind: 'back' };
