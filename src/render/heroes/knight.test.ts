/**
 * The knight on the pose contract, checked as data (see ../grid-testkit.ts for
 * why a picture is not the assertion). Every pose in both kinds is built
 * here, so a pose a runtime can ask for and the art cannot draw fails
 * by name.
 */

import { describe, expect, it } from 'vitest';

import { KNIGHT_ARTS, KNIGHT_KINDS, KNIGHT_ORIGIN_ROW, KNIGHT_SPRITE } from './knight';
import { MIN_LEG_GAP } from './stride';
import { paintKnightWeapon } from '../knight-weapon';
import { ALL_POSES, poseKey } from '../pose';
import { countFilled, gridSize, invalidColours, raggedRows } from '../grid-testkit';

const TRIM = '#3A5CC8';
const OTHER_TRIM = '#E0301E';

/** The greaves, from under the knee cop to the sabaton: the rows a fused pair of legs shows on. */
const SHIN_ROWS = [41, 42, 43, 44];

/** The outline adds one column to each leg's inner edge, out of the gap. */
const GAP_AFTER_OUTLINE = MIN_LEG_GAP - 2;

/** The old knight's frame: 30x36, its soles 12 rows under origin row 22. */
const OLD = { w: 30, h: 36, originRow: 22, sole: 34 };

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
const bottomRow = (g: readonly (readonly (string | null)[])[]): number =>
  g.length - 1 - [...g].reverse().findIndex((r) => r.some((c) => c !== null));

describe('the knight, posed', () => {
  it('draws exactly the poses the contract names, in both kinds', () => {
    const expected = [
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ];
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set(expected));
    expect(new Set(Object.keys(KNIGHT_ARTS))).toEqual(new Set(KNIGHT_KINDS));
  });

  it('is 1.4x the old frame, on the same feet', () => {
    expect(KNIGHT_SPRITE).toEqual({ w: Math.round(OLD.w * 1.4), h: Math.round(OLD.h * 1.4) });
    // The soles stood 12 rows under the origin; they still do.
    const sole = KNIGHT_ORIGIN_ROW + (OLD.sole - OLD.originRow);
    const idle = KNIGHT_ARTS.normal.grid({ kind: 'idle', frame: 0 }, TRIM);
    expect(idle[sole]!.some((c) => c !== null)).toBe(true);
    // One row under the soles is the outline; nothing stands below it.
    expect(bottomRow(idle)).toBe(sole + 1);
  });

  it('keeps one cache per kind, so a heated frame is never served cold', () => {
    const pose = ALL_POSES[0]!;
    expect(KNIGHT_ARTS.normal.name).not.toBe(KNIGHT_ARTS.fireSword.name);
    expect(KNIGHT_ARTS.normal.grid(pose, TRIM)).not.toEqual(KNIGHT_ARTS.fireSword.grid(pose, TRIM));
  });

  for (const kind of KNIGHT_KINDS) {
    const art = KNIGHT_ARTS[kind];
    describe(kind, () => {
      for (const pose of ALL_POSES) {
        it(`${poseKey(pose)} fills the frame and nothing outside it`, () => {
          const g = art.grid(pose, TRIM);
          expect(gridSize(g)).toEqual({ w: KNIGHT_SPRITE.w, h: KNIGHT_SPRITE.h });
          expect(raggedRows(g)).toEqual([]);
          expect(invalidColours(g)).toEqual([]);
          expect(countFilled(g)).toBeGreaterThan(300);
        });
      }

      it('stands on the ground row in every standing pose', () => {
        const sole = KNIGHT_ORIGIN_ROW + 12;
        for (const pose of ALL_POSES.filter((p) => p.kind === 'idle' || p.kind === 'attack' || p.kind === 'hit')) {
          expect(art.grid(pose, TRIM)[sole]!.some((c) => c !== null), poseKey(pose)).toBe(true);
        }
      });

      it('keeps the legs apart on every walk and idle frame', () => {
        for (const pose of ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle')) {
          const g = art.grid(pose, TRIM);
          for (const y of SHIN_ROWS) {
            expect(runs(g[y]!), `${poseKey(pose)} row ${y}`).toBe(2);
            expect(innerGap(g[y]!), `${poseKey(pose)} row ${y}`).toBeGreaterThanOrEqual(GAP_AFTER_OUTLINE);
          }
        }
      });

      it('moves on every walk frame: six drawings, not three repeated', () => {
        const walks = ALL_POSES.filter((p) => p.kind === 'walk').map((p) => JSON.stringify(art.grid(p, TRIM)));
        expect(new Set(walks).size).toBe(6);
      });

      it('steps: the soles differ across the walk, not only the hem', () => {
        const soles = ALL_POSES.filter((p) => p.kind === 'walk')
          .map((p) => JSON.stringify(art.grid(p, TRIM).slice(40, 49)));
        expect(new Set(soles).size).toBeGreaterThanOrEqual(5);
      });

      it('breathes when standing: the idle frames are not all one drawing', () => {
        const idles = ALL_POSES.filter((p) => p.kind === 'idle').map((p) => JSON.stringify(art.grid(p, TRIM)));
        expect(new Set(idles).size).toBeGreaterThan(1);
      });

      it('attacks in four distinct drawings', () => {
        const attacks = ALL_POSES.filter((p) => p.kind === 'attack').map((p) => JSON.stringify(art.grid(p, TRIM)));
        expect(new Set(attacks).size).toBe(4);
      });

      it('falls all the way: the last death frame lies on the ground', () => {
        const first = art.grid({ kind: 'death', frame: 0 }, TRIM);
        const last = art.grid({ kind: 'death', frame: 3 }, TRIM);
        expect(topRow(first)).toBeLessThan(12);
        // Nothing above the hip line of a standing knight: the drawn-up
        // knee is the highest thing on him.
        expect(topRow(last)).toBeGreaterThanOrEqual(30);
        expect(bottomRow(last)).toBe(KNIGHT_ORIGIN_ROW + 13);
      });

      it('wears the team trim in every pose, and the trim changes nothing else', () => {
        for (const pose of ALL_POSES) {
          const a = art.grid(pose, TRIM).flat();
          const b = art.grid(pose, OTHER_TRIM).flat();
          expect(a.includes(TRIM), poseKey(pose)).toBe(true);
          // Every cell that differs between two trims is a trim cell (the
          // trim, its shade or its light) or a cell the outline shaded from one.
          const changed = a.filter((c, i) => c !== b[i]).length;
          const trimCells = a.filter((c, i) => c !== b[i] && c !== null).length;
          expect(changed, poseKey(pose)).toBeLessThanOrEqual(trimCells);
          const body = a.filter((c, i) => c === b[i] && c !== null).length;
          expect(body, poseKey(pose)).toBeGreaterThan(changed * 2);
        }
      });

      it('is built once per pose and trim, then reused', () => {
        const pose = ALL_POSES[0]!;
        expect(art.grid(pose, TRIM)).toBe(art.grid(pose, TRIM));
      });
    });
  }
});

