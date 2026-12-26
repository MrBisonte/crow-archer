/**
 * The noise the terrain generator clusters tiles with.
 *
 * It is separated from mapgen so the generator stays free of the dependency and
 * testable without it, and it is shared by client and server so both build the
 * same landscape from the same four bytes. A server generating slightly
 * different rock from its clients is a player walking into nothing.
 *
 * createNoise2D takes a random function, so the field derives entirely from
 * the seed rather than from any global source of randomness.
 */

import { createNoise2D } from 'simplex-noise';

import type { Noise2D } from './mapgen';
import { mulberry32 } from './rng';

/** Builds the noise field a seed describes. */
export function noiseFor(seed: number): Noise2D {
  return createNoise2D(mulberry32(seed));
}
