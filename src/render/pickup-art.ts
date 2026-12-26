/**
 * The pickups as pixel art, and the light that makes them easy to find.
 *
 * A pickup shows what the hero looking at it gets: a knight sees javelins
 * where an archer sees arrows. What a shot or a bomb looks like has one home
 * (`flight-art.ts`, `bomb-art.ts`), and a pickup that gives one is drawn from
 * it, so the thing on the ground is the thing that is then thrown.
 */

import { bodyGrid } from './bomb-art';
import { FRAMES, flightGrid } from './flight-art';
import { shadowCanvas } from './maze-objects';
import { memoBy, stamp, type Palette } from './paint-kit';
import { makePixelGrid, selectiveOutline, setPixel, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS, type Placed } from './posed-canvas';

/** The kinds that drop. The match has the last two only. */
export type PickupKind = 'ricochet' | 'fire' | 'shield';

/** What lies on the ground. */
export type PickupItem =
  | 'bounceArrows' | 'fireArrows' | 'javelins' | 'fireSword' | 'laser' | 'fireBolts' | 'iceBomb' | 'fireBomb' | 'shield' | 'flame';

/** The side of an item's frame, its middle on the pickup's point. */
export const SIDE = 36;

const MID = SIDE / 2;
const INK = '#07080E';

/** How fast the frames of a burning item turn over, per second. */
const FRAME_HZ = 9;

// ── What each hero finds ─────────────────────────────────────────────────────

/** The hero a pickup is drawn for. A match draws for `anyone`: its fire burns the same in every hand. */
export type Finder = 'archer' | 'ranger' | 'wizard' | 'knight' | 'sapper' | 'anyone';

const FINDS: Readonly<Record<Finder, Readonly<Record<PickupKind, PickupItem>>>> = {
  archer: { ricochet: 'bounceArrows', fire: 'fireArrows', shield: 'shield' },
  ranger: { ricochet: 'bounceArrows', fire: 'fireArrows', shield: 'shield' },
  wizard: { ricochet: 'laser', fire: 'fireBolts', shield: 'shield' },
  knight: { ricochet: 'javelins', fire: 'fireSword', shield: 'shield' },
  sapper: { ricochet: 'iceBomb', fire: 'fireBomb', shield: 'shield' },
  anyone: { ricochet: 'bounceArrows', fire: 'flame', shield: 'shield' },
};

/** What `finder` gets from a pickup of `kind`. */
export const itemFor = (kind: PickupKind, finder: Finder): PickupItem => FINDS[finder][kind];

/** The colour of each kind's light: the one thing about a pickup every hero shares. */
export const KIND_COLOUR: Readonly<Record<PickupKind, string>> = { ricochet: '#39E0FF', fire: '#FF7A1F', shield: '#FFC21F' };

// ── Items ────────────────────────────────────────────────────────────────────

/** Lays one grid over another, its middle at (x, y) from the frame's middle. */
function lay(into: PixelGrid, from: PixelGrid, x: number, y: number): void {
  const ox = MID + x - from[0]!.length / 2, oy = MID + y - from.length / 2;
  from.forEach((row, r) => row.forEach((c, k) => { if (c) setPixel(into, ox + k, oy + r, c); }));
}

/** The heading steps of a shot leaning up to the right, and up to the left. */
const UP_RIGHT = 28, UP_LEFT = 20;

/** Letter rows with their middle on the frame's middle, outlined. */
function drawn(rows: readonly string[], pal: Palette): PixelGrid {
  const g = makePixelGrid(SIDE, SIDE);
  stamp(g, rows, Math.round((SIDE - rows[0]!.length) / 2), Math.round((SIDE - rows.length) / 2), pal);
  return selectiveOutline(g, INK);
}

