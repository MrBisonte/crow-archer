/**
 * Everything that lies on the ground with a fuse, as pixel art: the archer's
 * dynamite, the sapper's bombs and the ranger's satchel. The iron balls of the
 * sapper's barrage are here too, though they go off on contact.
 *
 * A body is a form lit by its shape (`lit-form.ts`), turned onto the cell
 * lattice in {@link TURNS} steps, outlined and kept. The spark is its own sprite, because it flickers and the
 * body does not. Rings and countdowns are readouts and stay with their callers.
 */

import { shadowCanvas } from './maze-objects';
import { CHAR, GOLD, ICE, LEATHER, PAPER, RED, STEEL, bar, litShape, slab, tonesOf, type Form, type Tones } from './lit-form';
import { memoBy, stamp, type Cell } from './paint-kit';
import { makePixelGrid, selectiveOutline, setPixel, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS, type Placed } from './posed-canvas';
import { rasteriseSolid } from './stamps';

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

// ── Bodies ───────────────────────────────────────────────────────────────────

const TWINE = tonesOf('#A8864A');

/** Whether a cell of letter rows centred on (0, 0) is filled. */
const inked = (rows: readonly string[], u: number, v: number): boolean =>
  rows[Math.floor(v + rows.length / 2)]?.[Math.floor(u + rows[0]!.length / 2)] === 'k';

const TNT: readonly string[] = ['kkk.k..k.kkk', '.k..kk.k..k.', '.k..k.kk..k.', '.k..k..k..k.', '.k..k..k..k.'];

/** Three sticks bound with twine, the front one standing proud and wearing the label. */
const dynamite: Form = (u, v) => {
  const a = Math.abs(u);
  if (a > 8 && a < 11 && Math.abs(v) < 7.4) return { height: 5.4 + bar(v * 0.35, 2) + (Math.floor((u + v * 0.5) / 1.5) % 2 === 0 ? 0.7 : 0), tones: TWINE };
  if (a < 7.5 && Math.abs(v) < 3.6) return { height: 5.2, tones: PAPER, fixed: inked(TNT, u, v) ? 0 : a > 6.6 || v > 2.6 ? 3 : 4 };
  for (const [at, r, lift, from, to] of [[0, 4.2, 2.4, -14, 13], [-4.9, 3.2, 0, -12.5, 14], [4.9, 3.2, 0, -13.5, 12]] as const) {
    if (Math.abs(v - at) >= r || u < from || u > to) continue;
    // A stick is closed with folded paper at each end.
    const end = u < from + 2 || u > to - 2;
    return { height: bar(v - at, r) * (end ? 0.8 : 1) + lift, tones: end ? PAPER : RED, polish: 'gloss' };
  }
  return null;
};

/** How far a round bomb's skin is from its middle. */
const ROUND = 10;

/** What a round bomb's skin is at a point `r` from its middle: what it adds to the ball's height, and its tones. */
type Casing = (u: number, v: number, r: number) => { readonly add: number; readonly tones: Tones; readonly fixed?: number };

const CRUST: Tones = ['#3A1008', '#6A1E0C', '#A03410', '#D85418', '#FF8A30', '#FFD08A'];
const LAVA: Tones = ['#5A1404', '#A8300A', '#E8580C', '#FF9A1E', '#FFD24A', '#FFF6CC'];

const CASING: Readonly<Record<Element, Casing>> = {
  // Red enamel in two halves, an iron strap over the seam.
  none: (u) => {
    const strap = Math.abs(u);
    return strap < 2.1 ? { add: 0.9, tones: STEEL } : { add: strap < 3 ? -0.5 : 0, tones: RED };
  },
  // A crust that has split, the fire inside it showing through the cracks.
  fire: (u, v, r) => {
    const split = Math.sin(u * 0.62 + v * 0.35 + 0.6) + Math.sin(v * 0.72 - u * 0.4);
    const deep = Math.abs(split) < 0.3;
    return deep ? { add: -0.7, tones: LAVA, fixed: r > 7.5 ? 2 : 3 } : { add: 0, tones: CRUST };
  },
  // Ice, cut in flat faces that meet in ridges.
  ice: (u, v) => {
    const ridge = Math.abs((((u + v * 0.5) / 5 + 10.5) % 1) - 0.5) + Math.abs((((v - u * 0.5) / 5 + 10.5) % 1) - 0.5);
    return { add: ridge * 1.7, tones: ICE };
  },
};

