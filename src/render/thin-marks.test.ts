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
import { CROSS_RED, guardGrid } from './guard-grids';
import { paintArrow, paintChestCross, paintLantern, paintQuiver, paintRoundShield, paintSpear } from './guards/kits';
import { paintLance, paintSaddleCloth, paintStirrup } from './guards/mounted';
import { BOWSTRING, CROSS_SHADE, paletteFor } from './guards/palettes';
import { HABIT, HOOD, IRON_CAP, JACK, paintSkirt } from './guards/parts';
import { SOLDIER_ART, soldierPalette } from './soldier-grids';
import { COMMANDER_ART, COMMANDER_COLOURS } from './commander-grids';
import { stamp } from './paint-kit';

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
const paintedAlone = (paint: (g: PixelGrid) => void): PixelGrid => {
  const g = makePixelGrid(48, 41);
  paint(g);
  return g;
};

/** Every guard part that paints a mark in the trim or the cross colours. */
const GUARD_MARKS: Readonly<Record<string, PixelGrid>> = {
  'jack': paintedAlone((g) => stamp(g, JACK, 2, 2, GUARD_PAL)),
  'habit': paintedAlone((g) => stamp(g, HABIT, 2, 2, paletteFor('priest', TRIM))),
  'iron cap': paintedAlone((g) => stamp(g, IRON_CAP.rows, 2, 2, GUARD_PAL)),
  'hood': paintedAlone((g) => stamp(g, HOOD.rows, 2, 2, GUARD_PAL)),
  'chest cross': paintedAlone((g) => paintChestCross(g, { x: 0, y: 0 })),
  'round shield': paintedAlone((g) => paintRoundShield(g, GUARD_PAL, { x: 10, y: 10 })),
  'arrow': paintedAlone((g) => paintArrow(g, GUARD_PAL, { x: 4, y: 10 }, 12)),
  'quiver': paintedAlone((g) => paintQuiver(g, GUARD_PAL, { x: 8, y: 8 }, { x: 11, y: 19 })),
  'saddle cloth': paintedAlone((g) => paintSaddleCloth(g, GUARD_PAL, { x: 15, y: 20 })),
  'lance carried': paintedAlone((g) => paintLance(g, GUARD_PAL, { x: 30, y: 19 }, { x: 39, y: 2 })),
  'lance lowered': paintedAlone((g) => paintLance(g, GUARD_PAL, { x: 29, y: 18 }, { x: 45, y: 8 })),
  'lance level': paintedAlone((g) => paintLance(g, GUARD_PAL, { x: 33, y: 18 }, { x: 47, y: 16 })),
};

describe('thin marks', () => {
  it('draws the guard archer\'s bowstring two cells thick in every pose, the dropped bow\'s too', () => {
    for (const pose of ALL_POSES) {
      const g = guardGrid('archer', pose, 0, TRIM);
      expect(g.flat().includes(BOWSTRING), `${poseKey(pose)} has a string`).toBe(true);
      expectTwoThick(g, colourAt(g, BOWSTRING), poseKey(pose));
    }
  });

  it('finds a mark one cell across when there is one', () => {
    const g = paintedAlone((h) => { h[0]![0] = TRIM; h[0]![1] = TRIM; h[1]![0] = TRIM; h[1]![1] = TRIM; h[5]![5] = TRIM; h[5]![6] = TRIM; });
    expect(oneAcross(g, TRIM)).toEqual(['5,5', '6,5']);
  });

  it.each(Object.keys(GUARD_MARKS))('paints the guards\' %s marks two cells across both ways', (part) => {
    const g = GUARD_MARKS[part]!;
    for (const colour of MARK_COLOURS) expect(oneAcross(g, colour), `${part} in ${colour}`).toEqual([]);
  });

  it('draws the bowman\'s bowstring two cells thick in every pose', () => {
    const string = soldierPalette('archer').Y!;
    for (const pose of ALL_POSES) {
      const g = SOLDIER_ART.archer.grid(pose, '');
      expectTwoThick(g, colourAt(g, string), poseKey(pose));
    }
  });

  it('draws the commander\'s reins two cells thick between the hand and the bit', () => {
    // Columns 34 to 41 hold the reins and nothing else in the rein leather:
    // the hand and the saddle are behind them, the bridle ahead.
    const leather = COMMANDER_COLOURS.b!;
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
      const g = COMMANDER_ART.grid(pose, '');
      const reins = (x: number, y: number): boolean => x >= 34 && x <= 41 && y < 30 && g[y]?.[x] === leather;
      expect(g.some((r, y) => r.some((_, x) => reins(x, y))), `${poseKey(pose)} has reins`).toBe(true);
      expectTwoThick(g, reins, poseKey(pose));
    }
  });
});

