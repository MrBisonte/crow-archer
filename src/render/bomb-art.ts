/**
 * Everything that lies on the ground with a fuse, as pixel art: the archer's
 * dynamite, the sapper's bombs and the ranger's satchel. The iron balls of the
 * sapper's barrage are here too, though they go off on contact.
 *
 * Bodies are drawn once, turned onto the cell lattice in {@link TURNS} steps,
 * outlined and kept. The spark is its own sprite, because it flickers and the
 * body does not. Rings and countdowns are readouts and stay with their callers.
 */

import { shadowCanvas } from './maze-objects';
import { memoBy, stamp, type Cell, type Palette } from './paint-kit';
import { makePixelGrid, mixHex, selectiveOutline, setPixel, shadeHex, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS, type Placed } from './posed-canvas';

/** How many ways a thrown body is baked, a step of 22.5 degrees. */
export const TURNS = 16;

/** How many lengths a burning cord is baked in. */
export const CORDS = 5;

/** The side of every body's frame, its middle on the body's point. */
export const SIDE = 48;

const INK = '#07080E';

/** What a round bomb is filled with. The names are the sim's. */
export type Element = 'none' | 'fire' | 'ice';

/** Every body. */
export type Body = 'dynamite' | 'iron-ball' | `bomb-${Element}` | 'satchel-inert' | 'satchel-armed';

/** Every body, for tests and sheets. */
export const BODIES: readonly Body[] = ['dynamite', 'iron-ball', 'bomb-none', 'bomb-fire', 'bomb-ice', 'satchel-inert', 'satchel-armed'];

// ── Bodies, as letter rows ───────────────────────────────────────────────────

/** Three red sticks bound together, a paper label across the front one. */
const DYNAMITE: readonly string[] = [
  '...hhhhhhhhhhhhhhhhhhhhhh..',
  '..erRRRRRRRRRRRRRRRRRRRRrE.',
  '..eRRBBRRRRRRRRRRRRRRBBRrE.',
  '.hhhhBBhhhhhhhhhhhhhhBBhh..',
  'erRRRBBRRRRRRRRRRRRRRBBRRrE',
  'eRRRRBBwwwwwwwwwwwwwwBBRRrE',
  'eRRRRBBwkkkwkwwkwkkkwBBRRrE',
  'eRRRRBBwwkwwkkwkwwkwwBBRRrE',
  'eRRRRBBwwkwwkwkkwwkwwBBRRrE',
  'eRRRRBBwwkwwkwwkwwkwwBBRRrE',
  'erRRRBBssssssssssssssBBRRrE',
  '.rrrrBBrrrrrrrrrrrrrrBBrrE.',
  '..dddBBddddddddddddddBBdd..',
];
const DYNAMITE_PAL: Palette = {
  h: '#FF7A66', R: '#E02A22', r: '#B41C1A', d: '#7E1012', e: '#F0B8A0', E: '#5A0808',
  B: '#3A2A1A', w: '#F4EEDC', s: '#C9BFA4', k: '#2A1A12',
};

