/**
 * The three foot soldiers on the pose contract, checked as data (see
 * ./grid-testkit.ts for why a picture is not the assertion). Every pose of
 * every kind in both looks is built here, so a pose the game can ask for and
 * the art cannot draw fails by name.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SOLDIER_KINDS, type SoldierKind } from '../sim/soldiers';
import type { PixelGrid } from './pixel-grid';
import { ALL_POSES, poseKey, type Pose } from './pose';
import { LOOKS, type Look } from './heroes/looks';
import { countFilled, gridSize, invalidColours, raggedRows } from './grid-testkit';
import { unknownLetters } from './enemy-paint';
import {
  SOLDIER_ART, SOLDIER_ORIGIN_ROW, SOLDIER_PALETTES, SOLDIER_SPRITE, SOLDIER_STAMPS, soldierPalette,
} from './soldier-grids';
import { COMMANDER_PALETTES } from './commander-grids';

const grid = (kind: SoldierKind, pose: Pose, look: Look): PixelGrid => SOLDIER_ART[kind].grid(pose, '', look);

/** The row the soles stand on. */
const SOLE = SOLDIER_ORIGIN_ROW + 6;

const topRow = (g: PixelGrid): number => g.findIndex((r) => r.some((c) => c !== null));

/**
 * The columns a colour occupies anywhere in rows `from..to`, as runs.
 *
 * Asked of the sole colour across the boot rows, this is "how many feet, and
 * how far apart", and it sees past whatever else crosses those rows: a spear
 * butt grounded at attention, a bow tip, the shield's point. Counting filled
 * runs on a row would count the weapon as a third leg.
 */
function colourRuns(g: PixelGrid, colour: string, from: number, to: number): { start: number; end: number }[] {
  const w = g[0]?.length ?? 0;
  const has = Array.from({ length: w }, (_, x) => g.slice(from, to + 1).some((row) => row[x] === colour));
  const runs: { start: number; end: number }[] = [];
  has.forEach((on, x) => {
    if (!on) return;
    const last = runs[runs.length - 1];
    if (last && last.end === x - 1) last.end = x;
    else runs.push({ start: x, end: x });
  });
  return runs;
}