describe('the knight rig', () => {
  it('holds the spear in an arm while standing and lets it go from the first frame of a fall', () => {
    for (const pose of ALL_POSES) {
      const rig = KNIGHT_ARTS.normal.rig(pose);
      const falling = pose.kind === 'death';
      expect(rig.hand.kind, poseKey(pose)).toBe(falling ? 'dropped' : 'arm');
      const arm = rig.hand.kind === 'arm' ? rig.hand : rig.hand.arm;
      // Lying down, the arm is part of the body.
      expect(arm === null, poseKey(pose)).toBe(falling && pose.frame >= 2);
      // The arm leaves the body above the origin and inside the sprite.
      if (arm) {
        expect(arm.shoulder.y, poseKey(pose)).toBeLessThan(0);
        expect(Math.abs(arm.shoulder.x), poseKey(pose)).toBeLessThan(KNIGHT_SPRITE.w / 2);
      }
    }
  });

  it('paints nothing of the spear under the ground in any frame of a fall', () => {
    // The row under his feet, standing.
    const idle = KNIGHT_ARTS.normal.grid({ kind: 'idle', frame: 0 }, TRIM);
    const sole = idle.reduce((low, row, y) => (row.some((c) => c !== null) ? y : low), 0) + 1 - KNIGHT_ORIGIN_ROW;
    for (const frame of [0, 1, 2, 3] as const) {
      const lows: number[] = [];
      const ctx = {
        fillStyle: '', shadowColor: '', shadowBlur: 0, globalAlpha: 1,
        fillRect: (_x: number, y: number, _w: number, h: number) => { lows.push(y + h); },
      } as unknown as CanvasRenderingContext2D;
      paintKnightWeapon(ctx, {
        aim: 0, push: 0, weapon: { kind: 'spear', reach: 30, tip: 'steel' }, wash: (c) => c,
        rig: KNIGHT_ARTS.normal.rig({ kind: 'death', frame }),
      });
      expect(lows.length).toBeGreaterThan(0);
      expect(Math.max(...lows), `death${frame}`).toBeLessThanOrEqual(sole + 3);
    }
  });

  it('droops the arm through the fall instead of tracking the aim', () => {
    expect(KNIGHT_ARTS.normal.rig({ kind: 'idle', frame: 0 }).aim).toBeNull();
    expect(KNIGHT_ARTS.normal.rig({ kind: 'death', frame: 0 }).aim).not.toBeNull();
  });

  it('drives the elbow forward into the lunge', () => {
    const elbowX = (frame: 0 | 3): number => {
      const h = KNIGHT_ARTS.normal.rig({ kind: 'attack', frame }).hand;
      return h.kind === 'arm' ? h.elbow.x : NaN;
    };
    expect(elbowX(3)).toBeGreaterThan(elbowX(0) + 4);
  });
});
