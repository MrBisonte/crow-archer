/**
 * Every hero is built on the pose contract (src/render/pose.ts). The three-frame
 * stride table this file held emptied as each hero was redrawn; what is left is
 * the guard that no hero falls back to it: each one builds a grid of its own
 * sprite size for every pose, in both looks, and the roster is exactly the five.
 * The detail checks for each hero live beside its module in src/render/heroes.
 */

import { describe, expect, it } from 'vitest';

import { ALL_POSES, poseKey, type Pose } from './pose';
import { gridSize, installStubCanvas, raggedRows } from './grid-testkit';
import type { HeroArt } from './heroes/hero-art';
import type { PixelGrid } from './pixel-grid';
import { LOOKS, type Look } from './heroes/looks';
import { ARCHER_ART } from './heroes/archer';
import { KNIGHT_ARTS, KNIGHT_KINDS } from './heroes/knight';
import { RANGER_ART } from './heroes/ranger';
import { SAPPER_ART } from './heroes/sapper';
import { WIZARD_ART } from './heroes/wizard';

installStubCanvas();

const TRIM = '#39FF14';

const ARTS: readonly (HeroArt<unknown> & { grid(pose: Pose, trim: string, look?: Look): PixelGrid })[] = [
  ARCHER_ART, WIZARD_ART, RANGER_ART, SAPPER_ART,
  ...KNIGHT_KINDS.map((kind) => KNIGHT_ARTS[kind]),
];

describe('posed heroes', () => {
  it('names the five heroes and the fire-sword knight', () => {
    expect(new Set(ARTS.map((a) => a.name))).toEqual(new Set(['archer', 'wizard', 'ranger', 'sapper', 'knight', 'knight-fireSword']));
  });

  for (const art of ARTS) {
    for (const look of LOOKS) {
      it(`${art.name} look ${look} builds every pose at its sprite size`, () => {
        for (const pose of ALL_POSES) {
          const grid = art.grid(pose, TRIM, look);
          expect(gridSize(grid), poseKey(pose)).toEqual({ w: art.sprite.w, h: art.sprite.h });
          expect(raggedRows(grid), poseKey(pose)).toEqual([]);
        }
      });
    }
  }
});
