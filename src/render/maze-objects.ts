/**
 * The maze's objects as pixel art: the chest, the exit door, the two keys and
 * the wall torch.
 *
 * One grid cell is one canvas pixel, the scale of the characters that walk past
 * them. Every grid is built once and kept, keyed by all that varies, because
 * the stamp cache returns its canvas without asking the painter again. The
 * glow, the bob and the fog rule belong to game.js; this file only draws.
 *
 * The stone and the wood are plain warm greys and browns on purpose: they have
 * to stand in either look of the maze.
 */

import { memoBy, stamp, type Palette } from './paint-kit';
import { makePixelGrid, mixHex, pixelRect, selectiveOutline, setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS, type Placed } from './posed-canvas';

/** The dark every outline is mixed toward. */
const INK = '#0c0805';

/** A sprite's size, and the cell of it drawn on the object's point. */
interface Frame {
  readonly w: number;
  readonly h: number;
  readonly col: number;
  readonly row: number;
}

/** The canvas of a grid, placed by its frame. `key` names all that varies in the grid. */
const placed = (key: string, grid: PixelGrid, f: Frame): Placed =>
  posedCanvas({ key: `maze|${key}`, grid, sprite: f, origin: f, tint: TRUE_COLOURS });

/** Letter rows on an empty frame, one cell in from its edge, outlined in the dark of what they touch. */
function outlined(f: Frame, rows: readonly string[], pal: Palette): PixelGrid {
  const g = makePixelGrid(f.w, f.h);
  stamp(g, rows, 1, 1, pal);
  return selectiveOutline(g, INK);
}

// ---------------------------------------------------------------------------
// Shadow
// ---------------------------------------------------------------------------

/** A flat contact shadow, `rx` cells either side of its middle and `ry` above and below it. */
export const shadowGrid = memoBy((rx: number, ry: number) => `${rx}|${ry}`, (rx: number, ry: number): PixelGrid => {
  const g = makePixelGrid(rx * 2, ry * 2);
  for (let y = 0; y < ry * 2; y++)
    for (let x = 0; x < rx * 2; x++)
      if (((x + 0.5 - rx) / rx) ** 2 + ((y + 0.5 - ry) / ry) ** 2 <= 1) setPixel(g, x, y, 'rgba(0,0,0,0.4)');
  return g;
});

/** The canvas of a contact shadow. */
export const shadowCanvas = (rx: number, ry: number): Placed =>
  placed(`shadow|${rx}|${ry}`, shadowGrid(rx, ry), { w: rx * 2, h: ry * 2, col: rx, row: ry });

// ---------------------------------------------------------------------------
// Chest
// ---------------------------------------------------------------------------

/** Whether a lock is still shut. The chest and the door both are one or the other. */
export type LockState = 'shut' | 'open';

/** A lock's state from the run's own flag. */
export const lockState = (opened: boolean): LockState => (opened ? 'open' : 'shut');

const WOOD: Palette = {
  H: '#b27a44', W: '#935f33', w: '#754826', v: '#573319', u: '#371e0e', k: '#120b07',
  G: '#f4d680', g: '#cda143', d: '#8a6526', D: '#5a3f18',
};

const CHEST_FRAME: Frame = { w: 24, h: 23, col: 12, row: 13 };

/** The chest shut: a domed lid, two gold straps, the lock plate over the rim. */
const CHEST_SHUT: readonly string[] = [
  '......................',
  '......................',
  '......................',
  '......................',
  '...HHGgdHHHHHHHGgdWW..',
  '.HHHHGgdHHHHHHHGgdWWW.',
  'HWWWWGgdWWWWWWWGgdWWWw',
  'HWWWWGgdWWWWWWWGgdWWww',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'GGGGGGgdGGGGGGdGgdgggd',
  'ddddddgdGggggdDdgddddD',
  'uuuuuGgdGgkkgdDGgduuuu',
  'HWWWWGgdGgkkgdDGgdWWWw',
  'WwwwwGgdGgkkgdDGgdwwwv',
  'WwwwwGgdgggggdDGgdwwwv',
  'vvvvvGgdDDDDDDuGgdvvvu',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'vvvvvGgdvvvvvvvGgdvvvu',
  'uuuuuddduuuuuuuddduuuu',
];

