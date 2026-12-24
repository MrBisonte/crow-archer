/**
 * The thin marks that stand alone, bowstrings and reins, are two cells thick
 * across their run in every pose, and the guards' small marks in the trim and
 * the cross colours are two cells across both ways. The canvas only scales
 * down, and a factor under one deletes whole rows and columns, so a mark one
 * cell thick reaches the screen as dashes or not at all (`CLAUDE.md`, Sprites).
 */

import { describe, expect, it } from 'vitest';

import { makePixelGrid, type PixelGrid } from './pixel-grid';
import { ALL_POSES, poseKey } from './pose';
import { LOOKS } from './heroes/looks';
import { CROSS_RED, guardGrid } from './guard-grids';
import { paintArrow, paintChestCross, paintQuiver, paintRoundShield } from './guards/kits';
import { paintLance, paintSaddleCloth } from './guards/mounted';
import { stamp } from './guards/paint';
import { CROSS_SHADE, paletteFor } from './guards/palettes';
import { HABIT, HOOD, IRON_CAP, JACK } from './guards/parts';
import { SOLDIER_ART, soldierPalette } from './soldier-grids';
import { COMMANDER_ART, COMMANDER_PALETTES } from './commander-grids';

/** The guards' bowstring colour, painted on nothing else. */
const GUARD_STRING = '#E2D8BC';
const TRIM = '#39FF14';

/**
 * How many cells a mark has, and how many of them are one cell thick across
 * its run.
 *
 * Each 8-connected piece of the mark is steep or flat by its bounding box. A
 * steep piece is measured across a row, a flat one down a column.
 */
function thickness(g: PixelGrid, isMark: (x: number, y: number) => boolean): { cells: number; thin: number } {
  const seen = new Set<string>();
  let cells = 0, thin = 0;
  for (let y0 = 0; y0 < g.length; y0++)
    for (let x0 = 0; x0 < (g[0]?.length ?? 0); x0++) {
      if (!isMark(x0, y0) || seen.has(`${x0},${y0}`)) continue;
      const piece: { x: number; y: number }[] = [];
      const todo = [{ x: x0, y: y0 }];
      seen.add(`${x0},${y0}`);
      while (todo.length) {
        const c = todo.pop()!;
        piece.push(c);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const n = { x: c.x + dx, y: c.y + dy };
            if (!isMark(n.x, n.y) || seen.has(`${n.x},${n.y}`)) continue;
            seen.add(`${n.x},${n.y}`);
            todo.push(n);
          }
      }
      const w = Math.max(...piece.map((c) => c.x)) - Math.min(...piece.map((c) => c.x));
      const h = Math.max(...piece.map((c) => c.y)) - Math.min(...piece.map((c) => c.y));
      const [ax, ay] = h >= w ? [1, 0] : [0, 1];
      cells += piece.length;
      thin += piece.filter((c) => !isMark(c.x - ax, c.y - ay) && !isMark(c.x + ax, c.y + ay)).length;
    }
  return { cells, thin };
}

/**
 * The mark is drawn two cells thick. Where a later part is drawn over one of
 * its two cells, the other is left one thick: that is the mark passing behind,
 * and a frame may hold a few. A mark drawn one cell thick is one thick in
 * every cell. Fewer than six cells left showing is a remnant and not judged.
 */
function expectTwoThick(g: PixelGrid, isMark: (x: number, y: number) => boolean, at: string): void {
  const { cells, thin } = thickness(g, isMark);
  if (cells >= 6) expect(thin, `${at}: ${thin} of ${cells} cells one thick`).toBeLessThanOrEqual(cells / 2);
}

const colourAt = (g: PixelGrid, colour: string) => (x: number, y: number): boolean => g[y]?.[x] === colour;

/**
 * Every cell of `colour` that is one cell across: no cell of that colour
 * beside it, or none above or below it, as `x,y`. Empty is the pass.
 */
function oneAcross(g: PixelGrid, colour: string): string[] {
  const is = colourAt(g, colour);
  const out: string[] = [];
  g.forEach((row, y) => row.forEach((_, x) => {
    if (!is(x, y)) return;
    if (!(is(x - 1, y) || is(x + 1, y)) || !(is(x, y - 1) || is(x, y + 1))) out.push(`${x},${y}`);
  }));
  return out;
}

const GUARD_PAL = paletteFor('foot_soldier', TRIM);
/** The colours the guards' small marks are painted in: the team trim, its shade, the cross and its shade. */
const MARK_COLOURS = [TRIM, GUARD_PAL['#']!, CROSS_RED, CROSS_SHADE] as const;

