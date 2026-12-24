/**
 * Showing a fixed-size canvas on a screen that is not that size.
 *
 * The canvas has one backing store, sized from the tile grid, and the game
 * draws into it in world pixels. What size it is *presented* at is a separate
 * question, and the page used to have no answer: with no CSS width the element
 * lays out at its buffer size, `body` centres it and hides the overflow, so a
 * viewport smaller than the buffer silently crops the map — the HUD first, then
 * whole columns, with no scrollbar to say so. Growing the grid makes that worse
 * on exactly the machines least able to take it.
 *
 * Scaling down rather than cropping is the whole of the fix, and it costs
 * nothing elsewhere: pointer input already converts through
 * `getBoundingClientRect()`, so aim follows the displayed size on its own.
 *
 * The scale also snaps down to whole device pixels per art pixel. A fraction
 * such as x0.70 puts one art pixel on 1.39 device pixels, so some rows of the
 * art get two and some get one, and edges break up. Snapping trades size for
 * sharpness: a 1366x768 window shows the map at 880x552 rather than 1224x768
 * (Alex's call, 2026-12-24).
 */

import { TILE_SIZE } from '../sim/arena-map';
import { TILE_GRID } from './tile-kit';

/** Canvas pixels per art pixel: a 32 px tile is painted as a 16-cell grid. */
export const ART_PIXEL = TILE_SIZE / TILE_GRID;

/** A width and a height in pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * The CSS size to show a `buffer`-sized canvas at so all of it fits `viewport`.
 *
 * Never scales up past 1: the art is authored at a fixed pixel size and
 * enlarging it past 1:1 makes every sprite soft for no gain in what is visible.
 * A viewport at least as big as the buffer therefore gets it pixel-perfect, and
 * everything smaller gets the whole map at a uniform reduction rather than part
 * of it at full size.
 *
 * Below 1, the scale snaps down so one art pixel covers a whole number of
 * device pixels at `dpr` (`devicePixelRatio`). The size is then left
 * unrounded: at a ratio such as 1.5 a whole device pixel is a fraction of a CSS
 * pixel. When not even one device pixel per art pixel fits, it falls back to
 * the plain fit, since a smaller sharp map would not fit at all.
 *
 * A degenerate buffer or viewport returns the buffer unchanged, because the
 * alternative is a zero-sized canvas, and an invisible game hides its own cause.
 */
export function fitToViewport(buffer: Size, viewport: Size, dpr = 1): Size {
  if (buffer.width <= 0 || buffer.height <= 0) return buffer;
  if (viewport.width <= 0 || viewport.height <= 0) return buffer;
  const fit = Math.min(1, viewport.width / buffer.width, viewport.height / buffer.height);
  const perArtPixel = ART_PIXEL * (dpr > 0 ? dpr : 1);
  const whole = Math.floor(fit * perArtPixel + 1e-9);
  if (whole >= 1) {
    const scale = whole / perArtPixel;
    return { width: buffer.width * scale, height: buffer.height * scale };
  }
  return {
    width: Math.round(buffer.width * fit),
    height: Math.round(buffer.height * fit),
  };
}

/**
 * Keeps a canvas sized to fit the window, and returns a function that stops.
 *
 * Reads the buffer size on every pass rather than closing over it, so this can
 * be installed before the game has sized the canvas and still settle correctly
 * once it has.
 */
export function keepCanvasFitted(canvas: HTMLCanvasElement, view: Window): () => void {
  const apply = (): void => {
    const { width, height } = fitToViewport(
      { width: canvas.width, height: canvas.height },
      { width: view.innerWidth, height: view.innerHeight },
      view.devicePixelRatio,
    );
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  };
  apply();
  view.addEventListener('resize', apply);
  return () => view.removeEventListener('resize', apply);
}
