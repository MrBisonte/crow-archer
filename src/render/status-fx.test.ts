/** Ice, poison, the halo and the ring: they fit what they go round, and they are drawn in cells. */
import { describe, expect, it } from 'vitest';

import { arcPoints, blocks } from './cell-plot';
import { hazePoints, iceGrid, paintHalo, paintShockRing, paintStand } from './status-fx';

/** A context that keeps the square marks it is given. */
function recorder(): { ctx: CanvasRenderingContext2D; marks: { x: number; y: number; w: number }[] } {
  const marks: { x: number; y: number; w: number }[] = [];
  const ctx = {
    globalAlpha: 1, fillStyle: '', beginPath: () => {}, fill: () => {},
    rect: (x: number, y: number, w: number) => { marks.push({ x, y, w }); },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, marks };
}

const farthest = (marks: readonly { x: number; y: number; w: number }[]): number =>
  Math.max(...marks.map((m) => Math.hypot(m.x + m.w / 2, m.y + m.w / 2)));

describe('cells round a circle', () => {
  it('leave no gap and stay on the circle', () => {
    const pts = arcPoints(0, 0, 40);
    pts.forEach((p, i) => {
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(40, 6);
      if (i > 0) expect(Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y)).toBeLessThanOrEqual(1.5);
    });
  });

  it('refuse a mark one cell wide', () => {
    expect(() => blocks(recorder().ctx, [{ x: 0, y: 0 }], 1, '#fff')).toThrow(/THIN/);
  });
});

describe('what is left of a LAST STAND', () => {
  const marksOf = (surge: number, safe: number) => {
    const { ctx, marks } = recorder();
    paintStand(ctx, 0, 0, { surge, safe });
    return marks;
  };

  it('empties the ring with the surge', () => {
    const wide = (surge: number): number => marksOf(surge, 0).filter((m) => m.w === 3).length;
    expect(wide(0.5) / wide(1)).toBeCloseTo(0.5, 1);
    expect(marksOf(0, 0)).toEqual([]);
  });

  it('shows the safe seconds with a surge or without, and blinks at their end', () => {
    expect(farthest(marksOf(0, 2))).toBeGreaterThan(37);
    expect(farthest(marksOf(1, 2))).toBeGreaterThan(37);
    const blink = [0.45, 0.4, 0.3, 0.2, 0.1, 0.05].map((safe) => marksOf(0, safe).length > 0);
    expect(new Set(blink)).toEqual(new Set([true, false]));
  });

  it('stays clear of the body', () => {
    expect(Math.min(...marksOf(1, 2).map((m) => Math.hypot(m.x + m.w / 2, m.y + m.w / 2)))).toBeGreaterThan(30);
  });
});

describe('the ring of an area effect', () => {
  it('has its edge on the radius it is given, at every age', () => {
    for (const age of [0, 0.4, 0.9]) {
      const { ctx, marks } = recorder();
      paintShockRing(ctx, { x: 0, y: 0, radius: 72, age, colour: '#fff' });
      expect(Math.abs(farthest(marks) - 72), `at ${age}`).toBeLessThan(1.5);
      expect(marks.every((m) => Number.isInteger(m.x) && Number.isInteger(m.y))).toBe(true);
      expect(ctx.globalAlpha).toBe(1);
    }
  });
});

describe('the shield', () => {
  it('goes all the way round, or covers only the side it guards', () => {
    const all = recorder(), guard = recorder();
    paintHalo(all.ctx, 0, 0, 25, 1);
    paintHalo(guard.ctx, 0, 0, 25, 1, { from: -1, to: 1 });
    expect(Math.min(...all.marks.map((m) => m.x))).toBeLessThan(-20);
    expect(Math.min(...guard.marks.map((m) => m.x))).toBeGreaterThan(8);
  });
});

describe('ice and poison', () => {
  it('ice is as big as the body it shuts in, and keeps its outline whole', () => {
    for (const [rx, ry] of [[8, 13], [16, 25], [30, 20]] as const) {
      const g = iceGrid(rx, ry), rows = g.flatMap((r, y) => (r.some(Boolean) ? [y] : []));
      const cols = g[0]!.flatMap((_, x) => (g.some((r) => r[x]) ? [x] : []));
      expect(rows.length).toBeGreaterThanOrEqual(ry * 2 - 1);
      expect(cols.length).toBeGreaterThanOrEqual(rx * 2 - 1);
      expect(rows[0]).toBeGreaterThan(0);
      expect(rows.at(-1)).toBeLessThan(g.length - 1);
    }
  });

  it('poison stays on the body', () => {
    const box = { cy: -8, rx: 12, ry: 20 };
    for (const beat of [0, 1])
      for (const p of hazePoints(box, beat)) expect(((p.x / 12) ** 2) + (((p.y + 8) / 20) ** 2)).toBeLessThanOrEqual(1);
    expect(hazePoints(box, 0)).not.toEqual(hazePoints(box, 1));
  });

  it('poison reaches the edge of the body on both of its beats', () => {
    for (const box of [{ cy: 0, rx: 13, ry: 25 }, { cy: -8, rx: 12, ry: 20 }]) {
      const [a, b] = [0, 1].map((beat) => hazePoints(box, beat).filter((p) => Math.hypot(p.x / box.rx, (p.y - box.cy) / box.ry) > 0.75).length);
      expect(b).toBeGreaterThan(a! / 2);
      expect(a).toBeGreaterThan(b! / 2);
    }
  });
});
