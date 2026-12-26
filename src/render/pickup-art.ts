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
import { flameAt, type Tongue } from './ground-fire';
import { CHAR, GOLD, ICE, RED, STEEL, bar, fireTone, heat, litShape, type Form } from './lit-form';
import { shadowCanvas } from './maze-objects';
import { memoBy } from './paint-kit';
import { makePixelGrid, selectiveOutline, setPixel, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS, type Placed } from './posed-canvas';
import { rasteriseSolid, type CellShape } from './stamps';

/** The kinds that drop. The match has the last two only. */
export type PickupKind = 'ricochet' | 'fire' | 'shield';

/** What lies on the ground. */
export type PickupItem =
  | 'bounceArrows' | 'fireArrows' | 'javelins' | 'fireSword' | 'laser' | 'fireBolts' | 'iceBomb' | 'fireBomb' | 'shield' | 'flame';

/** The side of an item's frame, its middle on the pickup's point. */
export const SIDE = 40;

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
/** The heading step of a shot falling straight down, its tail in the air. */
const DOWN = 8;

/** A shape turned to `angle` with its middle on the frame's middle, outlined. */
function drawn(shape: CellShape, angle = 0): PixelGrid {
  const at = rasteriseSolid(SIDE, angle, shape);
  return selectiveOutline(Array.from({ length: SIDE }, (_, y) => Array.from({ length: SIDE }, (__, x) => at(x, y))), INK);
}

/** Half the width of a heater shield at `v`, from its top edge at -11 to its point at 12. */
const heater = (v: number): number => (v < -11 || v > 12 ? 0 : v < -1 ? 10.4 : 10.4 * Math.sqrt(1 - ((v + 1) / 13.2) ** 2));

/** A heater shield: a riveted steel rim, a gold field that bows out, a red cross, a steel boss. */
const shield: Form = (u, v) => {
  const a = Math.abs(u), w = heater(v), rim = Math.min(w - a, v + 11, (12 - v) * 0.8);
  if (w === 0 || a > w) return null;
  const bow = 5 - (u / 10.4) ** 2 * 4 - ((v + 1) / 13) ** 2 * 2;
  if (rim < 2.2) return { height: bow + 1.6 - Math.abs(rim - 1.1) * 0.9, tones: STEEL, polish: 'gloss' };
  const boss = Math.hypot(u, v + 3);
  if (boss < 3.2) return { height: bow + 1 + bar(boss, 3.2), tones: STEEL, polish: 'gloss' };
  if (a < 2 || Math.abs(v + 3) < 2) return { height: bow + 0.9, tones: RED };
  return { height: bow, tones: GOLD, polish: 'gloss' };
};

/** A broad blade with a groove down it, a gold guard, a bound grip. */
const sword: Form = (u, v) => {
  const a = Math.abs(v), edge = u > 11 ? (17 - u) * 0.5 : 3;
  if (u > -5 && u < 17 && a < edge) return { height: 1 + (a < 0.9 ? 1.4 : (edge - a) * 1.1), tones: STEEL, polish: 'gloss' };
  if (u > -8 && u <= -5 && a < 6.6) return { height: 2 + bar(u + 6.5, 1.6) + (a > 5 ? 0.8 : 0), tones: GOLD, polish: 'gloss' };
  if (u > -14 && u <= -8 && a < 1.8) return { height: bar(v, 1.8) + (Math.floor((u + v) / 1.6) % 2 === 0 ? 0.5 : 0), tones: CHAR };
  const pommel = Math.hypot(u + 15, v);
  return pommel < 2.6 ? { height: bar(pommel, 2.6), tones: GOLD, polish: 'gloss' } : null;
};

/** The sword leaning up to the right, fire running up both edges of its blade. */
const SWORD_LEAN = -Math.PI / 4;
function fireSword(frame: number): PixelGrid {
  const blade = litShape(sword, SWORD_LEAN);
  return drawn((u, v) => {
    const steel = blade(u, v);
    if (steel && (u < -5 || Math.abs(v) < 2.2)) return steel;
    // The fire leaves the blade straight up the screen, so it is worked out there.
    const x = u * Math.cos(SWORD_LEAN) - v * Math.sin(SWORD_LEAN), y = u * Math.sin(SWORD_LEAN) + v * Math.cos(SWORD_LEAN);
    for (const [k, high] of [[-2, 9], [2, 11], [6, 11], [10, 10], [14, 8]] as const) {
      const foot = k * Math.SQRT1_2;
      const c = fireTone(heat((-foot + 3 - y) / high, (x - foot) / 4.4, (frame + k) % FRAMES, k));
      if (c) return c;
    }
    return steel;
  }, SWORD_LEAN);
}

/** One cut crystal: where its foot is, which way it leans, how tall and how wide (each way) it is. */
interface Crystal { readonly x: number; readonly y: number; readonly lean: number; readonly tall: number; readonly wide: number }
const CRYSTALS: readonly Crystal[] = [
  { x: 0, y: 11, lean: 0.04, tall: 25, wide: 4.6 },
  { x: -5, y: 11, lean: -0.42, tall: 16, wide: 3.4 },
  { x: 5, y: 11, lean: 0.4, tall: 18, wide: 3.6 },
  { x: 1, y: 12, lean: 0.16, tall: 9, wide: 3 },
];

