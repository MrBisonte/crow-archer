/**
 * The skeleton on the pose contract, checked as data (see ../grid-testkit.ts
 * for why a picture is not the assertion). Every pose of every kind is built
 * here, so a pose a runtime can ask for and the art cannot draw fails by name.
 */

import { describe, expect, it } from 'vitest';

import {
  SKELETON_ART, SKELETON_INK, SKELETON_KINDS, SKELETON_ORIGIN_ROW, SKELETON_SPRITE, skeletonWeaponCells,
} from './skeletons';
import { MISSING } from './skeleton-kit';
import { ALL_POSES, poseKey } from '../pose';
import { countFilled, gridColours, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import { selectiveOutline, type PixelGrid } from '../pixel-grid';

/** The shins, from below the knee to the ankle: the rows a fused pair of legs shows on. */
const SHIN_ROWS = [38, 39];

/** Empty columns between the first two filled runs of a row; -1 if fewer than two. */
function innerGap(row: readonly (string | null)[]): number {
  const m = /#+(\.+)#/.exec(row.map((c) => (c ? '#' : '.')).join(''));
  return m ? m[1]!.length : -1;
}

const runs = (row: readonly (string | null)[]): number =>
  (row.map((c) => (c ? '#' : '.')).join('').match(/#+/g) ?? []).length;

const topRow = (g: PixelGrid): number => g.findIndex((r) => r.some((c) => c !== null));
const bottomRow = (g: PixelGrid): number => g.length - 1 - [...g].reverse().findIndex((r) => r.some((c) => c !== null));
const mask = (g: PixelGrid): string => g.map((r) => r.map((c) => (c ? 1 : 0)).join('')).join('/');

/** The row the soles stand on. */
const GROUND_ROW = 41;

/**
 * Whether a cell is the outline pass's ink rather than the body: its colour is
 * the one `selectiveOutline` mixes from one of its four neighbours.
 */
function isOutline(g: PixelGrid, x: number, y: number): boolean {
  const c = g[y]?.[x];
  const ns = [g[y]?.[x - 1], g[y]?.[x + 1], g[y - 1]?.[x], g[y + 1]?.[x]];
  return ns.some((n) => n && selectiveOutline([[n, null]], SKELETON_INK)[0]![1] === c);
}

describe('the skeleton, posed', () => {
  it('draws exactly the poses the contract names, for exactly three kinds', () => {
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set([
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ]));
    expect(new Set(SKELETON_KINDS)).toEqual(new Set(['normal', 'fire', 'ice']));
  });

  it('stands on the same ground point as the 14x24 frame did', () => {
    // The old frame drew its lowest row, the sole's outline, eight rows under
    // its origin (row 23 of 24, drawn at dy -15). This one does too.
    const g = SKELETON_ART.grid({ kind: 'idle', frame: 0 }, 'normal');
    expect(bottomRow(g) - SKELETON_ORIGIN_ROW).toBe(23 - 15);
    expect(SKELETON_SPRITE).toEqual({ w: 34, h: 43 });
  });

  it('keeps the body on the column the 30-wide frame centred: the extra columns are all in front', () => {
    // The femur needs room in front of the body and none behind it, so the
    // origin stays on column 15 and the body does not move on screen.
    expect(SKELETON_ART.originCol).toBe(30 / 2);
    const g = SKELETON_ART.grid({ kind: 'idle', frame: 0 }, 'normal');
    expect(g.every((row) => row[0] === null)).toBe(true);
  });

  it('is 1.4x the old body: thirty-odd rows from crown to sole where there were twenty-three', () => {
    // 23 rows at 1.4x is 32.2. The hood sits two rows over the crown and the
    // outline adds one above and one below, so the drawn extent may run four
    // past that, and no more.
    const g = SKELETON_ART.grid({ kind: 'idle', frame: 0 }, 'normal');
    const body = bottomRow(g) - topRow(g) + 1;
    expect(body).toBeGreaterThanOrEqual(Math.floor(23 * 1.4));
    expect(body).toBeLessThanOrEqual(Math.ceil(23 * 1.4) + 4);
  });

  for (const kind of SKELETON_KINDS) {
    describe(kind, () => {
      for (const pose of ALL_POSES) {
        it(`${poseKey(pose)} fills the frame and nothing outside it`, () => {
          const g = SKELETON_ART.grid(pose, kind);
          expect(gridSize(g)).toEqual(SKELETON_SPRITE);
          expect(raggedRows(g)).toEqual([]);
          expect(invalidColours(g)).toEqual([]);
          expect(gridColours(g).has(MISSING)).toBe(false);
          expect(countFilled(g)).toBeGreaterThan(150);
        });
      }

      it('stands on the ground row in every standing pose', () => {
        for (const pose of ALL_POSES.filter((p) => p.kind !== 'death')) {
          expect(SKELETON_ART.grid(pose, kind)[GROUND_ROW]!.some((c) => c !== null), poseKey(pose)).toBe(true);
        }
      });

      it('keeps the shins apart on every walk and idle frame', () => {
        // Daylight between the legs on the narrowest frame too: the outline
        // pass turns a one- or two-column gap into one thick leg.
        for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
          const g = SKELETON_ART.grid(pose, kind);
          for (const y of SHIN_ROWS) {
            expect(runs(g[y]!), `${poseKey(pose)} row ${y}`).toBe(2);
            expect(innerGap(g[y]!), `${poseKey(pose)} row ${y}`).toBeGreaterThanOrEqual(1);
          }
        }
      });

      it('moves on every walk frame: six drawings, not three repeated', () => {
        const walks = ALL_POSES.filter((p) => p.kind === 'walk')
          .map((p) => JSON.stringify(SKELETON_ART.grid(p, kind)));
        expect(new Set(walks).size).toBe(6);
      });

      it('sways when standing: the idle frames are four drawings', () => {
        const idles = ALL_POSES.filter((p) => p.kind === 'idle')
          .map((p) => JSON.stringify(SKELETON_ART.grid(p, kind)));
        expect(new Set(idles).size).toBe(4);
      });

      it('collapses into a heap: the last death frame lies low', () => {
        const standing = SKELETON_ART.grid({ kind: 'idle', frame: 0 }, kind);
        const heap = SKELETON_ART.grid({ kind: 'death', frame: 3 }, kind);
        // Nothing of the heap rises above the standing skeleton's waist.
        expect(topRow(heap)).toBeGreaterThan(topRow(standing) + 15);
        expect(bottomRow(heap)).toBe(bottomRow(standing));
      });

      it('lies whole on the ground in the last death frame: nothing cut, the heap on the ground row', () => {
        const heap = SKELETON_ART.grid({ kind: 'death', frame: 3 }, kind);
        const h = heap.length, w = heap[0]!.length;
        // A body cell on the frame's edge was cut there: its outline, and
        // anything below it, fell off the grid.
        const cut: string[] = [];
        heap.forEach((row, y) => row.forEach((c, x) => {
          const onEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
          if (c && onEdge && !isOutline(heap, x, y)) cut.push(`${x},${y}`);
        }));
        expect(cut).toEqual([]);
        const bodyRows = heap.map((row, y) => (row.some((c, x) => c && !isOutline(heap, x, y)) ? y : -1));
        expect(Math.max(...bodyRows)).toBe(GROUND_ROW);
      });

      it('has its eyes lit while it stands, and out once it is a heap', () => {
        for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'attack')) {
          const eyes = SKELETON_ART.eyes(pose, kind);
          expect(eyes, poseKey(pose)).toHaveLength(2);
          for (const e of eyes) {
            expect(Math.abs(e.x)).toBeLessThan(SKELETON_SPRITE.w / 2);
            expect(e.y).toBeLessThan(0);
          }
        }
        expect(SKELETON_ART.eyes({ kind: 'death', frame: 3 }, kind)).toEqual([]);
      });

      it('is built once per pose, then reused', () => {
        const pose = ALL_POSES[0]!;
        expect(SKELETON_ART.grid(pose, kind)).toBe(SKELETON_ART.grid(pose, kind));
      });
    });
  }

  it('draws the three kinds as one body in three materials', () => {
    const of = (kind: (typeof SKELETON_KINDS)[number]) => SKELETON_ART.grid({ kind: 'walk', frame: 2 }, kind);
    expect(mask(of('fire'))).toBe(mask(of('normal')));
    expect(mask(of('ice'))).toBe(mask(of('normal')));
    expect(JSON.stringify(of('fire'))).not.toBe(JSON.stringify(of('normal')));
  });
});

