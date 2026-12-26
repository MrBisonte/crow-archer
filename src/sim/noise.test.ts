import { describe, expect, it } from 'vitest';

import { noiseFor } from './noise';

// The values simplex-noise 2.4.0 gave for these seeds. Client and server build
// the same landscape from a seed only while both libraries agree on them. A
// release that moves one of these moves every wall and pool a seed gives.
const FIELD: ReadonlyArray<[seed: number, values: [number, number, number]]> = [
  [1, [0.8774408086910481, 0.13423136902604832, 0.1352514311352204]],
  [42, [-0.5567131304691013, -0.35252550599292537, 0.1555620762716315]],
  [0xdeadbeef, [0.5839769855527944, 0.03589553294877371, 0.11017719992265253]],
];

describe('noiseFor', () => {
  it.each(FIELD)('gives the field of simplex-noise 2.4.0 for seed %i', (seed, values) => {
    const noise = noiseFor(seed);
    expect([noise(0.1, 0.2), noise(3.7, 9.1), noise(12.5, -4.25)]).toEqual(values);
  });
});