/** A heater shield: a steel rim, a gold field, a red cross. */
const SHIELD: readonly string[] = [
  'WWWWWWWWWWWWWWWWWs',
  'WHHHHHHHRRHHHHHHgs',
  'WHGGGGGGRRGGGGGGgs',
  'WHGGGGGGRRGGGGGGgs',
  'WHGGGGGGRRGGGGGGgs',
  'WHRRRRRRRRRRRRRRgs',
  'WHRRRRRRRRRRRRRRgs',
  'WHGGGGGGRRrGGGGggs',
  'WHGGGGGGRRrGGGGggs',
  'WHGGGGGGRRrGGGGggs',
  '.WHGGGGGRRrGGGggs.',
  '.WHGGGGGRRrGGGggs.',
  '..WHGGGGRRrGGggs..',
  '..WHGGGGRRrGGggs..',
  '...WHGGGRRrGggs...',
  '....WHGGRRrggs....',
  '.....WWHRRggs.....',
  '......WWssss......',
  '........ss........',
];
const SHIELD_PAL: Palette = { W: '#E8EEF6', s: '#7C879A', H: '#FFE58A', G: '#F0B428', g: '#B87A14', R: '#C8281E', r: '#8E1814' };

/** A broad blade leaning up to the right, its edge on fire by frame. */
function fireSword(frame: number): PixelGrid {
  const g = makePixelGrid(SIDE, SIDE);
  const put = (x: number, y: number, c: string): void => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) setPixel(g, x + a, y + b, c); };
  // The fire licks off both edges in tongues that shift with the frame.
  for (let k = 0; k < 17; k++) {
    const tongue = [2, 4, 3, 1][(k + frame * 2) % 4]!;
    for (let n = 1; n <= tongue; n++) {
      put(12 + k - n, 21 - k - n, n < 2 ? '#FFB400' : '#F2600F');
      if (n < 3) put(13 + k + n, 22 - k + n, '#F2600F');
    }
  }
  for (let k = 0; k < 18; k++) {
    put(12 + k, 21 - k, '#FFB400');
    put(13 + k, 22 - k, '#E8480C');
    if (k < 16) put(12 + k, 22 - k, '#FFF3C0');
  }
  for (let k = -4; k <= 4; k++) put(11 + k, 23 + k, k < 0 ? '#D8DEE8' : '#8A93A4');
  for (let k = 1; k < 6; k++) put(10 - k, 23 + k, k % 2 ? '#6E4420' : '#4A2C10');
  for (const [x, y] of [[4, 29], [3, 29], [4, 30]] as const) put(x, y, '#F0B428');
  return selectiveOutline(g, INK);
}

/** The laser: three shards of the beam's own light. */
const CRYSTAL: readonly string[] = [
  '........ww..........',
  '.......wwcc.........',
  '.......wwcc.........',
  '......wwwccc........',
  '......wwwccd........',
  '......wwwccd...ww...',
  '......wwwccd..wwcc..',
  '.ww...wwwccd..wwcc..',
  'wwcc..wwwccd.wwwccd.',
  'wwcc..wwwccd.wwwccd.',
  'wwccd.wwwccd.wwwccd.',
  'wwwcd.wwwccd.wwwccd.',
  '.wwcddwwwccd.wwccd..',
  '.wwccdwwwccddwwccd..',
  '..wwcddwwccdwwccdd..',
  '..wwccdwwccdwwccd...',
  '...wccddwccdwccdd...',
  '...ddccddccdccdd....',
  '.....dddddddddd.....',
];
const CRYSTAL_PAL: Palette = { w: '#E4FBFF', c: '#39E0FF', d: '#157A9C' };

/** A standing flame with a white-hot heart: a match's fire, the same for everyone. */
const FLAMES: readonly (readonly string[])[] = [
  ['.......oo.......', '.......ooo......', '......oooo......', '..o...ooooo.....', '..oo.oooyoo..o..', '..oo.ooyyoo.oo..', '..ooooyyyoo.oo..', '.oooooyyyyooooo.', '.ooyooyyyyoooyo.', 'oooyyyywyyyoyyoo', 'ooyyyywwwyyyyyoo', 'ooyyyywwwwyyyyoo', 'ooyyywwwwwwyyyoo', '.oyyywwwwwwyyyo.', '.ooyyywwwwyyyoo.', '..ooyyyyyyyyoo..', '...oooooooooo...'],
  ['......oo........', '.....ooo........', '.....oooo....o..', '.....ooooo..oo..', '.o...ooyoo..oo..', '.oo..ooyyoo.oo..', '.oo.oooyyyo.ooo.', '.oooooyyyyooooo.', '.ooyooyyyyoooyo.', 'ooyyyyywyyyoyyoo', 'ooyyyywwwyyyyyoo', 'ooyyyywwwwyyyyoo', 'ooyyywwwwwwyyyoo', '.oyyywwwwwwyyyo.', '.ooyyywwwwyyyoo.', '..ooyyyyyyyyoo..', '...oooooooooo...'],
  ['........oo......', '........oo......', '..o....oooo.....', '..oo..ooooo.....', '..oo..ooyooo....', '..ooo.ooyyoo.o..', '.oooooooyyooooo.', '.oooooyyyyooooo.', '.ooyooyyyyoooyo.', 'oooyyyywyyyoyyoo', 'ooyyyywwwyyyyyoo', 'ooyyyywwwwyyyyoo', 'ooyyywwwwwwyyyoo', '.oyyywwwwwwyyyo.', '.ooyyywwwwyyyoo.', '..ooyyyyyyyyoo..', '...oooooooooo...'],
];
const FLAME_PAL: Palette = { o: '#F2600F', y: '#FFB400', w: '#FFF3C0' };

