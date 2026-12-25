import { describe, expect, it } from 'vitest';
import { meetingPoint } from './lead-shot';

const FROM = { x: 0, y: 0 };
const AT = { x: 180, y: 0 };
const SHOT = 380;
const LONG = 5;

describe('meetingPoint', () => {
  it('is where the target stands when it stands still', () => {
    const at = meetingPoint(FROM, AT, { x: 0, y: 0 }, SHOT, LONG);
    expect({ x: at.x, y: at.y }).toEqual(AT);
    expect(at.secs).toBeCloseTo(180 / SHOT, 9);
  });

  it('is where the shot and a running target are at the same moment, whichever way it runs', () => {
    for (let i = 0; i < 16; i++) {
      const way = (i / 16) * 2 * Math.PI;
      const v = { x: Math.cos(way) * 200, y: Math.sin(way) * 200 };
      const at = meetingPoint(FROM, AT, v, SHOT, LONG);
      expect(at.x, 'running at ' + way).toBeCloseTo(AT.x + v.x * at.secs, 6);
      expect(at.y, 'running at ' + way).toBeCloseTo(AT.y + v.y * at.secs, 6);
      expect(Math.hypot(at.x, at.y), 'running at ' + way).toBeCloseTo(SHOT * at.secs, 6);
    }
  });

  it('looks no further ahead than it is told to', () => {
    const at = meetingPoint(FROM, AT, { x: 200, y: 0 }, 220, 0.5);
    expect(at.secs).toBe(0.5);
    expect(at.x).toBeCloseTo(AT.x + 100, 6);
  });

  it('is where the target is now when it cannot be caught, a blink included', () => {
    for (const speed of [SHOT, 9000]) {
      const at = meetingPoint(FROM, AT, { x: 0, y: speed }, SHOT, LONG);
      expect({ x: at.x, y: at.y }, 'speed ' + speed).toEqual(AT);
    }
  });

  it('is finite from on top of the target', () => {
    const at = meetingPoint(AT, AT, { x: 0, y: 200 }, SHOT, LONG);
    expect(Number.isFinite(at.x + at.y + at.secs)).toBe(true);
  });
});