/** The mark on the casing that names the element where the colour alone might not. */
const MARKS: Readonly<Record<Element, readonly string[]>> = {
  none: ['.wwwwww.', 'wwwwwwww', 'wkkwwkkw', 'wkkwwkkw', 'wwwkkwww', '.wwwwww.', '.wkwwkw.', '.wkwwkw.'],
  fire: ['...w....', '...ww...', '..www.w.', '.wwwwww.', 'wwwyywww', 'wwyyyyww', '.wyyyyw.', '..wyyw..'],
  ice: ['....ww....', '.ww.ww.ww.', '.wwwwwwww.', '...wwww...', 'wwwwwwwwww', 'wwwwwwwwww', '...wwww...', '.wwwwwwww.', '.ww.ww.ww.', '....ww....'],
};
const MARK_PAL = { w: '#F8F6EC', k: '#2A1418', y: '#FFB43A' };
/** The dark round a mark, which lifts it off a casing as bright as itself. */
const MARK_EDGE: Readonly<Record<Element, string>> = { none: '#4A0C16', fire: '#4A1408', ice: '#10406A' };

/** A ball of radius `R` in a casing, lit from the upper left. It rolls under a fixed light, so it never turns. */
const ball = (R: number, casing: Casing): Form => (u, v) => {
  const r = Math.hypot(u, v);
  if (r > R) return null;
  const { add, tones, fixed } = casing(u, v, r);
  return { height: Math.sqrt(R * R - r * r) + add, tones, polish: 'gloss', ...(fixed === undefined ? {} : { fixed }) };
};

/** Where a round bomb's cord leaves it, as an angle. */
const NECK = Math.atan2(-9, 7);

/** The iron collar a round bomb's cord comes out of: a neck and a lip. */
const collar: Form = (u, v) => {
  const along = u * Math.cos(NECK) + v * Math.sin(NECK), across = v * Math.cos(NECK) - u * Math.sin(NECK);
  const half = along > 11 ? 3.4 : 2.6;
  return along > 7 && along < 13.2 && Math.abs(across) < half ? { height: bar(across, half) + (along > 11 ? 1 : 0), tones: STEEL, polish: 'gloss' } : null;
};

/** The bag thrown and not armed: slumped, shut, wider than it is tall. Nothing on it is lit. */
const inert: Form = (u, v) => {
  const a = Math.abs(u);
  if (a < 2.6 && v > -1 && v < 4.4) return { height: 6.6, tones: GOLD, fixed: a < 1.3 && v > 0.6 && v < 3 ? 0 : u + v < 0.5 ? 4 : 2 };
  const body = slab(u, v - 1.5, 13.4, 7, 4.6, 5);
  if (body !== null) {
    if (a > 6.6 && a < 9.2) return { height: body + 1.3, tones: CHAR, ...(v > 2.4 && v < 5 ? { tones: GOLD, fixed: 3 } : {}) };
    // The flap comes down over the front to a curved hem.
    const hem = 2.4 - (u / 13.4) ** 2 * 2.6;
    if (v < hem) return { height: body + 1.4, tones: LEATHER };
    return { height: body - 0.4, tones: LEATHER };
  }
  const loop = Math.hypot(u, (v + 5) * 1.35);
  return v < -3 && loop > 4.2 && loop < 6.8 ? { height: 2 + bar(loop - 5.5, 1.3), tones: CHAR } : null;
};

const LENS = tonesOf('#FF3A2C');