/** The bag thrown and not armed: slumped, shut, wider than it is tall. Nothing on it is lit. */
const INERT: readonly string[] = [
  '........SSSSSSSS..........',
  '......SSssssssssSS........',
  '.....SSs........sSS.......',
  '..LLLLLLLLL..LLLLLLLLLL...',
  '.LllllllllLLLlllllllllll..',
  'LFFFFFFFFFFFFFFFFFFFFFFFl.',
  'LfffffffffffffffffffffffFd',
  'mfffffffffffbbbbffffffffFd',
  'mFffffffffffbDDbfffffffFmd',
  'mmFFFFFFFFFFbDDbFFFFFFFmmd',
  'mmmmmmmmmmmmbbbbmmmmmmmmmd',
  'mmmmmmmmmmmmmmmmmmmmmmmmdd',
  '.dmmmmmmmmmmmmmmmmmmmmddd.',
  '..dddddddddddddddddddddd..',
];
/** The bag armed: upright, flap thrown open, three sticks showing. Taller than it is wide. */
const ARMED: readonly string[] = [
  '....hh...hh.....',
  '...hRRr.hRRrhh..',
  '...hRRr.hRRrRRr.',
  '...hRRrrhRRrRRr.',
  '..FFFFFFFFFFFFF.',
  '.FffffffffffffF.',
  '.LLLLLLLLLLLLLL.',
  'LllllllllllllllL',
  'LllllyyyyyyllllL',
  'LlllmyRRRRymmlml',
  'LlllmyRRRRymmmml',
  'LllmmyRRRRymmmmd',
  'LllmmyyyyyymmmmD',
  'LlmmmmmmmmmmmmmD',
  'lmmmmmmmmmmmmmdD',
  'lmmmmmmmmmmmmddD',
  '.dmmmmmmmmmmddD.',
  '..dddddddddddd..',
];
const BAG_PAL: Palette = {
  L: '#C9A66A', l: '#A07F48', m: '#7E6236', d: '#55401F', D: '#3A2A12', F: '#6E5228', f: '#4A3616',
  S: '#8A6C3C', s: '#55401F', b: '#A08A3C', y: '#E8C860', h: '#FF7A66', R: '#E02A22', r: '#8E1414',
};

const CASING: Readonly<Record<Element, string>> = { none: '#D8302A', fire: '#FF7A1F', ice: '#40C4EC' };

/** The mark on the casing that names the element where the colour alone might not. */
const MARKS: Readonly<Record<Element, readonly string[]>> = {
  none: ['.www.', 'wwwww', 'wkwkw', 'wwwww', '.www.', '.kwk.'],
  fire: ['..w..', '.ww..', '.www.', 'wwyww', 'wyyyw', '.wyw.'],
  ice: ['w.w.w', '.www.', 'wwwww', '.www.', 'w.w.w'],
};

/** A ball of radius `R` lit from the upper left. It rolls under a fixed light, so it never turns. */
function ball(g: PixelGrid, c: string, R: number): void {
  const mid = SIDE / 2;
  const ramp = [mixHex(c, '#FFFFFF', 0.55), mixHex(c, '#FFFFFF', 0.2), c, shadeHex(c, 0.72), shadeHex(c, 0.48)];
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const dx = x + 0.5 - mid, dy = y + 0.5 - mid;
      if (dx * dx + dy * dy > R * R) continue;
      // How far the cell is from the lit side, up and to the left.
      const far = Math.hypot(dx + R * 0.38, dy + R * 0.38) / R;
      setPixel(g, x, y, ramp[far < 0.25 ? 0 : far < 0.55 ? 1 : far < 0.95 ? 2 : far < 1.25 ? 3 : 4]!);
    }
}

/** The round bomb: a ball in the element's colour with the element's mark on it. */
function bomb(g: PixelGrid, element: Element): void {
  ball(g, CASING[element], 9.5);
  stamp(g, MARKS[element], SIDE / 2 - 2, SIDE / 2 - 2, { w: '#F4F4EC', k: '#2A1A12', y: '#FFD24A' });
}

/** The iron collar a round bomb's cord comes out of. */
const collar = (g: PixelGrid): void =>
  stamp(g, ['.sSs', 'sSSd', 'SSdd', '.dd.'], SIDE / 2 + 5, SIDE / 2 - 10, { s: '#B8C0CC', S: '#7C8696', d: '#444C5A' });

/** Letter rows with their middle on the frame's middle. */
function centred(g: PixelGrid, rows: readonly string[], pal: Palette): void {
  stamp(g, rows, Math.round((SIDE - rows[0]!.length) / 2), Math.round((SIDE - rows.length) / 2), pal);
}

type Paint = (g: PixelGrid) => void;