/** The chest open and spent: the lid tipped back on its hinges, the inside dark. */
const CHEST_OPEN: readonly string[] = [
  '.HHHHGgdHHHHHHHGgdWWW.',
  'HWWWWGgdWWWWWWWGgdWWWw',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'GGGGGGgdGGGGGGGGgdgggd',
  'vuuuudDDuuuuuuudDDuuuu',
  'vuuuudDDuuuuuuudDDuuuu',
  'vukkkkkkkkkkkkkkkkkkuu',
  'vkkkkkkkkkkkkkkkkkkkku',
  'vkkkkkkkkkkkkkkkkkkkku',
  'vkkkkkkkkkkkkkkkkkkkku',
  'GGGGGGgdGGGGGGGGgdgggd',
  'ddddddgdddddddddgddddD',
  'HWWWWGgdWWWWWWWGgdWWWw',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'vvvvvGgdvvvvvvvGgdvvvu',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'WwwwwGgdwwwwwwwGgdwwwv',
  'vvvvvGgdvvvvvvvGgdvvvu',
  'uuuuuddduuuuuuuddduuuu',
];

/** The chest, shut or open. */
export const chestGrid = memoBy((state: LockState) => state, (state: LockState): PixelGrid =>
  outlined(CHEST_FRAME, state === 'shut' ? CHEST_SHUT : CHEST_OPEN, WOOD));

/** The canvas of the chest. */
export const chestCanvas = (state: LockState): Placed => placed(`chest|${state}`, chestGrid(state), CHEST_FRAME);

// ---------------------------------------------------------------------------
// Door
// ---------------------------------------------------------------------------

const DOOR_FRAME: Frame = { w: 28, h: 34, col: 14, row: 19 };

const ARCH = { hi: '#a2927a', light: '#84765f', mid: '#6a5e4b', dark: '#4c4335', joint: '#2b251c' } as const;

/** Half-width of the opening at a row counted from its top: a round arch, then straight jambs. */
const openingHalf = (row: number): number => [3, 5, 6, 7][row] ?? 8;

/** Rows of the opening, and where it sits in the frame. */
const OPENING = { top: 5, rows: 28, mid: 14 } as const;

/** Calls `paint` for each cell of the opening, by its column in the frame and its row from the top. */
function eachOpening(paint: (x: number, row: number) => void): void {
  for (let row = 0; row < OPENING.rows; row++) {
    const half = openingHalf(row);
    for (let x = OPENING.mid - half; x < OPENING.mid + half; x++) paint(x, row);
  }
}

/** The stone round the opening: jambs in blocks of two lengths, an arch with a keystone. */
function paintArch(g: PixelGrid): void {
  pixelRect(g, 1, 3, 26, 30, ARCH.mid);
  pixelRect(g, 3, 1, 22, 2, ARCH.light);
  pixelRect(g, 3, 1, 22, 1, ARCH.hi);
  pixelRect(g, 1, 3, 1, 30, ARCH.hi);
  pixelRect(g, 25, 3, 2, 30, ARCH.dark);
  for (let y = 9; y < 33; y += 6) {
    pixelRect(g, 2, y, 4, 1, ARCH.joint);
    pixelRect(g, 22, y + 2, 4, 1, ARCH.joint);
    pixelRect(g, 2, y + 1, 4, 1, ARCH.light);
    pixelRect(g, 22, y + 3, 3, 1, ARCH.light);
  }
  // No joint runs to the arch's outer cells: the outline takes the darkest
  // colour it touches, and would bristle at every one.
  for (const x of [7, 20]) pixelRect(g, x, 2, 1, 5, ARCH.joint);
  pixelRect(g, 11, 1, 6, 5, ARCH.light);
  pixelRect(g, 11, 1, 6, 1, ARCH.hi);
  pixelRect(g, 11, 1, 1, 5, ARCH.hi);
  pixelRect(g, 16, 2, 1, 4, ARCH.joint);
  pixelRect(g, 10, 2, 1, 4, ARCH.joint);
}