/** The bag armed: upright, flap thrown open, three sticks showing. Taller than it is wide. */
const armed: Form = (u, v) => {
  const a = Math.abs(u);
  // The charge's light: a red lens in a brass ring.
  const lens = Math.hypot(u, v - 4.5);
  if (lens < 2.7) return { height: 9, tones: LENS, fixed: u + v - 4.5 < -1.4 ? 5 : u + v - 4.5 < 1.4 ? 3 : 2 };
  if (lens < 4.6) return { height: 9, tones: GOLD, fixed: u + v - 4.5 < 0 ? 4 : 2 };
  const body = slab(u, v - 3, 9, 8.4, 3.6, 4.6);
  if (body !== null && v > -3.6) {
    if (v < -1) return { height: body + 1.4, tones: CHAR };
    if (a > 5.8 && a < 7.8) return { height: body + 1, tones: CHAR };
    return { height: body, tones: LEATHER };
  }
  for (const [at, top] of [[0, -13], [-5, -11], [5, -11.5]] as const)
    if (Math.abs(u - at) < 2.6 && v > top && v < -2) return { height: bar(u - at, 2.6) + (at === 0 ? 1.4 : 0.6), tones: v < top + 2 ? PAPER : RED, polish: 'gloss' };
  return null;
};

/** What turns with a body, and what stays level over it. */
interface Look {
  readonly turns: Form;
  readonly level?: Form;
  readonly mark?: Element;
}
const round = (element: Element): Look => ({ turns: collar, level: ball(ROUND, CASING[element]), mark: element });
const LOOK: Readonly<Record<Body, Look>> = {
  dynamite: { turns: dynamite },
  'iron-ball': { turns: () => null, level: ball(5.2, () => ({ add: 0, tones: STEEL })) },
  'bomb-none': round('none'), 'bomb-fire': round('fire'), 'bomb-ice': round('ice'),
  'satchel-inert': { turns: inert },
  'satchel-armed': { turns: armed },
};

// ── The cord ─────────────────────────────────────────────────────────────────