/** What turns with a body, and what stays level over it. */
const PAINT: Readonly<Record<Body, { readonly turns: Paint; readonly level?: Paint }>> = {
  dynamite: { turns: (g) => centred(g, DYNAMITE, DYNAMITE_PAL) },
  'iron-ball': { turns: () => {}, level: (g) => ball(g, '#5A606C', 4.5) },
  'bomb-none': { turns: collar, level: (g) => bomb(g, 'none') },
  'bomb-fire': { turns: collar, level: (g) => bomb(g, 'fire') },
  'bomb-ice': { turns: collar, level: (g) => bomb(g, 'ice') },
  'satchel-inert': { turns: (g) => centred(g, INERT, BAG_PAL) },
  'satchel-armed': { turns: (g) => centred(g, ARMED, BAG_PAL) },
};

// ── The cord ─────────────────────────────────────────────────────────────────

/** Where a body's cord leaves it, and the way it curls to its end, from the middle. Null: no cord. */
const CORD: Readonly<Record<Body, readonly [Cell, Cell, Cell] | null>> = (() => {
  const round = [{ x: 7, y: -9 }, { x: 10, y: -14 }, { x: 15, y: -13 }] as const;
  return {
    dynamite: [{ x: 12, y: -2 }, { x: 16, y: -4 }, { x: 16, y: -11 }],
    'iron-ball': null, 'bomb-none': round, 'bomb-fire': round, 'bomb-ice': round,
    'satchel-inert': null,
    'satchel-armed': [{ x: 5, y: -8 }, { x: 9, y: -14 }, { x: 14, y: -13 }],
  };
})();

/** The point `t` (0 to 1) of the way along a cord. */
function cordAt([a, b, c]: readonly [Cell, Cell, Cell], t: number): { x: number; y: number } {
  const m = 1 - t;
  return { x: m * m * a.x + 2 * m * t * b.x + t * t * c.x, y: m * m * a.y + 2 * m * t * b.y + t * t * c.y };
}

/** How much cord is left, as one of the baked lengths. The last of it is never drawn gone: a cord burnt out before the blast reads as a dud. */
export const cordStep = (left: number): number => Math.max(1, Math.min(CORDS, Math.ceil(left * CORDS)));

// ── Baking ───────────────────────────────────────────────────────────────────

/** Which of the {@link TURNS} an angle (radians) snaps to. */
export function turnStep(angle: number): number {
  const step = Math.round(angle / ((Math.PI * 2) / TURNS)) % TURNS;
  return (step + TURNS) % TURNS;
}

/** A grid turned about its middle onto the same lattice. */
function turned(g: PixelGrid, step: number): PixelGrid {
  const a = (step * Math.PI * 2) / TURNS, cos = Math.cos(a), sin = Math.sin(a), mid = SIDE / 2;
  return g.map((row, y) => row.map((_, x) => {
    const dx = x + 0.5 - mid, dy = y + 0.5 - mid;
    return g[Math.floor(mid + dy * cos - dx * sin)]?.[Math.floor(mid + dx * cos + dy * sin)] ?? null;
  }));
}

const bodyKey = (body: Body, step: number, cord: number): string => `bomb|${body}|${step}|${cord}`;

/** A body turned by `step` with `cord` of its {@link CORDS} lengths left, outlined. 0 draws no cord. */
export const bodyGrid = memoBy(bodyKey, (body: Body, step: number, cord: number): PixelGrid => {
  const g = makePixelGrid(SIDE, SIDE), path = CORD[body], mid = SIDE / 2;
  if (path && cord > 0)
    for (let i = 0; i <= 24; i++) {
      const at = cordAt(path, (i / 24) * (cord / CORDS));
      for (const [dx, dy, c] of [[0, 0, '#D8B46A'], [1, 0, '#A07828'], [0, 1, '#A07828'], [1, 1, '#6E5018']] as const)
        setPixel(g, mid + Math.round(at.x) + dx, mid + Math.round(at.y) + dy, c);
    }
  PAINT[body].turns(g);
  const out = turned(g, step);
  PAINT[body].level?.(out);
  return selectiveOutline(out, INK);
});

