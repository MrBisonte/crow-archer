/**
 * The bow is the one part of the archer that reports a game state back to the
 * player: how far the power shot is drawn, and whether a shot just left. Those
 * are checked here as geometry rather than as a picture, the same way the
 * pixel grids are — see grid-testkit.ts for why.
 */

import { describe, expect, it } from 'vitest';

import { bowGeometry, paintArcherBow, plotLine, BOW_FRAME, type BowPose } from './archer-bow';
import { ARCHER_ART } from './heroes/archer';
import { ALL_POSES } from './pose';
import { hairlines, meanCell, recorder } from './weapon-testkit';

/** The painter's own colours for the marks checked below. */
const STRING = '#CFC3A4';
const STRING_TAUT = '#F2EAD2';
const SHAFT = '#D8BC88';
const SHAFT_DARK = '#9A7A4A';
const STAVE = '#7A5322';
const STAVE_LIT = '#B88A48';

/** The bow shoulder at the origin, so every point below reads as a distance from it. */
const RIG = {
  bowShoulder: { x: 0, y: 0 },
  bowAim: null,
  drawElbow: { x: -5, y: 1 },
  sleeve: { lit: '#111111', body: '#222222', dark: '#333333' },
  skin: '#D69E6E',
  bracer: '#76502A',
};

const pose = (over: Partial<BowPose> = {}): BowPose => ({
  aim: 0, draw: 0, recoil: 0, trim: '#39FF14', wash: (c) => c, rig: RIG, ...over,
});

const geo = (over: Partial<BowPose> = {}) => {
  const g = bowGeometry(pose(over));
  if (!g) throw new Error('no bow');
  return g;
};

