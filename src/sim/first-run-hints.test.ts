import { describe, expect, it } from 'vitest';

import { BEAT_SECS, FirstRunHints, HINT_SECS, type Lesson } from './first-run-hints';

const WALK: readonly Lesson[] = ['up', 'left', 'down', 'right'];
const all = (hints: FirstRunHints, ...lessons: readonly Lesson[]): void => lessons.forEach((l) => hints.did(l));

describe('the hints of a first run', () => {
  it('dims a direction once walked, and keeps the others lit', () => {
    const hints = new FirstRunHints(true);
    hints.did('right');
    expect(hints.step()).toBe('walk');
    expect(WALK.filter((l) => hints.used(l))).toEqual(['right']);
  });

  it('shows walking, then the mouse, then the third ability, then nothing', () => {
    const hints = new FirstRunHints(true);
    all(hints, ...WALK);
    hints.tick(BEAT_SECS);
    expect(hints.step()).toBe('mouse');
    all(hints, 'special', 'attack');
    hints.tick(BEAT_SECS);
    expect(hints.step()).toBe('third');
    hints.did('third');
    hints.tick(BEAT_SECS);
    expect(hints.step()).toBeNull();
  });

  it('leaves the last key up, dimmed, for a beat', () => {
    const hints = new FirstRunHints(true);
    all(hints, ...WALK);
    hints.tick(BEAT_SECS / 2);
    expect(hints.step()).toBe('walk');
    expect(WALK.every((l) => hints.used(l))).toBe(true);
  });

  it('counts the time from the last new key, not from a repeated one', () => {
    const hints = new FirstRunHints(true);
    hints.tick(HINT_SECS - 0.1);
    hints.did('right');
    hints.tick(HINT_SECS - 0.1);
    expect(hints.step()).toBe('walk');
    hints.did('right');
    hints.tick(0.2);
    expect(hints.step()).toBe('mouse');
  });

  it('dims what was done before its step, without stretching the step on screen', () => {
    const hints = new FirstRunHints(true);
    hints.tick(HINT_SECS - 0.1);
    hints.did('attack');
    hints.tick(0.2);
    expect(hints.step()).toBe('mouse');
    expect([hints.used('attack'), hints.used('special')]).toEqual([true, false]);
  });

  it('skips a step that is already done', () => {
    const hints = new FirstRunHints(true);
    all(hints, 'attack', 'special');
    hints.tick(HINT_SECS);
    expect(hints.step()).toBe('third');
  });

  it('shows nothing to a player who is not new', () => {
    expect(new FirstRunHints(false).step()).toBeNull();
  });
});