/** The door shut: four planks, three iron straps with studs. */
function paintTimber(g: PixelGrid): void {
  eachOpening((x, row) => {
    const plank = (x - 6) % 4;
    const c = row < 2 || x === OPENING.mid - 8 ? '#1c1009' : plank === 0 ? '#2a170b' : plank === 1 ? '#7a4e2a' : plank === 2 ? '#623c1f' : '#502f17';
    setPixel(g, x, OPENING.top + row, c);
  });
  for (const row of [6, 14, 22]) {
    pixelRect(g, 7, OPENING.top + row, 15, 1, '#6d675f');
    pixelRect(g, 7, OPENING.top + row + 1, 15, 2, '#45403a');
    pixelRect(g, 7, OPENING.top + row + 3, 15, 1, '#20140b');
    for (const x of [8, 12, 16, 20]) pixelRect(g, x, OPENING.top + row, 1, 2, '#a29a8d');
  }
}

/** The way out: worn steps climbing into daylight. */
function paintDaylight(g: PixelGrid): void {
  const sky = ['#fffbe6', '#fff3c8', '#ffe8b0', '#f4d08a'];
  eachOpening((x, row) => {
    const step = Math.floor((row - 12) / 4);
    const inset = 3 - step;
    if (row < 12) { setPixel(g, x, OPENING.top + row, sky[row < 4 ? 1 : 0]!); return; }
    const on = Math.abs(x + 0.5 - OPENING.mid) < 8 - inset;
    const lip = (row - 12) % 4 === 0;
    setPixel(g, x, OPENING.top + row, on ? (lip ? sky[0]! : [sky[2], sky[2], sky[3], '#dcb06c'][step]!) : '#c79a5c');
  });
}

/** The door, shut without its lock plate, or open. */
export const doorGrid = memoBy((state: LockState) => state, (state: LockState): PixelGrid => {
  const g = makePixelGrid(DOOR_FRAME.w, DOOR_FRAME.h);
  paintArch(g);
  if (state === 'shut') paintTimber(g); else paintDaylight(g);
  return selectiveOutline(g, INK);
});

/** The canvas of the door. */
export const doorCanvas = (state: LockState): Placed => placed(`door|${state}`, doorGrid(state), DOOR_FRAME);

const PLATE_FRAME: Frame = { w: 10, h: 12, col: 5, row: 4 };

/** The gold lock plate of the shut door. Its own sprite, because only the plate glows. */
export const plateGrid = memoBy(() => 'plate', (): PixelGrid => outlined(PLATE_FRAME, [
  '.GGGGgg.', 'GGgggggd', 'Ggkkkkgd', 'Ggkkkkgd', 'GggkkgDd', 'GggkkgDd', 'GggkkgDd', 'gggggDDd', '.dddddd.', '..DDDD..',
], WOOD));

/** The canvas of the lock plate. */
export const plateCanvas = (): Placed => placed('plate', plateGrid(), PLATE_FRAME);

/** Daylight over the open doorway, drawn at a changing alpha for the pulse. */
export const daylightGrid = memoBy(() => 'daylight', (): PixelGrid => {
  const g = makePixelGrid(DOOR_FRAME.w, DOOR_FRAME.h);
  eachOpening((x, row) => { if (row < 24) setPixel(g, x, OPENING.top + row, '#fff6d6'); });
  return g;
});

/** The canvas of the daylight. */
export const daylightCanvas = (): Placed => placed('daylight', daylightGrid(), DOOR_FRAME);

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

/** The two keys, by the names the run knows them by. */
export type MazeKeyKind = 'silver' | 'golden';

const KEY_FRAME: Frame = { w: 24, h: 13, col: 12, row: 6 };

