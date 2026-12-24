import { describe, expect, it } from 'vitest';

import { NO_BESTS, bestScoresFrom, withScore } from './best-scores';

describe('best scores', () => {
  it('starts every mode at zero', () => {
    expect(NO_BESTS).toEqual({ brawl: 0, waves: 0, siege: 0 });
  });

  it('keeps the higher score, and only for the mode that was played', () => {
    const first = withScore(NO_BESTS, 'brawl', 12);
    expect(first).toEqual({ brawl: 12, waves: 0, siege: 0 });
    expect(withScore(first, 'brawl', 11)).toEqual(first);
    expect(withScore(first, 'waves', 5)).toEqual({ brawl: 12, waves: 5, siege: 0 });
  });

  it('does not change the record it was given', () => {
    withScore(NO_BESTS, 'siege', 40);
    expect(NO_BESTS.siege).toBe(0);
  });

  it('reads a damaged save as no score instead of throwing', () => {
    for (const raw of [null, undefined, 'x', 7, [], {}]) {
      expect(bestScoresFrom(raw)).toEqual(NO_BESTS);
    }
    expect(bestScoresFrom({ brawl: 9.7, waves: -3, siege: 'lots', maze: 4 }))
      .toEqual({ brawl: 9, waves: 0, siege: 0 });
    expect(bestScoresFrom({ brawl: Infinity, waves: NaN })).toEqual(NO_BESTS);
  });
});
