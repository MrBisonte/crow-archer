/** Test helpers for the merchant's stall: a view from the real rules, with what a test needs to change. Used only by tests. */

import type { CharacterKind } from '../net/protocol';
import { NO_UPGRADES, type UpgradeLevels } from '../sim/upgrades';
import { shopView, type ShopView } from '../ui/shop-view';

/** What a test changes: the purse, the levels bought, and any field of the view. */
export interface StallChange extends Partial<ShopView> { readonly spent?: Partial<UpgradeLevels> }

/** The stall as `hero` sees it with 200 feathers and nothing bought, changed by `change`. */
export function stallView(hero: CharacterKind, change: StallChange = {}): ShopView {
  const { spent = {}, feathers = 200, cursor = 0, ...rest } = change;
  const progress = { feathers, levels: { ...NO_UPGRADES, ...spent } };
  return { ...shopView({ hero, progress, cursor, pressed: 'no', moment: null, baseOf: () => 6 }), ...rest };
}
