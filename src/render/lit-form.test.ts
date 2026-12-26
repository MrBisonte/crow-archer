import { describe, expect, it } from 'vitest';

import { FIRE_FRAMES, STEEL, bar, fireTone, heat, litShape, slab, tonesOf, type Form } from './lit-form';

const tone = (c: string | null): number => (STEEL as readonly (string | null)[]).indexOf(c);
const ball: Form = (u, v) => {
  const r = Math.hypot(u, v);
  return r < 8 ? { height: Math.sqrt(64 - r * r), tones: STEEL } : null;
};

describe('a form lit by its shape', () => {
  it('is bright where it faces up and to the left, dark where it faces away', () => {
    const at = litShape(ball, 0);
    expect(tone(at(-3.5, -4))).toBeGreaterThan(tone(at(2, 2)));
    expect(tone(at(-3.5, -4))).toBeGreaterThan(tone(at(4.5, 5)));
  });

  it('keeps the light where it is when the form turns', () => {
    for (let step = 0; step < 8; step++) {
      const a = (step * Math.PI) / 4, cos = Math.cos(a), sin = Math.sin(a), at = litShape(ball, a);
      const onScreen = (x: number, y: number): number => tone(at(x * cos + y * sin, y * cos - x * sin));
      expect(onScreen(-3.5, -4), `turn ${step}`).toBeGreaterThan(onScreen(4.5, 5));
    }
  });

  it('leaves a fixed tone alone, and nothing where the form is not', () => {
    const at = litShape((u) => (u < 0 ? { height: u * 9, tones: STEEL, fixed: 2 } : null), 1);
    expect(at(-1, 0)).toBe(STEEL[2]);
    expect(at(1, 0)).toBeNull();
  });

  it('shows the glint only on what is polished', () => {
    const top = (polish?: 'gloss'): string | null =>
      litShape((u, v) => ({ height: u * 0.83 + v * 1.02, tones: STEEL, ...(polish ? { polish } : {}) }), 0)(0, 0);
    expect(top('gloss')).not.toBe(top());
    expect(new Set([top('gloss'), top()]).has(STEEL[5])).toBe(true);
  });

  it('makes six tones of a colour, its own among them', () => {
    expect(new Set(tonesOf('#39FF14')).size).toBe(6);
    expect(tonesOf('#39FF14')[3]).toBe('#39FF14');
  });

  it('stands a bar and a slab up in the middle and lets them down at the edge', () => {
    expect([bar(0, 3), bar(3, 3), bar(9, 3)]).toEqual([3, 0, 0]);
    expect(slab(0, 0, 9, 5, 2, 4)).toBe(4);
    expect(slab(8.9, 0, 9, 5, 2, 4)!).toBeLessThan(2);
    expect(slab(8.9, 4.9, 9, 5, 2, 4)).toBeNull();
  });
});

describe('a fire', () => {
  it('is hottest low in its middle and out at its tip and past its sides', () => {
    const frames = Array.from({ length: FIRE_FRAMES }, (_, f) => f);
    const mean = (up: number): number => frames.reduce((s, f) => s + heat(up, 0, f, 1), 0) / FIRE_FRAMES;
    expect(mean(0.1)).toBeGreaterThan(mean(0.6));
    for (const f of frames) {
      expect(fireTone(heat(1.2, 0, f, 1))).toBeNull();
      expect(fireTone(heat(0, 1.4, f, 1))).toBeNull();
    }
  });

  it('comes back to its start after its last frame', () => {
    for (const [up, across] of [[0.2, 0.3], [0.7, -0.1], [0.5, 0.6]] as const)
      expect(heat(up, across, FIRE_FRAMES, 3)).toBeCloseTo(heat(up, across, 0, 3), 9);
  });
});
