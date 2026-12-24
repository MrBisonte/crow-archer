/**
 * The ranger's crossbow, checked as numbers: where the grip, the prod and the
 * string are for a pose. The painter plots these points and nothing else, so a
 * crossbow held off the hand or pointing away from the aim fails here first.
 */

import { describe, expect, it } from 'vitest';

import { crossbowGeometry, paintRangerCrossbow, type CrossbowPose } from './ranger-crossbow';
import { plotLine } from './cell-plot';
import { RANGER_ART, type CrossbowHold, type RangerRig } from './heroes/ranger';
import { hairlines, meanCell, recorder } from './weapon-testkit';

/** The painter's own colours for the marks checked below. */
const WOOD = '#7A4E26';
const WOOD_LIT = '#B07A42';
const STRING = '#B8AA88';
const SHAFT = '#D8BC88';

const idleRig = RANGER_ART.rig({ kind: 'idle', frame: 0 });

const pose = (over: Partial<CrossbowPose> & { hold?: CrossbowHold } = {}): CrossbowPose => {
  const rig: RangerRig = over.hold ? { ...idleRig, hold: over.hold } : idleRig;
  return { aim: 0, load: 'loaded', trim: '#FFCC00', wash: (c) => c, ...over, rig };
};

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('the ranger crossbow', () => {
  it('holds the grip out along the aim from the body\'s shoulder', () => {
    for (const aim of [0, -0.8, 0.6]) {
      const g = crossbowGeometry(pose({ aim }))!;
      const dx = g.grip.x - g.shoulder.x, dy = g.grip.y - g.shoulder.y;
      expect(Math.atan2(dy, dx)).toBeCloseTo(aim, 5);
      expect(g.shoulder).toEqual(idleRig.shoulder);
    }
  });

  it('lays the prod across the aim and the stock along it', () => {
    const g = crossbowGeometry(pose({ aim: 0 }))!;
    // Aiming along +x: the stock is level and the prod's tips sit above and below it.
    expect(g.butt.y).toBeCloseTo(g.nose.y, 5);
    expect(g.nose.x).toBeGreaterThan(g.butt.x);
    expect(g.tipA.y).toBeGreaterThan(g.nose.y + 4);
    expect(g.tipB.y).toBeLessThan(g.nose.y - 4);
  });

  it('draws the string back to the nut with a bolt when loaded, and forward with none when spent', () => {
    const loaded = crossbowGeometry(pose({ load: 'loaded' }))!;
    const spent = crossbowGeometry(pose({ load: 'spent' }))!;
    expect(loaded.boltHead).not.toBeNull();
    expect(spent.boltHead).toBeNull();
    expect(dist(spent.nock, spent.nose)).toBeLessThan(dist(loaded.nock, loaded.nose));
  });

  it('kicks the grip back toward the shoulder on a release', () => {
    const still = crossbowGeometry(pose({ hold: { kind: 'aim', bias: 0, kick: 0 } }))!;
    const kicked = crossbowGeometry(pose({ hold: { kind: 'aim', bias: 0, kick: 3 } }))!;
    expect(dist(kicked.grip, kicked.shoulder)).toBeCloseTo(dist(still.grip, still.shoulder) - 3, 5);
  });

  it('hangs at its own angle on a fall, whatever the aim, and is gone once dropped', () => {
    const a = crossbowGeometry(pose({ aim: -1, hold: { kind: 'hang', angle: 1.2 } }))!;
    const b = crossbowGeometry(pose({ aim: 0.5, hold: { kind: 'hang', angle: 1.2 } }))!;
    expect(a.grip).toEqual(b.grip);
    expect(a.boltHead).toBeNull();
    expect(crossbowGeometry(pose({ hold: { kind: 'none' } }))).toBeNull();
  });

  it('lights the stock on the face up and to the left, aimed ahead or straight up', () => {
    const paint = (aim: number) => {
      const { ctx, rects } = recorder();
      paintRangerCrossbow(ctx, pose({ aim, hold: { kind: 'aim', bias: 0, kick: 0 } }));
      return rects;
    };
    // Aimed ahead the stock is level, so its lit face is the top one; aimed up
    // it is upright, so its lit face is the left one.
    const ahead = paint(0);
    expect(meanCell(ahead, WOOD_LIT).y).toBeLessThan(meanCell(ahead, WOOD).y);
    const up = paint(-Math.PI / 2);
    expect(meanCell(up, WOOD_LIT).x).toBeLessThan(meanCell(up, WOOD).x);
  });

  it('refuses a mark one cell wide, which the canvas scaling down deletes, and takes one two wide', () => {
    const { ctx } = recorder();
    expect(() => plotLine(ctx, { x: 0, y: 0 }, { x: 6, y: 3 }, 1)).toThrow(/THIN/);
    expect(() => plotLine(ctx, { x: 0, y: 0 }, { x: 6, y: 3 }, 2)).not.toThrow();
  });

  it('draws the string and the bolt two cells wide at every aim, loaded or spent', () => {
    for (const aim of [0, -0.8, -Math.PI / 2, 0.6, Math.PI / 4]) {
      for (const load of ['loaded', 'spent'] as const) {
        const { ctx, rects } = recorder();
        paintRangerCrossbow(ctx, pose({ aim, load, hold: { kind: 'aim', bias: 0, kick: 0 } }));
        expect(rects.some((r) => r.style === STRING), `aim ${aim} ${load}`).toBe(true);
        expect(hairlines(rects, STRING), `aim ${aim} ${load}`).toEqual([]);
        expect(rects.some((r) => r.style === SHAFT), `aim ${aim} ${load}`).toBe(load === 'loaded');
        expect(hairlines(rects, SHAFT), `aim ${aim} ${load}`).toEqual([]);
      }
    }
  });
});
