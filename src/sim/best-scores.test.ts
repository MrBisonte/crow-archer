import { describe, expect, it } from 'vitest';

import { NO_BESTS, bestScoresFrom } from './best-scores';

describe('best scores', () => {
  it('starts every mode at zero', () => {
    expect(NO_BESTS).toEqual({ brawl: 0, waves: 0, siege: 0 });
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
