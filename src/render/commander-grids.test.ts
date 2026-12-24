/**
 * The mounted commander on the pose contract, checked as data. Every pose
 * is built here, so a pose the game can ask for and the art cannot
 * draw fails by name.
 */

import { describe, expect, it } from 'vitest';

import type { PixelGrid } from './pixel-grid';
import { ALL_POSES, poseKey, type Pose } from './pose';
import { countFilled, gridSize, invalidColours, raggedRows } from './grid-testkit';
import { unknownLetters } from './enemy-paint';
import {
  COMMANDER_ART, COMMANDER_COLOURS, COMMANDER_ORIGIN_ROW, COMMANDER_SPRITE, COMMANDER_STAMPS,
} from './commander-grids';
import { SOLDIER_SPRITE } from './soldier-grids';

const grid = (pose: Pose): PixelGrid => COMMANDER_ART.grid(pose, '');

/** The row the hooves stand on. */
const HOOF = COMMANDER_ORIGIN_ROW + 10;

const topRow = (g: PixelGrid): number => g.findIndex((r) => r.some((c) => c !== null));

/** The columns a colour occupies anywhere in rows `from..to`, as runs. See soldier-grids.test.ts. */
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

describe('the commander, posed', () => {
  it('is wider than a soldier, because he is mounted, and stands on the old ground point', () => {
    expect(COMMANDER_SPRITE).toEqual({ w: 52, h: 52 });
    expect(COMMANDER_SPRITE.w).toBeGreaterThan(SOLDIER_SPRITE.w);
    // The old 34x28 frame stood its hooves on row 26, ten under its origin row 16.
    expect(HOOF - COMMANDER_ORIGIN_ROW).toBe(26 - 16);
  });

  it('paints with no letter its palette lacks', () => {
    for (const rows of COMMANDER_STAMPS) expect(unknownLetters(rows, COMMANDER_COLOURS)).toEqual([]);
  });

  it('fills every pose at the declared size with real colours', () => {
    for (const pose of ALL_POSES) {
      const g = grid(pose);
      expect(gridSize(g), poseKey(pose)).toEqual({ w: COMMANDER_SPRITE.w, h: COMMANDER_SPRITE.h });
      expect(raggedRows(g), poseKey(pose)).toEqual([]);
      expect(invalidColours(g), poseKey(pose)).toEqual([]);
      expect(countFilled(g), poseKey(pose)).toBeGreaterThan(600);
    }
  });

  it('keeps all four hooves apart on every walk and idle frame', () => {
    // Four legs in two pairs, each pair swinging about a shared centre: a
    // pair that met would read as one wide hoof.
    const hoof = COMMANDER_COLOURS.Z!;
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
      const runs = colourRuns(grid(pose), hoof, HOOF - 4, HOOF);
      expect(runs, poseKey(pose)).toHaveLength(4);
      for (let i = 1; i < runs.length; i++) {
        expect(runs[i]!.start - runs[i - 1]!.end - 1, poseKey(pose)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('moves on every walk frame: six drawings', () => {
    const walks = ALL_POSES.filter((p) => p.kind === 'walk').map((p) => JSON.stringify(grid(p)));
    expect(new Set(walks).size).toBe(6);
  });

  it('stirs when standing: the idle frames are not all one drawing', () => {
    const idles = ALL_POSES.filter((p) => p.kind === 'idle').map((p) => JSON.stringify(grid(p)));
    expect(new Set(idles).size).toBeGreaterThan(1);
  });

  it('commands: four attack drawings, the first with the blade raised higher than at the walk', () => {
    const attacks = ALL_POSES.filter((p) => p.kind === 'attack').map((p) => JSON.stringify(grid(p)));
    expect(new Set(attacks).size).toBe(4);
    const blade = COMMANDER_COLOURS.I!;
    const shout = grid({ kind: 'attack', frame: 0 });
    const walk = grid({ kind: 'walk', frame: 0 });
    const highest = (g: PixelGrid) => g.findIndex((r) => r.includes(blade));
    // findIndex answers -1 for a blade drawn wholly off the top, which is
    // "less than" every row: the blade must be on the grid first.
    expect(highest(shout)).toBeGreaterThanOrEqual(0);
    expect(highest(shout)).toBeLessThan(highest(walk));
    // A blade whose top cell sits on row 0 may run on past the edge; a row
    // of air above it proves none of it was cut.
    expect(highest(shout)).toBeGreaterThan(0);
  });

  it('keeps the whole head on the grid with the eyes open: the circlet is never cut', () => {
    // The eye is on the head stamp's sixth row, so the head's top row is
    // five above it. The rider's eye is the leftmost eye: the horse's is
    // on its head, ahead of him.
    const eye = COMMANDER_COLOURS.e!;
    const open = ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'attack' || (p.kind === 'idle' && p.frame < 3));
    for (const pose of open) {
      const cells = grid(pose).flatMap((r, y) => r.flatMap((c, x) => (c === eye ? [{ x, y }] : [])));
      const rider = cells.reduce((a, b) => (b.x < a.x ? b : a));
      expect(rider.y - 5, poseKey(pose)).toBeGreaterThanOrEqual(0);
    }
  });

  it('goes down: the last death frame is low on the ground', () => {
    expect(topRow(grid({ kind: 'death', frame: 0 }))).toBeLessThan(12);
    expect(topRow(grid({ kind: 'death', frame: 3 }))).toBeGreaterThanOrEqual(24);
  });

  it('wears no team trim: the trim argument changes nothing', () => {
    const pose = ALL_POSES[0]!;
    expect(JSON.stringify(COMMANDER_ART.grid(pose, '#39FF14')))
      .toBe(JSON.stringify(COMMANDER_ART.grid(pose, '#E0301E')));
  });

  it('is built once per pose, then reused', () => {
    const pose = ALL_POSES[0]!;
    expect(grid(pose)).toBe(grid(pose));
  });
});