/**
 * The guards' details that are not in the trim, painted alone: the part, and
 * the letters of the marks on it.
 */
const GUARD_DETAILS: Readonly<Record<string, { readonly grid: PixelGrid; readonly letters: string }>> = {
  'jack: quilting, belt and buckle': { grid: paintedAlone((g) => stamp(g, JACK, 2, 2, GUARD_PAL)), letters: 'Ccdmg' },
  'habit: cowl, folds and cord': { grid: paintedAlone((g) => stamp(g, HABIT, 2, 2, GUARD_PAL)), letters: 'HhCcd' },
  'iron cap: lit pads of the coif': { grid: paintedAlone((g) => stamp(g, IRON_CAP.rows, 2, 2, GUARD_PAL)), letters: 'C' },
  'lantern: hook, caps and glass': { grid: paintedAlone((g) => paintLantern(g, GUARD_PAL, { x: 10, y: 10 }, 'dim')), letters: 'qg!' },
  'quiver: mouth, base and arrows': { grid: paintedAlone((g) => paintQuiver(g, GUARD_PAL, { x: 8, y: 12 }, { x: 11, y: 23 })), letters: 'MRC' },
  'spear upright: socket': { grid: paintedAlone((g) => paintSpear(g, GUARD_PAL, { x: 8, y: 27 }, { x: 8, y: 5 })), letters: 'vV' },
  'spear level: socket': { grid: paintedAlone((g) => paintSpear(g, GUARD_PAL, { x: 4, y: 20 }, { x: 24, y: 18 })), letters: 'vV' },
  'stirrup': { grid: paintedAlone((g) => paintStirrup(g, GUARD_PAL, { x: 24, y: 29 })), letters: 'V' },
};

