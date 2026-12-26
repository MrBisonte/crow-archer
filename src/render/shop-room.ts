/**
 * The still parts of the stall: the wall, the floor, the shelves, the awning
 * and the counter, painted once into one canvas, and the lamplight over them.
 */

import { GOLD, tonesOf, type Form } from './lit-form';
import { mixHex } from './pixel-grid';
import { spriteCanvas } from './pixel-sprite';
import { block, drawnForm, frontOf, placed } from './shop-items';
import { BOARDS, CASE, COUNTER_Y, FRONT, LAMP, STALL_H, STALL_W, FEET, type Rect } from './shop-layout';
import { fillRuns, stamps } from './stamps';
import { hash01, latticeSeed } from './tile-kit';

type Ctx = CanvasRenderingContext2D;

/** Fills a rectangle given in cells. */
export function fill(g: Ctx, x: number, y: number, w: number, h: number, colour: string): void {
  g.fillStyle = colour;
  g.fillRect(x, y, w, h);
}

const INK = '#1A0E08';
const LIT_WOOD = '#D09A54', MID_WOOD = '#A87034', DARK_WOOD = '#7A4A20', DEEP_WOOD = '#2C170C';

// ── Wall and floor ───────────────────────────────────────────────────────────

/** What a wall of planks is made of: the height of a plank, its colour, and a seed that sets one wall apart. */
interface Planks { readonly tall: number; readonly base: string; readonly seed: number }

/** A wall of planks, each a little different, a dark line and a lit edge between them. */
function paintPlanks(g: Ctx, r: Rect, { tall, base, seed }: Planks): void {
  for (let row = 0; row * tall < r.h; row++) {
    const y = r.y + row * tall, h = Math.min(tall, r.h - row * tall), offset = (row * 37) % 14;
    for (let x = -offset; x < r.w; x += 14) {
      const n = hash01(latticeSeed(Math.round((x + row * 37) / 14), row + seed), 3);
      const from = Math.max(0, x), to = Math.min(r.w, x + 14);
      fill(g, r.x + from, y, to - from, h, mixHex(base, n > 0.66 ? '#1A0E10' : '#8A5A34', 0.06 + n * 0.1));
    }
    fill(g, r.x, y, r.w, 1, mixHex(base, '#0A0608', 0.6));
    fill(g, r.x, y + 1, r.w, 1, mixHex(base, '#E0A860', 0.14));
  }
}

const FLOOR_Y = 216;

/** A floor of cut stones. */
function paintFloor(g: Ctx): void {
  fill(g, 0, FLOOR_Y, STALL_W, STALL_H - FLOOR_Y, '#15131C');
  for (let row = 0; FLOOR_Y + row * 10 < STALL_H; row++)
    for (let x = -28 + (row % 2) * 14; x < STALL_W; x += 28) {
      const n = hash01(latticeSeed(x, row), 7), y = FLOOR_Y + row * 10;
      fill(g, x, y, 27, 9, mixHex('#3B3A48', '#5A5868', n * 0.6));
      fill(g, x, y, 27, 2, mixHex('#5A5868', '#8A8898', n * 0.5));
    }
}

// ── The stall ────────────────────────────────────────────────────────────────

/** A shelf board and the shadow under it. */
function paintBoard(g: Ctx, y: number): void {
  fill(g, CASE.x, y, CASE.w, 2, LIT_WOOD);
  fill(g, CASE.x, y + 2, CASE.w, 4, DARK_WOOD);
  fill(g, CASE.x, y + 6, CASE.w, 2, DEEP_WOOD);
  fill(g, CASE.x + 4, y + 8, CASE.w - 8, 3, '#130B10');
}

function paintCase(g: Ctx): void {
  fill(g, CASE.x, CASE.y, CASE.w, CASE.h, '#1D1216');
  for (let x = CASE.x + 26; x < CASE.x + CASE.w - 8; x += 24) fill(g, x, CASE.y, 2, CASE.h, '#170E12');
  for (const x of [CASE.x, CASE.x + CASE.w - 4]) {
    fill(g, x, CASE.y, 4, CASE.h, DARK_WOOD);
    fill(g, x, CASE.y, 2, CASE.h, MID_WOOD);
  }
  for (const y of BOARDS) paintBoard(g, y);
}

/** The counter: its top, its front, and small piles of coins on it. */
function paintCounter(g: Ctx): void {
  const x = FRONT.x - 2, w = FRONT.w + 2;
  paintPlanks(g, FRONT, { tall: 11, base: '#5A3418', seed: 5 });
  fill(g, x, COUNTER_Y, w, 4, LIT_WOOD);
  fill(g, x, COUNTER_Y + 4, w, 3, MID_WOOD);
  fill(g, x, COUNTER_Y + 7, w, 2, DEEP_WOOD);
  fill(g, x, FRONT.y + FRONT.h - 3, w, 3, INK);
}

/** Where the coins lie on the counter: left edge and height over it. */
const COINS: readonly (readonly [number, number])[] = [[296, 3], [303, 3], [299, 6], [311, 3], [426, 3], [433, 3], [429, 6]];

