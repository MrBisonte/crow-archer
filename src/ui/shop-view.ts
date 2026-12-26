/**
 * What the upgrade shop shows and what a player can point at in it.
 *
 * The rules (`src/sim/upgrades.ts`) and the screen (`src/render/shop-*.ts`)
 * meet here and nowhere else: the game fills a {@link ShopView}, the screen
 * draws it, and a click comes back as a {@link ShopTarget}.
 */

import type { CharacterKind } from '../net/protocol';
import {
  RESET_COST, UPGRADES, resetHero, levelOf, maxLevel, nextCost, rowsFor, statValue,
  type Progress, type StatId, type UpgradeId as ShopRowId, type UpgradeLevels,
} from '../sim/upgrades';

export { KIT_ROWS } from '../sim/upgrades';
export type { KitRowId, SharedRowId, UpgradeId as ShopRowId } from '../sim/upgrades';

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

/** What the merchant reacts to, and when it happened on the clock the screen is drawn with, in seconds. */
export interface ShopMoment {
  readonly kind: 'arrived' | 'bought' | 'refused' | 'reset';
  readonly at: number;
}

/** The shop as one hero sees it: the shared rows first, then the kit rows. */
export interface ShopView {
  readonly hero: CharacterKind;
  readonly feathers: number;
  readonly rows: readonly ShopRow[];
  /** The index in `rows` of the picked one. */
  readonly cursor: number;
  readonly resetCost: number;
  /** `armed` is after a first press: the next one resets. */
  readonly reset: 'open' | 'armed' | 'tooPoor' | 'nothingToReset';
  /**
   * How much the wallet changes by a reset, the price taken off. Below zero
   * when the hero spent less than the price, and 0 when no reset can be done.
   */
  readonly resetReturns: number;
  /** The last thing that happened, or null once the cursor has moved. */
  readonly moment: ShopMoment | null;
}

/** What is under the pointer. */
export type ShopTarget =
  | { readonly kind: 'row'; readonly index: number }
  | { readonly kind: 'hero'; readonly step: -1 | 1 }
  | { readonly kind: 'reset' }
  | { readonly kind: 'talents' }
  | { readonly kind: 'back' };

/** Everything {@link shopView} reads. */
export interface ShopInput {
  readonly hero: CharacterKind;
  readonly progress: Progress;
  readonly cursor: number;
  /** Whether the reset was pressed once already. */
  readonly pressed: 'once' | 'no';
  readonly moment: ShopMoment | null;
  /** The figure a row starts from, before any level. */
  readonly baseOf: (id: StatId) => number;
}

/** The shop as `hero` sees it, ready to draw. */
export function shopView(input: ShopInput): ShopView {
  const { hero, progress } = input;
  const reset = resetHero(progress);
  return {
    hero,
    feathers: progress.feathers,
    rows: rowsFor(hero).map((id) => shopRow(id, progress, input.baseOf)),
    cursor: input.cursor,
    resetCost: RESET_COST,
    reset: reset.kind !== 'reset' ? reset.kind : input.pressed === 'once' ? 'armed' : 'open',
    resetReturns: reset.kind === 'reset' ? reset.progress.feathers - progress.feathers : 0,
    moment: input.moment,
  };
}

function shopRow(id: ShopRowId, { feathers, levels }: Progress, baseOf: ShopInput['baseOf']): ShopRow {
  const { label, desc } = UPGRADES[id];
  const level = levelOf(levels, id), cost = nextCost(levels, id);
  const figureAt = (n: number): string => figure(id, { ...levels, [id]: n }, baseOf);
  return {
    id, label, desc, level, cost,
    max: maxLevel(id),
    now: figureAt(level),
    next: cost === null ? null : figureAt(level + 1),
    state: cost === null ? 'maxed' : feathers < cost ? 'tooPoor' : 'open',
  };
}

/** How a figure is written. A row that is not here is a plain count. */
const UNITS: Partial<Record<StatId, (value: number) => string>> = {
  plume: (v) => `+${Math.round((v - 1) * 100)}%`,
  pfRange: (v) => `${v} px`,
  spearRest: seconds, whirlRest: seconds, chargeRest: seconds,
  focusRest: seconds, stormRest: seconds, blinkRest: seconds, barrageRest: seconds,
};

function seconds(value: number): string {
  return `${value.toFixed(1)} s`;
}

function figure(id: ShopRowId, levels: UpgradeLevels, baseOf: ShopInput['baseOf']): string {
  if (id === 'ward') return levelOf(levels, id) > 0 ? 'shield' : 'no shield';
  const value = statValue(levels, id, baseOf(id));
  return UNITS[id]?.(value) ?? String(value);
}
