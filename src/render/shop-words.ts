/**
 * What the merchant says, as rules on the {@link StallView} and nothing drawn.
 *
 * The bubble has one voice at a time. A question goes first, then what just
 * happened, then what stops the player from buying, then a line on the item.
 */

import type { CharacterKind } from '../net/protocol';
import type { ShopRow, ShopRowId, ShopView } from '../ui/shop-view';

/** What just happened at the stall, at `at` seconds of the clock the painter is given. */
export interface ShopMoment {
  readonly kind: 'arrived' | 'bought' | 'refused' | 'reset';
  readonly at: number;
}

/** The shop as the stall shows it. Without the two extra facts the merchant only speaks of the items. */
export interface StallView extends ShopView {
  readonly moment?: ShopMoment | null;
  /** The feathers a reset puts back in the purse, its price taken off. */
  readonly resetReturns?: number;
}

/** Seconds a word on what was just done stays up. */
export const WORD_SECS = 1.8;

/** The most letters in a line of the bubble, and the most lines. */
export const LINE_LETTERS = 17;
export const MOST_LINES = 4;

const GREETING: Readonly<Record<CharacterKind, string>> = {
  archer: 'Archer! Mind the arrows on the shelf.',
  ranger: 'Ranger. You move quietly. Good.',
  wizard: 'Wizard! Touch nothing that hums.',
  knight: 'Steel for you, knight?',
  sapper: 'Sapper! No sparks near the shelf.',
};

const ITEM: Readonly<Record<ShopRowId, string>> = {
  hp: 'Drink. Live a little longer.',
  speed: 'Worn once, by a very fast man.',
  plume: 'It calls other feathers to it.',
  ward: 'One free hit. Every single run.',
  arrows: 'More room, fewer long walks.',
  restore: 'Tied by hand. Mostly straight.',
  tools: 'Keep it dry. Keep it far from me.',
  pfRange: 'A longer stick wins the argument.',
  spearRest: 'A quick arm keeps you alive.',
  whirlRest: 'Spin, breathe, spin again.',
  chargeRest: 'Blow it, then run at them.',
  javelins: 'Throw one. Keep the others.',
  focusRest: 'Look into it. Think of nothing.',
  stormRest: 'Shake well. Stand well back.',
  blinkRest: 'A little time, slightly used.',
  pouch: 'Deep pockets for a loud trade.',
  crate: 'Do not ask who packed it.',
  barrageRest: 'A short cord for short tempers.',
};

/** The lines that differ because the thing on the shelf does. */
const HERO_ITEM: Partial<Record<CharacterKind, Partial<Record<ShopRowId, string>>>> = {
  ranger: { tools: 'It holds one more than it should.' },
  wizard: { pfRange: 'It also sweeps, if you must.' },
};

/** The line on an item, for the hero who looks at it. */
export const itemLine = (id: ShopRowId, hero: CharacterKind): string => HERO_ITEM[hero]?.[id] ?? ITEM[id];

/** Whether `moment` is still news at `now`. */
const fresh = (moment: ShopMoment, now: number): boolean => now >= moment.at && now - moment.at < WORD_SECS;

/** What is said of the picked row when nothing just happened. */
function rowLine(row: ShopRow, view: StallView): string {
  if (row.state === 'maxed') return 'You have all I can sell of that.';
  if (row.state === 'tooPoor') return `Come back with ${(row.cost ?? 0) - view.feathers} more feathers.`;
  return itemLine(row.id, view.hero);
}

/** What was said to what just happened, null when it is not news any more. */
function momentLine(view: StallView, now: number): string | null {
  const moment = view.moment;
  if (!moment) return null;
  switch (moment.kind) {
    // The greeting stays until the player picks something.
    case 'arrived': return GREETING[view.hero];
    case 'bought': return fresh(moment, now) ? 'A fine choice. It is yours.' : null;
    case 'reset': return fresh(moment, now) ? 'All back on the shelf. As new.' : null;
    // The reason the row gives is the answer to a refusal.
    case 'refused': return null;
  }
}

/** The question before a reset. */
function resetLine(view: StallView): string {
  const back = view.resetReturns;
  return back === undefined ? `All of it back, less ${view.resetCost} for me. Sure?` : `${back} feathers back. I keep ${view.resetCost}. Sure?`;
}

/** What the merchant says now. */
export function speech(view: StallView, now: number): string {
  if (view.reset === 'armed') return resetLine(view);
  const row = view.rows[view.cursor];
  return momentLine(view, now) ?? (row ? rowLine(row, view) : GREETING[view.hero]);
}

/** Words broken into lines of at most `letters`. A longer word gets a line of its own. */
export function wrapWords(text: string, letters: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= letters) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}
