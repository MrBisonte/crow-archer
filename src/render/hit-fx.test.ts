/**
 * The baked hit effects: what the strip cache is entitled to assume, and what
 * a player must be able to read out of one.
 */
import { describe, expect, it } from 'vitest';

import { AIM_STEPS, HIT_FX_SECS, aimStep, bakeHitFx, type BakedHitFx } from './hit-fx';

/** RGBA of the pixel `dx, dy` from the hit, in frame `i`. */
function at(b: BakedHitFx, i: number, dx = 0, dy = 0): number[] {
  const j = ((b.oy + dy) * b.w + b.ox + dx) * 4;
  return [...b.frames[i]!.subarray(j, j + 4)];
}

/** How many pixels of frame `i` carry any ink. */
const inked = (b: BakedHitFx, i: number): number =>
  b.frames[i]!.reduce((n, v, j) => (j % 4 === 3 && v > 0 ? n + 1 : n), 0);

describe('a baked hit effect', () => {
  it('is the same pixels every time, which is what lets one strip serve every hit', () => {
    const a = bakeHitFx('steel', 3), b = bakeHitFx('steel', 3);
    expect(a.frames.length).toBe(b.frames.length);
    a.frames.forEach((px, i) => expect(px, `frame ${i}`).toEqual(b.frames[i]));
  });

  it('holds 30 frames for each second it plays', () => {
    const b = bakeHitFx('steel', 0);
    expect(b.frames.length).toBe(HIT_FX_SECS * 30);
    for (const px of b.frames) expect(px.length).toBe(b.w * b.h * 4);
  });

  it('opens on a white core at the hit and has burnt out by the end', () => {
    const b = bakeHitFx('steel', 0);
    expect(at(b, 0)).toEqual([255, 255, 255, 255]);
    expect(inked(b, 0), 'the flash is the most ink it ever shows').toBe(
      Math.max(...b.frames.map((_, i) => inked(b, i))),
    );
    expect(inked(b, b.frames.length - 1)).toBe(0);
  });

  // The art rule `explosion.ts` states for a blast: no soft glow. A halo is
  // translucent, so a frame with one has pixels that are neither clear nor solid.
  it('is hard-edged: every pixel of the flare is solid or clear', () => {
    const { frames } = bakeHitFx('fire', 0);
    const soft = frames[0]!.filter((v, j) => j % 4 === 3 && v > 0 && v < 255);
    expect(soft.length).toBe(0);
  });

  it.each([
    { name: 'east', step: 0, further: 'right' },
    { name: 'west', step: 4, further: 'left' },
  ])('throws its long ray $name for a blow travelling $name', ({ step, further }) => {
    const b = bakeHitFx('steel', step);
    const right = b.w - b.ox, left = b.ox;
    expect(further === 'right' ? right : left).toBeGreaterThan(2 * (further === 'right' ? left : right));
  });

  it('colours the ray by kind, on the same white core', () => {
    const steel = bakeHitFx('steel', 0), fire = bakeHitFx('fire', 0);
    expect(at(fire, 0)).toEqual(at(steel, 0));
    /** Pixels of the flash that are plainly redder than they are blue. */
    const warm = (b: BakedHitFx): number => {
      const px = b.frames[0]!;
      let n = 0;
      for (let j = 0; j < px.length; j += 4) if (px[j + 3]! > 0 && px[j]! > px[j + 2]! + 60) n++;
      return n;
    };
    expect(warm(steel), 'steel is cold').toBe(0);
    expect(warm(fire), 'fire is hot').toBeGreaterThan(20);
  });
});

describe('the direction a blow snaps to', () => {
  it.each([
    [0, 0],
    [Math.PI / 2, 2],
    [Math.PI, 4],
    [-Math.PI, 4],
    [-Math.PI / 2, 6],
    [Math.PI / 8 - 0.01, 0],
    [Math.PI / 8 + 0.01, 1],
    [2 * Math.PI - 0.01, 0],
  ])('%f rad is step %i', (angle, step) => {
    expect(aimStep('steel', angle)).toBe(step);
  });

  it('stays inside the baked set for any angle, so the cache cannot grow', () => {
    for (let a = -20; a <= 20; a += 0.37) {
      const step = aimStep('fire', a);
      expect(Number.isInteger(step) && step >= 0 && step < AIM_STEPS, `angle ${a}`).toBe(true);
    }
  });

  it('is one strip for a block, which has no direction', () => {
    expect(new Set([0, 1, 2.5, -3].map((a) => aimStep('block', a)))).toEqual(new Set([0]));
  });
});
