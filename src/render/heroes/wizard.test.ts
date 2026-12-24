/**
 * The wizard on the pose contract, checked as data (see ../grid-testkit.ts for
 * why a picture is not the assertion). Every pose of both looks is built here,
 * so a pose a runtime can ask for and the art cannot draw fails by name.
 */

import { describe, expect, it } from 'vitest';

import { WIZARD_ART, WIZARD_ORIGIN_ROW, WIZARD_SPRITE, wizardWorldShoulder, limb } from './wizard';
import { makePixelGrid } from '../pixel-grid';
import { LOOKS, type Look } from './looks';
import { MIN_LEG_GAP } from './stride';
import { ALL_POSES, poseKey } from '../pose';
import { countFilled, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import { SPRITE_ORIGIN_ROW } from '../character-grids';

const TRIM = '#39FF14';
const OTHER_TRIM = '#E0301E';
/** TRIM scaled 0.6 toward black: the shade a band or a sash turns its fold in. */
const TRIM_SHADE = '#22990c';

/**
 * The rows where both legs show on every walk and idle frame. Look A's robe
 * hangs to the boot tops, so only the boot shafts show under it; look B's coat
 * stops at the knee, so the shins show too, below the sash tails.
 */
const SHIN_ROWS: Record<Look, readonly number[]> = { a: [39, 40], b: [38, 39, 40] };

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

describe('the wizard, posed', () => {
  it('draws exactly the poses the contract names, in both looks', () => {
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
    expect(WIZARD_SPRITE).toEqual({ w: 32, h: 44 });
    expect(WIZARD_SPRITE.h - WIZARD_ORIGIN_ROW).toBe(32 - SPRITE_ORIGIN_ROW);
  });

  for (const look of LOOKS) {
    describe(`look ${look}`, () => {
      for (const pose of ALL_POSES) {
        it(`${poseKey(pose)} fills the frame and nothing outside it`, () => {
          const g = WIZARD_ART.grid(pose, TRIM, look);
          expect(gridSize(g)).toEqual({ w: WIZARD_SPRITE.w, h: WIZARD_SPRITE.h });
          expect(raggedRows(g)).toEqual([]);
          expect(invalidColours(g)).toEqual([]);
          expect(countFilled(g)).toBeGreaterThan(250);
        });
      }

      it('stands on the ground row in every standing pose', () => {
        const sole = WIZARD_ORIGIN_ROW + 8;
        for (const pose of ALL_POSES.filter((p) => p.kind === 'idle' || p.kind === 'attack' || p.kind === 'hit')) {
          expect(WIZARD_ART.grid(pose, TRIM, look)[sole]!.some((c) => c !== null), poseKey(pose)).toBe(true);
        }
      });

      it('keeps the legs apart on every walk and idle frame', () => {
        for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
          const g = WIZARD_ART.grid(pose, TRIM, look);
          for (const y of SHIN_ROWS[look]) {
            expect(runs(g[y]!), `${poseKey(pose)} row ${y}`).toBe(2);
            expect(innerGap(g[y]!), `${poseKey(pose)} row ${y}`).toBeGreaterThanOrEqual(GAP_AFTER_OUTLINE);
          }
        }
      });

      it('moves on every walk frame: six drawings, not three repeated', () => {
        const walks = ALL_POSES.filter((p) => p.kind === 'walk')
          .map((p) => JSON.stringify(WIZARD_ART.grid(p, TRIM, look)));
        expect(new Set(walks).size).toBe(6);
      });

      it('moves the feet on the walk, not only the cloth', () => {
        // The boot rows, not the whole grid: a robe that sways over planted
        // feet passes a whole-grid check and reads as a stuck sprite.
        const feet = ALL_POSES.filter((p) => p.kind === 'walk')
          .map((p) => JSON.stringify(WIZARD_ART.grid(p, TRIM, look).slice(WIZARD_ORIGIN_ROW + 5)));
        expect(new Set(feet).size).toBeGreaterThanOrEqual(4);
      });

      it('breathes when standing: the idle frames are not all one drawing', () => {
        const idles = ALL_POSES.filter((p) => p.kind === 'idle')
          .map((p) => JSON.stringify(WIZARD_ART.grid(p, TRIM, look)));
        expect(new Set(idles).size).toBe(4);
      });

      it('casts in four distinct drawings', () => {
        const attacks = ALL_POSES.filter((p) => p.kind === 'attack')
          .map((p) => JSON.stringify(WIZARD_ART.grid(p, TRIM, look)));
        expect(new Set(attacks).size).toBe(4);
      });

      it('falls all the way: the last death frame lies on the ground', () => {
        const last = WIZARD_ART.grid({ kind: 'death', frame: 3 }, TRIM, look);
        const first = WIZARD_ART.grid({ kind: 'death', frame: 0 }, TRIM, look);
        expect(topRow(first)).toBeLessThan(16);
        expect(topRow(last)).toBeGreaterThanOrEqual(24);
        expect(last[WIZARD_ORIGIN_ROW + 8]!.some((c) => c !== null)).toBe(true);
      });

      it('wears the team trim in every pose, and the trim changes nothing else', () => {
        for (const pose of ALL_POSES) {
          const a = WIZARD_ART.grid(pose, TRIM, look);
          const b = WIZARD_ART.grid(pose, OTHER_TRIM, look);
          expect(a.flat().includes(TRIM), poseKey(pose)).toBe(true);
          // Every cell that differs between two trims is a trim cell, a cell of
          // the trim's shade, or a cell the outline shaded from one of them.
          const changed = a.flat().filter((c, i) => c !== b.flat()[i]).length;
          const trimCells = a.flat().filter((c) => c === TRIM || c === TRIM_SHADE).length;
          expect(changed, poseKey(pose)).toBeLessThan(trimCells * 3 + 1);
        }
      });

      it('is built once per pose and trim, then reused', () => {
        const pose = ALL_POSES[0]!;
        expect(WIZARD_ART.grid(pose, TRIM, look)).toBe(WIZARD_ART.grid(pose, TRIM, look));
      });

      it('holds the staff from the shoulder while standing, and lets it go lying down', () => {
        for (const pose of ALL_POSES) {
          const rig = WIZARD_ART.rig(pose, look);
          const lying = pose.kind === 'death' && pose.frame >= 2;
          expect(rig.shoulder === null, poseKey(pose)).toBe(lying);
          if (rig.shoulder && pose.kind !== 'death') {
            // At chest height: above the hips, below the chin.
            expect(rig.shoulder.y, poseKey(pose)).toBeLessThan(-6);
            expect(rig.shoulder.y, poseKey(pose)).toBeGreaterThan(-20);
          }
        }
      });

      it('thrusts the staff forward on the release, and droops it in a fall', () => {
        const rest = WIZARD_ART.rig({ kind: 'idle', frame: 0 }, look);
        const cast = WIZARD_ART.rig({ kind: 'attack', frame: 3 }, look);
        expect(cast.reach).toBeGreaterThan(rest.reach);
        expect(rest.staffAim).toBeNull();
        expect(WIZARD_ART.rig({ kind: 'death', frame: 0 }, look).staffAim).not.toBeNull();
      });
    });
  }

  it('turns the shoulder to the body\'s facing for effects drawn outside the mirror', () => {
    const pose = { kind: 'idle', frame: 0 } as const;
    const right = wizardWorldShoulder(pose, 'a', 1);
    const left = wizardWorldShoulder(pose, 'a', -1);
    expect(left.x).toBe(-right.x);
    expect(left.y).toBe(right.y);
  });

  it('draws two designs, not one in two colours', () => {
    const mask = (look: Look) => WIZARD_ART.grid({ kind: 'idle', frame: 0 }, TRIM, look)
      .map((r) => r.map((c) => (c ? 1 : 0)).join('')).join('/');
    expect(mask('a')).not.toBe(mask('b'));
  });
});

describe('the wizard\'s limb', () => {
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