/** Each key's shape: the silver a plain ring with two teeth, the golden a knobbed bow round a red stone, its bit cut deep. */
const KEY_SHAPES: Record<MazeKeyKind, readonly string[]> = {
  silver: [
    '..HHLL................',
    '.HLLLLm...............',
    'HLm..mLm..............',
    'HL....mLHHHHHHHHHHHH..',
    'HL....mLLLLLLLLLLLLLm.',
    'HLm..mLmmmmmmmLLmmLLd.',
    '.LLLLmm.......Lm..Lm..',
    '..mmmm........Lm..Lm..',
    '..............md......',
  ],
  golden: [
    '...HH.................',
    '.HHLLmm...............',
    '.HLLLLLm..............',
    'HLL..mLLm.............',
    'HL.RR.mLHHHHHHHHHHHHH.',
    'LL.Rr.HLLLLLLLLLLLLLLm',
    'mLL..HLmmmmLLmLLmLLLLm',
    '.mLLLLLm...LLm.LLmLLm.',
    '.mmLLmm....LLm....LLm.',
    '...mm......mm.....mm..',
  ],
};

/** A key in the colour its row in MAZE_KEYS gives it: four tones of that colour, a red stone in the golden bow. */
export const keyGrid = memoBy((kind: MazeKeyKind, colour: string) => `${kind}|${colour}`, (kind: MazeKeyKind, colour: string): PixelGrid =>
  outlined(KEY_FRAME, KEY_SHAPES[kind], {
    H: mixHex(colour, '#ffffff', 0.6), L: colour, m: shadeHex(colour, 0.68), d: shadeHex(colour, 0.46), R: '#e0523a', r: '#8f2a20',
  }));

/** The canvas of a key. */
export const keyCanvas = (kind: MazeKeyKind, colour: string): Placed => placed(`key|${kind}|${colour}`, keyGrid(kind, colour), KEY_FRAME);

/** A disc of one colour: a pickup's halo, or the light round a flame. */
export const discGrid = memoBy((r: number, colour: string) => `${r}|${colour}`, (r: number, colour: string): PixelGrid => {
  const g = makePixelGrid(r * 2, r * 2);
  for (let y = 0; y < r * 2; y++)
    for (let x = 0; x < r * 2; x++) if (Math.hypot(x + 0.5 - r, y + 0.5 - r) <= r) setPixel(g, x, y, colour);
  return g;
});

/** The canvas of a disc. */
export const discCanvas = (r: number, colour: string): Placed =>
  placed(`disc|${r}|${colour}`, discGrid(r, colour), { w: r * 2, h: r * 2, col: r, row: r });

// ---------------------------------------------------------------------------
// Torch
// ---------------------------------------------------------------------------

const TORCH_FRAME: Frame = { w: 14, h: 21, col: 7, row: 10 };

const TORCH: Palette = {
  S: '#94704a', s: '#6f5030', t: '#4a331c', I: '#8a8175', i: '#575049', j: '#322d29', p: '#3c3026', q: '#241b14', c: '#5a4a3a',
  e: '#c2481a', E: '#ff9a34',
};

/** The pitch head: cold and grey over an unlit torch, glowing at the rim under a flame. */
const HEAD_COLD: readonly string[] = ['...cppp.....', '..cppppqq...', '..ppqpqqq...', '..pqppqqq...'];
const HEAD_LIT: readonly string[] = ['............', '............', '..eEEEeeq...', '..eeEeeqq...'];

/** The basket, the shaft and the foot, the same lit or not. */
const TORCH_BODY: readonly string[] = [
  '.IIiiiiiijj.', '.IiiiIiiijj.', '...Iiiijj...', '....Sstt....', '....Sstt....', '....Sstt....', '....Sstt....',
  '....Sstt....', '....Sstt....', '....Sstt....', '....Sstt....', '..IISsttjj..', '.IIiiiiiijj.', '.iijjjjjjjj.',
];

/** The torch without its flame. */
export const torchGrid = memoBy((lit: 'lit' | 'cold') => lit, (lit: 'lit' | 'cold'): PixelGrid =>
  outlined(TORCH_FRAME, [...(lit === 'lit' ? HEAD_LIT : HEAD_COLD), ...TORCH_BODY], TORCH));

/** The canvas of the torch. */
export const torchCanvas = (lit: 'lit' | 'cold'): Placed => placed(`torch|${lit}`, torchGrid(lit), TORCH_FRAME);