describe('the femur', () => {
  const at = (c: { x: number; y: number }): string => `${c.x},${c.y}`;

  it('fits whole in the frame in every pose, a free cell all round it for the outline', () => {
    // A femur cell on the frame's edge has lost its outline there, and one
    // past the edge is not drawn at all: the club arrives cut off.
    const { w, h } = SKELETON_SPRITE;
    for (const pose of ALL_POSES) {
      const cells = skeletonWeaponCells(pose);
      expect(cells.length, poseKey(pose)).toBeGreaterThan(20);
      const cut = cells.filter((c) => c.x < 1 || c.y < 1 || c.x > w - 2 || c.y > h - 2).map(at);
      expect(cut, poseKey(pose)).toEqual([]);
    }
  });

  it('never goes through the floor', () => {
    for (const pose of ALL_POSES) {
      const below = skeletonWeaponCells(pose).filter((c) => c.y > GROUND_ROW).map(at);
      expect(below, poseKey(pose)).toEqual([]);
    }
  });

  it('is drawn on every cell it covers, in every pose of every kind', () => {
    // Ties the cells checked above to the grid the game draws.
    for (const kind of SKELETON_KINDS) {
      for (const pose of ALL_POSES) {
        const g = SKELETON_ART.grid(pose, kind);
        const empty = skeletonWeaponCells(pose).filter((c) => !g[c.y]?.[c.x]).map(at);
        expect(empty, `${kind} ${poseKey(pose)}`).toEqual([]);
      }
    }
  });
});