describe('the soldiers, posed', () => {
  it('draws exactly the poses the contract names, for every kind in both looks', () => {
    const expected = [
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ];
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set(expected));
    expect(new Set(Object.keys(SOLDIER_ART))).toEqual(new Set(SOLDIER_KINDS));
    expect([...LOOKS]).toEqual(['a', 'b']);
  });

  it('is 1.4x the old body, on the same feet', () => {
    // The old frame was 16x24 with its soles on row 22, six under its origin
    // row 16. The body now stands 31 rows, 1.4x its old 22; the frame adds a
    // row of headroom and room either side for a levelled spear and a body
    // lying full length.
    expect(SOLDIER_SPRITE).toEqual({ w: 32, h: 36 });
    expect(SOLE - SOLDIER_ORIGIN_ROW).toBe(22 - 16);
  });

  it('paints with no letter its palette lacks, in any kind or look', () => {
    for (const kind of SOLDIER_KINDS) {
      for (const look of LOOKS) {
        for (const rows of SOLDIER_STAMPS) expect(unknownLetters(rows, soldierPalette(kind, look)), `${kind} ${look}`).toEqual([]);
      }
    }
  });

  for (const kind of SOLDIER_KINDS) {
    for (const look of LOOKS) {
      describe(`${kind}, look ${look}`, () => {
        it('fills every pose at the declared size with real colours', () => {
          for (const pose of ALL_POSES) {
            const g = grid(kind, pose, look);
            expect(gridSize(g), poseKey(pose)).toEqual({ w: SOLDIER_SPRITE.w, h: SOLDIER_SPRITE.h });
            expect(raggedRows(g), poseKey(pose)).toEqual([]);
            expect(invalidColours(g), poseKey(pose)).toEqual([]);
            expect(countFilled(g), poseKey(pose)).toBeGreaterThan(200);
          }
        });

        it('stands on the ground row in every standing pose', () => {
          for (const pose of ALL_POSES.filter((p) => p.kind === 'idle' || p.kind === 'attack' || p.kind === 'hit')) {
            expect(grid(kind, pose, look)[SOLE]!.some((c) => c !== null), poseKey(pose)).toBe(true);
          }
        });

        it('keeps the feet apart on every walk and idle frame', () => {
          // Two boots, and three columns of daylight between them on the
          // narrowest frame, or the outline welds them into one.
          const sole = soldierPalette(kind, look).Z!;
          for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
            const runs = colourRuns(grid(kind, pose, look), sole, SOLE - 6, SOLE);
            expect(runs, poseKey(pose)).toHaveLength(2);
            expect(runs[1]!.start - runs[0]!.end - 1, poseKey(pose)).toBeGreaterThanOrEqual(3);
          }
        });

        it('moves on every walk frame: six drawings, not three repeated', () => {
          const walks = ALL_POSES.filter((p) => p.kind === 'walk').map((p) => JSON.stringify(grid(kind, p, look)));
          expect(new Set(walks).size).toBe(6);
        });

        it('breathes at attention: the idle frames are not all one drawing', () => {
          const idles = ALL_POSES.filter((p) => p.kind === 'idle').map((p) => JSON.stringify(grid(kind, p, look)));
          expect(new Set(idles).size).toBeGreaterThan(1);
        });

        it('strikes: four attack drawings, none of them a walk or an idle', () => {
          const attacks = ALL_POSES.filter((p) => p.kind === 'attack').map((p) => JSON.stringify(grid(kind, p, look)));
          const rest = ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle').map((p) => JSON.stringify(grid(kind, p, look)));
          expect(new Set(attacks).size).toBe(4);
          expect(attacks.filter((a) => rest.includes(a))).toEqual([]);
        });

        it('falls all the way: the last death frame lies on the ground', () => {
          expect(topRow(grid(kind, { kind: 'death', frame: 0 }, look))).toBeLessThan(12);
          const last = grid(kind, { kind: 'death', frame: 3 }, look);
          expect(topRow(last)).toBeGreaterThanOrEqual(18);
          expect(last[SOLE]!.some((c) => c !== null)).toBe(true);
        });

        it('wears no team trim: the trim argument changes nothing', () => {
          for (const pose of ALL_POSES) {
            expect(JSON.stringify(SOLDIER_ART[kind].grid(pose, '#39FF14', look)), poseKey(pose))
              .toBe(JSON.stringify(SOLDIER_ART[kind].grid(pose, '#E0301E', look)));
          }
        });

        it('is built once per pose, then reused', () => {
          const pose = ALL_POSES[0]!;
          expect(grid(kind, pose, look)).toBe(grid(kind, pose, look));
        });
      });
    }
  }

  it('draws the three kinds apart in every pose, so they are told apart on sight', () => {
    for (const look of LOOKS) {
      for (const pose of ALL_POSES) {
        const shapes = SOLDIER_KINDS.map((k) => JSON.stringify(grid(k, pose, look)));
        expect(new Set(shapes).size, `${look} ${poseKey(pose)}`).toBe(SOLDIER_KINDS.length);
      }
    }
  });

  it('draws two designs, not one in two colours', () => {
    // The silhouettes differ, not only the colours: compare filled masks.
    for (const kind of SOLDIER_KINDS) {
      const mask = (look: Look) => grid(kind, { kind: 'idle', frame: 0 }, look)
        .map((r) => r.map((c) => (c ? 1 : 0)).join('')).join('/');
      expect(mask('a'), kind).not.toBe(mask('b'));
    }
  });

  // The shieldman's guard is a rule in sim/soldiers.ts, and this is the
  // picture a player reads it off. If the shield stopped being drawn on the
  // leading side, the rule would still work and would stop making sense.
  it('puts the shieldman\'s shield on the side it is facing, in both looks', () => {
    for (const look of LOOKS) {
      const shield = soldierPalette('shieldman', look).F!;
      const cells = grid('shieldman', { kind: 'walk', frame: 0 }, look).flatMap((row) =>
        row.flatMap((c, x) => (c === shield ? [x] : [])));
      expect(cells.length, look).toBeGreaterThan(10);
      expect(Math.min(...cells), look).toBeGreaterThanOrEqual(SOLDIER_SPRITE.w / 2);
    }
  });

  it('gives every kind a charge-streak accent', () => {
    for (const kind of SOLDIER_KINDS) expect(SOLDIER_PALETTES[kind].accent, kind).toMatch(/^#[0-9A-F]{6}$/i);
  });

  /**
   * Structure is never painted in the outline ink: the ink is what
   * `selectiveOutline` darkens toward, and a part painted in it reads as a
   * seam. Checked against the source, since a finished grid cannot tell them
   * apart. The commander is painted the same way and checked here with them.
   */
  it.each([
    ['soldier-grids.ts', SOLDIER_KINDS.flatMap((k) => LOOKS.map((look) => soldierPalette(k, look)))],
    ['commander-grids.ts', LOOKS.map((look) => COMMANDER_PALETTES[look])],
  ] as const)('reaches for the outline ink in %s nowhere but the outline call', (file, palettes) => {
    const code = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const ink = /const INK = '(#[0-9A-Fa-f]{6})'/.exec(code)?.[1];
    expect(ink, 'the module declares its ink').toMatch(/^#/);
    const offenders = code.split('\n').filter((line) => /\bINK\b/.test(line))
      .filter((line) => !/selectiveOutline\(g, INK\)|const INK = /.test(line)).map((line) => line.trim());
    expect(offenders).toEqual([]);
    for (const pal of palettes) expect(Object.values(pal)).not.toContain(ink);
  });
});