const FLAME_FRAME: Frame = { w: 12, h: 18, col: 6, row: 21 };

const FIRE: Palette = { R: '#d1431a', O: '#ff7a1f', Y: '#ffb400', W: '#fff3c0' };

/** The flame, frame by frame: it leans, splits, throws a spark and gathers again. */
const FLAMES: readonly (readonly string[])[] = [
  [
    '............', '.....RR.....', '.....RR.....', '....RORR....', '....ROOR....', '...RROOR....', '...ROOORR...', '..RROYOOR...', '..ROOYYORR..',
    '..ROYYYYOR..', '.RROYYYYORR.', '.ROOYWWYOOR.', '.ROYYWWYYOR.', '.ROYWWWWYOR.', '.RROYWWYORR.', '..ROOYYOOR..', '...RROORR...',
  ],
  [
    '......RR....', '......RR....', '.....RRR....', '.....ROR....', '....RROOR...', '....ROOOR...', '...RROOORR..', '...ROOYOOR..', '..RROYYOOR..',
    '..ROOYYYOR..', '.RROYYYYORR.', '.ROOYYWYOOR.', '.ROYYWWYYOR.', '.ROYWWWWYOR.', '.RROYWWYORR.', '..ROOYYOOR..', '...RROORR...',
  ],
  [
    '........OO..', '........OO..', '............', '.....RR.....', '....RROR....', '....ROORRR..', '...RROOORR..', '...ROOYOOR..', '.RRROYYOOR..',
    '.RROOYYYOR..', '.RROYYYYORR.', '.ROOYWYYOOR.', '.ROYYWWYYOR.', '.ROYWWWWYOR.', '.RROYWWYORR.', '..ROOYYOOR..', '...RROORR...',
  ],
  [
    '............', '............', '....RR......', '....RRR.....', '...RROR.....', '...ROORR....', '...ROOOR....', '..RROYORR...', '..ROOYOORR..',
    '..ROYYYOOR..', '.RROYYYYORR.', '.ROOYWYYOOR.', '.ROYYWWYYOR.', '.ROYWWWWYOR.', '.RROYWWYORR.', '..ROOYYOOR..', '...RROORR...',
  ],
  [
    '...RR.......', '...RRR......', '...RORR.....', '...ROOR.....', '...ROORR....', '..RROOOR....', '..ROOYOR....', '..ROYYORR...', '..ROYYYOR...',
    '.RROYYYORR..', '.ROOYYYYOR..', '.ROYYWYYORR.', '.ROYYWWYYOR.', '.ROYWWWWYOR.', '.RROYWWYORR.', '..ROOYYOOR..', '...RROORR...',
  ],
  [
    '..OO........', '..OO........', '............', '......RR....', '..RR.RRR....', '..RRRROR....', '..RRROORR...', '..ROOOOOR...', '..ROOYYORR..',
    '..ROYYYYOR..', '.RROYYYYORR.', '.ROOYYWYOOR.', '.ROYYWWYYOR.', '.ROYWWWWYOR.', '.RROYWWYORR.', '..ROOYYOOR..', '...RROORR...',
  ],
];

/** Frames in the flame's cycle. */
export const FLAME_FRAMES = FLAMES.length;

/** The flame frame at a torch's `flamePhase`: one a radian, nine a second at the rate the run turns it. */
export const flameFrame = (phase: number): number => ((Math.floor(phase) % FLAME_FRAMES) + FLAME_FRAMES) % FLAME_FRAMES;

/** One frame of the flame. No outline: a dark line round a light reads as a leaf. */
export const flameGrid = memoBy((frame: number) => `${frame}`, (frame: number): PixelGrid => {
  const g = makePixelGrid(FLAME_FRAME.w, FLAME_FRAME.h);
  stamp(g, FLAMES[flameFrame(frame)]!, 0, 0, FIRE);
  return g;
});

/** The canvas of the flame. */
export const flameCanvas = (frame: number): Placed => placed(`flame|${flameFrame(frame)}`, flameGrid(flameFrame(frame)), FLAME_FRAME);
