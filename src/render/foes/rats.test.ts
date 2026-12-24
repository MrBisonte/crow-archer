/**
 * The rat on the pose contract, checked as data. Every pose in both looks is
 * built here, so a pose a runtime can ask for and the art cannot draw fails
 * by name.
 */

import { describe, expect, it, vi } from 'vitest';

import { RAT_ART, RAT_ORIGIN_ROW, RAT_SPRITE } from './rats';
import { MISSING } from './skeleton-kit';
import { LOOKS, type Look } from '../heroes/looks';
import { ALL_POSES, poseKey } from '../pose';
import { countFilled, gridColours, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import { makePixelGrid, type PixelGrid } from '../pixel-grid';

// Counts grid allocations, so a test can tell whether a call builds a grid.
vi.mock('../pixel-grid', async (original) => {
  const real = await original<typeof import('../pixel-grid')>();
  return { ...real, makePixelGrid: vi.fn(real.makePixelGrid) };
});

/** The eye in every pose with an open eye, in pixels from the origin, as the art placed it at 2db591e. Both looks. */
const EYES_AT: Readonly<Record<string, { x: number; y: number }>> = {
  walk0: { x: 8, y: -4 }, walk1: { x: 7, y: -5 }, walk2: { x: 6, y: -4 },
  walk3: { x: 8, y: -4 }, walk4: { x: 7, y: -5 }, walk5: { x: 6, y: -4 },
  idle0: { x: 7, y: -4 }, idle1: { x: 8, y: -6 }, idle2: { x: 8, y: -5 }, idle3: { x: 7, y: -4 },
  attack0: { x: 5, y: -3 }, attack1: { x: 6, y: -7 }, attack2: { x: 9, y: -6 }, attack3: { x: 9, y: -4 },
};

/** The row the paws stand on. */
const PAW_ROW = 15;

const runs = (row: readonly (string | null)[]): number =>
  (row.map((c) => (c ? '#' : '.')).join('').match(/#+/g) ?? []).length;

const topRow = (g: PixelGrid): number => g.findIndex((r) => r.some((c) => c !== null));
const bottomRow = (g: PixelGrid): number => g.length - 1 - [...g].reverse().findIndex((r) => r.some((c) => c !== null));
const mask = (g: PixelGrid): string => g.map((r) => r.map((c) => (c ? 1 : 0)).join('')).join('/');
const pawRow = (g: PixelGrid): string => JSON.stringify(g[PAW_ROW]);

describe('the rat, posed', () => {
  it('draws exactly the poses the contract names', () => {
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set([
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ]));
  });

  it('stands on the same ground point as the 14x10 frame did', () => {
    // The old frame's paws stood on its row 9, two under its origin (dy -7).
    const g = RAT_ART.grid({ kind: 'idle', frame: 0 }, 'rat', 'a');
    expect(PAW_ROW - RAT_ORIGIN_ROW).toBe(9 - 7);
    expect(g[PAW_ROW]!.some((c) => c !== null)).toBe(true);
    expect(bottomRow(g)).toBe(PAW_ROW + 1);
    expect(RAT_SPRITE).toEqual({ w: 34, h: 18 });
  });

  for (const look of LOOKS) {
    describe(`look ${look}`, () => {
      for (const pose of ALL_POSES) {
        it(`${poseKey(pose)} fills the frame and nothing outside it`, () => {
          const g = RAT_ART.grid(pose, 'rat', look);
          expect(gridSize(g)).toEqual(RAT_SPRITE);
          expect(raggedRows(g)).toEqual([]);
          expect(invalidColours(g)).toEqual([]);
          expect(gridColours(g).has(MISSING)).toBe(false);
          expect(countFilled(g)).toBeGreaterThan(90);
          // Nothing clipped at the edges: the outline needs a free column.
          expect(g.every((r) => r[0] === null && r[RAT_SPRITE.w - 1] === null), poseKey(pose)).toBe(true);
        });
      }

      it('runs on separate hind and fore paws in every walk and idle frame', () => {
        for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
          expect(runs(RAT_ART.grid(pose, 'rat', look)[PAW_ROW]!), poseKey(pose)).toBeGreaterThanOrEqual(2);
        }
      });

      it('scurries: the paws land differently on every walk frame', () => {
        const walks = ALL_POSES.filter((p) => p.kind === 'walk').map((p) => pawRow(RAT_ART.grid(p, 'rat', look)));
        expect(new Set(walks).size).toBeGreaterThanOrEqual(4);
        const whole = ALL_POSES.filter((p) => p.kind === 'walk').map((p) => JSON.stringify(RAT_ART.grid(p, 'rat', look)));
        expect(new Set(whole).size).toBe(6);
      });

      it('sniffs when standing: the idle frames are not all one drawing', () => {
        const idles = ALL_POSES.filter((p) => p.kind === 'idle').map((p) => JSON.stringify(RAT_ART.grid(p, 'rat', look)));
        expect(new Set(idles).size).toBeGreaterThanOrEqual(3);
      });

      it('lunges: the strike reaches further forward than the gather', () => {
        const front = (g: PixelGrid): number => Math.max(...g.map((r) => r.reduce((m, c, x) => (c ? x : m), -1)));
        const gather = RAT_ART.grid({ kind: 'attack', frame: 0 }, 'rat', look);
        const strike = RAT_ART.grid({ kind: 'attack', frame: 3 }, 'rat', look);
        expect(front(strike) - front(gather)).toBeGreaterThanOrEqual(4);
      });

      it('ends on its back on the floor', () => {
        const last = RAT_ART.grid({ kind: 'death', frame: 3 }, 'rat', look);
        expect(bottomRow(last)).toBe(PAW_ROW + 1);
        // Turned over, so it is not the standing drawing.
        expect(mask(last)).not.toBe(mask(RAT_ART.grid({ kind: 'idle', frame: 0 }, 'rat', look)));
        expect(RAT_ART.eyes({ kind: 'death', frame: 3 }, 'rat', look)).toEqual([]);
        expect(topRow(RAT_ART.grid({ kind: 'death', frame: 1 }, 'rat', look))).toBeLessThan(topRow(last));
      });

      it('is built once per pose, then reused', () => {
        const pose = ALL_POSES[0]!;
        expect(RAT_ART.grid(pose, 'rat', look)).toBe(RAT_ART.grid(pose, 'rat', look));
      });

      it('places the eye where it always was, in every pose', () => {
        // Compare the exact key set: every pose with an open eye, and only those.
        const seen = Object.fromEntries(ALL_POSES.flatMap((p) => RAT_ART.eyes(p, 'rat', look).map((e) => [poseKey(p), e])));
        expect(seen).toEqual(EYES_AT);
        for (const p of ALL_POSES) expect(RAT_ART.eyes(p, 'rat', look).length, poseKey(p)).toBeLessThanOrEqual(1);
      });

      it('finds the eye without building a grid: it is asked every frame for every rat', () => {
        vi.mocked(makePixelGrid).mockClear();
        for (const p of ALL_POSES) RAT_ART.eyes(p, 'rat', look);
        expect(makePixelGrid).not.toHaveBeenCalled();
      });
    });
  }

  it('draws two designs, not one in two colours', () => {
    const idle = (look: Look) => mask(RAT_ART.grid({ kind: 'idle', frame: 0 }, 'rat', look));
    expect(idle('a')).not.toBe(idle('b'));
  });
});
