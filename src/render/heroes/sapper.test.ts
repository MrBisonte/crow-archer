/**
 * The sapper on the pose contract, checked as data (see ../grid-testkit.ts for
 * why a picture is not the assertion). Every pose is built here, so a pose a
 * runtime can ask for and the art cannot draw fails by name.
 */

import { describe, expect, it } from 'vitest';

import { SAPPER_ART, SAPPER_ORIGIN_ROW, SAPPER_SPRITE, THROW_STRIKE_SECS, throwAttack, limb } from './sapper';
import { MISSING } from '../paint-kit';
import { makePixelGrid } from '../pixel-grid';
import { MIN_LEG_GAP } from './stride';
import { ALL_POSES, RELEASE_POSE_SECS, poseKey, selectPose, ALIVE, UNHURT, Motion, type Pose } from '../pose';
import { countFilled, gridColours, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import { SPRITE_ORIGIN_ROW } from '../character-grids';

const TRIM = '#FF7A1A';
const OTHER_TRIM = '#39E0FF';

/**
 * The legs' run from below the knee to the ankle: the rows a fused pair of
 * legs shows on. The apron reaches the knee, so the run starts a row lower
 * than the archer's.
 */
const SHIN_ROWS = [37, 38, 39, 40];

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

const grid = (pose: Pose, trim = TRIM) => SAPPER_ART.grid(pose, trim);

describe('the sapper, posed', () => {
  it('draws exactly the poses the contract names', () => {
    const expected = [
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ];
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set(expected));
  });

  it('is 1.4x the old frame, on the same feet', () => {
    expect(SAPPER_SPRITE).toEqual({ w: 32, h: 44 });
    expect(SAPPER_SPRITE.h - SAPPER_ORIGIN_ROW).toBe(32 - SPRITE_ORIGIN_ROW);
  });

  for (const pose of ALL_POSES) {
    it(`${poseKey(pose)} fills the frame and nothing outside it`, () => {
      const g = grid(pose);
      expect(gridSize(g)).toEqual({ w: SAPPER_SPRITE.w, h: SAPPER_SPRITE.h });
      expect(raggedRows(g)).toEqual([]);
      expect(invalidColours(g)).toEqual([]);
      expect(countFilled(g)).toBeGreaterThan(200);
    });
  }

  it('paints every letter of its drawings from its own palette', () => {
    // A letter with no colour paints MISSING instead of throwing, so
    // the art never stops the game; this is where it fails instead.
    for (const pose of ALL_POSES) {
      expect([...gridColours(grid(pose))], poseKey(pose)).not.toContain(MISSING);
    }
  });

  it('stands on the ground row in every standing pose', () => {
    const sole = SAPPER_ORIGIN_ROW + 8;
    for (const pose of ALL_POSES.filter((p) => p.kind === 'idle' || p.kind === 'attack' || p.kind === 'hit')) {
      expect(grid(pose)[sole]!.some((c) => c !== null), poseKey(pose)).toBe(true);
    }
  });

  it('keeps the legs apart on every walk and idle frame', () => {
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
      const g = grid(pose);
      for (const y of SHIN_ROWS) {
        expect(runs(g[y]!), `${poseKey(pose)} row ${y}`).toBe(2);
        expect(innerGap(g[y]!), `${poseKey(pose)} row ${y}`).toBeGreaterThanOrEqual(GAP_AFTER_OUTLINE);
      }
    }
  });

  it('moves its feet on every walk frame: six drawings of the shins, not three repeated', () => {
    // The shin rows, not the whole grid: an apron that sways passes a
    // whole-grid check on legs that never move.
    const feet = ALL_POSES.filter((p) => p.kind === 'walk')
      .map((p) => JSON.stringify(grid(p).slice(SHIN_ROWS[0]!)));
    expect(new Set(feet).size).toBe(6);
  });

  it('breathes when standing: the idle frames are not all one drawing', () => {
    const idles = ALL_POSES.filter((p) => p.kind === 'idle').map((p) => JSON.stringify(grid(p)));
    expect(new Set(idles).size).toBeGreaterThan(1);
  });

  it('throws in four distinct drawings', () => {
    const throws = ALL_POSES.filter((p) => p.kind === 'attack').map((p) => JSON.stringify(grid(p)));
    expect(new Set(throws).size).toBe(4);
  });

  it('falls all the way: the last death frame lies on the ground', () => {
    expect(topRow(grid({ kind: 'death', frame: 0 }))).toBeLessThan(10);
    expect(topRow(grid({ kind: 'death', frame: 3 }))).toBeGreaterThanOrEqual(24);
  });

  it('wears the team trim in every pose, and the trim changes nothing else', () => {
    for (const pose of ALL_POSES) {
      const a = grid(pose).flat();
      const b = grid(pose, OTHER_TRIM).flat();
      expect(a.includes(TRIM), poseKey(pose)).toBe(true);
      const changed = a.filter((c, i) => c !== b[i]).length;
      const trimCells = a.filter((c) => c === TRIM).length;
      expect(changed, poseKey(pose)).toBeLessThan(trimCells * 3 + 1);
    }
  });

  it('keeps the trim off the face', () => {
    // A trim mark at head height reads as a blindfold. Rows 0 to 16 are the
    // head in every standing pose, a breath included.
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
      const rows = grid(pose).slice(0, 17);
      expect(rows.flat().includes(TRIM), poseKey(pose)).toBe(false);
    }
  });

  it('is built once per pose and trim, then reused', () => {
    const pose = ALL_POSES[0]!;
    expect(grid(pose)).toBe(grid(pose));
  });

  it('holds the charge out on the aim when walking, idle or struck', () => {
    for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle' || p.kind === 'hit')) {
      expect(SAPPER_ART.rig(pose).hold.kind, poseKey(pose)).toBe('aimed');
    }
  });

  it('carries the charge through the wind-up and lets it go on the release', () => {
    const holds = ([0, 1, 2, 3] as const).map((frame) => SAPPER_ART.rig({ kind: 'attack', frame }).hold.kind);
    expect(holds).toEqual(['cocked', 'cocked', 'empty', 'empty']);
  });

  it('has dropped the charge in every death frame', () => {
    for (const frame of [0, 1, 2, 3] as const) {
      expect(SAPPER_ART.rig({ kind: 'death', frame }).hold.kind).toBe('empty');
    }
  });

  it('cocks the charge behind the head, then raises it over it', () => {
    const cocked = SAPPER_ART.rig({ kind: 'attack', frame: 0 }).hold;
    const over = SAPPER_ART.rig({ kind: 'attack', frame: 1 }).hold;
    if (cocked.kind !== 'cocked' || over.kind !== 'cocked') throw new Error('expected a cocked charge');
    // Behind the body's centre line, and above the shoulders.
    expect(cocked.hand.x).toBeLessThan(-4);
    expect(cocked.hand.y).toBeLessThan(-20);
    // Higher still on the way over, and forward of the first.
    expect(over.hand.y).toBeLessThan(cocked.hand.y);
    expect(over.hand.x).toBeGreaterThan(cocked.hand.x);
  });
});

describe('a throw, as an attack', () => {
  const poseAt = (secsAgo: number): string => poseKey(selectPose({
    life: ALIVE, hurt: UNHURT, attack: throwAttack(secsAgo), motion: Motion.MOVING, walkPhase: 0, clock: 0,
  }));

  it('shows the release the moment the charge leaves, then follows through, then lets go', () => {
    expect(poseAt(0)).toBe('attack2');
    expect(poseAt(THROW_STRIKE_SECS / 2)).toBe('attack2');
    expect(poseAt(THROW_STRIKE_SECS + 0.01)).toBe('attack3');
    expect(poseAt(THROW_STRIKE_SECS + RELEASE_POSE_SECS - 0.01)).toBe('attack3');
    // Over: the walk the body was in takes back over.
    expect(poseAt(THROW_STRIKE_SECS + RELEASE_POSE_SECS + 0.01)).toBe('walk0');
  });
});

describe('the sapper\'s limb', () => {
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
