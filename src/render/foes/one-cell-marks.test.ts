/**
 * Marks one cell wide do not reach the screen: the canvas only ever scales
 * down, and a fractional factor deletes whole pixel rows (see CLAUDE.md,
 * Sprites). The hand-drawn foe stamps are checked for one as letter rows,
 * before the outline pass can hide one behind its ink. The posed bosses are
 * drawn from shapes instead, so their finished grids are checked: each small
 * mark has a tone of its own, and is found by it.
 */

import { describe, expect, it } from 'vitest';

import { ALL_POSES, poseKey, type Pose } from '../pose';
import type { PixelGrid } from '../pixel-grid';
import { Mask, strands, type BossArt } from './boss-kit';
import { CROW_WINGS, WING_POSITIONS } from './crow-wings';
import { DARK_ARCHER_ART, DARK_ARCHER_MARKS } from './dark-archer';
import { DARK_KNIGHT_ART, DARK_KNIGHT_MARKS } from './dark-knight';
import { MINOTAUR_ART, MINOTAUR_MARKS } from './minotaur';

/**
 * Every filled cell of a stamp that is one cell across, as `x,y`: no filled
 * neighbour beside it, or none above or below it. Empty is the pass.
 */
function thinCells(rows: readonly string[]): string[] {
  const on = (x: number, y: number): boolean => (rows[y]?.[x] ?? '.') !== '.';
  const out: string[] = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    const across = on(x - 1, y) || on(x + 1, y);
    const down = on(x, y - 1) || on(x, y + 1);
    if (!across || !down) out.push(`${x},${y}`);
  }));
  return out;
}

describe('hand-drawn foe marks are two cells across at least', () => {
  it('finds a one-cell mark when there is one', () => {
    expect(thinCells(['22', '22'])).toEqual([]);
    expect(thinCells(['2.', '32'])).toEqual(['0,0', '1,1']);
    expect(thinCells(['22', '..', '.3'])).toEqual(['0,0', '1,0', '1,2']);
  });

  for (const position of WING_POSITIONS) {
    it(`the crow's ${position} wing`, () => {
      expect(thinCells(CROW_WINGS[position].rows)).toEqual([]);
    });
  }
});

/**
 * The cells `on` picks out of a grid, and those of them in no two by two block
 * of such cells: what a downscale can delete.
 */
function measure(g: PixelGrid, on: (c: string | null) => boolean): { cells: number; thin: string[] } {
  const at = (x: number, y: number): boolean => on(g[y]?.[x] ?? null);
  const block = (x: number, y: number): boolean => at(x, y) && at(x + 1, y) && at(x, y + 1) && at(x + 1, y + 1);
  const thin: string[] = [];
  let cells = 0;
  g.forEach((row, y) => row.forEach((_, x) => {
    if (!at(x, y)) return;
    cells++;
    if (!block(x, y) && !block(x - 1, y) && !block(x, y - 1) && !block(x - 1, y - 1)) thin.push(`${x},${y}`);
  }));
  return { cells, thin };
}

const IDLE: Pose = { kind: 'idle', frame: 0 };
/** The idle's out-breath, the one standing pose that shows it. */
const SNORT: Pose = { kind: 'idle', frame: 3 };
const standing = ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle');
const onFeet = ALL_POSES.filter((p) => p.kind !== 'death');

/** The marks nothing is drawn over in the idle, so every cell of them must hold. */
const CLEAR_MARKS: readonly { art: BossArt; mark: string; tone: string; pose: Pose }[] = [
  { art: DARK_ARCHER_ART, mark: 'band', tone: DARK_ARCHER_MARKS.band, pose: IDLE },
  { art: DARK_ARCHER_ART, mark: 'tooth', tone: DARK_ARCHER_MARKS.tooth, pose: IDLE },
  ...Object.entries(MINOTAUR_MARKS).map(([mark, tone]) => (
    { art: MINOTAUR_ART, mark, tone, pose: mark === 'breath' ? SNORT : IDLE })),
];

/** The pelts, whose strands run under an arm or a chest that cuts some of them short. */
const PELTS: readonly { art: BossArt; tone: string }[] = [
  { art: DARK_ARCHER_ART, tone: DARK_ARCHER_MARKS.strand },
  { art: DARK_KNIGHT_ART, tone: DARK_KNIGHT_MARKS.strand },
];

describe("the bosses' small marks are two cells across at least, both ways", () => {
  it('measures a thin cell as thin', () => {
    const only = (c: string | null): boolean => c === '#111111';
    const k = '#111111';
    expect(measure([[k, k], [k, k]], only)).toEqual({ cells: 4, thin: [] });
    expect(measure([[k, k, k], [k, k, null]], only)).toEqual({ cells: 5, thin: ['2,0'] });
    expect(measure([[k, k, k]], only)).toEqual({ cells: 3, thin: ['0,0', '1,0', '2,0'] });
  });

  it.each(CLEAR_MARKS)('$art.name: $mark', ({ art, tone, pose }) => {
    const { cells, thin } = measure(art.grid(pose), (c) => c === tone);
    expect(cells).toBeGreaterThan(0);
    expect(thin).toEqual([]);
  });

  it.each(PELTS)('$art.name: the strands of the pelt, wherever the body leaves them whole', ({ art, tone }) => {
    for (const p of standing) {
      const { cells, thin } = measure(art.grid(p), (c) => c === tone);
      expect(cells, poseKey(p)).toBeGreaterThan(0);
      expect(thin.length / cells, poseKey(p)).toBeLessThan(1 / 3);
    }
  });

  it.each([DARK_ARCHER_ART, DARK_KNIGHT_ART, MINOTAUR_ART])('$name: the eye', (art) => {
    for (const p of onFeet) {
      const { eyes } = art.rig(p);
      const x = Math.min(...eyes.map((e) => e.x)), y = Math.min(...eyes.map((e) => e.y));
      expect(eyes, poseKey(p)).toEqual([{ x, y }, { x: x + 1, y }, { x, y: y + 1 }, { x: x + 1, y: y + 1 }]);
    }
    // In the idle nothing passes in front of it, so all four cells are lit alike.
    const g = art.grid(IDLE);
    const lit = art.rig(IDLE).eyes.map((e) => g[e.y + art.originRow]?.[e.x + art.sprite.w / 2]);
    expect(new Set(lit).size).toBe(1);
  });
});

describe('the mask operations that keep a mark whole', () => {
  it('drops the slivers of a mask and keeps its blocks', () => {
    const m = new Mask(6, 4).rect(0, 0, 3, 2).rect(3, 0, 3, 1).solid();
    expect(m.cells()).toEqual(new Mask(6, 4).rect(0, 0, 3, 2).cells());
  });

  it('keeps only the cells another mask has', () => {
    const m = new Mask(4, 4).rect(0, 0, 4, 2).clip(new Mask(4, 4).rect(1, 1, 2, 2));
    expect(m.cells()).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }]);
  });

  it('strands a pelt in whole tufts, inside its edge', () => {
    const pelt = new Mask(24, 18).rect(2, 2, 20, 14);
    const tufts = strands(pelt);
    expect(tufts.cells().length).toBeGreaterThan(0);
    expect(tufts.solid().cells()).toEqual(strands(pelt).cells());
    for (const { x, y } of tufts.cells()) expect(pelt.has(x, y)).toBe(true);
  });
});
