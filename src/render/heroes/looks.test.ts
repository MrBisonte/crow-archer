/**
 * The temporary look switch: `?looks=archer:b,knight:a` picks which of two
 * candidate drawings each hero is shown in, so both can be judged in the
 * running game. It is removed once a look is chosen for every hero.
 */

import { describe, expect, it } from 'vitest';

import { DEFAULT_LOOK, lookIn, parseLooks } from './looks';

describe('parseLooks', () => {
  it('reads one look per hero from the query string', () => {
    const looks = parseLooks('?looks=archer:b,knight:a');
    expect(lookIn(looks, 'archer')).toBe('b');
    expect(lookIn(looks, 'knight')).toBe('a');
  });

  it('defaults every hero it does not name', () => {
    expect(lookIn(parseLooks('?looks=archer:b'), 'wizard')).toBe(DEFAULT_LOOK);
    expect(lookIn(parseLooks(''), 'archer')).toBe(DEFAULT_LOOK);
  });

  it('ignores a look that does not exist rather than drawing nothing', () => {
    expect(lookIn(parseLooks('?looks=archer:z'), 'archer')).toBe(DEFAULT_LOOK);
  });

  it('tolerates case, spaces and other parameters', () => {
    const looks = parseLooks('?seed=4&looks=Archer:B,%20ranger:b&x=1');
    expect(lookIn(looks, 'archer')).toBe('b');
    expect(lookIn(looks, 'ranger')).toBe('b');
  });
});
