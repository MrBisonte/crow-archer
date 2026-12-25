import { afterEach, expect, it, vi } from 'vitest';
import { bladeLetters, type Letter } from './blade-letters';

afterEach(() => vi.unstubAllGlobals());

it('works a word out once, and hands back the same canvas on every later frame', () => {
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ({ scale() {}, fillRect() {} }) }),
  });
  // The grid of cells is the costly part, and a word allocates one for it.
  let grids = 0;
  vi.stubGlobal('Uint8Array', class extends Uint8Array {
    constructor(length: number) { super(length); grids++; }
  });
  const word: readonly Letter[] = ['F', 'I', 'G', 'H', 'T', '!'];

  const first = bladeLetters(word, 'amber');
  expect(grids).toBe(1);
  expect(first.width).toBeGreaterThan(first.height);

  expect(bladeLetters(word, 'amber')).toBe(first);
  expect(grids).toBe(1);
});
