/**
 * Marks one cell wide do not reach the screen: the canvas only ever scales
 * down, and a fractional factor deletes whole pixel rows (see CLAUDE.md,
 * Sprites). These are the hand-drawn foe stamps checked for one, as letter
 * rows, before the outline pass can hide one behind its ink.
 */

import { describe, expect, it } from 'vitest';

import { CROW_WINGS } from './crow-wings';
import { MANGE_TUFT } from './rats';

/**
 * Every filled cell of a stamp that is one cell across, as `x,y`: no filled
 * neighbour beside it, or none above or below it. Empty is the pass.
 */
function thinCells(rows: readonly string[]): string[] {
  const on = (x: number, y: number): boolean => (rows[y]?.[x] ?? '.') !== '.';
  const out: string[] = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const across = on(x - 1, y) || on(x + 1, y);
    const down = on(x, y - 1) || on(x, y + 1);
    if (!across || !down) out.push(`${x},${y}`);
  }));
  return out;
}

/** A wing stamp as a whole or a torn wing draws it: `x` is drawn only whole, `y` only torn. */
const wingAs = (rows: readonly string[], plumage: 'whole' | 'torn'): string[] =>
  rows.map((r) => r.replace(plumage === 'whole' ? /y/g : /x/g, '.'));

describe('hand-drawn foe marks are two cells across at least', () => {
  it('finds a one-cell mark when there is one', () => {
    expect(thinCells(['22', '22'])).toEqual([]);
    expect(thinCells(['2.', '32'])).toEqual(['0,0', '1,1']);
    expect(thinCells(['22', '..', '.3'])).toEqual(['0,0', '1,0', '1,2']);
  });

  it('the plague rat mange tuft', () => {
    expect(thinCells(MANGE_TUFT)).toEqual([]);
  });

  for (const position of ['level', 'flat'] as const) {
    for (const plumage of ['whole', 'torn'] as const) {
      it(`the crow's ${position} wing, ${plumage}`, () => {
        expect(thinCells(wingAs(CROW_WINGS[position].rows, plumage))).toEqual([]);
      });
    }
  }
});
