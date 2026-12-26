import { describe, expect, it } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { FirstRunHints, HINT_SECS } from '../sim/first-run-hints';
import { soloKeys } from '../ui/hero-hooks';
import { paintKeyHints } from './key-hints';

const VIEW = { w: 1320, top: 36, bottom: 828 };

interface Word { readonly text: string; readonly x: number; readonly y: number; readonly alpha: number }
interface Box { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

/** Paints one frame on a canvas that only notes what it was asked for. */
function painted(hints: FirstRunHints, hero: (typeof CHARACTERS)[number], x: number, y: number): { words: Word[]; box: Box } {
  const words: Word[] = [];
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const ctx = {
    globalAlpha: 1, font: '', fillStyle: '', textAlign: '', textBaseline: '',
    save() {}, restore() {},
    measureText: (text: string) => ({ width: text.length * 14.4 }),
    fillText(text: string, tx: number, ty: number) { words.push({ text, x: tx, y: ty, alpha: ctx.globalAlpha }); },
    fillRect(rx: number, ry: number, w: number, h: number) {
      box.x0 = Math.min(box.x0, rx); box.y0 = Math.min(box.y0, ry);
      box.x1 = Math.max(box.x1, rx + w); box.y1 = Math.max(box.y1, ry + h);
    },
  };
  paintKeyHints(ctx as unknown as CanvasRenderingContext2D, hints, soloKeys(hero, { snipe: 'Shift', net: 'q' }), { x, y }, VIEW);
  return { words, box };
}

/** The hints with `n` steps gone by. */
function at(n: number): FirstRunHints {
  const hints = new FirstRunHints(true);
  for (let i = 0; i < n; i++) hints.tick(HINT_SECS);
  return hints;
}

describe('the key hints on screen', () => {
  it('puts each walking key on the side it walks to', () => {
    const { words } = painted(at(0), 'archer', 600, 400);
    const key = (text: string): Word => words.find((w) => w.text === text)!;
    expect(key('W').x).toBe(600);
    expect(key('S').x).toBe(600);
    expect(key('W').y).toBeLessThan(key('A').y);
    expect(key('S').y).toBeGreaterThan(key('A').y);
    expect(key('A').x).toBeLessThan(600);
    expect(key('D').x).toBeGreaterThan(600);
    expect(key('A').y).toBe(key('D').y);
  });

  it('dims the key that was used and leaves the rest', () => {
    const hints = at(0);
    hints.did('right');
    const { words } = painted(hints, 'archer', 600, 400);
    const alpha = Object.fromEntries(words.map((w) => [w.text, w.alpha]));
    expect(alpha.D).toBeLessThan(0.7);
    expect([alpha.W, alpha.A, alpha.S]).toEqual([1, 1, 1]);
  });

  it('names both buttons, attack on the left, and dims the one used', () => {
    const hints = at(1);
    hints.did('attack');
    const [attack, special] = painted(hints, 'wizard', 600, 400).words as [Word, Word];
    expect([attack.text, special.text]).toEqual(['ATTACK', 'STORM']);
    expect(attack.x).toBeLessThan(special.x);
    expect(attack.alpha).toBeLessThan(special.alpha);
  });

  it('says HOLD for an ability that winds up, and names the ranger\'s net', () => {
    const says = (hero: (typeof CHARACTERS)[number]): string[] => painted(at(2), hero, 600, 400).words.map((w) => w.text);
    expect(says('archer')).toEqual(['HOLD', 'SHIFT', 'POWER SHOT']);
    expect(says('wizard')).toEqual(['SHIFT', 'BLINK']);
    expect(says('ranger')).toEqual(['HOLD', 'Q', 'NET']);
  });

  it('names the space bar, which has no letter to show', () => {
    const space = { snipe: ' ', net: ' ' };
    expect([soloKeys('ranger', space).third.key, soloKeys('knight', space).third.key]).toEqual(['SPACE', 'SPACE']);
  });

  it('stays on the arena for every hero, step and corner', () => {
    for (const hero of CHARACTERS) {
      for (const step of [0, 1, 2]) {
        for (const x of [40, 660, VIEW.w - 40]) {
          for (const y of [VIEW.top + 40, 400, VIEW.bottom - 40]) {
            const { box } = painted(at(step), hero, x, y);
            const where = `${hero} step ${step} at ${x},${y}`;
            expect(box.x0, where).toBeGreaterThanOrEqual(0);
            expect(box.x1, where).toBeLessThanOrEqual(VIEW.w);
            expect(box.y0, where).toBeGreaterThanOrEqual(VIEW.top);
            expect(box.y1, where).toBeLessThanOrEqual(VIEW.bottom);
          }
        }
      }
    }
  });

  it('paints nothing when there is nothing left to teach', () => {
    expect(painted(new FirstRunHints(false), 'archer', 600, 400).words).toEqual([]);
  });
});