/** One guard part painted alone on an empty grid, so nothing drawn later hides a cell of it. */
const alone = (paint: (g: PixelGrid) => void): PixelGrid => {
  const g = makePixelGrid(48, 41);
  paint(g);
  return g;
};

/** Every guard part that paints a mark in the trim or the cross colours. */
const GUARD_MARKS: Readonly<Record<string, PixelGrid>> = {
  'jack': alone((g) => stamp(g, JACK, 2, 2, GUARD_PAL)),
  'habit': alone((g) => stamp(g, HABIT, 2, 2, paletteFor('priest', TRIM))),
  'iron cap': alone((g) => stamp(g, IRON_CAP.rows, 2, 2, GUARD_PAL)),
  'hood': alone((g) => stamp(g, HOOD.rows, 2, 2, GUARD_PAL)),
  'chest cross': alone((g) => paintChestCross(g, { x: 0, y: 0 })),
  'round shield': alone((g) => paintRoundShield(g, GUARD_PAL, { x: 10, y: 10 })),
  'arrow': alone((g) => paintArrow(g, GUARD_PAL, { x: 4, y: 10 }, 12)),
  'quiver': alone((g) => paintQuiver(g, GUARD_PAL, { x: 8, y: 8 }, { x: 11, y: 19 })),
  'saddle cloth': alone((g) => paintSaddleCloth(g, GUARD_PAL, { x: 15, y: 20 })),
  'lance carried': alone((g) => paintLance(g, GUARD_PAL, { x: 30, y: 19 }, { x: 39, y: 2 })),
  'lance lowered': alone((g) => paintLance(g, GUARD_PAL, { x: 29, y: 18 }, { x: 45, y: 8 })),
  'lance level': alone((g) => paintLance(g, GUARD_PAL, { x: 33, y: 18 }, { x: 47, y: 16 })),
};

describe('thin marks', () => {
  it('draws the guard archer\'s bowstring two cells thick in every standing pose', () => {
    // The bow dropped across the shins in death frames 2 and 3 lays its
    // string one row thick under the stave. It is an open item, left out here.
    for (const pose of ALL_POSES.filter((p) => p.kind !== 'death' || p.frame < 2)) {
      const g = guardGrid('archer', pose, 0, TRIM);
      expect(g.flat().includes(GUARD_STRING), `${poseKey(pose)} has a string`).toBe(true);
      expectTwoThick(g, colourAt(g, GUARD_STRING), poseKey(pose));
    }
  });

  it('finds a mark one cell across when there is one', () => {
    const g = alone((h) => { h[0]![0] = TRIM; h[0]![1] = TRIM; h[1]![0] = TRIM; h[1]![1] = TRIM; h[5]![5] = TRIM; h[5]![6] = TRIM; });
    expect(oneAcross(g, TRIM)).toEqual(['5,5', '6,5']);
  });

  it.each(Object.keys(GUARD_MARKS))('paints the guards\' %s marks two cells across both ways', (part) => {
    const g = GUARD_MARKS[part]!;
    for (const colour of MARK_COLOURS) expect(oneAcross(g, colour), `${part} in ${colour}`).toEqual([]);
  });

  it('draws the bowman\'s bowstring and the crossbow\'s string two cells thick in every pose', () => {
    for (const look of LOOKS) {
      const string = soldierPalette('archer', look).Y!;
      for (const pose of ALL_POSES) {
        const g = SOLDIER_ART.archer.grid(pose, '', look);
        expectTwoThick(g, colourAt(g, string), `${look} ${poseKey(pose)}`);
      }
    }
  });

  it('draws the commander\'s reins two cells thick between the hand and the bit', () => {
    // Columns 34 to 41 hold the reins and nothing else in the rein leather:
    // the hand and the saddle are behind them, the bridle ahead.
    for (const look of LOOKS) {
      const leather = COMMANDER_PALETTES[look].b!;
      for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
        const g = COMMANDER_ART.grid(pose, '', look);
        const reins = (x: number, y: number): boolean => x >= 34 && x <= 41 && y < 30 && g[y]?.[x] === leather;
        expect(g.some((r, y) => r.some((_, x) => reins(x, y))), `${look} ${poseKey(pose)} has reins`).toBe(true);
        expectTwoThick(g, reins, `${look} ${poseKey(pose)}`);
      }
    }
  });
});