describe('guard details are two cells across at least, in both axes', () => {
  it.each(Object.keys(GUARD_DETAILS))('%s', (part) => {
    const { grid: g, letters } = GUARD_DETAILS[part]!;
    // A pair of socket tones is one mark in two tones, lit and shaded, so it is judged as one.
    const marks = letters === 'vV' ? ['vV'] : [...letters];
    for (const mark of marks) {
      const colours = [...mark].map((ch) => GUARD_PAL[ch]!);
      const is = (x: number, y: number): boolean => colours.includes(g[y]?.[x] ?? '');
      expect(g.some((r, y) => r.some((_, x) => is(x, y))), `${mark} is painted`).toBe(true);
      expect(oneCellWide(g, is, NOTHING_OVER), mark).toEqual([]);
    }
  });

  it('the round shield\'s wood has no seam across it', () => {
    // Left of the centre and above the band the wood is lit. Its shade is on the lower right.
    const at = { x: 12, y: 12 };
    const g = paintedAlone((h) => paintRoundShield(h, GUARD_PAL, at));
    const lit = g.slice(at.y - 5, at.y - 1).flatMap((r) => r.slice(at.x - 4, at.x));
    expect(lit).toContain(GUARD_PAL.R);
    expect(lit).not.toContain(GUARD_PAL.q);
  });

  it('the fold in a skirt, at every sway', () => {
    // A jack hangs its skirt two rows and a habit six. The fold follows the
    // sway down in steps, so it is measured across: two columns on each of its
    // rows, and two rows or none.
    for (const hem of [2, 6])
      for (let sway = -2; sway <= 3; sway++) {
        const g = paintedAlone((h) => paintSkirt(h, GUARD_PAL, { x: 14, y: 10 }, 10 + hem, sway));
        // The front edge is shaded two cells deep from column 22 on. Left of it the shade is the fold.
        const widths = g.map((r) => r.filter((c, x) => x < 22 && c === GUARD_PAL.d).length).filter((n) => n > 0);
        expect(widths.length, `hem ${hem} sway ${sway} rows`).not.toBe(1);
        expect(widths.every((n) => n === 2), `hem ${hem} sway ${sway} widths ${widths.join()}`).toBe(true);
      }
  });

  it('the horse\'s bridle and hooves', () => {
    const pal = paletteFor('knight', TRIM);
    const coat = ['1', '2', '3', '4', '5', '6'].map((ch) => pal[ch]!);
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
      const g = guardGrid('knight', pose, 0, TRIM);
      // The bridle is ahead of column 34. The lance and its pennon pass over it.
      const bridle = (x: number, y: number): boolean => x >= 34 && g[y]?.[x] === pal.m;
      expect(g.some((r, y) => r.some((_, x) => bridle(x, y))), `${poseKey(pose)} has a bridle`).toBe(true);
      expect(oneCellWide(g, bridle, paintedOtherThan(g, coat)), `${poseKey(pose)} bridle`).toEqual([]);
    }
    // At rest no near leg passes over a far hoof.
    for (const pose of ALL_POSES.filter((p) => p.kind === 'idle')) {
      expect(oneAcross(guardGrid('knight', pose, 0, TRIM), pal['7']!), `${poseKey(pose)} hooves`).toEqual([]);
    }
  });
});

/** What a later part paints over: a cell of it beside a mark is the mark passing behind. */
type Cover = (x: number, y: number) => boolean;

const NOTHING_OVER: Cover = () => false;

/**
 * Every cell of a mark that is one cell across, as `x,y`: no mark cell beside
 * it, or none above or below it. Empty is the pass. The grid form of the rule
 * `foes/one-cell-marks.test.ts` holds the stamps to. A neighbour under `cover`
 * counts as the mark, because a later part hides the mark there.
 */
function oneCellWide(g: PixelGrid, isMark: (x: number, y: number) => boolean, cover: Cover): string[] {
  const near = (x: number, y: number): boolean => isMark(x, y) || cover(x, y);
  const out: string[] = [];
  g.forEach((row, y) => row.forEach((_, x) => {
    if (!isMark(x, y)) return;
    const across = near(x - 1, y) || near(x + 1, y);
    const down = near(x, y - 1) || near(x, y + 1);
    if (!across || !down) out.push(`${x},${y}`);
  }));
  return out;
}

/** Cells of the mark with no mark cell beside, above or below them: a pixel on its own. */
function alone(g: PixelGrid, isMark: (x: number, y: number) => boolean): string[] {
  const out: string[] = [];
  g.forEach((row, y) => row.forEach((_, x) => {
    if (!isMark(x, y)) return;
    if (!isMark(x - 1, y) && !isMark(x + 1, y) && !isMark(x, y - 1) && !isMark(x, y + 1)) out.push(`${x},${y}`);
  }));
  return out;
}

/** A cover of every painted cell whose colour is not one of `own`: the parts drawn over a layer. */
const paintedOtherThan = (g: PixelGrid, own: readonly string[]): Cover => (x, y) => {
  const c = g[y]?.[x];
  return c !== null && c !== undefined && !own.includes(c);
};

