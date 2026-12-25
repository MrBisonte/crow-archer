/**
 * The big lettering over the arena: strokes cut like blades and tipped like
 * arrowheads, grained like a feather, lit like the phosphor of the title.
 *
 * Each letter is an outline on a grid 56 cells tall, and a cell is one art
 * pixel, the finest mark the arena itself is drawn with.
 */

import { ART_PIXEL } from './fit-canvas';
import { fillRuns, stamps } from './stamps';

type Point = readonly [number, number];
interface Glyph {
  readonly w: number;
  /** Closed outlines. A cell inside any of them is filled. */
  readonly shapes: readonly (readonly Point[])[];
}

const LETTER_H = 56;
/** Cells between letters, and the room round a word for its edge and its glow. */
const GAP = 5;
const MARGIN = 16;

/** The letters there are outlines for. A word that needs another one does not compile. */
export type Letter = '1' | '2' | '3' | 'F' | 'I' | 'G' | 'H' | 'T' | '!';

const GLYPHS: Readonly<Record<Letter, Glyph>> = {
  '1': { w: 25, shapes: [[[11, 0], [19, 0], [19, 45], [25, 45], [21, 56], [1, 56], [4, 45], [7, 45], [7, 17], [0, 21], [2, 9]]] },
  '2': { w: 38, shapes: [[[10, 0], [28, 0], [37, 9], [37, 24], [16, 45], [38, 45], [32, 56], [0, 56], [1, 43], [25, 20], [25, 13], [22, 10], [16, 10], [12, 14], [10, 21], [0, 16], [1, 9]]] },
  '3': { w: 38, shapes: [[[4, 0], [28, 0], [37, 9], [37, 21], [31, 27], [37, 33], [37, 47], [28, 56], [10, 56], [1, 47], [0, 39], [10, 35], [12, 42], [16, 46], [22, 46], [25, 43], [25, 36], [21, 32], [11, 32], [16, 22], [21, 22], [25, 18], [25, 13], [22, 10], [0, 10]]] },
  F: { w: 38, shapes: [[[0, 0], [38, 0], [32, 10], [15, 10], [15, 22], [31, 22], [26, 32], [15, 32], [15, 46], [9, 56], [3, 46], [3, 8]]] },
  I: { w: 18, shapes: [[[0, 0], [18, 0], [15, 8], [15, 46], [9, 56], [3, 46], [3, 8]]] },
  G: { w: 38, shapes: [[[12, 0], [38, 0], [32, 10], [17, 10], [13, 14], [13, 42], [17, 46], [25, 46], [25, 35], [17, 35], [22, 25], [37, 25], [37, 46], [27, 56], [12, 56], [1, 45], [1, 11]]] },
  H: { w: 38, shapes: [[[0, 0], [15, 0], [13, 6], [13, 22], [25, 22], [25, 6], [23, 0], [38, 0], [37, 6], [37, 46], [31, 56], [25, 46], [25, 32], [13, 32], [13, 46], [7, 56], [1, 46], [1, 6]]] },
  T: { w: 40, shapes: [[[0, 0], [40, 0], [34, 10], [26, 10], [26, 46], [20, 56], [14, 46], [14, 10], [6, 10]]] },
  '!': { w: 16, shapes: [[[0, 0], [16, 0], [11, 37], [5, 37]], [[8, 41], [15, 48], [8, 56], [1, 48]]] },
};

/** One metal, from its lit rim to its shadow. */
interface Ink {
  readonly rim: string;
  /** Top of the letter to the bottom. */
  readonly body: readonly string[];
  readonly grain: readonly string[];
  readonly shade: string;
  readonly edge: string;
  readonly glow: string;
}

export type InkName = 'phosphor' | 'amber';

/** The title's green for the count, and the gold of an arrowhead for the word. */
const INKS: Readonly<Record<InkName, Ink>> = {
  phosphor: {
    rim: '#e4ffd8', body: ['#8dff70', '#5bff39', '#39ff14', '#2ade0c'], grain: ['#5fe844', '#3ddc1f', '#27c80c', '#1ca806'],
    shade: '#0f6a05', edge: '#021802', glow: '#39FF14',
  },
  amber: {
    rim: '#fff6d2', body: ['#ffe27a', '#ffcb3c', '#ffb400', '#f29200'], grain: ['#f2c24e', '#eda91c', '#dd8d00', '#c86f00'],
    shade: '#7c3600', edge: '#1c0a00', glow: '#FFB400',
  },
};

/** Whether the centre of a cell is inside an outline, by counting crossings. */
function inside(shape: readonly Point[], x: number, y: number): boolean {
  let within = false;
  shape.forEach(([ax, ay], i) => {
    const [bx, by] = shape[(i + shape.length - 1) % shape.length]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  });
  return within;
}

/** Cells across a word, with the room round it. */
const widthOf = (word: readonly Letter[]): number =>
  word.reduce((w, letter) => w + GLYPHS[letter].w + GAP, MARGIN * 2 - GAP);

/** Which cells of a word are filled, on a grid `w` by `h`. */
function cellsOf(word: readonly Letter[], w: number, h: number): (x: number, y: number) => boolean {
  const on = new Uint8Array(w * h);
  let left = MARGIN;
  for (const letter of word) {
    const glyph = GLYPHS[letter];
    for (let y = 0; y < LETTER_H; y++) {
      for (let x = 0; x < glyph.w; x++) {
        if (glyph.shapes.some((s) => inside(s, x + 0.5, y + 0.5))) on[(y + MARGIN) * w + left + x] = 1;
      }
    }
    left += glyph.w + GAP;
  }
  return (x, y) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1;
}

/** One cell's colour. Light comes from the upper left, as it does on the map. */
function colourAt(ink: Ink, filled: (x: number, y: number) => boolean, x: number, y: number): string | null {
  if (!filled(x, y)) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (filled(x + dx, y + dy)) return ink.edge;
    return null;
  }
  if (!filled(x - 1, y) || !filled(x, y - 1)) return ink.rim;
  if (!filled(x + 2, y) || !filled(x, y + 2) || !filled(x + 1, y + 1)) return ink.shade;
  const tone = Math.min(ink.body.length - 1, Math.floor(((y - MARGIN) / LETTER_H) * ink.body.length));
  // The barbs of a feather, slanting off to the lower right.
  return (y * 2 - x + 400) % 9 < 2 ? ink.grain[tone]! : ink.body[tone]!;
}

/** The word as one canvas, `ART_PIXEL` canvas pixels to a cell. Painted once per word and ink. */
export function bladeLetters(word: readonly Letter[], name: InkName): HTMLCanvasElement {
  const ink = INKS[name];
  const w = widthOf(word), h = LETTER_H + MARGIN * 2;
  return stamps.get(`blade:${name}:${word.join('')}`, w * ART_PIXEL, h * ART_PIXEL, (g) => {
    const filled = cellsOf(word, w, h);
    g.scale(ART_PIXEL, ART_PIXEL);
    g.shadowColor = ink.glow;
    g.shadowBlur = MARGIN;
    fillRuns(g, w, h, (x, y) => (filled(x, y) ? ink.body[2]! : null));
    g.shadowBlur = 0;
    fillRuns(g, w, h, (x, y) => colourAt(ink, filled, x, y));
  });
}