/** Several finished grids laid over one another, back to front. */
function pile(...parts: readonly (readonly [PixelGrid, number, number])[]): PixelGrid {
  const g = makePixelGrid(SIDE, SIDE);
  for (const [part, x, y] of parts) lay(g, part, x, y);
  return g;
}

const crossed = (left: PixelGrid, right: PixelGrid): PixelGrid => pile([left, 0, 0], [right, 0, 0]);

const PAINT: Readonly<Record<PickupItem, (frame: number) => PixelGrid>> = {
  bounceArrows: () => crossed(flightGrid('bounceArrow', '', UP_LEFT, 0), flightGrid('bounceArrow', '', UP_RIGHT, 0)),
  fireArrows: (f) => crossed(flightGrid('fireArrow', '', UP_LEFT, f), flightGrid('fireArrow', '', UP_RIGHT, (f + 1) % FRAMES)),
  javelins: () => crossed(flightGrid('shortJavelin', '', UP_LEFT, 0), flightGrid('shortJavelin', '', UP_RIGHT, 0)),
  fireSword,
  laser: () => drawn(CRYSTAL, CRYSTAL_PAL),
  fireBolts: (f) => pile([flightGrid('fireOrb', '', 8, f), -7, 1], [flightGrid('fireOrb', '', 8, (f + 1) % FRAMES), 7, 1], [flightGrid('fireOrb', '', 8, (f + 2) % FRAMES), 0, -4]),
  iceBomb: () => pile([bodyGrid('bomb-ice', 0, 3), -1, 2]),
  fireBomb: () => pile([bodyGrid('bomb-fire', 0, 3), -1, 2]),
  shield: () => drawn(SHIELD, SHIELD_PAL),
  flame: (f) => drawn(FLAMES[f]!, FLAME_PAL),
};

/** Every item, for tests and sheets. */
export const ITEMS = Object.keys(PAINT) as readonly PickupItem[];

const BURNS: ReadonlySet<PickupItem> = new Set(['fireArrows', 'fireSword', 'fireBolts', 'flame']);

/** How many still frames an item has. */
export const itemFrames = (item: PickupItem): number => (BURNS.has(item) ? FRAMES : 1);

/** One frame of an item, outlined. */
export const itemGrid = memoBy((item: PickupItem, frame: number) => `${item}|${frame}`, (item: PickupItem, frame: number): PixelGrid => PAINT[item](frame));

// ── The light ────────────────────────────────────────────────────────────────

/** The three candidates. One stays after the pick. */
export type Light = 'pool' | 'rim' | 'glint';

/** How many steps the light breathes in. */
export const BEATS = 4;
const BEAT_HZ = 5;

const LIGHT_SIDE = 44;

/** A pool of light on the ground: three rings of cells that thin out by a checker, not by a blur. */
function pool(colour: string, beat: number): PixelGrid {
  const g = makePixelGrid(LIGHT_SIDE, LIGHT_SIDE), m = LIGHT_SIDE / 2, r = 15 + beat;
  for (let y = 0; y < LIGHT_SIDE; y += 2)
    for (let x = 0; x < LIGHT_SIDE; x += 2) {
      const d = Math.hypot(x + 1 - m, (y + 1 - m) * 1.25) / r;
      const even = ((x + y) / 2) % 2 === 0;
      if (d > 1.15 || (d > 0.8 && !even)) continue;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) setPixel(g, x + a, y + b, colour);
    }
  return g;
}

