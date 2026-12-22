import { describe, expect, it } from 'vitest';

import { rawInputFrom } from './match-view';

const aim = { x: 0, y: 0, fire: false, special: false };

describe('the input a match sends', () => {
  it('sends the third key while Shift is held', () => {
    expect(rawInputFrom({ Shift: true }, aim, { dead: false, carriesSecondary: true, aimAngle: 0 }).snipe).toBe(true);
  });

  it('sends no third key without Shift', () => {
    expect(rawInputFrom({}, aim, { dead: false, carriesSecondary: true, aimAngle: 0 }).snipe).toBe(false);
  });

  it('sends nothing from a dead body, Shift included', () => {
    const raw = rawInputFrom({ Shift: true, w: true, ' ': true }, aim, { dead: true, carriesSecondary: true, aimAngle: 0 });
    expect([raw.snipe, raw.up, raw.fire]).toEqual([false, false, false]);
  });

  it('sends no special for a body that carries no secondary', () => {
    expect(rawInputFrom({ f: true }, aim, { dead: false, carriesSecondary: false, aimAngle: 0 }).special).toBe(false);
  });
});
