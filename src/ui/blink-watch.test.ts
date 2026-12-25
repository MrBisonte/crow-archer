import { describe, expect, it } from 'vitest';

import { AbilityPhase } from '../net/entity-state';
import { TICK_HZ } from '../sim/tick';
import { BLINK_COOLDOWN_SECS } from '../sim/weapon-figures';
import { BlinkWatch } from './blink-watch';

const STANDING = { ability: AbilityPhase.NONE, dead: false };
const ARRIVING = { ability: AbilityPhase.SURGING, dead: false };

describe('BlinkWatch', () => {
  it('counts from the tick the body arrived, and once per arrival', () => {
    const watch = new BlinkWatch();
    watch.sent(1, true, 100);
    watch.answered(1, ARRIVING, 104, 0);
    watch.answered(5, ARRIVING, 110, 0);
    expect(watch.secsLeft(104)).toBe(BLINK_COOLDOWN_SECS);
    expect(watch.secsLeft(104 + (BLINK_COOLDOWN_SECS - 1) * TICK_HZ)).toBe(1);
    expect(watch.secsLeft(104 + BLINK_COOLDOWN_SECS * TICK_HZ)).toBe(0);
  });

  it('is refused when the server ran the held key and the body stayed', () => {
    const watch = new BlinkWatch();
    for (let seq = 1; seq <= 5; seq++) watch.sent(seq, true, 100);
    watch.answered(3, STANDING, 104, 1000);
    expect(watch.refusal(1000)).toBe(0);
    expect(watch.secsLeft(104)).toBe(0);
  });

  it('is not refused when the newest command the server ran had the key up', () => {
    const watch = new BlinkWatch();
    watch.sent(1, true, 100);
    watch.sent(2, false, 100);
    watch.answered(2, STANDING, 104, 1000);
    expect(watch.refusal(1000)).toBeNull();
  });

  it('is not refused while the wait still runs, or when the body died first', () => {
    const watch = new BlinkWatch();
    watch.sent(1, true, 100);
    watch.answered(1, ARRIVING, 104, 0);
    watch.sent(2, false, 104);
    watch.answered(2, STANDING, 130, 0);
    watch.sent(3, true, 130);
    watch.answered(3, STANDING, 134, 1000);
    expect(watch.refusal(1000)).toBeNull();
    watch.sent(4, false, 134);
    watch.sent(5, true, 2000);
    watch.answered(5, { ability: AbilityPhase.NONE, dead: true }, 2004, 3000);
    expect(watch.refusal(3000)).toBeNull();
  });
});
