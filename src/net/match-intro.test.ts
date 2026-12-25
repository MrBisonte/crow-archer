import { describe, expect, it } from 'vitest';

import { INTRO_TICKS, introAt, playedSecs } from './match-intro';

describe('introAt', () => {
  it('waits, counts 3 2 1 a second each, says FIGHT, then gets out of the way', () => {
    const beats: string[] = [];
    for (let tick = 0; tick <= INTRO_TICKS; tick++) {
      const beat = introAt(tick).beat;
      if (beat !== beats.at(-1)) beats.push(beat);
    }
    expect(beats).toEqual(['wait', '3', '2', '1', 'fight', 'play']);
    expect(introAt(1)).toEqual({ beat: '3', into: 0 });
    expect(introAt(60).beat).toBe('3');
    expect(introAt(61).beat).toBe('2');
    expect(introAt(121).beat).toBe('1');
    expect(introAt(181)).toEqual({ beat: 'fight', into: 0 });
  });

  it('says how far into its beat it is, never reaching the next one', () => {
    for (let tick = 1; tick < INTRO_TICKS; tick++) {
      const { into } = introAt(tick);
      expect(into).toBeGreaterThanOrEqual(0);
      expect(into).toBeLessThan(1);
    }
  });
});

describe('playedSecs', () => {
  it('starts the clock of a match when the intro is over', () => {
    expect(playedSecs(0)).toBe(0);
    expect(playedSecs(INTRO_TICKS)).toBe(0);
    expect(playedSecs(INTRO_TICKS + 120)).toBe(2);
  });
});
