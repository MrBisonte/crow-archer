/**
 * The sapper's held charge, as numbers and as the cells it asks a canvas for.
 */

import { describe, expect, it } from 'vitest';

import { EMBER, chargeCentre, paintSapperCharge, type ChargePose, type Fuse } from './sapper-charge';
import { SAPPER_ART } from './heroes/sapper';
import type { Pose } from './pose';

/** A context that records each fillRect with the fillStyle it was made in. */
function recorder() {
  const rects: { x: number; y: number; w: number; h: number; style: string }[] = [];
  const ctx = {
    fillStyle: '#000000',
    fillRect(x: number, y: number, w: number, h: number) { rects.push({ x, y, w, h, style: String(this.fillStyle) }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, rects };
}

const IDLE: Pose = { kind: 'idle', frame: 0 };

function paint(pose: Pose, over: Partial<ChargePose> = {}) {
  const { ctx, rects } = recorder();
  paintSapperCharge(ctx, {
    aim: 0, fuse: 'lit' as Fuse, t: 0, wash: (c) => c, rig: SAPPER_ART.rig(pose, 'a'), ...over,
  });
  return rects;
}

describe('the held charge', () => {
  it('sits out along the aim from the elbow the pose gives', () => {
    const rig = SAPPER_ART.rig(IDLE, 'a');
    if (rig.hold.kind !== 'aimed') throw new Error('idle holds the charge on the aim');
    const ahead = chargeCentre({ aim: 0, rig })!;
    const below = chargeCentre({ aim: Math.PI / 2, rig })!;
    expect(ahead.x).toBeGreaterThan(rig.hold.elbow.x + 6);
    expect(below.y).toBeGreaterThan(rig.hold.elbow.y + 6);
    expect(Math.round(below.x)).toBe(Math.round(rig.hold.elbow.x));
    // The elbow hangs under the shoulder, so an upward aim lifts the charge in
    // front of the chest, not across the face.
    expect(rig.hold.elbow.y).toBeGreaterThan(rig.hold.shoulder.y);
  });

  it('stays in the baked hand through the wind-up, wherever the aim is', () => {
    const rig = SAPPER_ART.rig({ kind: 'attack', frame: 0 }, 'b');
    expect(chargeCentre({ aim: 0, rig })).toEqual(chargeCentre({ aim: 2, rig }));
  });

  it('draws nothing once the charge has left the hand', () => {
    expect(paint({ kind: 'attack', frame: 2 })).toEqual([]);
    expect(paint({ kind: 'death', frame: 3 })).toEqual([]);
  });

  it('burns an ember only while the fuse is lit', () => {
    expect(paint(IDLE).some((r) => r.style === EMBER)).toBe(true);
    expect(paint(IDLE, { fuse: 'dead' }).some((r) => r.style === EMBER)).toBe(false);
  });

  it('keeps the ember its own colour through a wash', () => {
    const rects = paint(IDLE, { wash: () => '#FFFFFF' });
    expect(rects.some((r) => r.style === EMBER)).toBe(true);
    expect(rects.filter((r) => r.style !== EMBER).every((r) => r.style === '#FFFFFF' || r.style === '#FFE08A')).toBe(true);
  });

  it('plots whole cells only, so the charge is as hard-edged as the body', () => {
    for (const aim of [0, 0.4, -1.1, 2.5]) {
      for (const r of paint(IDLE, { aim })) {
        expect([r.x, r.y, r.w, r.h].every(Number.isInteger), `aim ${aim}`).toBe(true);
      }
    }
  });
});
