import { describe, expect, it } from 'vitest';

import { ART_PIXEL, fitToViewport } from './fit-canvas';

/** The shipped grid, and the one it is being enlarged to. */
const SHIPPED = { width: 1056, height: 720 };
const ENLARGED = { width: 1760, height: 1104 };

describe('fitToViewport', () => {
  it('shows a canvas 1:1 when the viewport has room for it', () => {
    expect(fitToViewport(SHIPPED, { width: 2560, height: 1330 })).toEqual(SHIPPED);
  });

  it('never scales past 1:1, however much room there is', () => {
    expect(fitToViewport(SHIPPED, { width: 7680, height: 4320 })).toEqual(SHIPPED);
  });

  it('fits the whole canvas rather than cropping it', () => {
    // A 1920x1080 laptop at 150% scaling: 1280x630 of CSS pixels, which is
    // smaller than the shipped canvas already and much smaller than the new one.
    const shown = fitToViewport(ENLARGED, { width: 1280, height: 630 });
    expect(shown.width).toBeLessThanOrEqual(1280);
    expect(shown.height).toBeLessThanOrEqual(630);
  });

  it('keeps the aspect ratio, so nothing is stretched', () => {
    const shown = fitToViewport(ENLARGED, { width: 1280, height: 630 });
    const want = ENLARGED.width / ENLARGED.height;
    expect(shown.width / shown.height).toBeCloseTo(want, 2);
  });

  it('is limited by whichever axis is tighter', () => {
    // Wide and short: height decides.
    expect(fitToViewport({ width: 100, height: 100 }, { width: 900, height: 50 }))
      .toEqual({ width: 50, height: 50 });
    // Tall and narrow: width decides.
    expect(fitToViewport({ width: 100, height: 100 }, { width: 40, height: 900 }))
      .toEqual({ width: 40, height: 40 });
  });

  describe('on whole device pixels', () => {
    /** Device pixels one art pixel covers at this size: whole when it is sharp. */
    const devicePerArtPixel = (shown: { width: number }, dpr: number): number =>
      (shown.width / ENLARGED.width) * ART_PIXEL * dpr;

    it('shows a 1366x768 laptop the map at half size, one device pixel per art pixel', () => {
      // The plain fit is x0.70 (1224x768), which puts an art pixel on 1.39
      // device pixels, so some rows of the art get two and some get one.
      const shown = fitToViewport(ENLARGED, { width: 1366, height: 768 });
      expect(shown).toEqual({ width: 880, height: 552 });
      expect(devicePerArtPixel(shown, 1)).toBe(1);
    });

    it('still shows a big enough window 1:1', () => {
      expect(fitToViewport(ENLARGED, { width: 2560, height: 1440 })).toEqual(ENLARGED);
    });

    it.each([
      ['a 1080p screen at 150 %', { width: 1280, height: 630 }, 1.5],
      ['a 4K screen at 200 %', { width: 1920, height: 1000 }, 2],
      ['a 1440p screen at 125 %', { width: 2048, height: 1050 }, 1.25],
      ['a small window at 100 %', { width: 1500, height: 900 }, 1],
    ])('lands every art pixel on a whole number of device pixels on %s', (_name, viewport, dpr) => {
      const shown = fitToViewport(ENLARGED, viewport, dpr);
      const k = devicePerArtPixel(shown, dpr);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
      expect(shown.width).toBeLessThanOrEqual(viewport.width);
      expect(shown.height).toBeLessThanOrEqual(viewport.height);
    });

    it('falls back to the plain fit when not even one device pixel per art pixel fits', () => {
      const shown = fitToViewport(ENLARGED, { width: 600, height: 400 }, 1);
      expect(shown.width).toBeLessThanOrEqual(600);
      expect(shown.height).toBeLessThanOrEqual(400);
      expect(shown.width).toBeGreaterThan(500);
    });
  });

  it('returns the buffer unchanged rather than a canvas of nothing', () => {
    // A canvas before the game has sized it, and a window reporting no size,
    // are both states this runs in. Zero back would be an invisible game.
    expect(fitToViewport(SHIPPED, { width: 0, height: 0 })).toEqual(SHIPPED);
    expect(fitToViewport({ width: 0, height: 0 }, { width: 800, height: 600 }))
      .toEqual({ width: 0, height: 0 });
  });
});
