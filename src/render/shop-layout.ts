/**
 * Where everything of the stall is, in cells.
 *
 * The one home of the shop's geometry: the painters draw these rectangles and
 * {@link targetAt} is asked about the same ones, so a thing is clicked where
 * it is seen.
 */

import type { ShopTarget } from '../ui/shop-view';

/** Canvas pixels per cell, and the stall in cells: 440 x 276 fills the 1760 x 1104 canvas. */
export const CELL = 4;
export const STALL_W = 440;
export const STALL_H = 276;

/** A rectangle in cells. */
export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** The middle of a rectangle. */
export const middle = (r: Rect): { readonly x: number; readonly y: number } => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Whether a point in cells is on a rectangle. */
export const holds = (r: Rect, x: number, y: number): boolean => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/** The sign with the hero's name and the purse, and the two arrows on it. */
export const SIGN = rect(8, 8, 108, 36);
export const PREV_HERO = rect(10, 10, 20, 20);
export const NEXT_HERO = rect(94, 10, 20, 20);

/** The card of the picked item. */
export const CARD = rect(8, 50, 108, 112);

/** The hero's mat, and the line their feet stand on. */
export const MAT = rect(4, 247, 70, 18);
export const FEET = { x: 35, y: 258 } as const;

/** Cells to one pixel of the hero. The stall is 4 canvas pixels a cell, so a hero's pixel is 6 whole ones. */
export const HERO_SCALE = 1.5;

/** The chest that takes everything back, with its words under it. */
export const CHEST = rect(74, 204, 48, 68);

/** The shelves: the case, and the height of each board. */
export const CASE = rect(134, 40, 188, 160);
export const BOARDS = [98, 168] as const;
export const PER_BOARD = 4;

/** The top of the counter, and the front of it down to the floor. */
export const COUNTER_Y = 196;
export const FRONT = rect(130, 205, 310, 36);
export const BANNER = rect(142, 200, 64, 26);

/** The two signs that hang from the counter. */
export const BACK_SIGN = rect(222, 214, 62, 18);
export const TALENTS_SIGN = rect(332, 214, 88, 34);

/** What the merchant says, and where they stand: the middle of the hood and the counter. */
export const BUBBLE = rect(342, 46, 94, 50);
export const KEEPER = { x: 384, y: COUNTER_Y } as const;
export const LAMP = { x: 331, y: 54 } as const;

/** From the top of a slot to the board its item stands on. */
export const SLOT_BOARD = 44;

/** The place of the item at `index`: the item over its board and the tag under it. */
export function slotRect(index: number): Rect {
  const board = BOARDS[Math.floor(index / PER_BOARD)] ?? BOARDS[BOARDS.length - 1]!;
  return rect(139 + (index % PER_BOARD) * 45, board - SLOT_BOARD, 44, 64);
}

/** The price tag of the item at `index`. */
export function tagRect(index: number): Rect {
  const s = slotRect(index);
  return rect(s.x + 6, s.y + 46, 32, 18);
}

/** Everything but the items that can be clicked. */
export const CONTROLS: readonly { readonly at: Rect; readonly target: ShopTarget }[] = [
  { at: PREV_HERO, target: { kind: 'hero', step: -1 } },
  { at: NEXT_HERO, target: { kind: 'hero', step: 1 } },
  { at: CHEST, target: { kind: 'reset' } },
  { at: TALENTS_SIGN, target: { kind: 'talents' } },
  { at: BACK_SIGN, target: { kind: 'back' } },
];

/** What is at a point in cells, with `rows` items on the shelves. */
export function targetAt(x: number, y: number, rows: number): ShopTarget | null {
  for (let index = 0; index < rows; index++) if (holds(slotRect(index), x, y)) return { kind: 'row', index };
  return CONTROLS.find((c) => holds(c.at, x, y))?.target ?? null;
}