/** A recording stand-in for the 2D context: the cells filled, by colour. */
function fake(): { ctx: CanvasRenderingContext2D; cells: { x: number; y: number; c: string }[] } {
  const cells: { x: number; y: number; c: string }[] = [];
  const ctx = {
    fillStyle: '',
    fillRect(x: number, y: number) { cells.push({ x, y, c: String(this.fillStyle) }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, cells };
}

describe('the archer\'s bow', () => {
  it('holds the stave in the hand: the curve passes through the grip', () => {
    const g = geo();
    // A quadratic's midpoint is a quarter of each end and half the control.
    const midX = 0.25 * g.tipA.x + 0.5 * g.belly.x + 0.25 * g.tipB.x;
    const midY = 0.25 * g.tipA.y + 0.5 * g.belly.y + 0.25 * g.tipB.y;
    expect(midX).toBeCloseTo(g.grip.x, 6);
    expect(midY).toBeCloseTo(g.grip.y, 6);
    expect(g.grip.x).toBeCloseTo(BOW_FRAME.reach, 6);
  });

  it('rests the string behind the hand, not on it', () => {
    expect(geo().nock.x).toBeCloseTo(BOW_FRAME.reach - BOW_FRAME.curl, 6);
  });

  it('pulls the nock back as the draw deepens, the whole pull at full', () => {
    const at = (draw: number): number => geo({ draw }).nock.x;
    expect(at(0.5)).toBeLessThan(at(0));
    expect(at(1)).toBeLessThan(at(0.5));
    expect(at(0) - at(1)).toBeCloseTo(BOW_FRAME.pull, 6);
  });

  it('nocks an arrow only while the bow is drawn', () => {
    expect(geo({ draw: 0.6 }).arrowHead).not.toBeNull();
    expect(geo({ draw: 0 }).arrowHead).toBeNull();
  });

  it('snaps the string past its rest on release, rather than easing back to it', () => {
    // A release is not a draw running backwards: it overshoots and settles.
    expect(geo({ recoil: 1 }).nock.x).toBeGreaterThan(geo().nock.x);
  });

  it('swings the whole bow with the aim, from the shoulder the pose gives', () => {
    const down = geo({ aim: Math.PI / 2 });
    expect(down.grip.x).toBeCloseTo(0, 6);
    expect(down.grip.y).toBeCloseTo(BOW_FRAME.reach, 6);
    const moved = bowGeometry(pose({ rig: { ...RIG, bowShoulder: { x: 3, y: -20 } } }));
    expect(moved?.grip).toEqual({ x: 3 + BOW_FRAME.reach, y: -20 });
  });

  it('lets the bow droop to the pose\'s angle while he falls, whatever the aim', () => {
    const g = bowGeometry(pose({ aim: -1, rig: { ...RIG, bowAim: Math.PI / 2 } }));
    expect(g?.grip.x).toBeCloseTo(0, 6);
    expect(g?.grip.y).toBeCloseTo(BOW_FRAME.reach, 6);
  });

  it('is put down when the pose has no bow shoulder', () => {
    const { ctx, cells } = fake();
    paintArcherBow(ctx, pose({ rig: { ...RIG, bowShoulder: null } }));
    expect(cells).toEqual([]);
  });

  it('plots whole cells only, so its edge is as hard as the sprite\'s', () => {
    const { ctx, cells } = fake();
    paintArcherBow(ctx, pose({ aim: -0.7, draw: 0.6 }));
    expect(cells.length).toBeGreaterThan(40);
    expect(cells.every((c) => Number.isInteger(c.x) && Number.isInteger(c.y))).toBe(true);
  });

  it('washes every cell it paints, the grip binding included', () => {
    const { ctx, cells } = fake();
    paintArcherBow(ctx, pose({ wash: () => '#FFFFFF' }));
    expect(new Set(cells.map((c) => c.c))).toEqual(new Set(['#FFFFFF']));
  });

  it('holds the bow above the knees in every pose of both looks, until he drops it', () => {
    // The origin is on the ground between the feet, so a shoulder near 0 hangs
    // the bow at the ankles. Every pose that holds a bow holds it high.
    for (const look of ['a', 'b'] as const) {
      for (const p of ALL_POSES) {
        const s = ARCHER_ART.rig(p, look).bowShoulder;
        if (p.kind === 'death' && p.frame >= 2) expect(s).toBeNull();
        else expect(s?.y).toBeLessThan(-5);
      }
    }
  });
});

describe('the archer\'s bow, as marks on the screen', () => {
  const paint = (over: Partial<BowPose>) => {
    const { ctx, rects } = recorder();
    paintArcherBow(ctx, pose(over));
    return rects;
  };

  it('refuses a mark one cell wide, which the canvas scaling down deletes, and takes one two wide', () => {
    const { ctx } = recorder();
    expect(() => plotLine(ctx, { x: 0, y: 0 }, { x: 6, y: 3 }, 1)).toThrow(/THIN/);
    expect(() => plotLine(ctx, { x: 0, y: 0 }, { x: 6, y: 3 }, 2)).not.toThrow();
  });

  it('draws the string and the arrow shaft two cells wide at every aim and draw', () => {
    for (const aim of [0, -0.7, -Math.PI / 2, 0.9, Math.PI / 4]) {
      for (const draw of [0, 0.3, 0.6, 1]) {
        const rects = paint({ aim, draw });
        const string = draw > 0.35 ? STRING_TAUT : STRING;
        expect(rects.some((r) => r.style === string), `aim ${aim} draw ${draw}`).toBe(true);
        expect(hairlines(rects, string), `aim ${aim} draw ${draw}`).toEqual([]);
        expect(hairlines(rects, SHAFT_DARK), `aim ${aim} draw ${draw}`).toEqual([]);
      }
    }
  });

  it('paints the shaft\'s lit edge over the shaft, not as a line of its own', () => {
    const rects = paint({ draw: 0.6 });
    expect(rects.some((r) => r.style === SHAFT)).toBe(true);
    expect(meanCell(rects, SHAFT).y).toBeLessThan(meanCell(rects, SHAFT_DARK).y);
  });

  it('lights the stave on the face up and to the left, aimed ahead or straight up', () => {
    // The stave runs across the aim: upright when aimed ahead, so its lit face
    // is the left one; level when aimed up, so its lit face is the top one.
    const ahead = paint({ aim: 0 });
    expect(meanCell(ahead, STAVE_LIT).x).toBeLessThan(meanCell(ahead, STAVE).x);
    const up = paint({ aim: -Math.PI / 2 });
    expect(meanCell(up, STAVE_LIT).y).toBeLessThan(meanCell(up, STAVE).y);
  });
});
