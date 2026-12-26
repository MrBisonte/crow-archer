import { describe, expect, it } from 'vitest';

import { countFilled, invalidColours } from './grid-testkit';
import { SIDE, STAGES, VARIANTS, glowGrid, patchGrid, stageOf } from './ground-fire';
import { FIRE, FIRE_FRAMES } from './lit-form';
import type { PixelGrid } from './pixel-grid';

const burning = (g: PixelGrid): number => g.flat().filter((c) => c !== null && (FIRE as readonly string[]).includes(c)).length;

describe('a burning patch', () => {
  it('paints every frame in real colours, and none of it clipped', () => {
    for (let v = 0; v < VARIANTS; v++)
      for (let s = 0; s < STAGES; s++)
        for (let f = 0; f < FIRE_FRAMES; f++) {
          const g = patchGrid(v, s, f), where = `patch ${v} stage ${s} frame ${f}`;
          expect(invalidColours(g), where).toEqual([]);
          const edge = [...g[0]!, ...g[SIDE - 1]!, ...g.map((r) => r[0]), ...g.map((r) => r[SIDE - 1])];
          expect(edge.filter(Boolean), where).toEqual([]);
        }
  });

  it('is full until its last second, then burns down and still burns at the end', () => {
    expect([4, 1, 0.75, 0.5, 0.25, 0.01, 0].map(stageOf)).toEqual([3, 3, 2, 1, 0, 0, 0]);
    for (let s = 1; s < STAGES; s++) expect(burning(patchGrid(0, s, 0))).toBeGreaterThan(burning(patchGrid(0, s - 1, 0)));
    expect(burning(patchGrid(0, 0, 0))).toBeGreaterThan(60);
  });

  it('moves from frame to frame, and two patches are not the same patch', () => {
    const frames = Array.from({ length: FIRE_FRAMES }, (_, f) => JSON.stringify(patchGrid(0, 3, f)));
    expect(new Set(frames).size).toBe(FIRE_FRAMES);
    expect(new Set([0, 1, 2].map((v) => JSON.stringify(patchGrid(v, 3, 0)))).size).toBe(VARIANTS);
  });

  it('throws a light that swells', () => {
    expect(countFilled(glowGrid(1))).toBeGreaterThan(countFilled(glowGrid(0)));
  });
});
