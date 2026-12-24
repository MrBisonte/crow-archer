/**
 * The archer on the pose contract, checked as data (see ../grid-testkit.ts for
 * why a picture is not the assertion). Every pose of both looks is built here,
 * so a pose a runtime can ask for and the art cannot draw fails by name.
 */

import { describe, expect, it } from 'vitest';

import { ARCHER_ART, ARCHER_ORIGIN_ROW, ARCHER_SPRITE, limb } from './archer';
import { makePixelGrid } from '../pixel-grid';
import { LOOKS } from './looks';
import { MIN_LEG_GAP } from './stride';
import { ALL_POSES, poseKey } from '../pose';
import { countFilled, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import { SPRITE_ORIGIN_ROW } from '../character-grids';

const TRIM = '#39FF14';
const OTHER_TRIM = '#E0301E';

/** The legs' run from knee to ankle: the rows a fused pair of legs shows on. */
const SHIN_ROWS = [36, 37, 38, 39, 40];

/** The outline adds one column to each leg's inner edge, out of the gap. */
const GAP_AFTER_OUTLINE = MIN_LEG_GAP - 2;

/** Empty columns between the first two filled runs of a row; -1 if fewer than two. */
function innerGap(row: readonly (string | null)[]): number {
  const s = row.map((c) => (c ? '#' : '.')).join('');
  const m = /#+(\.+)#/.exec(s);
  return m ? m[1]!.length : -1;
}

function runs(row: readonly (string | null)[]): number {
  return (row.map((c) => (c ? '#' : '.')).join('').match(/#+/g) ?? []).length;
}

const topRow = (g: readonly (readonly (string | null)[])[]): number => g.findIndex((r) => r.some((c) => c !== null));

describe('the archer, posed', () => {
  it('draws exactly the poses the contract names, in both looks', () => {
    // An exact key set: a pose added to the contract and missing here, or one
    // drawn here and missing from it, both fail.
    const expected = [
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ];
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set(expected));
    expect([...LOOKS]).toEqual(['a', 'b']);
  });

  it('is 1.4x the old frame, on the same feet', () => {
    expect(ARCHER_SPRITE).toEqual({ w: 32, h: 44 });
    // The old frame stood its feet 8 rows below its origin; so does this one.
    expect(ARCHER_SPRITE.h - ARCHER_ORIGIN_ROW).toBe(32 - SPRITE_ORIGIN_ROW);
  });

  for (const look of LOOKS) {
    describe(`look ${look}`, () => {
      for (const pose of ALL_POSES) {
        it(`${poseKey(pose)} fills the frame and nothing outside it`, () => {
          const g = ARCHER_ART.grid(pose, TRIM, look);
          expect(gridSize(g)).toEqual({ w: ARCHER_SPRITE.w, h: ARCHER_SPRITE.h });
          expect(raggedRows(g)).toEqual([]);
          expect(invalidColours(g)).toEqual([]);
          expect(countFilled(g)).toBeGreaterThan(200);
        });
      }

      it('stands on the ground row in every standing pose', () => {
        const sole = ARCHER_ORIGIN_ROW + 8;
        for (const pose of ALL_POSES.filter((p) => p.kind === 'idle' || p.kind === 'attack' || p.kind === 'hit')) {
          expect(ARCHER_ART.grid(pose, TRIM, look)[sole]!.some((c) => c !== null), poseKey(pose)).toBe(true);
        }
      });

      it('keeps the legs apart on every walk and idle frame', () => {
        // Four separate legs per stride, and daylight between the two on the
        // narrowest frame too: a fused pair reads as one thick limb.
        for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
          const g = ARCHER_ART.grid(pose, TRIM, look);
          for (const y of SHIN_ROWS) {
            expect(runs(g[y]!), `${poseKey(pose)} row ${y}`).toBe(2);
            expect(innerGap(g[y]!), `${poseKey(pose)} row ${y}`).toBeGreaterThanOrEqual(GAP_AFTER_OUTLINE);
          }
        }
      });

      it('moves on every walk frame: six drawings, not three repeated', () => {
        const walks = ALL_POSES.filter((p) => p.kind === 'walk')
          .map((p) => JSON.stringify(ARCHER_ART.grid(p, TRIM, look)));
        expect(new Set(walks).size).toBe(6);
      });

      it('breathes when standing: the idle frames are not all one drawing', () => {
        const idles = ALL_POSES.filter((p) => p.kind === 'idle')
          .map((p) => JSON.stringify(ARCHER_ART.grid(p, TRIM, look)));
        expect(new Set(idles).size).toBeGreaterThan(1);
      });

      it('falls all the way: the last death frame lies on the ground', () => {
        const last = ARCHER_ART.grid({ kind: 'death', frame: 3 }, TRIM, look);
        const first = ARCHER_ART.grid({ kind: 'death', frame: 0 }, TRIM, look);
        expect(topRow(first)).toBeLessThan(10);
        // Nothing above the knee line of a standing archer.
        expect(topRow(last)).toBeGreaterThanOrEqual(24);
      });

      it('wears the team trim in every pose, and the trim changes nothing else', () => {
        for (const pose of ALL_POSES) {
          const a = ARCHER_ART.grid(pose, TRIM, look);
          const b = ARCHER_ART.grid(pose, OTHER_TRIM, look);
          expect(a.flat().includes(TRIM), poseKey(pose)).toBe(true);
          // Every cell that differs between two trims is a trim cell or a cell
          // the outline shaded from one; the body itself does not change.
          const changed = a.flat().filter((c, i) => c !== b.flat()[i]).length;
          const trimCells = a.flat().filter((c) => c === TRIM).length;
          expect(changed, poseKey(pose)).toBeLessThan(trimCells * 3 + 1);
        }
      });

      it('is built once per pose and trim, then reused', () => {
        const pose = ALL_POSES[0]!;
        expect(ARCHER_ART.grid(pose, TRIM, look)).toBe(ARCHER_ART.grid(pose, TRIM, look));
      });

      it('bakes the near shoulder in the live bow arm\'s ramp, so the two meet without a seam', () => {
        for (const pose of ALL_POSES) {
          const rig = ARCHER_ART.rig(pose, look);
          if (!rig.bowShoulder) continue;
          const g = ARCHER_ART.grid(pose, TRIM, look);
          const x = rig.bowShoulder.x + ARCHER_SPRITE.w / 2, y = rig.bowShoulder.y + ARCHER_ORIGIN_ROW;
          expect(g[y]![x], poseKey(pose)).toBe(rig.sleeve.body);
          expect(g[y - 1]![x - 1], poseKey(pose)).toBe(rig.sleeve.lit);
        }
      });
    });
  }

  it('draws two designs, not one in two colours', () => {
    // The silhouettes differ, not only the colours: compare filled masks.
    const mask = (look: 'a' | 'b') => ARCHER_ART.grid({ kind: 'idle', frame: 0 }, TRIM, look)
      .map((r) => r.map((c) => (c ? 1 : 0)).join('')).join('/');
    expect(mask('a')).not.toBe(mask('b'));
  });
});

describe('the archer\'s limb', () => {
  it('lays a flat run as many rows thick as it is wide, lit on top and shaded underneath', () => {
    // A brush laid along the row on every step paints a flat run one row
    // thick, whatever its width: the upper arm reaching back to a bowstring.
    const g = makePixelGrid(20, 12);
    const r = { lit: '#AAAAAA', body: '#888888', dark: '#444444' };
    limb(g, { x: 2, y: 5 }, { x: 8, y: 5 }, { x: 14, y: 5 }, 3, r);
    for (let x = 2; x <= 14; x++) {
      expect([4, 5, 6].map((y) => g[y]![x]), `column ${x}`).toEqual([r.lit, r.body, r.dark]);
    }
    expect(countFilled(g)).toBe(13 * 3);
  });

  it('lays a steep run as many columns wide as it is wide, lit on the left', () => {
    const g = makePixelGrid(12, 20);
    const r = { lit: '#AAAAAA', body: '#888888', dark: '#444444' };
    limb(g, { x: 5, y: 2 }, { x: 5, y: 8 }, { x: 5, y: 14 }, 3, r);
    for (let y = 2; y <= 14; y++) expect(g[y]!.slice(4, 7), `row ${y}`).toEqual([r.lit, r.body, r.dark]);
    expect(countFilled(g)).toBe(13 * 3);
  });
});