/** The item's own outline two cells thick in the kind's colour. */
function rim(item: PixelGrid, colour: string): PixelGrid {
  const g = makePixelGrid(LIGHT_SIDE, LIGHT_SIDE), off = (LIGHT_SIDE - SIDE) / 2;
  item.forEach((row, y) => row.forEach((c, x) => {
    if (!c) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dy) < 4) setPixel(g, x + off + dx, y + off + dy, colour);
  }));
  return g;
}

/** Four-pointed glints that light up one after another round the item. */
function glint(colour: string, beat: number): PixelGrid {
  const g = makePixelGrid(LIGHT_SIDE, LIGHT_SIDE);
  const at = [[6, 8], [36, 12], [33, 34], [7, 31]] as const;
  const big = ['...cc...', '...cc...', '..cwwc..', 'ccwwwwcc', 'ccwwwwcc', '..cwwc..', '...cc...', '...cc...'];
  const small = ['.cc.', 'cwwc', 'cwwc', '.cc.'];
  at.forEach(([x, y], i) => {
    const age = (beat - i + BEATS) % BEATS, rows = age === 0 ? big : age === 1 ? small : null;
    if (rows) stamp(g, rows, x - rows.length / 2, y - rows.length / 2, { c: colour, w: '#FFFFFF' });
  });
  return g;
}

/** One beat of the light behind (or, for a glint, before) an item. */
export const lightGrid = memoBy(
  (light: Light, kind: PickupKind, item: PickupItem, frame: number, beat: number) => `${light}|${kind}|${light === 'rim' ? `${item}|${frame}` : beat}`,
  (light: Light, kind: PickupKind, item: PickupItem, frame: number, beat: number): PixelGrid =>
    light === 'pool' ? pool(KIND_COLOUR[kind], beat)
      : light === 'rim' ? rim(itemGrid(item, frame), KIND_COLOUR[kind]) : glint(KIND_COLOUR[kind], beat),
);

const placed = (key: string, grid: PixelGrid, side: number): Placed => posedCanvas({
  key: `pickup|${key}`, grid, sprite: { w: side, h: side }, origin: { col: side / 2, row: side / 2 }, tint: TRUE_COLOURS,
});

/** What a pickup needs to be drawn. */
export interface PickupPose {
  readonly kind: PickupKind;
  readonly finder: Finder;
  /** Shifts the bob and the light, so two pickups do not breathe as one. */
  readonly phase: number;
}

let light: Light = 'pool';
/** Picks the light for a comparison sheet. Goes with the two lights that are not chosen. */
export const setLight = (l: Light): void => { light = l; };

/** How strongly each light is laid down. The pool is a tint on the grass, not a disc over it. */
const LIGHT_ALPHA: Readonly<Record<Light, number>> = { pool: 0.34, rim: 0.9, glint: 1 };

/** Draws a pickup with its middle at (x, y): its shadow, its light, and the item floating over them. */
export function paintPickup(ctx: CanvasRenderingContext2D, x: number, y: number, p: PickupPose, loopT: number): void {
  const px = Math.round(x), py = Math.round(y), item = itemFor(p.kind, p.finder);
  const clock = loopT + p.phase;
  const frame = Math.floor(clock * FRAME_HZ) % itemFrames(item);
  const turn = Math.floor(clock * BEAT_HZ) % (light === 'glint' ? BEATS : BEATS * 2 - 2);
  const beat = turn < BEATS ? turn : BEATS * 2 - 2 - turn;
  const bob = Math.round(Math.sin(loopT * 3 + p.phase) * 2) - 2;
  const shine = placed(`light|${light}|${p.kind}|${light === 'rim' ? `${item}|${frame}` : beat}`, lightGrid(light, p.kind, item, frame, beat), LIGHT_SIDE);
  const body = placed(`${item}|${frame}`, itemGrid(item, frame), SIDE);
  const lay = (s: Placed, dy: number): void => ctx.drawImage(s.canvas, px + s.dx, py + s.dy + dy);
  const alpha = ctx.globalAlpha;
  lay(shadowCanvas(10, 3), 12);
  if (light !== 'glint') {
    ctx.globalAlpha = alpha * LIGHT_ALPHA[light];
    lay(shine, light === 'rim' ? bob : 3);
    ctx.globalAlpha = alpha;
  }
  lay(body, bob);
  if (light === 'glint') lay(shine, 0);
}
