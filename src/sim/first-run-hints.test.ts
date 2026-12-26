import { describe, expect, it } from 'vitest';

import { FirstRunHints, HINT_SECS } from './first-run-hints';

describe('the hints of a first run', () => {
  it('shows one at a time, each until the player does it', () => {
    const hints = new FirstRunHints(true);
    expect(hints.current()).toBe('move');
    hints.did('move');
    expect(hints.current()).toBe('shoot');
    hints.did('shoot');
    expect(hints.current()).toBe('special');
    hints.did('special');
    expect(hints.current()).toBeNull();
  });

  it('drops a hint the player never follows, and gives the next its full time', () => {
    const hints = new FirstRunHints(true);
    hints.tick(HINT_SECS - 0.1);
    expect(hints.current()).toBe('move');
    hints.tick(0.2);
    expect(hints.current()).toBe('shoot');
    hints.tick(HINT_SECS - 0.1);
    expect(hints.current()).toBe('shoot');
  });

  it('gives the next hint its full time after one that was followed late', () => {
    const hints = new FirstRunHints(true);
    hints.tick(HINT_SECS - 0.1);
    hints.did('move');
    hints.tick(HINT_SECS - 0.1);
    expect(hints.current()).toBe('shoot');
  });

  it('skips what the player already did, and leaves the clock of the one showing', () => {
    const hints = new FirstRunHints(true);
    hints.tick(HINT_SECS - 0.1);
    hints.did('shoot');
    expect(hints.current()).toBe('move');
    hints.tick(0.2);
    expect(hints.current()).toBe('special');
  });

  it('shows nothing to a player who is not new', () => {
    expect(new FirstRunHints(false).current()).toBeNull();
  });
});