/** The rows, top first, of a column that hold one of `colours`. */
const rowsOf = (g: PixelGrid, x: number, colours: readonly string[]): number[] =>
  g.flatMap((row, y) => (colours.includes(row[x] ?? '') ? [y] : []));

const STANDING = ALL_POSES.filter((p) => p.kind !== 'death' || p.frame < 2);

describe('garrison marks are two cells across at least, in both axes', () => {
  it('finds a one-cell mark when there is one, and lets a cover stand in for the mark', () => {
    const g: PixelGrid = [['a', 'a', null], ['a', 'a', null], [null, 'b', 'a']];
    expect(oneCellWide(g, colourAt(g, 'a'), NOTHING_OVER)).toEqual(['2,2']);
    expect(oneCellWide(g, colourAt(g, 'a'), colourAt(g, 'b'))).toEqual(['2,2']);
    const h: PixelGrid = [['a', 'b'], ['a', 'b']];
    expect(oneCellWide(h, colourAt(h, 'a'), NOTHING_OVER)).toEqual(['0,0', '0,1']);
    expect(oneCellWide(h, colourAt(h, 'a'), colourAt(h, 'b'))).toEqual([]);
    expect(alone([['a', null, 'a'], [null, null, 'a']], colourAt([['a', null, 'a'], [null, null, 'a']], 'a'))).toEqual(['0,0']);
  });

  it('the spear head: no steel cell stands alone', () => {
    // The shaft runs on the diagonal two cells thick, a staircase the rule
    // across both axes would fault, so the barbs either side of it are held
    // to the weaker rule: none is a pixel on its own.
    const pal = soldierPalette('spearman');
    for (const pose of ALL_POSES) {
      const g = SOLDIER_ART.spearman.grid(pose, '');
      const steel = (x: number, y: number): boolean => g[y]?.[x] === pal.I || g[y]?.[x] === pal.i;
      expect(alone(g, steel), poseKey(pose)).toEqual([]);
    }
  });

  it('the shieldman\'s breastplate ridge, where the arm and the shield leave it showing', () => {
    // Columns 15 to 21 above row 23 hold the ridge and nothing else in the
    // plate's deep tone: the helm is above it and the shield's rim is right of
    // it. The arm and the shield are drawn over the ridge, and the shield's
    // rim shares the plate's light tone, so the light tone is left out of the
    // trunk's own colours.
    const pal = soldierPalette('shieldman');
    for (const pose of STANDING) {
      const g = SOLDIER_ART.shieldman.grid(pose, '');
      const ridge = (x: number, y: number): boolean => x >= 15 && x <= 21 && y >= 13 && y <= 22 && g[y]?.[x] === pal.N;
      const trunk = [pal.T!, pal.t!, pal.u!, pal.U!, pal.N!];
      expect(oneCellWide(g, ridge, paintedOtherThan(g, trunk)), poseKey(pose)).toEqual([]);
    }
  });

  it('the bowman\'s quilting', () => {
    // Columns 12 to 15 between the collar and the belt, where the near arm does
    // not reach at the walk or at attention.
    const pal = soldierPalette('archer');
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
      const g = SOLDIER_ART.archer.grid(pose, '');
      const belt = rowsOf(g, 13, [pal.b!]).find((y) => y > 17)!;
      const quilt = (x: number, y: number): boolean => x >= 12 && x <= 15 && y >= 14 && y < belt && g[y]?.[x] === pal.u;
      expect(g.some((r, y) => r.some((_, x) => quilt(x, y))), `${poseKey(pose)} has quilting`).toBe(true);
      expect(oneCellWide(g, quilt, NOTHING_OVER), poseKey(pose)).toEqual([]);
    }
  });

  it('the arrow\'s head', () => {
    const pal = soldierPalette('archer');
    for (const frame of [0, 1, 2] as const) {
      const g = SOLDIER_ART.archer.grid({ kind: 'attack', frame }, '');
      const steel = (x: number, y: number): boolean => g[y]?.[x] === pal.I || g[y]?.[x] === pal.i;
      expect(g.some((r, y) => r.some((_, x) => steel(x, y))), `attack ${frame} has a head`).toBe(true);
      expect(oneCellWide(g, steel, NOTHING_OVER), `attack ${frame}`).toEqual([]);
    }
  });

  /**
   * The caparison's cloth and the horse under it. Anything else on the cloth
   * is drawn over it: the gold, the crown, the rider and the reins.
   */
  const underGold = (): readonly string[] => {
    const pal = COMMANDER_COLOURS;
    return [pal.P!, pal.p!, pal.o!, pal.O!, pal.A!, pal.a!, pal.c!, pal.C!, pal.V!, pal.v!];
  };
  /** The same, with the caparison's gold: over it are the crown, the rider and the reins. */
  const underRider = (): readonly string[] => [...underGold(), COMMANDER_COLOURS.G!, COMMANDER_COLOURS.g!];

  it('the caparison\'s seams', () => {
    for (const pose of ALL_POSES) {
      const g = COMMANDER_ART.grid(pose, '');
      expect(oneCellWide(g, colourAt(g, COMMANDER_COLOURS.o!), paintedOtherThan(g, underGold())), poseKey(pose)).toEqual([]);
    }
  });

  it('the caparison\'s gold edge and the gold band over its hem', () => {
    // Per column: the gold run, two rows at most, directly over the cloth's
    // first row and directly under its last. The crown on the flank sits
    // between them and is not judged here, nor are the last two death frames,
    // where the dropped sword's gold guard lies across the hem.
    const pal = COMMANDER_COLOURS;
    const gold = [pal.G!, pal.g!];
    for (const pose of STANDING) {
      const g = COMMANDER_ART.grid(pose, '');
      const bands = new Set<string>();
      for (let x = 13; x <= 36; x++) {
        const cloth = rowsOf(g, x, [pal.P!, pal.p!, pal.o!]);
        if (cloth.length === 0) continue;
        const first = cloth[0]!, last = cloth[cloth.length - 1]!;
        for (const run of [[first - 1, first - 2], [last + 1, last + 2]]) {
          for (const r of run) {
            if (!gold.includes(g[r]?.[x] ?? '')) break;
            bands.add(`${x},${r}`);
          }
        }
      }
      expect(bands.size, `${poseKey(pose)} has gold`).toBeGreaterThan(0);
      for (const colour of gold) {
        const mark = (x: number, y: number): boolean => bands.has(`${x},${y}`) && g[y]?.[x] === colour;
        expect(oneCellWide(g, mark, paintedOtherThan(g, underRider())), `${poseKey(pose)} ${colour}`).toEqual([]);
      }
    }
  });

  it('the gold fringe under the banner', () => {
    // Per column of the flag: the two rows under its lowest cloth cell. At the
    // walk and at rest the pole stands upright and the flag is clear of the
    // rider's gold; on the charge it tips back over his head.
    const pal = COMMANDER_COLOURS;
    const gold = [pal.G!, pal.g!];
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
      const g = COMMANDER_ART.grid(pose, '');
      const fringe = new Set<string>();
      for (let x = 0; x < g[0]!.length; x++) {
        const flag = rowsOf(g, x, [pal.F!, pal.f!]).filter((y) => y < 20);
        const low = flag[flag.length - 1];
        if (low === undefined) continue;
        for (const r of [low + 1, low + 2]) if (gold.includes(g[r]?.[x] ?? '')) fringe.add(`${x},${r}`);
      }
      expect(fringe.size, `${poseKey(pose)} has a fringe`).toBeGreaterThan(0);
      for (const colour of gold) {
        const mark = (x: number, y: number): boolean => fringe.has(`${x},${y}`) && g[y]?.[x] === colour;
        expect(oneCellWide(g, mark, NOTHING_OVER), `${poseKey(pose)} ${colour}`).toEqual([]);
      }
    }
  });
});