/** The coins, drawn over the merchant's cloak. */
export function paintCoins(g: Ctx): void {
  for (const [x, up] of COINS) {
    fill(g, x, COUNTER_Y - up, 7, 3, '#8A4E0C');
    fill(g, x, COUNTER_Y - up, 7, 2, '#F0B830');
    fill(g, x + 1, COUNTER_Y - up, 3, 1, '#FFE27A');
  }
}

const STRIPE = 13;
const RED_STRIPE = ['#C82C34', '#98182A', '#64101C'] as const, PALE_STRIPE = ['#F6EED2', '#E2D4AE', '#B8A47C'] as const;

/** The awning: striped cloth with a scalloped edge, and the shadow it throws. */
function paintAwning(g: Ctx): void {
  fill(g, 118, 36, STALL_W - 118, 3, '#120A0C');
  for (let i = 0; 118 + i * STRIPE < STALL_W; i++) {
    const x = 118 + i * STRIPE, [top, mid, low] = i % 2 === 0 ? RED_STRIPE : PALE_STRIPE;
    fill(g, x, 0, STRIPE, 14, top);
    fill(g, x, 14, STRIPE, 12, mid);
    fill(g, x, 26, STRIPE, 5, low);
    fill(g, x + 2, 31, STRIPE - 4, 3, low);
    fill(g, x + 4, 34, STRIPE - 8, 2, low);
  }
}

/** The post that carries the awning, in front of the counter's left end. */
function paintPost(g: Ctx): void {
  fill(g, 123, 26, 6, 218, DARK_WOOD);
  fill(g, 123, 26, 2, 218, MID_WOOD);
  fill(g, 129, 26, 2, 218, INK);
}

const FLAME = tonesOf('#FFC23C');
const lantern: Form = frontOf(
  placed(block(2, 2, 1, 5, GOLD), 0, -11),
  placed(block(7, 1.7, 1, 5, GOLD), 0, -8),
  placed(block(7, 1.7, 1, 5, GOLD), 0, 8),
  (u, v) => (Math.abs(v) < 7 && Math.abs(Math.abs(u) - 5.4) < 1.2 ? { height: 5, tones: GOLD } : null),
  (u, v) => {
    const d = Math.hypot(u, v - 1);
    return Math.abs(v) < 7 && Math.abs(u) < 5 ? { height: 1, tones: FLAME, fixed: d < 2.6 ? 5 : d < 4.6 ? 4 : 3 } : null;
  },
);
const LANTERN_SIDE = 36;

function paintLantern(g: Ctx): void {
  fill(g, LAMP.x - 1, 34, 2, 10, '#8A4E0C');
  const canvas = spriteCanvas('stall|lantern', drawnForm(lantern, LANTERN_SIDE), LANTERN_SIDE, LANTERN_SIDE);
  g.drawImage(canvas, LAMP.x - LANTERN_SIDE / 2, LAMP.y - LANTERN_SIDE / 2);
}

/** The room with nobody in it and nothing for sale. */
export const roomCanvas = (): HTMLCanvasElement => stamps.get('stall|room', STALL_W, STALL_H, (g) => {
  paintPlanks(g, { x: 0, y: 0, w: STALL_W, h: FLOOR_Y }, { tall: 12, base: '#33221E', seed: 1 });
  paintFloor(g);
  paintCase(g);
  paintCounter(g);
  paintAwning(g);
  paintPost(g);
  paintLantern(g);
});

// ── The light ────────────────────────────────────────────────────────────────

/** How bright the lamp burns, from its lowest to its highest. */
export const FLICKERS = [0.95, 1, 1.05] as const;
const FLICKER_HZ = 7;

/** The step of {@link FLICKERS} the lamp is at: mostly the middle one, never in a rhythm. */
export function flickerAt(now: number): number {
  const n = hash01(Math.floor(now * FLICKER_HZ), 11);
  return n < 0.16 ? 0 : n > 0.84 ? 2 : 1;
}

/** Steps of the light, so it falls in bands and not in a smear. */
const BANDS = 12;

/** The colour the room is multiplied by at a cell: warm white at the lamp, blue and dim away from it. */
function lightAt(x: number, y: number, reach: number): string {
  const lamp = Math.hypot((x - LAMP.x) * 0.8, y - LAMP.y) / (300 * reach);
  const hero = Math.hypot(x - FEET.x, (y - FEET.y + 30) * 1.2) / 170 + 0.06;
  const far = Math.min(1, Math.floor(Math.min(lamp, hero) * BANDS) / BANDS), k = 1 - 0.46 * far;
  const c = [k, k * (0.97 + far * 0.02), Math.min(1, k * (0.88 + far * 0.36))];
  return `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
}

/** The light over the whole room at one step of the flicker, to be multiplied onto it. */
export const lightCanvas = (flicker: number): HTMLCanvasElement =>
  stamps.get(`stall|light|${flicker}`, STALL_W, STALL_H, (g, w, h) => {
    fillRuns(g, w, h, (x, y) => lightAt(x, y, FLICKERS[flicker] ?? 1));
  });