/** The laser: a cluster of crystals, each cut in two faces that meet in a ridge. The short one stands in front. */
const crystals: Form = (x, y) => {
  let best: ReturnType<Form> = null;
  for (const [i, c] of CRYSTALS.entries()) {
    const up = (c.y - y) * Math.cos(c.lean) + (x - c.x) * Math.sin(c.lean), side = (x - c.x) * Math.cos(c.lean) - (c.y - y) * Math.sin(c.lean);
    const tip = c.tall - up, wide = Math.min(c.wide, tip * 0.75);
    if (up < 0 || tip < 0 || Math.abs(side) > wide) continue;
    const height = (i === 3 ? 6 : i === 0 ? 3 : 1) + (side < -0.6 ? (wide + side) * 1.2 : (wide - side) * 0.8);
    if (best === null || height > best.height) best = { height, tones: ICE, polish: 'gloss' };
  }
  return best;
};

/** A standing flame with a white-hot heart: a match's fire, the same for everyone. */
const FLAME: readonly Tongue[] = [
  { x: 0, y: 9, high: 23, wide: 9, seed: 1 }, { x: -7, y: 9, high: 15, wide: 5.5, seed: 2 }, { x: 7, y: 9, high: 17, wide: 5.5, seed: 3 },
];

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
  laser: () => drawn(litShape(crystals, 0)),
  fireBolts: (f) => pile(...([[-7, -3], [7, -3], [0, 5]] as const).map(([x, y], i) => [flightGrid('shortFireOrb', '', DOWN, (f + i * 2) % FRAMES), x, y] as const)),
  iceBomb: () => pile([bodyGrid('bomb-ice', 0, 3), -1, 2]),
  fireBomb: () => pile([bodyGrid('bomb-fire', 0, 3), -1, 2]),
  shield: () => drawn(litShape(shield, 0)),
  flame: (f) => drawn((x, y) => flameAt(FLAME, x, y, f)),
};

/** Every item, for tests and sheets. */
export const ITEMS = Object.keys(PAINT) as readonly PickupItem[];

const BURNS: ReadonlySet<PickupItem> = new Set(['fireArrows', 'fireSword', 'fireBolts', 'flame']);

/** How many still frames an item has. */
export const itemFrames = (item: PickupItem): number => (BURNS.has(item) ? FRAMES : 1);

/** One frame of an item, outlined. */
export const itemGrid = memoBy((item: PickupItem, frame: number) => `${item}|${frame}`, (item: PickupItem, frame: number): PixelGrid => PAINT[item](frame));

// ── The light ────────────────────────────────────────────────────────────────

/** How many steps the light breathes in. */
export const BEATS = 4;
const BEAT_HZ = 5;

const LIGHT_SIDE = 44;

/** A pool of light on the ground: three rings of cells that thin out by a checker, not by a blur. */
export const lightGrid = memoBy((colour: string, beat: number) => `${colour}|${beat}`, (colour: string, beat: number): PixelGrid => {
  const g = makePixelGrid(LIGHT_SIDE, LIGHT_SIDE), m = LIGHT_SIDE / 2, r = 15 + beat;
  for (let y = 0; y < LIGHT_SIDE; y += 2)
    for (let x = 0; x < LIGHT_SIDE; x += 2) {
      const d = Math.hypot(x + 1 - m, (y + 1 - m) * 1.25) / r;
      const even = ((x + y) / 2) % 2 === 0;
      if (d > 1.15 || (d > 0.8 && !even)) continue;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) setPixel(g, x + a, y + b, colour);
    }
  return g;
});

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

/** How strongly the light is laid down: a tint on the grass, not a disc over it. */
const LIGHT_ALPHA = 0.34;

/** Draws a pickup with its middle at (x, y): its shadow, its light, and the item floating over them. */
export function paintPickup(ctx: CanvasRenderingContext2D, x: number, y: number, p: PickupPose, loopT: number): void {
  const px = Math.round(x), py = Math.round(y), item = itemFor(p.kind, p.finder);
  const clock = loopT + p.phase;
  const frame = Math.floor(clock * FRAME_HZ) % itemFrames(item);
  const turn = Math.floor(clock * BEAT_HZ) % (BEATS * 2 - 2);
  const beat = turn < BEATS ? turn : BEATS * 2 - 2 - turn;
  const bob = Math.round(Math.sin(loopT * 3 + p.phase) * 2) - 2;
  const colour = KIND_COLOUR[p.kind];
  const lay = (s: Placed, dy: number): void => ctx.drawImage(s.canvas, px + s.dx, py + s.dy + dy);
  const alpha = ctx.globalAlpha;
  lay(shadowCanvas(10, 3), 12);
  ctx.globalAlpha = alpha * LIGHT_ALPHA;
  lay(placed(`light|${colour}|${beat}`, lightGrid(colour, beat), LIGHT_SIDE), 3);
  ctx.globalAlpha = alpha;
  lay(placed(`${item}|${frame}`, itemGrid(item, frame), SIDE), bob);
}