/** Where a body's cord leaves it, and the way it curls to its end, from the middle. Null: no cord. */
const CORD: Readonly<Record<Body, readonly [Cell, Cell, Cell] | null>> = (() => {
  const neck = [{ x: 8, y: -10 }, { x: 11, y: -15 }, { x: 15, y: -12 }] as const;
  return {
    dynamite: [{ x: 13, y: -3 }, { x: 18, y: -4 }, { x: 16, y: -12 }],
    'iron-ball': null, 'bomb-none': neck, 'bomb-fire': neck, 'bomb-ice': neck,
    'satchel-inert': null,
    'satchel-armed': [{ x: 5, y: -11 }, { x: 9, y: -18 }, { x: 14, y: -13 }],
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

/** A turn step in radians. */
const turnAngle = (step: number): number => (step * Math.PI * 2) / TURNS;

/** Lays a form on a grid, lit where it lies. */
function lay(g: PixelGrid, form: Form, angle: number): void {
  const at = rasteriseSolid(SIDE, angle, litShape(form, angle));
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) { const c = at(x, y); if (c) setPixel(g, x, y, c); }
}

/** The strands of a twisted cord, lit side first, and what the fire leaves of it. */
const STRANDS = [['#F0D090', '#B08A44'], ['#A87C38', '#6A4818']] as const;
const BURNT = ['#FF8A1F', '#3A1C14'] as const;

/** Winds a cord up to `share` (0 to 1) of its length, two cells thick, charred where it burns. */
function wind(g: PixelGrid, path: readonly [Cell, Cell, Cell], share: number, angle: number): void {
  const cos = Math.cos(angle), sin = Math.sin(angle), n = Math.ceil(20 * share);
  for (let i = 0; i <= n; i++) {
    const p = cordAt(path, (i / n) * share);
    const x = Math.round(SIDE / 2 + p.x * cos - p.y * sin), y = Math.round(SIDE / 2 + p.x * sin + p.y * cos);
    const [lit, dark] = share < 1 && i > n - 3 ? BURNT : STRANDS[Math.floor(i / 2) % 2]!;
    for (const [dx, dy, c] of [[0, 0, lit], [1, 0, lit], [0, 1, dark], [1, 1, dark]] as const) setPixel(g, x + dx, y + dy, c);
  }
}

/** An element's mark on the middle of the ball, on its dark edge. */
function stampMark(g: PixelGrid, element: Element): void {
  const rows = MARKS[element], x = Math.round((SIDE - rows[0]!.length) / 2), y = Math.round((SIDE - rows.length) / 2) + 1;
  const edge = { w: MARK_EDGE[element], k: MARK_EDGE[element], y: MARK_EDGE[element] };
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) stamp(g, rows, x + dx, y + dy, edge);
  stamp(g, rows, x, y, MARK_PAL);
}

const bodyKey = (body: Body, step: number, cord: number): string => `bomb|${body}|${step}|${cord}`;

/** A body turned by `step` with `cord` of its {@link CORDS} lengths left, outlined. 0 draws no cord. */
export const bodyGrid = memoBy(bodyKey, (body: Body, step: number, cord: number): PixelGrid => {
  const g = makePixelGrid(SIDE, SIDE), path = CORD[body], angle = turnAngle(step);
  const { turns, level, mark } = LOOK[body];
  if (path && cord > 0) wind(g, path, cord / CORDS, angle);
  lay(g, turns, angle);
  if (level) lay(g, level, 0);
  if (mark) stampMark(g, mark);
  return selectiveOutline(g, INK);
});

/** The canvas of a body. */
export const bodyCanvas = (body: Body, step: number, cord: number): Placed => posedCanvas({
  key: bodyKey(body, step, cord), grid: bodyGrid(body, step, cord),
  sprite: { w: SIDE, h: SIDE }, origin: { col: SIDE / 2, row: SIDE / 2 }, tint: TRUE_COLOURS,
});

// ── The spark ────────────────────────────────────────────────────────────────

const SPARK_SIDE = 18;
/** Still frames of the spark. */
export const SPARK_FRAMES = 4;
/** How fast the spark flickers, per second. */
const SPARK_HZ = 16;

/** One frame of the spark at a cord's end: a white heart, rays that swap places, and sparks that fly off it. */
export const sparkGrid = memoBy((frame: number) => `${frame}`, (frame: number): PixelGrid => {
  const spin = frame % 2 === 0 ? 0 : Math.PI / 4, reach = [6.6, 5, 7.4, 5.6][frame]!;
  const at = rasteriseSolid(SPARK_SIDE, spin, (u, v) => {
    const r = Math.hypot(u, v), a = Math.min(Math.abs(u), Math.abs(v));
    if (r < 2.6) return '#FFFFFF';
    if (r < 3.7) return '#FFE88A';
    if (a < 1.2 && r < reach) return r < reach - 2 ? '#FFC43A' : '#FF7A1F';
    for (let i = 0; i < 3; i++) {
      const way = i * 2.1 + 0.8 - spin, out = 5.4 + ((frame + i * 1.4) % SPARK_FRAMES) * 0.7;
      if (Math.hypot(u - Math.cos(way) * out, v - Math.sin(way) * out) < 1.2) return i === 0 ? '#FFFFFF' : '#FFC43A';
    }
    return null;
  });
  return Array.from({ length: SPARK_SIDE }, (_, y) => Array.from({ length: SPARK_SIDE }, (__, x) => at(x, y)));
});

/** The contact shadow of each body: half its width, half its height, how far below the middle. */
const SHADOW: Readonly<Record<Body, readonly [number, number, number]>> = {
  dynamite: [14, 4, 8], 'iron-ball': [5, 2, 5], 'bomb-none': [10, 3, 10], 'bomb-fire': [10, 3, 10], 'bomb-ice': [10, 3, 10],
  'satchel-inert': [13, 4, 8], 'satchel-armed': [9, 3, 11],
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
  const tip = cordAt(path, cord / CORDS), a = turnAngle(step);
  const frame = Math.floor(loopT * SPARK_HZ) % SPARK_FRAMES;
  const spark = posedCanvas({
    key: `bomb|spark|${frame}`, grid: sparkGrid(frame), sprite: { w: SPARK_SIDE, h: SPARK_SIDE },
    origin: { col: SPARK_SIDE / 2 - 1, row: SPARK_SIDE / 2 - 1 }, tint: TRUE_COLOURS,
  });
  ctx.drawImage(spark.canvas, px + Math.round(tip.x * Math.cos(a) - tip.y * Math.sin(a)) + spark.dx,
    py + Math.round(tip.x * Math.sin(a) + tip.y * Math.cos(a)) + spark.dy);
}