/** The canvas of a body. */
export const bodyCanvas = (body: Body, step: number, cord: number): Placed => posedCanvas({
  key: bodyKey(body, step, cord), grid: bodyGrid(body, step, cord),
  sprite: { w: SIDE, h: SIDE }, origin: { col: SIDE / 2, row: SIDE / 2 }, tint: TRUE_COLOURS,
});

// ── The spark ────────────────────────────────────────────────────────────────

const SPARK_SIDE = 11;
const SPARKS: readonly (readonly string[])[] = [
  ['....oo.....', '....oo.....', '..o.yy..o..', '...ywwy....', 'ooywwwwyoo.', 'ooywwwwyoo.', '...ywwy....', '..o.yy.o...', '....oo.....', '....oo.....'],
  ['...........', '.oo....oo..', '.oyy..yyo..', '..yywwyy...', '...wwww....', '...wwww....', '..yywwyy...', '.oyy..yyo..', '.oo....oo..', '...........'],
];
/** Still frames of the spark. */
export const SPARK_FRAMES = SPARKS.length;
/** How fast the spark flickers, per second. */
const SPARK_HZ = 14;

/** One frame of the spark at a cord's end. */
export const sparkGrid = memoBy((frame: number) => `${frame}`, (frame: number): PixelGrid => {
  const g = makePixelGrid(SPARK_SIDE, SPARK_SIDE);
  stamp(g, SPARKS[frame]!, 0, 0, { o: '#FF8A1F', y: '#FFD24A', w: '#FFFFFF' });
  return g;
});

/** The contact shadow of each body: half its width, half its height, how far below the middle. */
const SHADOW: Readonly<Record<Body, readonly [number, number, number]>> = {
  dynamite: [13, 3, 7], 'iron-ball': [5, 2, 4], 'bomb-none': [9, 3, 9], 'bomb-fire': [9, 3, 9], 'bomb-ice': [9, 3, 9],
  'satchel-inert': [13, 3, 7], 'satchel-armed': [9, 3, 9],
};

/** What a lit body needs to be drawn. */
export interface BombPose {
  readonly body: Body;
  /** How far it has turned, in radians. */
  readonly angle: number;
  /** How much of its fuse is left, 1 to 0, or null while nothing is lit. */
  readonly fuseLeft: number | null;
}

/** Draws a body, its shadow, its cord and its spark with the middle of the body at (x, y), on whole pixels. */
export function paintBomb(ctx: CanvasRenderingContext2D, x: number, y: number, p: BombPose, loopT: number): void {
  const px = Math.round(x), py = Math.round(y), step = turnStep(p.angle);
  const cord = p.fuseLeft === null ? 0 : cordStep(p.fuseLeft);
  const s = bodyCanvas(p.body, step, cord), path = CORD[p.body];
  const [rx, ry, below] = SHADOW[p.body], shade = shadowCanvas(rx, ry);
  ctx.drawImage(shade.canvas, px + shade.dx, py + below + shade.dy);
  ctx.drawImage(s.canvas, px + s.dx, py + s.dy);
  if (p.fuseLeft === null || !path) return;
  const tip = cordAt(path, cord / CORDS), a = (step * Math.PI * 2) / TURNS;
  const frame = Math.floor(loopT * SPARK_HZ) % SPARK_FRAMES;
  const spark = posedCanvas({
    key: `bomb|spark|${frame}`, grid: sparkGrid(frame), sprite: { w: SPARK_SIDE, h: SPARK_SIDE },
    origin: { col: 5, row: 5 }, tint: TRUE_COLOURS,
  });
  ctx.drawImage(spark.canvas, px + Math.round(tip.x * Math.cos(a) - tip.y * Math.sin(a)) + spark.dx,
    py + Math.round(tip.x * Math.sin(a) + tip.y * Math.cos(a)) + spark.dy);
}
