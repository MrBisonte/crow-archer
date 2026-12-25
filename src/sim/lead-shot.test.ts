import { describe, expect, it } from 'vitest';
import { leadHeading } from './lead-shot';

const FROM = { x: 0, y: 0 };
const AT = { x: 180, y: 0 };
const SHOT = 380;

/** The closest a shot on `heading` comes to a target that keeps its velocity. */
function nearestPass(heading: number, at: { x: number; y: number }, v: { x: number; y: number }): number {
  let best = Infinity;
  for (let t = 0; t < 3; t += 1 / 600) {
    const x = Math.cos(heading) * SHOT * t - (at.x + v.x * t);
    const y = Math.sin(heading) * SHOT * t - (at.y + v.y * t);
    best = Math.min(best, Math.hypot(x, y));
  }
  return best;
}

describe('leadHeading', () => {
  it('aims straight at a target that stands still', () => {
    expect(leadHeading(FROM, AT, { x: 0, y: 0 }, SHOT, 1)).toBe(0);
  });

  it('meets a target that keeps running, whichever way it runs', () => {
    for (let i = 0; i < 16; i++) {
      const way = (i / 16) * 2 * Math.PI;
      const v = { x: Math.cos(way) * 200, y: Math.sin(way) * 200 };
      expect(nearestPass(leadHeading(FROM, AT, v, SHOT, 1), AT, v), 'running at ' + way).toBeLessThan(1);
    }
  });

  it('aims where the target is now when the lead is zero', () => {
    expect(leadHeading(FROM, AT, { x: 0, y: 200 }, SHOT, 0)).toBe(0);
  });

  it('aims part of the way ahead when the lead is a fraction', () => {
    const v = { x: 0, y: 200 };
    const full = leadHeading(FROM, AT, v, SHOT, 1);
    const half = leadHeading(FROM, AT, v, SHOT, 0.5);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(full);
  });

  it('aims straight at a target the shot cannot catch, a blink included', () => {
    for (const speed of [SHOT, 9000]) {
      expect(leadHeading(FROM, AT, { x: 0, y: speed }, SHOT, 1), 'speed ' + speed).toBe(0);
    }
  });

  it('gives a finite heading from on top of the target', () => {
    expect(Number.isFinite(leadHeading(AT, AT, { x: 0, y: 200 }, SHOT, 1))).toBe(true);
  });
});
