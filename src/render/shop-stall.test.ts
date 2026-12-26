/**
 * The merchant's stall: what is clicked is what is drawn, every word fits its
 * place and can be read, and a frame builds no canvas it has built before.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import type { ShopTarget } from '../ui/shop-view';
import { heroBox } from './characters';
import { BUBBLE, CARD, CELL, CHEST, CONTROLS, FEET, HERO_SCALE, MAT, SIGN, STALL_H, STALL_W, middle, slotRect, tagRect, type Rect } from './shop-layout';
import { paintShopRoom } from './shop-room';
import { SMALLEST_WORDS, paintHeroSign, paintStall, stallTargetAt } from './shop-stall';
import { stallView, type StallChange } from './shop-testkit';

interface Word { readonly text: string; readonly x: number; readonly y: number; readonly size: number }

/** Every canvas made since the last test began, and every word written. */
let canvases = 0;
let words: Word[] = [];

/** A context that writes down the words it is given and takes any other call. */
function recorder(): CanvasRenderingContext2D {
  const state: Record<string, unknown> = { font: '', globalAlpha: 1 }, held: Record<string, unknown>[] = [];
  const known: Record<string, unknown> = {
    fillText: (text: string, x: number, y: number) => words.push({ text, x, y, size: Number(/(\d+)px/.exec(String(state.font))![1]) }),
    save: () => held.push({ ...state }),
    restore: () => Object.assign(state, held.pop()),
    held,
  };
  return new Proxy(state, {
    get: (_, name: string) => known[name] ?? state[name] ?? (() => undefined),
    set: (_, name: string, value) => { state[name] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
}

(globalThis as { document?: unknown }).document = {
  createElement: () => { canvases++; const ctx = recorder(); return { width: 0, height: 0, getContext: () => ctx }; },
};

beforeEach(() => { canvases = 0; words = []; });

const frame = (change: StallChange = {}, t = 1, hero = CHARACTERS[0]!): Word[] => {
  words = [];
  paintStall(recorder(), stallView(hero, change), t);
  return words;
};

/** The words written inside a rectangle. */
const inside = (all: readonly Word[], r: Rect): Word[] => all.filter((w) => w.x / CELL >= r.x && w.x / CELL <= r.x + r.w && w.y / CELL >= r.y && w.y / CELL <= r.y + r.h);
const texts = (all: readonly Word[]): string => all.map((w) => w.text.replaceAll('\u00a0', ' ')).join(' ');
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Every state of the screen that changes its words. */
const STATES: readonly StallChange[] = [
  {}, { cursor: 7 }, { feathers: 0 }, { feathers: 99999 }, { spent: { hp: 3, ward: 1, plume: 2 } },
  { reset: 'armed', resetReturns: 424 }, { moment: { kind: 'arrived', at: 0 } }, { moment: { kind: 'bought', at: 0.9 } },
];

describe('the hero on the mat', () => {
  it.each(CHARACTERS)('is big, and clear of the card and the chest: %s', (hero) => {
    const { rx, ry } = heroBox(hero), tall = 2 * ry * HERO_SCALE;
    expect(tall).toBeGreaterThan(55);
    expect(FEET.y - tall).toBeGreaterThan(CARD.y + CARD.h);
    expect(FEET.x + rx * HERO_SCALE).toBeLessThan(CHEST.x);
    expect(FEET.x - rx * HERO_SCALE).toBeGreaterThan(0);
  });

  it('has whole canvas pixels, and a mat that ends before the chest', () => {
    expect(Number.isInteger(HERO_SCALE * CELL)).toBe(true);
    expect(overlap(MAT, CHEST)).toBe(false);
  });
});

describe('the parts another screen of the room uses', () => {
  it('are a hero sign with nothing but the name on it', () => {
    paintHeroSign(recorder(), 'wizard');
    expect(texts(inside(words, SIGN))).toBe('WIZARD');
    expect(words).toHaveLength(1);
  });

  it('are a bare room that is painted once', () => {
    paintShopRoom(recorder());
    canvases = 0;
    paintShopRoom(recorder());
    expect(canvases).toBe(0);
    expect(words).toHaveLength(0);
  });
});

describe('what a click hits', () => {
  const at = (r: Rect): ShopTarget | null => stallTargetAt(middle(r).x * CELL, middle(r).y * CELL, stallView('knight'));

  it('is the item in each of the eight places, picture and tag', () => {
    for (let index = 0; index < 8; index++) {
      expect(at(slotRect(index))).toEqual({ kind: 'row', index });
      expect(at(tagRect(index))).toEqual({ kind: 'row', index });
    }
  });

  it('is each control where it is drawn, and nothing on the wall', () => {
    for (const { at: place, target } of CONTROLS) expect(at(place)).toEqual(target);
    expect(new Set(CONTROLS.map((c) => JSON.stringify(c.target))).size).toBe(5);
    expect(stallTargetAt(2, 2, stallView('knight'))).toBeNull();
  });

  it('is never two things: no places overlap, and all are on the canvas', () => {
    const places = [...Array.from({ length: 8 }, (_, i) => slotRect(i)), ...CONTROLS.map((c) => c.at)];
    places.forEach((a, i) => {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= STALL_W && a.y + a.h <= STALL_H).toBe(true);
      for (const b of places.slice(i + 1)) expect(overlap(a, b)).toBe(false);
    });
  });

  it('is only what is for sale', () => {
    const view = stallView('knight');
    const { x, y } = middle(slotRect(7));
    expect(stallTargetAt(x * CELL, y * CELL, { ...view, rows: view.rows.slice(0, 7) })).toBeNull();
  });
});

describe('the words', () => {
  it.each(CHARACTERS)('of the %s are big enough, and stay in their panel', (hero) => {
    for (const change of STATES) for (let cursor = 0; cursor < 8; cursor++) for (const w of frame({ cursor, ...change }, 1, hero)) {
      const half = (w.text.length * w.size * 0.6) / 2, x = w.x / CELL;
      const panel = [SIGN, CARD, BUBBLE].find((r) => x >= r.x && x <= r.x + r.w && w.y / CELL >= r.y && w.y / CELL <= r.y + r.h);
      expect(w.size, w.text).toBeGreaterThanOrEqual(SMALLEST_WORDS);
      expect(w.x - half, w.text).toBeGreaterThanOrEqual((panel ? panel.x + 1 : 0) * CELL);
      expect(w.x + half, w.text).toBeLessThanOrEqual((panel ? panel.x + panel.w - 1 : STALL_W) * CELL);
    }
  });

  it('give the picked item its name, its figures and its price', () => {
    const card = texts(inside(frame({ cursor: 4, spent: { spearRest: 1 } }, 1, 'knight'), CARD));
    for (const part of ['QUICK SPEAR', 'between', '12', 'ENTER', 'to buy']) expect(card).toContain(part);
  });

  it('say how many feathers are missing, and when a row is full', () => {
    expect(texts(inside(frame({ feathers: 3 }), CARD))).toContain('5 feathers short');
    const full = frame({ spent: { hp: 3 } });
    expect(texts(inside(full, CARD))).toContain('nothing left to buy');
    expect(texts(inside(full, tagRect(0)))).toBe('FULL');
  });

  it('ask at the chest before a reset', () => {
    expect(texts(inside(frame({ reset: 'open' }), CHEST))).toContain('RESET');
    expect(texts(inside(frame({ reset: 'armed' }), CHEST))).toContain('SURE?');
  });
});

describe('a frame', () => {
  it('builds nothing it has built before, whatever the clock says', () => {
    for (let t = 0; t < 12; t += 0.05) frame({ cursor: 2 }, t);
    canvases = 0;
    for (let t = 12; t < 24; t += 0.05) frame({ cursor: 2 }, t);
    expect(canvases).toBe(0);
  });

  it('hands the context back as it was given', () => {
    const ctx = recorder();
    ctx.font = '9px serif';
    ctx.globalAlpha = 0.5;
    paintStall(ctx, stallView('sapper'), 2);
    expect([ctx.font, ctx.globalAlpha]).toEqual(['9px serif', 0.5]);
  });
});
