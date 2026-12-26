/** Aiming marks: a reach is drawn at the reach, a line fades, and nothing is one cell wide. */
import { describe, expect, it } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { crossPoints, paintAimLine, paintReach, paintRefusal, paintReticle, type ReticleState } from './aim-marks';

interface Mark { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly alpha: number }

/** A context that keeps every square it is given, and refuses anything smooth. */
function recorder(alpha = 1): { ctx: CanvasRenderingContext2D; marks: Mark[] } {
  const marks: Mark[] = [], held: number[] = [];
  const ctx = {
    globalAlpha: alpha, fillStyle: '', beginPath() {}, fill() {}, translate() {},
    save() { held.push(ctx.globalAlpha); }, restore() { ctx.globalAlpha = held.pop()!; },
    rect(x: number, y: number, w: number, h: number) { marks.push({ x, y, w, h, alpha: ctx.globalAlpha }); },
    fillRect(x: number, y: number, w: number, h: number) { ctx.rect(x, y, w, h); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, marks };
}

const edge = (marks: readonly Mark[]): number => Math.max(...marks.map((m) => Math.hypot(m.x + m.w / 2, m.y + m.h / 2) + m.w / 2));
const READY: ReticleState = { aim: 0.6, t: 1, blast: 90, magazine: { kind: 'ready', left: 2, of: 4 } };

describe('the ring of a reach', () => {
  it('ends on the reach it is given, whole or dashed', () => {
    for (const r of [28, 90, 220]) for (const look of ['whole', 'dashed'] as const) {
      const { ctx, marks } = recorder();
      paintReach(ctx, 0, 0, r, '#fff', look);
      expect(Math.abs(edge(marks) - r), `${look} ${r}`).toBeLessThan(1);
    }
  });

  it('leaves gaps when dashed, and moves them as it crawls', () => {
    const [whole, still, moved] = [['whole', 0], ['dashed', 0], ['dashed', 2]].map(([look, crawl]) => {
      const { ctx, marks } = recorder();
      paintReach(ctx, 0, 0, 90, '#fff', look as 'whole' | 'dashed', crawl as number);
      return marks;
    });
    expect(still!.length).toBeLessThan(whole!.length * 0.6);
    expect(moved).not.toEqual(still);
  });
});

describe('the aim line', () => {
  it('fades toward its far end and hands the alpha back', () => {
    const { ctx, marks } = recorder(0.8);
    paintAimLine(ctx, { x: 0, y: 0 }, { x: 110, y: 0 }, '#fff');
    expect(marks.at(-1)!.alpha).toBeLessThan(marks[0]!.alpha / 3);
    expect(marks[0]!.alpha).toBeLessThanOrEqual(0.8);
    expect(ctx.globalAlpha).toBe(0.8);
  });
});

describe('a reticle', () => {
  it.each(CHARACTERS)('of the %s is drawn on whole pixels, two or more across', (hero) => {
    const { ctx, marks } = recorder();
    paintReticle(ctx, hero, 100.4, 50.6, READY);
    expect(marks.length).toBeGreaterThan(10);
    for (const m of marks) {
      expect(Math.min(m.w, m.h)).toBeGreaterThanOrEqual(2);
      expect([m.x, m.y].every(Number.isInteger)).toBe(true);
    }
    expect(ctx.globalAlpha).toBe(1);
  });

  it('of the sapper rings the blast at its own size', () => {
    const { ctx, marks } = recorder();
    paintReticle(ctx, 'sapper', 0, 0, READY);
    expect(Math.abs(edge(marks) - 90)).toBeLessThan(1);
  });

  it('of the knight points along the aim', () => {
    const tip = (aim: number): number => {
      const { ctx, marks } = recorder();
      paintReticle(ctx, 'knight', 0, 0, { ...READY, aim });
      // The head is wider than the shaft, so the marks lean the way it points.
      return marks.reduce((sum, m) => sum + m.x + m.w / 2, 0);
    };
    expect(tip(0)).toBeGreaterThan(0);
    expect(tip(Math.PI)).toBeLessThan(0);
  });

  it('of the ranger shows a block per volley, then an arc that winds', () => {
    const blocksOf = (magazine: ReticleState['magazine']): number => {
      const { ctx, marks } = recorder();
      paintReticle(ctx, 'ranger', 0, 0, { ...READY, magazine });
      return magazine.kind === 'ready' ? marks.filter((m) => m.h === 4 && m.w === 3).length : marks.length;
    };
    expect(blocksOf({ kind: 'ready', left: 1, of: 4 })).toBe(4);
    expect(blocksOf({ kind: 'winding', done: 0.9 })).toBeGreaterThan(blocksOf({ kind: 'winding', done: 0.2 }));
  });

  it('turns red round a refused press, and lets it fade', () => {
    const { ctx, marks } = recorder();
    paintRefusal(ctx, 0, 0, 0.25);
    expect(marks[0]!.alpha).toBe(0.25);
    expect(crossPoints(0, 0, 5, 11)).toHaveLength(28);
  });
});
