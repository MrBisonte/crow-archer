/**
 * What the merchant says, as rules on the {@link ShopView} and nothing drawn.
 *
 * The bubble has one voice at a time. A question goes first, then what just
 * happened, then what stops the player from buying, then a line on the item.
 */

import type { CharacterKind } from '../net/protocol';
import type { ShopMoment, ShopRow, ShopRowId, ShopView } from '../ui/shop-view';

/** Seconds a word on what was just done stays up. */
export const WORD_SECS = 1.8;

/** The most letters in a line of the bubble, and the most lines. */
export const LINE_LETTERS = 17;
export const MOST_LINES = 4;

const GREETING: Readonly<Record<CharacterKind, string>> = {
  archer: 'Archer. My crows know your arrows.',
  ranger: 'Ranger. I did not hear you. Good.',
  wizard: 'Wizard. Touch nothing that hums.',
  knight: 'Come closer, knight. It only bites once.',
  sapper: 'Sapper. No sparks near my feathers.',
};

const ITEM: Readonly<Record<ShopRowId, string>> = {
  hp: 'Drink. Do not ask what it was.',
  speed: 'The last owner is still running.',
  plume: 'It calls other feathers to it.',
  ward: 'It takes one blow meant for you.',
  arrows: 'More room, fewer long walks.',
  restore: 'Tied by hand. Mostly straight.',
  tools: 'Keep it dry. Keep it far from me.',
  pfRange: 'A longer stick wins the argument.',
  spearRest: 'A quick arm keeps you alive.',
  whirlRest: 'Spin, breathe, spin again.',
  chargeRest: 'Blow it, then run at them.',
  javelins: 'Throw one. Keep the others.',
  focusRest: 'Look into it. It looks back.',
  stormRest: 'It has been angry since autumn.',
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
function rowLine(row: ShopRow, view: ShopView): string {
  if (row.state === 'maxed') return 'You have all I can sell of that.';
  if (row.state === 'tooPoor') return `Come back with ${(row.cost ?? 0) - view.feathers} more feathers.`;
  return itemLine(row.id, view.hero);
}

/** What was said to what just happened, null when it is not news any more. */
function momentLine(view: ShopView, now: number): string | null {
  const moment = view.moment;
  if (!moment) return null;
  switch (moment.kind) {
    // The greeting stays until the player picks something.
    case 'arrived': return GREETING[view.hero];
    case 'bought': return fresh(moment, now) ? 'It is yours now. It knows.' : null;
    case 'reset': return fresh(moment, now) ? 'All mine again. Choose better.' : null;
    case 'refused': return fresh(moment, now) ? refusal(view) : null;
  }
}

/**
 * Why a press was refused, null when the picked row gives the reason itself. A
 * row that can be bought refuses nothing, so there it was the reset.
 */
function refusal({ rows, cursor, reset, resetCost }: ShopView): string | null {
  if (rows[cursor]?.state !== 'open') return null;
  switch (reset) {
    case 'nothingToReset': return 'You bought nothing. I owe you nothing.';
    case 'tooPoor': return `I take ${resetCost} feathers for that.`;
    case 'open':
    case 'armed': return null;
  }
}

/** The question before a reset: what comes back, or what it costs a hero who spent less than her price. */
function resetLine({ resetReturns: back, resetCost }: ShopView): string {
  if (back < 0) return `It costs you ${-back} more. All the same?`;
  return `${back} feathers back. I keep ${resetCost}. Sure?`;
}

/** What the merchant says now. */
export function speech(view: ShopView, now: number): string {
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
