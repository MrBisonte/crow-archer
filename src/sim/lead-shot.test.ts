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

  it('is as far ahead as it may look when a faster target gets away', () => {
    for (const v of [{ x: 0, y: 500 }, { x: 500, y: 0 }, { x: 0, y: SHOT }, { x: SHOT, y: 0 }]) {
      const at = meetingPoint(FROM, AT, v, SHOT, 1);
      expect(at, JSON.stringify(v)).toEqual({ x: AT.x + v.x, y: AT.y + v.y, secs: 1 });
    }
  });

  it('meets a faster target that runs at the shot', () => {
    for (const speed of [SHOT, 500]) {
      const at = meetingPoint(FROM, AT, { x: -speed, y: 0 }, SHOT, LONG);
      expect(at.secs, 'speed ' + speed).toBeCloseTo(180 / (SHOT + speed), 9);
    }
  });

  it('is right here from on top of the target', () => {
    expect(meetingPoint(AT, AT, { x: 0, y: 200 }, SHOT, LONG)).toEqual({ ...AT, secs: 0 });
  });
});
