/**
 * The count and the FIGHT over the arena, in the pixel lettering of an arcade
 * fighter: each one slams in large, holds, and gets out of the way.
 */

import type { Intro } from '../net/match-intro';
import { makePixelGrid, pixelOutline, setPixel } from './pixel-grid';
import { clamp01, fillRuns, stamps } from './stamps';

const GLYPH_W = 8;
const GLYPH_H = 10;
/** Room round the letters for the two outlines. */
const EDGE = 2;

const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '1': ['...##...', '..###...', '.####...', '...##...', '...##...', '...##...', '...##...', '...##...', '.######.', '.######.'],
  '2': ['.######.', '########', '##....##', '......##', '....####', '..####..', '.###....', '###.....', '########', '########'],
  '3': ['.######.', '########', '##....##', '......##', '...####.', '...####.', '......##', '##....##', '########', '.######.'],
  F: ['########', '########', '##......', '##......', '######..', '######..', '##......', '##......', '##......', '##......'],
  I: ['.######.', '.######.', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...', '.######.', '.######.'],
  G: ['.######.', '########', '##....##', '##......', '##..####', '##..####', '##....##', '##....##', '########', '.######.'],
  H: ['##....##', '##....##', '##....##', '##....##', '########', '########', '##....##', '##....##', '##....##', '##....##'],
  T: ['########', '########', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...', '...##...'],
  '!': ['..####..', '..####..', '..####..', '..####..', '...##...', '...##...', '...##...', '........', '..####..', '..####..'],
};

/** Hot metal, one colour a row, top to bottom. */
const HEAT = ['#fff6b8', '#ffee7a', '#ffe14a', '#ffcf2a', '#ffb81c', '#ff9d14', '#ff8010', '#ff6212', '#f04416', '#cf2a18'];
const INNER_EDGE = '#3a0a06';
const OUTER_EDGE = '#fff2d0';

/** The word as one stamp, a pixel to a cell. Painted once per word. */
function lettering(word: string): HTMLCanvasElement {
  const w = word.length * (GLYPH_W + 1) - 1 + EDGE * 2;
  const h = GLYPH_H + EDGE * 2;
  return stamps.get(`intro:${word}`, w, h, (g) => {
    const grid = makePixelGrid(w, h);
    [...word].forEach((letter, i) => {
      GLYPHS[letter]?.forEach((row, y) => {
        [...row].forEach((cell, x) => {
          if (cell === '#') setPixel(grid, EDGE + i * (GLYPH_W + 1) + x, EDGE + y, HEAT[y]!);
        });
      });
    });
    const edged = pixelOutline(pixelOutline(grid, INNER_EDGE), OUTER_EDGE);
    fillRuns(g, w, h, (x, y) => edged[y]?.[x] ?? null);
  });
}

/** How one beat comes in, sits and leaves, in canvas pixels to a cell. */
interface Slam {
  readonly word: string;
  readonly from: number;
  readonly rest: number;
}
const FIGHT: Slam = { word: 'FIGHT!', from: 58, rest: 22 };
const count = (word: string): Slam => ({ word, from: 52, rest: 30 });

/** The share of a beat spent landing, and where it starts to fade. */
const LAND = 0.2;
const FADE = 0.8;

/** Paints the intro over the middle of a `w` by `h` canvas. Nothing once play has begun. */
export function paintIntro(ctx: CanvasRenderingContext2D, intro: Intro, w: number, h: number): void {
  switch (intro.beat) {
    case 'play': return;
    case 'wait': paintWait(ctx, w, h); return;
    case 'fight':
      paintBand(ctx, w, h, 360 * clamp01(intro.into / LAND));
      paintSlam(ctx, FIGHT, intro.into, w, h);
      return;
    case '3':
    case '2':
    case '1': paintSlam(ctx, count(intro.beat), intro.into, w, h); return;
  }
}

function paintSlam(ctx: CanvasRenderingContext2D, slam: Slam, into: number, w: number, h: number): void {
  const stamp = lettering(slam.word);
  const landed = clamp01(into / LAND);
  // A whole number of canvas pixels to a cell, so every cell stays square.
  const cell = Math.round(slam.from + (slam.rest - slam.from) * landed * landed);
  // It hits the ground it lands on, then settles.
  const jolt = landed < 1 ? 0 : Math.round(Math.sin(into * 90) * 14 * clamp01(1 - (into - LAND) / 0.25));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = Math.min(0.3 + 0.7 * landed, clamp01((1 - into) / (1 - FADE)));
  const dw = stamp.width * cell, dh = stamp.height * cell;
  ctx.drawImage(stamp, Math.round((w - dw) / 2), Math.round((h - dh) / 2) + jolt, dw, dh);
  ctx.restore();
}

/** A dark strip across the arena, so what is on it reads over any map. */
function paintBand(ctx: CanvasRenderingContext2D, w: number, h: number, tall: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, Math.round((h - tall) / 2), w, Math.round(tall));
}

function paintWait(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  paintBand(ctx, w, h, 120);
  ctx.font = 'bold 40px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFB400';
  ctx.fillText('WAITING FOR EVERYONE TO LOAD', w / 2, h / 2);
  ctx.textBaseline = 'alphabetic';
}
